import { readHeading, type BuddyIndex } from '../reader/buddyIndex.ts';
import type { PaperAnnotation } from '../../types/reader';

interface OutlineItem {
  title: string;
  dest?: unknown;
  url?: string | null;
  unsafeUrl?: string;
  action?: string | null;
  items?: OutlineItem[];
}

export interface OutlineDocument {
  numPages: number;
  getOutline(): Promise<OutlineItem[] | null>;
  getDestination(name: string): Promise<unknown>;
  getPageIndex(ref: { num: number; gen: number }): Promise<number>;
}

export type NavigationMode = 'outline' | 'bookmarks' | 'pages' | 'references';
export interface PdfSection {
  title: string;
  /** Public navigation targets use the PDF's physical, one-based page numbers. */
  page: number;
  depth: number;
  destination?: unknown[];
  offset?: number;
}
export interface PdfBookmark {
  page: number;
  /** Relative position of the viewport centre, independent of zoom. */
  ratio?: number;
  label?: string;
}

export type PdfNavigationTarget =
  | { kind: 'section'; section: PdfSection }
  | { kind: 'bookmark'; bookmark: PdfBookmark }
  | { kind: 'annotation'; annotation: PaperAnnotation }
  | { kind: 'reference'; place: import('./pdfReferenceIndex').ReferencePlace; ratio?: number }
  | { kind: 'page'; page: number; ratio?: number };

const OUTLINE_LIMIT = 900;
const nativeOutlines = new WeakMap<OutlineDocument, Promise<PdfSection[]>>();

async function collectOutline(pdf: OutlineDocument): Promise<PdfSection[]> {
  const roots = await pdf.getOutline();
  if (!Array.isArray(roots)) return [];
  const entries: { item: OutlineItem; depth: number }[] = [];
  let visited = 0;
  const visit = (items: OutlineItem[], depth: number) => {
    for (const item of items) {
      if (++visited > OUTLINE_LIMIT) break;
      if (!item) continue;
      // Only internal PDF destinations are allowed. Never execute an outline action.
      if (item.dest != null && !item.url && !item.unsafeUrl && !item.action && typeof item.title === 'string') {
        entries.push({ item, depth });
      }
      if (Array.isArray(item.items) && depth < 8) visit(item.items, depth + 1);
    }
  };
  visit(roots, 0);
  const sections: PdfSection[] = [];
  // Bound the calls to PDF.js, keep document order, and isolate broken destinations.
  for (let i = 0; i < entries.length; i += 8) {
    const batch = await Promise.all(entries.slice(i, i + 8).map(async ({ item, depth }) => {
      try {
        const title = item.title.replace(/\s+/g, ' ').trim().slice(0, 280);
        if (!title) return;
        const dest = typeof item.dest === 'string' ? await pdf.getDestination(item.dest) : item.dest;
        if (!Array.isArray(dest) || !dest.length) return;
        const ref = dest[0];
        const index = typeof ref === 'number' ? ref :
          ref && Number.isInteger(ref.num) && Number.isInteger(ref.gen) ? await pdf.getPageIndex(ref) : -1;
        if (!Number.isInteger(index) || index < 0 || index >= pdf.numPages) return;
        return { title, page: index + 1, depth, destination: dest };
      } catch {
        return;
      }
    }));
    for (const section of batch) if (section) sections.push(section);
  }
  return sections;
}

export function loadPdfOutline(pdf: OutlineDocument) {
  let pending = nativeOutlines.get(pdf);
  if (!pending) {
    pending = collectOutline(pdf).catch((): PdfSection[] => []);
    nativeOutlines.set(pdf, pending);
  }
  return pending;
}

function headingDepth(text: string) {
  const number = text.match(/^\d+(?:\.\d+)+/);
  if (number) return number[0].split('.').length - 1;
  if (/^(?:第[一二三四五六七八九十百\d]+节|[A-H]\.\s)/.test(text)) return 1;
  return 0;
}

const inferredOutlines = new WeakMap<BuddyIndex, PdfSection[]>();

