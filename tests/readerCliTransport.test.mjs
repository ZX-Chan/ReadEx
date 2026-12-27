// No executable, credentials or network access are needed. Exercise the same
// NDJSON/JSON-RPC boundaries used by the Electron command handlers.
import { test, after, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { setImmediate as tick } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const children = [];
let respond;
let nextThread = 0;
const spawn = mock.method(require('node:child_process'), 'spawn', (_file, args) => {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
    args, messages: [], killed: false,
    kill() {
      if (this.killed) return;
      this.killed = true;
      this.emit('close', null, 'SIGTERM');
    },
    send(value) { this.stdout.write(JSON.stringify(value) + '\n'); },
  });
  children.push(child);
  child.stdin.on('data', bytes => {
    for (const line of String(bytes).trim().split('\n')) {
      const message = JSON.parse(line);
      child.messages.push(message);
      const { method, id } = message;
      queueMicrotask(() => {
        if (child.killed || respond?.(child, message)) return;
        if (id == null || !method) return;
        const result = method === 'thread/start' ? { thread: { id: 'thread-' + ++nextThread } } :
          method === 'turn/start' ? { turn: { id: 'turn-' + id } } : {};
        child.send({ id, result });
      });
    }
  });
  return child;
});
const cli = require('../electron/backend/localCliRunner.cjs');
const { createAiCommands } = require('../electron/backend/aiCommands.cjs');
const commands = createAiCommands({ ragStore: {} });
const options = cliKind => ({ apiMode: 'local_cli', cliKind, model: 'mock', cliPath: process.execPath, prewarmCli: false });
const messages = [{ id: 'one', role: 'user', content: 'first question' }];
const rpc = method => children.flatMap(child => child.messages.filter(item => item.method === method));
const qa = { sessionKey: 'p1', documentQa: true, messageCount: 1, messageId: 'one' };
const follow = { ...qa, incrementalMessages: [{ role: 'user', content: 'follow up' }], messageId: 'two', previousId: 'one', messageCount: 3 };

afterEach(() => {
  cli.disposeStandbyWorkers();
  children.length = 0;
  respond = undefined;
});
after(() => spawn.mock.restore());

function finishCodex(child, request, text = 'OK') {
  const threadId = request.params.threadId;
  child.send({ id: request.id, result: { turn: { id: 't' } } });
  const send = (method, params) => child.send({ method, params: { threadId, ...params } });
  send('item/agentMessage/delta', { delta: text });
  send('thread/tokenUsage/updated', { tokenUsage: { last: { inputTokens: 34, outputTokens: 4, cachedInputTokens: 20 } } });
  send('turn/completed', { turn: { id: 't', status: 'completed' } });
  return true;
}

function finishAgy(child, text = 'OK') {
  child.send({ event: 'step_update', step_update: { step_type: 'agent_response', text_delta: text } });
  child.send({ event: 'result', result: { status: 'SUCCESS', response: text, usage: {
    input_tokens: 22, output_tokens: 4, cache_read_tokens: 8,
  } } });
  return true;
}

test('prewarm never submits a question, reuses a single isolated thread, and passes actual usage', async () => {
  const config = options('codex');
  cli.prewarmLocalCli(config);
  cli.prewarmLocalCli(config);
  await tick();
  assert.equal(children.length, 1);
  assert.equal(rpc('turn/start').length, 0);
  const starts = rpc('thread/start');
  assert.equal(starts.length, 1);
  const params = starts[0].params;
  assert.equal(params.sandbox, 'read-only');
  assert.equal(params.ephemeral, true);
  assert.equal(params.approvalPolicy, 'never');
  assert.equal(params.isolatedDynamicTools, true);
  assert.deepEqual(params.environments, []);
  assert.deepEqual(params.dynamicTools, []);
  respond = (child, req) => req.method === 'turn/start' && finishCodex(child, req);
  const usage = [], deltas = [];
  await cli.runLocalCliChat(config, messages, { ...qa, onDelta: t => deltas.push(t), onUsage: u => usage.push(u) });
  assert.deepEqual(deltas, ['OK']);
  assert.deepEqual(usage, [{ input: 34, output: 4, cached: 20 }]);
  await cli.runLocalCliChat(config, messages, follow);
  assert.equal(rpc('thread/start').length, 1);
  assert.equal(rpc('turn/start').at(-1).params.input[0].text, '### USER\nfollow up');
  await cli.runLocalCliChat(config, messages, { ...follow, messageCount: 5, previousId: 'changed' });
  assert.equal(rpc('thread/start').length, 2);
  assert.equal(rpc('thread/unsubscribe').length, 1);
  assert.match(rpc('turn/start').at(-1).params.input[0].text, /first question/);
});

