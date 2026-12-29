import type { BuddyScope, DocumentChatSession } from '../../types/reader';
import type { Draft } from './buddyDrafts';

export function blankChat(session: DocumentChatSession, draft?: Draft) {
  return !session.messages.length && (!draft || (
    !draft.input.trim() && !draft.attachments.length && !draft.loadingAttachments &&
    !draft.pinned && !draft.edit && !draft.saved.length && !draft.error && draft.scope === 'auto'
  ));
}

export function scopeForCrop(
  scope: BuddyScope, pinned: boolean, otherMaterials: number,
  origin: 'reference' | 'pin' | undefined, input: string,
): BuddyScope {
  if (scope !== 'auto' || pinned || otherMaterials) return scope;
  if (origin === 'reference' && input.trim()) return scope;
  return 'attachments';
}

export function prepareRevision(session: DocumentChatSession, id: string, edit?: string) {
  const index = session.messages.findIndex(m => m.id === id && m.role === (edit == null ? 'assistant' : 'user'));
  const questionIndex = edit == null ? index - 1 : index;
  const original = session.messages[questionIndex];
  if (!original || original.role !== 'user' || (edit != null && !edit.trim())) return null;
  const reply = session.messages[questionIndex + 1];
  const branch = questionIndex + (reply?.role === 'assistant' ? 2 : 1) < session.messages.length;
  const question = edit == null ? original : { ...original, content: edit.trim() };
  return { branch, messages: [...session.messages.slice(0, questionIndex), question] };
}

// A window close during generation must not persist an empty replacement or
// a half-written fork. Each entry points to the conversation being revised.
export function stableHistory(
  sessions: DocumentChatSession[], selected: string, revisions: ReadonlyMap<string, DocumentChatSession>,
) {
  if (!revisions.size) return { sessions, selected };
  const saved = sessions.flatMap(session => {
    const source = revisions.get(session.id);
    if (!source) return [session];
    return source.id === session.id ? [source] : [];
  });
  const sourceId = revisions.get(selected)?.id;
  return { sessions: saved, selected: sourceId && saved.some(s => s.id === sourceId) ? sourceId : selected };
}
