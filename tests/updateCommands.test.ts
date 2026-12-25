import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  buildWindowsNsisUpgradeArgs,
  cleanVersion,
  cleanupPendingInstaller,
  compareVersions,
  createUpdateCommands,
  getAutoUpdateSupport,
  launchWindowsNsisInstaller,
  recordPendingInstallerCleanup,
  selectPlatformReleaseAsset,
} = require('../electron/backend/updateCommands.cjs') as {
  buildWindowsNsisUpgradeArgs: () => string[];
  cleanVersion: (value: unknown) => string;
  cleanupPendingInstaller: (app: { getPath: (name: string) => string; getVersion: () => string }) => Promise<boolean>;
  compareVersions: (left: unknown, right: unknown) => number;
  createUpdateCommands: (ctx: unknown) => {
    app_update_get_status: () => Record<string, unknown>;
    app_update_check: () => Promise<Record<string, unknown>>;
  };
  getAutoUpdateSupport: (app: { isPackaged: boolean }) => {
    supported: boolean;
    channel?: string;
    reason: string;
  };
  launchWindowsNsisInstaller: (
    installerPath: string,
    options?: { spawnImpl?: (...args: unknown[]) => unknown; shell?: { openPath: (p: string) => Promise<string> } | null },
  ) => Promise<{ method: string; args: string[] }>;
  recordPendingInstallerCleanup: (
    app: { getPath: (name: string) => string },
    installerPath: string,
    targetVersion: string,
  ) => Promise<void>;
  selectPlatformReleaseAsset: (
    assets: Array<{ name: string; browser_download_url: string; size?: number }>,
    platform?: string,
    arch?: string,
  ) => { name: string; browser_download_url: string; size?: number } | null;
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

test('selectPlatformReleaseAsset chooses best installer per platform and arch', () => {
  const assets = [
    { name: 'ReadEx-1.2.0-win-x64.exe.blockmap', browser_download_url: 'http://mock/a' },
    { name: 'ReadEx-1.2.0-win-x64.exe', browser_download_url: 'http://mock/win.exe', size: 100 },
    { name: 'ReadEx-1.2.0-mac-arm64.dmg', browser_download_url: 'http://mock/mac-arm64.dmg', size: 120 },
    { name: 'ReadEx-1.2.0-mac-x64.dmg', browser_download_url: 'http://mock/mac-x64.dmg', size: 120 },
    { name: 'ReadEx-1.2.0-linux-x64.AppImage', browser_download_url: 'http://mock/linux.AppImage', size: 130 },
  ];

  assert.equal(selectPlatformReleaseAsset(assets, 'win32', 'x64')?.name, 'ReadEx-1.2.0-win-x64.exe');
  assert.equal(selectPlatformReleaseAsset(assets, 'darwin', 'arm64')?.name, 'ReadEx-1.2.0-mac-arm64.dmg');
  assert.equal(selectPlatformReleaseAsset(assets, 'darwin', 'x64')?.name, 'ReadEx-1.2.0-mac-x64.dmg');
  assert.equal(selectPlatformReleaseAsset(assets, 'linux', 'x64')?.name, 'ReadEx-1.2.0-linux-x64.AppImage');
});

test('app_update_check detects newer GitHub release and matches installer', async () => {
  const cmds = createUpdateCommands({
    app: { getVersion: () => '1.1.1' },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'app-v1.2.0',
        name: 'ReadEx v1.2.0',
        html_url: 'http://mock/releases/v1.2.0',
        body: '## What is new\n- GitHub Sync',
        published_at: '2026-12-25T00:00:00Z',
        assets: [
          { name: 'ReadEx-1.2.0-win-x64.exe', browser_download_url: 'http://mock/setup.exe', size: 50000000 },
          { name: 'ReadEx-1.2.0-mac-arm64.dmg', browser_download_url: 'http://mock/mac.dmg', size: 50000000 },
          { name: 'ReadEx-1.2.0-linux-x64.AppImage', browser_download_url: 'http://mock/linux.AppImage', size: 50000000 },
        ],
      }),
    }),
  });

  const status = await cmds.app_update_check();
  assert.equal(status.hasUpdate, true);
  assert.equal(status.checkStatus, 'update-available');
  assert.equal(status.latestVersion, '1.2.0');
  assert.equal(status.canDownload, true);
  assert.equal(status.error, '');
});

