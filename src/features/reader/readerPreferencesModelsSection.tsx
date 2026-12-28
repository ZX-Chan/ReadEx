import clsx from 'clsx';
import {
  Check,
  ChevronRight,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Terminal,
  TestTube2,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { detectLocalCliTools, type DetectedLocalCliTool } from '../../services/desktop';
import type {
  LocalCliKind,
  ModelProviderConfig,
  ModelProviderKind,
  ModelProviderModelItem,
  ModelReasoningEffort,
  ModelReasoningMetadata,
  ModelReasoningMode,
  ModelRuntimeConfig,
  ModelRuntimeRole,
  OpenAICompatibleApiMode,
  OpenAICompatibleModelListResult,
  OpenAICompatibleTestResult,
  QaModelPreset,
  ReaderSettings,
} from '../../types/reader';
import {
  coerceReasoningEffortForCapability,
  getModelProviderDisplayName,
  getModelRuntimeConfig,
  getPresetModelDisplayName,
  getReasoningOptionsForCapability,
  groupPresetsByProvider,
  isModelProviderConfigured,
  MODEL_REASONING_MODE_OPTIONS,
  normalizeModelRuntimeConfig,
  normalizeModelTemperature,
  resolveModelPreset,
  resolveModelReasoningCapability,
} from './readerShared';
import { SettingsInput, SettingsSelect } from './readerPreferencesPrimitives';
import type {
  ReaderPreferencesLocalizer,
  ReaderSettingsChangeHandler,
} from './readerPreferencesTypes';

type ModelPresetSettingKey =
  | 'translationModelPresetId'
  | 'selectionTranslationModelPresetId'
  | 'summaryModelPresetId'
  | 'reviewModelPresetId'
  | 'agentModelPresetId'
  | 'heyModelPresetId'
  | 'qaActivePresetId';

interface ModelRoleBinding {
  key: string;
  runtimeRole: ModelRuntimeRole;
  settingKey: ModelPresetSettingKey;
  title: string;
}

interface ReaderPreferencesModelsSectionProps {
  active: boolean;
  l: ReaderPreferencesLocalizer;
  uiLanguage: ReaderSettings['uiLanguage'];
  settings: ReaderSettings;
  modelProviders: ModelProviderConfig[];
  qaModelPresets: QaModelPreset[];
  onSettingChange: ReaderSettingsChangeHandler;
  onListLlmModels: (preset: QaModelPreset) => Promise<OpenAICompatibleModelListResult>;
  onTestLlmConnection: (preset?: QaModelPreset) => Promise<OpenAICompatibleTestResult>;
  onModelProviderAdd: (kind: ModelProviderKind) => void;
  onModelProviderRemove: (providerId: string) => void;
  onModelProviderChange: (providerId: string, patch: Partial<ModelProviderConfig>) => void;
  onProviderModelAdd: (providerId: string, model: string) => void;
  onProviderModelRemove: (providerId: string, modelItemId: string) => void;
  onProviderModelToggle: (providerId: string, model: string, reasoningMeta?: ModelReasoningMetadata) => void;
  onProviderModelUpdate: (providerId: string, modelItemId: string, patch: Partial<ModelProviderModelItem>) => void;
}

const LOCAL_CLI_KINDS: readonly LocalCliKind[] = [
  'agy',
  'pi',
  'hermes',
  'claude',
  'codex',
  'opencode',
];

function buildModelRoleBindings(l: ReaderPreferencesLocalizer): ModelRoleBinding[] {
  return [
    { key: 'translation', runtimeRole: 'translation', settingKey: 'translationModelPresetId', title: l('标题翻译', 'Title translation') },
    { key: 'selection-translation', runtimeRole: 'selectionTranslation', settingKey: 'selectionTranslationModelPresetId', title: l('划词翻译', 'Selection Translation') },
    { key: 'summary', runtimeRole: 'summary', settingKey: 'summaryModelPresetId', title: l('论文概览', 'Overview') },
    { key: 'agent', runtimeRole: 'agent', settingKey: 'agentModelPresetId', title: l('文库 Buddy', 'Library Buddy') },
    { key: 'hey', runtimeRole: 'agent', settingKey: 'heyModelPresetId', title: l('hey 检索', 'hey Search') },
    { key: 'qa', runtimeRole: 'qa', settingKey: 'qaActivePresetId', title: l('阅读器问答', 'Reader Q&A') },
  ];
}

function shortHost(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).host;
  } catch {
    return trimmed;
  }
}

