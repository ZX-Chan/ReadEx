import { normalizeDoi } from '../../../electron/backend/publicationIdentifiers.mjs';
import { DEFAULT_MARGIN_ANNOTATION_PROMPT_EN, DEFAULT_MARGIN_ANNOTATION_PROMPT_ZH } from './buddyPrompts.ts';
import type { LiteraturePaper } from '../../types/library';
import type { BuddyLensPrompts, DocumentChatAttachment } from '../../types/reader';

export type ReaderLensKey =
  | 'default'
  | 'brief'
  | 'reviewer'
  | 'reproduce'
  | 'related-work'
  | 'eli5'
  | 'symbols';

export interface ReaderLensOption {
  key: ReaderLensKey;
  labelZh: string;
  labelEn: string;
  promptHintZh: string;
  promptHintEn: string;
}

export const READER_LENSES: ReaderLensOption[] = [
  {
    key: 'default',
    labelZh: '默认',
    labelEn: 'Default',
    promptHintZh: '',
    promptHintEn: '',
  },
  {
    key: 'brief',
    labelZh: '简答',
    labelEn: 'Brief',
    promptHintZh: '最多三句话。第一句给出答案，接着用一处原文或数据说明依据。只保留会影响判断的限定。',
    promptHintEn: 'Use up to three sentences. Answer first, then give one supporting detail. Keep only caveats that change the answer.',
  },
  {
    key: 'reviewer',
    labelZh: '审稿人',
    labelEn: 'Reviewer',
    promptHintZh: '挑最影响结论的一项主张，对照论文证据，说明证据能支持到哪一步。若有其他解释，给一个能区分它们的实验。材料未展示的内容标为待核实。',
    promptHintEn: 'Choose the claim that matters most. State how far the evidence supports it. If another explanation fits, give one test that could distinguish the two. Flag what needs checking.',
  },
  {
    key: 'reproduce',
    labelZh: '复现实验',
    labelEn: 'Reproduce',
    promptHintZh: '围绕所问结果，按执行顺序列出最短复现路径。保留数据划分、关键参数、评估口径和可核对的中间结果。把需要另查的设置单列，不猜默认值。',
    promptHintEn: 'Give the shortest ordered path to reproduce the requested result. Keep splits, decisive settings, evaluation protocol and a checkpoint. List unresolved settings separately without guessing.',
  },
  {
    key: 'related-work',
    labelZh: '相关工作',
    labelEn: 'Related work',
    promptHintZh: '写一段可用于相关工作的短文。交代问题、做法和适用边界。有直接证据再写与已有方法的差异。保留论文标识，不编造作者、年份或优先权。',
    promptHintEn: 'Draft a short related-work paragraph. Explain the problem, approach and scope. Support any comparison with evidence. Keep paper identifiers and avoid unsupported claims of priority.',
  },
  {
    key: 'eli5',
    labelZh: '通俗讲解',
    labelEn: 'Plain language',
    promptHintZh: '用日常语言说清最关键的一步。举一个读者能跟着算或想的具体例子，标注示例值，再对应到文中的术语或符号。提醒类比在哪里失效。',
    promptHintEn: 'Explain the central step in plain language. Use a tiny worked example, mark invented values and connect them to the original terms or symbols. Note any limit of the analogy.',
  },
  {
    key: 'symbols',
    labelZh: '符号词典',
    labelEn: 'Symbols',
    promptHintZh: '优先解释读者问到的符号。一个符号直接说含义、作用和单位，多个符号才用短表。维度、范围和定义页以可见原文为准，同符号异义时分开解释。',
    promptHintEn: 'Start with the requested notation. Define a single symbol in prose, or use a compact table for several. Include roles, units, dimensions and definition pages only when supported. Separate overloaded meanings.',
  },
];

