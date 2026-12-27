import type {
  DocumentChatCitation,
  PositionedMineruBlock,
  TranslationMap,
} from '../../types/reader';
import { extractTextFromMineruBlock } from '../../services/mineru';
import {
  expandAnchorToSearchPhrases,
  extractPageHintFromText,
  extractQuotedPhrases,
  extractStructuralAnchors,
  extractTokensForLinkage,
  isCjkToken,
  normalizeWhitespace,
  startsWithAnchorLabel,
  type QaPassageHoverPayload,
  type QaSourceHoverTarget,
} from './qaPdfMatchEngine';

export {
  buildAnchorRegex,
  buildBuddyPageLinkIndex,
  buildQaAnchorKey,
  expandAnchorToSearchPhrases,
  extractAllQaSourceAnchors,
  extractPageHintFromText,
  extractQuotedPhrases,
  extractStructuralAnchors,
  extractTokensForLinkage,
  findBuddyMatchesForPdfSelection,
  injectQaSourceAnchorLinks,
  matchPdfTextSpansForQaTarget,
  normalizeLooseAlnum,
  normalizePdfMatchText,
  parseQaSourceAnchorHref,
  SOURCE_ANCHOR_PATTERN,
  stripQaSourceAnchors,
  type BuddyPageLinkRef,
  type BuddySelectionMatch,
  type PdfPageTextSpansInput,
  type PdfTextSpanMatchResult,
  type QaInlineSourceAnchor,
  type QaPassageHoverPayload,
  type QaPinnedLinkTarget,
  type QaSourceHoverTarget,
} from './qaPdfMatchEngine';

interface IndexedBlock {
  block: PositionedMineruBlock;
  combinedLower: string;
  originalLower: string;
  tokens: Set<string>;
  anchors: Set<string>;
}

export interface QaSourceBlockIndex {
  items: IndexedBlock[];
  idfByToken: Map<string, number>;
  docFreqByToken: Map<string, number>;
}

export function buildQaSourceBlockIndex(
  blocks: PositionedMineruBlock[],
  translations: TranslationMap = {},
): QaSourceBlockIndex {
  const items: IndexedBlock[] = [];
  const docFreqByToken = new Map<string, number>();

  for (const block of blocks) {
    const rawOriginal = extractTextFromMineruBlock(block);
    const rawTranslation = translations[block.blockId] ?? '';
    const originalLower = normalizeWhitespace(rawOriginal).toLowerCase();
    const combinedLower = normalizeWhitespace(`${rawOriginal} ${rawTranslation}`).toLowerCase();
    if (!combinedLower) continue;

    const tokens = new Set(extractTokensForLinkage(combinedLower));
    const anchors = new Set(extractStructuralAnchors(combinedLower));

    for (const token of tokens) {
      docFreqByToken.set(token, (docFreqByToken.get(token) ?? 0) + 1);
    }

    items.push({
      block,
      combinedLower,
      originalLower,
      tokens,
      anchors,
    });
  }

  const totalDocs = Math.max(1, items.length);
  const idfByToken = new Map<string, number>();
  for (const [token, df] of docFreqByToken.entries()) {
    idfByToken.set(token, Math.log((totalDocs + 1) / (df + 1)) + 1);
  }

  return { items, idfByToken, docFreqByToken };
}

export function resolveQaCitationToBlockId(
  citation: DocumentChatCitation,
  blocks: PositionedMineruBlock[],
): string | null {
  if (blocks.length === 0) return null;

  if (citation.blockId) {
    const exact = blocks.find((block) => block.blockId === citation.blockId);
    if (exact) return exact.blockId;
  }

  const samePageBlocks =
    citation.pageIndex !== null && citation.pageIndex !== undefined
      ? blocks.filter((block) => block.pageIndex === citation.pageIndex)
      : [];

  if (samePageBlocks.length > 0 && citation.previewText?.trim()) {
    const previewTokens = new Set(extractTokensForLinkage(citation.previewText));
    let bestBlock: PositionedMineruBlock | null = null;
    let bestHits = 0;

    for (const block of samePageBlocks) {
      const blockText = extractTextFromMineruBlock(block);
      const blockTokens = new Set(extractTokensForLinkage(blockText));
      let hits = 0;
      for (const token of previewTokens) {
        if (blockTokens.has(token)) hits += 1;
      }
      if (hits > bestHits) {
        bestHits = hits;
        bestBlock = block;
      }
    }

    if (bestBlock && bestHits >= 2) {
      return bestBlock.blockId;
    }
  }

  if (samePageBlocks.length > 0) {
    const bodyBlock = samePageBlocks.find((block) => block.type !== 'title') ?? samePageBlocks[0];
    return bodyBlock?.blockId ?? null;
  }

  return null;
}