function buildProbePresetFromProvider(provider: ModelProviderConfig): QaModelPreset {
  const firstModel = provider.models[0]?.model ?? '';
  const isCli = provider.kind === 'local_cli';
  return {
    id: `probe-${provider.id}`,
    label: firstModel || getModelProviderDisplayName(provider),
    baseUrl: isCli ? '' : provider.baseUrl,
    apiKey: isCli ? '' : provider.apiKey,
    model: firstModel,
    apiMode: isCli ? 'local_cli' : (provider.apiMode === 'responses' ? 'responses' : 'chat_completions'),
    cliKind: isCli ? (provider.cliKind ?? 'agy') : undefined,
    cliPath: isCli ? (provider.cliPath ?? '') : '',
    providerId: provider.id,
    providerName: getModelProviderDisplayName(provider),
  };
}

export function ReaderPreferencesModelsSection({
  active,
  l,
  settings,
  modelProviders,
  qaModelPresets,
  onSettingChange,
  onListLlmModels,
  onTestLlmConnection,
  onModelProviderAdd,
  onModelProviderRemove,
  onModelProviderChange,
  onProviderModelAdd,
  onProviderModelRemove,
  onProviderModelToggle,
  onProviderModelUpdate,
}: ReaderPreferencesModelsSectionProps) {
  const [expandedProviderIds, setExpandedProviderIds] = useState<Set<string>>(() => new Set());
  const prevProviderIdsRef = useRef<Set<string>>(new Set(modelProviders.map((p) => p.id)));
  const [modelInputMap, setModelInputMap] = useState<Record<string, string>>({});
  const [fetchedFilterMap, setFetchedFilterMap] = useState<Record<string, string>>({});
  const [modelListLoadingMap, setModelListLoadingMap] = useState<Record<string, boolean>>({});
  const [modelListResultMap, setModelListResultMap] = useState<
    Record<string, OpenAICompatibleModelListResult | null>
  >({});
  const [modelListErrorMap, setModelListErrorMap] = useState<Record<string, string>>({});
  const [testLoadingMap, setTestLoadingMap] = useState<Record<string, boolean>>({});
  const [testResultMap, setTestResultMap] = useState<
    Record<string, OpenAICompatibleTestResult | null>
  >({});
  const [expandedModelConfigKey, setExpandedModelConfigKey] = useState<string | null>(null);
  const [cliTools, setCliTools] = useState<DetectedLocalCliTool[]>([]);
  const modelRoleBindings = buildModelRoleBindings(l);

  const groupedRolePresets = useMemo(
    () => groupPresetsByProvider(qaModelPresets, l),
    [qaModelPresets, l],
  );

  useEffect(() => {
    if (!active) return;
    void detectLocalCliTools().then(setCliTools);
  }, [active]);

  useEffect(() => {
    const currentIds = new Set(modelProviders.map((p) => p.id));
    for (const provider of modelProviders) {
      if (!prevProviderIdsRef.current.has(provider.id)) {
        setExpandedProviderIds((prev) => new Set(prev).add(provider.id));
      }
    }
    prevProviderIdsRef.current = currentIds;
  }, [modelProviders]);

  const toggleProviderExpanded = (id: string) => {
    setExpandedProviderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleListProviderModels = async (provider: ModelProviderConfig) => {
    setModelListLoadingMap((current) => ({ ...current, [provider.id]: true }));
    setModelListErrorMap((current) => ({ ...current, [provider.id]: '' }));
    try {
      const result = await onListLlmModels(buildProbePresetFromProvider(provider));
      setModelListResultMap((current) => ({ ...current, [provider.id]: result }));
      const metaById = new Map(
        result.models
          .filter((item) => item.reasoning)
          .map((item) => [item.id.trim().toLowerCase(), item.reasoning!]),
      );
      if (metaById.size > 0) {
        for (const enabledItem of provider.models) {
          const detected = metaById.get(enabledItem.model.trim().toLowerCase());
          if (detected) {
            onProviderModelUpdate(provider.id, enabledItem.id, { reasoningMeta: detected });
          }
        }
      }
    } catch (nextError) {
      setModelListErrorMap((current) => ({
        ...current,
        [provider.id]: nextError instanceof Error ? nextError.message : l('读取模型列表失败', 'Failed to load models'),
      }));
    } finally {
      setModelListLoadingMap((current) => ({ ...current, [provider.id]: false }));
    }
  };

  const handleTestProvider = async (provider: ModelProviderConfig) => {
    setTestLoadingMap((current) => ({ ...current, [provider.id]: true }));
    setTestResultMap((current) => ({ ...current, [provider.id]: null }));
    const probe = buildProbePresetFromProvider(provider);
    try {
      const result = await onTestLlmConnection(probe);
      setTestResultMap((current) => ({ ...current, [provider.id]: result }));
    } catch (nextError) {
      setTestResultMap((current) => ({
        ...current,
        [provider.id]: {
          ok: false,
          endpoint: probe.baseUrl.trim(),
          model: probe.model.trim(),
          latencyMs: 0,
          message: nextError instanceof Error ? nextError.message : l('测试失败', 'Test failed'),
        },
      }));
    } finally {
      setTestLoadingMap((current) => ({ ...current, [provider.id]: false }));
    }
  };

  const handleManualModelAdd = (providerId: string) => {
    const raw = (modelInputMap[providerId] ?? '').trim();
    if (!raw) return;
    onProviderModelAdd(providerId, raw);
    setModelInputMap((current) => ({ ...current, [providerId]: '' }));
  };

  const handleModelRuntimeConfigChange = (
    role: ModelRuntimeRole,
    patch: Partial<ModelRuntimeConfig>,
  ) => {
    const currentConfig = getModelRuntimeConfig(settings, role);
    onSettingChange('modelRuntimeConfigs', {
      ...settings.modelRuntimeConfigs,
      [role]: normalizeModelRuntimeConfig({ ...currentConfig, ...patch }),
    });
  };

  if (!active) {
    return null;
  }

  return (
    <div className="space-y-6">
      <section id="pref-providers">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-pq-sm font-semibold text-[var(--pq-text-muted)]">
            {l('模型厂商与平台', 'Model Providers & Platforms')}
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onModelProviderAdd('api')}
              className="pq-button h-7 gap-1 px-2 text-pq-sm"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{l('API 平台', 'API Provider')}</span>
            </button>
            <button
              type="button"
              id="pref-local-cli"
              onClick={() => onModelProviderAdd('local_cli')}
              className="pq-button h-7 gap-1 px-2 text-pq-sm"
            >
              <Terminal className="h-3 w-3" strokeWidth={2} />
              <span>{l('本地 Codex / agy', 'Local Codex / agy')}</span>
            </button>
          </div>
        </div>

        <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
          {modelProviders.map((provider) => {
            const expanded = expandedProviderIds.has(provider.id);
            const isLocalCli = provider.kind === 'local_cli';
            const cliKind: LocalCliKind = provider.cliKind ?? 'agy';
            const detectedCli = cliTools.find((item) => item.kind === cliKind) ?? null;
            const cliReady = Boolean(provider.cliPath?.trim() || detectedCli?.available);
            const connectionReady = isLocalCli ? cliReady : isModelProviderConfigured(provider);
            const configured = connectionReady && provider.models.length > 0;
            const modelListResult = modelListResultMap[provider.id];
            const loadedModels = modelListResult?.models ?? [];
            const modelListError = modelListErrorMap[provider.id];
            const testResult = testResultMap[provider.id];
            const displayName = getModelProviderDisplayName(provider, l);
            const enabledModelKeys = new Set(
              provider.models.map((item) => item.model.trim().toLowerCase()),
            );
            const hasCliDefaultModel = isLocalCli && enabledModelKeys.has('');
            const fetchedFilter = (fetchedFilterMap[provider.id] ?? '').trim().toLowerCase();
            const filteredFetchedModels = fetchedFilter
              ? loadedModels.filter(
                  (m) =>
                    m.id.toLowerCase().includes(fetchedFilter) ||
                    (m.ownedBy?.toLowerCase().includes(fetchedFilter) ?? false),
                )
              : loadedModels;

            const modelCountLabel = l(
              `${provider.models.length} 个模型`,
              `${provider.models.length} ${provider.models.length === 1 ? 'model' : 'models'}`,
            );
            const subtitle = isLocalCli
              ? [modelCountLabel, cliKind].filter(Boolean).join(' · ')
              : [modelCountLabel, shortHost(provider.baseUrl)].filter(Boolean).join(' · ');

            return (
              <div key={provider.id} className="py-1">
                <button
                  type="button"
                  onClick={() => toggleProviderExpanded(provider.id)}
                  aria-expanded={expanded}
                  className="flex h-10 w-full items-center justify-between gap-3 rounded-[var(--pq-radius-sm)] px-1.5 text-left transition-colors hover:bg-[var(--pq-hover)]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <ChevronRight
                      className={clsx(
                        'h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)] transition-transform duration-150',
                        expanded && 'rotate-90',
                      )}
                      strokeWidth={2}
                    />
                    <span
                      className={clsx(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        configured ? 'bg-[var(--pq-success)]' : 'bg-[var(--pq-text-faint)] opacity-50',
                      )}
                    />
                    <span className="truncate text-pq-base font-medium text-[var(--pq-text)]">
                      {displayName}
                    </span>
                    <span className="shrink-0 rounded bg-[var(--pq-surface-3)] px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)]">
                      {isLocalCli
                        ? 'CLI'
                        : provider.apiMode === 'responses'
                          ? 'Responses'
                          : 'API'}
                    </span>
                    {subtitle ? (
                      <span className="hidden min-w-0 truncate text-pq-sm text-[var(--pq-text-faint)] sm:inline">
                        {subtitle}
                      </span>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-pq-sm text-[var(--pq-text-faint)]">
                    {configured ? (expanded ? l('收起', 'Hide') : l('管理', 'Edit')) : l('待配置', 'Setup')}
                  </span>
                </button>

                {expanded ? (
                  <div className="pq-fade-in mb-2 ml-6 mr-1 mt-1 space-y-3 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-3">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="space-y-1">
                        <div className="text-pq-xs text-[var(--pq-text-muted)]">
                          {l('厂商 / 平台名称', 'Provider / Platform Name')}
                        </div>
                        <SettingsInput
                          value={provider.name}
                          onChange={(event) =>
                            onModelProviderChange(provider.id, { name: event.target.value })
                          }
                          placeholder={isLocalCli ? cliKind : 'OpenAI / DeepSeek / OpenRouter'}
                        />
                      </label>

                      {isLocalCli ? (
                        <label className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-pq-xs text-[var(--pq-text-muted)]">
                            <span>{l('CLI 工具', 'CLI Tool')}</span>
                            <span
                              className={clsx(
                                'text-pq-xs',
                                cliReady ? 'text-[var(--pq-success)]' : 'text-[var(--pq-warning)]',
                              )}
                              title={detectedCli?.path || ''}
                            >
                              {provider.cliPath?.trim()
                                ? l('使用自定义路径', 'Custom path')
                                : detectedCli?.available
                                  ? l('已检测到', 'Detected')
                                  : l('未检测到', 'Not found')}
                            </span>
                          </div>
                          <SettingsSelect
                            value={cliKind}
                            onChange={(event) => {
                              const nextKind = event.target.value as LocalCliKind;
                              const shouldUpdateName =
                                !provider.name.trim() ||
                                LOCAL_CLI_KINDS.includes(provider.name.trim() as LocalCliKind);
                              onModelProviderChange(provider.id, {
                                cliKind: nextKind,
                                ...(shouldUpdateName ? { name: nextKind } : {}),
                              });
                            }}
                          >
                            {LOCAL_CLI_KINDS.map((kind) => {
                              const info = cliTools.find((item) => item.kind === kind);
                              return (
                                <option key={kind} value={kind}>
                                  {kind}{' '}
                                  {info?.available
                                    ? l('（已安装）', '(installed)')
                                    : l('（未检测到）', '(not found)')}
                                </option>
                              );
                            })}
                          </SettingsSelect>
                        </label>
                      ) : (
                        <label className="space-y-1">
                          <div className="text-pq-xs text-[var(--pq-text-muted)]">
                            {l('接口格式', 'API Format')}
                          </div>
                          <SettingsSelect
                            value={provider.apiMode === 'responses' ? 'responses' : 'chat_completions'}
                            onChange={(event) =>
                              onModelProviderChange(provider.id, {
                                apiMode: event.target.value as OpenAICompatibleApiMode,
                              })
                            }
                          >
                            <option value="chat_completions">Chat Completions</option>
                            <option value="responses">Responses API</option>
                          </SettingsSelect>
                        </label>
                      )}

                      {isLocalCli ? (
                        <label className="space-y-1 sm:col-span-2">
                          <div className="text-pq-xs text-[var(--pq-text-muted)]">
                            {l('可执行文件路径（可选，留空自动探测）', 'Executable path (optional)')}
                          </div>
                          <SettingsInput
                            value={provider.cliPath ?? ''}
                            onChange={(event) =>
                              onModelProviderChange(provider.id, { cliPath: event.target.value })
                            }
                            placeholder={detectedCli?.path || l('自动探测 PATH', 'Auto-detect from PATH')}
                          />
                          {cliKind === 'agy' || cliKind === 'claude' || cliKind === 'codex' ? (
                            <div className="text-pq-xs text-[var(--pq-text-faint)]">
                              {l(
                                '已启用长驻会话模式：同一篇论文的连续追问直接复用会话，避免重复冷启动与重复发送全文。',
                                'Persistent session enabled: follow-up turns on the same paper reuse the active session without cold starts.',
                              )}
                            </div>
                          ) : null}
                        </label>
                      ) : (
                        <>
                          <label className="space-y-1 sm:col-span-2">
                            <div className="text-pq-xs text-[var(--pq-text-muted)]">Base URL</div>
                            <SettingsInput
                              value={provider.baseUrl}
                              onChange={(event) =>
                                onModelProviderChange(provider.id, { baseUrl: event.target.value })
                              }
                              placeholder="https://api.openai.com"
                            />
                          </label>
                          <label className="space-y-1 sm:col-span-2">
                            <div className="text-pq-xs text-[var(--pq-text-muted)]">API Key</div>
                            <SettingsInput
                              value={provider.apiKey}
                              onChange={(event) =>
                                onModelProviderChange(provider.id, { apiKey: event.target.value })
                              }
                              type="password"
                              placeholder="sk-..."
                            />
                          </label>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleListProviderModels(provider)}
                        disabled={
                          (isLocalCli ? !connectionReady : !provider.baseUrl.trim()) ||
                          Boolean(modelListLoadingMap[provider.id])
                        }
                        className="pq-button h-7 gap-1 px-2.5 text-pq-sm disabled:opacity-50"
                      >
                        <RefreshCw
                          className={clsx('h-3 w-3', modelListLoadingMap[provider.id] && 'animate-spin')}
                          strokeWidth={1.9}
                        />
                        <span>
                          {modelListLoadingMap[provider.id]
                            ? l('拉取中', 'Loading')
                            : l('拉取模型', 'Fetch Models')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTestProvider(provider)}
                        disabled={
                          (isLocalCli ? !connectionReady : !configured) ||
                          Boolean(testLoadingMap[provider.id])
                        }
                        className="pq-button h-7 gap-1 px-2.5 text-pq-sm disabled:opacity-50"
                      >
                        <TestTube2 className="h-3 w-3" strokeWidth={1.9} />
                        <span>
                          {testLoadingMap[provider.id]
                            ? l('测试中', 'Testing')
                            : l('测试连接', 'Test')}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onModelProviderRemove(provider.id)}
                        disabled={modelProviders.length <= 1}
                        className="ml-auto inline-flex h-7 items-center gap-1 rounded-[var(--pq-radius-sm)] px-2 text-pq-sm text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-error-bg)] hover:text-[var(--pq-danger)] disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.9} />
                        <span>{l('删除平台', 'Delete')}</span>
                      </button>
                    </div>

                    {modelListError ? (
                      <div className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] px-2.5 py-1.5 text-pq-sm text-[var(--pq-error)]">
                        {modelListError}
                      </div>
                    ) : null}

                    {testResult ? (
                      <div
                        className={clsx(
                          'rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-pq-sm',
                          testResult.ok
                            ? 'bg-[var(--pq-success-bg)] text-[var(--pq-success)]'
                            : 'bg-[var(--pq-error-bg)] text-[var(--pq-error)]',
                        )}
                      >
                        {testResult.ok ? l('连接正常', 'OK') : l('连接失败', 'Failed')}
                        {testResult.firstTokenMs != null && ' · ' + l('首字 ', 'First text ') + (testResult.firstTokenMs / 1000).toFixed(2) + 's'}
                        {testResult.latencyMs ? ' · ' + l('总耗时 ', 'Total ') + (testResult.latencyMs / 1000).toFixed(2) + 's' : ''}
                        {testResult.message && (!testResult.ok || !/^OK[.!。]?$/i.test(testResult.message.trim())) ? ' · ' + testResult.message : ''}
                      </div>
                    ) : null}

                    {/* Enabled Models List */}
                    <div className="space-y-2 border-t border-[var(--pq-border-subtle)] pt-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-pq-xs font-medium text-[var(--pq-text-muted)]">
                          {l('已启用模型', 'Enabled Models')} ({provider.models.length})
                        </span>
                        {isLocalCli && !hasCliDefaultModel ? (
                          <button
                            type="button"
                            onClick={() => onProviderModelAdd(provider.id, '')}
                            className="text-pq-xs font-medium text-[var(--pq-accent)] hover:underline"
                          >
                            + {l('添加 CLI 默认模型', 'Add CLI default')}
                          </button>
                        ) : null}
                      </div>

                      {provider.models.length === 0 ? (
                        <div className="rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border)] px-2.5 py-2 text-pq-sm text-[var(--pq-text-faint)]">
                          {l(
                            '尚未启用任何模型。可点击上方「拉取模型」勾选，或在下方手动输入模型 ID。',
                            'No models enabled yet. Click "Fetch Models" to pick, or type a model ID below.',
                          )}
                        </div>
                      ) : (
                        <div className="space-y-1">
                          {provider.models.map((item) => {
                            const label = item.model.trim() || l(`${cliKind} 默认`, `${cliKind} default`);
                            const autoCap = resolveModelReasoningCapability({
                              model: item.model,
                              baseUrl: provider.baseUrl,
                              apiMode: provider.kind === 'local_cli' ? 'local_cli' : provider.apiMode,
                              cliKind: provider.cliKind,
                              reasoningMode: 'auto',
                              reasoningMeta: item.reasoningMeta,
                            });
                            const autoHint =
                              autoCap.mode === 'builtin'
                                ? l('自带', 'built-in')
                                : autoCap.mode === 'none'
                                  ? autoCap.fixedReasoning
                                    ? l('固定', 'fixed')
                                    : l('无', 'none')
                                  : autoCap.mode === 'toggle'
                                    ? l('开关', 'toggle')
                                    : l(`${autoCap.levels.length}档`, `${autoCap.levels.length} lvls`);
                            const currentMode: ModelReasoningMode = item.reasoningMode ?? 'auto';
                            return (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] py-1 pl-2.5 pr-1.5 text-pq-sm text-[var(--pq-text)]"
                              >
                                <span className="min-w-0 flex-1 truncate font-mono text-pq-xs">{label}</span>
                                <select
                                  value={currentMode}
                                  onChange={(event) => {
                                    const nextMode = event.target.value as ModelReasoningMode;
                                    onProviderModelUpdate(provider.id, item.id, {
                                      reasoningMode: nextMode === 'auto' ? undefined : nextMode,
                                    });
                                  }}
                                  title={l('思考强度模式（自动识别或手动覆写）', 'Reasoning mode (auto or manual override)')}
                                  className="h-6 shrink-0 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-1.5 text-pq-xs text-[var(--pq-text-muted)] outline-none focus:border-[var(--pq-accent)]"
                                >
                                  {MODEL_REASONING_MODE_OPTIONS.map((opt) => (
                                    <option key={opt.value} value={opt.value}>
                                      {opt.value === 'auto'
                                        ? `${l('自动', 'Auto')} (${autoHint})`
                                        : l(opt.labelZh, opt.labelEn)}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => onProviderModelRemove(provider.id, item.id)}
                                  title={l('移除模型', 'Remove model')}
                                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-danger)]"
                                >
                                  <X className="h-3 w-3" strokeWidth={2} />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center gap-1.5">
                        <SettingsInput
                          value={modelInputMap[provider.id] ?? ''}
                          onChange={(event) =>
                            setModelInputMap((current) => ({
                              ...current,
                              [provider.id]: event.target.value,
                            }))
                          }
                          onKeyDown={(event) => {
                            if (event.key === 'Enter') {
                              event.preventDefault();
                              handleManualModelAdd(provider.id);
                            }
                          }}
                          placeholder={
                            isLocalCli
                              ? l('手动添加模型 ID（如 claude-sonnet-4-6）', 'Add model ID manually')
                              : l('手动添加模型 ID（如 gpt-5.4 / deepseek-chat）', 'Add model ID manually')
                          }
                          className="flex-1"
                        />
                        <button
                          type="button"
                          onClick={() => handleManualModelAdd(provider.id)}
                          disabled={!(modelInputMap[provider.id] ?? '').trim()}
                          className="pq-button h-8 shrink-0 gap-1 px-2.5 text-pq-sm disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                          <span>{l('添加', 'Add')}</span>
                        </button>
                      </div>

                      {loadedModels.length > 0 ? (
                        <div className="space-y-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-pq-xs font-medium text-[var(--pq-text-muted)]">
                              {l(
                                `远端可用模型 (${loadedModels.length}) · 点击勾选启用`,
                                `Available models (${loadedModels.length}) · click to toggle`,
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setModelListResultMap((current) => ({ ...current, [provider.id]: null }))
                              }
                              className="text-pq-xs text-[var(--pq-text-faint)] hover:text-[var(--pq-text)]"
                            >
                              {l('收起列表', 'Hide')}
                            </button>
                          </div>
                          {loadedModels.length > 6 ? (
                            <div className="relative">
                              <Search
                                className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[var(--pq-text-faint)]"
                                strokeWidth={2}
                              />
                              <input
                                type="text"
                                value={fetchedFilterMap[provider.id] ?? ''}
                                onChange={(event) =>
                                  setFetchedFilterMap((current) => ({
                                    ...current,
                                    [provider.id]: event.target.value,
                                  }))
                                }
                                placeholder={l('筛选模型...', 'Filter models...')}
                                className="h-7 w-full rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] pl-7 pr-2 text-pq-sm text-[var(--pq-text)] outline-none focus:border-[var(--pq-accent)]"
                              />
                            </div>
                          ) : null}
                          <div className="max-h-44 space-y-0.5 overflow-y-auto pr-0.5">
                            {filteredFetchedModels.map((model) => {
                              const enabled = enabledModelKeys.has(model.id.trim().toLowerCase());
                              const detectedBadge = model.reasoning?.supportedEfforts?.length
                                ? l(`${model.reasoning.supportedEfforts.length}档`, `${model.reasoning.supportedEfforts.length} lvls`)
                                : model.reasoning?.supportsReasoning === false
                                  ? l('无推理', 'no reasoning')
                                  : model.reasoning?.supportsReasoning === true
                                    ? l('支持思考', 'reasoning')
                                    : '';
                              return (
                                <button
                                  key={model.id}
                                  type="button"
                                  onClick={() => onProviderModelToggle(provider.id, model.id, model.reasoning)}
                                  className={clsx(
                                    'flex w-full items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] px-2 py-1 text-left text-pq-sm transition-colors',
                                    enabled
                                      ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                      : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
                                  )}
                                >
                                  <span className="min-w-0 flex-1 truncate font-mono text-pq-xs">
                                    {model.id}
                                  </span>
                                  {detectedBadge ? (
                                    <span className="shrink-0 rounded bg-[var(--pq-surface-3)] px-1 py-0.5 text-pq-xs text-[var(--pq-text-faint)]">
                                      {detectedBadge}
                                    </span>
                                  ) : null}
                                  {enabled ? (
                                    <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
                                  ) : (
                                    <Plus className="h-3 w-3 shrink-0 opacity-45" strokeWidth={2} />
                                  )}
                                </button>
                              );
                            })}
                            {filteredFetchedModels.length === 0 ? (
                              <div className="px-2 py-1.5 text-pq-xs text-[var(--pq-text-faint)]">
                                {l('无匹配模型', 'No matching models')}
                              </div>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section id="pref-bindings">
        <h3 className="mb-2 text-pq-sm font-semibold text-[var(--pq-text-muted)]">
          {l('功能绑定', 'Role Bindings')}
        </h3>
        <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
          {modelRoleBindings.map((binding) => {
            const rawPresetId = settings[binding.settingKey];
            const selectedPreset =
              resolveModelPreset(
                qaModelPresets,
                rawPresetId || (binding.key === 'hey' ? settings.agentModelPresetId : ''),
              ) ?? qaModelPresets[0];
            const selectedPresetId = selectedPreset?.id ?? rawPresetId;
            const runtimeConfig = getModelRuntimeConfig(settings, binding.runtimeRole);
            const expanded = expandedModelConfigKey === binding.key;
            const reasoningCapability = resolveModelReasoningCapability(selectedPreset);
            const reasoningOptions = getReasoningOptionsForCapability(reasoningCapability);
            const effectiveReasoningEffort = coerceReasoningEffortForCapability(
              runtimeConfig.reasoningEffort,
              reasoningCapability,
            );

            return (
              <div key={binding.key} className="py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-pq-base font-medium text-[var(--pq-text)]">
                    {binding.title}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <SettingsSelect
                      value={selectedPresetId}
                      onChange={(event) => onSettingChange(binding.settingKey, event.target.value)}
                      className="w-52"
                      disabled={qaModelPresets.length === 0}
                    >
                      {qaModelPresets.length === 0 ? (
                        <option value="">{l('请先在上方启用模型', 'Enable a model above')}</option>
                      ) : (
                        groupedRolePresets.map((group) => (
                          <optgroup key={group.id} label={group.name}>
                            {group.presets.map((preset) => (
                              <option key={preset.id} value={preset.id}>
                                {getPresetModelDisplayName(preset, l)}
                              </option>
                            ))}
                          </optgroup>
                        ))
                      )}
                    </SettingsSelect>
                    <button
                      type="button"
                      onClick={() => setExpandedModelConfigKey(expanded ? null : binding.key)}
                      disabled={!selectedPreset}
                      title={l('参数', 'Params')}
                      className={clsx(
                        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors disabled:opacity-40',
                        expanded
                          ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                          : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                      )}
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>

                {expanded && selectedPreset ? (
                  <div className="pq-fade-in mt-2 grid grid-cols-2 gap-2.5 rounded-[var(--pq-radius-md)] bg-[var(--pq-surface-2)] p-2.5">
                    <label className="space-y-1">
                      <div className="text-pq-xs text-[var(--pq-text-muted)]">Temperature</div>
                      <SettingsInput
                        type="number"
                        min={0}
                        max={2}
                        step={0.05}
                        value={runtimeConfig.temperature ?? ''}
                        onChange={(event) =>
                          handleModelRuntimeConfigChange(binding.runtimeRole, {
                            temperature: normalizeModelTemperature(event.target.value),
                          })
                        }
                        placeholder={l('默认', 'Default')}
                      />
                    </label>
                    {reasoningOptions.length === 0 ? (
                      <div className="flex flex-col justify-end space-y-1">
                        <div className="text-pq-xs text-[var(--pq-text-muted)]">
                          {l('思考强度', 'Reasoning Effort')}
                        </div>
                        <div className="flex h-8 items-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-2.5 text-pq-sm text-[var(--pq-text-faint)]">
                          {reasoningCapability.mode === 'builtin'
                            ? l('该模型已自带思考强度', 'Built into model name')
                            : reasoningCapability.fixedReasoning
                              ? l('该模型为固定推理模式', 'Fixed reasoning model')
                              : l('该模型不支持推理强度调节', 'Reasoning effort not supported')}
                        </div>
                      </div>
                    ) : (
                      <label className="space-y-1">
                        <div className="text-pq-xs text-[var(--pq-text-muted)]">
                          {reasoningCapability.mode === 'toggle'
                            ? l('默认思考模式（聊天时可随时切换）', 'Default Thinking Mode (overridable in chat)')
                            : l('默认思考强度（聊天时可随时切换）', 'Default Reasoning (overridable in chat)')}
                        </div>
                        <SettingsSelect
                          value={effectiveReasoningEffort}
                          onChange={(event) =>
                            handleModelRuntimeConfigChange(binding.runtimeRole, {
                              reasoningEffort: event.target.value as ModelReasoningEffort,
                            })
                          }
                        >
                          {reasoningOptions.map((option) => (
                            <option key={option.value} value={option.value}>
                              {l(option.labelZh, option.labelEn)}
                            </option>
                          ))}
                        </SettingsSelect>
                      </label>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
