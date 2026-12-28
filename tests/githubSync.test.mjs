import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  GithubSyncClient,
  fetchWithRetry,
  parseOwnerRepoInput,
} = require('../electron/backend/githubSyncClient.cjs');
const {
  gitBlobSha,
  isNonFastForwardConflict,
  mergeCategories,
  mergeGraphRelations,
  mergeNoteFolders,
  mergeNotes,
  mergePapers,
  mergeSyncedSettings,
  mergeTombstones,
  pdfAssetName,
  runGithubSync,
  sanitizeSettingsForSync,
} = require('../electron/backend/githubSync.cjs');
const { recordLocalTombstones } = require('../electron/backend/syncTombstones.cjs');

test('parseOwnerRepoInput splits owner/repo and strips .git suffix', () => {
  assert.deepEqual(parseOwnerRepoInput('ZX-Chan/readex-sync.git', ''), {
    owner: 'ZX-Chan',
    repo: 'readex-sync',
  });
  assert.deepEqual(parseOwnerRepoInput('@ZX-Chan', 'readex-sync'), {
    owner: 'ZX-Chan',
    repo: 'readex-sync',
  });
});

test('gitBlobSha computes standard Git blob SHA-1', () => {
  // Known git hash-object for "hello\n" is ce013625030ba8dba906f756967f9e9ca394464a
  assert.equal(gitBlobSha('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a');
});

test('mergePapers merges conflict-free across devices and preserves newer reading progress', () => {
  const local = [
    {
      id: 'p1',
      title: 'Local Old Title',
      updatedAt: 100,
      lastReadAt: 500,
      readingProgress: 0.85,
      attachments: [
        {
          id: 'att1',
          paperId: 'p1',
          fileName: 'p1.pdf',
          storedPath: 'D:\\pdfs\\p1.pdf',
          contentHash: 'abc123',
          missing: false,
        },
      ],
    },
    {
      id: 'p_local_only',
      title: 'Local Paper',
      updatedAt: 200,
      attachments: [],
    },
  ];
  const remote = [
    {
      id: 'p1',
      title: 'Remote Newer Title',
      updatedAt: 300,
      lastReadAt: 200,
      readingProgress: 0.4,
      attachments: [
        {
          id: 'att1',
          paperId: 'p1',
          fileName: 'p1.pdf',
          contentHash: 'abc123',
          assetName: pdfAssetName('abc123'),
        },
      ],
    },
    {
      id: 'p_remote_only',
      title: 'Remote Paper',
      updatedAt: 400,
      attachments: [
        {
          id: 'att2',
          paperId: 'p_remote_only',
          fileName: 'remote.pdf',
          contentHash: 'def456',
        },
      ],
    },
  ];

  const result = mergePapers(local, remote);
  assert.equal(result.papers.length, 3);
  assert.equal(result.pulledCount, 1);
  assert.equal(result.updatedLocalCount, 1);

  const p1 = result.papers.find((p) => p.id === 'p1');
  assert.equal(p1.title, 'Remote Newer Title');
  assert.equal(p1.readingProgress, 0.85);
  assert.equal(p1.attachments[0].storedPath, 'D:\\pdfs\\p1.pdf');
  assert.equal(p1.attachments[0].missing, false);

  const pRemote = result.papers.find((p) => p.id === 'p_remote_only');
  assert.equal(pRemote.attachments[0].missing, true);
});

test('mergeNotes propagates soft-delete tombstones by updatedAt', () => {
  const local = [
    { id: 'n1', title: 'Draft', content: 'v1', updatedAt: 100, deletedAt: null },
  ];
  const remote = [
    { id: 'n1', title: 'Draft', content: 'v1', updatedAt: 250, deletedAt: 250 },
    { id: 'n2', title: 'From B', content: 'hello', updatedAt: 200, deletedAt: null },
  ];
  const merged = mergeNotes(local, remote);
  assert.equal(merged.notes.length, 2);
  assert.equal(merged.notes.find((n) => n.id === 'n1').deletedAt, 250);
  assert.equal(merged.notes.find((n) => n.id === 'n2').title, 'From B');
});

test('mergeCategories and mergeGraphRelations merge by id and updatedAt', () => {
  const cats = mergeCategories(
    [{ id: 'c1', name: 'Old', updatedAt: 10, sortOrder: 1, isSystem: false }],
    [
      { id: 'c1', name: 'New', updatedAt: 20, sortOrder: 1, isSystem: false },
      { id: 'c2', name: 'ML', updatedAt: 15, sortOrder: 2, isSystem: false },
    ],
  );
  assert.equal(cats.length, 2);
  assert.equal(cats.find((c) => c.id === 'c1').name, 'New');

  const rels = mergeGraphRelations(
    [{ id: 'r1', source: 'p1', target: 'p2', reason: 'old', updatedAt: 10 }],
    [{ id: 'r1', source: 'p1', target: 'p2', reason: 'refined', updatedAt: 50 }],
  );
  assert.equal(rels.length, 1);
  assert.equal(rels[0].reason, 'refined');
});

test('end-to-end two-device sync with mocked GitHub Git Data & Release Assets API', async () => {
  // In-memory mock GitHub server state
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  let headCommitSha = null;
  let release = null;
  const releaseAssets = new Map();
  let nextAssetId = 1;
  let seq = 1;

  const mockFetch = async (url, init = {}) => {
    const method = (init.method || 'GET').toUpperCase();
    const u = new URL(url);
    const pathname = u.pathname;

    const jsonRes = (status, data) => ({
      ok: status >= 200 && status < 300,
      status,
      statusText: String(status),
      text: async () => JSON.stringify(data),
      json: async () => data,
    });

    // Repo info
    if (method === 'GET' && pathname === '/repos/alice/readex-sync') {
      return jsonRes(200, {
        full_name: 'alice/readex-sync',
        private: true,
        default_branch: 'main',
        permissions: { push: true },
      });
    }

    // Bootstrap README on empty repo
    if (method === 'PUT' && pathname === '/repos/alice/readex-sync/contents/README.md') {
      const body = JSON.parse(init.body);
      const text = Buffer.from(body.content, 'base64').toString('utf8');
      const bSha = gitBlobSha(text);
      blobs.set(bSha, text);
      const tSha = `tree_${seq++}`;
      trees.set(tSha, [{ path: 'README.md', type: 'blob', sha: bSha, size: text.length }]);
      const cSha = `commit_${seq++}`;
      commits.set(cSha, { sha: cSha, tree: { sha: tSha } });
      headCommitSha = cSha;
      return jsonRes(201, { commit: { sha: cSha } });
    }

    // Get branch ref
    if (method === 'GET' && pathname === '/repos/alice/readex-sync/git/ref/heads/main') {
      if (!headCommitSha) return jsonRes(404, { message: 'Not Found' });
      return jsonRes(200, { object: { sha: headCommitSha } });
    }

    // Get commit
    if (method === 'GET' && pathname.startsWith('/repos/alice/readex-sync/git/commits/')) {
      const sha = pathname.split('/').pop();
      return jsonRes(200, commits.get(sha));
    }

    // Get recursive tree
    if (method === 'GET' && pathname.startsWith('/repos/alice/readex-sync/git/trees/')) {
      const sha = pathname.split('/').pop();
      return jsonRes(200, { tree: trees.get(sha) || [] });
    }

    // Get blob
    if (method === 'GET' && pathname.startsWith('/repos/alice/readex-sync/git/blobs/')) {
      const sha = pathname.split('/').pop();
      const text = blobs.get(sha) || '';
      return jsonRes(200, {
        encoding: 'base64',
        content: Buffer.from(text, 'utf8').toString('base64'),
      });
    }

    // Create blob
    if (method === 'POST' && pathname === '/repos/alice/readex-sync/git/blobs') {
      const body = JSON.parse(init.body);
      const text = Buffer.from(body.content, 'base64').toString('utf8');
      const bSha = gitBlobSha(text);
      blobs.set(bSha, text);
      return jsonRes(201, { sha: bSha });
    }

    // Create tree
    if (method === 'POST' && pathname === '/repos/alice/readex-sync/git/trees') {
      const body = JSON.parse(init.body);
      const baseEntries = new Map((trees.get(body.base_tree) || []).map((e) => [e.path, e]));
      for (const entry of body.tree) {
        if (entry.sha === null) baseEntries.delete(entry.path);
        else baseEntries.set(entry.path, { path: entry.path, type: 'blob', sha: entry.sha, size: 10 });
      }
      const tSha = `tree_${seq++}`;
      trees.set(tSha, Array.from(baseEntries.values()));
      return jsonRes(201, { sha: tSha });
    }

    // Create commit
    if (method === 'POST' && pathname === '/repos/alice/readex-sync/git/commits') {
      const body = JSON.parse(init.body);
      const cSha = `commit_${seq++}`;
      commits.set(cSha, { sha: cSha, tree: { sha: body.tree }, message: body.message });
      return jsonRes(201, { sha: cSha });
    }

    // Update ref
    if (method === 'PATCH' && pathname === '/repos/alice/readex-sync/git/refs/heads/main') {
      const body = JSON.parse(init.body);
      headCommitSha = body.sha;
      return jsonRes(200, { object: { sha: headCommitSha } });
    }

    // Release by tag
    if (method === 'GET' && pathname === '/repos/alice/readex-sync/releases/tags/readex-blobs') {
      if (!release) return jsonRes(404, { message: 'Not Found' });
      return jsonRes(200, release);
    }

    // Create release
    if (method === 'POST' && pathname === '/repos/alice/readex-sync/releases') {
      release = {
        id: 77,
        tag_name: 'readex-blobs',
        upload_url: `${u.origin}/uploads/repos/alice/readex-sync/releases/77/assets{?name,label}`,
      };
      return jsonRes(201, release);
    }

    // List release assets
    if (method === 'GET' && pathname === '/repos/alice/readex-sync/releases/77/assets') {
      return jsonRes(
        200,
        Array.from(releaseAssets.values()).map((a) => ({
          id: a.id,
          name: a.name,
          size: a.bytes.length,
          url: `${u.origin}/repos/alice/readex-sync/releases/assets/${a.id}`,
        })),
      );
    }

    // Upload release asset
    if (method === 'POST' && pathname === '/uploads/repos/alice/readex-sync/releases/77/assets') {
      const name = u.searchParams.get('name');
      const assetId = nextAssetId++;
      const bytes = Buffer.from(init.body);
      releaseAssets.set(assetId, { id: assetId, name, bytes });
      return jsonRes(201, { id: assetId, name, size: bytes.length });
    }

    // Download release asset
    if (method === 'GET' && pathname.startsWith('/repos/alice/readex-sync/releases/assets/')) {
      const assetId = Number(pathname.split('/').pop());
      const asset = releaseAssets.get(assetId);
      if (!asset) return jsonRes(404, { message: 'Not Found' });
      return {
        ok: true,
        status: 200,
        arrayBuffer: async () => asset.bytes.buffer.slice(asset.bytes.byteOffset, asset.bytes.byteOffset + asset.bytes.byteLength),
      };
    }

    return jsonRes(404, { message: `Unhandled mock route: ${method} ${pathname}` });
  };

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-gh-sync-'));
  const dirA = path.join(tmpRoot, 'deviceA');
  const dirB = path.join(tmpRoot, 'deviceB');
  await fs.mkdir(dirA, { recursive: true });
  await fs.mkdir(dirB, { recursive: true });

  const pdfPathA = path.join(dirA, 'paper1.pdf');
  const pdfContent = Buffer.from('%PDF-1.4 mock paper content for sync test');
  await fs.writeFile(pdfPathA, pdfContent);

  function createFakeContext(baseDir, initialPapers, initialNotes) {
    let library = {
      settings: { storageDir: path.join(baseDir, 'storage') },
      githubSync: {
        enabled: true,
        owner: 'alice',
        repo: 'readex-sync',
        branch: 'main',
        token: 'ghp_test',
        releaseTag: 'readex-blobs',
        includePdfs: true,
        includeDerived: false,
      },
      categories: [{ id: 'cat_fv', name: 'Formal Verification', updatedAt: 100, sortOrder: 1, isSystem: false }],
      papers: initialPapers,
    };
    let notes = initialNotes.slice();
    return {
      appPaths: { dataDir: baseDir },
      store: {
        load: () => library,
        save: async (next) => {
          library = next;
        },
      },
      noteStore: {
        listNotes: () => notes.slice(),
        upsertSyncedNotes: (incoming) => {
          const map = new Map(notes.map((n) => [n.id, n]));
          for (const item of incoming) map.set(item.id, item);
          notes = Array.from(map.values());
          return incoming.length;
        },
      },
    };
  }

  const ctxA = createFakeContext(
    dirA,
    [
      {
        id: 'paper_1',
        title: 'VST Formal Verification',
        updatedAt: 1000,
        readingProgress: 0.5,
        lastReadAt: 1000,
        attachments: [
          {
            id: 'att_1',
            paperId: 'paper_1',
            kind: 'pdf',
            fileName: 'paper1.pdf',
            storedPath: pdfPathA,
            mimeType: 'application/pdf',
            fileSize: pdfContent.length,
            contentHash: '',
            createdAt: 1000,
            missing: false,
          },
        ],
      },
    ],
    [{ id: 'note_1', paperId: 'paper_1', title: 'Note A', content: 'Proof sketch', updatedAt: 1000, deletedAt: null }],
  );

  const client = new GithubSyncClient({
    owner: 'alice',
    repo: 'readex-sync',
    branch: 'main',
    token: 'ghp_test',
    apiBase: 'http://mock.local',
    fetchImpl: mockFetch,
  });

  // 1. Device A syncs to empty repo
  const resA1 = await runGithubSync(ctxA, client, { mode: 'sync' });
  assert.equal(resA1.ok, true);
  assert.equal(resA1.pdfUploaded, 1);
  assert.ok(resA1.pushedFilesCount >= 4);

  // 2. Device B (fresh machine) syncs -> pulls paper_1, note_1, and downloads PDF from Release Assets
  const ctxB = createFakeContext(dirB, [], []);
  const resB1 = await runGithubSync(ctxB, client, { mode: 'sync' });
  assert.equal(resB1.ok, true);
  assert.equal(resB1.papersPulled, 1);
  assert.equal(resB1.notesPulled, 1);
  assert.equal(resB1.pdfDownloaded, 1);
  assert.equal(resB1.pdfUploaded, 0);

  const pulledPaperB = ctxB.store.load().papers[0];
  assert.equal(pulledPaperB.title, 'VST Formal Verification');
  assert.equal(pulledPaperB.attachments[0].missing, false);
  const downloadedBytes = await fs.readFile(pulledPaperB.attachments[0].storedPath);
  assert.deepEqual(downloadedBytes, pdfContent);

  // 3. Device B edits note_1 and syncs -> Device A pulls updated note without re-uploading PDF
  ctxB.noteStore.upsertSyncedNotes([
    { id: 'note_1', paperId: 'paper_1', title: 'Note A (Edited on B)', content: 'Updated proof', updatedAt: 2000, deletedAt: null },
  ]);
  const resB2 = await runGithubSync(ctxB, client, { mode: 'sync' });
  assert.equal(resB2.pdfUploaded, 0);
  assert.equal(resB2.pdfSkipped, 1);

  const resA2 = await runGithubSync(ctxA, client, { mode: 'sync' });
  assert.equal(resA2.notesUpdated, 1);
  assert.equal(ctxA.noteStore.listNotes()[0].title, 'Note A (Edited on B)');

  await fs.rm(tmpRoot, { recursive: true, force: true });
});

test('release downloads use the signed URL without a credential or a second API lookup', async () => {
  const bytes = Buffer.from('%PDF-1.7 offline test');
  const signed = 'https://release-assets.githubusercontent.com/fixture/paper?signature=local';
  const calls = [];
  const client = new GithubSyncClient({
    owner: 'fixture', repo: 'private', token: 'local-test',
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      if (calls.length === 1) return new Response(null, { status: 302, headers: { location: signed } });
      return new Response(bytes, { headers: { 'content-type': 'application/pdf' } });
    },
  });
  assert.deepEqual(await client.downloadReleaseAsset(999), bytes);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer local-test');
  assert.equal(calls[0].init.redirect, 'manual');
  assert.equal(calls[1].url, signed);
  assert.equal(calls[1].init.headers.Authorization, undefined);
  assert.equal(calls[1].init.credentials, 'omit');
});

