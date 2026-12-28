import assert from 'node:assert/strict';
import test from 'node:test';
import { captionLines, postcardText, postcardTitle, wrapPostcard } from '../src/features/appearance/postcardText.ts';

const measure = (s: string) => [...s].length;

test('standalone quote cards never print a local file path', () => {
  assert.equal(postcardTitle('D:\\Personal\\drafts\\Paper.pdf'), 'Paper');
  assert.equal(postcardTitle('file:///papers/Method.PDF'), 'Method');
  assert.equal(postcardTitle('A/B testing with C++'), 'A/B testing with C++');
  assert.equal(postcardText('  news\n and\t documents  '), 'news and documents');
});

test('postcard layout preserves numbers, punctuation, and clusters in mixed-language excerpts', () => {
  assert.deepEqual(wrapPostcard('The gain   is 12.0%.', 10, measure), ['The gain', 'is 12.0%.']);
  assert.deepEqual(wrapPostcard('test 👩🏽‍🔬 test', 5, measure), ['test', '👩🏽‍🔬', 'test']);
  const lines = wrapPostcard('分析实验结果，为什么会这样？', 6, measure);
  assert.equal(lines.join(''), '分析实验结果，为什么会这样？');
  assert.ok(lines.every(line => !/^[，？]/.test(line) && measure(line) <= 6));
  assert.deepEqual(wrapPostcard('123456789012345', 5, measure), ['12345', '67890', '12345']);
  assert.deepEqual(wrapPostcard('  \n ', 5, measure), []);
});

test('only the citation is abbreviated when wrapping a long title', () => {
  const input = 'large study of scientific documents';
  assert.ok(wrapPostcard(input, 10, measure).length > 2);
  const lines = captionLines(input, 10, 2, measure);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…') && measure(lines[1]) <= 10);
});
