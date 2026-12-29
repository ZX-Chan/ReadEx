import test from 'node:test';
import assert from 'node:assert/strict';
import type { DocumentChatMessage, DocumentChatSession } from '../src/types/reader.ts';
import { blankChat, prepareRevision, scopeForCrop, stableHistory } from '../src/features/reader/buddyConversation.ts';
import { emptyDraft } from '../src/features/reader/buddyDrafts.ts';

const messages: DocumentChatMessage[] = ['Question 1', 'Answer 1', 'Question 2', 'Answer 2'].map((content, i) => ({
  id: String(i), role: i % 2 ? 'assistant' : 'user', content, createdAt: i,
}));
const original: DocumentChatSession = { id: 'first', messages, createdAt: 1, updatedAt: 4, title: 'Question 1' };

test('editing a past question branches without altering its source, attachments or later answers', () => {
  const source = { ...original, messages: messages.map((message, i) => i ? message : {
    ...message, attachments: [{ id: 'quote', name: 'p.2', kind: 'quote' as const, textContent: 'quoted evidence', size: 15, mimeType: 'text/plain' }],
  }) };
  const revision = prepareRevision(source, '0', 'More precise?')!;
  assert.equal(revision.branch, true);
  assert.equal(revision.messages.length, 1);
  assert.equal(revision.messages[0].content, 'More precise?');
  assert.equal(revision.messages[0].attachments?.[0].id, 'quote');
  assert.equal(source.messages[0].content, 'Question 1');
  assert.equal(source.messages[3].content, 'Answer 2');
  assert.equal(prepareRevision(original, '1')?.branch, true);
  assert.equal(prepareRevision(original, '3')?.branch, false);
  assert.deepEqual(prepareRevision(original, '3')?.messages, messages.slice(0, 3));
  assert.equal(prepareRevision(original, '2', 'New')?.branch, false);
  assert.equal(prepareRevision(original, 'missing'), null);
  assert.equal(prepareRevision(original, '0', ' '), null);
});

test('a pending retry or branch cannot replace the saved conversation', () => {
  const pending = { ...original, messages: messages.slice(0, 2) };
  const fork = { ...pending, id: 'fork' };
  assert.deepEqual(stableHistory([pending, fork], 'fork', new Map([['first', original], ['fork', original]])),
    { sessions: [original], selected: 'first' });
  assert.deepEqual(stableHistory([original, fork], 'fork', new Map()), { sessions: [original, fork], selected: 'fork' });
});

test('New chat only reuses an idle blank conversation', () => {
  const empty = { ...original, messages: [] };
  assert.equal(blankChat(empty, undefined), true);
  assert.equal(blankChat(original, emptyDraft), false);
  assert.equal(blankChat(empty, { ...emptyDraft, input: 'unsent' }), false);
  assert.equal(blankChat(empty, { ...emptyDraft, saved: [emptyDraft] }), false);
  assert.equal(blankChat(empty, { ...emptyDraft, loadingAttachments: true }), false);
  assert.equal(blankChat(empty, { ...emptyDraft, pinned: { page: 8 } }), false);
  assert.equal(blankChat(empty, { ...emptyDraft, scope: 'sections' }), false);
});

test('a first PDF crop uses only attachments while keeping pins and existing materials explicit', () => {
  assert.equal(scopeForCrop('auto', false, 0, undefined, 'What is the trend?'), 'attachments');
  assert.equal(scopeForCrop('auto', false, 0, 'reference', ''), 'attachments');
  assert.equal(scopeForCrop('auto', false, 0, 'reference', 'Explain this page'), 'auto');
  assert.equal(scopeForCrop('auto', false, 1, undefined, ''), 'auto');
  assert.equal(scopeForCrop('auto', true, 0, undefined, ''), 'auto');
  assert.equal(scopeForCrop('section', false, 0, undefined, ''), 'section');
});