export function resolveReaderLensPrompt(
  lensKey: ReaderLensKey,
  locale: 'zh-CN' | 'en-US',
  customLenses?: Partial<BuddyLensPrompts> | null,
): string {
  if (lensKey === 'default') {
    return '';
  }
  const custom = customLenses?.[lensKey]?.trim();
  if (custom) {
    return custom;
  }
  const option = READER_LENSES.find((item) => item.key === lensKey);
  if (!option) {
    return '';
  }
  return locale === 'en-US' ? option.promptHintEn : option.promptHintZh;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were', 'been',
  'have', 'has', 'had', 'not', 'but', 'can', 'will', 'into', 'over', 'such', 'than',
  'then', 'they', 'their', 'them', 'also', 'more', 'most', 'very', 'only', 'using',
  'used', 'based', 'approach', 'method', 'paper', 'propose', 'proposed', 'model',
  'models', 'result', 'results', 'show', 'shows', 'learning', 'neural', 'network',
  'networks', 'data', 'task', 'tasks', 'performance', 'system', 'systems', 'novel',
  'via', 'towards', 'toward', 'study', 'analysis', 'framework', 'deep', 'large',
  '语言', '模型', '方法', '论文', '研究', '提出', '基于', '实现', '结果', '实验',
]);

function tokenizeText(input: string): string[] {
  const normalized = input.toLowerCase();
  const latinTokens = normalized.match(/[a-z][a-z0-9_-]{2,}/g) ?? [];
  const cjkChunks = normalized.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  const tokens: string[] = [];

  for (const token of latinTokens) {
    if (!STOP_WORDS.has(token)) {
      tokens.push(token);
    }
  }

  for (const chunk of cjkChunks) {
    if (chunk.length <= 4 && !STOP_WORDS.has(chunk)) {
      tokens.push(chunk);
    }
    for (let i = 0; i < chunk.length - 1; i += 1) {
      const bigram = chunk.slice(i, i + 2);
      if (!STOP_WORDS.has(bigram)) {
        tokens.push(bigram);
      }
    }
  }

  return tokens;
}

function buildPaperCorpus(paper: {
  title?: string | null;
  abstractText?: string | null;
  keywords?: string[];
  tags?: Array<string | { name: string }>;
  aiSummary?: string | null;
  publication?: string | null;
}): string {
  const tagNames = (paper.tags ?? []).map((t) => (typeof t === 'string' ? t : t.name));
  return [
    paper.title ?? '',
    paper.title ?? '',
    (paper.keywords ?? []).join(' '),
    tagNames.join(' '),
    paper.publication ?? '',
    paper.abstractText ?? '',
    (paper.aiSummary ?? '').slice(0, 600),
  ].join(' ');
}

/** Local title/author/identifier lookup, independent of the similarity threshold. */
export function compareCandidates(workspaceId: string, papers: LiteraturePaper[], query: string): LiteraturePaper[] {
  const text = query.normalize('NFKC').trim().toLowerCase();
  const words = text.split(/\s+/);
  const exact: LiteraturePaper[] = [];
  const other: LiteraturePaper[] = [];
  for (const paper of papers) {
    if (workspaceId === 'native-library:' + paper.id) continue;
    if (!text) {
      other.push(paper);
      continue;
    }
    const title = paper.title.normalize('NFKC').toLowerCase();
    const fields = [title, paper.translatedTitle, paper.year, paper.publication, paper.doi,
      ...(paper.authors ?? []).map(author => typeof author === 'string' ? author : author.name),
      ...(paper.tags ?? []).map(tag => tag.name)].join(' ').normalize('NFKC').toLowerCase();
    if (!words.every(word => /^[a-z]$/.test(word)
      ? fields.split(/[^a-z0-9]+/).includes(word)
      : fields.includes(word))) continue;
    if (title === text || paper.doi?.toLowerCase() === text) exact.push(paper);
    else other.push(paper);
  }
  return exact.concat(other);
}

export interface RelatedPaperMatch {
  paper: LiteraturePaper;
  score: number;
  sharedTerms: string[];
}

