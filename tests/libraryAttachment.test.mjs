import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createLibraryCommands } from '../electron/backend/libraryCommands.cjs';
import { createLibraryStore } from '../electron/backend/libraryStore.cjs';
import { hashBytes } from '../electron/backend/utils.cjs';

function fixture(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'readex-attachment-'));
  const storageDir = path.join(dataDir, 'store');
  const appPaths = { dataDir, libraryDatabasePath: path.join(dataDir, 'db.sqlite'), libraryPath: path.join(dataDir, 'library.json') };
  const store = createLibraryStore(appPaths);
  t.after(() => {
    store.close();
    fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5 });
  });
  const papers = ['p1', 'p2'].map((id, sortOrder) => ({
    id, title: 'Paper ' + id, doi: '10.5555/' + id, publication: 'ACL', authors: [{ name: 'Test', id: id + 'a' }],
    userNote: 'Do not remove.', isFavorite: true, sortOrder, categoryIds: [], attachments: [],
    tags: [{ name: 'tag', id: id + 't' }], keywords: ['science'], year: '2025',
  }));
  store.save({ papers, settings: { storageDir, importMode: 'move' } });
  const commands = createLibraryCommands({ store, appPaths, metadataResolver: {} });
  const sourcePath = path.join(dataDir, '论文原件.pdf');
  const bytes = Buffer.from('%PDF-1.4\n%synthetic\n%%EOF');
  fs.writeFileSync(sourcePath, bytes);
  const request = { sourcePath, contentHash: hashBytes(bytes), title: papers[0].title, doi: papers[0].doi, paperId: 'p1' };
  const attach = options => commands.library_attach_pdf({ request: { ...request, ...options } });
  const files = () => fs.existsSync(storageDir) ? fs.readdirSync(storageDir) : [];
  return { sourcePath, storageDir, store, commands, attach, bytes, files, request };
}

test('a confirmed local PDF updates only the intended attachment and copies, never moves, the original', async t => {
  const { store, attach, commands, sourcePath, bytes, storageDir, files } = fixture(t);
  const before = store.readCatalog().papers.find(p => p.id === 'p1');
  store.savePaperFulltext('p2', 'other paper text');
  const { status, paper } = await attach();
  assert.equal(status, 'saved');
  assert.equal(paper.attachments.length, 1);
  const [file] = paper.attachments;
  assert.equal(file.fileName, '论文原件.pdf');
  assert.equal(path.join(storageDir, file.relativePath), file.storedPath);
  assert.equal(file.contentHash, hashBytes(bytes));
  assert.deepEqual(fs.readFileSync(sourcePath), bytes);
  assert.deepEqual(fs.readFileSync(file.storedPath), bytes);
  assert.deepEqual({ ...paper, attachments: [], updatedAt: before.updatedAt }, before);
  assert.equal(store.load().papers.length, 2);
  assert.deepEqual(await store.matchPaperText('other paper'), ['p2']);
  assert.equal((await attach()).status, 'present');
  const duplicate = await attach({ paperId: 'p2', doi: '10.5555/p2', title: 'Paper p2' });
  assert.equal(duplicate.status, 'duplicate');
  assert.equal(duplicate.paper.id, 'p1');
  assert.equal(files().length, 1);
  assert.equal((await attach({ contentHash: 'f'.repeat(64) })).status, 'occupied');
  await commands.library_delete_paper({ request: { paperId: 'p1', deleteFiles: true } });
  assert.equal(files().length, 0);
  assert.deepEqual(fs.readFileSync(sourcePath), bytes);
});

test('invalid, missing and replaced inputs never create a library attachment', async t => {
  const { attach, files, store, sourcePath, bytes } = fixture(t);
  assert.equal((await attach({ sourcePath: 'file.pdf' })).status, 'invalid');
  assert.equal((await attach({ title: 'Wrong title' })).status, 'edited');
  assert.equal((await attach({ doi: '10.5555/p2' })).status, 'edited');
  assert.equal((await attach({ paperId: 'deleted' })).status, 'missing');
  fs.writeFileSync(sourcePath, 'not a PDF');
  assert.equal((await attach()).status, 'invalid');
  fs.writeFileSync(sourcePath, Buffer.concat([bytes, Buffer.from(' changed')]));
  assert.equal((await attach()).status, 'changed');
  assert.equal(files().length, 0);
  assert.equal(store.load().papers.find(p => p.id === 'p1').attachments.length, 0);
});

test('two concurrent copies commit once, remove the losing copy and retain intervening edits', async t => {
  const { store, attach, files } = fixture(t);
  const first = attach();
  const second = attach();
  const data = store.load();
  data.papers.find(p => p.id === 'p1').userNote = 'Updated while copying';
  store.save(data);
  assert.deepEqual((await Promise.all([first, second])).map(x => x.status).sort(), ['present', 'saved']);
  const paper = store.load().papers.find(p => p.id === 'p1');
  assert.equal(paper.userNote, 'Updated while copying');
  assert.equal(paper.attachments.length, 1);
  assert.deepEqual(files(), [paper.attachments[0].relativePath]);
});

test('an intervening storage change or a failed database write leaves no new file', async t => {
  const { store, attach, storageDir, files } = fixture(t);
  const inFlight = attach();
  const data = store.load();
  data.settings.storageDir = storageDir + '-other';
  store.save(data);
  assert.equal((await inFlight).status, 'moved');
  data.settings.storageDir = storageDir;
  store.save(data);
  store.attachFirstPdf = () => { throw Error('Write failed'); };
  await assert.rejects(attach(), /Write failed/);
  assert.deepEqual(files(), []);
});
