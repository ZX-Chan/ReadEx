import { extractTextFromMineruBlock } from '../../services/mineru.ts';
import type { PositionedMineruBlock } from '../../types/reader.ts';

export type PdfCrossRefKind = 'figure' | 'table' | 'equation' | 'citation';

export interface DetectedPdfCrossRef {
  kind: PdfCrossRefKind;
  number: string;
  label: string;
  rawMatch: string;
}

export interface ResolvedPdfCrossRefTarget {
  kind: PdfCrossRefKind;
  label: string;
  pageIndex: number;
  pageNumber: number;
  blockId?: string;
  title: string;
  snippet: string;
  imageUrl?: string;
}

function cleanSnippet(text: string, maxLen = 340): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLen) return normalized;
  return `${normalized.slice(0, maxLen).trimEnd()}…`;
}

/**
 * Detects a cross-reference token inside a hovered PDF textLayer span.
 * Supports Figure / Fig. / 图, Table / Tab. / 表, Eq. / Equation / 公式, and [N] citations.
 */
export function detectPdfCrossRefInSpanText(rawText: string): DetectedPdfCrossRef | null {
  const text = (rawText || '').trim();
  if (!text || text.length > 140) return null;

  const figMatch = text.match(/(?:\b(?:Figures?|Figs?\.?)\s*|图\s*)(\d+[a-zA-Z]?)(?!\d)/i);
  if (figMatch) {
    return {
      kind: 'figure',
      number: figMatch[1],
      label: `Figure ${figMatch[1]}`,
      rawMatch: figMatch[0],
    };
  }

  const tabMatch = text.match(/(?:\b(?:Tables?|Tabs?\.?)\s*|表\s*)(\d+[a-zA-Z]?)(?!\d)/i);
  if (tabMatch) {
    return {
      kind: 'table',
      number: tabMatch[1],
      label: `Table ${tabMatch[1]}`,
      rawMatch: tabMatch[0],
    };
  }

  const eqMatch = text.match(
    /(?:\b(?:Equations?|Eqs?\.?)\s*\(?|公式\s*\(?)(\d+(?:\.\d+)?)\)?(?!\d)/i,
  );
  if (eqMatch) {
    return {
      kind: 'equation',
      number: eqMatch[1],
      label: `Eq. (${eqMatch[1]})`,
      rawMatch: eqMatch[0],
    };
  }

  // Numeric bracket citation like [12] or [3, 5] (avoid matching years like [2024])
  const citeMatch = text.match(/\[(\d{1,3})(?:\s*[,–-]\s*\d{1,3})*\]/);
  if (citeMatch) {
    const num = Number(citeMatch[1]);
    if (Number.isFinite(num) && num >= 1 && num <= 500) {
      return {
        kind: 'citation',
        number: citeMatch[1],
        label: `[${citeMatch[1]}]`,
        rawMatch: citeMatch[0],
      };
    }
  }

  return null;
}

function getBlockPlainText(block: PositionedMineruBlock): string {
  const raw = extractTextFromMineruBlock(block) || '';
  return raw.replace(/\s+/g, ' ').trim();
}

function extractRawImagePath(content: unknown): string {
  if (!content || typeof content !== 'object') return '';
  const record = content as Record<string, unknown>;
  const direct =
    (typeof record.img_path === 'string' && record.img_path.trim()) ||
    (typeof record.image_path === 'string' && record.image_path.trim()) ||
    (typeof record.path === 'string' && record.path.trim()) ||
    '';
  if (direct) return direct;
  if (record.image_source && typeof record.image_source === 'object') {
    const src = record.image_source as Record<string, unknown>;
    if (typeof src.path === 'string' && src.path.trim()) {
      return src.path.trim();
    }
  }
  return '';
}

function findBlockImageUrl(
  block: PositionedMineruBlock,
  resolveAssetUrl?: (relativePath: string) => string | undefined,
): string | undefined {
  const rawPath = extractRawImagePath(block.content);
  if (!rawPath) return undefined;
  if (/^(?:https?:|data:|file:|blob:)/i.test(rawPath)) {
    return rawPath;
  }
  return resolveAssetUrl ? resolveAssetUrl(rawPath) : undefined;
}

/**
 * Resolves a detected cross-reference against MinerU blocks (and optionally rendered DOM pages fallback).
 */
export function resolvePdfCrossRefTarget(
  ref: DetectedPdfCrossRef,
  blocks: PositionedMineruBlock[],
  currentPageIndex: number,
  options?: {
    totalPages?: number;
    resolveAssetUrl?: (relativePath: string) => string | undefined;
  },
): ResolvedPdfCrossRefTarget | null {
  if (!blocks || blocks.length === 0) return null;

  const escapedNum = ref.number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const maxPageIndex = blocks.reduce((acc, b) => Math.max(acc, b.pageIndex), 0);
  const totalPages = Math.max(options?.totalPages ?? 0, maxPageIndex + 1);

  if (ref.kind === 'figure' || ref.kind === 'table') {
    const isFig = ref.kind === 'figure';
    const captionStartRe = isFig
      ? new RegExp(`^(?:(?:Figures?|Figs?\\.?)\\s*|图\\s*)${escapedNum}(?:\\b|[:.：\\s]|$)`, 'i')
      : new RegExp(`^(?:(?:Tables?|Tabs?\\.?)\\s*|表\\s*)${escapedNum}(?:\\b|[:.：\\s]|$)`, 'i');
    const inlineCaptionRe = isFig
      ? new RegExp(`(?:^|[\\s(])(?:(?:Figures?|Figs?\\.?)\\s*|图\\s*)${escapedNum}(?:[:.：])`, 'i')
      : new RegExp(`(?:^|[\\s(])(?:(?:Tables?|Tabs?\\.?)\\s*|表\\s*)${escapedNum}(?:[:.：])`, 'i');

    let bestBlock: PositionedMineruBlock | null = null;
    let bestScore = 0;

    for (const block of blocks) {
      const text = getBlockPlainText(block);
      if (!text) continue;
      const type = (block.type || '').toLowerCase();
      let score = 0;

      if (captionStartRe.test(text)) score += 10;
      else if (inlineCaptionRe.test(text)) score += 6;
      else continue;

      if (isFig && (type.includes('image') || type.includes('figure') || type.includes('caption'))) {
        score += 5;
      } else if (!isFig && (type.includes('table') || type.includes('caption'))) {
        score += 5;
      }

      // Prefer a target on a different page from the reference if scores tie
      if (block.pageIndex !== currentPageIndex) score += 0.5;

      if (score > bestScore) {
        bestScore = score;
        bestBlock = block;
      }
    }

    if (!bestBlock) return null;

    let imageUrl = findBlockImageUrl(bestBlock, options?.resolveAssetUrl);
    if (!imageUrl && isFig) {
      // Look for an adjacent image block on the same page
      const samePageImage = blocks.find(
        (b) =>
          b.pageIndex === bestBlock!.pageIndex &&
          ((b.type || '').toLowerCase().includes('image') || (b.type || '').toLowerCase().includes('figure')) &&
          Boolean(findBlockImageUrl(b, options?.resolveAssetUrl)),
      );
      if (samePageImage) {
        imageUrl = findBlockImageUrl(samePageImage, options?.resolveAssetUrl);
      }
    }

    const snippet = cleanSnippet(getBlockPlainText(bestBlock), 280);
    return {
      kind: ref.kind,
      label: ref.label,
      pageIndex: bestBlock.pageIndex,
      pageNumber: bestBlock.pageIndex + 1,
      blockId: bestBlock.blockId,
      title: `${ref.label} · p.${bestBlock.pageIndex + 1}`,
      snippet,
      imageUrl,
    };
  }

  if (ref.kind === 'equation') {
    const eqTagRe = new RegExp(`\\(\\s*${escapedNum}\\s*\\)|\\\\tag\\{\\s*${escapedNum}\\s*\\}`);
    let bestBlock: PositionedMineruBlock | null = null;
    let bestScore = 0;

    for (const block of blocks) {
      const text = getBlockPlainText(block);
      if (!text) continue;
      const type = (block.type || '').toLowerCase();
      if (!eqTagRe.test(text)) continue;

      let score = 5;
      if (type.includes('equation') || type.includes('formula')) score += 8;
      if (block.pageIndex !== currentPageIndex) score += 0.5;

      if (score > bestScore) {
        bestScore = score;
        bestBlock = block;
      }
    }

    if (!bestBlock) return null;
    return {
      kind: 'equation',
      label: ref.label,
      pageIndex: bestBlock.pageIndex,
      pageNumber: bestBlock.pageIndex + 1,
      blockId: bestBlock.blockId,
      title: `${ref.label} · p.${bestBlock.pageIndex + 1}`,
      snippet: cleanSnippet(getBlockPlainText(bestBlock), 280),
    };
  }

  // Citation [N]: search reference section (bias toward later pages)
  const refStartRe = new RegExp(`(?:^|\\n)\\s*(?:\\[${escapedNum}\\]|${escapedNum}\\.)\\s+([^\\n]+)`, 'm');
  const minRefPage = totalPages >= 4 ? Math.floor(totalPages * 0.55) : 0;

  let bestBlock: PositionedMineruBlock | null = null;
  let bestText = '';
  let bestScore = 0;

  for (const block of blocks) {
    const raw = (extractTextFromMineruBlock(block) || '').trim();
    if (!raw) continue;
    const match = raw.match(refStartRe);
    if (!match) continue;

    let score = 5;
    if (block.pageIndex >= minRefPage) score += 6;
    if (block.pageIndex > currentPageIndex) score += 2;
    if ((block.type || '').toLowerCase().includes('ref')) score += 4;

    if (score > bestScore) {
      bestScore = score;
      bestBlock = block;
      bestText = match[0].trim();
    }
  }

  if (!bestBlock) return null;

  return {
    kind: 'citation',
    label: ref.label,
    pageIndex: bestBlock.pageIndex,
    pageNumber: bestBlock.pageIndex + 1,
    blockId: bestBlock.blockId,
    title: `${ref.label} · p.${bestBlock.pageIndex + 1}`,
    snippet: cleanSnippet(bestText || getBlockPlainText(bestBlock), 300),
  };
}

export interface PdfPlainPageText {
  pageIndex: number;
  text: string;
}

/**
 * Lightweight fallback cross-reference resolver for raw PDFs without MinerU blocks.
 */
export function resolvePdfCrossRefFromPageTexts(
  ref: DetectedPdfCrossRef,
  pages: PdfPlainPageText[],
  currentPageIndex: number,
): ResolvedPdfCrossRefTarget | null {
  if (!pages || pages.length === 0) return null;

  const escapedNum = ref.number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const totalPages = pages.length;

  if (ref.kind === 'figure' || ref.kind === 'table') {
    const isFig = ref.kind === 'figure';
    const captionRe = isFig
      ? new RegExp(`(?:^|[\\n.!?]\\s*)(?:(?:Figures?|Figs?\\.?)\\s*|图\\s*)${escapedNum}\\s*[:.：]\\s*([^\\n]{8,320})`, 'i')
      : new RegExp(`(?:^|[\\n.!?]\\s*)(?:(?:Tables?|Tabs?\\.?)\\s*|表\\s*)${escapedNum}\\s*[:.：]\\s*([^\\n]{8,320})`, 'i');

    let best: { pageIndex: number; snippet: string; score: number } | null = null;
    for (const page of pages) {
      if (!page.text) continue;
      const match = page.text.match(captionRe);
      if (!match) continue;
      const score = 10 + (page.pageIndex !== currentPageIndex ? 0.5 : 0);
      if (!best || score > best.score) {
        best = { pageIndex: page.pageIndex, snippet: cleanSnippet(match[0], 280), score };
      }
    }

    if (!best) return null;
    return {
      kind: ref.kind,
      label: ref.label,
      pageIndex: best.pageIndex,
      pageNumber: best.pageIndex + 1,
      title: `${ref.label} · p.${best.pageIndex + 1}`,
      snippet: best.snippet,
    };
  }

  if (ref.kind === 'equation') {
    const eqRe = new RegExp(`([^\\n]{0,120}\\(\\s*${escapedNum}\\s*\\)[^\\n]{0,60})`);
    let best: { pageIndex: number; snippet: string; score: number } | null = null;
    for (const page of pages) {
      if (!page.text) continue;
      const match = page.text.match(eqRe);
      if (!match) continue;
      const snippet = match[1].trim();
      if (/\b(?:Eqs?\.?|Equations?)\s*\(/i.test(snippet)) continue;
      const score = 6 + (page.pageIndex !== currentPageIndex ? 0.5 : 0);
      if (!best || score > best.score) {
        best = { pageIndex: page.pageIndex, snippet: cleanSnippet(snippet, 260), score };
      }
    }
    if (!best) return null;
    return {
      kind: 'equation',
      label: ref.label,
      pageIndex: best.pageIndex,
      pageNumber: best.pageIndex + 1,
      title: `${ref.label} · p.${best.pageIndex + 1}`,
      snippet: best.snippet,
    };
  }

  const minRefPage = totalPages >= 4 ? Math.floor(totalPages * 0.55) : 0;
  const citeRe = new RegExp(`(?:^|\\s)(?:\\[${escapedNum}\\]|${escapedNum}\\.)\\s+([A-Z][^\\n]{12,320})`);
  let best: { pageIndex: number; snippet: string; score: number } | null = null;

  for (const page of pages) {
    if (!page.text) continue;
    const match = page.text.match(citeRe);
    if (!match) continue;
    let score = 5;
    if (page.pageIndex >= minRefPage) score += 6;
    if (page.pageIndex > currentPageIndex) score += 2;
    if (/\bReferences\b|参考文献/i.test(page.text)) score += 3;
    if (!best || score > best.score) {
      best = { pageIndex: page.pageIndex, snippet: cleanSnippet(match[0], 300), score };
    }
  }

  if (!best) return null;
  return {
    kind: 'citation',
    label: ref.label,
    pageIndex: best.pageIndex,
    pageNumber: best.pageIndex + 1,
    title: `${ref.label} · p.${best.pageIndex + 1}`,
    snippet: best.snippet,
  };
}