export function findRelatedLibraryPapers(
  current: {
    workspaceId: string;
    itemKey?: string;
    title: string;
    abstractText?: string;
    tags?: string[];
    aiSummary?: string;
  },
  allPapers: LiteraturePaper[],
  limit = 3,
): RelatedPaperMatch[] {
  const currentPaperId = current.workspaceId.startsWith('native-library:')
    ? current.workspaceId.slice('native-library:'.length)
    : current.itemKey ?? '';
  const currentRecord = allPapers.find((item) => item.id === currentPaperId);
  const queryText = buildPaperCorpus({
    title: currentRecord?.title || current.title,
    abstractText: currentRecord?.abstractText || current.abstractText,
    keywords: currentRecord?.keywords,
    tags: currentRecord?.tags || current.tags,
    aiSummary: currentRecord?.aiSummary || current.aiSummary,
    publication: currentRecord?.publication,
  });

  const candidates = allPapers.filter((item) => item.id !== currentPaperId);
  if (!queryText.trim() || candidates.length === 0) {
    return [];
  }

  const allDocs = [tokenizeText(queryText), ...candidates.map((p) => tokenizeText(buildPaperCorpus(p)))];
  const docFreq = new Map<string, number>();

  for (const tokens of allDocs) {
    const seen = new Set(tokens);
    for (const token of seen) {
      docFreq.set(token, (docFreq.get(token) ?? 0) + 1);
    }
  }

  const totalDocs = allDocs.length;
  const toVector = (tokens: string[]) => {
    const tf = new Map<string, number>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) ?? 0) + 1);
    }
    const vec = new Map<string, number>();
    let normSq = 0;
    for (const [token, count] of tf.entries()) {
      const idf = Math.log((totalDocs + 1) / ((docFreq.get(token) ?? 0) + 1)) + 1;
      const weight = (1 + Math.log(count)) * idf;
      vec.set(token, weight);
      normSq += weight * weight;
    }
    return { vec, norm: Math.sqrt(normSq) };
  };

  const queryVec = toVector(allDocs[0]);
  if (queryVec.norm === 0) {
    return [];
  }

  const matches: RelatedPaperMatch[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    const docVec = toVector(allDocs[i + 1]);
    if (docVec.norm === 0) {
      continue;
    }
    let dot = 0;
    const shared: Array<{ token: string; weight: number }> = [];
    for (const [token, qw] of queryVec.vec.entries()) {
      const dw = docVec.vec.get(token);
      if (dw) {
        const contribution = qw * dw;
        dot += contribution;
        shared.push({ token, weight: contribution });
      }
    }
    const score = dot / (queryVec.norm * docVec.norm);
    if (score > 0.03) {
      shared.sort((a, b) => b.weight - a.weight);
      matches.push({
        paper: candidates[i],
        score,
        sharedTerms: shared.slice(0, 4).map((s) => s.token),
      });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, limit);
}

export function buildPaperContextAttachment(
  paper: LiteraturePaper,
  locale: 'zh-CN' | 'en-US',
): DocumentChatAttachment {
  const summaryParts = [
    paper.publication || '',
    paper.year ? String(paper.year) : '',
  ].filter(Boolean);
  const textParts = [
    `Title: ${paper.title}`,
    paper.authors?.length
      ? `Authors: ${paper.authors.slice(0, 6).map((a) => (typeof a === 'string' ? a : a.name)).join(', ')}`
      : '',
    paper.publication ? `Venue: ${paper.publication}` : '',
    paper.year ? `Year: ${paper.year}` : '',
    paper.abstractText ? `Abstract:\n${paper.abstractText.slice(0, 1200)}` : '',
    paper.aiSummary ? `Overview:\n${paper.aiSummary.slice(0, 1600)}` : '',
  ].filter(Boolean);
  const textContent = textParts.join('\n');
  const shortTitle = paper.title.length > 26 ? `${paper.title.slice(0, 26)}…` : paper.title;

  return {
    id: `paper-${paper.id}`,
    kind: 'paper',
    name: shortTitle,
    mimeType: 'text/plain',
    size: textContent.length,
    textContent,
    summary:
      summaryParts.join(' · ') ||
      (locale === 'en-US' ? 'Library paper' : '库内文献'),
  };
}

export interface ParsedPdfReference {
  index?: number;
  rawText: string;
  searchTitle: string;
  year?: string;
}

