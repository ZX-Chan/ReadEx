import type {
  DocumentChatCitation,
  DocumentChatMessage,
} from '../../types/reader';

export interface QaSourceHoverTarget {
  blockIds: string[];
  pageNumber?: number;
  excerptText?: string;
  anchorKeys?: string[];
  anchorPhrases?: string[];
  searchTerms?: string[];
  matchKind: 'citation' | 'quote' | 'anchor' | 'lexical';
}

export interface QaPinnedLinkTarget extends QaSourceHoverTarget {
  messageId?: string;
  anchorKey?: string;
  label?: string;
}

export interface QaInlineSourceAnchor {
  pageNumber?: number;
  quote: string;
  anchorKey?: string;
}

export interface QaPassageHoverPayload {
  text: string;
  messageId?: string;
  anchorKey?: string;
  label?: string;
  citationLabels?: string[];
  citations?: DocumentChatCitation[];
  directCitation?: DocumentChatCitation | null;
  sourceAnchors?: QaInlineSourceAnchor[];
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
  matchStrength?: 'exact' | 'anchor' | 'lexical';
  pageOffset?: number;
}

export interface BuddyPageLinkRef {
  id: string;
  messageId: string;
  pageNumber: number;
  anchorKey?: string;
  quote?: string;
  snippet: string;
  kind: 'anchor' | 'citation' | 'page-mention' | 'user-quote';
}

export interface BuddySelectionMatch {
  messageId: string;
  anchorKey?: string;
  pageNumber?: number;
  snippet: string;
  score: number;
}

export const SOURCE_ANCHOR_PATTERN =
  /\[\[\s*(?:p\.?\s*(\d{1,4})|第\s*(\d{1,4})\s*页)\s*\|\s*([^\]\n]{3,160})\s*\]\]/gi;