test('older thread protocol falls back only before turn submission', async () => {
  respond = (child, req) => {
    if (req.method === 'thread/start' && req.params.isolatedDynamicTools) {
      child.send({ id: req.id, error: { code: -32602, message: 'unknown field isolatedDynamicTools' } });
      return true;
    }
    return req.method === 'turn/start' && finishCodex(child, req);
  };
  await cli.runLocalCliChat(options('codex'), messages, qa);
  assert.equal(rpc('thread/start').length, 2);
  assert.equal(rpc('turn/start').length, 1);
  assert.equal(children.length, 1);
});

test('Codex sends selected image bytes once in an image input, never as prompt text', async () => {
  const image = { name: 'p.3.png', kind: 'screenshot', pdfLocation: { pageNumber: 3 }, dataUrl: 'data:image/png;base64,QUJDRA==' };
  const input = [{ ...messages[0], attachments: [image] }];
  respond = (child, req) => req.method === 'turn/start' && finishCodex(child, req);
  await cli.runLocalCliChat(options('codex'), input, qa);
  const payload = rpc('turn/start')[0].params.input;
  assert.equal(payload.length, 2);
  assert.match(payload[0].text, /# Page 3/);
  assert.equal(payload[0].text.includes('base64'), false);
  assert.deepEqual(payload[1], { type: 'image', url: image.dataUrl });
  await assert.rejects(cli.runLocalCliChat(options('agy'), input, qa), /图片/);
  assert.equal(children.length, 1);
});

test('agy keeps an empty standby and reuses prompts only for consecutive turns', async () => {
  const config = options('agy');
  cli.prewarmLocalCli(config);
  cli.prewarmLocalCli(config);
  assert.equal(children.length, 1);
  assert.ok(children[0].args.includes('--sandbox'));
  assert.deepEqual(children[0].messages, []);
  respond = (child, req) => req.event === 'user' && finishAgy(child);
  const usage = [];
  await cli.runLocalCliChat(config, messages, { ...qa, onUsage: u => usage.push(u) });
  await cli.runLocalCliChat(config, messages, follow);
  assert.equal(children.length, 1);
  assert.equal(children[0].messages.at(-1).message.content, '### USER\nfollow up');
  assert.deepEqual(usage, [{ input: 22, output: 4, cached: 8 }]);
  await cli.runLocalCliChat(config, messages, { ...follow, previousId: 'changed', messageCount: 5 });
  assert.equal(children.length, 2);
  assert.equal(children[0].killed, true);
  assert.match(children[1].messages[0].message.content, /first question/);
});

for (const kind of ['codex', 'agy']) {
  test(kind + ' never resubmits on a provider error, even before the first token', async () => {
    respond = (child, req) => {
      if (req.event === 'user') {
        child.send({ event: 'result', result: { status: 'ERROR', error: 'quota exceeded' } });
      } else if (req.method === 'turn/start') {
        child.send({ id: req.id, error: { message: 'quota exceeded' } });
      } else return false;
      return true;
    };
    await assert.rejects(cli.runLocalCliChat(options(kind), messages, qa), /quota exceeded/);
    assert.equal(children.length, 1);
    assert.equal(children[0].messages.filter(m => m.method === 'turn/start' || m.event === 'user').length, 1);
  });

  test(kind + ' aborts active requests and drops late output', async () => {
    const events = [];
    const sender = Object.assign(new EventEmitter(), { send: (_channel, _name, data) => events.push(data) });
    const requestId = 'test-' + kind;
    const call = commands.ask_document_openai_compatible_stream({
      requestId, options: { ...options(kind), messages },
    }, { sender });
    await tick();
    const child = children[0];
    assert.ok(child.messages.find(m => m.method === 'turn/start' || m.event === 'user'));
    await commands.cancel_document_qa_stream({ requestId });
    await call;
    if (kind === 'codex') {
      assert.equal(rpc('turn/interrupt').length, 1);
      finishCodex(child, rpc('turn/start')[0], 'late');
    } else {
      assert.equal(child.killed, true);
      finishAgy(child, 'late');
    }
    assert.equal(children.length, 1);
    assert.deepEqual(events.map(e => e.kind), ['aborted']);
    assert.equal(sender.listenerCount('destroyed'), 0);
  });

  test(kind + ' isolates overlapping prompts, including two in the same conversation', async () => {
    respond = (_, req) => req.method === 'turn/start';
    const first = cli.runLocalCliChat(options(kind), messages, qa);
    const second = cli.runLocalCliChat(options(kind), messages, qa);
    await tick();
    if (kind === 'codex') {
      const starts = rpc('turn/start');
      assert.equal(starts.length, 2);
      assert.notEqual(starts[0].params.threadId, starts[1].params.threadId);
      finishCodex(children[0], starts[1], 'second');
      finishCodex(children[0], starts[0], 'first');
    } else {
      assert.equal(children.length, 2);
      assert.ok(children.every(child => !child.killed));
      finishAgy(children[1], 'second');
      finishAgy(children[0], 'first');
    }
    assert.equal((await first).text, 'first');
    assert.equal((await second).text, 'second');
  });
}

test('cancel before thread/start resolves releases it without asking the model', async () => {
  const controller = new AbortController();
  respond = (_, req) => req.method === 'thread/start';
  const task = cli.runLocalCliChat(options('codex'), messages, { ...qa, signal: controller.signal });
  await tick();
  controller.abort();
  await assert.rejects(task, { name: 'AbortError' });
  children[0].send({ id: rpc('thread/start')[0].id, result: { thread: { id: 'late' } } });
  await tick();
  assert.equal(rpc('turn/start').length, 0);
  assert.equal(rpc('thread/unsubscribe')[0].params.threadId, 'late');
});

test('Hey cancellation interrupts the non-streaming CLI and removes IPC listeners', async () => {
  const sender = new EventEmitter();
  const requestId = 'lookup';
  const call = commands.ask_document_openai_compatible({
    requestId, options: { ...options('codex'), purpose: 'library-search', messages },
  }, { sender });
  await tick();
  const input = rpc('turn/start')[0].params.input[0].text;
  assert.match(input, /JSON object/);
  assert.doesNotMatch(input, /source anchor/);
  assert.match(input, /needFullTextPaperIds/);
  await commands.cancel_document_qa_stream({ requestId });
  await assert.rejects(call, { name: 'AbortError' });
  assert.equal(rpc('turn/interrupt').length, 1);
  assert.equal(sender.listenerCount('destroyed'), 0);
});

test('stop before turn id arrives sends interrupt before unsubscribe', async () => {
  const controller = new AbortController();
  respond = (_, req) => req.method === 'turn/start';
  const pending = cli.runLocalCliChat(options('codex'), messages, { ...qa, signal: controller.signal });
  await tick();
  const start = rpc('turn/start')[0];
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(rpc('thread/unsubscribe').length, 0);
  children[0].send({ id: start.id, result: { turn: { id: 'delayed' } } });
  await tick();
  assert.deepEqual(children[0].messages.slice(-2).map(m => m.method), ['turn/interrupt', 'thread/unsubscribe']);
  assert.equal(rpc('turn/interrupt')[0].params.turnId, 'delayed');
});

test('a dropped connection after dispatch cannot trigger a one-shot retry', async () => {
  respond = (child, req) => {
    if (req.method !== 'turn/start') return false;
    child.stderr.write('unrecognized subcommand in a tool\n');
    child.kill();
    return true;
  };
  await assert.rejects(cli.runLocalCliChat(options('codex'), messages, qa), /disconnected/);
  assert.equal(children.length, 1);
  assert.equal(rpc('turn/start').length, 1);
});

test('an agy turn with a custom executable does not launch an extra standby', async () => {
  respond = (child, req) => req.event === 'user' && finishAgy(child);
  await cli.runLocalCliChat({ ...options('agy'), prewarmCli: true }, messages, qa);
  assert.equal(children.length, 1);
});

test('margin notes, graph JSON, literature synthesis and attachments never inherit PDF anchors', async () => {
  respond = (child, req) => req.method === 'turn/start' && finishCodex(child, req);
  const prompt = async (purpose, documentText = '# Page 2\\nOriginal words here') => {
    await commands.ask_document_openai_compatible({
      options: { ...options('codex'), messages, purpose, documentText },
    });
    return rpc('turn/start').at(-1).params.input[0].text;
  };
  assert.match(await prompt(undefined), /\[\[p\.N\|exact quote\]\]/);
  for (const purpose of ['margin-note', 'matrix', 'library-search', 'related-work']) {
    assert.doesNotMatch(await prompt(purpose), /\[\[p\./);
  }
  assert.match(await prompt(undefined, ''), /attachment names/);
});

test('image turns never leave an unseen original in the next text-only preview', async () => {
  respond = (child, req) => req.method === 'turn/start' && finishCodex(child, req);
  const options1 = { ...options('codex'), conversationId: 'paper', documentText: 'same context' };
  const image = { kind: 'screenshot', dataUrl: 'data:image/png;base64,QUJDRA==' };
  await commands.ask_document_openai_compatible({options: {
    ...options1, messages: [{ ...messages[0], attachments: [image] }],
  }});
  await commands.ask_document_openai_compatible({options: {
    ...options1, messages: [messages[0], {role:'assistant', content:'OK'}, {role:'user', id:'two', content:'follow up'}],
  }});
  assert.equal(rpc('thread/start').length, 2);
  assert.equal(rpc('turn/start')[1].params.input.length, 1);
});

test('automatic warm-up skips custom executables and API presets', async () => {
  await commands.prewarm_reader_cli({ options: options('codex') });
  await commands.prewarm_reader_cli({ options: options('agy') });
  await commands.prewarm_reader_cli({ options: { ...options('agy'), cliPath: '', prewarmCli: false } });
  await commands.prewarm_reader_cli({ options: { apiMode: 'chat-completions', cliKind: 'codex' } });
  assert.equal(children.length, 0);
});
