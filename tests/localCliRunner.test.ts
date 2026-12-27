import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  detectLocalCliTools,
  isLocalCliOptions,
  messagesToCliPrompt,
  normalizeCliKind,
} = require('../electron/backend/localCliRunner.cjs');

test('localCliRunner helpers detect tools, normalize kinds, and flatten messages with attachments', () => {
  assert.equal(isLocalCliOptions({ apiMode: 'local_cli' }), true);
  assert.equal(isLocalCliOptions({ apiMode: 'chat_completions' }), false);

  assert.equal(normalizeCliKind('claude'), 'claude');
  assert.equal(normalizeCliKind('codex'), 'codex');
  assert.equal(normalizeCliKind('pi'), 'pi');
  assert.equal(normalizeCliKind('opencode'), 'opencode');
  assert.equal(normalizeCliKind('hermes'), 'hermes');
  assert.equal(normalizeCliKind('unknown'), 'agy');

  const prompt = messagesToCliPrompt([
    { role: 'system', content: 'Be concise.' },
    {
      role: 'user',
      content: 'Summarize this quote.',
      attachments: [{ kind: 'quote', title: 'p.3', textContent: 'Speculative decoding speeds up inference.' }],
    },
  ]);
  assert.match(prompt, /### SYSTEM\nBe concise\./);
  assert.match(prompt, /\[Attachment: p\.3\]\nSpeculative decoding speeds up inference\./);

  const tools = detectLocalCliTools();
  assert.deepEqual(
    tools.map((item) => item.kind),
    ['agy', 'claude', 'codex', 'pi', 'opencode', 'hermes'],
  );
  assert.equal(tools.every((item) => typeof item.available === 'boolean' && typeof item.path === 'string'), true);
});

test('listLocalCliModels reads Codex models from CODEX_HOME cache and config.toml without throwing', async () => {
  const { mkdtempSync, rmSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const { listLocalCliModels } = require('../electron/backend/localCliRunner.cjs');

  const tempCodexHome = mkdtempSync(path.join(tmpdir(), 'paperquay-codex-home-'));
  const fakeCodexBin = path.join(tempCodexHome, 'codex.cmd');
  writeFileSync(fakeCodexBin, '@echo off\r\n');
  writeFileSync(path.join(tempCodexHome, 'config.toml'), 'model = "gpt-5.4"\n');
  writeFileSync(
    path.join(tempCodexHome, 'models_cache.json'),
    JSON.stringify({
      models: [
        { slug: 'gpt-5.3-codex', display_name: 'GPT-5.3 Codex', visibility: 'list' },
        { slug: 'hidden-internal', display_name: 'Hidden', visibility: 'hide' },
      ],
    }),
  );

  const prevCodexHome = process.env.CODEX_HOME;
  process.env.CODEX_HOME = tempCodexHome;
  try {
    const result = await listLocalCliModels({ cliKind: 'codex', cliPath: fakeCodexBin });
    assert.deepEqual(
      result.models.map((item: { id: string }) => item.id),
      ['gpt-5.4', 'gpt-5.3-codex'],
    );
  } finally {
    if (prevCodexHome === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prevCodexHome;
    rmSync(tempCodexHome, { recursive: true, force: true });
  }
});

test('modelHasBuiltInEffort detects built-in reasoning tiers and buildCodexExecArgs adds lightweight flags', () => {
  const { buildCodexExecArgs, modelHasBuiltInEffort } = require('../electron/backend/localCliRunner.cjs');

  assert.equal(modelHasBuiltInEffort('gemini-4-neon-high'), true);
  assert.equal(modelHasBuiltInEffort('claude-sonnet-4-5-thinking (Low)'), true);
  assert.equal(modelHasBuiltInEffort('gemini-3-flash'), false);
  assert.equal(modelHasBuiltInEffort('gpt-5.4'), false);

  const testArgs = buildCodexExecArgs('gpt-5.4', 'high', true);
  assert.ok(testArgs.includes('--ephemeral'));
  assert.ok(testArgs.includes('--no-read-memories'));
  assert.ok(testArgs.includes('--no-subagents'));
  assert.ok(testArgs.includes('--verbosity'));
  assert.equal(testArgs[testArgs.indexOf('--effort') + 1], 'low');

  const normalArgs = buildCodexExecArgs('gpt-5.4', 'high', false);
  assert.equal(normalArgs[normalArgs.indexOf('--effort') + 1], 'high');
  assert.equal(normalArgs.includes('--verbosity'), false);
});

test('Windows cmd shim helpers detect shims, route agy prompts to files, and escape cmd metacharacters', () => {
  const {
    buildWindowsCmdCommandLine,
    escapeWindowsCmdArg,
    isWindowsCmdShim,
    shouldUseAgyPromptFile,
  } = require('../electron/backend/localCliRunner.cjs');

  assert.equal(isWindowsCmdShim('C:\\npm\\codex.cmd', 'win32'), true);
  assert.equal(isWindowsCmdShim('C:\\npm\\codex.BAT', 'win32'), true);
  assert.equal(isWindowsCmdShim('C:\\npm\\codex.exe', 'win32'), false);
  assert.equal(isWindowsCmdShim('/usr/local/bin/codex.cmd', 'linux'), false);

  assert.equal(shouldUseAgyPromptFile('hello', 'C:\\npm\\agy.cmd', 'win32'), true);
  assert.equal(shouldUseAgyPromptFile('line1\nline2', 'C:\\bin\\agy.exe', 'win32'), true);
  assert.equal(shouldUseAgyPromptFile('short prompt', '/usr/local/bin/agy', 'linux'), false);

  const escaped = escapeWindowsCmdArg('a&b|c<d>e(f)^g%h!i\\');
  assert.equal(escaped, '^"a^&b^|c^<d^>e^(f^)^^g^%h^!i\\\\^"');

  assert.throws(() => escapeWindowsCmdArg('bad"quote'), /disallowed/);
  assert.throws(() => escapeWindowsCmdArg('bad\nnewline'), /disallowed/);
  assert.throws(() => escapeWindowsCmdArg('bad\rreturn'), /disallowed/);
  assert.throws(() => escapeWindowsCmdArg('bad\0nul'), /disallowed/);

  const cmdLine = buildWindowsCmdCommandLine('C:\\Program Files (x86)\\cli\\codex.cmd', ['--model', 'gpt&calc']);
  assert.equal(cmdLine, '""C:\\Program Files (x86)\\cli\\codex.cmd" ^"--model^" ^"gpt^&calc^""');
  assert.throws(() => buildWindowsCmdCommandLine('C:\\bad&path\\codex.cmd', []), /disallowed/);
});
