import test from 'node:test';
import assert from 'node:assert/strict';
import { collectRecall, nextRecall, normalizeRecall, recallKey, resetCard, changeCard, reviewDays } from '../src/features/desk/recall.ts';
import type { PaperHistoryRecord } from '../src/types/reader.ts';

const source = { workspaceId: 'native-library:paper', sessionId: 'a:b', messageId: 'answer' };
const card = resetCard(source, 1000);

test('recall uses exact addresses and persists scheduling fields, never copies messages', () => {
  const other = { ...source, sessionId: 'a', messageId: 'b:answer' };
  assert.notEqual(recallKey(source), recallKey(other));
  const data = normalizeRecall([null, { ...source, added: -1 }, { ...card, sessionId: '' },
    { ...card, question: 'private text', answer: 'body', attachments: ['binary'] }, card,
    { ...card, ...other, stage: 999, due: NaN }]);
  assert.deepEqual(data, [card]);
  assert.deepEqual(normalizeRecall({}), []);
  assert.deepEqual(resetCard({ ...card, messageId: 'x' }, 50),
    { ...source, messageId: 'x', added: 50, stage: 0, due: 50 });
});

test('a grade or removal is reversible and duplicate requests do not add cards', () => {
  const changed = nextRecall(card, true, 5000);
  const saved = changeCard([], source, card);
  assert.deepEqual(changeCard(saved, source, card), [card]);
  assert.deepEqual(changeCard(saved, source, changed), [changed]);
  assert.deepEqual(changeCard(saved, source, null), []);
  assert.deepEqual(changeCard([changed], source, card), [card]);
  assert.deepEqual(changeCard([changed], source, { ...changed, messageId: 'wrong' }), [changed]);
});

test('review dates use local calendar days, lapse in ten minutes, intervals are bounded', () => {
  const now = new Date(2027, 11, 31, 23, 55).getTime();
  let last = card;
  for (const days of [1, 3, 7, 14, 30, 30, 30]) {
    assert.equal(reviewDays(last), days);
    last = nextRecall(last, true, now);
    assert.equal(last.due, new Date(2027, 11, 31 + days).getTime());
  }
  const again = nextRecall(last, false, now);
  assert.equal(again.stage, 0);
  assert.equal(again.due, now + 600_000);
  assert.equal(again.added, card.added);
});

test('recover only the selected Q&A, with the question immediately above, without reasoning or attachments', () => {
  const history = {
    [source.workspaceId]: {
      workspaceId: source.workspaceId, document: { title: 'Research notes' },
      qaSessions: [
        { id: 'wrong session', messages: [{ role: 'assistant', id: 'answer', content: 'Other' }] },
        { id: source.sessionId, messages: [
          { role: 'user', id: 'old', content: 'Not this' },
          { role: 'user', id: 'me', content: 'Why?', attachments: [{ dataUrl: 'FILE' }] },
          { role: 'assistant', id: 'answer', content: '<think>INTERNAL</think>Because.', reasoningContent: 'SECRET',
            qaContext: { reading: { page: 3, heading: 'Methods' } } },
          { role: 'assistant', id: 'stray', content: 'No question' },
        ] },
      ],
    },
  } as unknown as Record<string, PaperHistoryRecord>;
  const questions = collectRecall([card, { ...card, messageId: 'stray' }, { ...card, workspaceId: 'missing' }], history);
  assert.equal(questions.size, 1);
  const result = questions.get(recallKey(card))!;
  assert.equal(result.question, 'Why?');
  assert.equal(result.answer, 'Because.');
  assert.equal(result.page, 3);
  assert.equal(result.title, 'Research notes');
  assert.equal(result.heading, 'Methods');
  assert.doesNotMatch(JSON.stringify(result), /INTERNAL|SECRET|FILE|Other/);
  assert.equal(collectRecall([card], {}).size, 0);
});
