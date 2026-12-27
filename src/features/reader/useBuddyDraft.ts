import { useCallback, useMemo, useState, type SetStateAction } from 'react';
import type { BuddyScope, BuddySectionRange, DocumentChatAttachment } from '../../types/reader';

interface Draft {
  input: string;
  loadingAttachments: boolean;
  scope: BuddyScope;
  sections: BuddySectionRange[];
  attachments: DocumentChatAttachment[];
  error: string;
}

const emptyDraft: Draft = { input: '', loadingAttachments: false, scope: 'auto', sections: [], attachments: [], error: '' };

// A draft stays in its own chat until the document is closed. The setters
// capture the chat id so a late upload or failed request returns to its owner.
export function useBuddyDraft(sessionId: string) {
  const [drafts, setDrafts] = useState<Map<string, Draft>>(() => new Map());
  const draft = drafts.get(sessionId) ?? emptyDraft;
  const actions = useMemo(() => {
    function setter<K extends keyof Draft>(field: K) {
      return (update: SetStateAction<Draft[K]>) => {
        setDrafts(current => {
          const prev = current.get(sessionId) ?? emptyDraft;
          const value = typeof update === 'function' ? update(prev[field]) : update;
          if (value === prev[field]) return current;
          const next = new Map(current);
          next.set(sessionId, { ...prev, [field]: value });
          return next;
        });
      };
    }
    return {
      setLoadingAttachments: setter('loadingAttachments'), setScope: setter('scope'),
      setSections: setter('sections'),
      setQaInput: setter('input'), setQaAttachments: setter('attachments'), setQaError: setter('error'),
    };
  }, [sessionId]);

  const discardDraft = useCallback((id?: string) => {
    setDrafts(current => {
      if (!id) return new Map();
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }, []);
  return {
    ...actions, scope: draft.scope, sections: draft.sections, loadingAttachments: draft.loadingAttachments,
    qaInput: draft.input, qaAttachments: draft.attachments, qaError: draft.error, discardDraft,
  };
}
