interface NoteDraft {
  value: string;
  failed: boolean;
}

// One queue per library. Switching papers or moving the inspector into a
// drawer must neither discard a draft nor let an old write erase a new one.
export function createQuickNotes(save: (id: string, value: string, expected: string | undefined) => Promise<void>) {
  const drafts = new Map<string, NoteDraft>();
  const expected = new Map<string, string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const writing = new Map<string, Promise<void>>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());

  async function flush(id: string) {
    clearTimeout(timers.get(id));
    timers.delete(id);
    const current = writing.get(id);
    if (current) return current;
    const draft = drafts.get(id);
    if (!draft) return;
    const task = write(id, draft);
    writing.set(id, task);
    return task;
  }

  async function write(id: string, draft: NoteDraft) {
    try {
      await Promise.resolve().then(() => save(id, draft.value, expected.get(id)));
      if (drafts.get(id) === draft) {
        drafts.delete(id);
        expected.delete(id);
      } else if (expected.has(id)) {
        // A newer draft was typed while this write was in flight.
        expected.set(id, draft.value.trim());
      }
    } catch {
      if (drafts.get(id) === draft) drafts.set(id, { ...draft, failed: true });
    } finally {
      writing.delete(id);
      notify();
    }
    // A blur or a timer may have occurred during the previous write.
    const next = drafts.get(id);
    if (next && !next.failed && !timers.has(id)) await flush(id);
  }

  return {
    get: (id: string) => drafts.get(id),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    edit(id: string, value: string, visibleText?: string) {
      if (!drafts.has(id) && visibleText !== undefined) expected.set(id, visibleText);
      clearTimeout(timers.get(id));
      drafts.set(id, { value, failed: false });
      timers.set(id, setTimeout(() => void flush(id), 650));
      notify();
    },
    async flushAll() {
      const ids = [...drafts.keys()];
      await Promise.all(ids.map(async id => {
        while (drafts.has(id) && !drafts.get(id)?.failed) await flush(id);
      }));
      return drafts.size === 0;
    },
    flush(id: string) {
      if (timers.has(id)) void flush(id);
    },
    retry(id: string) {
      const draft = drafts.get(id);
      if (!draft?.failed) return;
      drafts.set(id, { ...draft, failed: false });
      notify();
      void flush(id);
    },
  };
}

export type QuickNotes = ReturnType<typeof createQuickNotes>;