export function resolveQaPassageToSourceTarget(options: {
  payload: QaPassageHoverPayload;
  blocks: PositionedMineruBlock[];
  index: QaSourceBlockIndex | null;
  preferredPageNumber?: number;
}): QaSourceHoverTarget | null {
  const { payload, blocks, index, preferredPageNumber } = options;
  const text = normalizeWhitespace(payload.text ?? '');
  const citations = payload.citations ?? [];

  // 0. Explicit model-emitted verbatim source anchors: [[p.N|exact short quote]]
  const explicitAnchors = (payload.sourceAnchors ?? []).filter((a) => a.quote.trim().length >= 3);
  if (explicitAnchors.length > 0) {
    const primaryAnchor = explicitAnchors[0];
    const anchorQuoteLower = normalizeWhitespace(primaryAnchor.quote).toLowerCase();
    const anchorTokens = Array.from(new Set(extractTokensForLinkage(anchorQuoteLower)));
    const matchedBlockIds: string[] = [];

    if (index && index.items.length > 0) {
      const targetPageIdx = primaryAnchor.pageNumber ? primaryAnchor.pageNumber - 1 : undefined;
      let bestItem: IndexedBlock | null = null;
      let bestScore = 0;

      for (const item of index.items) {
        let score = 0;
        if (anchorQuoteLower.length >= 5 && item.combinedLower.includes(anchorQuoteLower)) {
          score += 20;
        } else if (anchorTokens.length > 0) {
          let hits = 0;
          for (const tok of anchorTokens) {
            if (item.tokens.has(tok)) hits += 1;
          }
          if (hits >= Math.min(2, anchorTokens.length)) {
            score += hits * 3 + (hits / anchorTokens.length) * 4;
          }
        }
        if (score <= 0) continue;
        if (targetPageIdx !== undefined) {
          if (item.block.pageIndex === targetPageIdx) score += 4;
          else if (Math.abs(item.block.pageIndex - targetPageIdx) === 1) score += 1;
        }
        if (score > bestScore) {
          bestScore = score;
          bestItem = item;
        }
      }
      if (bestItem && bestScore >= 6) {
        matchedBlockIds.push(bestItem.block.blockId);
      }
    }

    return {
      blockIds: matchedBlockIds,
      pageNumber: primaryAnchor.pageNumber,
      excerptText: primaryAnchor.quote,
      searchTerms: anchorTokens.slice(0, 12),
      matchKind: 'quote',
    };
  }

  // 1. Direct citation hover (e.g. hovering an inline [1] badge)
  if (payload.directCitation) {
    const blockId = resolveQaCitationToBlockId(payload.directCitation, blocks);
    const pageNumber =
      payload.directCitation.pageIndex !== null && payload.directCitation.pageIndex !== undefined
        ? payload.directCitation.pageIndex + 1
        : undefined;
    if (blockId || pageNumber || payload.directCitation.previewText) {
      return {
        blockIds: blockId ? [blockId] : [],
        pageNumber,
        excerptText: payload.directCitation.previewText?.trim() || undefined,
        matchKind: 'citation',
      };
    }
  }

  // 2. Inline citation labels found within the hovered paragraph/list item
  const labelSet = new Set<string>(payload.citationLabels ?? []);
  const inlineMatches = text.matchAll(/\[(\d+)\]/g);
  for (const match of inlineMatches) {
    if (match[1]) labelSet.add(match[1]);
  }

  if (labelSet.size > 0 && citations.length > 0) {
    const matchedCitations = citations.filter(
      (citation) => labelSet.has(citation.label) || labelSet.has(citation.id.replace(/^cite:/, '')),
    );
    if (matchedCitations.length > 0) {
      const blockIds: string[] = [];
      for (const citation of matchedCitations) {
        const blockId = resolveQaCitationToBlockId(citation, blocks);
        if (blockId && !blockIds.includes(blockId)) {
          blockIds.push(blockId);
        }
      }
      const firstCitation = matchedCitations[0];
      const pageNumber =
        firstCitation.pageIndex !== null && firstCitation.pageIndex !== undefined
          ? firstCitation.pageIndex + 1
          : undefined;
      return {
        blockIds: blockIds.slice(0, 3),
        pageNumber,
        excerptText: firstCitation.previewText?.trim() || undefined,
        matchKind: 'citation',
      };
    }
  }

  if (text.length < 8) {
    return null;
  }

  const pageHint = extractPageHintFromText(text);
  const quotedPhrases = extractQuotedPhrases(text);
  const queryAnchors = extractStructuralAnchors(text);
  const anchorPhrases = Array.from(
    new Set(queryAnchors.flatMap((anchor) => expandAnchorToSearchPhrases(anchor))),
  );
  const queryTokens = Array.from(new Set(extractTokensForLinkage(text)));
  const latinQueryTokens = queryTokens.filter((token) => !isCjkToken(token));
  const cjkQueryTokens = queryTokens.filter((token) => isCjkToken(token));

  // 3. Match against structured MinerU blocks (supports both original + translated text)
  if (index && index.items.length > 0) {
    const hintPageIndex = pageHint !== undefined ? pageHint - 1 : undefined;
    const preferredPageIndex =
      preferredPageNumber !== undefined && preferredPageNumber >= 1
        ? preferredPageNumber - 1
        : undefined;

    let bestItem: IndexedBlock | null = null;
    let bestScore = 0;
    let bestMatchKind: QaSourceHoverTarget['matchKind'] = 'lexical';
    let secondItem: IndexedBlock | null = null;
    let secondScore = 0;

    for (const item of index.items) {
      let score = 0;
      let hasQuoteHit = false;
      let hasAnchorHit = false;
      let latinHits = 0;
      let latinIdfSum = 0;
      let hasUniqueRareLatinHit = false;
      let cjkHits = 0;
      let cjkIdfSum = 0;

      for (const phrase of quotedPhrases) {
        const lowerPhrase = phrase.toLowerCase();
        if (item.combinedLower.includes(lowerPhrase)) {
          score += Math.min(14, 7 + lowerPhrase.length * 0.08);
          hasQuoteHit = true;
        }
      }

      for (const anchor of queryAnchors) {
        if (item.anchors.has(anchor)) {
          score += 5.0;
          hasAnchorHit = true;
          if (startsWithAnchorLabel(item.originalLower, anchor)) {
            score += 2.6;
          }
          if (
            (anchor.startsWith('fig:') && item.block.type === 'image') ||
            (anchor.startsWith('tab:') && item.block.type === 'table') ||
            (anchor.startsWith('eq:') && item.block.type === 'equation') ||
            (anchor.startsWith('sec:') && item.block.type === 'title')
          ) {
            score += 1.8;
          }
        }
      }

      for (const token of latinQueryTokens) {
        if (item.tokens.has(token)) {
          latinHits += 1;
          const idf = index.idfByToken.get(token) ?? 1;
          latinIdfSum += idf;
          const df = index.docFreqByToken.get(token) ?? 99;
          if (df === 1 && (token.length >= 5 || /[%0-9]/.test(token))) {
            hasUniqueRareLatinHit = true;
          }
        }
      }

      for (const token of cjkQueryTokens) {
        if (item.tokens.has(token)) {
          cjkHits += 1;
          cjkIdfSum += index.idfByToken.get(token) ?? 1;
        }
      }

      const latinScore =
        latinHits > 0
          ? (latinIdfSum / Math.sqrt(Math.max(2, Math.min(latinQueryTokens.length, 16)))) * 1.45
          : 0;
      const cjkScore =
        cjkHits > 0
          ? (cjkIdfSum / Math.sqrt(Math.max(4, Math.min(cjkQueryTokens.length, 24)))) * 1.35
          : 0;
      const lexicalScore = Math.max(latinScore, cjkScore) + Math.min(latinScore, cjkScore) * 0.35;
      score += lexicalScore;

      if (hintPageIndex !== undefined && item.block.pageIndex === hintPageIndex) {
        score += 2.5;
      } else if (preferredPageIndex !== undefined && item.block.pageIndex === preferredPageIndex && score > 2.0) {
        score += 0.45;
      }

      const totalHits = latinHits + cjkHits;
      const qualified =
        hasQuoteHit ||
        hasAnchorHit ||
        (totalHits >= 2 && score >= 3.2) ||
        (hasUniqueRareLatinHit && score >= 2.8);

      if (!qualified) continue;

      if (score > bestScore) {
        secondItem = bestItem;
        secondScore = bestScore;
        bestItem = item;
        bestScore = score;
        bestMatchKind = hasQuoteHit ? 'quote' : hasAnchorHit ? 'anchor' : 'lexical';
      } else if (score > secondScore) {
        secondItem = item;
        secondScore = score;
      }
    }

    if (bestItem && bestScore >= 2.8) {
      const blockIds = [bestItem.block.blockId];
      if (
        secondItem &&
        secondItem.block.pageIndex === bestItem.block.pageIndex &&
        Math.abs(secondItem.block.blockIndex - bestItem.block.blockIndex) <= 1 &&
        secondScore >= bestScore * 0.8
      ) {
        blockIds.push(secondItem.block.blockId);
      }

      return {
        blockIds,
        pageNumber: bestItem.block.pageIndex + 1,
        excerptText: quotedPhrases[0] || undefined,
        anchorKeys: queryAnchors.length > 0 ? queryAnchors : undefined,
        anchorPhrases: anchorPhrases.length > 0 ? anchorPhrases : undefined,
        searchTerms: latinQueryTokens.length > 0 ? latinQueryTokens.slice(0, 12) : undefined,
        matchKind: bestMatchKind,
      };
    }
  }

  // 4. Raw PDF fallback (when MinerU blocks aren't available or didn't match)
  if (quotedPhrases.length > 0) {
    return {
      blockIds: [],
      pageNumber: pageHint,
      excerptText: quotedPhrases[0],
      anchorKeys: queryAnchors.length > 0 ? queryAnchors : undefined,
      anchorPhrases: anchorPhrases.length > 0 ? anchorPhrases : undefined,
      searchTerms: latinQueryTokens.slice(0, 12),
      matchKind: 'quote',
    };
  }

  if (anchorPhrases.length > 0) {
    return {
      blockIds: [],
      pageNumber: pageHint,
      excerptText: anchorPhrases[0],
      anchorKeys: queryAnchors,
      anchorPhrases,
      searchTerms: latinQueryTokens.slice(0, 12),
      matchKind: 'anchor',
    };
  }

  const distinctiveLatin = latinQueryTokens.filter(
    (token) => token.length >= 3 || /[%0-9]/.test(token),
  );
  if (
    distinctiveLatin.length >= 2 ||
    (distinctiveLatin.length === 1 && (pageHint !== undefined || /[%0-9]/.test(distinctiveLatin[0])))
  ) {
    return {
      blockIds: [],
      pageNumber: pageHint,
      searchTerms: distinctiveLatin.slice(0, 12),
      matchKind: 'lexical',
    };
  }

  if (blocks.length === 0 && cjkQueryTokens.length >= 4) {
    return {
      blockIds: [],
      pageNumber: pageHint,
      searchTerms: cjkQueryTokens.slice(0, 12),
      matchKind: 'lexical',
    };
  }

  return null;
}
