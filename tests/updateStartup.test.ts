import { strict as assert } from 'node:assert';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import test, { type TestContext } from 'node:test';

const require = createRequire(import.meta.url);
const { createUpdateCommands, cleanupPendingInstaller } = require('../electron/backend/updateCommands.cjs');
const hash = (body: string) => createHash('sha256').update(body).digest('hex');
const contents = 'test setup';
const digest = hash(contents);
const sums = (v: string) => digest + '  ReadEx-' + v + '-win-x64.exe\n' + digest + '  ReadEx-' + v + '-win-x64.msi\n';

async function fixture(t: TestContext, version = '1.5.1') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-update-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const app = { getPath: () => root, getVersion: () => version, isPackaged: true };
  const start = (fetchImpl: typeof fetch) => createUpdateCommands({ app, platform: 'win32', fetchImpl });
  async function cache(v: string, suffix: string, data = contents) {
    const dir = path.join(root, 'readex-updates', v + '-' + digest.slice(0, 16));
    await fs.mkdir(dir, { recursive: true });
    const name = path.join(dir, 'ReadEx-' + v + '-win-x64.' + suffix);
    await fs.writeFile(name, data);
    return name;
  }
  return { app, start, cache, root };
}

test('a normal packaged Windows startup checks a tiny public asset without a REST request', async t => {
  const { start } = await fixture(t);
  const calls: string[] = [];
  const cmd = start(async url => {
    calls.push(String(url));
    return new Response(sums('1.5.1'));
  });
  const result = await cmd.app_update_check();
  assert.equal(result.checkStatus, 'up-to-date');
  assert.deepEqual(calls, ['https://github.com/ZX-Chan/ReadEx/releases/latest/download/SHA256SUMS.txt']);
});

test('the Windows feed pins the version, shows the matching Markdown and verifies the installer', async t => {
  const { start } = await fixture(t);
  const calls: string[] = [];
  const cmd = start(async input => {
    const url = String(input);
    calls.push(url);
    if (url.endsWith('SHA256SUMS.txt')) return new Response(sums('1.5.2'));
    if (url.endsWith('release-notes.md')) return new Response('# ReadEx v{{VERSION}}\n\n- **Update**');
    if (url.endsWith('.exe')) return new Response(contents);
    throw Error('unexpected request');
  });
  const found = await cmd.app_update_check();
  assert.equal(found.latestVersion, '1.5.2');
  assert.equal(found.assetSha256, digest);
  assert.match(found.releaseNotes, /v1\.5\.2/);
  assert.equal(found.assetDownloadUrl, 'https://github.com/ZX-Chan/ReadEx/releases/download/app-v1.5.2/ReadEx-1.5.2-win-x64.exe');
  assert.equal(calls.length, 2);
  assert.equal((await cmd.app_update_download()).canInstall, true);
  assert.equal(calls.length, 3);
  assert.ok(calls.every(url => !url.includes('api.github.com')));
});

test('an ambiguous asset list and an unavailable file fall back without trusting a mismatched hash', async t => {
  const { start } = await fixture(t);
  for (const contents of [sums('1.6.0') + sums('1.7.0'), '<html>no</html>', '']) {
    const cmd = start(async url => String(url).includes('api.github.com')
      ? Response.json({ tag_name: 'app-v1.5.2' }) : new Response(contents));
    const found = await cmd.app_update_check();
    assert.equal(found.latestVersion, '1.5.2');
    assert.equal(found.canDownload, false);
  }
});

test('ordinary 403 is not a quota diagnosis and does not cause repeated requests', async t => {
  const { start } = await fixture(t);
  let attempts = 0;
  const cmd = start(async () => { attempts++; return new Response('Forbidden', { status: 403 }); });
  const found = await cmd.app_update_check();
  assert.match(found.error, /403/);
  assert.doesNotMatch(found.error, /频率|限流/);
  assert.equal(found.checkStatus, 'error');
  const before = attempts;
  await cmd.app_update_check();
  assert.equal(attempts, before);
});

