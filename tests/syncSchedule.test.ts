import assert from 'node:assert/strict';
import test from 'node:test';
import { createSyncSchedule } from '../src/services/syncSchedule.ts';

const config = {
  enabled: true, owner: 'a', repo: 'b', tokenConfigured: true, branch: 'main',
  autoSyncOnStartup: true, autoSyncIntervalMinutes: 5, autoSyncPaused: false,
};

function schedule() {
  let now = 1_000, online = true, busy = false, count = 0;
  let plan = { nextAt: 0, offline: false };
  let tick: (() => void) | undefined;
  const controller = createSyncSchedule({
    now: () => now,
    online: () => online,
    busy: () => busy,
    arm(callback, delay) {
      tick = () => { now += delay; callback(); };
      return () => { tick = undefined; };
    },
    sync: () => { count++; },
    publish: value => { plan = value; },
  });
  return {
    controller, plan: () => plan, count: () => count, tick: () => tick?.(),
    online: (value: boolean) => { online = value; }, busy: (value: boolean) => { busy = value; },
  };
}

test('changing or pausing sync cancels the old startup plan and never replays it', () => {
  const s = schedule();
  s.controller.configure(config, true);
  assert.equal(s.plan().nextAt, 3500);
  s.controller.configure({ ...config, autoSyncPaused: true });
  assert.equal(s.plan().nextAt, 0);
  s.tick();
  assert.equal(s.count(), 0);
  s.controller.configure(config);
  assert.equal(s.plan().nextAt, 301000);
  s.tick();
  assert.equal(s.count(), 1);
  s.controller.dispose();
  s.tick();
  assert.equal(s.count(), 1);
});

test('a startup-only run waits for the network and fires just once even after repeated online events', () => {
  const s = schedule();
  s.online(false);
  s.controller.configure({ ...config, autoSyncIntervalMinutes: 0 }, true);
  s.tick();
  assert.equal(s.plan().offline, true);
  s.online(true);
  s.controller.reconnect();
  s.controller.reconnect();
  assert.equal(s.count(), 1);
  assert.equal(s.plan().nextAt, 0);
  s.tick();
  assert.equal(s.count(), 1);
});

test('periodic sync skips a busy slot, missing credentials and disabled automation', () => {
  const s = schedule();
  s.busy(true);
  s.controller.configure(config, true);
  s.tick();
  assert.equal(s.count(), 0);
  assert.equal(s.plan().nextAt, 303500);
  s.busy(false);
  s.tick();
  assert.equal(s.count(), 1);
  for (const change of [{ tokenConfigured: false }, { repo: '' }, { enabled: false }]) {
    s.controller.configure({ ...config, ...change }, true);
    s.tick();
    assert.equal(s.count(), 1);
  }
});
