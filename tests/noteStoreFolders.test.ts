import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createNoteStore } = require('../electron/backend/noteStore.cjs');

function createTempPaths() {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'readex-note-folders-test-'));
  return {
    dataDir,
    notesDatabasePath: path.join(dataDir, 'notes.sqlite'),
  };
}

test('noteStore persists folders with tombstones, restores notes, and preserves folders across snapshots', async () => {
  const appPaths = createTempPaths();
  let store = createNoteStore(appPaths);
  const snapshotPath = path.join(appPaths.dataDir, 'backup', 'notes.sqlite');

  try {
    const initialFolders = store.saveFolders([
      { id: 'f-root', name: 'Research', parentId: null },
      { id: 'f-child', name: 'Transformers', parentId: 'f-root' },
    ]);
    assert.deepEqual(
      initialFolders.map((f: { id: string; parentId: string | null; sortOrder: number }) => ({
        id: f.id,
        parentId: f.parentId,
        sortOrder: f.sortOrder,
      })),
      [
        { id: 'f-root', parentId: null, sortOrder: 0 },
        { id: 'f-child', parentId: 'f-root', sortOrder: 1 },
      ],
    );

    // Removing a folder soft-deletes it with a tombstone
    const afterDelete = store.saveFolders([{ id: 'f-root', name: 'Research', parentId: null }]);
    assert.equal(afterDelete.length, 1);
    const withDeleted = store.listFolders({ includeDeleted: true });
    const tombstoned = withDeleted.find((f: { id: string }) => f.id === 'f-child');
    assert.ok(tombstoned);
    assert.ok(typeof tombstoned.deletedAt === 'number' && tombstoned.deletedAt > 0);

    // upsertSyncedFolders persists exact remote timestamps/tombstones
    const upsertedCount = store.upsertSyncedFolders([
      {
        id: 'f-remote',
        name: 'Remote Folder',
        parentId: null,
        sortOrder: 5,
        createdAt: 1000,
        updatedAt: 2000,
        deletedAt: null,
      },
    ]);
    assert.equal(upsertedCount, 1);
    const activeAfterSync = store.listFolders();
    assert.ok(activeAfterSync.some((f: { id: string; name: string }) => f.id === 'f-remote' && f.name === 'Remote Folder'));

    // Snapshot & restore preserves note_folders table
    store.snapshotTo(snapshotPath);
    store.saveFolders([]);
    assert.equal(store.listFolders().length, 0);
    await store.replaceWithSnapshot(snapshotPath);
    const restoredFolders = store.listFolders();
    assert.deepEqual(
      restoredFolders.map((f: { id: string }) => f.id).sort(),
      ['f-remote', 'f-root'],
    );

    // deleteNote & restoreNote round-trip including search/FTS visibility
    const created = store.createNote({
      paperId: 'global-notes',
      type: 'standalone',
      title: 'Restore Me',
      content: 'unique_restore_token_9481',
      folderId: 'f-root',
    });
    store.deleteNote({ id: created.id });
    assert.equal(store.getNote({ id: created.id }), null);
    assert.equal(store.listNotes({ search: 'unique_restore_token_9481' }).length, 0);

    const restoredNote = store.restoreNote({ id: created.id });
    assert.ok(restoredNote);
    assert.equal(restoredNote.deletedAt, null);
    assert.equal(restoredNote.id, created.id);
    assert.equal(store.listNotes({ search: 'unique_restore_token_9481' }).length, 1);
  } finally {
    store?.close();
    rmSync(appPaths.dataDir, { recursive: true, force: true });
  }
});
