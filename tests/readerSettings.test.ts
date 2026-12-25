import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

import { build } from "esbuild";

async function loadReaderShared() {
  const outdir = await mkdtemp(join(tmpdir(), "paperquay-reader-settings-test-"));
  const outfile = join(outdir, "readerShared.mjs");

  await build({
    bundle: true,
    entryPoints: ["src/features/reader/readerShared.ts"],
    format: "esm",
    outfile,
    platform: "node",
    sourcemap: false,
    write: true,
  });

  const module = await import(pathToFileURL(outfile).href);
  await rm(outdir, { recursive: true, force: true });
  return module as typeof import("../src/features/reader/readerShared.ts");
}

test("normalizeReaderSettings defaults review writing model preset", async () => {
  const { DEFAULT_SETTINGS, normalizeReaderSettings } = await loadReaderShared();
  const settings = normalizeReaderSettings();

  assert.equal(settings.reviewModelPresetId, DEFAULT_SETTINGS.reviewModelPresetId);
});

test("normalizeReaderSettings migrates review writing model preset from overview preset", async () => {
  const { normalizeReaderSettings } = await loadReaderShared();
  const settings = normalizeReaderSettings({
    reviewModelPresetId: "",
    summaryModelPresetId: "summary-model",
    agentModelPresetId: "agent-model",
  });

  assert.equal(settings.reviewModelPresetId, "summary-model");
});

test("normalizeReaderSettings falls back to agent preset for older configs without overview preset", async () => {
  const { normalizeReaderSettings } = await loadReaderShared();
  const settings = normalizeReaderSettings({
    reviewModelPresetId: "",
    summaryModelPresetId: "",
    agentModelPresetId: "agent-model",
  });

  assert.equal(settings.reviewModelPresetId, "agent-model");
});

test("review writing runtime config is normalized independently", async () => {
  const {
    getModelRuntimeConfig,
    normalizeModelRuntimeConfigs,
    normalizeReaderSettings,
  } = await loadReaderShared();
  const modelRuntimeConfigs = normalizeModelRuntimeConfigs({
    summary: { temperature: 0.2, reasoningEffort: "low" },
    review: { temperature: 0.6, reasoningEffort: "high" },
  });
  const settings = normalizeReaderSettings({ modelRuntimeConfigs });

  assert.deepEqual(getModelRuntimeConfig(settings, "review"), {
    temperature: 0.6,
    reasoningEffort: "high",
  });
});

test("migrateLegacyPresetsToProviders groups API and local CLI presets by platform while preserving IDs and keys", async () => {
  const {
    migrateLegacyPresetsToProviders,
    flattenModelProvidersToPresets,
    groupPresetsByProvider,
  } = await loadReaderShared();

  const legacyPresets = [
    {
      id: "preset-ds-1",
      label: "DeepSeek · deepseek-chat",
      baseUrl: "https://api.deepseek.com",
      apiKey: "sk-ds-secret",
      model: "deepseek-chat",
      apiMode: "chat_completions" as const,
      labelCustomized: true,
    },
    {
      id: "preset-ds-2",
      label: "DeepSeek · deepseek-reasoner",
      baseUrl: "https://api.deepseek.com/",
      apiKey: "sk-ds-secret",
      model: "deepseek-reasoner",
      apiMode: "chat_completions" as const,
      labelCustomized: true,
    },
    {
      id: "preset-cli-1",
      label: "CLI · agy",
      baseUrl: "",
      apiKey: "",
      model: "claude-opus-4-6-high",
      apiMode: "local_cli" as const,
      cliKind: "agy" as const,
      cliPath: "",
      labelCustomized: false,
    },
    {
      id: "preset-cli-2",
      label: "CLI · agy default",
      baseUrl: "",
      apiKey: "",
      model: "",
      apiMode: "local_cli" as const,
      cliKind: "agy" as const,
      cliPath: "",
      labelCustomized: false,
    },
  ];

  const providers = migrateLegacyPresetsToProviders(legacyPresets);
  assert.equal(providers.length, 2);

  const apiProvider = providers.find((p) => p.kind === "api");
  assert.ok(apiProvider);
  assert.equal(apiProvider.name, "DeepSeek");
  assert.equal(apiProvider.apiKey, "sk-ds-secret");
  assert.deepEqual(
    apiProvider.models.map((m) => ({ id: m.id, model: m.model })),
    [
      { id: "preset-ds-1", model: "deepseek-chat" },
      { id: "preset-ds-2", model: "deepseek-reasoner" },
    ],
  );

  const cliProvider = providers.find((p) => p.kind === "local_cli");
  assert.ok(cliProvider);
  assert.equal(cliProvider.cliKind, "agy");
  assert.deepEqual(
    cliProvider.models.map((m) => ({ id: m.id, model: m.model })),
    [
      { id: "preset-cli-1", model: "claude-opus-4-6-high" },
      { id: "preset-cli-2", model: "" },
    ],
  );

  const flattened = flattenModelProvidersToPresets(providers);
  assert.equal(flattened.length, 4);
  assert.equal(flattened[0].providerName, "DeepSeek");
  assert.equal(flattened[0].id, "preset-ds-1");
  assert.equal(flattened[2].providerName, "agy");
  assert.equal(flattened[2].id, "preset-cli-1");

  const grouped = groupPresetsByProvider(flattened);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].name, "DeepSeek");
  assert.equal(grouped[0].presets.length, 2);
  assert.equal(grouped[1].name, "agy");
  assert.equal(grouped[1].presets.length, 2);
});