test('release downloads reject missing, unexpected or looping redirects, never falling back with a token', async () => {
  for (const location of ['', 'https://example.org/paper', 'http://github.com/release',
    'https://user@github.com/release', 'https://release-assets.githubusercontent.com/loop']) {
    let calls = 0;
    const client = new GithubSyncClient({ owner: 'fixture', repo: 'private', token: 'local-test',
      fetchImpl: async () => {
        calls++;
        return new Response(null, { status: 302, headers: { location } });
      },
    });
    await assert.rejects(() => client.downloadReleaseAsset(5), /下载地址|次数过多/);
    assert.equal(calls, location.endsWith('/loop') ? 5 : 1);
  }
});

test('a PDF download never accepts a login page, a truncated range or a binary error page', async () => {
  for (const [status, content] of [[200, '<html>Sign in</html>'], [206, '%PDF-1.7 truncated'], [200, 'proxy error']]) {
    const client = new GithubSyncClient({ owner: 'fixture', repo: 'private', token: 'local-test',
      fetchImpl: async () => new Response(content, { status, headers: { 'content-type': 'application/octet-stream' } }),
    });
    await assert.rejects(() => client.downloadReleaseAsset(5));
  }
});

test('an incomplete asset response cannot trigger a browser download of a private file', async () => {
  for (const status of [0, 403, 404]) {
    let calls = 0;
    const client = new GithubSyncClient({ owner: 'fixture', repo: 'private', token: 'local-test',
      fetchImpl: async () => { calls++; return { ok: false, status }; },
    });
    await assert.rejects(() => client.downloadReleaseAsset(5, 'https://github.com/fixture/private/releases/download/paper'));
    assert.equal(calls, 1);
  }
});