test('GitHub quota and retry headers survive restart, rechecks and reconnects', async t => {
  const { start } = await fixture(t);
  const reset = Math.floor(Date.now() / 1000) + 2400;
  let count = 0;
  const request = async (url: RequestInfo | URL) => {
    count++;
    if (!String(url).includes('api.github.com')) return new Response(null, { status: 404 });
    return new Response('Forbidden', { status: 403, headers: {
      'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': String(reset), 'Retry-After': '600',
    } });
  };
  const cmd = start(request);
  const found = await cmd.app_update_check();
  assert.match(found.error, /限流|频率/);
  assert.equal(found.retryAtMs, reset * 1000);
  const before = count;
  assert.equal((await cmd.app_update_check()).retryAtMs, found.retryAtMs);
  assert.equal((await start(request).app_update_check()).retryAtMs, found.retryAtMs);
  assert.equal(count, before);
});

test('HTTP 429 Retry-After is observed even when a clock time was supplied', async t => {
  const { start } = await fixture(t);
  const later = new Date(Date.now() + 1000 * 300).toUTCString();
  const cmd = start(async () => new Response(null, { status: 429, headers: { 'Retry-After': later } }));
  const found = await cmd.app_update_check();
  assert.equal(found.retryAtMs, Date.parse(later));
});

test('upgrading cleans verified stale EXE, MSI and abandoned partials without a marker, never newer or replaced files', async t => {
  const { cache, app, root } = await fixture(t);
  const exe = await cache('1.5.0', 'exe');
  const msi = await cache('1.5.1', 'msi');
  const queued = await cache('1.6.0', 'exe');
  const replaced = await cache('1.4.9', 'exe', 'manual replacement');
  const unknown = await cache('1.5.1', 'txt');
  const active = await cache('1.6.0', 'exe.part-' + randomUUID());
  const partial = await cache('1.5.0', 'exe.part-' + randomUUID());
  await fs.utimes(partial, new Date(0), new Date(0));
  const manual = path.join(root, 'ReadEx-1.5.0-win-x64.exe');
  await fs.writeFile(manual, contents);
  await cleanupPendingInstaller(app);
  for (const name of [exe, msi, partial]) await assert.rejects(fs.access(name), { code: 'ENOENT' });
  for (const name of [queued, replaced, unknown, active, manual]) await fs.access(name);
});

test('a locked installer gets another attempt without requiring a second app launch', async t => {
  const { cache, app } = await fixture(t);
  const target = await cache('1.5.0', 'exe');
  const unlink = fs.unlink;
  let attempts = 0;
  t.mock.method(fs, 'unlink', async (file: string) => {
    if (file === target && !attempts++) throw Object.assign(new Error('busy'), { code: 'EBUSY' });
    return unlink(file);
  });
  await cleanupPendingInstaller(app, [5]);
  await assert.rejects(fs.access(target), { code: 'ENOENT' });
  assert.equal(attempts, 2);
});

test('a cancelled download removes partial bytes and does not start another attempt', async t => {
  const { start, root } = await fixture(t);
  let started!: () => void;
  const downloading = new Promise<void>(resolve => { started = resolve; });
  let count = 0;
  const cmd = start(async (url, options) => {
    if (String(url).endsWith('.txt')) return new Response(sums('1.6.0'));
    if (String(url).endsWith('.md')) return new Response('');
    if (String(url).includes('api.github.com')) return Response.json({ tag_name: 'app-v1.6.0',
      assets: [{name: 'ReadEx-1.6.0-win-x64.exe', digest, browser_download_url: 'https://github.com/download.exe'}] });
    count++;
    return new Response(new ReadableStream({start(controller) {
      controller.enqueue(new Uint8Array([1, 2]));
      options?.signal?.addEventListener('abort', () => controller.error(new Error('cancelled')));
      started();
    }}));
  });
  assert.equal(typeof cmd.app_update_cancel_download, 'function');
  await cmd.app_update_check();
  const pending = cmd.app_update_download();
  await downloading;
  await cmd.app_update_cancel_download();
  const idle = await pending;
  assert.equal(idle.downloaded, false);
  assert.equal(idle.downloading, false);
  assert.equal(idle.error, '');
  assert.equal(idle.canDownload, true);
  assert.equal(count, 1);
  assert.ok(!(await fs.readdir(root, { recursive: true })).some(s => s.includes('.part-')));
});
