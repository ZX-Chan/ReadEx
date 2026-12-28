import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePenNames, penName } from '../src/features/reader/selectionPens.ts';
import { savedHighlight, highlightClips, clipMatches, countPens, copyHighlights, pendingQuotes } from '../src/features/reader/highlightClips.ts';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { planBuddyTurn } from '../src/features/reader/buddyContext.ts';
import type { PaperAnnotation } from '../src/types/reader.ts';

function mark(id: string, page: number, quote: string, y = 12, kind = 'user-highlight'): PaperAnnotation {
  return {
    id, pageIndex: page - 1, blockId: id, blockType: kind,
    quote, note: 'private margin comment', bbox: [10, y, 20, y + 5],
    createdAt: 1, updatedAt: 2,
  };
}

test('only verbatim manual highlights and underlines enter the picker', () => {
  const clips = highlightClips([
    mark('last', 11, 'Same result'),
    mark('underline', 1, 'Same result', 92, 'user-underline'),
    mark('old', 1, 'Same result   ', 92),
    mark('top', 1, ' First sample '), mark('empty', 1, ' '),
    mark('fake', 0, 'Invalid page'),
    mark('buddy', 2, 'Possibly generated', 1, 'buddy-note'),
  ]);
  assert.deepEqual(clips.map(x => x.id), ['top', 'underline', 'last']);
  assert.equal(clips[1].underline, true);
  assert.equal(clips[1].location.pageNumber, 1);
  assert.deepEqual(clips[1].location.bbox, [10, 92, 20, 97]);
  assert.equal(clipMatches(clips[0], 'SAMPLE fir'), true);
  assert.equal(clipMatches(clips[2], '第 1 页'), false);
  assert.equal(clipMatches(clips[2], 'p.11'), true);
  assert.doesNotMatch(JSON.stringify(clips), /private|generated/);
});

test('multilingual page quotes are deduplicated across drafts and sent without local notes, PDF or history', () => {
  const clips = highlightClips([mark('a', 1, 'First page.'), mark('b', 9, '另一页的原句。')]);
  const existing = pendingQuotes(clips.slice(1), [], true).additions;
  const { additions, tokens } = pendingQuotes(clips, existing, false);
  assert.equal(additions.length, 1);
  assert.ok(tokens > 0 && tokens < 24);
  const attachments = [...existing, ...additions];
  const planned = planBuddyTurn({
    index: buildBuddyIndex('# Page 1\nOther sensitive paper text.'),
    position: { page: 5 }, question: 'Compare these.', scope: 'attachments', attachments,
    history: [{ id: 'q', role: 'user', content: 'previous conversation', createdAt: 1 },
      { id: 'a', role: 'assistant', content: 'old answer', createdAt: 2 }],
  });
  assert.equal(planned.issue, undefined);
  assert.equal(planned.documentText, '');
  assert.deepEqual(planned.history, []);
  assert.deepEqual(planned.attachments.map(a => [a.name, a.textContent]), [
    ['p.9 quote', '另一页的原句。'], ['第 1 页引文', 'First page.'],
  ]);
  assert.doesNotMatch(JSON.stringify(planned), /private|sensitive|previous conversation|old answer/);
  assert.deepEqual(pendingQuotes(clips, attachments, true), { additions: [], tokens: 0 });
});

test('old 500-character highlights and genuinely long selections are identified without splitting emoji', () => {
  const exact = '界'.repeat(500);
  const old = mark('old', 1, exact);
  const fresh = { ...mark('new', 2, ''), ...savedHighlight(exact) };
  const long = { ...mark('long', 3, ''), ...savedHighlight('字'.repeat(3999) + '🌊more') };
  const clips = highlightClips([old, fresh, long]);
  assert.deepEqual(clips.map(c => c.partial), ['possible', null, 'known']);
  assert.equal(clips[2].text, '字'.repeat(3999));
  assert.equal(savedHighlight('z'.repeat(1200)).quote.length, 1200);
  const copied = copyHighlights(clips, 'Title', false);
  assert.match(copied, /Title · PDF 第 1 页 · 节选/);
  assert.match(copied, /Title · PDF 第 2 页\n/);
  assert.doesNotMatch(copied, /private/);
});

test('pen names stay on the device and only use known, short, single-line entries', () => {
  const names = normalizePenNames({ '#eab308': '  实验\n证据  ', '#22c55e': '', '#000000': 'Other', underline: '😀'.repeat(24), '#ef4444': 129 });
  assert.deepEqual(names, { '#eab308': '实验 证据', underline: '😀'.repeat(16) });
  assert.deepEqual(normalizePenNames(undefined), {});
  assert.deepEqual(normalizePenNames([]), {});
  assert.equal(penName('#3b82f6', false), '钢蓝色');
  assert.equal(penName('underline', true), 'Underline');
});

test('ink filters count a layered passage once per pen and repeated words stay traceable by position', () => {
  const clips = highlightClips([
    mark('user-hl:#22C55E:1', 1, 'The evidence'),
    mark('user-ul:#3b82f6:2', 1, 'The evidence', 12, 'user-underline'),
    mark('user-hl:#22c55e:3', 1, 'The evidence'),
    mark('user-hl:#ef4444:4', 1, 'The evidence', 89),
    mark('user-hl:#3b82f6:5', 1, 'Different words', 106),
    mark('user-hl:#22c55e:6', 4, 'The evidence', 67),
  ]);
  assert.equal(clips.length, 4);
  assert.deepEqual(clips[0].pens, ['#22c55e', 'underline']);
  assert.equal(clips[1].location.bbox?.[1], 89);
  assert.deepEqual([...countPens(clips)], [['#22c55e', 2], ['underline', 1], ['#ef4444', 1], ['#3b82f6', 1]]);
  assert.equal(clipMatches(clips[0], 'evidence', 'underline'), true);
  assert.equal(clipMatches(clips[0], 'p.1', '#3b82f6'), false);
  assert.equal(clipMatches(clips[0], 'p.4', '#22c55e'), false);
  const picked = pendingQuotes(clips, [], true).additions;
  assert.equal(picked.length, 3);
  assert.equal((copyHighlights(clips, 'Title', true).match(/The evidence/g) ?? []).length, 2);
  assert.doesNotMatch(JSON.stringify(picked.map(({ name, summary, textContent }) => [name, summary, textContent])), /22c55e|underline|证据/);
});