test('uploadReleaseAsset omits forbidden Content-Length header for Electron net.fetch compatibility', async () => {
  let capturedHeaders = null;
  let capturedBodyLen = 0;
  const mockFetch = async (_url, init = {}) => {
    capturedHeaders = init.headers || {};
    capturedBodyLen = init.body ? init.body.byteLength : 0;
    return {
      ok: true,
      status: 201,
      json: async () => ({ id: 42, name: 'pdf-test.pdf' }),
    };
  };

  const client = new GithubSyncClient({
    owner: 'alice',
    repo: 'readex-sync',
    token: 'ghp_test',
    apiBase: 'http://mock.local',
    fetchImpl: mockFetch,
  });

  await client.uploadReleaseAsset('http://mock.local/uploads{?name}', 'pdf-test.pdf', Buffer.from('%PDF-1.4 test'));
  const headerKeys = Object.keys(capturedHeaders).map((k) => k.toLowerCase());
  assert.equal(headerKeys.includes('content-length'), false);
  assert.equal(capturedHeaders['Content-Type'], 'application/octet-stream');
  assert.equal(capturedBodyLen, 13);
});

test('runGithubSync resolves PDFs via originalPath/relativePath fallback and warns when remote Release Asset is missing', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-gh-fallback-'));
  const dirA = path.join(tmpRoot, 'deviceA');
  const dirB = path.join(tmpRoot, 'deviceB');
  await fs.mkdir(dirA, { recursive: true });
  await fs.mkdir(dirB, { recursive: true });

  const originalPdfPath = path.join(dirA, 'linked-zotero.pdf');
  const pdfBytes = Buffer.from('%PDF-1.4 linked via originalPath only');
  await fs.writeFile(originalPdfPath, pdfBytes);

  const uploadedAssets = [];
  const fakeClient = {
    getBranchHead: async () => ({ commitSha: 'sha1', treeSha: 'tree1' }),
    getTreeMap: async () => new Map(),
    ensureBlobRelease: async () => ({ id: 88, upload_url: 'http://mock.local/upload{?name}' }),
    listReleaseAssets: async () => new Map(),
    uploadReleaseAsset: async (_uploadUrl, assetName, bytes) => {
      uploadedAssets.push({ assetName, size: bytes.length });
      return { id: 1, name: assetName };
    },
    commitFiles: async () => ({ committed: true, commitSha: 'sha2' }),
  };

  // Device A has storedPath empty, but originalPath points to valid local PDF
  let libA = {
    settings: { storageDir: path.join(dirA, 'storage') },
    githubSync: { includePdfs: true, includeDerived: false },
    categories: [],
    papers: [
      {
        id: 'paper_linked',
        title: 'Linked Paper',
        updatedAt: 1000,
        attachments: [
          {
            id: 'att_linked',
            paperId: 'paper_linked',
            kind: 'pdf',
            fileName: 'linked-zotero.pdf',
            storedPath: '',
            originalPath: originalPdfPath,
            relativePath: '',
            contentHash: '',
            fileSize: 0,
            missing: true,
          },
        ],
      },
    ],
  };
  const ctxA = {
    appPaths: { dataDir: dirA },
    store: { load: () => libA, save: async (next) => { libA = next; } },
    noteStore: { listNotes: () => [], upsertSyncedNotes: () => 0 },
  };

  const pushRes = await runGithubSync(ctxA, fakeClient, { mode: 'push' });
  assert.equal(pushRes.pdfUploaded, 1);
  assert.equal(uploadedAssets.length, 1);
  assert.ok(libA.papers[0].attachments[0].contentHash.length > 0);
  assert.equal(libA.papers[0].attachments[0].storedPath, originalPdfPath);
  assert.equal(libA.papers[0].attachments[0].missing, false);

  // Device B pulls a paper whose PDF asset does not exist in remote Release -> should emit explicit warning
  let libB = {
    settings: { storageDir: path.join(dirB, 'storage') },
    githubSync: { includePdfs: true, includeDerived: false },
    categories: [],
    papers: [
      {
        id: 'paper_missing_remote',
        title: 'Missing Remote PDF',
        updatedAt: 2000,
        attachments: [
          {
            id: 'att_missing',
            paperId: 'paper_missing_remote',
            kind: 'pdf',
            fileName: 'missing-in-cloud.pdf',
            storedPath: '',
            originalPath: null,
            relativePath: '',
            contentHash: 'deadbeef1234',
            fileSize: 1234,
            missing: true,
          },
        ],
      },
    ],
  };
  const ctxB = {
    appPaths: { dataDir: dirB },
    store: { load: () => libB, save: async (next) => { libB = next; } },
    noteStore: { listNotes: () => [], upsertSyncedNotes: () => 0 },
  };

  const pullRes = await runGithubSync(ctxB, fakeClient, { mode: 'pull' });
  assert.equal(pullRes.pdfDownloaded, 0);
  assert.ok(pullRes.warnings.some((w) => w.includes('missing-in-cloud.pdf') && w.includes('云端 Release 未找到 PDF')));

  await fs.rm(tmpRoot, { recursive: true, force: true });
});

