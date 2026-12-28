import { useEffect, useSyncExternalStore } from 'react';
import { readPostcard, type AlbumCard } from './postcardAlbum';

const table = 'cards';
let opening: Promise<IDBDatabase> | null = null;
function database() {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('readex-postcards', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(table, { keyPath: 'id' });
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      resolve(db);
    };
  });
  opening.catch(() => { opening = null; });
  return opening;
}

// The sidebar only needs the count. Load the actual excerpts on opening the album.
const listeners = new Set<() => void>();
let count: number | undefined;
function publish(next: number) {
  count = next;
  listeners.forEach(fn => fn());
}
function subscribe(update: () => void) {
  listeners.add(update);
  return () => { listeners.delete(update); };
}

export function usePostcardCount() {
  const result = useSyncExternalStore(subscribe, () => count);
  useEffect(() => {
    if (count !== undefined) return;
    const timer = window.requestIdleCallback(() => {
      void database().then(db => {
        const read = db.transaction(table).objectStore(table).count();
        read.onsuccess = () => { if (count === undefined) publish(read.result); };
      }).catch(() => { /* The album has a retry control for unavailable storage. */ });
    }, { timeout: 1800 });
    return () => window.cancelIdleCallback(timer);
  }, []);
  return result;
}

export async function loadAlbum() {
  const db = await database();
  const raw = await new Promise<unknown[]>((resolve, reject) => {
    const read = db.transaction(table).objectStore(table).getAll();
    read.onerror = () => reject(read.error);
    read.onsuccess = () => resolve(read.result);
  });
  const cards = raw.map(readPostcard).filter((item): item is AlbumCard => !!item)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  publish(raw.length);
  return { cards, skipped: raw.length - cards.length };
}

export class PostcardConflict extends Error {}

// A stale editor must never overwrite a newer edit or revive a deleted card.
export async function changePostcard(before: AlbumCard | undefined, after: AlbumCard | undefined) {
  const id = before?.id ?? after?.id;
  if (!id || (after && (after.id !== id || !readPostcard(after)))) throw new Error('Invalid postcard');
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const txn = db.transaction(table, 'readwrite');
    const store = txn.objectStore(table);
    let conflict = false;
    let total: IDBRequest<number>;
    txn.onabort = () => reject(conflict ? new PostcardConflict() : txn.error);
    txn.oncomplete = () => { publish(total.result); resolve(); };
    const current = store.get(id);
    current.onsuccess = () => {
      const match = before ? current.result?.updatedAt === before.updatedAt : current.result === undefined;
      if (!match) {
        conflict = true;
        txn.abort();
        return;
      }
      if (after) store.put(after);
      else store.delete(id);
      total = store.count();
    };
  });
}
