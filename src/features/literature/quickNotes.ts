interface NoteDraft {
  value: string;
  failed: boolean;
}

// One queue per library. Switching papers or moving the inspector into a
// drawer must neither discard a draft nor let an old write erase a new one.
export function createQuickNotes(save: (id: string, value: string) => Promise<void>) {
  const drafts = new Map<string, NoteDraft>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const writing = new Set<string>();
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());

  async function flush(id: string) {
    clearTimeout(timers.get(id));
    timers.delete(id);
    if (writing.has(id)) return;
    const draft = drafts.get(id);
    if (!draft) return;
    writing.add(id);
    try {
      await save(id, draft.value);
      if (drafts.get(id) === draft) drafts.delete(id);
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
    edit(id: string, value: string) {
      clearTimeout(timers.get(id));
      drafts.set(id, { value, failed: false });
      timers.set(id, setTimeout(() => void flush(id), 650));
      notify();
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
