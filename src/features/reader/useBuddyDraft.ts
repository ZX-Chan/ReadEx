import { useCallback, useEffect, useMemo, useState, type SetStateAction } from 'react';
import { registerUnsentBuddyDraft } from '../../services/pendingWrites';
import { emptyDraft, hasDraftContent, restoreUnsent, swapDraft, type Draft, type DraftContent, type DraftPrompt } from './buddyDrafts';

// A draft stays in its own chat until the document is closed. The setters
// capture the chat id so a late upload or failed request returns to its owner.
export function useBuddyDraft(sessionId: string) {
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map());
  const unsent = [...drafts.values()].some(item => hasDraftContent(item) || item.edit || item.saved.length || item.loadingAttachments);
  useEffect(() => unsent ? registerUnsentBuddyDraft() : undefined, [unsent]);
  const draft = drafts.get(sessionId) ?? emptyDraft;
  const updateDraft = useCallback((id: string, transform: (draft: Draft) => Draft) => {
    setDrafts(current => {
      const original = current.get(id) ?? emptyDraft;
      const next = transform(original);
      if (next === original) return current;
      return new Map(current).set(id, next);
    });
  }, []);
  const swapSaved = useCallback((id: string, index: number) => {
    updateDraft(id, current => swapDraft(current, index));
  }, [updateDraft]);
  const restoreFailed = useCallback((id: string, sent: DraftContent) => {
    updateDraft(id, current => restoreUnsent(current, sent));
  }, [updateDraft]);
  const seedDraft = useCallback((id: string, prompt: DraftPrompt) => {
    updateDraft(id, () => ({ ...emptyDraft, ...prompt }));
  }, [updateDraft]);

  const actions = useMemo(() => {
    function setter<K extends keyof Draft>(field: K) {
      return (update: SetStateAction<Draft[K]>) => {
        updateDraft(sessionId, prev => {
          const value = typeof update === 'function' ? update(prev[field]) : update;
          return value === prev[field] ? prev : { ...prev, [field]: value };
        });
      };
    }
    return {
      setLoadingAttachments: setter('loadingAttachments'), setScope: setter('scope'),
      setSections: setter('sections'), setPinned: setter('pinned'), setEdit: setter('edit'),
      setQaInput: setter('input'), setQaAttachments: setter('attachments'), setQaError: setter('error'),
    };
  }, [sessionId, updateDraft]);

  const discardDraft = useCallback((id?: string) => {
    setDrafts(current => {
      if (!id) return new Map();
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);
  return {
    ...actions, drafts, swapSaved, seedDraft, restoreFailed, pinned: draft.pinned ?? null, scope: draft.scope, sections: draft.sections, loadingAttachments: draft.loadingAttachments,
    qaInput: draft.input, qaAttachments: draft.attachments, qaError: draft.error, discardDraft,
  };
}
