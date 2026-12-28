import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAppPaths, createLibraryStore } from '../electron/backend/libraryStore.cjs';
import { createGithubSyncCommands } from '../electron/backend/githubSyncCommands.cjs';
import { createNoteStore } from '../electron/backend/noteStore.cjs';
import { createLibraryCommands } from '../electron/backend/libraryCommands.cjs';
import { gitBlobSha, runGithubSync, toPortablePaper } from '../electron/backend/githubSync.cjs';
import { hashBytes } from '../electron/backend/utils.cjs';
import { GithubSyncClient } from '../electron/backend/githubSyncClient.cjs';

const paper = (userNote, updatedAt = 1000) => ({
  id: 'p1', title: 'Offline test', importedAt: 500, updatedAt, attachments: [], userNote,
});
const paperPath = 'readex-sync/papers/p1.json';

async function device(t, rows = []) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-sync-test-'));
  const appPaths = createAppPaths({ getPath: () => home });
  await fs.mkdir(appPaths.dataDir, { recursive: true });
  const store = createLibraryStore(appPaths);
  t.after(async () => {
    store.close();
    await fs.rm(home, { recursive: true, force: true });
  });
  const initial = store.load();
  initial.papers = rows;
  Object.assign(initial.githubSync, {
    enabled: true, owner: 'test', repo: 'demo', branch: 'main',
    includeSettings: false, includePdfs: false, includeDerived: false,
  });
  await store.save(initial);
  const context = { store, appPaths, noteStore: { listNotes: () => [] } };
  return { ...context, commands: createLibraryCommands(context), home };
}

// Only GitHub and the clock of the competing device are simulated.
function remote() {
  const files = new Map();
  let revision = 1;
  return {
    files,
    getBranchHead: async () => ({ commitSha: 'c' + revision, treeSha: 't' + revision }),
    async getTreeMap() {
      return new Map(Array.from(files, ([path, body]) => [path, { path, sha: gitBlobSha(body) }]));
    },
    async getBlobText(sha) {
      for (const body of files.values()) if (gitBlobSha(body) === sha) return body;
      throw Error('missing');
    },
    async commitFiles({ upserts, deletes, expectedHead }) {
      if (expectedHead && expectedHead !== 'c' + revision) {
        throw Object.assign(Error('not a fast forward'), { status: 422 });
      }
      for (const { path, content } of upserts) files.set(path, content);
      for (const path of deletes) files.delete(path);
      return { committed: true, commitSha: 'c' + ++revision };
    },
  };
}

for (const mode of ['sync', 'pull']) {
  test(mode + ' preserves a concurrent import and note edit in SQLite', async t => {
    const a = await device(t, [paper('before')]);
    const client = remote();
    const source = path.join(a.home, 'new.pdf');
    await fs.writeFile(source, '%PDF-1.4\n%%EOF');
    client.getTreeMap = async () => {
      await a.commands.library_update_paper({ request: { paperId: 'p1', userNote: 'during' } });
      await a.commands.library_import_pdfs({ request: { paths: [source], importMode: 'keep' } });
      assert.equal(a.store.load().papers.length, 2);
      return new Map();
    };
    await runGithubSync(a, client, { mode });
    const after = a.store.load().papers;
    assert.equal(after.length, 2);
    assert.equal(after.find(p => p.id === 'p1').userNote, 'during');
    if (mode === 'sync') assert.equal(JSON.parse(client.files.get(paperPath)).userNote, 'during');
  });
}

