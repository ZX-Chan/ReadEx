import assert from 'node:assert/strict';
import test from 'node:test';
import { createSummaryJobs, summaryCacheKey } from '../src/services/summaryJobs.ts';

const request = {
  baseUrl: 'local', apiKey: 'never stored', model: 'study', title: 'Title',
  outputLanguage: 'zh', temperature: 0.2, blocks: [], documentText: 'First page\n\nSecond page',
};
const job = { documentId: '/paper.pdf', promptVersion: 'v1', presetId: 'local-preset' };

test('an overview in the reader and in the library shares one request, including a late cache writer', async () => {
  let count = 0;
  let now = 100;
  const run = createSummaryJobs(async () => ++count, () => now);
  const first = run(request, job);
  const second = run({ ...request }, job);
  const manualWhileRunning = run(request, { ...job, force: true });
  assert.deepEqual(await Promise.all([first, second, manualWhileRunning]), [1, 1, 1]);
  assert.equal(await run(request, job), 1);
  assert.equal(await run(request, { ...job, force: true }), 2);
  now += 60_000;
  assert.equal(await run(request, job), 3);
});

test('paper version, document, generation settings, language, prompt and account isolate work', async () => {
  let count = 0;
  const run = createSummaryJobs(async () => ++count);
  const results = await Promise.all([
    run(request, job),
    run({ ...request, documentText: 'First page\n\nSecond edit' }, job),
    run({ ...request, outputLanguage: 'en' }, job),
    run({ ...request, model: 'another' }, job),
    run({ ...request, reasoningEffort: 'high' }, job),
    run({ ...request, temperature: 1 }, job),
    run(request, { ...job, promptVersion: 'v2' }),
    run(request, { ...job, documentId: 'other' }),
    run(request, { ...job, presetId: 'second' }),
  ]);
  assert.equal(new Set(results).size, results.length);
});

test('a failed shared job is immediately retryable', async () => {
  let attempts = 0;
  const run = createSummaryJobs(async () => {
    if (++attempts === 1) throw Error('offline');
    return 'ok';
  });
  await assert.rejects(Promise.all([run(request, job), run(request, job)]), /offline/);
  assert.equal(attempts, 1);
  assert.equal(await run(request, job), 'ok');
});

test('reader and batch can reuse a verified overview after a renderer reload without storing text or API keys', async () => {
  const key = await summaryCacheKey(request, job);
  assert.match(key, /^summary-v2-[a-f0-9]{64}$/);
  assert.equal(await summaryCacheKey({ ...request, apiKey: 'rotated' }, { ...job, force: true }), key);
  for (const change of [
    { documentText: 'First page\n\nSecond edit' }, { outputLanguage: 'en' }, { model: 'new model' },
    { baseUrl: 'other endpoint' }, { reasoningEffort: 'high' as const }, { temperature: 0.8 },
  ]) assert.notEqual(await summaryCacheKey({ ...request, ...change }, job), key);
  for (const change of [{ promptVersion: 'v2' }, { presetId: 'another' }, { documentId: 'other' }]) {
    assert.notEqual(await summaryCacheKey(request, { ...job, ...change }), key);
  }
});
