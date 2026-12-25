import type {
  DocumentChatCitation,
  PositionedMineruBlock,
  TranslationMap,
} from '../../types/reader';
import { extractTextFromMineruBlock } from '../../services/mineru';

export interface QaSourceHoverTarget {
  blockIds: string[];
  pageNumber?: number;
  excerptText?: string;
  anchorKeys?: string[];
  anchorPhrases?: string[];
  searchTerms?: string[];
  matchKind: 'citation' | 'quote' | 'anchor' | 'lexical';
}

export interface QaInlineSourceAnchor {
  pageNumber?: number;
  quote: string;
}

export interface QaPassageHoverPayload {
  text: string;
  citationLabels?: string[];
  citations?: DocumentChatCitation[];
  directCitation?: DocumentChatCitation | null;
  sourceAnchors?: QaInlineSourceAnchor[];
}

const SOURCE_ANCHOR_PATTERN = /\[\[\s*p\.?\s*(\d{1,4})\s*\|\s*([^\]\n]{3,160})\s*\]\]/gi;
const TRAILING_PARTIAL_ANCHOR_PATTERN = /\[\[\s*p\.?\s*\d{0,4}(?:\|[^\]\n]*)?$/i;

export function injectQaSourceAnchorLinks(content: string): string {
  if (!content) return content;
  const replaced = content.replace(
    SOURCE_ANCHOR_PATTERN,
    (_match, pageRaw: string, quoteRaw: string) => {
      const pageNumber = Number(pageRaw);
      const quote = normalizeWhitespace(quoteRaw).replace(/^["'“「`]+|["'”」`]+$/g, '');
      if (!Number.isFinite(pageNumber) || pageNumber < 1 || !quote) {
        return '';
      }
      const encoded = encodeURIComponent(quote.slice(0, 120));
      return ` [p.${pageNumber}](#pq-src-${pageNumber}-${encoded})`;
    },
  );
  return replaced.replace(TRAILING_PARTIAL_ANCHOR_PATTERN, '');
}

export function stripQaSourceAnchors(content: string): string {
  if (!content) return content;
  return content
    .replace(SOURCE_ANCHOR_PATTERN, '')
    .replace(TRAILING_PARTIAL_ANCHOR_PATTERN, '')
    .replace(/[ \t]+([,.;:!?，。；：！？])/g, '$1')
    .trim();
}

export function parseQaSourceAnchorHref(href: string): QaInlineSourceAnchor | null {
  if (!href || !href.startsWith('#pq-src-')) return null;
  const rest = href.slice('#pq-src-'.length);
  const dashIndex = rest.indexOf('-');
  if (dashIndex <= 0) return null;
  const pageNumber = Number(rest.slice(0, dashIndex));
  const encodedQuote = rest.slice(dashIndex + 1);
  if (!Number.isFinite(pageNumber) || pageNumber < 1 || !encodedQuote) return null;
  try {
    const quote = normalizeWhitespace(decodeURIComponent(encodedQuote));
    return quote ? { pageNumber, quote } : null;
  } catch {
    return null;
  }
}

export interface PdfPageTextSpansInput {
  pageNumber: number;
  visible?: boolean;
  spans: string[];
}

export interface PdfTextSpanMatchResult {
  pageNumber: number;
  spanIndexes: number[];
  score: number;
}

const STOP_WORDS = new Set([
  // 2-letter and common English function words
  'in', 'of', 'to', 'is', 'on', 'at', 'by', 'as', 'it', 'we', 'be', 'or', 'an', 'if',
  'no', 'so', 'up', 'do', 'he', 'my', 'us', 'me', 'et', 'al', 'vs', 'eg', 'ie', 'ai',
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'been',
  'have', 'has', 'had', 'not', 'but', 'can', 'will', 'into', 'over', 'such', 'than',
  'then', 'they', 'their', 'them', 'also', 'more', 'most', 'very', 'only', 'using',
  'used', 'use', 'uses', 'based', 'approach', 'method', 'methods', 'paper', 'propose',
  'proposed', 'model', 'models', 'result', 'results', 'show', 'shows', 'shown',
  'learning', 'system', 'systems', 'via', 'towards', 'toward', 'study', 'analysis',
  'framework', 'work', 'works', 'section', 'figure', 'table', 'equation', 'page',
  'fig', 'tab', 'eq', 'sec', 'which', 'where', 'when', 'what', 'how', 'why', 'about',
  'between', 'through', 'during', 'before', 'after', 'above', 'below', 'each', 'other',
  'some', 'these', 'those', 'there', 'here', 'both', 'many', 'much', 'well', 'may',
  'might', 'could', 'would', 'should', 'must', 'does', 'did', 'one', 'two', 'three',
  'first', 'second', 'third', 'new', 'high', 'low', 'data', 'set', 'sets', 'case',
  'however', 'therefore', 'while', 'since', 'because', 'although', 'whereas', 'thus',
  'hence', 'within', 'without', 'under', 'across', 'among', 'given', 'make', 'made',
  'take', 'need', 'find', 'found', 'give', 'gives', 'same', 'next', 'last', 'even',
  'just', 'different', 'similar', 'general', 'simple', 'large', 'small', 'better',
  'best', 'main', 'key', 'core', 'full', 'real', 'true', 'false', 'number', 'value',
  'values', 'part', 'step', 'form', 'type', 'time', 'line', 'code', 'state', 'input',
  'output', 'task', 'tasks', 'problem', 'example', 'process', 'function',
  // Common Chinese stopwords & conversational filler
  '论文', '文章', '作者', '研究', '方法', '模型', '结果', '实验', '部分', '内容',
  '可以', '通过', '使用', '进行', '以及', '但是', '如果', '因为', '所以', '主要',
  '包括', '其中', '相关', '基于', '实现', '提出', '用于', '具有', '不同', '问题',
  '分析', '总结', '如下', '这里', '这个', '那个', '我们', '他们', '它们', '一种',
  '整体', '结构', '清晰', '思路', '说明', '进一步', '了解', '补充', '帮助', '需要',
]);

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

function normalizeWhitespace(input: string): string {
  return input.replace(/\s+/g, ' ').trim();
}

function isCjkToken(token: string): boolean {
  return /[\u4e00-\u9fff]/.test(token);
}

function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractTokensForLinkage(input: string): string[] {
  const normalized = input.toLowerCase();
  const tokens: string[] = [];

  // Latin technical identifiers (>= 3 chars) or explicit numbers/percentages (e.g. 94.4%, 18, 2.5x)
  const latinMatches = normalized.match(/[a-z][a-z0-9_.-]{2,}|\d+(?:\.\d+)?%?/g) ?? [];
  for (const raw of latinMatches) {
    const token = raw.replace(/^[._-]+|[._-]+$/g, '');
    if (!token) continue;
    // Skip bare single-digit integers (too noisy)
    if (/^\d$/.test(token)) continue;
    if (token.length < 3 && !/\d/.test(token)) continue;
    if (!STOP_WORDS.has(token)) {
      tokens.push(token);
    }
  }

  // CJK 2-char bigrams for Chinese translations & queries
  const cjkRuns = normalized.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  for (const run of cjkRuns) {
    if (run.length <= 4 && !STOP_WORDS.has(run)) {
      tokens.push(run);
    }
    for (let i = 0; i < run.length - 1; i += 1) {
      const bigram = run.slice(i, i + 2);
      if (!STOP_WORDS.has(bigram)) {
        tokens.push(bigram);
      }
    }
  }

  return tokens;
}

export function extractStructuralAnchors(input: string): string[] {
  const anchors = new Set<string>();
  const patterns: Array<[RegExp, string]> = [
    [/(?:\bfig(?:ure)?\.?\s*|图\s*)(\d+[a-z]?)\b/gi, 'fig'],
    [/(?:\btab(?:le)?\.?\s*|表\s*)(\d+[a-z]?)\b/gi, 'tab'],
    [/(?:\beq(?:uation)?\.?\s*\(?|公式\s*\(?)(\d+(?:\.\d+)?)\)?/gi, 'eq'],
    [/(?:\btheorem\s*|定理\s*)(\d+(?:\.\d+)?)/gi, 'thm'],
    [/(?:\blemma\s*|引理\s*)(\d+(?:\.\d+)?)/gi, 'lem'],
    [/(?:\balgorithm\s*|算法\s*)(\d+(?:\.\d+)?)/gi, 'alg'],
    [/(?:\bsec(?:tion)?\.?\s*|第\s*)(\d+(?:\.\d+)*)(?:\s*节)/gi, 'sec'],
    [/\bsec(?:tion)?\.?\s*(\d+(?:\.\d+)*)\b/gi, 'sec'],
  ];

  for (const [regex, prefix] of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(input)) !== null) {
      const num = (match[1] ?? '').toLowerCase();
      if (num) {
        anchors.add(`${prefix}:${num}`);
      }
    }
  }

  return Array.from(anchors);
}

export function expandAnchorToSearchPhrases(anchor: string): string[] {
  const [prefix, num] = anchor.split(':');
  if (!prefix || !num) return [];
  switch (prefix) {
    case 'fig':
      return [`figure ${num}`, `fig. ${num}`, `fig ${num}`, `图 ${num}`, `图${num}`];
    case 'tab':
      return [`table ${num}`, `tab. ${num}`, `tab ${num}`, `表 ${num}`, `表${num}`];
    case 'eq':
      return [`equation ${num}`, `eq. ${num}`, `eq. (${num})`, `(${num})`, `公式 ${num}`, `公式${num}`];
    case 'thm':
      return [`theorem ${num}`, `thm. ${num}`, `定理 ${num}`, `定理${num}`];
    case 'lem':
      return [`lemma ${num}`, `引理 ${num}`, `引理${num}`];
    case 'alg':
      return [`algorithm ${num}`, `算法 ${num}`, `算法${num}`];
    case 'sec':
      // Only match explicit section labels (never bare "3 " which matches arbitrary numbers!)
      return num.includes('.')
        ? [`section ${num}`, `sec. ${num}`, num, `第 ${num} 节`, `第${num}节`]
        : [`section ${num}`, `sec. ${num}`, `第 ${num} 节`, `第${num}节`];
    default:
      return [];
  }
}

function buildAnchorRegex(phrase: string): RegExp {
  const trimmed = phrase.trim().toLowerCase();
  const escaped = escapeRegExp(trimmed).replace(/\\ /g, '\\s+');
  if (/[\u4e00-\u9fff]/.test(trimmed)) {
    return new RegExp(escaped, 'i');
  }
  const leadingBoundary = /^[a-z0-9]/i.test(trimmed) ? '\\b' : '';
  const trailingBoundary = /[a-z0-9]$/i.test(trimmed) ? '\\b' : '';
  return new RegExp(`${leadingBoundary}${escaped}${trailingBoundary}`, 'i');
}

function startsWithAnchorLabel(textLower: string, anchor: string): boolean {
  const phrases = expandAnchorToSearchPhrases(anchor);
  return phrases.some((phrase) => {
    const escaped = escapeRegExp(phrase.trim().toLowerCase()).replace(/\\ /g, '\\s+');
    return new RegExp(`^\\s*${escaped}(?:\\b|[:.\\s（(]|$)`, 'i').test(textLower);
  });
}

export function extractPageHintFromText(input: string): number | undefined {
  const match =
    input.match(/(?:\bp\.?\s*|\bpage\s+|第\s*)(\d{1,3})(?:\s*页)?\b/i) ??
    input.match(/第\s*(\d{1,3})\s*页/);
  if (!match?.[1]) return undefined;
  const pageNum = Number(match[1]);
  return Number.isFinite(pageNum) && pageNum >= 1 ? pageNum : undefined;
}

export function extractQuotedPhrases(input: string): string[] {
  const phrases: string[] = [];
  const patterns = [
    /"([^"\n]{6,140})"/g,
    /“([^”\n]{6,140})”/g,
    /「([^」\n]{6,140})」/g,
    /`([^`\n]{5,120})`/g,
  ];
  for (const regex of patterns) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(input)) !== null) {
      const cleaned = normalizeWhitespace(match[1] ?? '');
      if (cleaned.length >= 5) {
        phrases.push(cleaned);
      }
    }
  }
  return phrases;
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
      // Strict precision gate: quote hit, anchor hit, >= 2 meaningful token hits,
      // or a single unique-in-document technical identifier/metric (df === 1).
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

  // 4. Raw PDF fallback (when MinerU blocks aren't available or didn't match):
  // Pass quotes, bilingual anchor phrases, or distinctive terms to matchPdfTextSpansForQaTarget.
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

  // Require >= 2 distinctive Latin/numeric terms (or 1 numeric/percentage + pageHint) to avoid noisy highlights.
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

/**
 * High-precision PDF.js textLayer span matcher used on raw PDFs (no MinerU blocks).
 * Computes document-wide IDF across rendered spans and uses whole-word token matching
 * + word-bounded anchor regexes so common words never highlight random lines.
 */
export function matchPdfTextSpansForQaTarget(
  pages: PdfPageTextSpansInput[],
  target: QaSourceHoverTarget | null,
): PdfTextSpanMatchResult | null {
  if (!target || pages.length === 0) {
    return null;
  }

  const candidatePages = target.pageNumber
    ? pages.filter((page) => page.pageNumber === target.pageNumber)
    : pages;
  if (candidatePages.length === 0) {
    return null;
  }

  const excerptNormalized = normalizeWhitespace(target.excerptText ?? '').toLowerCase();
  const shortExactNeedle = excerptNormalized.length >= 8 ? excerptNormalized.slice(0, 56) : '';
  const anchorPhrases = (target.anchorPhrases ?? [])
    .map((phrase) => phrase.trim().toLowerCase())
    .filter(Boolean);
  const anchorRegexes = anchorPhrases.map((phrase) => ({
    phrase,
    regex: buildAnchorRegex(phrase),
  }));
  const queryTokens = Array.from(
    new Set([
      ...extractTokensForLinkage(excerptNormalized),
      ...(target.searchTerms ?? []).map((term) => term.trim().toLowerCase()).filter(Boolean),
    ]),
  );

  if (!shortExactNeedle && anchorRegexes.length === 0 && queryTokens.length === 0) {
    return null;
  }

  // Pre-tokenize every span and compute document-level IDF across all provided pages.
  const docFreq = new Map<string, number>();
  let totalSpans = 0;

  const tokenizedPages = candidatePages.map((page) => {
    const normalizedSpans = page.spans.map((raw) => normalizeWhitespace(raw).toLowerCase());
    const spanTokenSets = normalizedSpans.map((text) => {
      const set = new Set(extractTokensForLinkage(text));
      totalSpans += 1;
      for (const token of set) {
        docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
      }
      return set;
    });
    return {
      pageNumber: page.pageNumber,
      visible: Boolean(page.visible),
      normalizedSpans,
      spanTokenSets,
    };
  });

  const idfByToken = new Map<string, number>();
  const denomBase = Math.max(1, totalSpans);
  for (const [token, df] of docFreq.entries()) {
    idfByToken.set(token, Math.log((denomBase + 1) / (df + 1)) + 1);
  }

  let bestMatch: PdfTextSpanMatchResult | null = null;

  for (const page of tokenizedPages) {
    const { normalizedSpans, spanTokenSets } = page;
    const spanCountTotal = normalizedSpans.length;
    if (spanCountTotal === 0) continue;

    const visibilityBonus = page.visible ? 0.6 : 0;
    const maxWindow = Math.min(6, spanCountTotal);

    for (let start = 0; start < spanCountTotal; start += 1) {
      let combined = '';
      const windowTokens = new Set<string>();

      for (let end = start; end < Math.min(spanCountTotal, start + maxWindow); end += 1) {
        const seg = normalizedSpans[end];
        if (!seg) continue;
        combined = combined ? `${combined} ${seg}` : seg;
        for (const tok of spanTokenSets[end]) {
          windowTokens.add(tok);
        }

        let hasExactQuote = false;
        let hasAnchorHit = false;
        let rawScore = 0;

        if (shortExactNeedle && combined.includes(shortExactNeedle)) {
          hasExactQuote = true;
          rawScore += 16;
        }

        for (const { regex } of anchorRegexes) {
          if (regex.test(combined)) {
            hasAnchorHit = true;
            rawScore += 10.5;
            // Prefer captions/headings that start with the anchor label (e.g. "Figure 3: ...")
            if (target.anchorKeys?.some((key) => startsWithAnchorLabel(normalizedSpans[start], key))) {
              rawScore += 2.8;
            }
            break;
          }
        }

        let hits = 0;
        let idfSum = 0;
        let hasUniqueMetricOrId = false;

        for (const token of queryTokens) {
          if (windowTokens.has(token)) {
            hits += 1;
            const idf = idfByToken.get(token) ?? 1;
            idfSum += idf;
            const df = docFreq.get(token) ?? 99;
            if (df <= 2 && (/[%0-9]/.test(token) || token.length >= 6)) {
              hasUniqueMetricOrId = true;
            }
          }
        }

        if (hits >= 2) {
          rawScore += idfSum * 1.15;
        } else if (hits === 1 && hasUniqueMetricOrId && target.pageNumber !== undefined) {
          rawScore += idfSum * 1.1;
        }

        // Strict precision gate to prevent false highlights on unrelated lines.
        const qualified =
          hasExactQuote ||
          hasAnchorHit ||
          (hits >= 2 && rawScore >= 5.2) ||
          (hits === 1 && hasUniqueMetricOrId && target.pageNumber !== undefined && rawScore >= 3.2);

        if (!qualified) continue;

        const spanCount = end - start + 1;
        const totalScore = rawScore + visibilityBonus - spanCount * 0.12;

        if (!bestMatch || totalScore > bestMatch.score) {
          const spanIndexes: number[] = [];
          for (let idx = start; idx <= end; idx += 1) {
            spanIndexes.push(idx);
          }
          bestMatch = {
            pageNumber: page.pageNumber,
            spanIndexes,
            score: totalScore,
          };
        }
      }
    }
  }

  return bestMatch;
}