function cleanRefSearchTitle(raw: string): string {
  const compact = raw.replace(/\s+/g, ' ').replace(/^\[\d+\]\s*|^\d+\.\s*/, '').trim();
  // Try quoted title first: "Title..."
  const quoted = compact.match(/[“"']([^”"']{12,180})[”"']/);
  if (quoted?.[1]) {
    return quoted[1].replace(/[.,;:\s]+$/, '').trim();
  }
  // Heuristic: Author et al. (2023). Title here. In Proceedings...
  const afterYear = compact.match(/\(\s*(?:19|20)\d{2}[a-z]?\s*\)\.?\s*([^.]{12,200})\./);
  if (afterYear?.[1]) {
    return afterYear[1].trim();
  }
  // Heuristic: Authors. Title here. In / Proceedings / arXiv / IEEE / ACM / Journal
  const segments = compact
    .split(/\.\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
  if (segments.length >= 2) {
    // Prefer the longest segment that doesn't look like an author list or venue
    const candidate = segments
      .slice(1, 4)
      .find((s) => !/^(?:in |proc\.|proceedings|ieee |acm |arxiv|springer|journal|conference|transactions)/i.test(s));
    if (candidate) {
      return candidate.replace(/[.,;:\s]+$/, '').trim();
    }
    return segments[1];
  }
  return compact.slice(0, 120);
}

export function extractPdfReferenceEntry(
  pdfText: string,
  query: string,
): ParsedPdfReference | null {
  const trimmedQuery = query.trim();
  if (!pdfText.trim() || !trimmedQuery) {
    return null;
  }

  // Locate the last "References" / "Bibliography" heading
  const refHeaderRegex = /\n\s*(?:\d+\.?\s*)?(?:references|bibliography)\s*\n/gi;
  let lastMatchIndex = -1;
  let match: RegExpExecArray | null = null;
  while ((match = refHeaderRegex.exec(pdfText)) !== null) {
    lastMatchIndex = match.index + match[0].length;
  }
  const refSection = lastMatchIndex >= 0 ? pdfText.slice(lastMatchIndex) : pdfText.slice(-16000);

  // Check if user entered a reference number like "17" or "[17]"
  const numMatch = trimmedQuery.match(/^\[?(\d{1,3})\]?$/);
  if (numMatch) {
    const targetNum = Number(numMatch[1]);
    const bracketPattern = new RegExp(
      `\\[${targetNum}\\]\\s*([\\s\\S]{15,520}?)(?=\\s*\\[\\d{1,3}\\]|\\n\\s*(?:appendix|acknowledg|$)|$)`,
      'i',
    );
    const dotPattern = new RegExp(
      `(?:^|\\n)\\s*${targetNum}\\.\\s+([\\s\\S]{15,520}?)(?=\\n\\s*\\d{1,3}\\.\\s+|\\n\\s*(?:appendix|acknowledg|$)|$)`,
      'i',
    );
    const found = refSection.match(bracketPattern) ?? refSection.match(dotPattern);
    if (!found?.[1]) {
      return null;
    }
    const rawText = found[1].replace(/-\s*\n\s*/g, '').replace(/\s+/g, ' ').trim();
    const yearMatch = rawText.match(/\b((?:19|20)\d{2})\b/);
    return {
      index: targetNum,
      rawText,
      searchTitle: cleanRefSearchTitle(rawText),
      year: yearMatch?.[1],
    };
  }

  // Otherwise keyword match inside References lines/entries
  const lowerQuery = trimmedQuery.toLowerCase();
  const entries = refSection.split(/(?=\[\d{1,3}\])|\n(?=\s*\d{1,3}\.\s+)/);
  const hit = entries.find((entry) => entry.toLowerCase().includes(lowerQuery));
  if (!hit) {
    return null;
  }
  const rawText = hit.replace(/-\s*\n\s*/g, '').replace(/\s+/g, ' ').trim().slice(0, 520);
  const idxMatch = rawText.match(/^\[?(\d{1,3})\]?\.?\s*/);
  const yearMatch = rawText.match(/\b((?:19|20)\d{2})\b/);
  return {
    index: idxMatch ? Number(idxMatch[1]) : undefined,
    rawText,
    searchTitle: cleanRefSearchTitle(rawText),
    year: yearMatch?.[1],
  };
}

function normalizeMatchTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
}

