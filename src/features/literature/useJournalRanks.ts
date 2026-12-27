import { useEffect, useState } from 'react';
import { createJournalIndex, type JournalIndex } from '../../utils/journalRank';

let loaded: JournalIndex | null = null;
let pending: Promise<JournalIndex> | null = null;

export function useJournalRanks(enabled = true) {
  const [index, setIndex] = useState<JournalIndex | null>(() => loaded);
  useEffect(() => {
    if (!enabled || index) return;
    let active = true;
    pending ??= import('../../utils/norwegianJournals2026.tsv?raw')
      .then(({ default: data }) => createJournalIndex(data));
    void pending.then((value) => {
      loaded = value;
      if (active) setIndex(value);
    }).catch(() => { pending = null; });
    return () => { active = false; };
  }, [enabled, index]);
  return index;
}
