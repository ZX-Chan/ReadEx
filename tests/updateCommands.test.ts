import crypto from 'node:crypto';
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
  isTrustedReleaseDownloadUrl,
  isTrustedReleasePageUrl,
  launchWindowsNsisInstaller,
  parseSha256Digest,
  parseSha256SumsText,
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
    app_update_download: () => Promise<Record<string, unknown>>;
    app_update_install: () => Promise<Record<string, unknown>>;
  };
  getAutoUpdateSupport: (app: { isPackaged: boolean }, platform?: string) => {
    supported: boolean;
    channel?: string;
    reason: string;
  };
  isTrustedReleaseDownloadUrl: (rawUrl: string) => boolean;
  isTrustedReleasePageUrl: (rawUrl: string) => boolean;
  launchWindowsNsisInstaller: (
    installerPath: string,
    options?: { spawnImpl?: (...args: unknown[]) => unknown; shell?: { openPath: (p: string) => Promise<string> } | null },
  ) => Promise<{ method: string; args: string[] }>;
  parseSha256Digest: (raw: unknown) => string;
  parseSha256SumsText: (text: string, targetAssetName: string) => string;
  recordPendingInstallerCleanup: (
    app: { getPath: (name: string) => string },
    installerPath: string,
    targetVersion: string,
  ) => Promise<void>;
  selectPlatformReleaseAsset: (
    assets: Array<{ name: string; browser_download_url: string; size?: number; digest?: string }>,
    platform?: string,
    arch?: string,
  ) => { name: string; browser_download_url: string; size?: number; digest?: string } | null;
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

test('getAutoUpdateSupport reflects packaged Windows support consistently', () => {
  assert.deepEqual(getAutoUpdateSupport({ isPackaged: true }, 'win32'), {
    supported: true,
    channel: 'github-releases',
    reason: 'supported',
  });
  assert.deepEqual(getAutoUpdateSupport({ isPackaged: false }, 'win32'), {
    supported: false,
    channel: 'github-releases',
    reason: 'unpackaged',
  });
  assert.deepEqual(getAutoUpdateSupport({ isPackaged: true }, 'darwin'), {
    supported: false,
    channel: 'github-releases',
    reason: 'manual-installer',
  });
});

test('trusted host and SHA-256 helpers validate URLs and digests strictly', () => {
  const sampleDigest = 'a'.repeat(64);
  assert.equal(
    isTrustedReleaseDownloadUrl('https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx.exe'),
    true,
  );
  assert.equal(
    isTrustedReleaseDownloadUrl('https://objects.githubusercontent.com/some/blob'),
    true,
  );
  assert.equal(
    isTrustedReleaseDownloadUrl('http://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx.exe'),
    false,
  );
  assert.equal(isTrustedReleaseDownloadUrl('https://evil.example.com/ReadEx.exe'), false);
  assert.equal(isTrustedReleasePageUrl('https://github.com/ZX-Chan/ReadEx/releases'), true);
  assert.equal(isTrustedReleasePageUrl('https://evil.example.com/releases'), false);

  assert.equal(parseSha256Digest(`sha256:${sampleDigest.toUpperCase()}`), sampleDigest);
  assert.equal(parseSha256Digest('not-a-sha256'), '');
  assert.equal(
    parseSha256SumsText(`${sampleDigest}  ReadEx-1.2.0-win-x64.exe\n`, 'ReadEx-1.2.0-win-x64.exe'),
    sampleDigest,
  );
  assert.equal(
    parseSha256SumsText(`${sampleDigest} *release/ReadEx-1.2.0-win-x64.exe\n`, 'ReadEx-1.2.0-win-x64.exe'),
    sampleDigest,
  );
  assert.equal(parseSha256SumsText(`${sampleDigest}  other.exe\n`, 'ReadEx-1.2.0-win-x64.exe'), '');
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
  const sampleDigest = 'b'.repeat(64);
  const cmds = createUpdateCommands({
    app: { getVersion: () => '1.1.1', isPackaged: false },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'app-v1.2.0',
        name: 'ReadEx v1.2.0',
        html_url: 'https://github.com/ZX-Chan/ReadEx/releases/tag/app-v1.2.0',
        body: '## What is new\n- GitHub Sync',
        published_at: '2026-12-25T00:00:00Z',
        assets: [
          {
            name: 'ReadEx-1.2.0-win-x64.exe',
            browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx-1.2.0-win-x64.exe',
            size: 50000000,
            digest: `sha256:${sampleDigest}`,
          },
          {
            name: 'ReadEx-1.2.0-mac-arm64.dmg',
            browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx-1.2.0-mac-arm64.dmg',
            size: 50000000,
            digest: `sha256:${sampleDigest}`,
          },
          {
            name: 'ReadEx-1.2.0-linux-x64.AppImage',
            browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx-1.2.0-linux-x64.AppImage',
            size: 50000000,
            digest: `sha256:${sampleDigest}`,
          },
        ],
      }),
    }),
  });

  const status = await cmds.app_update_check();
  assert.equal(status.hasUpdate, true);
  assert.equal(status.checkStatus, 'update-available');
  assert.equal(status.latestVersion, '1.2.0');
  assert.equal(status.assetSha256, sampleDigest);
  assert.equal(status.canDownload, true);
  assert.equal(status.error, '');
});

