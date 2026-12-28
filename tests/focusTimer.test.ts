import assert from 'node:assert/strict';
import test from 'node:test';
import { formatClock, normalizeClock, remainingTime, sessionLength, updateClock } from '../src/features/desk/focusTimer.ts';

const idle = normalizeClock(null, 0);
test('a focus session survives large time jumps and finishes once at its original deadline', () => {
  const reading = updateClock(idle, { type: 'start', minutes: 25 }, 500);
  assert.equal(formatClock(remainingTime(reading, 501)), '25:00');
  assert.equal(formatClock(remainingTime(reading, 61_500)), '23:59');
  const restarted = normalizeClock(JSON.parse(JSON.stringify(reading)), 100_000);
  assert.deepEqual(restarted, reading);
  const done = updateClock(restarted, { type: 'tick' }, 2_000_000);
  assert.equal(done.session?.status, 'done');
  assert.equal(updateClock(done, { type: 'tick' }, 2_010_000), done);
  assert.deepEqual(normalizeClock(reading, 1_500_500), done);
  assert.deepEqual(normalizeClock(done, 36_000_000), idle);
});

test('pause freezes the exact remainder, a five minute break keeps the chosen focus length', () => {
  let state = updateClock(idle, { type: 'start', minutes: 71 }, 0);
  state = updateClock(state, { type: 'pause' }, 3_121);
  assert.equal(remainingTime(state, 9_999_999), 71 * 60_000 - 3_121);
  state = updateClock(normalizeClock(state, 9_999_999), { type: 'resume' }, 9_999_999);
  assert.equal(remainingTime(state, 10_000_000), 71 * 60_000 - 3_122);
  state = updateClock(state, { type: 'break' }, 20_000_000);
  assert.equal(sessionLength(state), 300_000);
  assert.equal(formatClock(remainingTime(state, 20_299_999)), '00:01');
  assert.equal(formatClock(remainingTime(state, 20_300_000)), '00:00');
  assert.deepEqual(updateClock(state, { type: 'stop' }, 20_300_000), { minutes: 71, session: null });
});

test('invalid or stale clocks never start a timer or display bogus remaining values', () => {
  for (const minutes of [-1, 181, 12.1, NaN, Infinity, 0]) {
    assert.equal(updateClock(idle, { type: 'start', minutes }, 0), idle);
    assert.deepEqual(normalizeClock({ minutes, session: { status: 'running', phase: 'focus', endsAt: 10 } }, 0), idle);
  }
  assert.deepEqual(normalizeClock({ minutes: 25, session: { status: 'paused', phase: 'break', remaining: 999_999 } }, 0), idle);
  assert.deepEqual(normalizeClock({ minutes: 25, session: { status: 'running', phase: 'focus', endsAt: 5e12 } }, 0), idle);
  assert.equal(formatClock(180 * 60_000), '180:00');
  assert.equal(formatClock(-4), '00:00');
});
