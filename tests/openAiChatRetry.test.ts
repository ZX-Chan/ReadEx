import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  listOpenAiModels,
  openAiChat,
  parseRetryAfterMs,
  readOpenAiStreamResponse,
} = require('../electron/backend/utils.cjs');

test('parseRetryAfterMs parses numeric seconds, HTTP-date, past dates, caps at 8000ms, and rejects invalid values', () => {
  const fixedNow = Date.parse('2026-12-27T07:00:00.000Z');
  assert.equal(parseRetryAfterMs('2', fixedNow), 2000);
  assert.equal(parseRetryAfterMs('15', fixedNow), 8000);
  assert.equal(parseRetryAfterMs('0', fixedNow), 0);
  assert.equal(parseRetryAfterMs('Sun, 27 Dec 2026 07:00:03 GMT', fixedNow), 3000);
  assert.equal(parseRetryAfterMs('Sun, 27 Dec 2026 06:59:55 GMT', fixedNow), 0);
  assert.equal(parseRetryAfterMs('invalid-header', fixedNow), null);
  assert.equal(parseRetryAfterMs('', fixedNow), null);
});

test('openAiChat cancels 429 response body and returns payload after retry', async () => {
  let calls = 0;
  let cancelled = false;

  const data = await openAiChat(
    {
      baseUrl: 'https://mock.local/v1',
      apiKey: 'sk-test',
      model: 'gpt-test',
      apiMode: 'chat_completions',
    },
    [{ role: 'user', content: 'hi' }],
    {
      fetchImpl: async () => {
        calls += 1;
        if (calls === 1) {
          return {
            ok: false,
            status: 429,
            headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? '0' : null) },
            body: {
              cancel: async () => {
                cancelled = true;
              },
            },
            text: async () => 'rate limited',
          };
        }
        return {
          ok: true,
          status: 200,
          headers: { get: () => 'application/json' },
          text: async () => JSON.stringify({ choices: [{ message: { content: 'ok' } }] }),
        };
      },
    },
  );

  assert.equal(calls, 2);
  assert.equal(cancelled, true);
  assert.equal(data.choices[0].message.content, 'ok');
});

test('openAiChat aborts immediately during 429 backoff sleep', async () => {
  const controller = new AbortController();
  let cancelled = false;
  const startedAt = Date.now();

  const promise = openAiChat(
    {
      baseUrl: 'https://mock.local/v1',
      apiKey: 'sk-test',
      model: 'gpt-test',
      apiMode: 'chat_completions',
    },
    [{ role: 'user', content: 'hi' }],
    {
      signal: controller.signal,
      fetchImpl: async () => ({
        ok: false,
        status: 429,
        headers: { get: (name: string) => (name.toLowerCase() === 'retry-after' ? '8' : null) },
        body: {
          cancel: async () => {
            cancelled = true;
          },
        },
        text: async () => 'rate limited',
      }),
    },
  );

  setTimeout(() => controller.abort(), 30);

  await assert.rejects(() => promise, (err: Error) => err.name === 'AbortError');
  const elapsed = Date.now() - startedAt;
  assert.equal(cancelled, true);
  assert.ok(elapsed < 1000, `Expected quick abort (<1000ms), got ${elapsed}ms`);
});

test('readOpenAiStreamResponse times out cleanly on stalled stream and cancels reader', async () => {
  let cancelled = false;
  const stalledBody = new ReadableStream<Uint8Array>({
    start() {
      // Never enqueue bytes to simulate upstream stall
    },
    cancel() {
      cancelled = true;
    },
  });
  const response = new Response(stalledBody, {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });

  await assert.rejects(
    () => readOpenAiStreamResponse(response, { apiMode: 'chat_completions' }, { idleTimeoutMs: 50 }),
    /timed out/i,
  );
  assert.equal(cancelled, true);
});

test('openAiChat clears stream connect timeout once headers arrive and listOpenAiModels enforces timeout', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      setTimeout(() => {
        const chunk = JSON.stringify({ choices: [{ index: 0, delta: { content: 'hello' }, finish_reason: 'stop' }] });
        controller.enqueue(new TextEncoder().encode(`data: ${chunk}\n\ndata: [DONE]\n\n`));
        controller.close();
      }, 60);
    },
  });

  const streamRes = await openAiChat(
    {
      baseUrl: 'https://mock.local/v1',
      apiKey: 'sk-test',
      model: 'gpt-test',
      apiMode: 'chat_completions',
    },
    [{ role: 'user', content: 'hi' }],
    {
      stream: true,
      timeoutMs: 40,
      fetchImpl: async () => new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } }),
    },
  );
  const merged = await readOpenAiStreamResponse(streamRes, { apiMode: 'chat_completions' }, { idleTimeoutMs: 500 });
  assert.equal(merged.choices[0].message.content, 'hello');

  await assert.rejects(
    () =>
      listOpenAiModels(
        { baseUrl: 'https://mock.local/v1', apiKey: 'sk-test' },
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
