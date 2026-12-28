import test from 'node:test';
import assert from 'node:assert/strict';
import { coverDesign, paperPage, paperStep, selectPaperPage } from '../src/features/literature/paperShelf.ts';

test('each cover is stable across sort, case and whitespace changes', () => {
  const first = coverDesign('Self-supervised  Learning');
  assert.deepEqual(coverDesign('\nSELF-supervised learning\t'), first);
  const designs = Array.from({ length: 80 }, (_, i) => coverDesign('图表检索与阅读 ' + i));
  assert.equal(new Set(designs.map(item => item.pattern)).size, 6);
  assert.equal(new Set(designs.map(item => item.hue)).size, 6);
});

test('shelf navigation follows real columns and handles partial rows and no selection', () => {
  assert.equal(paperStep('ArrowDown', 3, 10, 4), 7);
  assert.equal(paperStep('ArrowDown', 7, 10, 4), 9);
  assert.equal(paperStep('ArrowUp', 9, 10, 4), 5);
  assert.equal(paperStep('ArrowUp', 3, 10, 4), 3);
  assert.equal(paperStep('ArrowRight', 9, 10, 4), 9);
  assert.equal(paperStep('ArrowLeft', 3, 10, 4), 2);
  assert.equal(paperStep('ArrowDown', 2, 4, 1), 3);
  assert.equal(paperStep('ArrowDown', -1, 2, 1), 0);
  assert.equal(paperStep('ArrowUp', -1, 0, 3), -1);
});

test('keyboard navigation reaches the first and last visible paper and moves by a screenful', () => {
  assert.equal(paperStep('Home', 107, 500, 4, 3), 0);
  assert.equal(paperStep('End', 0, 500, 4, 3), 499);
  assert.equal(paperStep('End', -1, 500, 4, 3), 499);
  assert.equal(paperStep('PageUp', 87, 500, 4, 3), 75);
  assert.equal(paperStep('PageDown', 87, 500, 4, 3), 99);
  assert.equal(paperStep('PageDown', 493, 500, 4, 3), 499);
  assert.equal(paperStep('PageUp', 3, 500, 4, 3), 0);
  assert.equal(paperStep('End', 0, 0, 1), -1);
});

test('paper pages track the selected result after filtering or sorting and remove an exact-multiple empty page', () => {
  assert.deepEqual(paperPage(0, -1), { count: 0, index: 0, start: 0, end: 0 });
  assert.deepEqual(paperPage(500, 499), { count: 1, index: 0, start: 0, end: 500 });
  assert.deepEqual(paperPage(501, 500), { count: 2, index: 1, start: 500, end: 501 });
  assert.deepEqual(paperPage(2571, 2536), { count: 6, index: 5, start: 2500, end: 2571 });
  assert.deepEqual(paperPage(3, 2536), { count: 1, index: 0, start: 0, end: 3 });
});

test('selecting or clearing a page leaves independent selections intact', () => {
  const base = ['earlier', 'current'];
  const all = selectPaperPage(base, ['first', 'current'], true);
  assert.deepEqual(all, ['earlier', 'current', 'first']);
  assert.deepEqual(selectPaperPage(all, ['first', 'current'], false), ['earlier']);
  assert.deepEqual(base, ['earlier', 'current']);
});
