import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { planBuddyTurn } from '../src/features/reader/buddyContext.ts';
import {
  findQuestionClues, parseReadingQuestions, planQuestionPair, questionStorageKey,
  type ReadingQuestion,
} from '../src/features/reader/buddyQuestions.ts';

const index = buildBuddyIndex([
  '# Page 1', '1 Introduction', 'See Figure 1. Our low-resource setting improves retrieval.',
  '# Page 2', '2 Method', 'The proposed model improves retrieval.',
  '# Page 3', '3 Experiments', 'Low-resource training uses 64 examples per language.',
  'Figure 1. Trends across the training collections.',
  '# Page 4', '4 Results', 'Figure 10. Additional results in the full training setting.',
  '# Page 5', '5 Results', '低资源设置下，每类有 12 个标注样本。',
].join('\n'));
const item: ReadingQuestion = {
  id: 'q1', question: '图 1 画的是什么？', source: { page: 1, text: 'See Figure 1.' }, createdAt: 1,
};

test('reference matches are scoped to the page being read and to the right figure', () => {
  const match = findQuestionClues([item], index, { page: 3, needle: 'Figure 1. Trends across the training collections.' });
  assert.equal(match.length, 1);
  assert.equal(match[0].reason, 'reference');
  assert.equal(match[0].quote.page, 3);
  assert.match(match[0].quote.text, /Figure 1\. Trends/);
  for (const page of [1, 2, 4, 6]) assert.deepEqual(findQuestionClues([item], index, { page }), []);
  assert.deepEqual(findQuestionClues([{ ...item, solved: true }], index, { page: 3 }), []);
  assert.deepEqual(findQuestionClues([item], undefined, { page: 3 }), []);
});

test('distinctive terms can reveal a passage without generic discussion triggering a cue', () => {
  const q = { ...item, question: '低资源到底是多少样本？', source: { page: 1, text: 'Our low-resource setting improves retrieval.' } };
  const hits = findQuestionClues([q], index, { page: 3, needle: 'Low-resource training uses 64 examples per language.' });
  assert.equal(hits[0]?.reason, 'term');
  assert.match(hits[0]?.quote.text ?? '', /64 examples/);
  assert.equal(findQuestionClues([q], index, { page: 5, needle: '低资源设置下，每类有 12 个标注样本。' }).length, 1);
  assert.deepEqual(findQuestionClues([q], index, { page: 2, needle: 'The proposed model improves retrieval.' }), []);
  assert.deepEqual(findQuestionClues([q], index, { page: 3, needle: 'Figure 1. Trends across the training collections.', guided: true }), []);
});

test('the pair preview and replay contain exactly two plain text quotes, never the draft, history or full paper', () => {
  const clue = { page: 3, text: 'Figure 1. Trends across the training collections.' };
  const pair = planQuestionPair(item, clue, ' What trends? ', { systemPrompt: 'Compare', lens: 'Be brief' });
  assert.equal(pair.question, 'What trends?');
  assert.equal(pair.reading.scope, 'attachments');
  assert.equal(pair.reading.imageCount, 0);
  assert.deepEqual(pair.attachments.map(a => a.textContent), [item.source.text, clue.text]);
  assert.deepEqual(pair.attachments.map(a => a.pdfLocation.pageNumber), [1, 3]);
  assert.equal(pair.documentText, '');
  const replay = planBuddyTurn({ scope: 'full', attachments: pair.attachments, index,
    position: { page: 4 }, question: pair.question, replay: pair.reading, systemPrompt: 'Compare', lens: 'Be brief',
    history: [{ id: 's', role: 'user', content: 'SECRET', createdAt: 1 }] });
  assert.deepEqual(replay.history, []);
  assert.equal(replay.reading.estimatedInput, pair.reading.estimatedInput);
  assert.equal(replay.content, pair.content);
  assert.equal(replay.documentText, '');
  assert.equal(replay.reading.paperTokens, 0);
  assert.equal(replay.reading.historyTokens, 0);
  assert.throws(() => planQuestionPair(item, item.source, 'why?'));
  assert.throws(() => planQuestionPair(item, clue, '   '));
});

test('questions are local to a single paper, with safe reload and bounded input', () => {
  assert.notEqual(questionStorageKey('native-library:a'), questionStorageKey('native-library:b'));
  assert.deepEqual(parseReadingQuestions('bad json'), []);
  const items = parseReadingQuestions(JSON.stringify([item, { ...item, source: null }, { ...item, id: 'q2', source: { page: -1, text: 'test' } }, null]));
  assert.deepEqual(items, [item]);
  assert.equal(parseReadingQuestions(JSON.stringify([{ ...item, question: 'x'.repeat(3000) }])).length, 0);
});
