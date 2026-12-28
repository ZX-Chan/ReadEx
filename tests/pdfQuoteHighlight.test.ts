import assert from 'node:assert/strict';
import test from 'node:test';
import { findQuoteFragments } from '../src/features/pdf/pdfQuoteHighlight.ts';

const selection = (spans: string[], quote: string) =>
  findQuoteFragments(spans, quote).map(({ index, start, end }) => spans[index].slice(start, end));

test('PDF quotes select only the cited words, including split text runs and Chinese spacing', () => {
  assert.deepEqual(selection(['Removing the prior decreases recall from 81 percent to 69 percent. Keeping'],
    'decreases recall from 81 percent'), ['decreases recall from 81 percent']);
  assert.deepEqual(selection(['A short section about the retrieval', 'score and the loss, followed by a table'],
    'the retrieval score and the loss'), ['the retrieval', 'score and the loss']);
  assert.deepEqual(selection(['本文的位 置先', '验提高了召回率。'], '位置先验提高'), ['位 置先', '验提高']);
  assert.deepEqual(selection(['item A: “New York.”'], '"New York."'), ['“New York.”']);
});

test('reader guide skips duplicate sentences without changing normal citation behaviour', () => {
  const quote = 'The model is stable.';
  const spans = [quote, 'We repeat the trial.', 'The model', 'is stable.'];
  assert.deepEqual(findQuoteFragments(spans, quote, true), []);
  assert.deepEqual(selection(spans, quote), [quote]);
  assert.deepEqual(findQuoteFragments(spans, 'We repeat the trial.', true), [{ index: 1, start: 0, end: 20 }]);
  assert.deepEqual(findQuoteFragments(['预测正确。预测正确。'], '预测正确。', true), []);
  assert.deepEqual(selection(['第⼀组', '对⽐。'], '第一组对比。'), ['第⼀组', '对⽐。']);
  assert.deepEqual(findQuoteFragments(['第⼀组对⽐。', '第一组对比。'], '第一组对比。', true), []);
});

test('mapped PDF offsets survive ligatures, combining marks, surrogate pairs and hyphenated lines', () => {
  assert.deepEqual(selection(['😀 The ﬁrst independent ex-', 'periment is shown.'], 'first independent experiment'),
    ['ﬁrst independent ex-', 'periment']);
  assert.deepEqual(selection(['Naïve café owners.'], 'nai\u0308ve cafe\u0301'), ['Naïve café']);
  assert.deepEqual(selection(['A two-', 'stage model'], 'two-stage'), ['two-', 'stage']);
  assert.deepEqual(selection(['A two-', 'stage model'], 'two stage'), ['two-', 'stage']);
});

test('precise highlighting skips misleading word joins and selects the correct occurrence', () => {
  assert.deepEqual(selection(['We observed an ice crystal and a nice crystal.'], 'a nice crystal'), ['a nice crystal']);
  assert.deepEqual(selection(['We observed an ice crystal.'], 'a nice crystal'), []);
  assert.deepEqual(selection(['The in put symbol.'], 'input symbol'), []);
  assert.deepEqual(selection(['The in', 'put symbol.'], 'input symbol'), ['in', 'put symbol']);
  assert.deepEqual(selection(['The change was − 12.3 points.'], '12.3 points'), []);
});

test('partial words, changed numbers, signs, and empty quotations do not claim a precise match', () => {
  assert.deepEqual(selection(['The change was −12.3 points.'], '12.3 points'), []);
  assert.deepEqual(selection(['The change was −12.3 points.'], 'was −12'), []);
  assert.deepEqual(selection(['A range from 81 to 69 points.'], 'from 81 to 6'), []);
  assert.deepEqual(selection(['Effects of retrieval'], 'fects of'), []);
  assert.deepEqual(selection(['test'], ''), []);
});
