import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createLibraryDatabaseStore } = require('../electron/backend/libraryDatabaseStore.cjs');

test('libraryDatabaseStore supports fulltext FTS5/CJK search, save preservation, pruning, and UI meta', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readex-fts-test-'));
  const appPaths = {
    dataDir: tempDir,
    libraryPath: path.join(tempDir, 'library.json'),
    libraryDatabasePath: path.join(tempDir, 'library.sqlite'),
  };
  const store = createLibraryDatabaseStore(appPaths, {
    normalizeLibrary: (raw) => ({
      settings: raw?.settings ?? {},
      webdav: raw?.webdav ?? {},
      categories: raw?.categories ?? [],
      papers: raw?.papers ?? [],
    }),
  });

  try {
    const library = {
      settings: {},
      webdav: {},
      categories: [],
      papers: [
        { id: 'p1', title: 'Paper One', source: 'local', sortOrder: 0, authors: [], tags: [], categoryIds: [], attachments: [], keywords: [] },
        { id: 'p2', title: 'Paper Two', source: 'local', sortOrder: 1, authors: [], tags: [], categoryIds: [], attachments: [], keywords: [] },
      ],
    };
    store.save(library);

    assert.equal(
      store.savePaperFulltext('p1', 'We evaluate speculative decoding with Triton kernels on GSM8K benchmark.'),
      true,
    );
    assert.equal(
      store.savePaperFulltext('p2', '该方法在代码漏洞检测任务上显著提升了召回率与精度。'),
      true,
    );

    assert.deepEqual(store.listIndexedPaperIds().sort(), ['p1', 'p2']);

    const asciiHits = store.searchPaperFulltext('speculative decoding');
    assert.equal(asciiHits.length, 1);
    assert.equal(asciiHits[0].paperId, 'p1');
    assert.match(asciiHits[0].snippet, /speculative decoding/i);

    const cjkHits = store.searchPaperFulltext('漏洞检测');
    assert.equal(cjkHits.length, 1);
    assert.equal(cjkHits[0].paperId, 'p2');
    assert.match(cjkHits[0].snippet, /漏洞检测/);

    // UI metadata persists safely across store.save()
    store.setUiMeta('readex_ui_state_v1', { version: 1, savedViews: [{ id: 'v1', name: 'CCF A' }] });
    store.save(library);
    assert.deepEqual(store.getUiMeta('readex_ui_state_v1'), {
      version: 1,
      savedViews: [{ id: 'v1', name: 'CCF A' }],
    });

    // References belong to the DOI. A delayed reply cannot restore the old
    // references after the DOI or paper has changed.
    const record = library.papers[0];
    const firstDoi = '10.1234/example';
    Object.assign(record,{doi:firstDoi});
    store.save(library);
    const refs = [{title:'An earlier related study', doi:'10.1234/cited'}];
    store.saveReferences('p1',refs,firstDoi);
    Object.assign(record,{doi:'https://doi.org/10.1234/EXAMPLE',userNote:'edited'});
    store.save(library);
    assert.equal(store.loadReferences('p1').length,1);
    Object.assign(record,{doi:'10.1234/replacement'});
    store.save(library);
    assert.throws(()=>store.saveReferences('p1',refs,firstDoi),/METADATA_CHANGED/);
    assert.deepEqual(store.loadReferences('p1'),[]);
    assert.deepEqual(store.listIndexedPaperIds().sort(), ['p1','p2']);

    // Deleting a paper from the library automatically prunes its fulltext entry on save
    store.save({ ...library, papers: [library.papers[0]] });
    assert.deepEqual(store.listIndexedPaperIds(), ['p1']);
    assert.equal(store.searchPaperFulltext('漏洞检测').length, 0);
  } finally {
    store.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('fulltext membership includes late results without lifting the snippet limit', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readex-id-search-'));
  const store = createLibraryDatabaseStore({
    dataDir: tempDir, libraryPath: path.join(tempDir, 'library.json'),
    libraryDatabasePath: path.join(tempDir, 'library.sqlite'),
  }, { normalizeLibrary: raw => raw });
  try {
    const papers = Array.from({ length: 207 }, (_, i) => ({
      id: 'paper-' + i, title: 'Study ' + i, source: 'local', sortOrder: i,
      authors: [], tags: [], categoryIds: [], attachments: [], keywords: [],
    }));
    store.save({ settings: {}, webdav: {}, categories: [], papers });
    for (const { id } of papers) store.savePaperFulltext(id, '中文检索 retrieval methods 80%');
    assert.equal(store.searchPaperFulltext('检索', 500).length, 200);
    assert.equal(store.searchPaperFulltext('retrieval', 8).length, 8);
    for (const query of ['检索', 'retrieval', '80%']) {
      const ids = store.searchPaperFulltextIds(query);
      assert.equal(ids.length, papers.length);
      assert.ok(ids.includes('paper-206'));
    }
    assert.deepEqual(store.searchPaperFulltextIds('检_'), []);
    assert.deepEqual(store.searchPaperFulltextIds(' '), []);
  } finally {
    store.close();
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
