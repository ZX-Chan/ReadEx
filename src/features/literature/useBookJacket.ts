import { useEffect, useState } from 'react';
import { create } from 'zustand';
import type { DocumentChatAttachment } from '../../types/reader';
import { readJacket, type Jacket } from './bookJacket';

export interface JacketRequest { id: string; shot?: DocumentChatAttachment }
export const useJacketEditor = create<{ request: JacketRequest | null }>(() => ({ request: null }));

export function editJacket(id: string, shot?: DocumentChatAttachment) {
  useJacketEditor.setState({ request: { id, shot } });
}

const table = 'jackets';
interface Store { db: IDBDatabase; ids: Set<IDBValidKey> }
let opening: Promise<Store> | null = null;
const listeners = new Map<string, Set<(value: Jacket | null) => void>>();

// Index keys once. Only the visible shelf rows request thumbnails, and
// switching to list view releases their image data.
function storage() {
  if (opening) return opening;
  opening = new Promise<Store>((resolve, reject) => {
    const request = indexedDB.open('readex-jackets', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(table);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => { db.close(); opening = null; };
      db.onclose = () => { opening = null; };
      const keys = db.transaction(table, 'readonly').objectStore(table).getAllKeys();
      keys.onerror = () => { db.close(); reject(keys.error); };
      keys.onsuccess = () => resolve({ db, ids: new Set(keys.result) });
    };
  });
  opening.catch(() => { opening = null; });
  return opening;
}

export async function loadJacket(id: string): Promise<Jacket | null> {
  const { db, ids } = await storage();
  if (!ids.has(id)) return null;
  return new Promise((resolve, reject) => {
    const read = db.transaction(table, 'readonly').objectStore(table).get(id);
    read.onerror = () => reject(read.error);
    read.onsuccess = () => resolve(readJacket(read.result));
  });
}

export function useBookJacket(id: string) {
  const [current, setCurrent] = useState<{ id: string; art: Jacket }>();
  useEffect(() => {
    let stale = false;
    const update = (art: Jacket | null) => {
      stale = true;
      setCurrent(art ? { id, art } : undefined);
    };
    const subscribed = listeners.get(id) ?? new Set();
    subscribed.add(update);
    listeners.set(id, subscribed);
    void loadJacket(id).then(art => { if (!stale) update(art); }).catch(() => {
      // Keep the generated jacket. Opening the editor offers a retry.
    });
    return () => {
      stale = true;
      subscribed.delete(update);
      if (!subscribed.size) listeners.delete(id);
    };
  }, [id]);
  return current?.id === id ? current.art : null;
}

async function write(ids: string[], value: Jacket | null) {
  const store = await storage();
  const art = readJacket(value);
  if (value && !art) throw new Error('Invalid cover image');
  await new Promise<void>((resolve, reject) => {
    const transaction = store.db.transaction(table, 'readwrite');
    transaction.onabort = () => reject(transaction.error);
    transaction.oncomplete = () => resolve();
    const bucket = transaction.objectStore(table);
    for (const id of ids) {
      if (art) bucket.put(art, id);
      else bucket.delete(id);
    }
  });
  for (const id of ids) {
    if (art) store.ids.add(id);
    else store.ids.delete(id);
    listeners.get(id)?.forEach(notify => notify(art));
  }
}

export function saveJacket(id: string, art: Jacket | null) {
  return write([id], art);
}

export function forgetJackets(ids: string[]) {
  const editing = useJacketEditor.getState().request;
  if (editing && ids.includes(editing.id)) useJacketEditor.setState({ request: null });
  void write(ids, null).catch(error => console.warn('Could not remove local jackets', error));
}
