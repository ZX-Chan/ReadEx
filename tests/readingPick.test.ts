import test from 'node:test';
import assert from 'node:assert/strict';
import { greetingAt, readingPicks } from '../src/features/literature/readingPick.ts';

const papers = [null, 43, null, null, 9, 77, null].map((lastReadAt, i) => ({ id: String(i), lastReadAt }));

test('library reading suggestions resume the newest available PDF and cycle unread only', () => {
  const picks = readingPicks(papers, new Map([['4', { openedAt: 62, answers: 1 }]]),
    paper => paper.id !== '5', 1, paper => paper.id === '0');
  assert.deepEqual(picks.map(paper => paper.id), ['4', '3', '6', '2']);
  assert.equal(readingPicks(papers, undefined, () => false, 5, () => false).length, 0);
});

test('suggestions stay in the current set, fall back to read papers and loop without duplicates', () => {
  const filtered = papers.filter(paper => paper.lastReadAt);
  const picks = readingPicks(filtered, undefined, () => true, 12, () => false);
  assert.deepEqual(picks.map(paper => paper.id), ['5', '1', '4']);
  const unread = papers.filter(paper => !paper.lastReadAt);
  const oneDay = readingPicks(unread, undefined, () => true, 0, () => false);
  const nextDay = readingPicks(unread, undefined, () => true, 1, () => false);
  assert.equal(oneDay[1], nextDay[0]);
  assert.equal(oneDay.length, unread.length);
  assert.equal(greetingAt(8)[0], '早上好');
  assert.equal(greetingAt(23)[0], '夜深了');
});