test('forty missing PDFs recover incrementally, preserving existing remarks and successful downloads', async t => {
  const a = await device(t);
  const library = a.store.load();
  library.githubSync.includePdfs = true;
  await a.store.save(library);
  const client = remote();
  const assets = new Map();
  const pending = new Map();
  for (let i = 1; i <= 40; i++) {
    const id = 'paper-' + i;
    const bytes = Buffer.from('%PDF-1.7\nfixture ' + i + '\n%%EOF');
    const contentHash = hashBytes(bytes);
    const fileName = i === 1 ? '[Venue] ' + 'A long name '.repeat(24) + 'study.pdf' : 'Test ' + i + '.pdf';
    const att = { id: 'att-' + i, kind: 'pdf', paperId: id, fileName, contentHash };
    client.files.set('readex-sync/papers/' + id + '.json', JSON.stringify(toPortablePaper({
      ...paper('reading ' + i), id, title: 'Test ' + i, attachments: [att],
    })));
    assets.set('pdf-' + contentHash + '.pdf', { id: i, size: bytes.length });
    pending.set(i, bytes);
  }
  client.ensureBlobRelease = async () => ({ id: 55 });
  client.listReleaseAssets = async () => assets;
  let batch = 0;
  const requests = [];
  client.downloadReleaseAsset = async id => {
    requests.push(id);
    if (batch === 0) throw new Error('Redirect was cancelled');
    if (batch === 1 && id === 22) return Buffer.from('%PDF-1.7\nfixture 99\n%%EOF');
    if (batch === 1 && id === 33) return pending.get(id).subarray(0, 10);
    return pending.get(id);
  };
  const failed = await runGithubSync(a, client, { mode: 'sync' });
  assert.equal(failed.pdfDownloaded, 0);
  assert.equal(failed.warnings.length, 40);
  assert.equal(a.store.load().papers.length, 40);
  assert.doesNotMatch(failed.message, /同步完成/);
  await a.commands.library_update_paper({ request: { paperId: 'paper-22', userNote: 'keep this note' } });
  batch++;
  requests.length = 0;
  const partial = await runGithubSync(a, client, { mode: 'sync' });
  assert.equal(requests.length, 40);
  assert.equal(partial.pdfDownloaded, 38, partial.warnings.join('\n'));
  assert.equal(partial.warnings.length, 2);
  assert.equal(a.store.load().papers.filter(row => row.attachments[0].missing).length, 2);
  batch++;
  requests.length = 0;
  const done = await runGithubSync(a, client, { mode: 'sync' });
  assert.deepEqual(requests.sort(), [22, 33]);
  assert.equal(done.pdfDownloaded, 2);
  assert.equal(done.pdfUploaded, 0);
  assert.deepEqual(done.warnings, []);
  const saved = a.store.load();
  assert.equal(saved.githubSync.lastSyncStatus, 'success');
  assert.deepEqual(saved.githubSync.lastSyncWarnings, []);
  assert.equal(saved.papers.find(row => row.id === 'paper-22').userNote, 'keep this note');
  for (const row of saved.papers) {
    const att = row.attachments[0];
    assert.equal(att.missing, false);
    assert.deepEqual(await fs.readFile(att.storedPath), pending.get(Number(row.id.slice(6))));
  }
  requests.length = 0;
  await runGithubSync(a, client, { mode: 'sync' });
  assert.deepEqual(requests, []);
});

test('a PDF finishing its download only updates its own attachment', async t => {
  const a = await device(t);
  const lib = a.store.load();
  lib.githubSync.includePdfs = true;
  await a.store.save(lib);
  const client = remote();
  const asset = { id: 'att', paperId: 'p1', kind: 'pdf', fileName: 'test.pdf', contentHash: 'a12345' };
  client.files.set(paperPath, JSON.stringify(toPortablePaper({ ...paper('pull'), attachments: [asset] })));
  client.ensureBlobRelease = async () => ({ id: 1 });
  client.listReleaseAssets = async () => new Map([['pdf-a12345.pdf', { id: 2 }]]);
  client.downloadReleaseAsset = async () => {
    await a.commands.library_update_paper({ request: { paperId: 'p1', userNote: 'reading', isFavorite: true } });
    return Buffer.from('%PDF-1.4 offline fixture');
  };
  const result = await runGithubSync(a, client, { mode: 'pull' });
  assert.equal(result.pdfDownloaded, 1);
  const saved = a.store.load().papers[0];
  assert.equal(saved.userNote, 'reading');
  assert.equal(saved.isFavorite, true);
  assert.equal(saved.attachments[0].missing, false);
});

