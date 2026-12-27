import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { inspectBuddyEvidence } from '../src/features/reader/buddyEvidence.ts';

const doc = buildBuddyIndex([
  '# Page 1\nAbstract\nWe study ranking from long PDFs. The ﬁrst re-\ntrieval step uses a local model. Our common test phrase appears twice.',
  '# Page 2\n2 Method\n本文使用位 置先验来调整权重。这一项会改善排序。',
  '# Page 4\n4 Results\nOur common test phrase appears twice. Removing the position prior decreases recall from 81 to 69 percent. The change was −12.3 points.',
].join('\n\n'));
const inspect = (quote: string, page = 4) => inspectBuddyEvidence(doc, '[[p.' + page + '|' + quote + ']]')[0];

test('local evidence anchors retain a readable sentence with the original case and page', () => {
  const hit = inspect('the position prior decreases recall');
  assert.equal(hit.status, 'matched');
  assert.deepEqual(hit.excerpt, {
    page: 4, before: 'Removing ', match: 'the position prior decreases recall', after: ' from 81 to 69 percent.',
  });
  assert.equal(inspect('the first retrieval step', 1).status, 'matched');
  assert.equal(inspect('使用位置先验', 2).excerpt?.before, '本文');
  assert.equal(inspect('Our common test phrase', 4).excerpt?.before, '');
  assert.equal(inspect('使用位置先验', 2).excerpt?.after, '来调整权重。');
  assert.equal(inspectBuddyEvidence(doc, '[[第2页|本文使用位置先验]] [[p.2|本文使用位 置先验]]').length, 1);
});

test('alternative pages are separate suggestions and never replace the original reference', () => {
  const hit = inspect('Removing the position prior', 1);
  assert.equal(hit.status, 'elsewhere');
  assert.equal(hit.anchor.pageNumber, 1);
  assert.equal(hit.excerpt?.page, 4);
  const several = inspect('Our common test phrase', 2);
  assert.equal(several.status, 'multiple');
  assert.deepEqual(several.alternatives, [1, 4]);
  assert.equal(several.excerpt, undefined);
  assert.equal(inspect('No text here', 3).status, 'unreadable');
  assert.equal(inspect('Our', 1).status, 'short');
  assert.equal(inspectBuddyEvidence(undefined, '[[p.4|Removing the position prior]]')[0].status, 'pending');
});

test('changed signs, decimals, word boundaries and loosely similar sentences never get a match badge', () => {
  for (const quote of ['12.3 points', 'The change was −12', 'recall from 81 to 6', 'recall from 91 to 69',
    'oving the position prior', 'the position prior increases recall', 'Removing the ... decreases recall']) {
    assert.equal(inspect(quote).status, 'missing', quote);
  }
  assert.equal(inspect('The change was −12.3 points').status, 'matched');
  for (const sign of ['−', '-']) {
    const index = buildBuddyIndex('# Page 1\nThe change was ' + sign + ' 12.3 points.');
    assert.equal(inspectBuddyEvidence(index, '[[p.1|12.3 points]]')[0].status, 'missing');
    assert.equal(inspectBuddyEvidence(index, '[[p.1|' + sign + ' 12.3 points]]')[0].status, 'matched');
  }
  assert.deepEqual(inspectBuddyEvidence(doc, 'See p.4'), []);
  assert.equal(inspectBuddyEvidence(buildBuddyIndex('Other title'), '[[p.1|We study ranking]]')[0].status, 'missing');
});

test('portable copy and export keep quotes distinct from alternate or unverified text', async () => {
  const { formatBuddyAnswerMarkdown } = await import('../src/features/reader/buddyMarkdown.ts');
  const content = 'A [[p.4|Removing the position prior]] [[p.4|Removing the position prior]]\n\n' +
    'B [[p.1|Removing the position prior]] C [[p.3|The absent quote [x]]';
  const markdown = formatBuddyAnswerMarkdown(doc, content, false, 'Book *A*');
  assert.match(markdown, /原文出处 · Book \\\*A\\\*/);
  assert.equal(markdown.match(/decreases recall from 81 to 69 percent/g)?.length, 1);
  assert.ok(markdown.includes('p.1 · 待核对，候选 p.4'));
  assert.ok(markdown.includes('p.3 · 待核对'));
  assert.doesNotMatch(markdown, /\[\[p\.|#readex-source/);
  assert.ok(formatBuddyAnswerMarkdown(undefined, content, true).includes('check source'));
  assert.equal(formatBuddyAnswerMarkdown(doc, 'Ordinary message'), 'Ordinary message');
});
