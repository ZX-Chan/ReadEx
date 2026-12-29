import type { BuddyIndex } from './buddyIndex';

export type PaperAcronym = {
  short: string;
  long: string;
  page: number;
  quote: string;
};

const cache = new WeakMap<BuddyIndex, readonly PaperAcronym[]>();
const connector = /^(?:of|the|a|an|or|and|&|in|on|for|over|by|from|via|at|to|as|with|between|per)$/i;
const word = /^(?:[A-Za-z]+(?:[-‐‑][A-Za-z]+)*|&)$/;

const clause = /^(?:I|we|we're|you|they|his|our|this|these|those|which|that|who|is|are|was|were|can|may|will|has|have|do|did|does|said|says?|shows?|uses?|reports?)$/i;

function abbreviation(text: string) {
  return /^[A-Za-z]{2,12}$/.test(text) && /[A-Z].*[A-Z]/.test(text);
}

// Match consecutive word initials ending at the bracket. Connectors may
// contribute a letter (IoU) or be skipped (BERT). Keep both possibilities
// without backtracking through arbitrary words in the surrounding prose.
function matchName(text: string, short: string, entire: boolean) {
  if (!abbreviation(short)) return;
  const plural = /[A-Z]s$/.test(short) && /s$/i.test(text);
  const letters = (plural ? short.slice(0, -1) : short).toUpperCase();
  const parts = text.split(' ');
  let ends = new Set([letters.length]);
  for (let i = parts.length - 1; i >= 0 && ends.size; i--) {
    const token = parts[i];
    if (!word.test(token) || clause.test(token)) break;
    const skip = connector.test(token);
    const initials = token.split(/[-‐‑]/).map(part => part[0]).join('').toUpperCase();
    const next = skip ? new Set(ends) : new Set<number>();
    for (const end of ends) {
      for (const code of [initials, initials[0]]) {
        if (end >= code.length && letters.endsWith(code, end)) next.add(end - code.length);
      }
    }
    if (!skip && next.has(0) && (!entire || i === 0)) {
      const name = parts.slice(i).join(' ');
      return name.length >= letters.length * 2 + 2 && !connector.test(parts[parts.length - 1]) ? name : undefined;
    }
    ends = next;
  }
}

function printedPair(left: string, inner: string) {
  if (abbreviation(inner)) {
    const long = matchName(left, inner, false);
    if (long) return { short: inner, long, before: long };
    return;
  }
  // e.g. 大语言模型（Large Language Model，LLM）
  const pair = inner.match(/^([^,]+),\s*([A-Za-z]{2,12})$/);
  if (pair) {
    const long = matchName(pair[1].trim(), pair[2], true);
    if (long) return { short: pair[2], long, before: '' };
    return;
  }
  const short = left.slice(left.lastIndexOf(' ') + 1);
  const long = matchName(inner, short, true);
  if (long) return { short, long, before: short };
}

const clean = (text: string) => text.normalize('NFKC').replace(/\s+/g, ' ').trim();

export function matchAcronym(row: PaperAcronym, term: string) {
  const key = clean(term);
  return row.short === key || row.long.toLowerCase() === key.toLowerCase();
}

/** A quick selection only reveals the short form as printed in this paper. */
export function inlineAcronyms(index: BuddyIndex, term: string) {
  if (term.length > 24) return [];
  const short = clean(term);
  return abbreviation(short) ? paperAcronyms(index).filter(row => row.short === short) : [];
}
export function paperAcronyms(index: BuddyIndex): readonly PaperAcronym[] {
  const stored = cache.get(index);
  if (stored) return stored;
  const seen = new Set<string>();
  const rows: PaperAcronym[] = [];
  let inReferences = false;
  for (const { number, text } of index.pages.values()) {
    const body = text.split(/\r?\n/).map(line => {
      if (/^\s*(?:#{1,6}\s*)?(?:\d+\.?\s*)?(?:references|bibliography|参考文献)\s*[:：]?\s*$/i.test(line)) inReferences = true;
      else if (/^\s*(?:#{1,6}\s*)?(?:appendix\b|appendices\b|附录)/i.test(line)) inReferences = false;
      return inReferences ? '' : line;
    }).join('\n');
    for (const paragraph of body.split(/\r?\n\s*\r?\n/)) {
      const line = clean(paragraph.replace(/([-‐‑])\s*\r?\n\s*(?=[A-Za-z])/g, '$1'));
      for (const m of line.matchAll(/\(([^()]{2,180})\)/g)) {
        const from = Math.max(0, m.index! - 200);
        const prefix = line.slice(from, m.index!);
        // Don't accept a truncated first word at the edge of the lookup.
        const whole = from && /[A-Za-z-]/.test(line[from - 1]) ? prefix.replace(/^[A-Za-z-]*/, '') : prefix;
        const left = whole.replace(/^.*[^a-zA-Z& ‐‑-]/, '').trimEnd();
        const pair = printedPair(left.trimStart(), m[1].trim());
        if (!pair) continue;
        const { short, long, before } = pair;
        const key = short + '\n' + long.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const quote = before ? prefix.slice(prefix.trimEnd().length - before.length) + m[0] : m[0];
        rows.push({ short, long, page: number, quote });
      }
    }
  }
  cache.set(index, rows);
  return rows;
}
