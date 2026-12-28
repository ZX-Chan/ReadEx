type Save = () => void | boolean | Promise<void | boolean>;

const pending = new Set<Promise<unknown>>();
const saves = new Set<Save>();

// These drafts exist only in memory. Track the affected editors, not their text.
const unsent = new Set<symbol>();

export function registerUnsentBuddyDraft() {
  const editor = Symbol();
  unsent.add(editor);
  return () => { unsent.delete(editor); };
}

export function hasUnsentBuddyDrafts() {
  return unsent.size > 0;
}

export function registerInstallSave(save: Save) {
  saves.add(save);
  return () => { saves.delete(save); };
}

export function trackPendingWrite<T>(write: Promise<T>): Promise<T> {
  pending.add(write);
  const clear = () => { pending.delete(write); };
  void write.then(clear, clear);
  return write;
}

export async function flushForInstall() {
  // Let older writes finish before asking editors for their latest draft.
  while (pending.size) await Promise.all([...pending]);
  const results = await Promise.all([...saves].map(save => save()));
  if (results.includes(false)) throw new Error('Unsaved changes');
  while (pending.size) await Promise.all([...pending]);
}
