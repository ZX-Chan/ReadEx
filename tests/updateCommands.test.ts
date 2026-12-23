import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  cleanVersion,
  compareVersions,
  getAutoUpdateSupport,
} = require('../electron/backend/updateCommands.cjs') as {
  cleanVersion: (value: unknown) => string;
  compareVersions: (left: unknown, right: unknown) => number;
  getAutoUpdateSupport: (app: { isPackaged: boolean }) => {
    supported: boolean;
    channel?: string;
    reason: string;
  };
};

test('cleanVersion normalizes ReadEx release tags', () => {
  assert.equal(cleanVersion('app-v0.1.26'), '0.1.26');
  assert.equal(cleanVersion('v1.2.3'), '1.2.3');
});

test('compareVersions orders semantic core versions', () => {
  assert.equal(compareVersions('0.1.20', '0.1.19'), 1);
  assert.equal(compareVersions('0.1.19', '0.1.19'), 0);
  assert.equal(compareVersions('0.1.18', '0.1.19'), -1);
});

test('getAutoUpdateSupport disables automatic updates in ReadEx', () => {
  assert.deepEqual(getAutoUpdateSupport({ isPackaged: false }), {
    supported: false,
    channel: 'disabled',
    reason: 'disabled',
  });
});