test('settings sync never enables automatic AI jobs or changes their providers on another device', () => {
  const automatic = {
    autoGenerateSummary: true,
    autoTranslateSelection: true,
    autoTranslateImportedTitles: true,
    translationProvider: 'openai-compatible',
    selectionTranslationProvider: 'openai-compatible',
  };
  const portable = sanitizeSettingsForSync({ settings: { ...automatic, uiFontSize: 15 } }, {});
  assert.deepEqual(portable.readerSettings, { uiFontSize: 15 });
  const local = { autoGenerateSummary: false, autoTranslateSelection: false, translationProvider: 'microsoft' };
  for (const mode of ['sync', 'pull']) {
    const result = mergeSyncedSettings({ settings: local }, {}, {
      updatedAtMs: 5000, readerSettings: { ...automatic, uiFontSize: 16 },
    }, mode);
    assert.deepEqual(result.nextConfig.settings, { ...local, uiFontSize: 16 });
  }
});

test('sanitizeSettingsForSync strips API keys, tokens, proxy, and local paths while keeping Buddy prompts & UI prefs', () => {
  const localConfig = {
    version: 3,
    settingsUpdatedAtMs: 5000,
    settings: {
      uiStyle: 'nord',
      uiFontSize: 15,
      buddySystemPrompt: 'Custom workspace Buddy prompt',
      buddyPrompts: {
        readerQa: 'Custom reader QA prompt',
        heySpotlight: 'Custom /hey prompt',
        marginAnnotation: 'Custom margin note prompt',
        lenses: { reviewer: 'Strict reviewer prompt', reproduce: '', 'related-work': '', eli5: '', symbols: '' },
      },
      httpProxyUrl: 'http://mock.local',
      mineruCacheDir: 'D:\\local\\mineru',
      remotePdfDownloadDir: 'D:\\local\\downloads',
      qaActivePresetId: 'local-preset-1',
      agentModelPresetId: 'local-preset-2',
      apiKey: 'sk-should-never-leak',
    },
    secrets: {
      mineruApiToken: 'mineru-secret-token',
      translationApiKey: 'sk-trans-secret',
      qaModelPresets: [{ id: 'local-preset-1', apiKey: 'sk-preset-secret' }],
    },
  };
  const localLibrarySettings = {
    storageDir: 'D:\\CZX\\Papers',
    zoteroLocalDataDir: 'C:\\Users\\Me\\Zotero',
    openAlexApiKey: 'oa-secret-key',
    openAlexMailto: 'me@example.com',
    openAlexEnabled: true,
    autoRenameFiles: true,
    fileNamingRule: '{year}_{title}',
  };

  const portable = sanitizeSettingsForSync(localConfig, localLibrarySettings);
  const serialized = JSON.stringify(portable);

  assert.equal(portable.updatedAtMs, 5000);
  assert.equal(portable.readerSettings.uiStyle, 'nord');
  assert.equal(portable.readerSettings.buddySystemPrompt, 'Custom workspace Buddy prompt');
  assert.equal(portable.readerSettings.buddyPrompts.readerQa, 'Custom reader QA prompt');
  assert.equal(portable.readerSettings.buddyPrompts.lenses.reviewer, 'Strict reviewer prompt');
  assert.equal(portable.librarySettings.fileNamingRule, '{year}_{title}');
  assert.equal(portable.librarySettings.openAlexEnabled, true);

  // Strictly excluded: secrets, API keys, tokens, proxy, local paths, local preset IDs
  assert.equal(serialized.includes('sk-'), false);
  assert.equal(serialized.includes('mineru-secret-token'), false);
  assert.equal(serialized.includes('oa-secret-key'), false);
  assert.equal(serialized.includes('me@example.com'), false);
  assert.equal(serialized.includes('mock.local'), false);
  assert.equal(serialized.includes('D:\\\\CZX'), false);
  assert.equal(serialized.includes('Zotero'), false);
  assert.equal(serialized.includes('local-preset-1'), false);
  assert.equal('secrets' in portable, false);
});

