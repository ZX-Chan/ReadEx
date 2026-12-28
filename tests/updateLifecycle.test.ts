import assert from 'node:assert/strict';
import test from 'node:test';
import { createUpdateSchedule, startupCheckDelay } from '../src/services/updateSchedule.ts';
import { flushForInstall, registerInstallSave, trackPendingWrite } from '../src/services/pendingWrites.ts';

test('only successful checks against this version receive the long cooldown', () => {
  const now = 200_000_000;
  const success = { version: '1.4.0', checkedAt: now - 100, latest: '1.4.0' };
  assert.equal(startupCheckDelay(now, '1.4.0', success), 43_200_000 - 100);
  assert.equal(startupCheckDelay(now, '1.4.0', null), 4000);
  assert.equal(startupCheckDelay(now, '1.4.1', success), 4000);
  assert.equal(startupCheckDelay(now, '1.4.0', { ...success, checkedAt: now + 999 }), 4000);
  assert.equal(startupCheckDelay(now, '1.4.0', { ...success, latest: '1.4.1' }), 4000);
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
