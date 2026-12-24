import type { LiteraturePaper } from '../types/library';

export function normalizeDuplicateDoi(doi: string | null | undefined): string {
  return String(doi ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
}

export function normalizeDuplicateTitle(title: string | null | undefined): string {
  return String(title ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface DuplicateCandidate {
  title?: string | null;
  doi?: string | null;
}

export function findDuplicatePaperMatch(
  candidate: DuplicateCandidate,
  existingPapers: ReadonlyArray<LiteraturePaper>,
): LiteraturePaper | null {
  const doi = normalizeDuplicateDoi(candidate.doi);
  if (doi) {
    const byDoi = existingPapers.find((paper) => normalizeDuplicateDoi(paper.doi) === doi);
    if (byDoi) {
      return byDoi;
    }
  }

  const title = normalizeDuplicateTitle(candidate.title);
  if (title.length >= 10) {
    const byTitle = existingPapers.find((paper) => normalizeDuplicateTitle(paper.title) === title);
    if (byTitle) {
      return byTitle;
    }
  }

  return null;
}

function paperKeepScore(paper: LiteraturePaper): number {
  let score = 0;
  if (paper.publication?.trim()) score += 4;
  if (paper.doi?.trim()) score += 3;
  if (paper.aiSummary?.trim()) score += 3;
  if (paper.abstractText?.trim()) score += 1;
  if (paper.isFavorite) score += 2;
  if (paper.categoryIds.length > 0) score += 1;
  if (paper.tags.length > 0) score += 1;
  if (paper.citation?.trim()) score += 1;
  return score;
}

/**
 * Groups duplicate papers sharing either a normalized DOI or an exact normalized title (>= 10 chars).
 * Inside each group, papers are ordered best-to-keep first.
 */
export function groupDuplicatePapers(
  papers: ReadonlyArray<LiteraturePaper>,
): LiteraturePaper[][] {
  const parent = new Map<string, string>();
  const paperById = new Map<string, LiteraturePaper>();

  const find = (id: string): string => {
    let cur = id;
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur) ?? cur;
    }
    let step = id;
    while (parent.get(step) !== cur) {
      const next = parent.get(step) ?? cur;
      parent.set(step, cur);
      step = next;
    }
    return cur;
  };

  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      parent.set(rb, ra);
    }
  };

  const byDoi = new Map<string, string>();
  const byTitle = new Map<string, string>();

  for (const paper of papers) {
    parent.set(paper.id, paper.id);
    paperById.set(paper.id, paper);
  }

  for (const paper of papers) {
    const doi = normalizeDuplicateDoi(paper.doi);
    if (doi) {
      const prev = byDoi.get(doi);
      if (prev) union(prev, paper.id);
      else byDoi.set(doi, paper.id);
    }
    const title = normalizeDuplicateTitle(paper.title);
    if (title.length >= 10) {
      const prev = byTitle.get(title);
      if (prev) union(prev, paper.id);
      else byTitle.set(title, paper.id);
    }
  }

  const groups = new Map<string, LiteraturePaper[]>();
  for (const paper of papers) {
    const root = find(paper.id);
    const list = groups.get(root) ?? [];
    list.push(paper);
    groups.set(root, list);
  }

  return [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) =>
      [...group].sort(
        (left, right) =>
          paperKeepScore(right) - paperKeepScore(left) ||
          (right.readingProgress ?? 0) - (left.readingProgress ?? 0) ||
          (right.updatedAt ?? 0) - (left.updatedAt ?? 0),
      ),
    );
}
