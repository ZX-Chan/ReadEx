import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLibraryStore } from '../electron/backend/libraryStore.cjs';
import { createLibraryCommands } from '../electron/backend/libraryCommands.cjs';
import sqlite from '../electron/backend/nodeSqlite.cjs';

const { DatabaseSync } = sqlite;

function sample(t, count) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readex-search-'));
  const libraryDatabasePath = path.join(dataDir, 'catalog.sqlite');
  const appPaths = { dataDir, libraryDatabasePath, libraryPath: path.join(dataDir, 'catalog.json') };
  const store = createLibraryStore(appPaths);
  t.after(() => {
    store.close();
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 3 });
  });
  const papers = Array.from({ length: count }, (_, i) => ({
    id: 'p' + i, title: 'Article ' + i, source: 'local', sortOrder: i,
    authors: [], tags: [], categoryIds: [], attachments: [], keywords: [], isFavorite: i === count - 1,
  }));
  store.save({ papers });
  for (const { id } of papers) store.savePaperFulltext(id, id + ' measuring retrieval quality 中文子串 80%');
  const commands = createLibraryCommands({ store, appPaths, metadataResolver: {} });
  return { store, dataDir, libraryDatabasePath, commands,
    list: request => commands.library_list_papers({ request: { allMatches: true, ...request } }) };
}

for (const count of [4, 39]) {
  test('fulltext lookup and snippets use the same matches for ' + count + ' papers', async t => {
    const { store, list, commands } = sample(t, count);
    const last = 'p' + (count - 1);
    const preview = (query, paperIds, limit = 80) => commands.library_search_fulltext({ query, limit, paperIds });
    const query = '文子';
    const first = store.matchPaperText(query);
    assert.equal(store.matchPaperText(query), first);
    const matches = await first;
    assert.equal(matches.length, count);
    const scope = (await list({ categoryId: 'system-favorites', search: query })).map(p => p.id);
    assert.deepEqual(scope, [last]);
    const results = await preview(query, ['unknown', last, last, 'p0', 'p2'], 2);
    assert.deepEqual(results.map(row => row.paperId), [last, 'p0']);
    assert.match(results[0].snippet, /中文子串/);
    assert.deepEqual(await preview(query, []), []);
    assert.deepEqual(await preview('80_', [last]), []);
    assert.equal((await preview('80%', [last])).length, 1);
    assert.equal((await preview('asuring', undefined, 2)).length, 2);
    for (const term of ['retriev', '质量', 'meas quality', '文子', 'rieva', '80%', '80_']) {
      assert.deepEqual(await store.matchPaperText(term), store.searchPaperFulltextIds(term));
    }
    store.savePaperFulltext(last, 'completely different');
    assert.equal((await list({ search: '80_' })).length, 0);
    assert.equal((await list({ search: query })).length, count - 1);
    assert.deepEqual(await preview(query, [last]), []);
    assert.deepEqual(await store.matchPaperText('different'), [last]);
    store.savePaperFulltext(last, '中文资料');
    assert.deepEqual(await store.matchPaperText('different'), []);
    assert.equal((await list({ search: '中文' })).length, count);
    store.saveSync({ ...store.load(), papers: store.load().papers.slice(1) });
    assert.equal((await list({ search: '中文' })).length, count - 1);
    assert.deepEqual(await preview('中文', ['p0']), []);
  });
}

test('list snapshots omit settings and track reads, external commits, saves and restores', async t => {
  const { dataDir, libraryDatabasePath, store, list } = sample(t, 33);
  const initial = store.readCatalog();
  assert.equal('settings' in initial || 'webdav' in initial || 'githubSync' in initial, false);
  assert.equal(initial, store.readCatalog());
  assert.equal((await list({ search: '中文' })).length, 33);
  const snapshot = path.join(dataDir, 'backup.sqlite');
  store.snapshotTo(snapshot);
  store.recordPaperRead('p0', 500);
  assert.equal((await list({}))[0].lastReadAt, 500);
  const other = new DatabaseSync(libraryDatabasePath);
  try {
    other.prepare('UPDATE papers SET title = ? WHERE id = ?').run('Renamed', 'p1');
    other.prepare('UPDATE paper_fulltext SET full_text = ? WHERE paper_id = ?').run('新内容', 'p2');
  } finally { other.close(); }
  assert.equal((await list({ search: '中文' })).length, 32);
  assert.equal((await list({ search: 'Renamed' }))[0].id, 'p1');
  const edit = store.load();
  edit.papers[1].title = 'Changed';
  store.save(edit);
  assert.equal((await list({ search: 'Changed' }))[0].id, 'p1');
  await store.replaceWithSnapshot(snapshot);
  assert.equal((await list({}))[1].title, 'Article 1');
  assert.equal((await list({ search: '中文' })).length, 33);
  assert.deepEqual(await store.matchPaperText('新内容'), []);
});

