import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { splitBuddyClaims, selectedClaimIndex, reviewBuddyClaim } from '../src/features/reader/buddyEvidence.ts';

const doc = buildBuddyIndex([
  '# Page 1', '1 Method', 'The score combines lexical relevance and a position prior.',
  '# Page 2', '2 Results', 'On the test set, recall is 81 percent with 64 examples per class.',
  'Latency is 2.1 ms only when caching is enabled.',
  '# Page 3', '3 Analysis', '仅在小样本条件下，准确率为 73%。',
].join('\n'));

test('anchors after punctuation are local to one sentence and do not split decimals or page references', () => {
  const claims = splitBuddyClaims('## 关键结果\n**召回率**为 81%。[[p.2|recall is 81 percent]] 其它结果不确定。\n1. Latency is 2.1 ms. [[p.2|Latency is 2.1 ms]]\n2. A second thought.');
  assert.deepEqual(claims.map(c => c.text), ['召回率为 81%。', '其它结果不确定。', 'Latency is 2.1 ms.', 'A second thought.']);
  assert.deepEqual(claims.map(c => reviewBuddyClaim(doc, c).items.length), [1, 0, 1, 0]);
  assert.equal(selectedClaimIndex(claims, '2.1 ms'), 2);
  assert.equal(selectedClaimIndex(claims, 'no such text'), -1);
  assert.equal(selectedClaimIndex([...claims, claims[0]], '召回率'), -1);
});

test('never treat a located quote as true and show unmentioned qualifiers and numbers', () => {
  const [a, b] = splitBuddyClaims('因此召回率总是 94%。[[p.2|recall is 81 percent]] 准确率为 73%。[[第3页|准确率为 73%]]');
  const review = reviewBuddyClaim(doc, a);
  assert.equal(review.items[0].status, 'matched');
  assert.deepEqual(review.unseen, ['94%']);
  assert.ok(review.qualifiers.some(v => v.includes('test set')));
  assert.equal(review.strong, true);
  const chinese = reviewBuddyClaim(doc, b);
  assert.ok(chinese.qualifiers.some(v => v.includes('小样本')));
  assert.deepEqual(chinese.unseen, []);
  const [recall] = splitBuddyClaims('召回率为 81%。[[p.2|recall is 81 percent]]');
  assert.deepEqual(reviewBuddyClaim(doc, recall).unseen, []);
});

test('warn about wrong-page or unavailable sources, and show an uncited literal separately', () => {
  const claims = splitBuddyClaims('来源写错了。[[p.2|The score combines lexical relevance]] 假引用。[[p.1|The score is 35 percent]]\nThe score combines lexical relevance and a position prior.\n这是我自己的推测。');
  const results = claims.map(c => reviewBuddyClaim(doc, c));
  assert.equal(results[0].items[0].status, 'elsewhere');
  assert.equal(results[1].items[0].status, 'missing');
  assert.equal(results[2].items.length, 0);
  assert.equal(results[2].literal?.page, 1);
  assert.equal(results[3].literal, undefined);
  assert.equal(reviewBuddyClaim(undefined, claims[0]).items[0].status, 'pending');
});

test('a code example is not evidence, and repeated anchors stay associated with both claims', () => {
  const src = '[[p.2|Latency is 2.1 ms]]';
  const claims = splitBuddyClaims(['```text', 'made up ' + src, '```', '首先是延迟' + src + '。然后是吞吐' + src + '。'].join('\n'));
  assert.equal(claims.length, 2);
  assert.ok(claims.every(c => reviewBuddyClaim(doc, c).items.length === 1));
});

test('a unit at the end of a sentence keeps its own citation, and a dataset is not a new sentence', () => {
  const claims = splitBuddyClaims('Latency is 2.1 ms. [[p.2|Latency is 2.1 ms]] Recall is lower. [[p.2|recall is 81 percent]]');
  assert.equal(claims.length, 2);
  assert.equal(reviewBuddyClaim(doc, claims[1]).items.length, 1);
});
