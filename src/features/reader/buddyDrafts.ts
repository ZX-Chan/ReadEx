import type { BuddyScope, BuddySectionRange, DocumentChatAttachment } from '../../types/reader';

export interface DraftContent {
  pinned?: import('./buddyContext').ReadingPosition | null;
  input: string;
  scope: BuddyScope;
  sections: BuddySectionRange[];
  attachments: DocumentChatAttachment[];
}

export interface DraftPrompt {
  input: string;
  attachments: DocumentChatAttachment[];
  scope: 'auto' | 'attachments';
}

export interface Draft extends DraftContent {
  edit?: { id: string; text: string };
  loadingAttachments: boolean;
  error: string;
  saved: DraftContent[];
}

export const emptyDraft: Draft = {
  input: '', scope: 'auto', sections: [], attachments: [], loadingAttachments: false, error: '', saved: [],
};

export function hasDraftContent(draft: DraftContent) {
  return Boolean(draft.input.trim() || draft.attachments.length);
}

export function scopeAfterSend(scope: BuddyScope): BuddyScope {
  return scope === 'attachments' || scope === 'sections' || scope === 'full' ? 'auto' : scope;
}

// Saved alternatives live only in the chat that owned the failed send. Never
// re-arm an expensive one-shot request or put the saved stack in an attachment.
function snapshot({ input, attachments, scope, sections, pinned }: DraftContent): DraftContent {
  return { input, attachments, ...(pinned ? { pinned } : {}), scope: scope === 'full' ? 'auto' : scope, sections };
}

export function restoreUnsent(current: Draft, sent: DraftContent): Draft {
  const failed = snapshot(sent);
  if ((current.pinned ?? null) !== (sent.pinned ?? null) || current.input || current.attachments.length || current.loadingAttachments || current.scope !== scopeAfterSend(sent.scope)) {
    return { ...current, saved: [failed, ...current.saved] };
  }
  return { ...current, ...failed };
}

export function swapDraft(current: Draft, index = 0): Draft {
  if (current.loadingAttachments || !current.saved[index]) return current;
  const rest = current.saved.filter((_, i) => i !== index);
  if (hasDraftContent(current)) rest.push(snapshot(current));
  const next = { ...current, ...current.saved[index], saved: rest, error: '' };
  if (!current.saved[index].pinned) delete next.pinned;
  return next;
}
