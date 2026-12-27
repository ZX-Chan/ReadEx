import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createLibraryStore } = require('../electron/backend/libraryStore.cjs');
const { createLibraryCommands } = require('../electron/backend/libraryCommands.cjs');
const { createNoteStore } = require('../electron/backend/noteStore.cjs');
const { createNoteCommands } = require('../electron/backend/noteCommands.cjs');
const { createKnowledgeGraphCommands } = require('../electron/backend/knowledgeGraphCommands.cjs');
const { gitBlobSha, runGithubSync } = require('../electron/backend/githubSync.cjs');
const { loadLocalTombstones } = require('../electron/backend/syncTombstones.cjs');

function createDeviceAppPaths(prefix) {
  const dataDir = mkdtempSync(path.join(os.tmpdir(), prefix));
  return {
    dataDir,
    configPath: path.join(dataDir, '.settings', 'paperquay.config.json'),
    mineruCacheDir: path.join(dataDir, '.mineru-cache'),
    remotePdfDownloadDir: path.join(dataDir, '.downloads', 'pdfs'),
    libraryPath: path.join(dataDir, 'paperquay-library.json'),
    libraryDatabasePath: path.join(dataDir, 'paperquay-library.sqlite'),
    notesDatabasePath: path.join(dataDir, 'paperquay-notes.sqlite'),
    ragDatabasePath: path.join(dataDir, 'paperquay-rag.sqlite'),
    screenshotDir: path.join(dataDir, '.screenshots'),
  };
}

