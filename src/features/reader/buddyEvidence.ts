import { readHeading, type BuddyIndex, type BuddyPage } from './buddyIndex.ts';
import { extractAllQaSourceAnchors, type QaInlineSourceAnchor } from './qaPdfMatchEngine.ts';

export interface EvidenceExcerpt {
  page: number;
  before: string;
  match: string;
  after: string;
}

export interface BuddyEvidence {
  anchor: QaInlineSourceAnchor;
  /** Text-level matches only. A matching string does not establish the claim. */
  status: 'matched' | 'elsewhere' | 'multiple' | 'missing' | 'unreadable' | 'short' | 'pending';
  excerpt?: EvidenceExcerpt;
  alternatives?: number[];
}

interface SearchPage {
  text: string;
  key: string;
}

// Reuse the document's page lifetime. Never persist another copy of a PDF.
const normalized = new WeakMap<BuddyPage, SearchPage>();
const results = new WeakMap<BuddyIndex, Map<string, BuddyEvidence>>();

function readable(text: string) {
  // Preserve operators, signs, decimal points and superscripts. A loose
  // keyword match is useful for navigation, but insufficient for verification.
  return text.normalize('NFC')
    .replace(/[\u00ad\u200b\ufeff]/g, '')
    .replace(/([a-z])-[ \t]*\r?\n[ \t]*(?=[a-z])/gi, '$1')
    .replace(/ﬁ/g, 'fi').replace(/ﬂ/g, 'fl').replace(/ﬀ/g, 'ff')
    .replace(/ﬃ/g, 'ffi').replace(/ﬄ/g, 'ffl')
    .replace(/([\u3400-\u9fff])\s+(?=[\u3400-\u9fff])/g, '$1')
    .replace(/\s+/gu, ' ').trim();
}

function comparisonKey(text: string) {
  // Keep UTF-16 offsets aligned with the original excerpt for highlighting.
  return text.replace(/[A-Z]/g, letter => letter.toLowerCase())
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑]/g, '-');
}

function findExcerpt(page: BuddyPage, needle: string): EvidenceExcerpt | undefined {
  let source = normalized.get(page);
  if (!source) {
    // A section label is a context boundary, not part of the first sentence.
    // Preserve normal line wrapping and dehyphenation inside each run.
    const lines = page.text.split(/\r?\n/);
    const runs: string[] = [];
    let first = 0;
    for (const [i, line] of lines.entries()) {
      if (!readHeading(line)) continue;
      if (i > first) runs.push(readable(lines.slice(first, i).join('\n')));
      runs.push(readable(line));
      first = i + 1;
    }
    runs.push(readable(lines.slice(first).join('\n')));
    const text = runs.filter(Boolean).join('\n');
    source = { text, key: comparisonKey(text).replace(/\n/g, ' ') };
    normalized.set(page, source);
  }
  const { key, text } = source;
  for (let start = key.indexOf(needle); start !== -1; start = key.indexOf(needle, start + 1)) {
    const end = start + needle.length;
    if (start && /^[a-z0-9]/.test(needle) && /[a-z0-9]/.test(key[start - 1])) continue;
    if (end < key.length && /[a-z0-9]$/.test(needle) && /[a-z0-9]/.test(key[end])) continue;
    if (/^\d/.test(needle) && /(?:\d[.,]|[−-] ?)$/.test(key.slice(Math.max(0, start - 2), start))) continue;
    if (/\d$/.test(needle) && /^[.,]\d/.test(key.slice(end, end + 2))) continue;
    const left = text.slice(Math.max(0, start - 105), start);
    const right = text.slice(end, end + 145);
    const boundary = left.match(/^.*(?:[.!?]\s+|[。！？]|\n)/su)?.[0].length;
    const tail = right.match(/^.*?(?:[.!?](?=\s|$)|[。！？]|(?=\n))/u)?.[0];
    return {
      page: page.number,
      before: boundary ? left.slice(boundary) : start > left.length ? '…' + left.replace(/^[a-z0-9]+\s/i, '') : left,
      match: text.slice(start, end),
      after: tail ?? (end + right.length < text.length ? right.replace(/\s[a-z0-9]+$/i, '') + '…' : right),
    };
  }
}

function locate(index: BuddyIndex, anchor: QaInlineSourceAnchor, needle: string): BuddyEvidence {
  const chars = needle.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
  const chinese = needle.match(/[\u3400-\u9fff]/g)?.length ?? 0;
  if (chars < 7 && chinese < 4) return { anchor, status: 'short' };
  const page = index.pages.get(anchor.pageNumber ?? 0);
  const match = page && findExcerpt(page, needle);
  if (match) return { anchor, status: 'matched', excerpt: match };

  // Never silently correct a page supplied by the model. Only offer an
  // alternate destination when a sufficiently long quote is unique by page.
  if (chars >= 14 || chinese >= 7) {
    const alternatives: EvidenceExcerpt[] = [];
    for (const other of index.pages.values()) {
      if (page === other) continue;
      const alt = findExcerpt(other, needle);
      if (alt) alternatives.push(alt);
      if (alternatives.length === 3) break;
    }
    if (alternatives.length === 1) return { anchor, status: 'elsewhere', excerpt: alternatives[0] };
    if (alternatives.length > 1) return { anchor, status: 'multiple', alternatives: alternatives.map(a => a.page) };
  }
  return { anchor, status: page ? 'missing' : 'unreadable' };
}

export function inspectBuddyEvidence(index: BuddyIndex | undefined, content: string): BuddyEvidence[] {
  const seen = new Set<string>();
  const evidence: BuddyEvidence[] = [];
  for (const anchor of extractAllQaSourceAnchors(content)) {
    const needle = comparisonKey(readable(anchor.quote));
    const id = anchor.pageNumber + '|' + needle;
    if (seen.has(id)) continue;
    seen.add(id);
    if (!index) {
      evidence.push({ anchor, status: 'pending' });
      continue;
    }
    let cache = results.get(index);
    if (!cache) results.set(index, cache = new Map());
    let item = cache.get(id);
    if (!item) {
      item = locate(index, anchor, needle);
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(id, item);
    }
    evidence.push(item.anchor.quote === anchor.quote ? item : { ...item, anchor });
  }
  return evidence;
}
