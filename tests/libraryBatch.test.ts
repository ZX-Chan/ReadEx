import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planLibraryBatch, runMetadataBatch } from '../src/features/literature/libraryBatch.ts';
import type { LiteraturePaper } from '../src/types/library.ts';

const library = Array.from({ length: 1205 }, (_, i) => ({
  id: String(i), title: 'Paper ' + i,
  aiSummary: i === 1 ? 'done' : ' ',
  attachments: [{ kind: 'pdf', missing: i === 2, storedPath: i === 3 ? '' : i + '.pdf' }],
} as LiteraturePaper));

test('scopes never expand empty, deleted or repeated IDs into a library-wide operation', () => {
  const batch = (ids: string[] | 'all') => planLibraryBatch(library, ids, 'overview');
  assert.deepEqual(batch([]).ids, []);
  assert.deepEqual(batch(['obsolete']).ids, []);
  assert.deepEqual(batch(['1204', '7', '1204', '0']).ids, ['1204', '7', '0']);
  const all = batch('all');
  assert.equal(all.count, 1205);
  assert.equal(all.ids.length, 1202);
  assert.equal(all.ids.at(-1), '1204');
  assert.equal(all.existing, 1);
  assert.equal(all.missing, 2);
});

test('only available indexed characters contribute to the overview estimate', () => {
  const lengths = { '1204': 4000, '0': 1200, '1': 300, '2': 100, '8': -200 };
  const batch = planLibraryBatch(library, ['1', '2', '0', '8', '1204', '9'], 'overview', lengths);
  assert.equal(batch.indexed, 2);
  assert.equal(batch.chars, 5200);
  assert.deepEqual(batch.ids, ['0', '8', '1204', '9']);
  const items = [...library.slice(1, 4), { ...library[0], title: '', doi: '' }];
  assert.deepEqual(planLibraryBatch(items, 'all', 'metadata').ids, ['1', '2', '3']);
});

test('metadata progress distinguishes failed, missing, ambiguous and unattempted papers', async () => {
  const all = library.slice(0, 11).map(p => p.id);
  let chunks = 0;
  const result = await runMetadataBatch(all, async ids => {
    if (++chunks === 2) throw new Error('offline');
    return { checked: 4, updated: 1, reviewPaperIds: [ids[1]], missed: 1,
      checkedPaperIds: ids.slice(0, 3), failed: 1, failedPaperIds: [ids[3]] };
  }, async () => chunks < 2, () => {});
  assert.equal(chunks, 2);
  assert.equal(result.completed, 8);
  assert.equal(result.review, 1);
  assert.equal(result.updated, 1);
  assert.equal(result.missed, 1);
  assert.equal(result.error, 'offline');
  assert.deepEqual(result.failedIds, ['3', '4', '5', '6', '7']);
  assert.deepEqual(planLibraryBatch(library, result.failedIds, 'metadata').ids, result.failedIds);
});

test('a PDF with a relative path needs a storage root and a missing attachment can have an available sibling', () => {
  const paper = { ...library[3], attachments: [library[2].attachments[0], { ...library[3].attachments[0], relativePath: 'dir/doc.pdf' }] };
  assert.equal(planLibraryBatch([paper], 'all', 'overview').ids.length, 0);
  assert.equal(planLibraryBatch([paper], 'all', 'overview', {}, 'D:/library').ids.length, 1);
});