export function inferPdfSections(index: BuddyIndex): PdfSection[] {
  const cached = inferredOutlines.get(index);
  if (cached) return cached;
  const outline: PdfSection[] = [];
  const seen = new Set<string>();
  let references = false;
  for (const { number, text } of index.pages.values()) {
    for (const match of text.matchAll(/[^\r\n]+/g)) {
      if (match[0].length > 180) continue;
      const title = readHeading(match[0]);
      if (!title || /\.{3,}|[…⋯]|\b(?:et al|doi|pp|vol)\b/i.test(title)) continue;
      const key = title.toLowerCase().replace(/\s/g, '');
      if (seen.has(key)) continue;
      // Reference lists often start with "1. A. Smith ...".
      if (/\b(?:references|bibliography)$|参考文献$/i.test(title)) references = true;
      else if (/\b(?:appendix|supplementary)\b|附录/i.test(title)) references = false;
      else if (references && /^\d/.test(title)) continue;
      seen.add(key);
      outline.push({ title, depth: headingDepth(title), page: number, offset: match.index });
      if (outline.length === OUTLINE_LIMIT) break;
    }
    if (outline.length === OUTLINE_LIMIT) break;
  }
  inferredOutlines.set(index, outline);
  return outline;
}

export function activeSection(sections: PdfSection[], page: number, pageText = '', needle = '', ratio = 0) {
  const local = needle.trim().slice(0, 80);
  const found = local.length > 3 ? pageText.indexOf(local) : -1;
  const cursor = found >= 0 ? found : Math.floor(pageText.length * ratio);
  let best: PdfSection | undefined;
  for (const section of sections) {
    if (section.page > page || (best && section.page < best.page)) continue;
    if (section.page === page) {
      const offset = section.offset ?? pageText.indexOf(section.title);
      if (best?.page === page && (offset > cursor || offset < 0)) continue;
    }
    best = section;
  }
  return best;
}

/** A heading can be split into several text spans (e.g. number and title). */
export function headingSpanIndex(spans: string[], title: string) {
  const key = (line: string) => line.normalize('NFC').toLowerCase().replace(/\s+|[:：]$/g, '');
  const expected = key(title);
  if (!expected) return -1;
  for (let i = 0; i < spans.length; i++) {
    let current = '';
    for (let j = i; j < Math.min(spans.length, i + 12); j++) {
      current += key(spans[j]);
      if (current === expected) return i;
      if (!expected.startsWith(current)) break;
    }
  }
  return -1;
}

export function matchesNavigation(query: string, page: number, text: string) {
  if (!query.trim()) return true;
  const pageQuery = query.trim().match(/^(?:p\.?\s*|第\s*)?(\d+)\s*页?$/i);
  if (pageQuery) return Number(pageQuery[1]) === page;
  const key = text.toLocaleLowerCase().replace(/\s+/g, '');
  return query.toLocaleLowerCase().split(/\s+/).every(word => key.includes(word));
}

export function parseBookmarks(raw: string | null): PdfBookmark[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const bookmarks = new Map<number, PdfBookmark>();
    for (const item of list) {
      if (!item || !Number.isSafeInteger(item.page) || item.page < 1 || bookmarks.has(item.page)) continue;
      const bookmark: PdfBookmark = { page: item.page };
      if (Number.isFinite(item.ratio) && item.ratio >= 0 && item.ratio <= 1) bookmark.ratio = item.ratio;
      if (typeof item.label === 'string' && item.label.trim()) bookmark.label = item.label.trim().slice(0, 100);
      bookmarks.set(item.page, bookmark);
    }
    return [...bookmarks.values()].sort((a, b) => a.page - b.page);
  } catch {
    return [];
  }
}

export function bookmarkKey(documentId: string) {
  return 'readex-pdf-bookmarks-v1:' + documentId;
}

export function bookmarkTitle(bookmark: PdfBookmark, sections: PdfSection[], index?: BuddyIndex) {
  if (bookmark.label) return bookmark.label;
  const text = index?.pages.get(bookmark.page)?.text;
  const title = activeSection(sections, bookmark.page, text, '', bookmark.ratio)?.title;
  if (title) return title;
  return text?.split(/\r?\n/).map(line => line.trim()).find(line => line.length > 6)?.slice(0, 90);
}
