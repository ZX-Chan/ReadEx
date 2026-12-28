import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { releaseNotes } from '../src/services/releaseNotes.ts';

const require = createRequire(import.meta.url);

test('both locales get formatted release notes without repeating the title or installer help', () => {
  const notes = '# ReadEx v1.5.3\n\n## 本次更新\n- **更新**\n\n**Windows x64** 安装包\n\n## What’s new\n- **Updates**\n\n**Windows x64** · Installer';
  assert.equal(releaseNotes(notes, false), '- **更新**');
  assert.equal(releaseNotes(notes, true), '- **Updates**');
  const other = '## Smaller\n- [Docs](https://example.com)\n\n`v2`';
  assert.equal(releaseNotes(other, false), other);
  assert.equal(releaseNotes('## 本次更新\n\n- 一个版本', true), '- 一个版本');
});

test('second Windows launch returns to the same window and avoids starting another backend', () => {
  const { startPrimary } = require('../electron/instance.cjs');
  const calls: string[] = [];
  let activate!: () => void;
  const app = {
    isPackaged: true, requestSingleInstanceLock: () => true,
    on: (_: string, fn: () => void) => { activate = fn; },
    quit: () => calls.push('quit'),
  };
  let minimized = true;
  const win = { isDestroyed: () => false, isMinimized: () => minimized, restore: () => calls.push('restore'),
    isVisible: () => true, focus: () => calls.push('focus') };
  assert.equal(startPrimary(app, 'win32', () => win), true);
  activate();
  minimized = false;
  activate();
  app.requestSingleInstanceLock = () => false;
  assert.equal(startPrimary(app, 'win32', () => win), false);
  assert.deepEqual(calls, ['restore','focus','focus','quit']);
  assert.equal(startPrimary({ isPackaged: false }, 'win32', () => win), true);
});
