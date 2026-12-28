import assert from 'node:assert/strict';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildSync } from 'esbuild';

const entry = buildSync({
  entryPoints: ['src/features/appearance/firstPaint.ts'],
  bundle: true, format: 'iife', target: 'chrome120', minify: true, write: false,
}).outputFiles[0].text;

// First paint runs in the document head before a body, React or IPC exists.
function theme(mode: string, settings: string, dark: boolean, hour = 12, denied = false) {
  const data: Record<string, string> = {};
  let applied: boolean | undefined;
  runInNewContext(entry, {
    window: { matchMedia: () => ({ matches: dark }) },
    performance: { mark: (name: string) => assert.equal(name, 'readex-theme-ready') },
    document: {
      documentElement: {
        classList: { toggle(name: string, on: boolean) { assert.equal(name, 'dark'); applied = on; } },
        dataset: data,
      },
    },
    get localStorage() {
      if (denied) throw new Error('Blocked');
      return { getItem(key: string) {
        return key === 'paperquay-theme-mode' ? mode : key === 'readex-appearance-v1' ? settings : null;
      } };
    },
    Date: class extends Date {
      constructor() { super(2026, 11, 28, hour, 0); }
    },
  });
  return [applied, data.scene];
}

test('first paint honors explicit settings even when the operating system uses the opposite theme', () => {
  const pair = JSON.stringify({ scene: 'coast', nightScene: 'rain' });
  assert.deepEqual(theme('dark', pair, false), [true, 'rain']);
  assert.deepEqual(theme('light', pair, true), [false, 'coast']);
  assert.deepEqual(theme('system', pair, true), [true, 'rain']);
  assert.deepEqual(theme('system', '{"scene":"classic"}', false), [false, 'classic']);
});

test('a custom overnight light interval uses local time before the app mounts', () => {
  const clock = JSON.stringify({ scene: 'whale', nightScene: 'orbit', dayAt: '22:00', nightAt: '05:00' });
  assert.deepEqual(theme('clock', clock, true, 0), [false, 'whale']);
  assert.deepEqual(theme('clock', clock, false, 5), [true, 'orbit']);
  assert.deepEqual(theme('clock', clock, true, 22), [false, 'whale']);
});

test('unreadable settings and invalid scenes safely fall back on first paint', () => {
  assert.deepEqual(theme('dark', '{', false), [true, 'pine']);
  assert.deepEqual(theme('light', '{}', true, 12, true), [true, 'pine']);
  assert.deepEqual(theme('unknown', '{"scene":"broken"}', false), [false, 'pine']);
});