test('a paper, a similar identifier, and a PDF mentioning it remain separate', async t => {
  const { store, list, commands } = sample(t, 38);
  const data = store.load();
  const [target, adjacent, mentions, arxiv, acl, conflict] = data.papers;
  target.doi = '10.5555/Study.82';
  adjacent.doi = '10.5555/study.820';
  arxiv.url = 'https://arxiv.org/abs/2401.01234v3';
  acl.doi = '10.18653/v1/2024.acl-long.52';
  conflict.doi = '10.18653/v1/2024.acl-short.52';
  conflict.url = 'https://aclanthology.org/2024.acl-long.52/';
  store.save(data);
  store.savePaperFulltext(mentions.id, '10.5555/STUDY.820 ' + 'body '.repeat(80) + 'Reference [1] https://doi.org/10.5555/Study.82.');
  store.savePaperFulltext(adjacent.id, 'Reported in a study. The sample includes 10 cohorts, 5555 trials and 82 measurements.');
  const exact = async search => (await list({ search, identifierMode: 'record' })).map(p => p.id);
  const pasted = 'https://doi.org/10.5555/STUDY.82?ref=library';
  assert.deepEqual(await exact(pasted), [target.id]);
  assert.deepEqual(await exact('doi: 10.5555/study.82.'), [target.id]);
  assert.deepEqual(await exact('10.5555/study.8'), []);
  assert.deepEqual(await exact('https://arxiv.org/pdf/2401.01234v2.pdf'), [arxiv.id]);
  assert.deepEqual(await exact('10.48550/arXiv.2401.01234'), [arxiv.id]);
  assert.deepEqual(await exact('https://aclanthology.org/2024.acl-long.52.pdf'), [acl.id]);
  assert.deepEqual(await exact(conflict.doi), [conflict.id]);
  assert.deepEqual(await list({ categoryId: 'system-favorites', search: pasted, identifierMode: 'record' }), []);
  assert.deepEqual((await list({ search: pasted, identifierMode: 'body' })).map(p => p.id), [mentions.id]);
  store.savePaperFulltext(adjacent.id, 'doi:10.5555/study.820 and 10.5555/study.82.2');
  const snippets = await commands.library_search_fulltext({ query: target.doi, paperIds: [mentions.id, adjacent.id] });
  assert.equal(snippets.length, 1);
  assert.match(snippets[0].snippet, /Reference \[1\]/);
  assert.doesNotMatch(snippets[0].snippet, /STUDY\.820/);
  store.savePaperFulltext(arxiv.id, 'https://arxiv.org/pdf/2401.01234v2.pdf and old identifier cs.AI/0101010v2');
  store.savePaperFulltext(acl.id, 'https://aclanthology.org/2024.acl-long.52.pdf');
  store.savePaperFulltext(conflict.id, '10.18653/v1/2024.acl-long.521 and arXiv:2401.01235, cs.AI/01010100');
  assert.deepEqual(await store.matchPaperText('2401.01234'), [arxiv.id]);
  assert.deepEqual(await store.matchPaperText('2401.0123'), []);
  assert.deepEqual(await store.matchPaperText('cs.ai/0101010'), [arxiv.id]);
  assert.deepEqual(await store.matchPaperText('2024.acl-long.52'), [acl.id]);

  const offline = createLibraryCommands({
    store, metadataResolver: { lookup() { throw new Error('Unexpected remote lookup'); } },
  });
  for (const input of [pasted, arxiv.url, 'https://aclanthology.org/2024.acl-long.52/']) {
    const result = await offline.library_quick_add_identifier({ request: { input } });
    assert.ok(result.duplicated && !result.downloadedPdf);
  }
  assert.equal(store.load().papers.length, data.papers.length);
});
