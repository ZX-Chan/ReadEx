/** A tab-local text index. Page numbers always refer to PDF pages, including gaps. */
export interface BuddyPage {
  number: number;
  text: string;
}

export interface BuddyPassage {
  page: number;
  start: number;
  text: string;
  heading?: string;
  /** Section and immediately adjacent subsection headings, for retrieval. */
  headings?: string;
  sectionId: number;
}

export interface BuddyIndex {
  pages: Map<number, BuddyPage>;
  passages: BuddyPassage[];
  search: (query: string, limit?: number) => BuddyPassage[];
  fullText: string;
  fullTokens: number;
}

function tokenCost(char: string) {
  return char.charCodeAt(0) > 127 ? .95 : /[\w\s]/.test(char) ? .25 : .65;
}

// Approximate input, never reported as a provider's usage count.
export function estimateTextTokens(text: string): number {
  if (!text) return 0;
  let cost = 0;
  for (const char of text) {
    cost += tokenCost(char);
  }
  return Math.ceil(cost);
}

const commonHeading = /^(?:abstract|introduction|motivation|background|related (?:work|studies)|preliminaries|problem (?:formulation|statement)|methods?|methodology|approach|model|implementation|evaluation|experiments?(?: and results)?|experimental (?:setup|results)|results(?: and discussion)?|analysis|ablation stud(?:y|ies)|discussion|limitations?|conclusions?(?: and future work)?|references|appendix(?: [a-z])?|摘要|引言|绪论|背景|相关工作|研究方法|方法|实验(?:设置|结果)?|结果与分析|讨论|局限性|结论|参考文献|附录)$/i;

export function readHeading(line: string): string | undefined {
  const text = line.replace(/\s+/g, ' ').trim().replace(/\s*[:：]$/, '');
  if (text.length > 88 || /[。!?！？;；=]|[.,，]$/.test(text)) return;
  if (commonHeading.test(text)) return text;
  // A line of author initials can look like an appendix ("A. Lin · S. Chen").
  if (/^[A-Z]\.\s+\p{Lu}/u.test(text) && /(?:[,·•&]|\band\b)\s*[A-Z]\.\s+\p{Lu}/u.test(text)) return;
  const numbered = text.match(/^(?:(?:[1-9]\d?(?:\.\d{1,2}){0,3}|[IVX]{2,5})(?:[.、)]\s*|\s+|(?=[\u3400-\u9fff]))|[A-Z][.、)]\s*|第[一二三四五六七八九十百\d]+[章节]\s*)(.+)$/u);
  if (numbered && /^[A-Z\u3400-\u9fff]/.test(numbered[1]) && numbered[1].length >= 2 &&
      numbered[1].split(' ').length <= 11) return text;
}