for (const fault of ['offline', 'invalid json', 'wrong id']) {
  test(fault + ' protects the unread paper while syncing other papers', async t => {
    const a = await device(t, [paper('old'), { ...paper('other'), id: 'p2' }]);
    const client = remote();
    const newer = JSON.stringify(paper('remote', 2000));
    client.files.set(paperPath, newer);
    client.getBlobText = async () => {
      if (fault === 'offline') throw Error('connection lost');
      return fault === 'invalid json' ? '{' : JSON.stringify({ ...paper('bad'), id: 'another' });
    };
    const result = await runGithubSync(a, client);
    assert.equal(client.files.get(paperPath), newer);
    assert.ok(client.files.has('readex-sync/papers/p2.json'));
    assert.equal(a.store.load().papers.length, 2);
    assert.equal(a.store.load().githubSync.lastSyncStatus, 'warning');
    assert.match(result.warnings.join(), /p1/);
  });
}

test('re-read before committing when a second device advances the remote', async t => {
  const a = await device(t, [paper('base')]);
  const b = await device(t);
  const client = remote();
  await runGithubSync(a, client);
  await runGithubSync(b, client);
  const edit = async (ctx, message, ts) => {
    const library = ctx.store.load();
    Object.assign(library.papers[0], { userNote: message, updatedAt: ts });
    await ctx.store.save(library);
  };
  await edit(a, 'A', 2000);
  await edit(b, 'B', 3000);
  const commit = client.commitFiles;
  client.commitFiles = async args => {
    client.commitFiles = commit;
    await runGithubSync(b, client);
    return commit(args);
  };
  await runGithubSync(a, client);
  const c = await device(t);
  await runGithubSync(c, client, { mode: 'pull' });
  assert.equal(c.store.load().papers[0].userNote, 'B');
});

test('GitHub client refuses a stale base even before uploading blobs', async () => {
  const client = new GithubSyncClient({ owner: 'test', repo: 'demo', token: 'demo', fetchImpl: async () => { throw Error('unexpected write'); } });
  client.getBranchHead = async () => ({ commitSha: 'newer', treeSha: 'newtree' });
  await assert.rejects(() => client.commitFiles({
    expectedHead: 'original', upserts: [{ path: paperPath, content: '{}' }],
  }), { status: 422 });
  client.requestJson = async () => ({ data: { truncated: true, tree: [] } });
  await assert.rejects(() => client.getTreeMap('big'), /截断|不完整/);
});

test('a note beyond the first 5,000 retains its newer deletion and reaches the remote', async t => {
  const a = await device(t);
  const notes = createNoteStore(a.appPaths);
  try {
    const rows = Array.from({ length: 5001 }, (_, i) => ({
      id: 'note-' + i, title: 'Local ' + i, content: 'Body', updatedAt: 1000 + i, createdAt: 500,
      deletedAt: i === 0 ? 1000 : null,
    }));
    notes.upsertSyncedNotes(rows);
    assert.equal(notes.listNotes({ includeDeleted: true, limit: 5001 }).length, 5000);
    const client = remote();
    const notePath = 'readex-sync/notes/note-0.json';
    client.files.set(notePath, JSON.stringify({ ...rows[0], deletedAt: null, title: 'Old', updatedAt: 600 }));
    const writes = t.mock.method(notes, 'upsertSyncedNotes');
    await runGithubSync({ ...a, noteStore: notes }, client);
    assert.equal(notes.getNote({ id: 'note-0', includeDeleted: true }).deletedAt, 1000);
    assert.equal(JSON.parse(client.files.get(notePath)).deletedAt, 1000);
    assert.equal(writes.mock.callCount(), 0);
    client.files.set(notePath, JSON.stringify({ ...rows[0], deletedAt: null, title: 'Restored', updatedAt: 9000 }));
    await runGithubSync({ ...a, noteStore: notes }, client);
    assert.equal(writes.mock.calls[0].arguments[0].length, 1, 'only changed notes need rewriting');
    assert.equal(notes.getNote({ id: 'note-0' }).title, 'Restored');
  } finally {
    notes.close();
  }
});

