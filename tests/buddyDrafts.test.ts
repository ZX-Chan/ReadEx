import assert from 'node:assert/strict';
import test from 'node:test';
import type { DocumentChatAttachment, DocumentChatSession } from '../src/types/reader';
import type { LiteraturePaper } from '../src/types/library';
import { buildHighlightComparison, type HighlightClip } from '../src/features/reader/highlightClips.ts';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { planBuddyTurn } from '../src/features/reader/buddyContext.ts';
import { emptyDraft, restoreUnsent, swapDraft, type DraftContent } from '../src/features/reader/buddyDrafts.ts';
import { searchBuddyChats } from '../src/features/reader/buddyHistory.ts';
import { compareCandidates } from '../src/features/reader/readerBuddyTools.ts';

const image = { id: 'photo', name: 'old-image.png', kind: 'screenshot', dataUrl: 'private-image-data',
  pdfLocation: { pageNumber: 5 } } as DocumentChatAttachment;
const failed: DraftContent = { input: 'Explain the left axis', attachments: [image], scope: 'attachments', sections: [] };

test('a failed send returns to the same draft, without re-arming full text', () => {
  const restored = restoreUnsent(emptyDraft, failed);
  assert.deepEqual(restored.attachments, [image]);
  assert.equal(restored.input, failed.input);
  assert.equal(restored.scope, 'attachments');
  assert.equal(restored.saved.length, 0);
  assert.equal(restoreUnsent(emptyDraft, { ...failed, scope: 'full' }).scope, 'auto');
});

test('a follow-up never inherits a failed turn’s image, prompt or scope, and can swap back', () => {
  const next = { ...emptyDraft, input: 'New question', attachments: [{ ...image, id: 'new' }] };
  const kept = restoreUnsent(next, failed);
  assert.equal(kept.input, next.input);
  assert.deepEqual(kept.attachments, next.attachments);
  assert.equal(kept.scope, 'auto');
  assert.equal(kept.saved[0].input, failed.input);
  const previous = swapDraft(kept);
  assert.deepEqual(previous.attachments, [image]);
  assert.equal(previous.input, failed.input);
  assert.equal(previous.scope, 'attachments');
  assert.deepEqual(swapDraft(previous), kept);
  assert.equal(restoreUnsent({ ...emptyDraft, loadingAttachments: true }, failed).saved.length, 1);
  assert.equal(restoreUnsent({ ...emptyDraft, scope: 'page' }, failed).saved.length, 1);
});

test('search includes unsent text, attachment names and source pages without indexing image payloads', () => {
  const session: DocumentChatSession = { id: 's', title: 'New chat', createdAt: 1, updatedAt: 2, messages: [] };
  const drafts = new Map([['s', restoreUnsent(emptyDraft, failed)]]);
  const find = (term: string) => searchBuddyChats([session], term, drafts);
  assert.equal(find('')[0].draft, true);
  assert.match(find('第 5 页 axis')[0].snippet!, /left axis/);
  assert.equal(find('p.2').length, 0);
  assert.equal(find('old-image')[0].session.id, 's');
  assert.equal(find('private-image-data').length, 0);
  assert.equal(searchBuddyChats([session], 'axis').length, 0);
  assert.deepEqual(session.messages, []);
});

test('unsubmitted edits and follow-ups both appear in drafts without copying private material', () => {
  const session: DocumentChatSession = { id: 's', title: 'New chat', createdAt: 1, updatedAt: 2, messages: [
    { id: 'u', role: 'user', content: 'Earlier prompt', attachments: [image], createdAt: 1 },
  ] };
  const draft = { ...emptyDraft, edit: { id: 'u', text: 'Edited axis' }, input: 'Follow up', pinned: { page: 7, needle: 'private line' } };
  const find = (q: string, only = true) => searchBuddyChats([session], q, new Map([['s', draft]]), only);
  assert.equal(find('', false).length, 1);
  assert.equal(find('').length, 2);
  assert.equal(find('p.5 axis')[0].editId, 'u');
  assert.equal(find('p.7')[0].snippet, 'Follow up');
  assert.equal(find('private').length, 0);
  assert.equal(find('p.2').length, 0);
});

test('a failed request keeps its own pin when a new draft has a different focus', () => {
  const first = { ...failed, pinned: { page: 2 } };
  const second = { ...emptyDraft, input: 'Other question', pinned: { page: 8 } };
  const kept = restoreUnsent(second, first);
  assert.equal(kept.pinned?.page, 8);
  assert.equal(swapDraft(kept).pinned?.page, 2);
  assert.deepEqual(swapDraft(swapDraft(kept)), kept);
});

test('cross-paper highlights keep the second page out of the current PDF and exclude surrounding context', () => {
  const left: HighlightClip = { id: 'a', page: 3, text: 'First quote alone', partial: null, pens: [], underline: false, location: { pageNumber: 3 } };
  const right: HighlightClip = { ...left, id: 'b', page: 29, text: 'Second quote only', location: { pageNumber: 29 }, partial: 'known' };
  const draft = buildHighlightComparison('Primary', left, 'Other paper', right, true);
  assert.equal(draft.attachments[0].pdfLocation?.pageNumber, 3);
  assert.equal(draft.attachments[1].pdfLocation, undefined);
  assert.match(draft.attachments[1].name, /29/);
  assert.match(draft.attachments[1].textContent!, /Second quote only/);
  assert.match(draft.attachments[1].textContent!, /partial/i);
  const turn = planBuddyTurn({
    index: buildBuddyIndex('# Page 3\\nContents never sent'), question: draft.input, attachments: draft.attachments,
    scope: draft.scope, position: { page: 3 },
    history: [{ role: 'user', content: 'private history', id: 'a', createdAt: 2 }],
  });
  assert.equal(turn.issue, undefined);
  assert.equal(turn.documentText, '');
  assert.deepEqual(turn.history, []);
  assert.equal(turn.attachments.length, 2);
  assert.doesNotMatch(turn.content, /Contents never sent|private history/);
});

test('comparison picker searches the local library beyond related suggestions and skips the current paper', () => {
  const papers = [
    { id: 'me', title: 'Graph A', authors: [{ name: 'Ming' }] },
    { id: 'b', title: 'Broad Retrieval', authors: [{ name: 'Ming Li' }], year: 2024, doi: '10.1234/b', tags: [{ name: '复现' }] },
    { id: 'c', title: 'Retrieval', authors: [{ name: 'Tom' }] },
  ] as unknown as LiteraturePaper[];
  const query = (term: string) => compareCandidates('native-library:me', papers, term).map(item => item.id);
  assert.deepEqual(query('Ming'), ['b']);
  assert.deepEqual(query('retrieval 2024 复现'), ['b']);
  assert.deepEqual(query('10.1234/B'), ['b']);
  assert.deepEqual(query('Retrieval'), ['c', 'b']);
  assert.deepEqual(query(''), ['b', 'c']);
  const named = [{ ...papers[1], title: 'Sample A' }, { ...papers[2], title: 'Sample B' }];
  assert.deepEqual(compareCandidates('standalone', named, 'sample a').map(p => p.id), ['b']);
  assert.equal(compareCandidates('standalone:1', papers, 'Ming').length, 2);
});