test('app_update_check returns up-to-date with latestVersion when already on latest', async () => {
  const cmds = createUpdateCommands({
    app: { getVersion: () => '1.2.0' },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'app-v1.2.0',
        name: 'ReadEx v1.2.0',
        html_url: 'http://mock/releases/v1.2.0',
        assets: [],
      }),
    }),
  });

  const status = await cmds.app_update_check();
  assert.equal(status.hasUpdate, false);
  assert.equal(status.checkStatus, 'up-to-date');
  assert.equal(status.latestVersion, '1.2.0');
  assert.equal(status.error, '');
});

test('app_update_check returns error status instead of up-to-date when request fails', async () => {
  const cmds = createUpdateCommands({
    app: { getVersion: () => '1.2.0' },
    fetchImpl: async () => {
      throw new Error('fetch failed');
    },
  });

  const status = await cmds.app_update_check();
  assert.equal(status.hasUpdate, false);
  assert.equal(status.checkStatus, 'error');
  assert.match(String(status.error), /无法连接 GitHub/);
});

test('buildWindowsNsisUpgradeArgs returns native electron-builder NSIS silent update flags', () => {
  assert.deepEqual(buildWindowsNsisUpgradeArgs(), ['--updated', '/S', '--force-run']);
});

test('launchWindowsNsisInstaller spawns installer directly and falls back to shell.openPath on spawn error', async () => {
  let spawnedCmd = '';
  let spawnedArgs: string[] = [];
  let unrefCalled = false;
  const okRes = await launchWindowsNsisInstaller('C:\\Downloads\\ReadEx-1.2.4-win-x64.exe', {
    spawnImpl: (cmd: unknown, args: unknown) => {
      spawnedCmd = String(cmd);
      spawnedArgs = args as string[];
      const emitter = new EventEmitter() as EventEmitter & { unref: () => void };
      emitter.unref = () => { unrefCalled = true; };
      queueMicrotask(() => emitter.emit('spawn'));
      return emitter;
    },
  });
  assert.equal(okRes.method, 'nsis-direct');
  assert.equal(spawnedCmd, 'C:\\Downloads\\ReadEx-1.2.4-win-x64.exe');
  assert.deepEqual(spawnedArgs, ['--updated', '/S', '--force-run']);
  assert.equal(unrefCalled, true);

  let openedPath = '';
  const fallbackRes = await launchWindowsNsisInstaller('C:\\Downloads\\ReadEx-1.2.4-win-x64.exe', {
    spawnImpl: () => {
      const emitter = new EventEmitter();
      queueMicrotask(() => emitter.emit('error', new Error('EACCES')));
      return emitter;
    },
    shell: {
      openPath: async (p: string) => {
        openedPath = p;
        return '';
      },
    },
  });
  assert.equal(fallbackRes.method, 'shell-open');
  assert.equal(openedPath, 'C:\\Downloads\\ReadEx-1.2.4-win-x64.exe');
});

test('cleanupPendingInstaller removes downloaded installer after upgrade succeeds', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-update-cleanup-'));
  const installerPath = path.join(tmpDir, 'ReadEx-1.2.4-win-x64.exe');
  await fs.writeFile(installerPath, 'fake-installer');

  await recordPendingInstallerCleanup({ getPath: () => tmpDir }, installerPath, '1.2.4');

  // Still on old version -> should NOT delete yet
  const cleanedOld = await cleanupPendingInstaller({ getPath: () => tmpDir, getVersion: () => '1.2.3' });
  assert.equal(cleanedOld, false);
  await fs.access(installerPath);

  // Relaunched on new version -> should delete installer and marker
  const cleanedNew = await cleanupPendingInstaller({ getPath: () => tmpDir, getVersion: () => '1.2.4' });
  assert.equal(cleanedNew, true);
  await assert.rejects(() => fs.access(installerPath));

  await fs.rm(tmpDir, { recursive: true, force: true });
});