test('core backend integration: Library -> Notes -> Knowledge Graph -> Two-Device GitHub Sync', async () => {
  const deviceAPaths = createDeviceAppPaths('readex-e2e-a-');
  const deviceBPaths = createDeviceAppPaths('readex-e2e-b-');

  let storeA = null;
  let notesA = null;
  let storeB = null;
  let notesB = null;

  try {
    // Prepare Device A config with a secret API key and safe UI prefs
    await fs.mkdir(path.dirname(deviceAPaths.configPath), { recursive: true });
    await fs.writeFile(
      deviceAPaths.configPath,
      JSON.stringify({
        uiLanguage: 'zh-CN',
        uiFontSize: 15,
        summaryApiKey: 'sk-secret-do-not-upload',
        httpProxyUrl: 'http://127.0.0.1:7890',
      }),
    );

    storeA = createLibraryStore(deviceAPaths);
    notesA = createNoteStore(deviceAPaths);
    const libCmdsA = createLibraryCommands({ appPaths: deviceAPaths, store: storeA });
    const noteCmdsA = createNoteCommands({ noteStore: notesA });
    const graphCmdsA = createKnowledgeGraphCommands({
      appPaths: deviceAPaths,
      store: storeA,
      noteStore: notesA,
    });

    // 1. Library: nested categories, reorder, paper CRUD, categoryIds, delete paper preserves empty category
    const rootCat = await libCmdsA.library_create_category({ request: { name: 'Systems' } });
    const childCat = await libCmdsA.library_create_category({
      request: { name: 'Verification', parentId: rootCat.id },
    });
    const peerCat = await libCmdsA.library_create_category({ request: { name: 'LLM' } });
    await libCmdsA.library_reorder_categories({
      request: { parentId: null, categoryIds: [peerCat.id, rootCat.id] },
    });
    const afterReorder = storeA.load().categories.filter((c) => !c.isSystem && !c.parentId);
    assert.deepEqual(
      afterReorder.sort((a, b) => a.sortOrder - b.sortOrder).map((c) => c.id),
      [peerCat.id, rootCat.id],
    );

    const libA = storeA.load();
    libA.papers.push(
      {
        id: 'p1',
        title: 'VerifAST Separation Logic Queue Verification',
        year: '2025',
        publication: 'SOSP',
        doi: '10.1145/verifast',
        url: null,
        abstractText: 'Compositional separation logic framework for concurrent lock-free queue verification with Z3.',
        keywords: ['separation logic', 'verification', 'lock-free queue'],
        importedAt: 100,
        updatedAt: 200,
        lastReadAt: 250,
        readingProgress: 0.6,
        isFavorite: true,
        userNote: null,
        aiSummary: null,
        citation: null,
        source: 'local',
        sortOrder: 0,
        authors: [{ id: 'a1', name: 'Alice Zhang' }],
        tags: [{ id: 't1', name: 'verification' }],
        categoryIds: [childCat.id],
        attachments: [],
      },
      {
        id: 'p2',
        title: 'Automated Verification of Lock-Free Queue Memory Models',
        year: '2024',
        publication: 'OSDI',
        doi: null,
        url: null,
        abstractText: 'Automated separation logic verification for concurrent lock-free queue memory reclamation.',
        keywords: ['separation logic', 'verification', 'lock-free queue'],
        importedAt: 110,
        updatedAt: 210,
        lastReadAt: null,
        readingProgress: 0,
        isFavorite: false,
        userNote: null,
        aiSummary: null,
        citation: null,
        source: 'local',
        sortOrder: 1,
        authors: [{ id: 'a2', name: 'Bob Li' }],
        tags: [{ id: 't2', name: 'verification' }],
        categoryIds: [childCat.id],
        attachments: [],
      },
      {
        id: 'p-temp',
        title: 'Temporary Paper To Delete',
        year: '2023',
        publication: null,
        doi: null,
        url: null,
        abstractText: null,
        keywords: [],
        importedAt: 120,
        updatedAt: 220,
        lastReadAt: null,
        readingProgress: 0,
        isFavorite: false,
        userNote: null,
        aiSummary: null,
        citation: null,
        source: 'local',
        sortOrder: 2,
        authors: [],
        tags: [],
        categoryIds: [peerCat.id],
        attachments: [],
      },
    );
    await storeA.save(libA);

    // Update categoryIds on p2 and verify
    const updatedP2 = await libCmdsA.library_update_paper({
      request: { paperId: 'p2', categoryIds: [childCat.id, rootCat.id] },
    });
    assert.deepEqual(updatedP2.categoryIds, [childCat.id, rootCat.id]);

    // Delete p-temp and verify empty peerCat is PRESERVED while paper tombstone is recorded
    await libCmdsA.library_delete_paper({ request: { paperId: 'p-temp', deleteFiles: false } });
    assert.ok(storeA.load().categories.some((c) => c.id === peerCat.id));
    assert.ok(loadLocalTombstones(deviceAPaths).papers['p-temp']);

    // 2. Notes: nested SQLite folders, create/FTS/backlinks, delete + restore, snapshot/restore
    const savedFolders = noteCmdsA.notes_save_folders({
      folders: [
        { id: 'nf-1', name: 'Reading Notes', parentId: null },
        { id: 'nf-2', name: 'Concurrency', parentId: 'nf-1' },
      ],
    });
    assert.equal(savedFolders.length, 2);

    const n1 = noteCmdsA.notes_create({
      request: {
        paperId: 'global-notes',
        type: 'standalone',
        title: 'Queue Proof Notes',
        content: 'Analyzing @p1 and referencing [[Followup Note]] unique_fts_token_8841',
        contentText: 'Analyzing @p1 and referencing [[Followup Note]] unique_fts_token_8841',
        folderId: 'nf-2',
        linkedPaperId: 'p1',
        linkedPaperIds: ['p1'],
      },
    });
    const n2 = noteCmdsA.notes_create({
      request: {
        paperId: 'global-notes',
        type: 'standalone',
        title: 'Followup Note',
        content: 'Backlink target referencing [[Queue Proof Notes]]',
        contentText: 'Backlink target referencing [[Queue Proof Notes]]',
        folderId: 'nf-1',
      },
    });
    assert.equal(noteCmdsA.notes_list({ request: { search: 'unique_fts_token_8841' } }).length, 1);
    assert.equal(noteCmdsA.notes_backlinks({ noteId: n1.id }).length, 1);
    assert.equal(noteCmdsA.notes_backlinks({ noteId: n1.id })[0].sourceNoteId, n2.id);

    // Create genuine mutual cycle n1 <-> n2 so sync exercises two-pass upsertSyncedNotes
    noteCmdsA.notes_update({ id: n1.id, patch: { linkedNoteIds: [n2.id] } });
    assert.equal(noteCmdsA.notes_backlinks({ noteId: n2.id }).length, 1);

    // Delete & restore round trip
    noteCmdsA.notes_delete({ id: n2.id });
    assert.equal(noteCmdsA.notes_get({ id: n2.id }), null);
    const restoredN2 = noteCmdsA.notes_restore({ id: n2.id });
    assert.ok(restoredN2);
    assert.equal(restoredN2.deletedAt, null);

    // Snapshot & restore preserves note_folders
    const snapPath = path.join(deviceAPaths.dataDir, 'snap-notes.sqlite');
    notesA.snapshotTo(snapPath);
    noteCmdsA.notes_save_folders({ folders: [] });
    assert.equal(noteCmdsA.notes_list_folders({}).length, 0);
    await notesA.replaceWithSnapshot(snapPath);
    assert.equal(noteCmdsA.notes_list_folders({}).length, 2);

    // 3. Knowledge Graph: topic_similarity, note_paper, note_link, custom relation CRUD + tombstone
    const customRel = graphCmdsA.knowledge_graph_create_relation({
      request: {
        source: 'paper:p1',
        target: 'paper:p2',
        label: 'extends',
        description: 'Builds upon memory model',
        type: 'custom_relation',
      },
    });
    const tempRel = graphCmdsA.knowledge_graph_create_relation({
      request: {
        source: 'paper:p2',
        target: 'paper:p1',
        label: 'temp',
        type: 'custom_relation',
      },
    });
    graphCmdsA.knowledge_graph_delete_relation({ relationId: tempRel.id });
    assert.ok(loadLocalTombstones(deviceAPaths).graphRelations[tempRel.id]);

    const snapshotA = graphCmdsA.knowledge_graph_get({ request: { perspective: 'mixed' } });
    assert.ok(snapshotA.edges.some((e) => e.id === customRel.id));
    assert.ok(snapshotA.edges.some((e) => e.type === 'topic_similarity'));
    assert.ok(snapshotA.edges.some((e) => e.type === 'note_paper'));
    assert.ok(snapshotA.edges.some((e) => e.type === 'note_link'));

    // 4. Two-Device GitHub Sync round trip (papers, categories, notes, note folders, graph relations, secret-stripped settings, tombstones)
    const blobs = new Map();
    let treeEntries = new Map();
    let commitSeq = 0;

    const fakeClient = {
      async getBranchHead() {
        return treeEntries.size > 0 ? { commitSha: `c-${commitSeq}`, treeSha: `t-${commitSeq}` } : null;
      },
      async getTreeMap() {
        return new Map(treeEntries);
      },
      async getBlobText(sha) {
        return blobs.get(sha);
      },
      async commitFiles({ upserts = [], deletes = [] }) {
        const next = new Map(treeEntries);
        for (const d of deletes) next.delete(d);
        for (const item of upserts) {
          const sha = gitBlobSha(item.content);
          blobs.set(sha, item.content);
          next.set(item.path, { path: item.path, sha, type: 'blob' });
        }
        commitSeq += 1;
        treeEntries = next;
        return { commitSha: `c-${commitSeq}`, skipped: false };
      },
      async getOrCreateRelease() {
        return { id: 1, assets: [] };
      },
      async uploadReleaseAsset() {},
      async downloadReleaseAsset() {},
    };

    await runGithubSync(
      { appPaths: deviceAPaths, store: storeA, noteStore: notesA },
      fakeClient,
      { mode: 'sync' },
    );

    // Verify secrets were stripped from remote settings.json
    const settingsEntry = treeEntries.get('readex-sync/settings.json');
    assert.ok(settingsEntry);
    const remoteSettingsRaw = blobs.get(settingsEntry.sha);
    assert.ok(!remoteSettingsRaw.includes('sk-secret-do-not-upload'));
    assert.ok(!remoteSettingsRaw.includes('127.0.0.1:7890'));

    // Pull into clean Device B
    storeB = createLibraryStore(deviceBPaths);
    notesB = createNoteStore(deviceBPaths);
    await fs.mkdir(path.dirname(deviceBPaths.configPath), { recursive: true });
    await fs.writeFile(deviceBPaths.configPath, JSON.stringify({ uiLanguage: 'en-US' }));

    await runGithubSync(
      { appPaths: deviceBPaths, store: storeB, noteStore: notesB },
      fakeClient,
      { mode: 'sync' },
    );

    const libB = storeB.load();
    assert.deepEqual(libB.papers.map((p) => p.id).sort(), ['p1', 'p2']);
    assert.ok(libB.categories.some((c) => c.id === peerCat.id));
    assert.equal(notesB.listNotes().length, 2);
    assert.equal(notesB.listFolders().length, 2);
    assert.equal(notesB.listBacklinks({ noteId: n1.id }).length, 1);
    assert.equal(notesB.listBacklinks({ noteId: n2.id }).length, 1);
    const graphCmdsB = createKnowledgeGraphCommands({
      appPaths: deviceBPaths,
      store: storeB,
      noteStore: notesB,
    });
    const relsB = graphCmdsB.knowledge_graph_list_relations();
    assert.deepEqual(relsB.map((r) => r.id), [customRel.id]);
    assert.ok(loadLocalTombstones(deviceBPaths).papers['p-temp']);
  } finally {
    storeA?.close();
    notesA?.close();
    storeB?.close();
    notesB?.close();
    rmSync(deviceAPaths.dataDir, { recursive: true, force: true });
    rmSync(deviceBPaths.dataDir, { recursive: true, force: true });
  }
});
