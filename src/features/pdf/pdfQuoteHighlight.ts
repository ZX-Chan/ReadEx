export interface QuoteFragment {
  index: number;
  start: number;
  end: number;
}

const replacements: Record<string, string> = {
  'ﬁ': 'fi', 'ﬂ': 'fl', 'ﬀ': 'ff', 'ﬃ': 'ffi', 'ﬄ': 'ffl',
  '‘': "'", '’': "'", '“': '"', '”': '"', '‐': '-', '‑': '-',
};
const fold = (char: string) => /[\s\u00ad\u200b\ufeff]/u.test(char)
  ? '' : /[\u2f00-\u2fd5]/.test(char) ? char.normalize('NFKC')
  : (replacements[char] ?? char).toLowerCase().normalize('NFD');

/** PDF.js splits runs at arbitrary positions. Map each normalised UTF-16
 * offset back to its original DOM coordinates, even across ligatures. */
export function findQuoteFragments(spans: string[], quote: string, unique = false): QuoteFragment[] {
  let needle = '';
  const spaces = new Set<number>();
  for (const char of quote) {
    if (/\s/u.test(char)) spaces.add(needle.length);
    needle += fold(char);
  }
  if (needle.length < 4 || needle.length > 1400) return [];
  let key = '';
  const map: QuoteFragment[] = [];
  const breaks: number[] = [];
  for (let index = 0; index < spans.length; index++) {
    let offset = 0;
    const line = spans[index];
    for (const char of line) {
      const normalized = fold(char);
      if (char === '-' && offset + 1 === line.trimEnd().length &&
          /[a-z]$/i.test(key) && /^[a-z]/i.test(spans[index + 1]?.trim() ?? '')) breaks.push(key.length);
      const end = offset + char.length;
      for (let n = 0; n < normalized.length; n++) map.push({ index, start: offset, end });
      key += normalized;
      offset = end;
    }
  }
  const locate = () => {
    let match: QuoteFragment[] | undefined;
    candidate: for (let from = key.indexOf(needle); from >= 0; from = key.indexOf(needle, from + 1)) {
      const first = map[from];
      const last = map[from + needle.length - 1];
      const left = spans[first.index].slice(0, first.start);
      const right = spans[last.index].slice(last.end);
      if (/^[a-z0-9]/.test(needle) && /[a-z0-9]$/i.test(left)) continue;
      if (/[a-z0-9]$/.test(needle) && /^[a-z0-9]/i.test(right)) continue;
      if (/^\d/.test(needle) && /(?:\d[.,]|[−-])$/.test(key.slice(Math.max(0, from - 2), from))) continue;
      if (/\d$/.test(needle) && /^[.,]\d/.test(key.slice(from + needle.length, from + needle.length + 2))) continue;
      // A PDF.js span boundary may split either words or lines. Inside a
      // single run we know the actual word boundaries, so preserve them.
      for (let i = 1; i < needle.length; i++) {
        const prev = map[from + i - 1], next = map[from + i];
        if (prev.index !== next.index || !/[a-z0-9]/.test(needle[i - 1]) || !/[a-z0-9]/.test(needle[i])) continue;
        const spaced = prev.end < next.start && /\s/u.test(spans[prev.index].slice(prev.end, next.start));
        if (spaced !== spaces.has(i)) continue candidate;
      }
      if (match) return [];
      const parts: QuoteFragment[] = [];
      for (let index = first.index; index <= last.index; index++) {
        const start = index === first.index ? first.start : 0;
        const end = index === last.index ? last.end : spans[index].length;
        if (end > start) parts.push({ index, start, end });
      }
      if (!unique) return parts;
      match = parts;
    }
    return match;
  };
  const direct = locate();
  if (direct) return direct;
  if (!breaks.length) return [];
  for (const offset of breaks.reverse()) {
    key = key.slice(0, offset) + key.slice(offset + 1);
    map.splice(offset, 1);
  }
  return locate() ?? [];
}

const linkedRanges = new WeakMap<Element, Range>();

/** Keep PDF.js in control of its nodes. Selection and Find may both be active. */
export function highlightQuote(spans: HTMLElement[], fragments: QuoteFragment[], mode: 'guide' | 'pinned' | 'hover') {
  if (!fragments.length || typeof Highlight === 'undefined' || !CSS.highlights) return;
  const name = 'readex-' + mode;
  const ranges: { span: HTMLElement; range: Range }[] = [];
  for (const fragment of fragments) {
    const span = spans[fragment.index];
    const text = span?.firstChild;
    if (!(text instanceof Text) || text.nextSibling || fragment.end > text.length) return;
    const range = document.createRange();
    range.setStart(text, fragment.start);
    range.setEnd(text, fragment.end);
    ranges.push({ span, range });
  }
  const highlights = CSS.highlights.get(name) ?? new Highlight();
  for (const { span, range } of ranges) {
    // The reading guide is only a visual cue, never a clickable citation.
    if (mode !== 'guide') {
      linkedRanges.set(span, range);
      span.dataset.pqAiPrecise = 'true';
    }
    highlights.add(range);
  }
  CSS.highlights.set(name, highlights);
  return () => {
    for (const { span, range } of ranges) {
      highlights.delete(range);
      if (linkedRanges.get(span) === range) {
        linkedRanges.delete(span);
        delete span.dataset.pqAiPrecise;
      }
    }
    if (!highlights.size && CSS.highlights.get(name) === highlights) CSS.highlights.delete(name);
  };
}

export function hitsQuote(span: Element, x: number, y: number) {
  const range = linkedRanges.get(span);
  return !range || Array.from(range.getClientRects()).some(r =>
    x >= r.left && x <= r.right && y >= r.top && y <= r.bottom);
}