test('valid JSON with missing fields cannot clear an acknowledged remark or blank a note', async t => {
  const a = await device(t, [paper('important')]);
  const client = remote();
  const localNote = { id: 'n1', title: 'My note', content: 'My paragraph', updatedAt: 200 };
  let notes = [localNote];
  a.noteStore = { listNotes: () => notes, upsertSyncedNotes: incoming => { notes = incoming; } };
  await runGithubSync(a, client);
  const complete = JSON.parse(client.files.get(paperPath));
  const notePath = 'readex-sync/notes/n1.json';
  const brokenNote = JSON.stringify({ id: 'n1', title: 'Remote', updatedAt: 800 });
  client.files.set(notePath, brokenNote);
  for (const bad of [{ id: 'p1' }, { ...complete, userNote: undefined }, { ...complete, userNote: {} },
    { ...complete, updatedAt: 2000, title: undefined }, { ...complete, attachments: [null] }]) {
    const body = JSON.stringify(bad);
    client.files.set(paperPath, body);
    const result = await runGithubSync(a, client);
    assert.equal(a.store.load().papers[0].userNote, 'important');
    assert.deepEqual(notes, [localNote]);
    assert.equal(client.files.get(paperPath), body);
    assert.equal(client.files.get(notePath), brokenNote);
    assert.equal(result.warnings.length, 2);
  }
  client.files.set(paperPath, JSON.stringify({ ...complete, updatedAt: 3000, userNote: null }));
  client.files.set(notePath, JSON.stringify({ ...localNote, content: '', updatedAt: 3000 }));
  const fixed = await runGithubSync(a, client);
  assert.equal(fixed.warnings.length, 0);
  assert.equal(a.store.load().papers[0].userNote ?? '', '');
  assert.equal(notes[0].content, '');
});

test('incomplete deletion data cannot resurrect a removed item', async t => {
  const a = await device(t, [paper('local')]);
  const client = remote();
  for (const bad of [[], {}, { papers: { p1: -1 }, categories: {}, graphRelations: {} }]) {
    client.files.set('readex-sync/tombstones.json', JSON.stringify(bad));
    await assert.rejects(runGithubSync(a, client), /删除记录/);
    assert.equal(client.files.size, 1);
    assert.equal(a.store.load().papers[0].userNote, 'local');
  }
});

test('a debounced inspector edit arriving while an attachment downloads preserves the version just pulled', async t => {
  const a = await device(t, [paper('common')]);
  const client = remote();
  await runGithubSync(a, client);
  const lib = a.store.load();
  lib.githubSync.includePdfs = true;
  await a.store.save(lib);
  const asset = { id: 'att', paperId: 'p1', kind: 'pdf', fileName: 'test.pdf', contentHash: 'b12345' };
  client.files.set(paperPath, JSON.stringify(toPortablePaper({ ...paper('new remote', 2000), attachments: [asset] })));
  client.ensureBlobRelease = async () => ({ id: 1 });
  client.listReleaseAssets = async () => new Map([['pdf-b12345.pdf', { id: 2 }]]);
  let conflict;
  client.downloadReleaseAsset = async () => {
    const result = await a.commands.library_update_paper({ request: {
      paperId: 'p1', userNote: 'my draft', expectedUserNote: 'common',
    } });
    conflict = result.remarkConflict;
    return Buffer.from('%PDF-1.4 offline fixture');
  };
  const result = await runGithubSync(a, client, { mode: 'pull' });
  assert.equal(result.pdfDownloaded, 1);
  assert.equal(result.conflictCount, 1);
  assert.equal(conflict, true);
  const sync = createGithubSyncCommands(a);
  const [first] = sync.github_sync_get_settings().conflicts;
  assert.deepEqual([first.local, first.remote], ['my draft', 'new remote']);
  await a.commands.library_update_paper({ request: { paperId: 'p1', userNote: 'last draft', expectedUserNote: 'common' } });
  const [last] = sync.github_sync_get_settings().conflicts;
  assert.deepEqual([last.local, last.remote, ...last.previous], ['last draft', 'new remote', 'my draft']);
  await runGithubSync(a, client);
  assert.equal(JSON.parse(client.files.get(paperPath)).userNote, 'new remote');
  assert.equal(a.store.load().papers[0].userNote, 'last draft');
});

async function doubleEdit(t) {
  const a = await device(t, [paper('common')]);
  const b = await device(t);
  const client = remote();
  await runGithubSync(a, client);
  await runGithubSync(b, client);
  await a.commands.library_update_paper({ request: { paperId: 'p1', userNote: 'from A' } });
  await b.commands.library_update_paper({ request: { paperId: 'p1', userNote: 'from B' } });
  await runGithubSync(b, client);
  await runGithubSync(a, client);
  return { a, b, client, sync: createGithubSyncCommands(a) };
}

