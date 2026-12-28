import { useEffect, useMemo, useState } from 'react';
import { needsFullVenue } from '../../../electron/backend/venueIdentity.mjs';
import { lookupLiteratureMetadata } from '../../services/metadata';
import type { LiteraturePaper } from '../../types/library';
import { lookupVenueRankings } from '../../utils/venueRankings';
import { verifiedVenues } from '../../utils/venueVerification';

// Only visible, unresolved homonyms with an existing DOI qualify. No title
// search. Returning a new list invalidates memoized rank filters and sorting.
export function useVenueVerification(records: LiteraturePaper[], disabled: boolean, pageIds: readonly string[]) {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (disabled || !pageIds.length) return;
    const inView = new Set(pageIds);
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let offset = 0;
    async function next() {
      while (!disposed && offset < records.length) {
        const paper = records[offset++];
        if (!inView.has(paper.id)) continue;
        const venue = paper.publication?.trim() || '';
        if (!needsFullVenue(venue)) continue;
        const {reason} = lookupVenueRankings(venue, paper);
        if (reason !== 'ambiguous' && reason !== 'checking') continue;
        const task = verifiedVenues.verify(venue, paper, lookupLiteratureMetadata);
        if (!task) continue;
        setRevision(value => value + 1);
        await task;
        if (disposed) return;
        setRevision(value => value + 1);
        timer = setTimeout(next, 1200);
        return;
      }
    }
    timer = setTimeout(next, 160);
    return () => { disposed = true; clearTimeout(timer); };
  }, [records, disabled, pageIds]);
  return useMemo(() => revision ? records.slice() : records, [records, revision]);
}
