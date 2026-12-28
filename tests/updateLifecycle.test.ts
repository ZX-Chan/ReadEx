import assert from 'node:assert/strict';
import test from 'node:test';
import { createUpdateSchedule, startupCheckDelay } from '../src/services/updateSchedule.ts';
import { hasUnsentBuddyDrafts, registerUnsentBuddyDraft, flushForInstall, registerInstallSave, trackPendingWrite } from '../src/services/pendingWrites.ts';

test('a cold launch always checks, renderer reloads share the main process result', () => {
  const now = 200_000_000;
  assert.equal(startupCheckDelay(now, 0), 2400);
  assert.equal(startupCheckDelay(now, now - 100), 43_200_000 - 100);
  assert.equal(startupCheckDelay(now, now + 100), 2400);
  assert.equal(startupCheckDelay(now, now - 44_000_000), 2400);
});

test('reconnect cannot shorten a server cooldown', () => {
  let delay = 0;
  const schedule = createUpdateSchedule({
    arm(_, ms) { delay = ms; return () => {}; },
    check: async () => false,
  });
  schedule.result(false, Date.now() + 900_000);
  assert.ok(delay >= 899_000 && delay <= 901_000);
  schedule.reconnect();
  assert.ok(delay >= 899_000);
  schedule.dispose();
});

test('failed startup checks retry early or on reconnection, and manual success cancels the retry', async () => {
  let delay = 0;
  let tick: (() => Promise<void>) | undefined;
  let calls = 0;
  const schedule = createUpdateSchedule({
    arm(run, ms) {
      delay = ms;
      tick = run;
      return () => { tick = undefined; };
    },
    check: async () => { calls++; return calls >= 2; },
  });
  schedule.start(4000);
  await tick?.();
  assert.equal(delay, 60_000);
  schedule.reconnect();
  assert.equal(delay, 1000);
  await tick?.();
  assert.equal(delay, 43_200_000);
  schedule.reconnect();
  assert.equal(delay, 43_200_000);
  schedule.result(false);
  assert.equal(delay, 60_000);
  schedule.result(true);
  assert.equal(delay, 43_200_000);
  schedule.dispose();
  assert.equal(tick, undefined);
});

test('restart warnings cover unsent Buddy work across tabs and clear when the final draft closes', () => {
  assert.equal(hasUnsentBuddyDrafts(), false);
  const closeA = registerUnsentBuddyDraft();
  const closeB = registerUnsentBuddyDraft();
  closeA();
  closeA();
  assert.equal(hasUnsentBuddyDrafts(), true);
  closeB();
  assert.equal(hasUnsentBuddyDrafts(), false);
});

test('a restart waits for pending saves and refuses to proceed on unresolved changes', async () => {
  let release!: () => void;
  let done = false;
  const save = new Promise<void>(resolve => { release = resolve; });
  trackPendingWrite(save);
  const stop = registerInstallSave(() => true);
  const flush = flushForInstall().then(() => { done = true; });
  await Promise.resolve();
  assert.equal(done, false);
  release();
  await flush;
  assert.equal(done, true);
  stop();
  const failed = registerInstallSave(() => false);
  await assert.rejects(flushForInstall());
  failed();
  const throws = registerInstallSave(async () => { throw Error('write error'); });
  await assert.rejects(flushForInstall(), /write error/);
  throws();
  await flushForInstall();
});