test('concurrent paper notes survive a restart and merge explicitly without blocking other records', async t => {
  const { a, b, client } = await doubleEdit(t);
  const sync = createGithubSyncCommands(a);
  assert.equal(a.store.load().papers[0].userNote, 'from A');
  assert.equal(JSON.parse(client.files.get(paperPath)).userNote, 'from B');
  const library = a.store.load();
  library.papers.push({ ...paper('unrelated'), id: 'p2' });
  await a.store.save(library);
  await runGithubSync(a, client);
  await runGithubSync(a, client, { mode: 'push' });
  assert.ok(client.files.has('readex-sync/papers/p2.json'));
  assert.equal(JSON.parse(client.files.get(paperPath)).userNote, 'from B');
  const { conflicts } = sync.github_sync_get_settings();
  assert.equal(conflicts.length, 1);
  const [c] = conflicts;
  assert.deepEqual([c.local, c.remote], ['from A', 'from B']);
  await sync.github_sync_resolve_conflict({ paperId: 'p1', revision: c.revision, text: 'merged' });
  assert.equal(sync.github_sync_get_settings().conflicts.length, 0);
  await runGithubSync(a, client);
  await runGithubSync(b, client);
  assert.equal(b.store.load().papers[0].userNote, 'merged');
  assert.equal(createGithubSyncCommands(b).github_sync_get_settings().conflicts.length, 0);
});

test('deleting a paper with a pending remark does not leave a permanent invisible warning', async t => {
  const { a, client, sync } = await doubleEdit(t);
  await new Promise(resolve => setTimeout(resolve, 15));
  await a.commands.library_delete_paper({ request: { paperId: 'p1' } });
  const result = await runGithubSync(a, client);
  assert.equal(sync.github_sync_get_settings().conflicts.length, 0);
  assert.equal(result.conflictCount, 0);
  assert.deepEqual(result.warnings, []);
  assert.equal(client.files.has(paperPath), false);
});

test('a newer local edit while reviewing must be kept and the stale decision rejected', async t => {
  const { a, client, sync } = await doubleEdit(t);
  const conflict = sync.github_sync_get_settings().conflicts[0];
  await a.commands.library_update_paper({ request: { paperId: 'p1', userNote: 'third revision' } });
  await assert.rejects(() => sync.github_sync_resolve_conflict({
    paperId: 'p1', revision: conflict.revision, text: 'outdated',
  }), /变化|更改/);
  assert.equal(a.store.load().papers[0].userNote, 'third revision');
  await runGithubSync(a, client);
  const current = sync.github_sync_get_settings().conflicts[0];
  assert.equal(current.local, 'third revision');
  assert.equal(current.remote, 'from B');
  assert.ok(current.previous.includes('from A'));
});

test('paper metadata changes do not compete with a single-sided note edit or clear', async t => {
  const a = await device(t, [paper('common')]);
  const b = await device(t);
  const client = remote();
  await runGithubSync(a, client);
  await runGithubSync(b, client);
  for (const value of ['changed', '']) {
    const left = a.store.load();
    left.papers[0].userNote = value;
    left.papers[0].updatedAt += 200;
    await a.store.save(left);
    const right = b.store.load();
    right.papers[0].isFavorite = !right.papers[0].isFavorite;
    right.papers[0].updatedAt += 500;
    await b.store.save(right);
    await runGithubSync(a, client);
    await runGithubSync(b, client);
    assert.equal(b.store.load().papers[0].userNote ?? '', value);
    assert.equal(createGithubSyncCommands(b).github_sync_get_settings().conflicts.length, 0);
  }
});

test('an import finishing after a local write does not roll back the previous record', async t => {
  const a = await device(t, [paper('before')]);
  const source = path.join(a.home, 'new.pdf');
  await fs.writeFile(source, '%PDF-1.4\n%%EOF');
  const importing = a.commands.library_import_pdfs({ request: { paths: [source], importMode: 'keep' } });
  await a.commands.library_update_paper({ request: { paperId: 'p1', userNote: 'saved' } });
  await importing;
  assert.equal(a.store.load().papers.find(p => p.id === 'p1').userNote, 'saved');
});

