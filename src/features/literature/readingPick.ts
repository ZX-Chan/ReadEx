import type { PaperResume } from './readingResume';

interface Paper {
  id: string;
  lastReadAt: number | null;
}

// Keep suggestions inside the current filter. A later visit on the same day
// starts at the same unread paper, never at a randomly changing row.
export function readingPicks<T extends Paper>(
  papers: readonly T[],
  resumes: ReadonlyMap<string, PaperResume> | undefined,
  eligible: (paper: T) => boolean,
  day: number,
  hasReadingTime: (paper: T) => boolean,
) {
  const unread: T[] = [];
  const others: T[] = [];
  let last: T | undefined;
  let lastTime = 0;
  for (const paper of papers) {
    if (!eligible(paper)) continue;
    const resume = resumes?.get(paper.id);
    const opened = Math.max(paper.lastReadAt ?? 0, resume?.openedAt ?? 0);
    if (opened > lastTime) {
      last = paper;
      lastTime = opened;
    }
    if (opened || resume || hasReadingTime(paper)) others.push(paper);
    else unread.push(paper);
  }
  const pool = unread.length ? unread : others.filter(paper => paper !== last);
  const start = pool.length ? Math.abs(day) % pool.length : 0;
  return last
    ? [last, ...pool.slice(start), ...pool.slice(0, start)]
    : [...pool.slice(start), ...pool.slice(0, start)];
}

export function greetingAt(hour: number): [string, string] {
  if (hour < 5 || hour >= 23) return ['夜深了', 'A quiet night'];
  if (hour < 11) return ['早上好', 'Good morning'];
  if (hour < 14) return ['中午好', 'Good afternoon'];
  if (hour < 18) return ['下午好', 'Good afternoon'];
  return ['晚上好', 'Good evening'];
}
