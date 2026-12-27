import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createLibraryCommands } = require('../electron/backend/libraryCommands.cjs');
const { createLibraryStore, sortPapers } = require('../electron/backend/libraryStore.cjs');

test('last-read sorting keeps unread papers after papers that have been opened', () => {
  const papers = [
    { id: 'unread', title: 'Unread', lastReadAt: null, sortOrder: 0, authors: [] },
    { id: 'old', title: 'Old', lastReadAt: 10, sortOrder: 1, authors: [] },
    { id: 'new', title: 'New', lastReadAt: 20, sortOrder: 2, authors: [] },
  ];

  assert.deepEqual(sortPapers(papers, { sortBy: 'lastReadAt', sortDirection: 'desc' }).map((paper) => paper.id), ['new', 'old', 'unread']);
  assert.deepEqual(sortPapers(papers, { sortBy: 'lastReadAt', sortDirection: 'asc' }).map((paper) => paper.id), ['old', 'new', 'unread']);
});

function createAppPaths() {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'paperquay-library-commands-test-'));

  return {
    dataDir,
    configPath: path.join(dataDir, '.settings', 'paperquay.config.json'),
    mineruCacheDir: path.join(dataDir, '.mineru-cache'),
    remotePdfDownloadDir: path.join(dataDir, '.downloads', 'pdfs'),
    libraryPath: path.join(dataDir, 'paperquay-library.json'),
    libraryDatabasePath: path.join(dataDir, 'paperquay-library.sqlite'),
    ragDatabasePath: path.join(dataDir, 'paperquay-rag.sqlite'),
    screenshotDir: path.join(dataDir, '.screenshots'),
  };
}

test('library_update_settings migrates stored PDFs into the new storage directory', async () => {
  const appPaths = createAppPaths();
  let store = null;

  try {
    const oldStorageDir = path.join(appPaths.dataDir, 'old-papers');
    const newStorageDir = path.join(appPaths.dataDir, 'new-papers');
    const relativePath = path.join('category-a', 'paper-1.pdf');
    const oldPdfPath = path.join(oldStorageDir, relativePath);
    const newPdfPath = path.join(newStorageDir, relativePath);

    await mkdir(path.dirname(oldPdfPath), { recursive: true });
    writeFileSync(oldPdfPath, '%PDF-1.7\npaper body\n');

    store = createLibraryStore(appPaths);
    const library = store.load();
    library.settings.storageDir = oldStorageDir;
    library.papers.push({
      id: 'paper-1',
      title: 'Migrated Paper',
      year: null,
      publication: null,
      doi: null,
      url: null,
      abstractText: null,
      keywords: [],
      importedAt: 1,
      updatedAt: 1,
      lastReadAt: null,
      readingProgress: 0,
      isFavorite: false,
      userNote: null,
      aiSummary: null,
      citation: null,
      source: 'local',
      sortOrder: 0,
      authors: [],
      tags: [],
      categoryIds: [],
      attachments: [{
        id: 'att-1',
        paperId: 'paper-1',
        kind: 'pdf',
        originalPath: oldPdfPath,
        storedPath: oldPdfPath,
        relativePath,
        fileName: 'paper-1.pdf',
        mimeType: 'application/pdf',
        fileSize: 20,
        contentHash: 'hash-1',
        createdAt: 1,
        missing: false,
      }],
    });
    await store.save(library);

    const commands = createLibraryCommands({ appPaths, store });
    const updatedSettings = await commands.library_update_settings({
      settings: {
        ...library.settings,
        storageDir: newStorageDir,
      },
    });

    assert.equal(updatedSettings.storageDir, newStorageDir);
    assert.equal(existsSync(newPdfPath), true);
    assert.equal(readFileSync(newPdfPath, 'utf8'), '%PDF-1.7\npaper body\n');

    const migrated = store.load().papers[0];
    assert.equal(migrated.attachments[0].storedPath, newPdfPath);
    assert.equal(migrated.attachments[0].relativePath, relativePath);
    assert.equal(migrated.attachments[0].missing, false);
  } finally {
    store?.close();
    rmSync(appPaths.dataDir, { recursive: true, force: true });
  }
});

test('library_fetch_citations stops immediately on OpenAlex HTTP 429 instead of hammering remaining papers', async () => {
  const appPaths = createAppPaths();
  let store = null;
  const originalFetch = globalThis.fetch;
  let requestCount = 0;

  try {
    store = createLibraryStore(appPaths);
    const library = store.load();
    library.settings.openAlexEnabled = true;
    for (let i = 0; i < 12; i += 1) {
      library.papers.push({
        id: `paper-${i}`,
        title: `Rate Limit Paper ${i}`,
        year: 2025,
        publication: null,
        doi: `10.1000/rl-${i}`,
        url: null,
        abstractText: null,
        keywords: [],
        importedAt: i,
        updatedAt: i,
        lastReadAt: null,
        readingProgress: 0,
        isFavorite: false,
        userNote: null,
        aiSummary: null,
        citation: null,
        source: 'local',
        sortOrder: i,
        authors: [],
        tags: [],
        categoryIds: [],
        attachments: [],
      });
    }
    await store.save(library);

    globalThis.fetch = async () => {
      requestCount += 1;
      return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const commands = createLibraryCommands({ appPaths, store });
    const results = await commands.library_fetch_citations({});
    assert.deepEqual(results, {});
    assert.ok(requestCount <= 3, `Expected circuit breaker after 429 (<=3 in-flight), got ${requestCount}`);
  } finally {
    globalThis.fetch = originalFetch;
    store?.close();
    rmSync(appPaths.dataDir, { recursive: true, force: true });
  }
});

test('library_delete_paper preserves empty user categories and library_update_paper updates categoryIds', async () => {
  const appPaths = createAppPaths();
  let store = null;

  try {
    store = createLibraryStore(appPaths);
    const library = store.load();
    const catId = 'cat-keep-empty';
    library.categories.push({
      id: catId,
      name: 'Keep Me',
      parentId: null,
      isSystem: false,
      systemKey: null,
      sortOrder: 10,
      createdAt: 1,
      updatedAt: 1,
      paperCount: 1,
    });
    library.papers.push({
      id: 'paper-cat-test',
      title: 'Categorized Paper',
      year: null,
      publication: null,
      doi: null,
      url: null,
      abstractText: null,
      keywords: [],
      importedAt: 1,
      updatedAt: 1,
      lastReadAt: null,
      readingProgress: 0,
      isFavorite: false,
      userNote: null,
      aiSummary: null,
      citation: null,
      source: 'local',
      sortOrder: 0,
      authors: [],
      tags: [],
      categoryIds: [catId],
      attachments: [],
    });
    await store.save(library);

    const commands = createLibraryCommands({ appPaths, store });
    const updated = await commands.library_update_paper({
      request: { paperId: 'paper-cat-test', categoryIds: [] },
    });
    assert.deepEqual(updated.categoryIds, []);

    const restored = await commands.library_update_paper({
      request: { paperId: 'paper-cat-test', categoryIds: [catId] },
    });
    assert.deepEqual(restored.categoryIds, [catId]);

    await commands.library_delete_paper({
      request: { paperId: 'paper-cat-test', deleteFiles: false },
    });

    const after = store.load();
    assert.equal(after.papers.length, 0);
    assert.ok(after.categories.some((cat) => cat.id === catId));
  } finally {
    store?.close();
    rmSync(appPaths.dataDir, { recursive: true, force: true });
  }
});
