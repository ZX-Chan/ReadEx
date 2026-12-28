import test from 'node:test';
import assert from 'node:assert/strict';
import { comparisonFrame, moveComparison } from '../src/features/pdf/pdfComparisonFrame.ts';

test('a comparison stays reachable for very tall, wide, minimized and hidden panes', () => {
  for (const width of [0, 96, 160, 260, 540, 1400]) for (const height of [0, 116, 165, 250, 670]) {
    for (const aspect of [.04, 1.25, 3, 60]) for (const large of [true, false]) for (const folded of [true, false]) {
      const f = comparisonFrame({ width, height }, { x: 1, y: 1 }, aspect, large, folded);
      assert.ok(f.top >= 0 && f.left >= 0 && f.width >= 0 && f.height >= 0);
      assert.ok(f.width + f.left <= width && f.height + f.top <= height);
      if (folded) assert.ok(f.height <= 36);
    }
  }
});

test('comparison movement clamps at every edge and retains its corner on a resize', () => {
  const bounds = { width: 1056, height: 748 }, anchor = { x: 1, y: 0 };
  const f = comparisonFrame(bounds, anchor, 2.7, false, false);
  const offset = moveComparison(anchor, f, -46, 72);
  const moved = comparisonFrame(bounds, offset, 2.7, false, false);
  assert.equal(moved.left, f.left - 46);
  assert.equal(moved.top, f.top + 72);
  const corner = moveComparison(offset, f, -10000, 10000);
  assert.deepEqual(corner, { x: 0, y: 1 });
  const scaled = comparisonFrame({ width: 520, height: 390 }, corner, .25, true, false);
  assert.equal(scaled.left, 12);
  assert.equal(scaled.top + scaled.height, 378);
  assert.deepEqual(moveComparison(anchor, { dx: 0, dy: 0 }, 4, 7), anchor);
});