test('mergeSyncedSettings applies newer remote settings while preserving local secrets and device paths', () => {
  const localConfig = {
    version: 3,
    settingsUpdatedAtMs: 1000,
    settings: {
      uiStyle: 'current',
      httpProxyUrl: 'http://mock.local',
      qaActivePresetId: 'device-b-preset',
      buddySystemPrompt: '',
    },
    secrets: {
      mineruApiToken: 'device-b-token',
      translationApiKey: 'sk-device-b-key',
    },
  };
  const localLibSettings = {
    storageDir: 'E:\\DeviceB\\Papers',
    zoteroLocalDataDir: 'E:\\Zotero',
    openAlexApiKey: 'oa-device-b',
    fileNamingRule: '{author}_{year}_{title}',
  };
  const remotePayload = {
    schemaVersion: 1,
    updatedAtMs: 5000,
    readerSettings: {
      uiStyle: 'forest',
      buddySystemPrompt: 'Synced Buddy prompt',
      buddyPrompts: {
        readerQa: 'Synced Reader QA',
        heySpotlight: '',
        marginAnnotation: '',
        lenses: { reviewer: 'Synced Reviewer', reproduce: '', 'related-work': '', eli5: '', symbols: '' },
      },
      // Even if a tampered remote tried to inject forbidden keys, allowlist blocks them
      httpProxyUrl: 'tampered-proxy',
      qaActivePresetId: 'device-a-preset',
    },
    librarySettings: {
      fileNamingRule: '{year}_{author}_{title}',
      storageDir: '/tampered/path',
      openAlexApiKey: 'tampered-key',
    },
  };

  const merged = mergeSyncedSettings(localConfig, localLibSettings, remotePayload, 'sync');
  assert.equal(merged.applied, true);
  assert.equal(merged.nextConfig.settingsUpdatedAtMs, 5000);
  assert.equal(merged.nextConfig.settings.uiStyle, 'forest');
  assert.equal(merged.nextConfig.settings.buddySystemPrompt, 'Synced Buddy prompt');
  assert.equal(merged.nextConfig.settings.buddyPrompts.lenses.reviewer, 'Synced Reviewer');
  // Local-only fields & secrets preserved untouched
  assert.equal(merged.nextConfig.settings.httpProxyUrl, 'http://mock.local');
  assert.equal(merged.nextConfig.settings.qaActivePresetId, 'device-b-preset');
  assert.equal(merged.nextConfig.secrets.translationApiKey, 'sk-device-b-key');
  assert.equal(merged.nextLibrarySettings.storageDir, 'E:\\DeviceB\\Papers');
  assert.equal(merged.nextLibrarySettings.openAlexApiKey, 'oa-device-b');
  assert.equal(merged.nextLibrarySettings.fileNamingRule, '{year}_{author}_{title}');
});