function parsePages(source: string) {
  const pages = new Map<number, BuddyPage>();
  const headers = [...source.matchAll(/^# Page (\d+)[ \t]*\r?$/gm)];
  if (!headers.length && source.trim()) pages.set(1, { number: 1, text: source.trim() });
  headers.forEach((header, i) => {
    const number = Number(header[1]);
    const text = source.slice(header.index! + header[0].length, headers[i + 1]?.index).trim();
    if (number > 0 && text) pages.set(number, { number, text });
  });
  // Print headers often precede the next section title. Counting their
  // running page number as body text would attach a spurious extra page.
  const keyFor = (line: string) => {
    if (!line || line.length > 90 || /[。！？.!?]$/.test(line) || readHeading(line)) return '';
    return line.replace(/^\d+\s+|\s+\d+$/g, '').replace(/\s+/g, ' ').trim();
  };
  const edges = new Map<string, number>();
  for (const { text } of pages.values()) {
    const lines = text.split(/\r?\n/);
    if (lines.length < 2) continue;
    for (const edge of new Set([keyFor(lines[0]), keyFor(lines[lines.length - 1])])) {
      if (edge) edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  const repeated = (line: string) => /^(?:page\s*)?\d{1,4}$/i.test(line) ||
    (edges.get(keyFor(line)) ?? 0) >= Math.max(3, Math.ceil(pages.size * .35));
  for (const [number, page] of pages) {
    const lines = page.text.split(/\r?\n/);
    if (lines.length > 1 && repeated(lines[0])) lines.shift();
    if (repeated(lines[lines.length - 1])) lines.pop();
    page.text = lines.join('\n').trim();
    if (!page.text) pages.delete(number);
  }
  return pages;
}

/** Return a prefix within the estimated budget, preserving surrogate pairs. */
export function tokenPrefix(text: string, budget: number): string {
  let cost = 0;
  let end = 0;
  for (const char of text) {
    cost += tokenCost(char);
    if (cost > budget) break;
    end += char.length;
  }
  return text.slice(0, end);
}

function splitPassages(pages: Map<number, BuddyPage>) {
  const passages: BuddyPassage[] = [];
  let sectionId = 0;
  let heading: string | undefined;
  let headings: string | undefined;
  for (const { number: page, text } of pages.values()) {
    let start = 0;
    let headingEnd = -1;
    const flush = (end: number) => {
      while (start < end) {
        const part = tokenPrefix(text.slice(start, Math.min(end, start + 1360)), 320);
        let length = part.length;
        if (start + length < end) {
          const preview = part.slice(0, length);
          const boundary = Math.max(...['. ', '? ', '。', '！', '？', '\n'].map(s => preview.lastIndexOf(s)));
          if (boundary > length * .55) length = boundary + 1;
          else if (preview.lastIndexOf(' ') > length * .8) length = preview.lastIndexOf(' ') + 1;
        }
        const body = part.slice(0, length).trimEnd();
        if (body.trim()) passages.push({ page, start, text: body, sectionId, heading, headings });
        start += length;
        while (start < end && /\s/.test(text[start])) start++;
      }
    };
    for (const line of text.matchAll(/^.+$/gm)) {
      const title = readHeading(line[0]);
      if (title) {
        // Keep "3 Experiments / 3.1 Setup" together with the following text.
        // A heading in isolation would otherwise win the short-passage boost.
        const adjacent = headingEnd >= 0 && line.index! - start <= 128 &&
          !text.slice(headingEnd, line.index).trim();
        if (!adjacent) flush(line.index!);
        headings = adjacent ? headings + '\n' + title : title;
        headingEnd = line.index! + line[0].length;
        sectionId++;
        heading = title;
      }
    }
    flush(text.length);
  }
  return passages;
}

const stop = new Set('a an are as at and about be can do does for from how in is it of on or our that the their this to we what where which who why with you your paper page section please explain 这个 这里 这些 什么 怎么 如何 为什 么是 这篇 论文 文中 进行 作者 一下 解释 是否 以及 其中 可以'.split(' '));

function terms(text: string) {
  const words = text.normalize('NFKC').toLowerCase().match(/[a-z0-9]+(?:[-_][a-z0-9]+)*|[\u3400-\u9fff]+|[α-ω]/gu) ?? [];
  const tokens: string[] = [];
  for (const word of words) {
    if (word.length > 1 && /[\u3400-\u9fff]/.test(word)) {
      for (let i = 0; i + 1 < word.length; i++) {
        const pair = word.slice(i, i + 2);
        if (!stop.has(pair)) tokens.push(pair);
      }
    } else if (!stop.has(word)) {
      tokens.push(word);
      if (word.includes('-')) tokens.push(...word.split('-').filter(t => t.length > 2));
    }
  }
  return tokens;
}

// Common Chinese query terms for English-language papers.
const synonyms: Array<[RegExp, string]> = [
  [/实验|效果|结果|指标|性能|评估|对比/, 'experiments experimental evaluation results performance'],
  [/消融|去掉|移除|删掉|去除/, 'ablation removing without'],
  [/训练|超参|学习率|复现/, 'training hyperparameters setup implementation'],
  [/数据集|语料/, 'datasets dataset corpus'],
  [/基线|基准/, 'baseline baselines benchmark'],
  [/创新|贡献|动机|目的|核心问题|摘要/, 'abstract introduction propose contributions'],
  [/方法|原理|架构|算法/, 'method approach architecture algorithm'],
  [/缺陷|局限|不足|限制|改进/, 'limitations discussion future'],
  [/公式|损失|定义|变量|符号|参数/, 'define denote loss equation parameters'],
  [/结论|总结|概括/, 'abstract conclusion conclusions'],
  [/准确率/, 'accuracy'], [/召回/, 'recall'], [/表\s*\d/, 'table'], [/图\s*\d/, 'figure fig'],
];

export function createTextSearch<T extends { text: string }>(passages: T[]) {
  const postings = new Map<string, Map<number, number>>();
  const lengths = passages.map((p, id) => {
    const words = terms(p.text);
    for (const token of words) {
      let ids = postings.get(token);
      if (!ids) postings.set(token, ids = new Map());
      ids.set(id, (ids.get(id) ?? 0) + 1);
    }
    return words.length;
  });
  const mean = lengths.reduce((n, size) => n + size, 0) / lengths.length || 1;
  return (query: string, limit = 6) => {
    const weights = new Map<string, number>();
    for (const [pattern, replacement] of synonyms) {
      if (pattern.test(query)) for (const word of terms(replacement)) weights.set(word, .8);
    }
    for (const word of terms(query).slice(0, 80)) weights.set(word, 1);
    const scores = new Map<number, number>();
    // BM25, k1 = 1.2, b = 0.75.
    for (const [word, weight] of weights) {
      const ids = postings.get(word);
      if (!ids) continue;
      const idf = Math.log(1 + (passages.length - ids.size + .5) / (ids.size + .5));
      for (const [id, tf] of ids) {
        const score = weight * idf * tf * 2.2 / (tf + 1.2 * (.25 + .75 * lengths[id] / mean));
        scores.set(id, (scores.get(id) ?? 0) + score);
      }
    }
    const ranked = [...scores].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const minimum = (ranked[0]?.[1] ?? 0) * .22;
    return ranked.filter(([, score]) => score >= minimum)
      .slice(0, limit).map(([id]) => passages[id]);
  };
}

export function buildBuddyIndex(source: string): BuddyIndex {
  const pages = parsePages(source);
  const passages = splitPassages(pages);
  let search: BuddyIndex['search'] | undefined;
  return {
    pages, passages,
    fullText: source,
    fullTokens: estimateTextTokens(source),
    search: (query, limit) => query.trim() ? (search ??= createTextSearch(passages))(query, limit) : [],
  };
}

/** Keep an attached paper distinct from the open PDF and its jump targets. */
export function excerptAttachedPdf(source: string) {
  const { passages } = buildBuddyIndex(source);
  const chosen = new Set<BuddyPassage>();
  const preferred = [
    /abstract|摘要/i, /results?|evaluation|experiment|结果|实验|评估/i,
    /conclusion|discussion|结论|讨论/i, /method|approach|方法/i,
  ];
  for (const heading of preferred) {
    const match = passages.find(p => heading.test(p.headings ?? ''));
    if (match) chosen.add(match);
  }
  const main = passages.filter(p => !/references|bibliography|参考文献/i.test(p.heading ?? ''));
  if (main.length) {
    for (const fraction of [0, .4, .7, .92]) chosen.add(main[Math.floor(main.length * fraction)]);
  }
  const pages = new Map<number, BuddyPassage[]>();
  let budget = 1400;
  for (const passage of new Set([...chosen, ...main])) {
    const cost = estimateTextTokens(passage.text) + 12;
    if (cost > budget) continue;
    const page = pages.get(passage.page) ?? [];
    page.push(passage);
    pages.set(passage.page, page);
    budget -= cost;
    if (budget < 30) break;
  }
  const numbers = [...pages.keys()].sort((a, b) => a - b);
  return {
    pages: numbers,
    text: numbers.map(n => {
      const body = pages.get(n)!.sort((a, b) => a.start - b.start).map(p => p.text).join('\n[…]\n');
      return '[Attached PDF, page ' + n + ']\n' + body;
    }).join('\n\n'),
  };
}

export function findReadingOffset(index: BuddyIndex, page: number, needle = '', ratio = 0) {
  const source = index.pages.get(page)?.text;
  if (!source) return;
  const key = needle.replace(/\s+/g, ' ').trim().slice(0, 100);
  const first = key.length >= 3 ? source.indexOf(key) : -1;
  const target = Math.floor(Math.min(1, Math.max(0, ratio)) * source.length);
  let exact = first;
  if (first >= 0 && ratio > 0) {
    for (let next = source.indexOf(key, first + 1); next >= 0; next = source.indexOf(key, next + 1)) {
      if (Math.abs(next - target) < Math.abs(exact - target)) exact = next;
      if (next > target) break;
    }
  }
  return exact >= 0 ? exact : target;
}

export function findReadingPassage(index: BuddyIndex, page: number, needle = '', ratio = 0, offset?: number) {
  const position = offset ?? findReadingOffset(index, page, needle, ratio);
  if (position === undefined) return;
  const onPage = index.passages.filter(p => p.page === page);
  return onPage.reduce((best, p) => p.start <= position ? p : best, onPage[0]);
}

export interface ReadingFragment {
  page: number;
  start: number;
  text: string;
}

const pageFragments = new WeakMap<BuddyPage, ReadingFragment[]>();

/** A PDF text layer does not expose semantic paragraphs. Prefer sentence
 * endings at physical line breaks, retaining the existing 320-token ceiling.
 * Offsets stay in the page's original text, including line breaks. */
export function readingFragments(index: BuddyIndex, page: number): readonly ReadingFragment[] {
  const source = index.pages.get(page);
  if (!source) return [];
  const cached = pageFragments.get(source);
  if (cached) return cached;
  const fragments: ReadingFragment[] = [];
  const hasLayout = /\r?\n\r?\n/.test(source.text);
  for (const passage of index.passages) {
    if (passage.page !== page) continue;
    let start = 0;
    const flush = (end: number) => {
      const text = passage.text.slice(start, end).trimEnd();
      if (text.trim()) fragments.push({ page, start: passage.start + start, text });
      start = end;
      while (/\s/.test(passage.text[start] ?? '')) start++;
    };
    for (const match of passage.text.matchAll(/(?:\r?\n)+/g)) {
      const run = passage.text.slice(start, match.index).trimEnd();
      const hardBreak = match[0].split('\n').length > 2;
      const equation = /[=≈∝∑∫].*\(\d+[a-z]?\)$/i.test(run);
      const sentence = !hasLayout && run.length >= 12 && /[.?!！？。][”’"')\]]?$/.test(run) &&
        !/(?:\b(?:fig|eq|ref|e\.g|i\.e|et al)|\b[A-Z])\.$/i.test(run);
      if ((hardBreak || sentence || equation) &&
          run.split(/\r?\n/).some(line => line.trim() && !readHeading(line))) flush(match.index!);
    }
    flush(passage.text.length);
  }
  pageFragments.set(source, fragments);
  return fragments;
}

export function fragmentAt(index: BuddyIndex, page: number, offset: number, exact = false) {
  const fragments = readingFragments(index, page);
  let i = fragments.length - 1;
  while (i >= 0 && fragments[i].start > offset) i--;
  if (i < 0 || (exact && fragments[i].start !== offset)) return;
  return { current: fragments[i], previous: fragments[i - 1], next: fragments[i + 1], number: i + 1, count: fragments.length };
}

// Printed Chinese can be split into single-character runs, with ordinary
// glyphs encoded as Kangxi radicals. Keep a reversible map to the original
// PDF text so passage offsets, citations and numbers stay unchanged.
function compactHan(source: string) {
  const offsets: number[] = [];
  const text = source.replace(/[\u2f00-\u2fd5]/g, char => char.normalize('NFKC'));
  let result = '';
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ' && (
      /[，。！？；：、）】」』]/.test(text[i + 1] ?? '') ||
      (/[\u3400-\u9fff，。！？；：、（【「『]/.test(text[i - 1] ?? '') && /[\u3400-\u9fff]/.test(text[i + 1] ?? ''))
    )) continue;
    offsets.push(i);
    result += text[i];
  }
  return { text: result, offsets };
}

const guidePages = new WeakMap<BuddyPage, ReturnType<typeof compactHan>>();

function pointedOffset(page: BuddyPage, line: string, lineChar: number) {
  const han = /[\u2f00-\u2fd5\u3400-\u9fff]/.test(line);
  const needle = han ? compactHan(line) : undefined;
  const key = needle?.text ?? line;
  if (key.length < 3) return;
  let source = han ? guidePages.get(page) : undefined;
  if (han && !source) {
    source = compactHan(page.text);
    guidePages.set(page, source);
  }
  const text = source?.text ?? page.text;
  const at = text.indexOf(key);
  if (at < 0 || text.indexOf(key, at + 1) >= 0) return;
  const point = Math.max(0, Math.min(line.length - 1, lineChar));
  const hit = needle ? needle.offsets.findIndex(i => i >= point) : point;
  if (hit < 0) return;
  return source ? source.offsets[at + hit] : at + hit;
}

/** A guide quote must be grounded in the pointed line, never the page-ratio
 * fallback. Stay within the paragraph and token bound already used by Buddy. */
export function guidedSentence(index: BuddyIndex, page: number, line: string, lineChar: number) {
  const source = index.pages.get(page);
  if (!source) return;
  const focus = pointedOffset(source, line, lineChar);
  if (focus === undefined) return;
  const fragment = fragmentAt(index, page, focus)?.current;
  if (!fragment || focus >= fragment.start + fragment.text.length) return;
  const text = fragment.text;
  const at = focus - fragment.start;
  let start = 0;
  for (const row of text.matchAll(/^.+$/gm)) {
    if (row.index! > at) break;
    if (readHeading(row[0]) || /[=≈∝∑∫].*\(\d+[a-z]?\)$/i.test(row[0])) {
      start = row.index! + row[0].length;
    }
  }
  if (start > at) return;
  for (const mark of text.matchAll(/[.?!。！？]+[”’"')\]）】」』]*/gu)) {
    const end = mark.index! + mark[0].length;
    if (end <= start) continue;
    if (mark[0] === '.' && (
      /[\w]/.test(text[end] ?? '') ||
      /(?:\b(?:figs?|eqs?|refs?|sec|pp?|dr|prof|mr|mrs|ms|vs|e\.g|i\.e|et al)|\b[A-Z])\.$/i.test(text.slice(start, end))
    )) continue;
    if (end <= at) {
      start = end;
      continue;
    }
    // A passage can start halfway through a sentence at the token limit.
    if (!start && fragment.start > 0) {
      const before = source.text.slice(0, fragment.start);
      if (!/(?:[.!?。！？][”’"')\]）】」』]*\s*|\n\s*\n\s*)$/u.test(before)) return;
    }
    const raw = text.slice(start, end);
    const flat = raw.trim().replace(/\s+/g, ' ');
    const quote = /[\u2f00-\u2fd5\u3400-\u9fff]/.test(flat) ? compactHan(flat).text : flat;
    if (quote.length < 3 || !/[\p{L}]/u.test(quote)) return;
    return { page, start: fragment.start + start + raw.length - raw.trimStart().length, text: quote };
  }
}

export interface TermOccurrence {
  page: number;
  match: string;
  matchOffset: number;
  quote: string;
  definition: boolean;
}

/** First use and likely definitions, without asking a model to infer a meaning. */
export function findTermOccurrences(index: BuddyIndex, term: string): TermOccurrence[] {
  const normalize = (value: string) => {
    // Keep a line marker for printed headings. In the searchable string it
    // occupies exactly the same space as a regular word separator.
    const flat = value.normalize('NFKC').replace(/\s+/g, s => s.includes('\n') ? '\n' : ' ');
    return /[\u3400-\u9fff]/.test(flat) ? compactHan(flat).text : flat;
  };
  const key = normalize(term).replace(/\n/g, ' ').trim();
  if (!key || key.length > 100) return [];
  const escaped = key.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    (/^\w/.test(key) ? '(?<![a-zA-Z0-9_])' : '') + escaped + (/\w$/.test(key) ? '(?![a-zA-Z0-9_])' : ''),
    key.length > 3 && /[a-z]/.test(key) ? 'gi' : 'g',
  );
  const found: TermOccurrence[] = [];
  for (const page of index.pages.values()) {
    const lines = normalize(page.text);
    const text = lines.replace(/\n/g, ' ');
    for (const hit of text.matchAll(pattern)) {
      const start = hit.index!;
      const end = start + hit[0].length;
      const from = Math.max(0, start - 65);
      const to = Math.min(text.length, end + 90);
      let left = text.slice(from, start);
      let right = text.slice(end, to);
      if (from && /[\w-]/.test(text[from - 1])) left = left.replace(/^[\w-]+/, '');
      if (to < text.length && /[\w-]/.test(text[to])) right = right.replace(/[\w-]+$/, '');
      const boundary = from + lines.slice(from, start).lastIndexOf('\n');
      if (boundary >= start - left.length && /(?:abstract|introduction|keywords|摘要|引言)\s*$/i.test(lines.slice(Math.max(0, boundary - 20), boundary))) {
        left = text.slice(boundary + 1, start);
      }
      left = left.replace(/^.*(?:[。！？]|[.!?](?=\s))/, '');
      right = right.replace(/([。！？]|[.!?](?=\s)).*$/, '$1');
      const quote = (left + hit[0] + right).trim();
      const definition = /(?:\b(?:let|define|where|denote|introduce|call|propose|defined as)\b|设|定义|称为|引入)[^.!?。]{0,28}$/i.test(left) ||
        /^\s*(?:is (?:the|a|an|defined)|denotes?|refers to|represents?|stands for|[=:：]|表示|为|是|指)/i.test(right);
      if (!found.length || definition || found[found.length - 1]?.page !== page.number) {
        found.push({ page: page.number, quote, definition, match: hit[0], matchOffset: left.trimStart().length });
      }
      if (definition) break;
    }
  }
  return [...found.slice(0, 1), ...found.slice(1).sort((a,b) => Number(b.definition) - Number(a.definition))].slice(0, 4);
}
