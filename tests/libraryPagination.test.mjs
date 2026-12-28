import assert from 'node:assert/strict';
import test from 'node:test';
import { createLibraryCommands } from '../electron/backend/libraryCommands.cjs';
import { sortPapers } from '../electron/backend/libraryStore.cjs';

function library() {
  const all = Array.from({ length: 1205 }, (_, index) => ({
    id: String(index), sortOrder: index, importedAt: index, title: 'Research paper ' + index,
    tags: index === 1204 ? [{ id: 'tools', name: 'tools' }] : [], authors: [], keywords: [],
    categoryIds: index > 1000 ? ['child'] : [], isFavorite: index === 1111,
  }));
  const data = { papers: all, categories: [
    { id: 'all', systemKey: 'all' }, { id: 'new', systemKey: 'recent' },
    { id: 'inbox', systemKey: 'uncategorized' }, { id: 'star', systemKey: 'favorites' },
    { id: 'child', parentId: 'folder' }, { id: 'folder' },
  ] };
  const store = { load: () => data, save: value => Object.assign(data, value),
    searchPaperFulltextIds: query => query === '正文' ? all.map(p => p.id) : [] };
  const commands = createLibraryCommands({ store, metadataResolver: {} });
  const list = request => commands.library_list_papers({ request });
  return { list, data, commands };
}

test('the library view can filter all matches without changing bounded callers', async () => {
  const { list } = library();
  assert.equal((await list({})).length, 300);
  assert.equal((await list({ limit: 5000 })).length, 1000);
  assert.equal((await list({ allMatches: true })).length, 1205);
  assert.equal((await list({ allMatches: true, search: 'research', categoryId: 'all' })).length, 1205);
  assert.equal((await list({ limit: 1, paperIds: ['1192'] }))[0].id, '1192');
  const favorites = await list({ categoryId: 'star', search: '正文', allMatches: true });
  assert.deepEqual(favorites.map(p => p.id), ['1111']);
  const recent = await list({ categoryId: 'new', search: '正文', allMatches: true });
  assert.equal(recent.length, 30);
  assert.equal(recent[0].id, '1175');
  assert.equal((await list({ categoryId: 'inbox', allMatches: true })).length, 1001);
  assert.equal((await list({ categoryId: 'folder', search: '正文', allMatches: true })).length, 204);
  const tags = await list({ categoryId: 'folder', tagId: 'tools', search: '正文', allMatches: true });
  assert.deepEqual(tags.map(p => p.id), ['1204']);
  assert.deepEqual(await list({ categoryId: 'inbox', tagId: 'tools', search: '正文', allMatches: true }), []);
});

test('reordering a subset moves only the requested papers within their global positions', async () => {
  const { data, commands } = library();
  const ids = () => sortPapers(data.papers).map(p => p.id);
  const before = ids();
  await commands.library_reorder_papers({ request: { paperIds: ['1204', 'absent', '1204', '500', '1128'] } });
  const expected = before.slice();
  expected[500] = '1204';
  expected[1128] = '500';
  expected[1204] = '1128';
  assert.deepEqual(ids(), expected);
  assert.equal(new Set(data.papers.map(p => p.sortOrder)).size, 1205);
});

test('batch previews read only existing lengths and failed metadata can be retried by ID', async () => {
  const { data } = library();
  const commands = createLibraryCommands({
    store: { load: () => data, listIndexedTextLengths: () => ({ '1200': 600, '1204': 90 }) },
    metadataResolver: { lookup: async paper => {
      if (paper.id === '1204') throw new Error('offline');
      return null;
    } },
  });
  assert.deepEqual(await commands.library_indexed_text_lengths(), { '1200': 600, '1204': 90 });
  const result = await commands.library_resolve_venues({ request: { force: true, paperIds: ['1204', '1200'] } });
  assert.deepEqual(result.checkedPaperIds, ['1200']);
  assert.deepEqual(result.failedPaperIds, ['1204']);
  assert.equal(result.missed, 1);
  assert.equal(result.updated, 0);
});

test('a late batch result leaves a newer overview intact while explicit replacement remains possible', async () => {
  const { commands, data } = library();
  const paper = data.papers[3];
  const write = (aiSummary, onlyIfSummaryMissing = true) => commands.library_update_paper({
    request: { paperId: paper.id, aiSummary, onlyIfSummaryMissing },
  });
  paper.aiSummary = ' ';
  await write('first');
  assert.equal(paper.aiSummary, 'first');
  await write('late');
  assert.equal(paper.aiSummary, 'first');
  await write('updated', false);
  assert.equal(paper.aiSummary, 'updated');
});
