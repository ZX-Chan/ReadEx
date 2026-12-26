import type { LiteraturePaper } from '../../types/library';
import type { BuddyLensPrompts, DocumentChatAttachment } from '../../types/reader';

export type ReaderLensKey =
  | 'default'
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
    key: 'reviewer',
    labelZh: '审稿人',
    labelEn: 'Reviewer',
    promptHintZh:
      '【视角：顶会审稿人】按严谨同行评审标准审视当前内容：逐项核对核心 Claim 与实验/证明证据是否闭环、基线是否公平且充分、消融与威胁有效性（threats to validity）是否缺失、哪些前提条件在实际场景可能失效；明确区分「硬伤」与「次要瑕疵」，并标注具体章节/图表与页码（如 p.4）。',
    promptHintEn:
      '[Lens: Top-Venue Reviewer] Audit this like a rigorous peer reviewer: check claim-to-evidence alignment, baseline fairness, missing ablations, hidden assumptions, and failure boundaries. Separate major flaws from minor issues, citing exact sections, tables, and pages (e.g., p.4).',
  },
  {
    key: 'reproduce',
    labelZh: '复现党',
    labelEn: 'Repro',
    promptHintZh:
      '【视角：从零复现工程师】假设你现在要亲手复现该文：提取可直接落地的实现清单——架构/算法关键步骤、目标函数与超参数、数据预处理与划分、评估口径及算力开销；单独列出「论文未交代清楚的复现暗坑」，每项尽量附原文页码。',
    promptHintEn:
      '[Lens: Reimplementation Engineer] Extract an actionable checklist to re-implement this from scratch: architecture/algorithm steps, losses and hyperparameters, data preprocessing/splits, evaluation protocol, and compute budget. Explicitly list underspecified details and reproduction traps with page citations.',
  },
  {
    key: 'related-work',
    labelZh: 'Related Work',
    labelEn: 'Related Work',
    promptHintZh:
      '【视角：撰写 Related Work】以客观克制的学术语体提炼可直接改写入论文 Related Work 的核心要素：该文解决的具体问题、核心技术路线（1–2 句）、代表性定量或理论结果、与同类方法的差异边界及明确局限。',
    promptHintEn:
      '[Lens: Related Work Drafting] Distill publication-ready notes for citing this paper in a Related Work section: exact problem addressed, core mechanism in 1-2 sentences, headline quantitative/theoretical result, and concrete boundary or limitation relative to neighboring work. Keep tone neutral and concise.',
  },
  {
    key: 'eli5',
    labelZh: '通俗讲解',
    labelEn: 'Plain',
    promptHintZh:
      '【视角：跨领域直觉拆解】面向聪明但非本细分方向的读者：第一句话点破核心直觉（「它到底巧妙在哪里」），随后用一个极简具体小例子把关键机制或公式走一遍，最后再映射回论文原本的正式记号；不堆砌未解释的术语。',
    promptHintEn:
      '[Lens: Intuitive Unpacking] Explain for a sharp reader outside this subfield: open with one sentence stating the core insight (what is the real trick?), walk through the mechanism or equation using a tiny concrete example, then map it back to the paper’s formal notation. No unexplained jargon.',
  },
  {
    key: 'symbols',
    labelZh: '符号词典',
    labelEn: 'Symbols',
    promptHintZh:
      '【视角：符号速查表】梳理当前段落或公式涉及的全部关键符号与算子，逐一回溯它们在文中的首次定义，用紧凑 Markdown 表格输出：符号（`$...$`）| 含义 | 类型/维度/取值范围 | 与其他变量的关系 | 首次定义页码（如 p.3）。',
    promptHintEn:
      '[Lens: Notation Reference] List every key symbol and operator in the passage/formula, traced back to its first definition in a compact Markdown table: Symbol (`$...$`) | Meaning | Type/Shape/Domain | Role & Relations | First Defined (e.g., p.3).',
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

export function matchLocalLibraryPaper(
  ref: ParsedPdfReference,
  allPapers: LiteraturePaper[],
): LiteraturePaper | null {
  const refNorm = normalizeMatchTitle(ref.searchTitle);
  const rawNorm = normalizeMatchTitle(ref.rawText);
  if (refNorm.length < 8) {
    return null;
  }

  for (const paper of allPapers) {
    const paperNorm = normalizeMatchTitle(paper.title);
    if (paperNorm.length < 8) {
      continue;
    }
    if (paperNorm === refNorm || (paperNorm.length >= 16 && rawNorm.includes(paperNorm))) {
      return paper;
    }
    const refTokens = new Set(refNorm.split(' ').filter((w) => w.length >= 3));
    const paperTokens = new Set(paperNorm.split(' ').filter((w) => w.length >= 3));
    if (refTokens.size >= 3 && paperTokens.size >= 3) {
      let overlap = 0;
      for (const t of paperTokens) {
        if (refTokens.has(t)) overlap += 1;
      }
      if (overlap / Math.max(refTokens.size, paperTokens.size) >= 0.82) {
        return paper;
      }
    }
  }
  return null;
}

export function buildAnnotationSummaryPrompt(input: {
  question: string;
  answer: string;
  quote?: string;
  locale: 'zh-CN' | 'en-US';
  customInstruction?: string;
}): string {
  const customHeader = input.customInstruction?.trim();
  const quoteBlock = input.quote?.trim()
    ? input.locale === 'en-US'
      ? `\nQuote:\n${input.quote.trim().slice(0, 800)}`
      : `\n原文/引文：\n${input.quote.trim().slice(0, 800)}`
    : '';
  if (input.locale === 'en-US') {
    const header = customHeader || [
      'Compress the reading Q&A below into a self-contained PDF margin note that makes sense weeks later without re-reading the chat.',
      'Constraints: <= 90 words total; no title banner or meta-commentary ("In this Q&A..."); preserve key symbols/formulas (`$...$`) and concrete conditions or numbers.',
      'Output strictly in two lines:',
      'Doubt: <1 sentence capturing the exact question or sticking point>',
      'Takeaway: <1-3 dense, self-contained core points>',
    ].join('\n');
    return [
      header,
      quoteBlock,
      `\nQuestion:\n${input.question.slice(0, 600)}`,
      `\nAnswer:\n${input.answer.slice(0, 2200)}`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  const header = customHeader || [
    '将下方阅读问答压缩成一条贴在 PDF 页边的批注，供数周后重读这篇论文时一眼唤醒记忆。',
    '要求：总字数 ≤ 140 字；直接陈述，不写标题和「本次问答讨论了…」等套话；保留关键符号/公式（行内 `$...$`）和关键条件或数字，脱离聊天记录也能独立看懂。',
    '严格按以下两段输出：',
    '疑惑：<1 句话还原当时卡住的问题或切入点>',
    '要点：<1~3 条高密度核心结论，用分号或短句隔开>',
  ].join('\n');
  return [
    header,
    quoteBlock,
    `\n提问：\n${input.question.slice(0, 600)}`,
    `\n回答：\n${input.answer.slice(0, 2200)}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildFallbackAnnotationNote(
  question: string,
  answer: string,
  locale: 'zh-CN' | 'en-US',
): string {
  const q = question.replace(/\s+/g, ' ').trim().slice(0, 90);
  const aClean = answer
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#>*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  if (locale === 'en-US') {
    return [q ? `Doubt: ${q}` : '', aClean ? `Takeaway: ${aClean}` : '']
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