test("mergeReaderConfigWithDefaults migrates legacy config file without modelProviders", async () => {
  const {
    DEFAULT_SECRETS,
    DEFAULT_SETTINGS,
    mergeReaderConfigWithDefaults,
  } = await loadReaderShared();

  const merged = mergeReaderConfigWithDefaults(
    {
      version: 1,
      settings: {
        ...DEFAULT_SETTINGS,
        qaActivePresetId: "legacy-oai-1",
      },
      secrets: {
        ...DEFAULT_SECRETS,
        modelProviders: undefined,
        qaModelPresets: [
          {
            id: "legacy-oai-1",
            label: "OpenAI · gpt-5.4",
            baseUrl: "https://api.openai.com",
            apiKey: "sk-oai-123",
            model: "gpt-5.4",
            apiMode: "responses",
          },
        ],
      },
    },
    DEFAULT_SETTINGS,
    DEFAULT_SECRETS,
    {
      configPath: "C:\\tmp\\config.json",
      executableDir: "C:\\tmp",
      mineruCacheDir: "C:\\tmp\\mineru",
      remotePdfDownloadDir: "C:\\tmp\\pdfs",
      libraryDir: "C:\\tmp\\library",
    },
  );

  assert.ok(merged.secrets?.modelProviders);
  assert.equal(merged.secrets.modelProviders.length, 1);
  assert.equal(merged.secrets.modelProviders[0].name, "OpenAI");
  assert.equal(merged.secrets.modelProviders[0].apiMode, "responses");
  assert.equal(merged.secrets.modelProviders[0].apiKey, "sk-oai-123");
  assert.equal(merged.secrets.qaModelPresets[0].id, "legacy-oai-1");
  assert.equal(merged.secrets.qaModelPresets[0].providerName, "OpenAI");
});

test("getPresetModelDisplayName displays only model name without provider prefix", async () => {
  const { getPresetModelDisplayName, modelHasBuiltInEffort } = await loadReaderShared();

  assert.equal(
    getPresetModelDisplayName({
      id: "p1",
      label: "OpenAI · gpt-6-luna",
      baseUrl: "https://api.openai.com",
      apiKey: "sk-1",
      model: "gpt-6-luna",
      apiMode: "responses",
      providerName: "OpenAI",
    }),
    "gpt-6-luna",
  );

  assert.equal(
    getPresetModelDisplayName({
      id: "p2",
      label: "DeepSeek · deepseek-flash",
      baseUrl: "https://api.deepseek.com",
      apiKey: "sk-2",
      model: "",
      apiMode: "chat_completions",
      providerName: "DeepSeek",
    }),
    "deepseek-flash",
  );

  assert.equal(
    getPresetModelDisplayName(
      {
        id: "p3",
        label: "CLI · codex",
        baseUrl: "",
        apiKey: "",
        model: "",
        apiMode: "local_cli",
        cliKind: "codex",
        providerName: "codex",
      },
      (zh) => zh,
    ),
    "codex 默认",
  );

  assert.equal(modelHasBuiltInEffort("claude-opus-4-6-high"), true);
  assert.equal(modelHasBuiltInEffort("gpt-5.4-xhigh"), true);
  assert.equal(modelHasBuiltInEffort("deepseek-chat"), false);
});

