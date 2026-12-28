import type { LiteraturePaper } from '../types/library';
import { matchesPublication, publicationSearch } from '../../electron/backend/publicationSearch.mjs';

export type PaletteGroup = 'tabs' | 'papers' | 'notes' | 'actions' | 'scenes';
export type PaletteScope = PaletteGroup | 'all';

interface Candidate {
  group: PaletteGroup;
  title: string;
  subtitle?: string;
  keywords: string;
  paper?: LiteraturePaper;
  body?: string;
}

const normalize = (text: string) => text.normalize('NFKD').toLowerCase()
  .replace(/([a-z])\p{M}+/gu, '$1').normalize('NFC').replace(/\p{Dash_Punctuation}/gu, '-');

function bodyPreview(text: string, tokens: string[]) {
  const normalized = normalize(text);
  let at = normalized.length;
  for (const token of tokens) {
    const index = normalized.indexOf(token);
    if (index < 0) return;
    at = Math.min(at, index);
  }
  const start = Math.max(0, at - 22);
  return (start ? '…' : '') + text.slice(start, start + 92).replace(/\s+/g, ' ').trim() +
    (text.length > start + 92 ? '…' : '');
}

export function filterPalette<T extends Candidate>(items: T[], scope: PaletteScope, query: string): T[] {
  const search = query.trim();
  const candidates = scope === 'all' ? items : items.filter(item => item.group === scope);
  if (!search && scope === 'all') {
    return [
      ...items.filter(item => item.group === 'tabs').slice(0, 5),
      ...items.filter(item => item.group === 'papers').slice(0, 6),
      ...items.filter(item => item.group === 'notes').slice(0, 4),
      ...items.filter(item => item.group === 'actions'),
    ];
  }
  if (!search) return candidates;
  // A complete identifier resolves to the corresponding catalog record.
  // Notes remain separately searchable for mentions of the same identifier.
  if (scope === 'all' || scope === 'papers') {
    const lookup = publicationSearch(search);
    if (lookup) return candidates.filter(item => item.paper && matchesPublication(item.paper, lookup));
  }

  const normalized = normalize(search);
  const tokens = normalized.split(/\s+/);
  const ranked: T[][] = [[], [], [], [], []];
  for (const item of candidates) {
    const title = normalize(item.title);
    const inTitle = tokens.every(token => title.includes(token));
    if (inTitle) {
      ranked[title === normalized ? 0 : title.startsWith(normalized) ? 1 : 2].push(item);
      continue;
    }
    const fields = title + ' ' + normalize(item.keywords + ' ' + (item.subtitle ?? ''));
    const missing = tokens.filter(token => !fields.includes(token));
    if (!missing.length) ranked[3].push(item);
    else if (item.body) {
      const subtitle = bodyPreview(item.body, missing);
      if (subtitle) ranked[4].push({ ...item, subtitle });
    }
  }
  return ranked.flat();
}
