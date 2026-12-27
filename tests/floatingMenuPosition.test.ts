import assert from 'node:assert/strict';
import test from 'node:test';

import { computeFloatingMenuPosition } from '../src/components/floatingMenuPosition.ts';

test('tall downward dropdown below top Filter button extends downward instead of covering trigger', () => {
  // Filter button sits at bottom=104 (menu anchor y=108), menu wants 640px in a 720px viewport
  const result = computeFloatingMenuPosition({
    x: 600,
    y: 108,
    width: 320,
    height: 640,
    viewportWidth: 1280,
    viewportHeight: 720,
    placement: 'down',
    margin: 8,
    lockDirection: true,
  });

  // Top must remain anchored at y=108 (below the button), never jumping upward onto the button
  assert.equal(result.top, 108);
  assert.equal(result.maxHeight, 720 - 108 - 8);
  assert.equal(result.left, 600);
});

test('unlocked downward menu still stays downward when spaceBelow >= spaceAbove', () => {
  const result = computeFloatingMenuPosition({
    x: 400,
    y: 120,
    width: 320,
    height: 700,
    viewportWidth: 1280,
    viewportHeight: 720,
    placement: 'down',
    margin: 8,
  });

  assert.equal(result.top, 120);
  assert.equal(result.maxHeight, 592);
});

test('unlocked downward menu near bottom edge flips upward cleanly', () => {
  const result = computeFloatingMenuPosition({
    x: 400,
    y: 660,
    width: 220,
    height: 240,
    viewportWidth: 1280,
    viewportHeight: 720,
    placement: 'down',
    margin: 8,
  });

  assert.equal(result.top, 420);
  assert.equal(result.maxHeight, 652);
});

test('clamps right-edge menu horizontally inside viewport margin', () => {
  const result = computeFloatingMenuPosition({
    x: 1180,
    y: 100,
    width: 320,
    height: 200,
    viewportWidth: 1280,
    viewportHeight: 720,
    placement: 'down',
    margin: 8,
  });

  assert.equal(result.left, 1280 - 320 - 8);
  assert.equal(result.top, 100);
});

test('upward popover clamps to spaceAbove when locked', () => {
  const result = computeFloatingMenuPosition({
    x: 100,
    y: 300,
    width: 240,
    height: 400,
    viewportWidth: 1280,
    viewportHeight: 720,
    placement: 'up',
    margin: 8,
    lockDirection: true,
  });

  assert.equal(result.top, 8);
  assert.equal(result.maxHeight, 292);
});