test('app_update_check falls back to SHA256SUMS.txt and rejects untrusted download hosts', async () => {
  const sampleDigest = 'c'.repeat(64);
  const matched = selectPlatformReleaseAsset([
    { name: 'ReadEx-1.2.0-win-x64.exe', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx-1.2.0-win-x64.exe', size: 10 },
    { name: 'ReadEx-1.2.0-mac-arm64.dmg', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx-1.2.0-mac-arm64.dmg', size: 10 },
    { name: 'ReadEx-1.2.0-mac-x64.dmg', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx-1.2.0-mac-x64.dmg', size: 10 },
    { name: 'ReadEx-1.2.0-linux-x64.AppImage', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/ReadEx-1.2.0-linux-x64.AppImage', size: 10 },
  ]);
  assert.ok(matched);

  const fallbackCmds = createUpdateCommands({
    app: { getVersion: () => '1.1.0', isPackaged: false },
    fetchImpl: async (url: string) => {
      if (url.endsWith('/SHA256SUMS.txt')) {
        return {
          ok: true,
          status: 200,
          text: async () => `${sampleDigest}  ${matched.name}\n`,
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          tag_name: 'app-v1.2.0',
          html_url: 'https://github.com/ZX-Chan/ReadEx/releases/tag/app-v1.2.0',
          assets: [
            matched,
            {
              name: 'SHA256SUMS.txt',
              browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.0/SHA256SUMS.txt',
            },
          ],
        }),
      };
    },
  });
  const okStatus = await fallbackCmds.app_update_check();
  assert.equal(okStatus.assetSha256, sampleDigest);
  assert.equal(okStatus.canDownload, true);

  const untrustedCmds = createUpdateCommands({
    app: { getVersion: () => '1.1.0', isPackaged: false },
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'app-v1.2.0',
        html_url: 'https://evil.example.com/release',
        assets: [
          {
            name: matched.name,
            browser_download_url: `https://evil.example.com/${matched.name}`,
            digest: `sha256:${sampleDigest}`,
          },
        ],
      }),
    }),
  });
  const blockedStatus = await untrustedCmds.app_update_check();
  assert.equal(blockedStatus.assetDownloadUrl, '');
  assert.equal(blockedStatus.canDownload, false);
  assert.equal(blockedStatus.releaseUrl, 'https://github.com/ZX-Chan/ReadEx/releases');
});