test('mergePapers resolves readingProgress symmetrically by lastReadAt', () => {
  const localNewer = mergePapers(
    [{ id: 'p1', updatedAt: 100, lastReadAt: 500, readingProgress: 0.2, attachments: [] }],
    [{ id: 'p1', updatedAt: 100, lastReadAt: 200, readingProgress: 0.8, attachments: [] }],
  );
  assert.equal(localNewer.papers[0].readingProgress, 0.2);

  const remoteNewer = mergePapers(
    [{ id: 'p1', updatedAt: 100, lastReadAt: 200, readingProgress: 0.8, attachments: [] }],
    [{ id: 'p1', updatedAt: 100, lastReadAt: 500, readingProgress: 0.2, attachments: [] }],
  );
  assert.equal(remoteNewer.papers[0].readingProgress, 0.2);

  const tied = mergePapers(
    [{ id: 'p1', updatedAt: 100, lastReadAt: 500, readingProgress: 0.3, attachments: [] }],
    [{ id: 'p1', updatedAt: 100, lastReadAt: 500, readingProgress: 0.7, attachments: [] }],
  );
  assert.equal(tied.papers[0].readingProgress, 0.7);
});

test('sync tombstones propagate deletions, delete remote paper blobs, clear last graph relation, and allow newer updates to win', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-gh-tombstones-'));
  const dirA = path.join(tmpRoot, 'deviceA');
  const dirB = path.join(tmpRoot, 'deviceB');
  await fs.mkdir(dirA, { recursive: true });
  await fs.mkdir(dirB, { recursive: true });

  // Unit checks for tombstone precedence
  const merged = mergeTombstones(
    { papers: { p_del: 300 }, categories: { c_del: 200 }, graphRelations: { r_del: 150 } },
    { papers: { p_del: 500 }, categories: {}, graphRelations: {} },
  );
  assert.equal(merged.papers.p_del, 500);

  const papersAfterTombstone = mergePapers(
    [{ id: 'p_del', updatedAt: 200, attachments: [] }, { id: 'p_revived', updatedAt: 600, attachments: [] }],
    [{ id: 'p_del', updatedAt: 400, attachments: [] }],
    { p_del: 500, p_revived: 300 },
  );
  assert.deepEqual(papersAfterTombstone.papers.map((p) => p.id), ['p_revived']);
  assert.equal(papersAfterTombstone.deletedLocalCount, 1);

  const catsAfterTombstone = mergeCategories(
    [{ id: 'system-all', name: 'All', isSystem: true, updatedAt: 1, sortOrder: 0 }, { id: 'c_del', name: 'Old', isSystem: false, updatedAt: 100, sortOrder: 1 }],
    [{ id: 'c_del', name: 'OldRemote', isSystem: false, updatedAt: 150, sortOrder: 1 }],
    { 'system-all': 9999, c_del: 200 },
  );
  assert.deepEqual(catsAfterTombstone.map((c) => c.id), ['system-all']);

  const relsAfterTombstone = mergeGraphRelations(
    [{ id: 'r_del', source: 'p1', target: 'p2', updatedAt: 100 }],
    [{ id: 'r_del', source: 'p1', target: 'p2', updatedAt: 120 }],
    { r_del: 200 },
  );
  assert.equal(relsAfterTombstone.length, 0);

  // End-to-end mocked repo confirming deletes propagate from A to B and clear last graph relation
  const remoteBlobs = new Map();
  let remoteTree = new Map();
  const putBlob = (text) => {
    const sha = gitBlobSha(text);
    remoteBlobs.set(sha, text);
    return sha;
  };
  const fakeClient = {
    getBranchHead: async () => ({ commitSha: 'c1', treeSha: 't1' }),
    getTreeMap: async () => new Map(remoteTree),
    getBlobText: async (sha) => remoteBlobs.get(sha) ?? '',
    commitFiles: async ({ upserts = [], deletes = [] }) => {
      for (const delPath of deletes) {
        remoteTree.delete(delPath);
      }
      for (const item of upserts) {
        const sha = putBlob(item.content);
        remoteTree.set(item.path, { path: item.path, sha });
      }
      return { committed: true, commitSha: 'c2' };
    },
  };

  let libA = {
    settings: { storageDir: path.join(dirA, 'storage') },
    githubSync: { includePdfs: false, includeDerived: false, includeSettings: false },
    categories: [{ id: 'c1', name: 'ML', isSystem: false, updatedAt: 100, sortOrder: 1 }],
    papers: [{ id: 'p1', title: 'To Delete', updatedAt: 100, categoryIds: ['c1'], attachments: [] }],
  };
  let libB = {
    settings: { storageDir: path.join(dirB, 'storage') },
    githubSync: { includePdfs: false, includeDerived: false, includeSettings: false },
    categories: [{ id: 'c1', name: 'ML', isSystem: false, updatedAt: 100, sortOrder: 1 }],
    papers: [{ id: 'p1', title: 'To Delete', updatedAt: 100, categoryIds: ['c1'], attachments: [] }],
  };
  const relationFileB = path.join(dirB, 'paperquay-knowledge-graph-relations.json');
  await fs.writeFile(relationFileB, JSON.stringify({ version: 1, relations: [{ id: 'r1', source: 'p1', target: 'p2', updatedAt: 100 }] }), 'utf8');

  const ctxA = {
    appPaths: { dataDir: dirA },
    store: { load: () => libA, save: async (next) => { libA = next; } },
    noteStore: { listNotes: () => [], upsertSyncedNotes: () => 0 },
  };
  const ctxB = {
    appPaths: { dataDir: dirB },
    store: { load: () => libB, save: async (next) => { libB = next; } },
    noteStore: { listNotes: () => [], upsertSyncedNotes: () => 0 },
  };

  try {
    // Seed remote from A
    await runGithubSync(ctxA, fakeClient, { mode: 'push' });
    assert.ok(remoteTree.has('readex-sync/papers/p1.json'));

    // Device A deletes p1, c1, and r1
    libA.papers = [];
    libA.categories = [];
    recordLocalTombstones(ctxA.appPaths, 'papers', ['p1'], 500);
    recordLocalTombstones(ctxA.appPaths, 'categories', ['c1'], 500);
    recordLocalTombstones(ctxA.appPaths, 'graphRelations', ['r1'], 500);

    await runGithubSync(ctxA, fakeClient, { mode: 'sync' });
    assert.equal(remoteTree.has('readex-sync/papers/p1.json'), false);
    assert.ok(remoteTree.has('readex-sync/tombstones.json'));

    // Device B syncs -> p1, c1, and the last relation r1 are all removed locally and do not resurrect
    await runGithubSync(ctxB, fakeClient, { mode: 'sync' });
    assert.equal(libB.papers.length, 0);
    assert.equal(libB.categories.length, 0);
    const savedRelsB = JSON.parse(await fs.readFile(relationFileB, 'utf8'));
    assert.equal(savedRelsB.relations.length, 0);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('runGithubSync retries once after HTTP 422 non-fast-forward conflict in sync mode', async () => {
  const conflictErr = Object.assign(new Error('GitHub API 请求失败 (422): Update is not a fast forward'), {
    status: 422,
  });
  assert.equal(isNonFastForwardConflict(conflictErr), true);
  assert.equal(isNonFastForwardConflict(Object.assign(new Error('Validation failed'), { status: 422 })), false);

  let commitAttempts = 0;
  let treeFetches = 0;
  const fakeClient = {
    getBranchHead: async () => ({ commitSha: `sha-${treeFetches}`, treeSha: `tree-${treeFetches}` }),
    getTreeMap: async () => {
      treeFetches += 1;
      return new Map();
    },
    getBlobText: async () => '',
    commitFiles: async () => {
      commitAttempts += 1;
      if (commitAttempts === 1) {
        throw conflictErr;
      }
      return { committed: true, commitSha: 'sha-retried' };
    },
  };

  let lib = {
    settings: { storageDir: '' },
    githubSync: { includePdfs: false, includeDerived: false, includeSettings: false },
    categories: [],
    papers: [{ id: 'p1', title: 'Race Paper', updatedAt: 100, categoryIds: [], attachments: [] }],
  };
  const ctx = {
    appPaths: { dataDir: '' },
    store: { load: () => lib, save: async (next) => { lib = next; } },
    noteStore: { listNotes: () => [], upsertSyncedNotes: () => 0 },
  };

  const progressMessages = [];
  const res = await runGithubSync(ctx, fakeClient, {
    mode: 'sync',
    onProgress: (p) => progressMessages.push(p.phase),
  });
  assert.equal(commitAttempts, 2);
  assert.equal(treeFetches, 2);
  assert.equal(res.commitSha, 'sha-retried');
  assert.ok(progressMessages.includes('retry'));

  commitAttempts = 0;
  await assert.rejects(
    () => runGithubSync(ctx, fakeClient, { mode: 'push' }),
    /立即双向同步/,
  );
  assert.equal(commitAttempts, 1);
});

test('fetchWithRetry cancels 429 response body and honors HTTP-date Retry-After', async () => {
  let calls = 0;
  let cancelled = false;
  const retryDate = new Date(Date.now() + 20).toUTCString();

  const res = await fetchWithRetry(
    async () => {
      calls += 1;
      if (calls === 1) {
        return {
          ok: false,
          status: 429,
          headers: { get: (name) => (name.toLowerCase() === 'retry-after' ? retryDate : null) },
          body: {
            cancel: async () => {
              cancelled = true;
            },
          },
        };
      }
      return { ok: true, status: 200, headers: { get: () => null } };
    },
    'https://api.github.com/test',
    {},
    { timeoutMs: 2000, maxAttempts: 2 },
  );

  assert.equal(res.status, 200);
  assert.equal(calls, 2);
  assert.equal(cancelled, true);
});

test('mergeNoteFolders propagates tombstones by updatedAt and syncs note-folders.json end-to-end', async () => {
  const merged = mergeNoteFolders(
    [
      { id: 'f1', name: 'Local Old', parentId: null, sortOrder: 0, createdAt: 10, updatedAt: 100, deletedAt: null },
      { id: 'f2', name: 'Deleted Locally', parentId: null, sortOrder: 1, createdAt: 10, updatedAt: 300, deletedAt: 300 },
    ],
    [
      { id: 'f1', name: 'Remote New', parentId: null, sortOrder: 0, createdAt: 10, updatedAt: 200, deletedAt: null },
      { id: 'f2', name: 'Stale Active', parentId: null, sortOrder: 1, createdAt: 10, updatedAt: 150, deletedAt: null },
      { id: 'f3', name: 'Remote Added', parentId: 'f1', sortOrder: 2, createdAt: 20, updatedAt: 250, deletedAt: null },
    ],
  );
  assert.equal(merged.find((f) => f.id === 'f1')?.name, 'Remote New');
  assert.equal(merged.find((f) => f.id === 'f2')?.deletedAt, 300);
  assert.equal(merged.find((f) => f.id === 'f3')?.parentId, 'f1');

  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-gh-folders-'));
  try {
    const blobs = new Map();
    let treeEntries = new Map();
    let seq = 0;

    const fakeClient = {
      async getBranchHead() {
        return treeEntries.size > 0 ? { commitSha: 'c1', treeSha: 't1' } : null;
      },
      async getTreeMap() {
        return new Map(treeEntries);
      },
      async getBlobText(sha) {
        return blobs.get(sha);
      },
      async commitFiles({ upserts }) {
        const next = new Map(treeEntries);
        for (const item of upserts) {
          seq += 1;
          const sha = gitBlobSha(item.content);
          blobs.set(sha, item.content);
          next.set(item.path, { path: item.path, sha, type: 'blob' });
        }
        treeEntries = next;
        return { commitSha: `commit-${seq}`, skipped: false };
      },
      async getOrCreateRelease() {
        return { id: 1, assets: [] };
      },
      async uploadReleaseAsset() {},
      async downloadReleaseAsset() {},
    };

    const makeDevice = (folders) => {
      let state = [...folders];
      const lib = { settings: { storageDir: tmpDir }, categories: [], papers: [] };
      return {
        getFolders: () => state,
        ctx: {
          appPaths: { dataDir: tmpDir },
          store: { load: () => lib, save: async (next) => Object.assign(lib, next) },
          noteStore: {
            listNotes: () => [],
            upsertSyncedNotes: () => 0,
            listFolders: () => state,
            upsertSyncedFolders: (next) => {
              state = [...next];
              return next.length;
            },
          },
        },
      };
    };

    const deviceA = makeDevice([
      { id: 'folder-a', name: 'Papers', parentId: null, sortOrder: 0, createdAt: 100, updatedAt: 100, deletedAt: null },
    ]);
    const deviceB = makeDevice([]);

    await runGithubSync(deviceA.ctx, fakeClient, { mode: 'sync' });
    assert.ok(treeEntries.has('readex-sync/note-folders.json'));

    await runGithubSync(deviceB.ctx, fakeClient, { mode: 'sync' });
    assert.deepEqual(
      deviceB.getFolders().map((f) => ({ id: f.id, name: f.name })),
      [{ id: 'folder-a', name: 'Papers' }],
    );
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
