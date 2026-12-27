import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { createAiCommands } = createRequire(import.meta.url)('../electron/backend/aiCommands.cjs');

const events = chunks => {
  const text = [...chunks.map(chunk => 'data: ' + JSON.stringify(chunk)), 'data: [DONE]'].join('\r\n\r\n') + '\r\n\r\n';
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 5) controller.enqueue(bytes.subarray(i, i + 5));
      controller.close();
    },
  }), { headers: { 'content-type': 'text/event-stream' } });
};

async function runTest(t, fetchResult, overrides = {}) {
  const api = createAiCommands({ ragStore: null });
  const recorded = [];
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    recorded.push({ url, body: JSON.parse(init.body) });
    return fetchResult(api, init.signal);
  });
  const options = {
    baseUrl: 'https://example.invalid/v1', apiKey: 'fake', model: 'test', apiMode: 'chat_completions',
    title: 'Test', documentText: '# Page 2\nExample text',
    messages: [{ role: 'user', content: 'What is the key claim?' }],
    ...overrides,
  };
  await api.ask_document_openai_compatible_stream({ requestId: 'test', options }, {
    sender: { send: (channel, name, event) => {
      assert.equal(channel, 'paperquay:event');
      assert.equal(name, 'paperquay://qa-stream');
      assert.equal(event.requestId, 'test');
      sent.push(event);
    } },
  });
  assert.equal(recorded.length, 1, 'one completion, including when a provider omits usage');
  return { sent, ...recorded[0] };
}

test('Buddy handles fragmented UTF-8, reasoning and usage-only final chunks', async t => {
  const { sent, body } = await runTest(t, () => events([
    { choices: [{ delta: { reasoning_content: 'internal' } }] },
    { choices: [{ delta: { content: '结果' } }] },
    { choices: [{ delta: { content: '。' } }] },
    { choices: [], usage: { prompt_tokens: 389, completion_tokens: 19, prompt_tokens_details: { cached_tokens: 200 } } },
  ]));
  assert.deepEqual(sent.map(e => e.kind), ['reasoning_delta', 'delta', 'delta', 'usage', 'done']);
  assert.equal(sent.filter(e => e.kind === 'delta').map(e => e.text).join(''), '结果。');
  assert.deepEqual(sent[3].usage, { input: 389, output: 19, cached: 200 });
  assert.match(body.messages[1].content, /# Page 2/);
  assert.equal(body.stream, true);
});

test('Responses mode forwards actual usage and counts no duplicate text', async t => {
  const { sent, url } = await runTest(t, () => events([
    { type: 'response.output_text.delta', delta: 'One.' },
    { type: 'response.output_text.done', text: 'One.' },
    { type: 'response.completed', response: { usage: {
      input_tokens: 90, output_tokens: 20, input_tokens_details: { cached_tokens: 0 },
    } } },
  ]), { apiMode: 'responses' });
  assert.match(url, /\/responses$/);
  assert.deepEqual(sent.map(e => e.kind), ['delta', 'usage', 'done']);
  assert.deepEqual(sent[1].usage, { input: 90, output: 20, cached: 0 });
});

test('missing or malformed usage never creates a fictitious token count', async t => {
  const { sent } = await runTest(t, () => events([
    { choices: [{ delta: { content: 'hello' } }] },
    { choices: [], usage: { prompt_tokens: -9, completion_tokens: 'unavailable' } },
  ]));
  assert.deepEqual(sent.map(e => e.kind), ['delta', 'done']);
});

test('a cancelled request emits one terminal event and no second completion', async t => {
  const { sent } = await runTest(t, async (api, signal) => {
    await api.cancel_document_qa_stream({ requestId: 'test' });
    assert.ok(signal.aborted);
    throw signal.reason;
  });
  assert.deepEqual(sent.map(e => e.kind), ['aborted']);
});

test('an SSE error during an answer reaches the UI without a synthetic done or retry', async t => {
  const { sent } = await runTest(t, () => events([
    { choices: [{ delta: { content: 'partial' } }] },
    { error: { message: 'invalid quota configuration' } },
  ]));
  assert.deepEqual(sent.map(e => e.kind), ['delta', 'error']);
  assert.match(sent[1].error, /invalid quota/);
});

test('a final response without deltas still delivers its answer exactly once', async t => {
  const { sent } = await runTest(t, () => events([
    { type: 'response.completed', response: {
      output: [{ type: 'message', content: [{ type: 'output_text', text: 'A complete answer' }] }],
    } },
  ]), { apiMode: 'responses' });
  assert.deepEqual(sent.map(e => e.kind), ['delta', 'done']);
  assert.equal(sent[0].text, 'A complete answer');
});

test('a failed Responses event terminates with the provider error', async t => {
  const { sent } = await runTest(t, () => events([
    { type: 'response.failed', response: { error: { message: 'invalid input image' } } },
  ]), { apiMode: 'responses' });
  assert.deepEqual(sent.map(e => e.kind), ['error']);
  assert.match(sent[0].error, /invalid input image/);
});

test('an attachment-only request omits the paper and an empty context message', async t => {
  const { body } = await runTest(t, () => events([
    { choices: [{ delta: { content: 'OK' } }] },
  ]), { title: '', documentText: '' });
  assert.deepEqual(body.messages.map(message => message.role), ['system', 'user']);
  assert.equal(body.messages[1].content, 'What is the key claim?');
});

test('destroying a reader window cancels work and sends no stale events', async t => {
  const { EventEmitter } = await import('node:events');
  const api = createAiCommands({ ragStore: null });
  const sender = new EventEmitter();
  let destroyed = false;
  sender.isDestroyed = () => destroyed;
  const sent = [];
  sender.send = (...args) => sent.push(args);
  let aborted = false;
  t.mock.method(globalThis, 'fetch', async (_url, init) => {
    destroyed = true;
    sender.emit('destroyed');
    aborted = init.signal.aborted;
    throw init.signal.reason;
  });
  await api.ask_document_openai_compatible_stream({
    requestId: 'gone',
    options: { baseUrl: 'https://example.invalid/v1', apiKey: 'fake', model: 'test', messages: [] },
  }, { sender });
  assert.equal(aborted, true);
  assert.equal(sender.listenerCount('destroyed'), 0);
  assert.deepEqual(sent, []);
});
