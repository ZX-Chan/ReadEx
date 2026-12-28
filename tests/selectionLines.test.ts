import test from 'node:test';
import assert from 'node:assert/strict';
import { selectionLines, markSegments } from '../src/features/pdf/selectionLines.ts';
import type { BBox } from '../src/types/reader.ts';

const page = { left: 40, top: 90, right: 540, bottom: 1090 };
const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });

test('a wrap keeps both partial lines while merging adjacent and nested PDF runs', () => {
  const ink = selectionLines([
    rect(319, 122, 510, 142), rect(71, 150, 123, 170), rect(216, 121, 316, 141),
    rect(216, 121, 237, 141), rect(120, 151, 222, 168), rect(307, 122, 307, 142),
  ], page);
  assert.deepEqual(ink, [[352, 31, 940, 52], [62, 60, 364, 80]]);
});
test('same-height columns remain distinct and lines are clipped to their own page', () => {
  assert.deepEqual(selectionLines([
    rect(50, 120, 246, 140), rect(300, 120, 610, 140), rect(45, 1300, 85, 1320),
    rect(40, 0, 102, 72), rect(43, NaN, 49, 100),
  ], page), [[20, 30, 412, 50], [520, 30, 1000, 50]]);
  assert.deepEqual(selectionLines([page], { ...page, left: page.right }), []);
});
test('selection geometry is independent of page scale and screen origin', () => {
  const twice = ({ left, top, right, bottom }: typeof page) => rect(2 * left - 11, 2 * top - 5, 2 * right - 11, 2 * bottom - 5);
  const parts = [rect(41.2, 123.8, 428.7, 140.7), rect(44, 147, 188, 166)];
  assert.deepEqual(selectionLines(parts, page), selectionLines(parts.map(twice), twice(page)));
});
test('legacy and malformed highlights safely fall back to a single stored box', () => {
  const bbox: BBox = [3, 4, 5, 6];
  assert.deepEqual(markSegments({ bbox }), [bbox]);
  assert.deepEqual(markSegments({ bbox, lineBboxes: [[4, 4, 1, 1]] }), [bbox]);
  const parts: BBox[] = [[3, 4, 4, 5], [4, 5, 5, 6]];
  assert.deepEqual(markSegments({ bbox, lineBboxes: parts }), parts);
});