const TRAILING_PARTIAL_ANCHOR_PATTERN =
  /\[\[\s*(?:p\.?\s*\d{0,4}|第\s*\d{0,4}\s*页?)(?:\|[^\]\n]*)?$/i;

export function normalizeWhitespace(input: string): string {
  return String(input ?? '').replace(/\s+/g, ' ').trim();
}

export function normalizePdfMatchText(input: string): string {
  return String(input ?? '')
    .normalize('NFKC')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/([a-z])-\s+([a-z])/gi, '$1$2')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeLooseAlnum(input: string): string {
  return normalizePdfMatchText(input)
    .replace(/[^a-z0-9\u4e00-\u9fff%.]+/g, ' ')
    .replace(/(?<!\d)\.(?!\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildQaAnchorKey(pageNumber: number | undefined, quote: string): string {
  return `${pageNumber ?? 0}:${normalizeLooseAlnum(quote).slice(0, 64)}`;
}

function cleanQuoteText(raw: string): string {
  return normalizeWhitespace(raw).replace(/^["'“「`]+|["'”」`]+$/g, '');
}

export function injectQaSourceAnchorLinks(content: string): string {
  if (!content) return content;
  SOURCE_ANCHOR_PATTERN.lastIndex = 0;
  const replaced = content.replace(
    SOURCE_ANCHOR_PATTERN,
    (_match, enPageRaw: string | undefined, zhPageRaw: string | undefined, quoteRaw: string) => {
      const pageNumber = Number(enPageRaw || zhPageRaw);
      const quote = cleanQuoteText(quoteRaw);
      if (!Number.isFinite(pageNumber) || pageNumber < 1 || !quote) {
        return '';
      }
      // Encode parentheses so a formula in a quote cannot close the Markdown link.
      const encoded = encodeURIComponent(quote).replace(/\(/g, '%28').replace(/\)/g, '%29');
      return ` [p.${pageNumber}](#pq-src-${pageNumber}-${encoded})`;
    },
  );
  return replaced.replace(TRAILING_PARTIAL_ANCHOR_PATTERN, '');
}

export function stripQaSourceAnchors(content: string): string {
  if (!content) return content;
  SOURCE_ANCHOR_PATTERN.lastIndex = 0;
  return content
    .replace(SOURCE_ANCHOR_PATTERN, '')
    .replace(TRAILING_PARTIAL_ANCHOR_PATTERN, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([,.;:!?，。；：！？])/g, '$1')
    .trim();
}

export function extractAllQaSourceAnchors(content: string): QaInlineSourceAnchor[] {
  if (!content) return [];
  const results: QaInlineSourceAnchor[] = [];
  const regex = new RegExp(SOURCE_ANCHOR_PATTERN.source, 'gi');
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content)) !== null) {
    const pageNumber = Number(match[1] || match[2]);
    const quote = cleanQuoteText(match[3] ?? '');
    if (!Number.isFinite(pageNumber) || pageNumber < 1 || quote.length < 3) {
      continue;
    }
    results.push({
      pageNumber,
      quote,
      anchorKey: buildQaAnchorKey(pageNumber, quote),
    });
  }
  return results;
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
    if (!quote) return null;
    return {
      pageNumber,
      quote,
      anchorKey: buildQaAnchorKey(pageNumber, quote),
    };
  } catch {
    return null;
  }
}

export const LINKAGE_STOP_WORDS = new Set([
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
  '论文', '文章', '作者', '研究', '方法', '模型', '结果', '实验', '部分', '内容',
  '可以', '通过', '使用', '进行', '以及', '但是', '如果', '因为', '所以', '主要',
  '包括', '其中', '相关', '基于', '实现', '提出', '用于', '具有', '不同', '问题',
  '分析', '总结', '如下', '这里', '这个', '那个', '我们', '他们', '它们', '一种',
  '整体', '结构', '清晰', '思路', '说明', '进一步', '了解', '补充', '帮助', '需要',
]);

export function isCjkToken(token: string): boolean {
  return /[\u4e00-\u9fff]/.test(token);
}

export function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractTokensForLinkage(input: string): string[] {
  const normalized = normalizePdfMatchText(input);
  const tokens: string[] = [];

  const latinMatches = normalized.match(/[a-z][a-z0-9_.-]{2,}|\d+(?:\.\d+)?%?/g) ?? [];
  for (const raw of latinMatches) {
    const token = raw.replace(/^[._-]+|[._-]+$/g, '');
    if (!token) continue;
    if (/^\d$/.test(token)) continue;
    if (token.length < 3 && !/\d/.test(token)) continue;
    if (!LINKAGE_STOP_WORDS.has(token)) {
      tokens.push(token);
    }
  }

  const cjkRuns = normalized.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  for (const run of cjkRuns) {
    if (run.length <= 4 && !LINKAGE_STOP_WORDS.has(run)) {
      tokens.push(run);
    }
    for (let i = 0; i < run.length - 1; i += 1) {
      const bigram = run.slice(i, i + 2);
      if (!LINKAGE_STOP_WORDS.has(bigram)) {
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
      return num.includes('.')
        ? [`section ${num}`, `sec. ${num}`, num, `第 ${num} 节`, `第${num}节`]
        : [`section ${num}`, `sec. ${num}`, `第 ${num} 节`, `第${num}节`];
    default:
      return [];
  }
}

export function buildAnchorRegex(phrase: string): RegExp {
  const trimmed = phrase.trim().toLowerCase();
  const escaped = escapeRegExp(trimmed).replace(/\\ /g, '\\s+');
  if (/[\u4e00-\u9fff]/.test(trimmed)) {
    return new RegExp(escaped, 'i');
  }
  const leadingBoundary = /^[a-z0-9]/i.test(trimmed) ? '\\b' : '';
  const trailingBoundary = /[a-z0-9]$/i.test(trimmed) ? '\\b' : '';
  return new RegExp(`${leadingBoundary}${escaped}${trailingBoundary}`, 'i');
}

export function startsWithAnchorLabel(textLower: string, anchor: string): boolean {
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

function joinNormalizedParts(parts: string[]): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .replace(/([a-z])-\s+([a-z])/gi, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function sliceMatchesNeedle(
  normalizedSpans: string[],
  looseSpans: string[],
  start: number,
  end: number,
  shortExactNeedle: string,
  shortExactLoose: string,
): boolean {
  const combined = joinNormalizedParts(normalizedSpans.slice(start, end + 1));
  if (shortExactNeedle && combined.includes(shortExactNeedle)) return true;
  if (shortExactLoose.length >= 8) {
    const combinedLoose = normalizeLooseAlnum(looseSpans.slice(start, end + 1).join(' '));
    if (combinedLoose.includes(shortExactLoose)) return true;
  }
  return false;
}

function sliceMatchesAnchor(
  normalizedSpans: string[],
  start: number,
  end: number,
  anchorRegexes: Array<{ phrase: string; regex: RegExp }>,
): boolean {
  if (anchorRegexes.length === 0) return false;
  const combined = joinNormalizedParts(normalizedSpans.slice(start, end + 1));
  return anchorRegexes.some(({ regex }) => regex.test(combined));
}

function spanHasAnyQueryToken(tokenSet: Set<string>, queryTokens: string[]): boolean {
  for (const tok of queryTokens) {
    if (tokenSet.has(tok)) return true;
  }
  return false;
}

function trimMatchedSpanIndexes(options: {
  start: number;
  end: number;
  normalizedSpans: string[];
  looseSpans: string[];
  spanTokenSets: Set<string>[];
  hasExactQuote: boolean;
  hasAnchorHit: boolean;
  shortExactNeedle: string;
  shortExactLoose: string;
  anchorRegexes: Array<{ phrase: string; regex: RegExp }>;
  queryTokens: string[];
}): number[] {
  let { start, end } = options;
  const {
    normalizedSpans,
    looseSpans,
    spanTokenSets,
    hasExactQuote,
    hasAnchorHit,
    shortExactNeedle,
    shortExactLoose,
    anchorRegexes,
    queryTokens,
  } = options;

  // Always drop blank leading/trailing spans first
  while (start < end && !normalizedSpans[start]) start += 1;
  while (end > start && !normalizedSpans[end]) end -= 1;

  if (hasExactQuote) {
    while (
      start < end &&
      sliceMatchesNeedle(normalizedSpans, looseSpans, start + 1, end, shortExactNeedle, shortExactLoose)
    ) {
      start += 1;
    }
    while (
      end > start &&
      sliceMatchesNeedle(normalizedSpans, looseSpans, start, end - 1, shortExactNeedle, shortExactLoose)
    ) {
      end -= 1;
    }
  } else {
    while (start < end) {
      const dropForToken = !spanHasAnyQueryToken(spanTokenSets[start], queryTokens);
      const keepForAnchor =
        hasAnchorHit && !sliceMatchesAnchor(normalizedSpans, start + 1, end, anchorRegexes);
      if (!normalizedSpans[start] || (dropForToken && !keepForAnchor)) {
        start += 1;
      } else {
        break;
      }
    }
    while (end > start) {
      const dropForToken = !spanHasAnyQueryToken(spanTokenSets[end], queryTokens);
      const keepForAnchor =
        hasAnchorHit && !sliceMatchesAnchor(normalizedSpans, start, end - 1, anchorRegexes);
      if (!normalizedSpans[end] || (dropForToken && !keepForAnchor)) {
        end -= 1;
      } else {
        break;
      }
    }
  }

  const indexes: number[] = [];
  for (let idx = start; idx <= end; idx += 1) {
    if (normalizedSpans[idx]) indexes.push(idx);
  }
  return indexes.length > 0 ? indexes : [start];
}

export function matchPdfTextSpansForQaTarget(
  pages: PdfPageTextSpansInput[],
  target: QaSourceHoverTarget | null,
  options: { allowPageFallback?: boolean } = {},
): PdfTextSpanMatchResult | null {
  if (!target || pages.length === 0) {
    return null;
  }

  const allowPageFallback = options.allowPageFallback !== false;
  const excerptNormalized = normalizePdfMatchText(target.excerptText ?? '');
  const shortExactNeedle = excerptNormalized.length >= 6 ? excerptNormalized.slice(0, 72) : '';
  const excerptLoose = normalizeLooseAlnum(target.excerptText ?? '');
  const shortExactLoose = excerptLoose.length >= 8 ? excerptLoose.slice(0, 72) : '';
  const anchorPhrases = (target.anchorPhrases ?? [])
    .map((phrase) => normalizePdfMatchText(phrase))
    .filter(Boolean);
  const anchorRegexes = anchorPhrases.map((phrase) => ({
    phrase,
    regex: buildAnchorRegex(phrase),
  }));
  const queryTokens = Array.from(
    new Set([
      ...extractTokensForLinkage(excerptNormalized),
      ...(target.searchTerms ?? []).map((term) => normalizePdfMatchText(term)).filter(Boolean),
    ]),
  );

  if (!shortExactNeedle && shortExactLoose.length < 8 && anchorRegexes.length === 0 && queryTokens.length === 0) {
    return null;
  }

  // Compute document-wide IDF across ALL provided pages so scores stay stable across tiers.
  const docFreq = new Map<string, number>();
  let totalSpans = 0;

  const tokenizedPages = pages.map((page) => {
    const normalizedSpans = page.spans.map((raw) => normalizePdfMatchText(raw));
    const looseSpans = page.spans.map((raw) => normalizeLooseAlnum(raw));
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
      looseSpans,
      spanTokenSets,
    };
  });

  const idfByToken = new Map<string, number>();
  const denomBase = Math.max(1, totalSpans);
  for (const [token, df] of docFreq.entries()) {
    idfByToken.set(token, Math.log((denomBase + 1) / (df + 1)) + 1);
  }

  const maxCombinedLen = Math.max(260, shortExactNeedle.length * 2.5);
  const maxWindow = 18;

  const scoreCandidatePages = (
    subsetPages: typeof tokenizedPages,
    tier: 'exact-page' | 'adjacent-page' | 'other-page',
  ): PdfTextSpanMatchResult | null => {
    let bestMatch: PdfTextSpanMatchResult | null = null;
    const pageBonus = tier === 'exact-page' ? 3.5 : tier === 'adjacent-page' ? 1.2 : 0;

    for (const page of subsetPages) {
      const { normalizedSpans, looseSpans, spanTokenSets } = page;
      const spanCountTotal = normalizedSpans.length;
      if (spanCountTotal === 0) continue;

      const visibilityBonus = page.visible ? 0.4 : 0;
      const windowLimit = Math.min(maxWindow, spanCountTotal);

      for (let start = 0; start < spanCountTotal; start += 1) {
        if (!normalizedSpans[start]) continue;
        let combined = '';
        let combinedLoose = '';
        const windowTokens = new Set<string>();

        for (let end = start; end < Math.min(spanCountTotal, start + windowLimit); end += 1) {
          const seg = normalizedSpans[end];
          if (!seg) continue;
          combined = combined ? joinNormalizedParts([combined, seg]) : seg;
          const looseSeg = looseSpans[end];
          if (looseSeg) {
            combinedLoose = combinedLoose ? `${combinedLoose} ${looseSeg}` : looseSeg;
          }
          for (const tok of spanTokenSets[end]) {
            windowTokens.add(tok);
          }

          let hasExactQuote = false;
          let hasAnchorHit = false;
          let rawScore = 0;

          if (
            (shortExactNeedle && combined.includes(shortExactNeedle)) ||
            (shortExactLoose.length >= 8 && combinedLoose.includes(shortExactLoose))
          ) {
            hasExactQuote = true;
            rawScore += 18;
          }

          for (const { regex } of anchorRegexes) {
            if (regex.test(combined)) {
              hasAnchorHit = true;
              rawScore += 10.5;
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

          let qualified = false;
          if (tier === 'exact-page') {
            qualified =
              hasExactQuote ||
              hasAnchorHit ||
              (hits >= 2 && rawScore >= 5.2) ||
              (hits === 1 && hasUniqueMetricOrId && target.pageNumber !== undefined && rawScore >= 3.2);
          } else if (tier === 'adjacent-page') {
            qualified = hasExactQuote || hasAnchorHit || (hits >= 2 && rawScore >= 6.0);
          } else {
            qualified = hasExactQuote || hasAnchorHit || (hits >= 3 && rawScore >= 7.5);
          }

          if (qualified) {
            const spanCount = end - start + 1;
            const totalScore = rawScore + pageBonus + visibilityBonus - spanCount * 0.08;
            if (!bestMatch || totalScore > bestMatch.score) {
              const spanIndexes = trimMatchedSpanIndexes({
                start,
                end,
                normalizedSpans,
                looseSpans,
                spanTokenSets,
                hasExactQuote,
                hasAnchorHit,
                shortExactNeedle,
                shortExactLoose,
                anchorRegexes,
                queryTokens,
              });
              const matchStrength: PdfTextSpanMatchResult['matchStrength'] = hasExactQuote
                ? 'exact'
                : hasAnchorHit
                  ? 'anchor'
                  : 'lexical';
              bestMatch = {
                pageNumber: page.pageNumber,
                spanIndexes,
                score: totalScore,
                matchStrength,
                pageOffset: target.pageNumber ? page.pageNumber - target.pageNumber : 0,
              };
            }
          }

          if (combined.length > maxCombinedLen) {
            break;
          }
        }
      }
    }

    return bestMatch;
  };

  if (!target.pageNumber) {
    return scoreCandidatePages(tokenizedPages, 'exact-page');
  }

  const exactPages = tokenizedPages.filter((p) => p.pageNumber === target.pageNumber);
  const exactResult = exactPages.length > 0 ? scoreCandidatePages(exactPages, 'exact-page') : null;
  if (exactResult && (exactResult.matchStrength === 'exact' || exactResult.matchStrength === 'anchor')) {
    return exactResult;
  }

  if (!allowPageFallback) {
    return exactResult;
  }

  const adjacentPages = tokenizedPages.filter((p) => Math.abs(p.pageNumber - target.pageNumber!) === 1);
  const adjacentResult = adjacentPages.length > 0 ? scoreCandidatePages(adjacentPages, 'adjacent-page') : null;
  if (adjacentResult && (adjacentResult.matchStrength === 'exact' || adjacentResult.matchStrength === 'anchor')) {
    return adjacentResult;
  }
  if (exactResult) {
    return exactResult;
  }
  if (adjacentResult) {
    return adjacentResult;
  }

  const otherPages = tokenizedPages.filter((p) => Math.abs(p.pageNumber - target.pageNumber!) > 1);
  if (otherPages.length === 0) {
    return null;
  }
  return scoreCandidatePages(otherPages, 'other-page');
}

function makeSnippet(text: string, maxLen = 48): string {
  const cleaned = normalizeWhitespace(stripQaSourceAnchors(text))
    .replace(/[#*_`>]+/g, '')
    .trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}…` : cleaned;
}

export function buildBuddyPageLinkIndex(
  messages: DocumentChatMessage[],
): Map<number, BuddyPageLinkRef[]> {
  const byPage = new Map<number, BuddyPageLinkRef[]>();
  const seenKeys = new Set<string>();

  const pushRef = (ref: BuddyPageLinkRef) => {
    const key = `${ref.messageId}:${ref.pageNumber}:${ref.anchorKey ?? ref.kind}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    const list = byPage.get(ref.pageNumber) ?? [];
    list.push(ref);
    byPage.set(ref.pageNumber, list);
  };

  for (let i = 0; i < messages.length; i += 1) {
    const message = messages[i];
    if (message.role === 'user') {
      const nextAssistant = messages.slice(i + 1).find((m) => m.role === 'assistant');
      if (!nextAssistant || !message.attachments?.length) continue;
      for (const attachment of message.attachments) {
        if (attachment.kind !== 'quote') continue;
        const pageNumber = attachment.pdfLocation?.pageNumber;
        if (!pageNumber || pageNumber < 1) continue;
        const quote = normalizeWhitespace(attachment.textContent || attachment.summary || '');
        pushRef({
          id: `uq:${nextAssistant.id}:${pageNumber}:${attachment.id}`,
          messageId: nextAssistant.id,
          pageNumber,
          anchorKey: quote ? buildQaAnchorKey(pageNumber, quote) : undefined,
          quote: quote || undefined,
          snippet: makeSnippet(quote || attachment.name || `p.${pageNumber}`),
          kind: 'user-quote',
        });
      }
      continue;
    }

    if (message.role !== 'assistant') continue;
    const rawContent = message.content ?? '';
    const anchorOrCitationPages = new Set<number>();

    const anchors = extractAllQaSourceAnchors(rawContent);
    for (let aIdx = 0; aIdx < anchors.length; aIdx += 1) {
      const anchor = anchors[aIdx];
      if (!anchor.pageNumber || anchor.pageNumber < 1) continue;
      anchorOrCitationPages.add(anchor.pageNumber);
      pushRef({
        id: `an:${message.id}:${anchor.pageNumber}:${aIdx}`,
        messageId: message.id,
        pageNumber: anchor.pageNumber,
        anchorKey: anchor.anchorKey,
        quote: anchor.quote,
        snippet: makeSnippet(anchor.quote),
        kind: 'anchor',
      });
    }

    for (const citation of message.citations ?? []) {
      if (citation.pageIndex === null || citation.pageIndex === undefined) continue;
      const pageNumber = citation.pageIndex + 1;
      if (pageNumber < 1) continue;
      anchorOrCitationPages.add(pageNumber);
      pushRef({
        id: `ci:${message.id}:${pageNumber}:${citation.id}`,
        messageId: message.id,
        pageNumber,
        quote: citation.previewText?.trim() || undefined,
        snippet: makeSnippet(citation.previewText || `[${citation.label}]`),
        kind: 'citation',
      });
    }

    const stripped = stripQaSourceAnchors(rawContent);
    const pageMentionRegex = /(?<![[\w/(])(?:第\s*(\d{1,3})\s*页|[Pp]\.\s*(\d{1,3})(?![\d.\w]))/g;
    let mention: RegExpExecArray | null;
    while ((mention = pageMentionRegex.exec(stripped)) !== null) {
      const pageNumber = Number(mention[1] || mention[2]);
      if (!Number.isFinite(pageNumber) || pageNumber < 1 || pageNumber > 999) continue;
      if (anchorOrCitationPages.has(pageNumber)) continue;
      anchorOrCitationPages.add(pageNumber);
      const start = Math.max(0, mention.index - 18);
      const end = Math.min(stripped.length, mention.index + 32);
      pushRef({
        id: `pm:${message.id}:${pageNumber}`,
        messageId: message.id,
        pageNumber,
        snippet: makeSnippet(stripped.slice(start, end)),
        kind: 'page-mention',
      });
    }
  }

  return byPage;
}

export function findBuddyMatchesForPdfSelection(
  messages: DocumentChatMessage[],
  pageNumber: number | undefined,
  selectedText: string,
): BuddySelectionMatch | null {
  const selLoose = normalizeLooseAlnum(selectedText);
  if (selLoose.length < 6) {
    return null;
  }
  const selNeedle = selLoose.slice(0, 64);
  const selTokens = new Set(extractTokensForLinkage(selectedText));
  const selAnchors = new Set(extractStructuralAnchors(selectedText));

  // Build IDF over assistant messages
  const assistantEntries: Array<{
    message: DocumentChatMessage;
    precedingUser?: DocumentChatMessage;
    tokens: Set<string>;
    anchors: QaInlineSourceAnchor[];
    structural: Set<string>;
  }> = [];
  const docFreq = new Map<string, number>();

  for (let i = 0; i < messages.length; i += 1) {
    const msg = messages[i];
    if (msg.role !== 'assistant') continue;
    const precedingUser = i > 0 && messages[i - 1]?.role === 'user' ? messages[i - 1] : undefined;
    const rawText = msg.content ?? '';
    const tokens = new Set(extractTokensForLinkage(rawText));
    for (const t of tokens) {
      docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    }
    assistantEntries.push({
      message: msg,
      precedingUser,
      tokens,
      anchors: extractAllQaSourceAnchors(rawText),
      structural: new Set(extractStructuralAnchors(rawText)),
    });
  }

  if (assistantEntries.length === 0) return null;

  const totalDocs = Math.max(1, assistantEntries.length);
  const idf = (tok: string) => Math.log((totalDocs + 1) / ((docFreq.get(tok) ?? 0) + 1)) + 1;

  let best: BuddySelectionMatch | null = null;

  for (const entry of assistantEntries) {
    let score = 0;
    let bestAnchorKey: string | undefined;
    let snippet = makeSnippet(entry.message.content ?? '', 56);
    let refsCurrentPage = false;

    for (const anchor of entry.anchors) {
      if (pageNumber && anchor.pageNumber === pageNumber) refsCurrentPage = true;
      const aqLoose = normalizeLooseAlnum(anchor.quote);
      if (
        aqLoose.length >= 6 &&
        (selLoose.includes(aqLoose) || aqLoose.includes(selNeedle))
      ) {
        score += 20;
        bestAnchorKey = anchor.anchorKey;
        snippet = makeSnippet(anchor.quote, 56);
      } else if (aqLoose.length >= 6) {
        const aqTokens = extractTokensForLinkage(anchor.quote);
        let overlap = 0;
        for (const tok of aqTokens) {
          if (selTokens.has(tok)) overlap += 1;
        }
        if (overlap >= 2) {
          score += overlap * 3.5;
          if (!bestAnchorKey) bestAnchorKey = anchor.anchorKey;
        }
      }
    }

    for (const citation of entry.message.citations ?? []) {
      if (pageNumber && citation.pageIndex !== null && citation.pageIndex !== undefined && citation.pageIndex + 1 === pageNumber) {
        refsCurrentPage = true;
      }
      const citLoose = normalizeLooseAlnum(citation.previewText ?? '');
      if (
        citLoose.length >= 8 &&
        (selLoose.includes(citLoose.slice(0, 48)) || citLoose.includes(selNeedle))
      ) {
        score += 12;
        if (!bestAnchorKey && citation.previewText) {
          snippet = makeSnippet(citation.previewText, 56);
        }
      }
    }

    for (const att of entry.precedingUser?.attachments ?? []) {
      if (att.kind !== 'quote') continue;
      if (pageNumber && att.pdfLocation?.pageNumber === pageNumber) refsCurrentPage = true;
      const attLoose = normalizeLooseAlnum(att.textContent || att.summary || '');
      if (
        attLoose.length >= 8 &&
        (selLoose.includes(attLoose.slice(0, 48)) || attLoose.includes(selNeedle))
      ) {
        score += 16;
        if (!bestAnchorKey) snippet = makeSnippet(att.textContent || att.summary || '', 56);
      }
    }

    for (const sa of selAnchors) {
      if (entry.structural.has(sa)) {
        score += 8;
      }
    }

    let idfSum = 0;
    let tokHits = 0;
    for (const tok of selTokens) {
      if (entry.tokens.has(tok)) {
        tokHits += 1;
        idfSum += idf(tok);
      }
    }
    if (tokHits >= 2) {
      score += idfSum * 1.1;
    } else if (tokHits === 1 && idf(Array.from(selTokens).find((t) => entry.tokens.has(t))!) >= 1.5) {
      score += idfSum * 0.6;
    }

    if (pageNumber && refsCurrentPage && score > 0) {
      score += 3;
    }

    if (score >= 5.5 && (!best || score > best.score)) {
      best = {
        messageId: entry.message.id,
        anchorKey: bestAnchorKey,
        pageNumber,
        snippet,
        score,
      };
    }
  }

  return best;
}
