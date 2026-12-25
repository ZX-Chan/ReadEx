import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

const require = createRequire(import.meta.url);
const {
  applyReasoningToChatBody,
  extractCodexModelReasoningMeta,
  extractOpenAiModelReasoningMeta,
  inferModelReasoningCapability,
  resolveCliReasoningEffort,
} = require('../electron/backend/reasoningAdapter.cjs');
const {
  buildChatRequestBody,
  buildResponsesRequestBody,
} = require('../electron/backend/utils.cjs');
const { listLocalCliModels } = require('../electron/backend/localCliRunner.cjs');

test('extractOpenAiModelReasoningMeta detects OpenRouter supported_parameters and explicit levels', () => {
  assert.deepEqual(
    extractOpenAiModelReasoningMeta({
      id: 'openai/gpt-5',
      supported_parameters: ['temperature', 'reasoning', 'include_reasoning'],
    }),
    { supportsReasoning: true },
  );

  assert.deepEqual(
    extractOpenAiModelReasoningMeta({
      id: 'openai/gpt-4o-mini',
      supported_parameters: ['temperature', 'top_p'],
    }),
    { supportsReasoning: false },
  );

  assert.deepEqual(
    extractOpenAiModelReasoningMeta({
      id: 'custom-model',
      supported_reasoning_levels: ['low', 'medium', 'high'],
    }),
    {
      supportsReasoning: true,
      supportedEfforts: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
    },
  );

  assert.equal(extractOpenAiModelReasoningMeta({ id: 'plain-model' }), undefined);
});

test('extractCodexModelReasoningMeta parses both object and string supported_reasoning_levels', () => {
  assert.deepEqual(
    extractCodexModelReasoningMeta({
      slug: 'gpt-5.4',
      supported_reasoning_levels: [
        { effort: 'low', description: 'Fast' },
        { effort: 'medium', description: 'Balanced' },
        { effort: 'high', description: 'Deep' },
        { effort: 'xhigh', description: 'Max' },
      ],
    }),
    {
      supportsReasoning: true,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
    },
  );
});

