import type { BuddySectionRange } from '../../types/reader';
import type { PdfSection } from '../pdf/pdfNavigation';
import { estimateTextTokens, type BuddyIndex, type BuddyPassage } from './buddyIndex.ts';

function headingKey(text: string) {
  return text.trim().toLowerCase().replace(/^(?:\d+(\.\d+)*|[ivx]+|[a-z]\.)[.)、\s]+/u, '')
    .replace(/[\s:：.。]/g, '');
}

function offsetInPage(index: BuddyIndex, section: PdfSection) {
  const page = index.pages.get(section.page)?.text;
  if (!page) return;
  if (section.offset != null) return section.offset;
  // Native bookmarks may omit the numbering or add spacing.
  const key = headingKey(section.title);
  if (!key) return;
  for (const line of page.matchAll(/[^\r\n]+/g)) {
    if (line[0].length < 300 && headingKey(line[0]) === key) return line.index;
  }
}

export function sectionRanges(index: BuddyIndex, outline: PdfSection[]) {
  const ranges = new Map<PdfSection, BuddySectionRange>();
  const pages = [...index.pages.keys()];
  const offsets = outline.map(item => offsetInPage(index, item));
  outline.forEach((section, i) => {
    const start = offsets[i];
    if (start == null) return;
    let next = i + 1;
    while (next < outline.length && outline[next].depth > section.depth) next++;
    const boundary = outline[next];
    const last = boundary?.page ?? pages[pages.length - 1];
    if (!last || last < section.page) return;
    let endPage = last;
    let end = boundary ? offsets[next] ?? 0 : index.pages.get(last)?.text.length ?? 0;
    // If a native destination is missing, never include a neighbouring section
    // just to fill the budget. Stop at the previous readable page.
    if (!end) {
      endPage = pages.slice().reverse().find(page => page < last) ?? 0;
      end = index.pages.get(endPage)?.text.length ?? 0;
    }
    if (endPage < section.page || (endPage === section.page && end <= start)) return;
    const opening = index.pages.get(section.page)!.text;
    const newline = opening.indexOf('\n', start);
    if (endPage === section.page && (newline < 0 || !opening.slice(newline, end).trim())) return;
    ranges.set(section, { title: section.title, startPage: section.page, start, endPage, end });
  });
  return ranges;
}

export function overlappingSections(a: BuddySectionRange, b: BuddySectionRange) {
  const before = (x: BuddySectionRange, y: BuddySectionRange) =>
    x.endPage < y.startPage || x.endPage === y.startPage && x.end <= y.start;
  return !before(a, b) && !before(b, a);
}

/** History is loaded from disk. Validate its shape before rendering or replaying it. */
export function isSectionSelection(value: unknown): value is BuddySectionRange[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 2 &&
    Array.from(value).every(range => range && typeof range.title === 'string' &&
      range.title.trim() && range.title.length <= 280 && !/\r|\n/.test(range.title) &&
      Number.isSafeInteger(range.startPage) && Number.isSafeInteger(range.endPage) &&
      range.startPage > 0 && range.endPage >= range.startPage &&
      Number.isSafeInteger(range.start) && Number.isSafeInteger(range.end) &&
      range.start >= 0 && range.end >= 1 && (range.startPage !== range.endPage || range.start < range.end)) &&
    (value.length === 1 || !overlappingSections(value[0], value[1]));
}

function validRange(index: BuddyIndex, range: BuddySectionRange) {
  const page = index.pages.get(range.startPage)?.text;
  const end = index.pages.get(range.endPage)?.text;
  if (!page || !end || range.end > end.length || range.start >= page.length) return false;
  const header = page.slice(range.start, range.start + 300).split(/\r?\n/, 1)[0];
  return headingKey(header) === headingKey(range.title);
}

function clip(part: BuddyPassage, selection: BuddySectionRange) {
  const start = part.page === selection.startPage ? Math.max(part.start, selection.start) : part.start;
  const end = part.page === selection.endPage ? selection.end : Infinity;
  return { page: part.page, start, text: part.text.slice(start - part.start, end - part.start).trim() };
}

type Part = ReturnType<typeof clip>;

function renderExcerpts(parts: Part[]) {
  let text = '';
  let previous: Part | undefined;
  for (const part of parts.slice().sort((a, b) => a.page - b.page || a.start - b.start)) {
    if (previous?.page !== part.page) text += (previous ? '\n\n' : '') + '# Page ' + part.page + '\n';
    else text += part.start - previous.start > previous.text.length + 3 ? '\n[…]\n' : '\n';
    text += part.text;
    previous = part;
  }
  return text;
}

/** Share one fixed paper budget. A long first section cannot crowd out the second. */
export function collectSectionEvidence(index: BuddyIndex, ranges: BuddySectionRange[], question: string) {
  if (!isSectionSelection(ranges) || !ranges.every(range => validRange(index, range))) return;
  const hits = index.search(question, 32);
  const limit = ranges.length === 1 ? 1200 : 890;
  const groups: string[] = [];
  const pages = new Set<number>();
  let truncated = false;
  for (const range of ranges) {
    const pool = index.passages.filter(part => part.page >= range.startPage && part.page <= range.endPage &&
      (part.page !== range.startPage || part.start + part.text.length > range.start) &&
      (part.page !== range.endPage || part.start < range.end));
    if (!pool.length) return;
    const members = new Set(pool);
    const order = new Set([pool[0], ...hits.filter(part => members.has(part)), pool[pool.length - 1], ...pool]);
    const selected: Part[] = [];
    let remaining = limit;
    for (const part of order) {
      if (remaining < 40) { truncated = true; break; }
      const snippet = clip(part, range);
      if (!snippet.text) continue;
      const cost = estimateTextTokens(snippet.text) + 8;
      if (cost > remaining) {
        truncated = true;
        continue;
      }
      remaining -= cost;
      selected.push(snippet);
      pages.add(part.page);
    }
    if (!selected.length) return;
    groups.push(renderExcerpts(selected));
  }
  const text = groups.join('\n\n');
  return { text, pages: [...pages].sort((a,b) => a - b), tokens: estimateTextTokens(text), truncated };
}
