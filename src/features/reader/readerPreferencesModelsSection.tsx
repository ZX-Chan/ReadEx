import clsx from 'clsx';
import { ChevronRight, Plus, RefreshCw, SlidersHorizontal, TestTube2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type {
  ModelReasoningEffort,
  ModelRuntimeConfig,
  ModelRuntimeRole,
  OpenAICompatibleApiMode,
  OpenAICompatibleModelListResult,
  OpenAICompatibleTestResult,
  QaModelPreset,
  ReaderSettings,
} from '../../types/reader';
import {
  getModelRuntimeConfig,
  MODEL_API_MODE_OPTIONS,
  MODEL_REASONING_OPTIONS,
  normalizeModelRuntimeConfig,
  normalizeModelTemperature,
  resolveModelPreset,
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
  qaModelPresets: QaModelPreset[];
  onSettingChange: ReaderSettingsChangeHandler;
  onListLlmModels: (preset: QaModelPreset) => Promise<OpenAICompatibleModelListResult>;
  onTestLlmConnection: (preset?: QaModelPreset) => Promise<OpenAICompatibleTestResult>;
  onQaModelPresetAdd: () => void;
  onQaModelPresetRemove: (presetId: string) => void;
  onQaModelPresetChange: (presetId: string, patch: Partial<QaModelPreset>) => void;
}

function buildModelRoleBindings(l: ReaderPreferencesLocalizer): ModelRoleBinding[] {
  return [
    { key: 'translation', runtimeRole: 'translation', settingKey: 'translationModelPresetId', title: l('文档翻译', 'Document Translation') },
    { key: 'selection-translation', runtimeRole: 'selectionTranslation', settingKey: 'selectionTranslationModelPresetId', title: l('划词翻译', 'Selection Translation') },
    { key: 'summary', runtimeRole: 'summary', settingKey: 'summaryModelPresetId', title: l('论文概览', 'Overview') },
    { key: 'agent', runtimeRole: 'agent', settingKey: 'agentModelPresetId', title: 'Buddy' },
    { key: 'hey', runtimeRole: 'agent', settingKey: 'heyModelPresetId', title: l('/hey 检索', '/hey Search') },
    { key: 'qa', runtimeRole: 'qa', settingKey: 'qaActivePresetId', title: l('论文问答', 'QA') },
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

export function ReaderPreferencesModelsSection({
  active,
  l,
  settings,
  qaModelPresets,
  onSettingChange,
  onListLlmModels,
  onTestLlmConnection,
  onQaModelPresetAdd,
  onQaModelPresetRemove,
  onQaModelPresetChange,
}: ReaderPreferencesModelsSectionProps) {
  const [expandedPresetIds, setExpandedPresetIds] = useState<Set<string>>(() => new Set());
  const prevPresetIdsRef = useRef<Set<string>>(new Set(qaModelPresets.map((p) => p.id)));
  const [presetModelListLoadingMap, setPresetModelListLoadingMap] = useState<Record<string, boolean>>({});
  const [presetModelListResultMap, setPresetModelListResultMap] = useState<
    Record<string, OpenAICompatibleModelListResult | null>
  >({});
  const [presetModelListErrorMap, setPresetModelListErrorMap] = useState<Record<string, string>>({});
  const [presetTestLoadingMap, setPresetTestLoadingMap] = useState<Record<string, boolean>>({});
  const [presetTestResultMap, setPresetTestResultMap] = useState<
    Record<string, OpenAICompatibleTestResult | null>
  >({});
  const [expandedModelConfigKey, setExpandedModelConfigKey] = useState<string | null>(null);
  const modelRoleBindings = buildModelRoleBindings(l);

  useEffect(() => {
    const currentIds = new Set(qaModelPresets.map((p) => p.id));
    for (const preset of qaModelPresets) {
      if (!prevPresetIdsRef.current.has(preset.id)) {
        setExpandedPresetIds((prev) => new Set(prev).add(preset.id));
      }
    }
    prevPresetIdsRef.current = currentIds;
  }, [qaModelPresets]);

  const togglePresetExpanded = (id: string) => {
    setExpandedPresetIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleListModelPresetModels = async (preset: QaModelPreset) => {
    setPresetModelListLoadingMap((current) => ({ ...current, [preset.id]: true }));
    setPresetModelListErrorMap((current) => ({ ...current, [preset.id]: '' }));
    try {
      const result = await onListLlmModels(preset);
      setPresetModelListResultMap((current) => ({ ...current, [preset.id]: result }));
    } catch (nextError) {
      setPresetModelListErrorMap((current) => ({
        ...current,
        [preset.id]: nextError instanceof Error ? nextError.message : l('读取模型列表失败', 'Failed to load models'),
      }));
    } finally {
      setPresetModelListLoadingMap((current) => ({ ...current, [preset.id]: false }));
    }
  };

  const handleTestModelPreset = async (preset: QaModelPreset) => {
    setPresetTestLoadingMap((current) => ({ ...current, [preset.id]: true }));
    setPresetTestResultMap((current) => ({ ...current, [preset.id]: null }));
    try {
      const result = await onTestLlmConnection(preset);
      setPresetTestResultMap((current) => ({ ...current, [preset.id]: result }));
    } catch (nextError) {
      setPresetTestResultMap((current) => ({
        ...current,
        [preset.id]: {
          ok: false,
          endpoint: preset.baseUrl.trim(),
          model: preset.model.trim(),
          latencyMs: 0,
          message: nextError instanceof Error ? nextError.message : l('测试失败', 'Test failed'),
        },
      }));
    } finally {
      setPresetTestLoadingMap((current) => ({ ...current, [preset.id]: false }));
    }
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
      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[12px] font-semibold text-[var(--pq-text-muted)]">
            {l('模型预设', 'Model Presets')}
          </h3>
          <button
            type="button"
            onClick={onQaModelPresetAdd}
            className="pq-button h-7 gap-1 px-2 text-[12px]"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{l('添加', 'Add')}</span>
          </button>
        </div>

        <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
          {qaModelPresets.map((preset) => {
            const expanded = expandedPresetIds.has(preset.id);
            const configured = Boolean(preset.baseUrl.trim() && preset.model.trim() && preset.apiKey.trim());
            const modelListResult = presetModelListResultMap[preset.id];
            const loadedModels = modelListResult?.models ?? [];
            const selectedModelInList = loadedModels.some((model) => model.id === preset.model);
            const modelListError = presetModelListErrorMap[preset.id];
            const testResult = presetTestResultMap[preset.id];
            const subtitle = [preset.model.trim(), shortHost(preset.baseUrl)].filter(Boolean).join(' · ');

            return (
              <div key={preset.id} className="py-1">
                <button
                  type="button"
                  onClick={() => togglePresetExpanded(preset.id)}
                  aria-expanded={expanded}
                  className="flex h-10 w-full items-center justify-between gap-3 rounded-[6px] px-1.5 text-left transition-colors hover:bg-[var(--pq-hover)]"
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
                    <span className="truncate text-[13px] font-medium text-[var(--pq-text)]">
                      {preset.label || preset.model || l('未命名模型', 'Unnamed Preset')}
                    </span>
                    {subtitle ? (
                      <span className="hidden min-w-0 truncate text-[11.5px] text-[var(--pq-text-faint)] sm:inline">
                        {subtitle}
                      </span>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-[11.5px] text-[var(--pq-text-faint)]">
                    {configured ? (expanded ? l('收起', 'Hide') : l('展开', 'Edit')) : l('待配置', 'Setup')}
                  </span>
                </button>

                {expanded ? (
                  <div className="pq-fade-in mb-2 ml-6 mr-1 mt-1 space-y-3 rounded-[8px] border border-[var(--pq-border)] bg-[var(--pq-surface-2)]/60 p-3">
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="space-y-1">
                        <div className="text-[11px] text-[var(--pq-text-muted)]">{l('显示名称', 'Label')}</div>
                        <SettingsInput
                          value={preset.label}
                          onChange={(event) => onQaModelPresetChange(preset.id, { label: event.target.value })}
                          placeholder="DeepSeek / GPT / Gemini"
                        />
                      </label>
                      <label className="space-y-1">
                        <div className="text-[11px] text-[var(--pq-text-muted)]">{l('模型名称', 'Model')}</div>
                        {loadedModels.length > 0 ? (
                          <SettingsSelect
                            value={selectedModelInList ? preset.model : ''}
                            onChange={(event) => {
                              if (event.target.value) {
                                onQaModelPresetChange(preset.id, { model: event.target.value });
                              }
                            }}
                          >
                            <option value="">{preset.model || l('选择模型', 'Select model')}</option>
                            {loadedModels.map((model) => (
                              <option key={model.id} value={model.id}>{model.id}</option>
                            ))}
                          </SettingsSelect>
                        ) : null}
                        <SettingsInput
                          value={preset.model}
                          onChange={(event) => onQaModelPresetChange(preset.id, { model: event.target.value })}
                          placeholder="deepseek-chat"
                        />
                      </label>
                      <label className="space-y-1 sm:col-span-2">
                        <div className="text-[11px] text-[var(--pq-text-muted)]">Base URL</div>
                        <SettingsInput
                          value={preset.baseUrl}
                          onChange={(event) => onQaModelPresetChange(preset.id, { baseUrl: event.target.value })}
                          placeholder="https://api.openai.com"
                        />
                      </label>
                      <label className="space-y-1">
                        <div className="text-[11px] text-[var(--pq-text-muted)]">{l('接口格式', 'Format')}</div>
                        <SettingsSelect
                          value={preset.apiMode}
                          onChange={(event) =>
                            onQaModelPresetChange(preset.id, { apiMode: event.target.value as OpenAICompatibleApiMode })
                          }
                        >
                          {MODEL_API_MODE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {l(option.labelZh, option.labelEn)}
                            </option>
                          ))}
                        </SettingsSelect>
                      </label>
                      <label className="space-y-1">
                        <div className="text-[11px] text-[var(--pq-text-muted)]">API Key</div>
                        <SettingsInput
                          value={preset.apiKey}
                          onChange={(event) => onQaModelPresetChange(preset.id, { apiKey: event.target.value })}
                          type="password"
                          placeholder="sk-..."
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleListModelPresetModels(preset)}
                        disabled={!preset.baseUrl.trim() || Boolean(presetModelListLoadingMap[preset.id])}
                        className="pq-button h-7 gap-1 px-2.5 text-[11.5px] disabled:opacity-50"
                      >
                        <RefreshCw
                          className={clsx('h-3 w-3', presetModelListLoadingMap[preset.id] && 'animate-spin')}
                          strokeWidth={1.9}
                        />
                        <span>{presetModelListLoadingMap[preset.id] ? l('读取中', 'Loading') : l('拉取列表', 'Fetch Models')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleTestModelPreset(preset)}
                        disabled={!configured || Boolean(presetTestLoadingMap[preset.id])}
                        className="pq-button h-7 gap-1 px-2.5 text-[11.5px] disabled:opacity-50"
                      >
                        <TestTube2 className="h-3 w-3" strokeWidth={1.9} />
                        <span>{presetTestLoadingMap[preset.id] ? l('测试中', 'Testing') : l('测试连接', 'Test')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onQaModelPresetRemove(preset.id)}
                        disabled={qaModelPresets.length <= 1}
                        className="ml-auto inline-flex h-7 items-center gap-1 rounded-[5px] px-2 text-[11.5px] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-error-bg)] hover:text-[var(--pq-danger)] disabled:opacity-40"
                      >
                        <Trash2 className="h-3 w-3" strokeWidth={1.9} />
                        <span>{l('删除', 'Delete')}</span>
                      </button>
                    </div>

                    {modelListError ? (
                      <div className="rounded-[5px] bg-[var(--pq-error-bg)] px-2.5 py-1.5 text-[11.5px] text-[var(--pq-error)]">
                        {modelListError}
                      </div>
                    ) : modelListResult ? (
                      <div className="rounded-[5px] bg-[var(--pq-accent-soft)] px-2.5 py-1.5 text-[11.5px] text-[var(--pq-accent)]">
                        {l(`已读取 ${loadedModels.length} 个模型`, `Loaded ${loadedModels.length} models`)}
                      </div>
                    ) : null}

                    {testResult ? (
                      <div
                        className={clsx(
                          'rounded-[5px] px-2.5 py-1.5 text-[11.5px]',
                          testResult.ok
                            ? 'bg-[var(--pq-success-bg)] text-[var(--pq-success)]'
                            : 'bg-[var(--pq-error-bg)] text-[var(--pq-error)]',
                        )}
                      >
                        {testResult.ok ? l('连接正常', 'OK') : l('连接失败', 'Failed')}
                        {testResult.latencyMs ? ` · ${testResult.latencyMs}ms` : ''}
                        {testResult.message ? ` · ${testResult.message}` : ''}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[12px] font-semibold text-[var(--pq-text-muted)]">
          {l('功能绑定', 'Role Bindings')}
        </h3>
        <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
          {modelRoleBindings.map((binding) => {
            const selectedPresetId = settings[binding.settingKey];
            const selectedPreset = resolveModelPreset(qaModelPresets, selectedPresetId);
            const runtimeConfig = getModelRuntimeConfig(settings, binding.runtimeRole);
            const expanded = expandedModelConfigKey === binding.key;

            return (
              <div key={binding.key} className="py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-[13px] font-medium text-[var(--pq-text)]">
                    {binding.title}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <SettingsSelect
                      value={selectedPresetId}
                      onChange={(event) => onSettingChange(binding.settingKey, event.target.value)}
                      className="w-44"
                    >
                      {qaModelPresets.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label || preset.model || l('未命名', 'Unnamed')}
                        </option>
                      ))}
                    </SettingsSelect>
                    <button
                      type="button"
                      onClick={() => setExpandedModelConfigKey(expanded ? null : binding.key)}
                      disabled={!selectedPreset}
                      title={l('参数', 'Params')}
                      className={clsx(
                        'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border transition-colors disabled:opacity-40',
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
                  <div className="pq-fade-in mt-2 grid grid-cols-2 gap-2.5 rounded-[7px] bg-[var(--pq-surface-2)]/70 p-2.5">
                    <label className="space-y-1">
                      <div className="text-[11px] text-[var(--pq-text-muted)]">Temperature</div>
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
                    <label className="space-y-1">
                      <div className="text-[11px] text-[var(--pq-text-muted)]">Reasoning</div>
                      <SettingsSelect
                        value={runtimeConfig.reasoningEffort ?? 'auto'}
                        onChange={(event) =>
                          handleModelRuntimeConfigChange(binding.runtimeRole, {
                            reasoningEffort: event.target.value as ModelReasoningEffort,
                          })
                        }
                      >
                        {MODEL_REASONING_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {l(option.labelZh, option.labelEn)}
                          </option>
                        ))}
                      </SettingsSelect>
                    </label>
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
