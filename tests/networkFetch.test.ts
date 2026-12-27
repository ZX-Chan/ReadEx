import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  appFetch,
  applyAppProxySettings,
  normalizeProxyUrl,
  resolveAppFetch,
} = require('../electron/backend/networkFetch.cjs');

test('normalizeProxyUrl normalizes bare ports, host:port, and explicit URLs', () => {
  assert.equal(normalizeProxyUrl('7890'), 'http://127.0.0.1:7890');
  assert.equal(normalizeProxyUrl(':7897'), 'http://127.0.0.1:7897');
  assert.equal(normalizeProxyUrl('127.0.0.1:10808'), 'http://127.0.0.1:10808');
  assert.equal(normalizeProxyUrl('socks5://127.0.0.1:7891'), 'socks5://127.0.0.1:7891');
  assert.equal(normalizeProxyUrl('http://proxy.local:8080'), 'http://proxy.local:8080');
  assert.equal(normalizeProxyUrl('99999'), '');
  assert.equal(normalizeProxyUrl('0'), '');
  assert.equal(normalizeProxyUrl('   '), '');
});

test('applyAppProxySettings configures and clears session proxy and env variables', async () => {
  const calls: Array<Record<string, unknown>> = [];
  const fakeSession = {
    setProxy: async (opts: Record<string, unknown>) => {
      calls.push(opts);
    },
  };
  const fakeEnv: Record<string, string | undefined> = {};

  const enabled = await applyAppProxySettings('7890', { session: fakeSession, env: fakeEnv });
  assert.deepEqual(enabled, { ok: true, proxyUrl: 'http://127.0.0.1:7890' });
  assert.deepEqual(calls[0], {
    proxyRules: 'http://127.0.0.1:7890',
    proxyBypassRules: 'localhost,127.0.0.1,<local>',
  });
  assert.equal(fakeEnv.HTTP_PROXY, 'http://127.0.0.1:7890');
  assert.equal(fakeEnv.HTTPS_PROXY, 'http://127.0.0.1:7890');
  assert.equal(fakeEnv.ALL_PROXY, 'http://127.0.0.1:7890');
  assert.equal(fakeEnv.NO_PROXY, 'localhost,127.0.0.1');

  const cleared = await applyAppProxySettings('', { session: fakeSession, env: fakeEnv });
  assert.deepEqual(cleared, { ok: true, proxyUrl: '' });
  assert.deepEqual(calls[1], { mode: 'system' });
});

test('resolveAppFetch prefers electron.net.fetch when ready and honors overrides', async () => {
  const calls: string[] = [];
  const customFetch = async (url: string) => {
    calls.push(`custom:${url}`);
    return new Response('custom');
  };
  const electronFetch = async (url: string) => {
    calls.push(`electron:${url}`);
    return new Response('electron');
  };

  const pickedCustom = resolveAppFetch(customFetch, {
    app: { isReady: () => true },
    net: { fetch: electronFetch },
  });
  await pickedCustom('https://example.test/a');

  const pickedElectron = resolveAppFetch(undefined, {
    app: { isReady: () => true },
    net: { fetch: electronFetch },
  });
  await pickedElectron('https://example.test/b');

  const pickedFallback = resolveAppFetch(undefined, {
    app: { isReady: () => false },
    net: { fetch: electronFetch },
  });
  assert.equal(pickedFallback, globalThis.fetch);

  assert.deepEqual(calls, ['custom:https://example.test/a', 'electron:https://example.test/b']);
});

test('appFetch enforces timeoutMs via AbortSignal', async () => {
  await assert.rejects(
    () =>
      appFetch(
        'https://mock.local/slow',
        {},
        {
          timeoutMs: 30,
          fetchImpl: (_url: string, init: RequestInit) =>
            new Promise((_resolve, reject) => {
              init.signal?.addEventListener(
                'abort',
                () => {
                  const err = new Error('aborted');
                  err.name = 'TimeoutError';
                  reject(err);
                },
                { once: true },
              );
            }),
        },
      ),
    (err: Error) => err.name === 'TimeoutError' || err.name === 'AbortError',
  );
});