test('changing repositories clears the old success, warnings and commit, pausing keeps the interval', async t => {
  const a = await device(t, [paper('saved')]);
  const sync = createGithubSyncCommands(a);
  await runGithubSync(a, remote());
  const config = sync.github_sync_get_settings();
  assert.equal(config.lastSuccessAtMs, config.lastSyncedAtMs);
  await sync.github_sync_update_settings({ settings: { autoSyncOnStartup: true, autoSyncIntervalMinutes: 15 } });
  const paused = await sync.github_sync_update_settings({ settings: { autoSyncPaused: true } });
  assert.equal(paused.autoSyncPaused, true);
  assert.equal(paused.autoSyncIntervalMinutes, 15);
  assert.equal(paused.autoSyncOnStartup, true);
  assert.equal(paused.lastSuccessAtMs, config.lastSuccessAtMs);
  const switched = await sync.github_sync_update_settings({ settings: { repo: 'other' } });
  assert.equal(switched.lastSuccessAtMs, 0);
  assert.equal(switched.lastSyncedAtMs, 0);
  assert.equal(switched.lastCommitSha, '');
  assert.deepEqual(switched.lastSyncWarnings, []);
});

test('a running pull cannot satisfy an unrelated push or switch repositories mid-operation', async t => {
  const a = await device(t);
  const settings = a.store.load();
  settings.githubSync.token = 'offline-placeholder';
  await a.store.save(settings);
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  const mock = t.mock.method(GithubSyncClient.prototype, 'getBranchHead', async () => { await ready; return null; });
  t.mock.method(GithubSyncClient.prototype, 'testConnection', async () => ({ ok: true, isPrivate: true, hasPushPermission: true }));
  const sync = createGithubSyncCommands(a);
  const observed = [];
  const events = { sender: { send: (_channel, _topic, event) => observed.push(event) } };
  const pull = sync.github_sync_run({ mode: 'pull' }, events);
  const duplicate = sync.github_sync_run({ mode: 'pull' });
  const push = sync.github_sync_run({ mode: 'push' });
  const switching = sync.github_sync_update_settings({ settings: { repo: 'other' } });
  release();
  const results = await Promise.allSettled([pull, duplicate, push, switching]);
  assert.deepEqual(results.map(result => result.status), ['fulfilled', 'fulfilled', 'rejected', 'rejected']);
  assert.equal(mock.mock.callCount(), 1);
  assert.equal(a.store.load().githubSync.repo, 'demo');
  assert.equal(observed.filter(p => p.phase === 'done').length, 1);
  assert.equal(observed.at(-1).result?.mode, 'pull');
  const updated = await sync.github_sync_update_settings({ settings: { repo: 'other' } });
  assert.equal(updated.runtime.progress, null, 'earlier transfer status is not attached to a new repository');
});

test('background sync never sends the library to an accidentally public repository', async t => {
  const a = await device(t);
  const settings = a.store.load();
  settings.githubSync.token = 'offline-placeholder';
  await a.store.save(settings);
  t.mock.method(GithubSyncClient.prototype, 'testConnection', async () => ({ ok: true, isPrivate: false }));
  const mock = t.mock.method(GithubSyncClient.prototype, 'getBranchHead', async () => { throw Error('Unexpected read'); });
  const sync = createGithubSyncCommands(a);
  const events = [];
  const monitor = { sender: { send: (_channel, _topic, event) => events.push(event) } };
  await assert.rejects(sync.github_sync_run({ mode: 'sync', background: true }, monitor), /公开仓库/);
  assert.equal(events[0].phase, 'start');
  assert.equal(events.at(-1).phase, 'failed', 'a window opened during sync must not stay busy after a failure');
  assert.match(events.at(-1).message, /公开仓库/);
  assert.equal(sync.github_sync_get_settings().runtime.running, false);
  assert.equal(mock.mock.callCount(), 0);
  assert.equal(sync.github_sync_get_settings().lastSyncStatus, 'error');
});