/** Compare the entire candidate set. A title fragment is not an identifier. */
export function resolveLocalReference(ref: ParsedPdfReference, papers: LiteraturePaper[]) {
  const dois = new Set((ref.rawText.match(/\b10\.\d{4,9}\/[^\s<>"，。；]+/gi) ?? [])
    .map(normalizeDoi).filter(Boolean));
  const doi = dois.size === 1 ? [...dois][0] : undefined;
  const title = normalizeMatchTitle(ref.searchTitle);
  const exact: LiteraturePaper[] = [];
  const possible: LiteraturePaper[] = [];
  const terms = new Set(title.split(' ').filter(word => word.length >= 3));
  const titleStart = ref.rawText.indexOf(ref.searchTitle);
  const authors = titleStart > 0 ? normalizeMatchTitle(ref.rawText.slice(0, titleStart)).split(' ') : [];
  for (const paper of papers) {
    const key = normalizeDoi(paper.doi) || (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(paper.url || '') ? normalizeDoi(paper.url) : '');
    if (key && dois.size) {
      if (dois.has(key)) (doi ? exact : possible).push(paper);
      continue;
    }
    const candidate = normalizeMatchTitle(paper.title);
    if (candidate.length < 8 || title.length < 8) continue;
    if (candidate === title) {
      const yearMatches = !ref.year || !paper.year || String(paper.year) === ref.year;
      const surnames = (paper.authors ?? []).map(a => normalizeMatchTitle(a.name ?? '').split(' ').pop() ?? '')
        .filter(name => name.length >= 3);
      const authorConflict = authors.some(name => name.length >= 3) && surnames.length && !surnames.some(name => authors.includes(name));
      (dois.size || !yearMatches || authorConflict ? possible : exact).push(paper);
    } else if (terms.size >= 3) {
      const words = new Set(candidate.split(' ').filter(word => word.length >= 3));
      const shared = [...words].filter(word => terms.has(word)).length;
      if (shared / Math.max(words.size, terms.size) >= 0.82) possible.push(paper);
    }
  }
  const sorted = (items: LiteraturePaper[]) => items.sort((a, b) => a.id.localeCompare(b.id));
  return {
    doi, conflictingIds: dois.size > 1,
    paper: exact.length === 1 ? exact[0] : null,
    candidates: exact.length === 1 ? [] : exact.length ? sorted(exact) : sorted(possible),
  };
}

export function matchLocalLibraryPaper(ref: ParsedPdfReference, papers: LiteraturePaper[]) {
  return resolveLocalReference(ref, papers).paper;
}

export function buildAnnotationSummaryPrompt(input: {
  question: string;
  answer: string;
  quote?: string;
  locale: 'zh-CN' | 'en-US';
  customInstruction?: string;
}): string {
  const en = input.locale === 'en-US';
  const instruction = input.customInstruction?.trim() ||
    (en ? DEFAULT_MARGIN_ANNOTATION_PROMPT_EN : DEFAULT_MARGIN_ANNOTATION_PROMPT_ZH);
  const quote = input.quote?.trim().slice(0, 800);
  const answer = input.answer.replace(/\[\[p\.\d+\|[^\]]+\]\]/gi, '').trim().slice(0, 2200);
  return [
    instruction,
    ...(quote ? [en ? 'Source' : '原文', quote] : []),
    en ? 'Reader question' : '读者问题', input.question.slice(0, 600),
    en ? 'Previous reply' : '已有回答', answer,
  ].join('\n');
}

export function buildFallbackAnnotationNote(
  question: string,
  answer: string,
  locale: 'zh-CN' | 'en-US',
): string {
  const q = question.replace(/\s+/g, ' ').trim().slice(0, 90);
  const aClean = answer
    .replace(/\[\[p\.\d+\|[^\]]+\]\]/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^\s*(?:#{1,6}|>|[-*])\s+/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  if (locale === 'en-US') {
    return [q ? `Question: ${q}` : '', aClean ? `Takeaway: ${aClean}` : '']
      .filter(Boolean)
      .join('\n');
  }
  return [q ? `疑惑：${q}` : '', aClean ? `要点：${aClean}` : '']
    .filter(Boolean)
    .join('\n');
}

/**
 * Turns standalone page mentions like `p.4`, `P.12`, or `第 4 页` outside code blocks
 * into markdown links `[p.4](#pq-page-4)` so the reader chat can jump straight to that page.
 */
export function injectPageJumpLinks(markdown: string): string {
  if (!markdown) {
    return markdown;
  }

  const segments = markdown.split(/(```[\s\S]*?```|`[^`\n]+`)/g);
  return segments
    .map((segment, index) => {
      // Odd indexes are fenced/inline code blocks
      if (index % 2 === 1) {
        return segment;
      }
      return segment.replace(
        /(?<![[\w/(])(?:第\s*(\d{1,3})\s*页|[Pp]\.\s*(\d{1,3})(?![\d.\w]))(?![^[]*\])/g,
        (full, zhPage, enPage) => {
          const page = Number(zhPage || enPage);
          if (!Number.isFinite(page) || page < 1 || page > 999) {
            return full;
          }
          return `[${full.trim()}](#pq-page-${page})`;
        },
      );
    })
    .join('');
}