test('buildChatRequestBody maps GLM and DeepSeek thinking toggle, clamps OpenAI levels, and omits for non-reasoning models', () => {
  const glmOn = buildChatRequestBody(
    {
      model: 'glm-4.7',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      reasoningEffort: 'on',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(glmOn.thinking, { type: 'enabled' });
  assert.equal(glmOn.reasoning_effort, undefined);

  const glmOff = buildChatRequestBody(
    {
      model: 'glm-4.5',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      reasoningEffort: 'off',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(glmOff.thinking, { type: 'disabled' });
  assert.equal(glmOff.reasoning_effort, undefined);

  const glm52Off = buildChatRequestBody(
    {
      model: 'glm-5.2',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      reasoningEffort: 'off',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(glm52Off.thinking, { type: 'disabled' });
  assert.equal(glm52Off.reasoning_effort, undefined);

  const glm52Max = buildChatRequestBody(
    {
      model: 'glm-5.2',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      reasoningEffort: 'max',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(glm52Max.thinking, { type: 'enabled' });
  assert.equal(glm52Max.reasoning_effort, 'max');

  // GLM-5.3 / GLM-5.4: never send thinking.type='disabled', support low / high / max
  const glm54Off = buildChatRequestBody(
    {
      model: 'glm-5.4',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      reasoningEffort: 'off',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(glm54Off.thinking, undefined);
  assert.equal(glm54Off.reasoning_effort, undefined);

  const glm54High = buildChatRequestBody(
    {
      model: 'glm-5.4',
      baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
      reasoningEffort: 'high',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(glm54High.thinking, { type: 'enabled' });
  assert.equal(glm54High.reasoning_effort, 'high');

  const dsChatOn = buildChatRequestBody(
    {
      model: 'deepseek-chat',
      baseUrl: 'https://api.deepseek.com',
      reasoningEffort: 'on',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(dsChatOn.thinking, { type: 'enabled' });
  assert.equal(dsChatOn.reasoning_effort, undefined);

  const dsV4Max = buildChatRequestBody(
    {
      model: 'deepseek-v4-pro',
      baseUrl: 'https://api.deepseek.com',
      reasoningEffort: 'max',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(dsV4Max.thinking, { type: 'enabled' });
  assert.equal(dsV4Max.reasoning_effort, 'max');

  const kimiK3 = buildChatRequestBody(
    {
      model: 'kimi-k3.1-pro',
      baseUrl: 'https://api.moonshot.cn/v1',
      reasoningEffort: 'max',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(kimiK3.thinking, undefined);
  assert.equal(kimiK3.reasoning_effort, 'max');

  const qwen3Off = buildChatRequestBody(
    {
      model: 'qwen3.5-plus',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      reasoningEffort: 'off',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(qwen3Off.enable_thinking, false);
  assert.equal(qwen3Off.thinking, undefined);

  const qwen4High = buildChatRequestBody(
    {
      model: 'qwen4-max',
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      reasoningEffort: 'high',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(qwen4High.enable_thinking, true);
  assert.equal(qwen4High.reasoning_effort, 'high');

  const doubaoSeed = buildChatRequestBody(
    {
      model: 'doubao-seed-2.0-pro',
      baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
      reasoningEffort: 'medium',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(doubaoSeed.thinking, { type: 'enabled' });
  assert.equal(doubaoSeed.reasoning_effort, 'medium');

  const gemini25Off = buildChatRequestBody(
    {
      model: 'gemini-2.5-flash',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
      reasoningEffort: 'off',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(gemini25Off.reasoning_effort, 'none');

  const dsReasoner = buildChatRequestBody(
    {
      model: 'deepseek-reasoner',
      baseUrl: 'https://api.deepseek.com',
      reasoningEffort: 'high',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(dsReasoner.thinking, undefined);
  assert.equal(dsReasoner.reasoning_effort, undefined);

  const gpt4o = buildChatRequestBody(
    {
      model: 'gpt-4o',
      baseUrl: 'https://api.openai.com',
      reasoningEffort: 'high',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(gpt4o.reasoning_effort, undefined);
  assert.equal(gpt4o.thinking, undefined);

  const o3Clamped = buildChatRequestBody(
    {
      model: 'o3',
      baseUrl: 'https://api.openai.com',
      reasoningEffort: 'xhigh',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(o3Clamped.reasoning_effort, 'high');

  const gpt54 = buildChatRequestBody(
    {
      model: 'gpt-5.4',
      baseUrl: 'https://api.openai.com',
      reasoningEffort: 'xhigh',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(gpt54.reasoning_effort, 'xhigh');

  const manualToggle = applyReasoningToChatBody(
    { model: 'my-custom-relay-model' },
    {
      model: 'my-custom-relay-model',
      reasoningMode: 'toggle',
      reasoningEffort: 'off',
    },
  );
  assert.deepEqual(manualToggle.thinking, { type: 'disabled' });

  const manualNone = applyReasoningToChatBody(
    { model: 'gpt-5.4' },
    {
      model: 'gpt-5.4',
      reasoningMode: 'none',
      reasoningEffort: 'high',
    },
  );
  assert.equal(manualNone.reasoning_effort, undefined);
  assert.equal(manualNone.thinking, undefined);
});

test('buildResponsesRequestBody respects built-in effort and adaptive levels', () => {
  const responsesBody = buildResponsesRequestBody(
    {
      model: 'gpt-5.4',
      baseUrl: 'https://api.openai.com',
      reasoningEffort: 'high',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.deepEqual(responsesBody.reasoning, { effort: 'high' });

  const builtInBody = buildResponsesRequestBody(
    {
      model: 'claude-opus-4-6-high',
      baseUrl: 'https://relay.example.com',
      reasoningEffort: 'low',
    },
    [{ role: 'user', content: 'hi' }],
  );
  assert.equal(builtInBody.reasoning, undefined);
});

test('resolveCliReasoningEffort and listLocalCliModels integrate Codex supported_reasoning_levels', async () => {
  assert.equal(
    resolveCliReasoningEffort({
      apiMode: 'local_cli',
      cliKind: 'codex',
      model: 'gpt-5.4',
      reasoningEffort: 'xhigh',
    }),
    'xhigh',
  );
  assert.equal(
    resolveCliReasoningEffort({
      apiMode: 'local_cli',
      cliKind: 'agy',
      model: 'claude-opus-4-6-high',
      reasoningEffort: 'low',
    }),
    '',
  );
  assert.equal(
    resolveCliReasoningEffort({
      apiMode: 'local_cli',
      cliKind: 'codex',
      model: 'gpt-5.4',
      reasoningMode: 'none',
      reasoningEffort: 'high',
    }),
    '',
  );

  const tempCodexHome = mkdtempSync(path.join(tmpdir(), 'paperquay-codex-reasoning-'));
  const fakeCodexBin = path.join(tempCodexHome, 'codex.cmd');
  writeFileSync(fakeCodexBin, '@echo off\r\n');
  writeFileSync(path.join(tempCodexHome, 'config.toml'), 'model = "gpt-5.4"\n');
  writeFileSync(
    path.join(tempCodexHome, 'models_cache.json'),
    JSON.stringify({
      models: [
        {
          slug: 'gpt-5.4',
          display_name: 'GPT-5.4',
          visibility: 'list',
          supported_reasoning_levels: [
            { effort: 'low' },
            { effort: 'medium' },
            { effort: 'high' },
            { effort: 'xhigh' },
          ],
        },
      ],
    }),
  );

  const prevCodexHome = process.env.CODEX_HOME;
  process.env.CODEX_HOME = tempCodexHome;
  try {
    const result = await listLocalCliModels({ cliKind: 'codex', cliPath: fakeCodexBin });
    const gpt54 = result.models.find((m: { id: string }) => m.id === 'gpt-5.4');
    assert.ok(gpt54);
    assert.deepEqual(gpt54.reasoning, {
      supportsReasoning: true,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
    });

    const cap = inferModelReasoningCapability({
      model: 'gpt-5.4',
      apiMode: 'local_cli',
      cliKind: 'codex',
      reasoningMeta: gpt54.reasoning,
    });
    assert.equal(cap.source, 'detected');
    assert.deepEqual(cap.levels, ['low', 'medium', 'high', 'xhigh']);
  } finally {
    if (prevCodexHome === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = prevCodexHome;
    rmSync(tempCodexHome, { recursive: true, force: true });
  }
});
