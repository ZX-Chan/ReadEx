import type { MetadataRefreshResult } from '../../services/library';
import type { LiteraturePaper } from '../../types/library';
import { resolvePaperPdfAttachment } from '../../utils/libraryPaper.ts';

export type LibraryBatchKind = 'metadata' | 'overview';

// Only the explicit 'all' choice can widen a batch. The execution pass receives
// the exact approved IDs, even after the view, selection or library has changed.
export function planLibraryBatch(
  papers: LiteraturePaper[],
  scope: readonly string[] | 'all',
  kind: LibraryBatchKind,
  lengths: Record<string, number> = {},
  storageDir?: string | null,
) {
  const catalog = new Map(papers.map(paper => [paper.id, paper]));
  const ids: string[] = [];
  let count = 0, missing = 0, existing = 0, indexed = 0, chars = 0;
  for (const id of scope === 'all' ? catalog.keys() : new Set(scope)) {
    const paper = catalog.get(id);
    if (!paper) continue;
    count++;
    if (kind === 'metadata') {
      if (!paper.title.trim() && !paper.doi?.trim()) { missing++; continue; }
    } else {
      if (paper.aiSummary?.trim()) { existing++; continue; }
      const pdf = resolvePaperPdfAttachment(paper, { storageDir });
      if (!pdf || pdf.attachment.missing) { missing++; continue; }
      const length = lengths[id];
      if (Number.isSafeInteger(length) && length > 0) { indexed++; chars += length; }
    }
    ids.push(id);
  }
  return { ids, count, missing, existing, indexed, chars };
}

export function emptyMetadataStats() {
  return { completed: 0, updated: 0, review: 0, missed: 0, skipped: 0, error: '', failedIds: [] as string[] };
}

type MetadataStep = Pick<MetadataRefreshResult,
  'checked' | 'updated' | 'missed' | 'reviewPaperIds' | 'checkedPaperIds' | 'failed' | 'failedPaperIds'>;

export async function runMetadataBatch(
  ids: string[],
  lookup: (ids: string[]) => Promise<MetadataStep>,
  canContinue: () => Promise<boolean>,
  report: (stats: ReturnType<typeof emptyMetadataStats>) => void,
) {
  let stats = emptyMetadataStats();
  // The backend already runs two lookups at once. Keep pause/cancel bounded.
  for (let i = 0; i < ids.length && await canContinue(); i += 4) {
    const group = ids.slice(i, i + 4);
    try {
      const result = await lookup(group);
      const failed = result.failedPaperIds ?? (result.failed ? group.filter(id => !result.checkedPaperIds.includes(id)) : []);
      stats = {
        ...stats,
        updated: stats.updated + result.updated,
        review: stats.review + result.reviewPaperIds.length,
        missed: stats.missed + result.missed,
        skipped: stats.skipped + Math.max(0, group.length - result.checked),
        failedIds: stats.failedIds.concat(failed),
      };
    } catch (error) {
      stats = { ...stats, failedIds: stats.failedIds.concat(group), error: String(error instanceof Error ? error.message : error) };
    }
    stats = { ...stats, completed: i + group.length };
    report(stats);
  }
  return stats;
}
