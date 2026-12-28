import type { VenueRankings } from './venueRankings.ts';

export interface JournalRank {
  id: number;
  title: string;
  level: '1' | '2';
}
export type JournalIndex = ReadonlyMap<string, JournalRank | null>;

function key(title: string) {
  return title.normalize('NFKC').toLowerCase().replace(/&(?:amp;)?/gi, ' and ')
    .replace(/[’‘]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g,' ').trim();
}

// Index only exact titles. A non-unique title is not enough to identify a journal.
export function createJournalIndex(data: string): JournalIndex {
  const result = new Map<string, JournalRank | null>();
  for (const row of data.split(/\r?\n/)) {
    if (!row || row.startsWith('#')) continue;
    const [id, level, ...titles] = row.split('\t');
    if ((level !== '1' && level !== '2') || !titles[0] || !Number.isSafeInteger(Number(id))) continue;
    const record: JournalRank = { id: Number(id), level, title: titles[0] };
    for (const name of titles) {
      const token = key(name);
      if (!token) continue;
      if (!result.has(token)) result.set(token, record);
      else if (result.get(token)?.id !== record.id) result.set(token, null);
    }
  }
  return result;
}

// Reuse the lookup guard before loading the local journal directory. A
// library of known conferences does not need the full journal title table.
export function canHaveJournalRank(
  venue: string | null | undefined,
  { ccf, icore, reason }: VenueRankings,
): venue is string {
  return Boolean(venue?.trim()) && ccf?.kind !== 'c' && !icore
    && (reason === null || reason === 'unmatched');
}

export function lookupJournalRank(
  index: JournalIndex | null,
  venue: string | null | undefined,
  ranks: VenueRankings,
): JournalRank | null {
  if (!index || !canHaveJournalRank(venue, ranks)) return null;
  const { ccf } = ranks;
  const token = key(venue);
  if (index.has(token)) return index.get(token) ?? null;
  return ccf?.kind === 'j' ? index.get(key(ccf.fullName)) ?? null : null;
}