test("resolveModelReasoningCapability adapts to GLM/DeepSeek toggles, non-reasoning, detected metadata, and manual overrides", async () => {
  const {
    coerceReasoningEffortForCapability,
    createModelProvider,
    flattenModelProvidersToPresets,
    getReasoningOptionsForCapability,
    resolveModelReasoningCapability,
  } = await loadReaderShared();

  // Zhipu GLM-4.7 -> toggle mode (auto / off / on)
  const glmCap = resolveModelReasoningCapability({
    model: "glm-4.7",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    apiMode: "chat_completions",
  });
  assert.equal(glmCap.mode, "toggle");
  assert.deepEqual(
    getReasoningOptionsForCapability(glmCap).map((o) => o.value),
    ["auto", "off", "on"],
  );
  assert.equal(coerceReasoningEffortForCapability("high", glmCap), "auto");
  assert.equal(coerceReasoningEffortForCapability("on", glmCap), "on");

  // Zhipu GLM-5.4 -> levels (low / high / max, no off); GLM-5.2 -> off / high / max
  const glm54Cap = resolveModelReasoningCapability({
    model: "glm-5.4",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    apiMode: "chat_completions",
  });
  assert.equal(glm54Cap.mode, "levels");
  assert.deepEqual(
    getReasoningOptionsForCapability(glm54Cap).map((o) => o.value),
    ["auto", "low", "high", "max"],
  );
  assert.equal(coerceReasoningEffortForCapability("xhigh", glm54Cap), "max");

  const glm52Cap = resolveModelReasoningCapability({
    model: "glm-5.2",
    baseUrl: "https://open.bigmodel.cn/api/paas/v4",
    apiMode: "chat_completions",
  });
  assert.equal(glm52Cap.mode, "levels");
  assert.deepEqual(glm52Cap.levels, ["off", "high", "max"]);

  // DeepSeek chat -> levels (off / low / high / max), DeepSeek reasoner -> none (fixed)
  const dsChatCap = resolveModelReasoningCapability({
    model: "deepseek-chat",
    baseUrl: "https://api.deepseek.com",
    apiMode: "chat_completions",
  });
  assert.equal(dsChatCap.mode, "levels");
  assert.deepEqual(dsChatCap.levels, ["off", "low", "high", "max"]);

  const dsReasonerCap = resolveModelReasoningCapability({
    model: "deepseek-reasoner",
    baseUrl: "https://api.deepseek.com",
    apiMode: "chat_completions",
  });
  assert.equal(dsReasonerCap.mode, "none");
  assert.equal(dsReasonerCap.fixedReasoning, true);
  assert.deepEqual(getReasoningOptionsForCapability(dsReasonerCap), []);

  // Claude Opus 4.7 -> 5 levels including xhigh & max; Kimi K3.1 -> low/high/max; Doubao Seed -> off..high
  const opus47Cap = resolveModelReasoningCapability({
    model: "claude-opus-4-7",
    baseUrl: "https://api.anthropic.com",
    apiMode: "chat_completions",
  });
  assert.deepEqual(opus47Cap.levels, ["low", "medium", "high", "xhigh", "max"]);

  const kimiK3Cap = resolveModelReasoningCapability({
    model: "kimi-k3.1-pro",
    baseUrl: "https://api.moonshot.cn/v1",
    apiMode: "chat_completions",
  });
  assert.deepEqual(kimiK3Cap.levels, ["low", "high", "max"]);

  const doubaoCap = resolveModelReasoningCapability({
    model: "doubao-seed-2.0-pro",
    baseUrl: "https://ark.cn-beijing.volces.com/api/v3",
    apiMode: "chat_completions",
  });
  assert.deepEqual(doubaoCap.levels, ["off", "minimal", "low", "medium", "high"]);

  // OpenAI gpt-4o -> none; o3 -> 3 levels with xhigh clamping
  const gpt4oCap = resolveModelReasoningCapability({
    model: "gpt-4o",
    baseUrl: "https://api.openai.com",
    apiMode: "chat_completions",
  });
  assert.equal(gpt4oCap.mode, "none");

  const o3Cap = resolveModelReasoningCapability({
    model: "o3",
    baseUrl: "https://api.openai.com",
    apiMode: "responses",
  });
  assert.equal(o3Cap.mode, "levels");
  assert.deepEqual(o3Cap.levels, ["low", "medium", "high"]);
  assert.equal(coerceReasoningEffortForCapability("xhigh", o3Cap), "high");

  // Detected metadata from OpenRouter / Codex
  const openRouterNoReasoning = resolveModelReasoningCapability({
    model: "custom/fast-model",
    baseUrl: "https://openrouter.ai/api/v1",
    apiMode: "chat_completions",
    reasoningMeta: { supportsReasoning: false },
  });
  assert.equal(openRouterNoReasoning.mode, "none");
  assert.equal(openRouterNoReasoning.source, "detected");

  // Manual override takes precedence and persists across provider flattening
  const provider = createModelProvider({
    id: "prov-relay",
    name: "MyRelay",
    kind: "api",
    apiMode: "chat_completions",
    baseUrl: "https://relay.example.com",
    apiKey: "sk-test",
    models: [
      {
        id: "m-1",
        model: "gpt-4o",
        reasoningMode: "toggle",
      },
      {
        id: "m-2",
        model: "gpt-5.4",
        reasoningMeta: {
          supportsReasoning: true,
          supportedEfforts: ["low", "medium", "high"],
          protocol: "openai_effort",
        },
      },
    ],
  });
  const presets = flattenModelProvidersToPresets([provider]);
  assert.equal(presets[0].reasoningMode, "toggle");
  assert.equal(resolveModelReasoningCapability(presets[0]).mode, "toggle");
  assert.equal(resolveModelReasoningCapability(presets[0]).source, "override");

  assert.deepEqual(resolveModelReasoningCapability(presets[1]).levels, ["low", "medium", "high"]);
  assert.equal(resolveModelReasoningCapability(presets[1]).source, "detected");
});