test('app_update_download verifies SHA-256 and blocks tampered, missing-digest, or post-download modified files', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-update-sha-'));
  const goodBytes = Buffer.from('authentic-installer-bytes');
  const badBytes = Buffer.from('tampered--installer-bytes');
  const goodHash = crypto.createHash('sha256').update(goodBytes).digest('hex');
  const matchedName = selectPlatformReleaseAsset([
    { name: 'ReadEx-1.2.9-win-x64.exe', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.9/ReadEx-1.2.9-win-x64.exe' },
    { name: 'ReadEx-1.2.9-mac-arm64.dmg', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.9/ReadEx-1.2.9-mac-arm64.dmg' },
    { name: 'ReadEx-1.2.9-mac-x64.dmg', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.9/ReadEx-1.2.9-mac-x64.dmg' },
    { name: 'ReadEx-1.2.9-linux-x64.AppImage', browser_download_url: 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.9/ReadEx-1.2.9-linux-x64.AppImage' },
  ])!.name;
  const makeStream = (bytes: Buffer) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    });
  const openedPaths: string[] = [];

  try {
    // 1. Missing digest -> blocked before download
    const missingDigestCmds = createUpdateCommands({
      app: { getVersion: () => '1.2.0', isPackaged: false, getPath: () => tmpDir },
      shell: { openPath: async (p: string) => { openedPaths.push(p); return ''; } },
      fetchImpl: async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          tag_name: 'app-v1.2.9',
          assets: [{ name: matchedName, browser_download_url: `https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.9/${matchedName}`, size: goodBytes.length }],
        }),
      }),
    });
    const noDigestStatus = await missingDigestCmds.app_update_check();
    assert.equal(noDigestStatus.canDownload, false);
    await assert.rejects(() => missingDigestCmds.app_update_download(), /SHA-256/);
    assert.equal(openedPaths.length, 0);

    // 2. Tampered bytes -> rejected and temp file deleted
    const tamperedCmds = createUpdateCommands({
      app: { getVersion: () => '1.2.0', isPackaged: false, getPath: () => tmpDir },
      shell: { openPath: async (p: string) => { openedPaths.push(p); return ''; } },
      fetchImpl: async (url: string) => {
        if (url.includes('/releases/latest')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              tag_name: 'app-v1.2.9',
              assets: [{
                name: matchedName,
                browser_download_url: `https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.9/${matchedName}`,
                size: goodBytes.length,
                digest: `sha256:${goodHash}`,
              }],
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => String(badBytes.length) },
          body: makeStream(badBytes),
        };
      },
    });
    await tamperedCmds.app_update_check();
    await assert.rejects(() => tamperedCmds.app_update_download(), /SHA-256 校验失败/);
    assert.equal(openedPaths.length, 0);
    await assert.rejects(() => fs.access(path.join(tmpDir, `${matchedName}.part`)));
    await assert.rejects(() => fs.access(path.join(tmpDir, matchedName)));

    // 3. Valid bytes -> succeeds, then tampering on disk makes app_update_install fail
    const validCmds = createUpdateCommands({
      app: { getVersion: () => '1.2.0', isPackaged: false, getPath: () => tmpDir },
      shell: { openPath: async (p: string) => { openedPaths.push(p); return ''; } },
      fetchImpl: async (url: string) => {
        if (url.includes('/releases/latest')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              tag_name: 'app-v1.2.9',
              assets: [{
                name: matchedName,
                browser_download_url: `https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.2.9/${matchedName}`,
                size: goodBytes.length,
                digest: `sha256:${goodHash}`,
              }],
            }),
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => String(goodBytes.length) },
          body: makeStream(goodBytes),
        };
      },
    });
    await validCmds.app_update_check();
    const okDownload = await validCmds.app_update_download();
    assert.equal(okDownload.downloaded, true);
    assert.equal(openedPaths.length, 1);

    await fs.writeFile(String(okDownload.downloadedPath), badBytes);
    await assert.rejects(() => validCmds.app_update_install(), /SHA-256 校验失败/);
    assert.equal(openedPaths.length, 1);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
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
