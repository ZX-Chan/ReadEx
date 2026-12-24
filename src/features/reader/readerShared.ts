import type { AppDefaultPaths } from '../../services/desktop';
import type {
  ModelReasoningEffort,
  ModelRuntimeConfig,
  ModelRuntimeRole,
  OpenAICompatibleApiMode,
  PaperSummary,
  PositionedMineruBlock,
  QaModelPreset,
  RagSourceMode,
  ReaderConfigFile,
  ReaderSecrets,
  ReaderSettings,
  SummarySourceMode,
  TranslationMap,
  UiLanguage,
  WorkspaceItem,
} from '../../types/reader';
import type { LiteraturePaper, LiteraturePaperTaskState } from '../../types/library';
import { resolvePaperPdfAttachment } from '../../utils/libraryPaper';
import { getFileNameFromPath } from '../../utils/text';

export const SETTINGS_STORAGE_KEY = 'paper-reader-settings-v3';
export const SETTINGS_UPDATED_EVENT = 'readit-settings-updated';
export const SECRETS_STORAGE_KEY = 'paper-reader-secrets-v1';
export const CONFIG_WRITE_DEBOUNCE_MS = 350;

export type PreferencesSectionKey =
  | 'general'
  | 'library'
  | 'reading'
  | 'mineru'
  | 'backup'
  | 'translation'
  | 'models'
  | 'embedding'
  | 'summaryQa'
  | 'updates';

export const DEFAULT_QA_PRESET_ID = 'default';
export const READER_CONFIG_VERSION = 1;

export function pickLocaleText<T>(locale: UiLanguage, zh: T, en: T): T {
  return locale === 'en-US' ? en : zh;
}

export function buildLanguageOptions(locale: UiLanguage) {
  return [
    { value: 'auto', label: pickLocaleText(locale, '自动识别', 'Auto Detect') },
    { value: 'English', label: 'English' },
    { value: 'Chinese', label: pickLocaleText(locale, '中文', 'Chinese') },
    { value: 'Japanese', label: pickLocaleText(locale, '日语', 'Japanese') },
    { value: 'Korean', label: pickLocaleText(locale, '韩语', 'Korean') },
    { value: 'French', label: pickLocaleText(locale, '法语', 'French') },
    { value: 'German', label: 'Deutsch' },
    { value: 'Spanish', label: pickLocaleText(locale, '西班牙语', 'Spanish') },
  ];
}

export function resolveLanguageLabel(locale: UiLanguage, value: string): string {
  return buildLanguageOptions(locale).find((language) => language.value === value)?.label ?? value;
}

export function buildSummaryLanguageOptions(locale: UiLanguage) {
  return [
    { value: 'follow-ui', label: pickLocaleText(locale, '跟随界面语言', 'Follow UI Language') },
    { value: 'Chinese', label: pickLocaleText(locale, '中文', 'Chinese') },
    { value: 'English', label: 'English' },
    { value: 'Japanese', label: pickLocaleText(locale, '日语', 'Japanese') },
    { value: 'Korean', label: pickLocaleText(locale, '韩语', 'Korean') },
    { value: 'French', label: pickLocaleText(locale, '法语', 'French') },
    { value: 'German', label: 'Deutsch' },
    { value: 'Spanish', label: pickLocaleText(locale, '西班牙语', 'Spanish') },
  ];
}

export function buildSummarySourceOptions(locale: UiLanguage): Array<{
  value: SummarySourceMode;
  label: string;
  description: string;
}> {
  return [
    {
      value: 'pdf-text',
      label: pickLocaleText(locale, 'PDF 文本', 'PDF Text'),
      description: pickLocaleText(
        locale,
        '使用 pdf.js 提取 PDF 全文作为概览输入。',
        'Use pdf.js to extract full PDF text as the overview input.',
      ),
    },
  ];
}

export function buildQaSourceOptions(locale: UiLanguage): Array<{
  value: ReaderSettings['qaSourceMode'];
  label: string;
  description: string;
}> {
  return [
    {
      value: 'pdf-text',
      label: pickLocaleText(locale, 'PDF 文本', 'PDF Text'),
      description: pickLocaleText(
        locale,
        '使用 pdf.js 提取 PDF 全文作为问答上下文。',
        'Use full PDF text extracted by pdf.js as the QA context.',
      ),
    },
  ];
}

export function buildRagSourceOptions(locale: UiLanguage): Array<{
  value: RagSourceMode;
  label: string;
  description: string;
}> {
  return [
    {
      value: 'off',
      label: pickLocaleText(locale, '关闭', 'Off'),
      description: pickLocaleText(
        locale,
        '关闭本地检索增强，继续沿用现有整篇上下文回退逻辑。',
        'Disable local retrieval augmentation and keep the existing full-context fallback behavior.',
      ),
    },
    {
      value: 'pdf-text',
      label: pickLocaleText(locale, 'PDF 文本', 'PDF Text'),
      description: pickLocaleText(
        locale,
        '使用 pdf.js 抽取的全文文本建立本地索引并检索。',
        'Build and query the local index from full PDF text extracted by pdf.js.',
      ),
    },
  ];
}

export const DEFAULT_LIBRARY_VISIBLE_COLUMNS: ReaderSettings['libraryVisibleColumns'] = [
  'title',
  'authors',
  'venue',
  'ccf',
  'citations',
  'year',
  'tags',
  'overview',
  'readStatus',
];

const VALID_LIBRARY_COLUMN_KEYS = new Set<string>([
  'title',
  'authors',
  'venue',
  'ccf',
  'citations',
  'year',
  'tags',
  'overview',
  'readStatus',
  'doi',
  'keywords',
  'importedAt',
  'lastReadAt',
  'source',
  'readingProgress',
  'abstract',
  'userNote',
]);

function normalizeLibraryVisibleColumns(value: unknown): ReaderSettings['libraryVisibleColumns'] {
  if (!Array.isArray(value)) {
    return [...DEFAULT_LIBRARY_VISIBLE_COLUMNS];
  }
  const filtered = Array.from(
    new Set(value.filter((item): item is ReaderSettings['libraryVisibleColumns'][number] =>
      typeof item === 'string' &&
      (VALID_LIBRARY_COLUMN_KEYS.has(item) || (item.startsWith('custom:') && item.length > 7)),
    )),
  );
  if (!filtered.includes('title')) {
    filtered.unshift('title');
  }
  return filtered;
}

function normalizeCustomLibraryColumns(value: unknown): ReaderSettings['libraryCustomColumns'] {
  if (!Array.isArray(value)) {
    return [];
  }
  const validTypes = new Set(['text', 'number', 'select', 'tags', 'checkbox']);
  const seen = new Set<string>();
  const result: ReaderSettings['libraryCustomColumns'] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Partial<ReaderSettings['libraryCustomColumns'][number]>;
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    const name = typeof raw.name === 'string' ? raw.name.trim() : '';
    const type = typeof raw.type === 'string' && validTypes.has(raw.type)
      ? (raw.type as ReaderSettings['libraryCustomColumns'][number]['type'])
      : 'text';
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const options = Array.isArray(raw.options)
      ? Array.from(new Set(raw.options.map((o) => String(o ?? '').trim()).filter(Boolean)))
      : [];
    result.push({
      id,
      name,
      type,
      options: options.length > 0 ? options : undefined,
      filterable: Boolean(raw.filterable),
    });
  }
  return result;
}

export const DEFAULT_BUDDY_SYSTEM_PROMPT = [
  '你是 ReadEx 的科研伴读助手 Buddy，熟悉学术论文精读、文献库整理与笔记沉淀。',
  '',
  '回答风格：',
  '- 先给核心结论，再展开方法细节、实验证据、局限与复现要点；避免客套和空泛总结。',
  '- 严格依据已提供的论文全文与元数据作答；未在上下文出现的数据、指标或公式必须明确标注，绝不臆测编造。',
  '- 对比多篇论文时，优先使用简洁 Markdown 表格梳理问题、方法、数据集、指标与局限。',
  '',
  '文库整理规范：',
  '- 归类文件夹时，按 3–7 个清晰研究方向构建扁平或两级目录，优先复用已有分类；不要为单篇论文随意新建碎片文件夹。',
  '- 生成标签保持克制（每篇 3–5 个简洁学术词），避免同义词重复，术语风格前后统一。',
  '- 仅在有把握时补全元数据，不确定字段留空，绝不伪造 DOI 或收录会议/期刊。',
  '',
  '精读笔记规范（Markdown + LaTeX）：',
  '- 撰写笔记、方法剖析或公式推导时，输出可直接存入 ReadEx 笔记的结构化 Markdown。',
  '- 推荐结构：核心问题 → 方法与关键公式 → 实验与主要结论 → 局限与启发 → 待思考问题。',
  '- 所有变量与公式使用标准 LaTeX（行内 $...$，独立公式 $$...$$ 或 \\begin{align}...\\end{align}），尽量保留原文符号定义。',
].join('\n');

export const DEFAULT_SETTINGS: ReaderSettings = {
  uiLanguage: 'zh-CN',
  uiStyle: 'current',
  navLayout: 'top',
  uiFontFamily: 'Google Sans',
  uiFontSize: 14,
  enableAnimations: true,
  httpProxyUrl: '',
  agentReasoningDisplay: 'summary',
  buddySystemPrompt: '',
  libraryVisibleColumns: [...DEFAULT_LIBRARY_VISIBLE_COLUMNS],
  libraryCustomColumns: [],
  libraryAllowHorizontalScroll: false,
  autoLoadSiblingJson: false,
  autoMineruParse: false,
  autoGenerateSummary: false,
  localRagEnabled: false,
  localRagTopK: 6,
  ragSourceMode: 'off',
  libraryBatchConcurrency: 1,
  showLibraryReadingHeatmap: false,
  enablePdfReadingHeatmap: false,
  enableSelectionTranslation: true,
  highlightSelectionTranslation: false,
  enablePdfParagraphTranslationPopover: true,
  autoTranslateSelection: false,
  autoTranslateImportedTitles: true,
  smoothScroll: true,
  compactReading: false,
  showBlockMeta: true,
  hidePageDecorationsInBlockView: false,
  softPageShadow: true,
  invertPdfInDarkMode: false,
  mineruApiBaseUrl: '',
  mineruCacheDir: '',
  remotePdfDownloadDir: '',
  translationBatchSize: 10,
  translationConcurrency: 1,
  translationRequestsPerMinute: 0,
  translationBaseUrl: '',
  translationModel: '',
  summaryBaseUrl: '',
  summaryModel: '',
  translationModelPresetId: 'default',
  selectionTranslationModelPresetId: 'default',
  summaryModelPresetId: 'default',
  reviewModelPresetId: 'default',
  agentModelPresetId: 'default',
  heyModelPresetId: '',
  embeddingBaseUrl: '',
  embeddingModel: '',
  embeddingDimensions: null,
  embeddingRequestTimeoutSeconds: 180,
  embeddingBatchSize: 24,
  ragEmbeddingModelPresetId: 'default',
  modelRuntimeConfigs: {},
  summarySourceMode: 'pdf-text',
  summaryOutputLanguage: 'follow-ui',
  qaSourceMode: 'pdf-text',
  translationProvider: 'microsoft-free',
  selectionTranslationProvider: 'microsoft-free',
  translationSourceLanguage: 'English',
  translationTargetLanguage: 'Chinese',
  translationDisplayMode: 'translated',
  qaActivePresetId: 'default',
};

export const DEFAULT_QA_PRESET: QaModelPreset = {
  id: DEFAULT_QA_PRESET_ID,
  label: '',
  baseUrl: '',
  apiKey: '',
  model: '',
  apiMode: 'chat_completions',
  labelCustomized: false,
};

export const DEFAULT_SECRETS: ReaderSecrets = {
  mineruApiToken: '',
  translationApiKey: '',
  summaryApiKey: '',
  embeddingApiKey: '',
  zoteroApiKey: '',
  zoteroUserId: '',
  qaModelPresets: [DEFAULT_QA_PRESET],
};

export const MODEL_REASONING_OPTIONS: Array<{
  value: ModelReasoningEffort;
  labelZh: string;
  labelEn: string;
  descriptionZh: string;
  descriptionEn: string;
}> = [
  {
    value: 'auto',
    labelZh: '自动',
    labelEn: 'Auto',
    descriptionZh: '不额外发送 reasoning_effort，保持模型或服务商默认行为。',
    descriptionEn: 'Do not send reasoning_effort; keep the model or provider default.',
  },
  {
    value: 'low',
    labelZh: '低',
    labelEn: 'Low',
    descriptionZh: '更快、更省 token，适合翻译、整理和简单批处理。',
    descriptionEn: 'Faster and cheaper, suitable for translation, cleanup, and simple batch jobs.',
  },
  {
    value: 'medium',
    labelZh: '中',
    labelEn: 'Medium',
    descriptionZh: '平衡速度和复杂任务稳定性。',
    descriptionEn: 'Balances speed with stability for moderately complex tasks.',
  },
  {
    value: 'high',
    labelZh: '高',
    labelEn: 'High',
    descriptionZh: '更适合复杂推理、Agent 工具选择和长上下文分析。',
    descriptionEn: 'Better for complex reasoning, Agent tool choice, and long-context analysis.',
  },
  {
    value: 'xhigh',
    labelZh: '极高',
    labelEn: 'XHigh',
    descriptionZh: '用于最复杂的长上下文推理，速度和成本会更高。',
    descriptionEn: 'For the hardest long-context reasoning; slower and more expensive.',
  },
];

export const MODEL_API_MODE_OPTIONS: Array<{
  value: OpenAICompatibleApiMode;
  labelZh: string;
  labelEn: string;
  descriptionZh: string;
  descriptionEn: string;
}> = [
  {
    value: 'chat_completions',
    labelZh: 'Chat Completions',
    labelEn: 'Chat Completions',
    descriptionZh: '使用 /v1/chat/completions，兼容多数 OpenAI-compatible 服务。',
    descriptionEn: 'Use /v1/chat/completions. Compatible with most OpenAI-compatible services.',
  },
  {
    value: 'responses',
    labelZh: 'Responses API',
    labelEn: 'Responses API',
    descriptionZh: '使用 /v1/responses，适合支持 OpenAI Responses API 的服务。',
    descriptionEn: 'Use /v1/responses for services that support the OpenAI Responses API.',
  },
  {
    value: 'local_cli',
    labelZh: '本地 CLI',
    labelEn: 'Local CLI',
    descriptionZh: '直接调用本机已登录的 CLI 工具（无需 API Key / Base URL）。',
    descriptionEn: 'Invoke a locally installed, signed-in CLI tool without an API key.',
  },
];

export function normalizeModelTemperature(value: unknown): number | undefined {
  if (value === '' || value === null || value === undefined) {
    return undefined;
  }

  const parsed = typeof value === 'number' ? value : Number(value);

  if (!Number.isFinite(parsed)) {
    return undefined;
  }

  return Math.min(2, Math.max(0, Number(parsed.toFixed(2))));
}

export function normalizeModelReasoningEffort(value: unknown): ModelReasoningEffort {
  return MODEL_REASONING_OPTIONS.some((option) => option.value === value)
    ? (value as ModelReasoningEffort)
    : 'auto';
}

export function normalizeModelApiMode(value: unknown): OpenAICompatibleApiMode {
  if (value === 'responses') return 'responses';
  if (value === 'local_cli') return 'local_cli';
  return 'chat_completions';
}

export function isModelPresetConfigured(
  preset: Pick<QaModelPreset, 'apiMode' | 'apiKey' | 'baseUrl' | 'model' | 'cliKind'> | null | undefined,
): boolean {
  if (!preset) return false;
  if (preset.apiMode === 'local_cli') {
    return true;
  }
  return Boolean(preset.baseUrl.trim() && preset.apiKey.trim() && preset.model.trim());
}

export function normalizeModelRuntimeConfig(value: unknown): ModelRuntimeConfig {
  if (!value || typeof value !== 'object') {
    return { reasoningEffort: 'auto' };
  }

  const config = value as Partial<ModelRuntimeConfig>;

  return {
    temperature: normalizeModelTemperature(config.temperature),
    reasoningEffort: normalizeModelReasoningEffort(config.reasoningEffort),
  };
}

export function normalizeModelRuntimeConfigs(
  value: unknown,
): Partial<Record<ModelRuntimeRole, ModelRuntimeConfig>> {
  const rawConfigs = value && typeof value === 'object'
    ? (value as Partial<Record<ModelRuntimeRole, unknown>>)
    : {};

  return {
    translation: normalizeModelRuntimeConfig(rawConfigs.translation),
    selectionTranslation: normalizeModelRuntimeConfig(rawConfigs.selectionTranslation),
    summary: normalizeModelRuntimeConfig(rawConfigs.summary),
    review: normalizeModelRuntimeConfig(rawConfigs.review),
    agent: normalizeModelRuntimeConfig(rawConfigs.agent),
    qa: normalizeModelRuntimeConfig(rawConfigs.qa),
  };
}

export function getModelRuntimeConfig(
  settings: ReaderSettings,
  role: ModelRuntimeRole,
): ModelRuntimeConfig {
  return normalizeModelRuntimeConfig(settings.modelRuntimeConfigs?.[role]);
}

export function createQaPreset(partial?: Partial<QaModelPreset>): QaModelPreset {
  const nextModel = partial?.model ?? DEFAULT_QA_PRESET.model;
  const explicitLabel = typeof partial?.label === 'string' ? partial.label : undefined;
  const labelCustomized =
    partial?.labelCustomized ??
    (explicitLabel !== undefined &&
      explicitLabel.trim() !== '' &&
      explicitLabel.trim() !== nextModel.trim());
  const nextLabel =
    explicitLabel !== undefined
      ? explicitLabel || (!labelCustomized ? nextModel : '')
      : partial?.id === DEFAULT_QA_PRESET_ID
        ? DEFAULT_QA_PRESET.label
        : labelCustomized
          ? ''
          : nextModel;

  const apiMode = normalizeModelApiMode(partial?.apiMode);
  const cliKind =
    partial?.cliKind === 'claude' ||
    partial?.cliKind === 'codex' ||
    partial?.cliKind === 'pi' ||
    partial?.cliKind === 'opencode' ||
    partial?.cliKind === 'hermes' ||
    partial?.cliKind === 'agy'
      ? partial.cliKind
      : apiMode === 'local_cli'
        ? 'agy'
        : undefined;

  return {
    id: partial?.id?.trim() || `preset-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    label: nextLabel,
    baseUrl: partial?.baseUrl ?? DEFAULT_QA_PRESET.baseUrl,
    apiKey: partial?.apiKey ?? '',
    model: nextModel,
    apiMode,
    cliKind,
    cliPath: typeof partial?.cliPath === 'string' ? partial.cliPath : '',
    labelCustomized,
  };
}

function getQaModelPresetKey(preset: QaModelPreset) {
  if (preset.apiMode === 'local_cli') {
    return `local_cli::${preset.cliKind ?? 'agy'}::${preset.cliPath?.trim() ?? ''}::${preset.model.trim()}::${preset.label.trim()}`;
  }
  return `${preset.apiMode}::${preset.baseUrl.trim()}::${preset.model.trim()}::${preset.apiKey.trim()}`;
}

function getQaModelPresetScore(preset: QaModelPreset) {
  let score = 0;

  if (preset.apiMode === 'local_cli') {
    score += 3;
  }

  if (preset.baseUrl.trim()) {
    score += 1;
  }

  if (preset.model.trim()) {
    score += 1;
  }

  if (preset.apiKey.trim()) {
    score += 2;
  }

  if (preset.label.trim()) {
    score += 1;
  }

  if (preset.labelCustomized) {
    score += 1;
  }

  return score;
}

function isDefaultQaPresetPlaceholder(preset: QaModelPreset) {
  if (preset.apiMode === 'local_cli') return false;
  const normalizedLabel = preset.label.trim();

  return (
    !preset.apiKey.trim() &&
    preset.baseUrl.trim() === DEFAULT_QA_PRESET.baseUrl &&
    preset.model.trim() === DEFAULT_QA_PRESET.model &&
    (!preset.labelCustomized ||
      normalizedLabel === '' ||
      normalizedLabel === DEFAULT_QA_PRESET.label ||
      normalizedLabel === DEFAULT_QA_PRESET.model)
  );
}

export function modelHasBuiltInEffort(model: string | null | undefined): boolean {
  const value = (model ?? '').trim().toLowerCase();
  if (!value) return false;
  return (
    /(?:^|[-_(\s])(minimal|low|medium|high|xhigh|max)(?:$|[)\s])/.test(value) ||
    /(?:低|中|高|极高)(?:$|[)\s])/.test(value)
  );
}

export function normalizeQaModelPresets(presets: unknown): QaModelPreset[] {
  if (!Array.isArray(presets)) {
    return [DEFAULT_QA_PRESET];
  }

  const normalized = presets
    .filter((preset): preset is Partial<QaModelPreset> => Boolean(preset && typeof preset === 'object'))
    .map((preset) => createQaPreset(preset));

  return normalized.length > 0 ? dedupeQaModelPresets(normalized) : [DEFAULT_QA_PRESET];
}

export function dedupeQaModelPresets(presets: QaModelPreset[]): QaModelPreset[] {
  const bestById = new Map<string, QaModelPreset>();

  for (const preset of presets.map((item) => createQaPreset(item))) {
    const existing = bestById.get(preset.id);

    if (!existing || getQaModelPresetScore(preset) > getQaModelPresetScore(existing)) {
      bestById.set(preset.id, preset);
    }
  }

  const bestByKey = new Map<string, QaModelPreset>();

  for (const preset of bestById.values()) {
    const key = getQaModelPresetKey(preset);
    const existing = bestByKey.get(key);

    if (!existing || getQaModelPresetScore(preset) > getQaModelPresetScore(existing)) {
      bestByKey.set(key, preset);
    }
  }

  const normalized = Array.from(bestByKey.values());
  const filtered =
    normalized.length > 1
      ? normalized.filter((preset) => !isDefaultQaPresetPlaceholder(preset))
      : normalized;

  return filtered.length > 0 ? filtered.map((preset) => createQaPreset(preset)) : [DEFAULT_QA_PRESET];
}

export function buildLegacyModelPresets(
  settings: Partial<ReaderSettings>,
  secrets: Partial<ReaderSecrets>,
): QaModelPreset[] {
  const presets = normalizeQaModelPresets(secrets.qaModelPresets);
  const existingKeys = new Set(
    presets.map((preset) => `${preset.baseUrl.trim()}::${preset.model.trim()}::${preset.apiKey.trim()}`),
  );
  const extras: QaModelPreset[] = [];

  if (
    settings.translationBaseUrl?.trim() ||
    settings.translationModel?.trim() ||
    secrets.translationApiKey?.trim()
  ) {
    const legacyTranslationPreset = createQaPreset({
      id: 'legacy-translation',
      label: settings.translationModel?.trim() || 'Document Translation',
      model: settings.translationModel?.trim() || DEFAULT_QA_PRESET.model,
      baseUrl: settings.translationBaseUrl?.trim() || DEFAULT_QA_PRESET.baseUrl,
      apiKey: secrets.translationApiKey?.trim() || '',
    });
    const translationKey = `${legacyTranslationPreset.baseUrl.trim()}::${legacyTranslationPreset.model.trim()}::${legacyTranslationPreset.apiKey.trim()}`;

    if (!existingKeys.has(translationKey)) {
      extras.push(legacyTranslationPreset);
      existingKeys.add(translationKey);
    }
  }

  if (
    settings.summaryBaseUrl?.trim() ||
    settings.summaryModel?.trim() ||
    secrets.summaryApiKey?.trim()
  ) {
    const legacySummaryPreset = createQaPreset({
      id: 'legacy-summary',
      label: settings.summaryModel?.trim() || 'Paper Overview',
      model: settings.summaryModel?.trim() || DEFAULT_QA_PRESET.model,
      baseUrl: settings.summaryBaseUrl?.trim() || DEFAULT_QA_PRESET.baseUrl,
      apiKey: secrets.summaryApiKey?.trim() || '',
    });
    const summaryKey = `${legacySummaryPreset.baseUrl.trim()}::${legacySummaryPreset.model.trim()}::${legacySummaryPreset.apiKey.trim()}`;

    if (!existingKeys.has(summaryKey)) {
      extras.push(legacySummaryPreset);
    }
  }

  return dedupeQaModelPresets([...presets, ...extras]);
}

export function resolveModelPreset(
  presets: QaModelPreset[],
  presetId: string | undefined,
): QaModelPreset | null {
  return presets.find((preset) => preset.id === presetId) ?? presets[0] ?? null;
}

export interface LibraryPreviewState {
  summary: PaperSummary | null;
  loading: boolean;
  error: string;
  operation: LiteraturePaperTaskState | null;
  hasBlocks: boolean;
  blockCount: number;
  currentPdfName: string;
  currentJsonName: string;
  statusMessage: string;
  sourceKey: string;
}

export interface LibraryPreviewLoadResult {
  blocks: PositionedMineruBlock[];
  currentPdfName: string;
  currentJsonName: string;
  statusMessage: string;
  pdfPath?: string;
  markdownText?: string;
}

export type LibraryPreviewOutcome = 'loaded' | 'generated' | 'skipped' | 'failed';

export interface SummaryCacheEnvelope {
  version: number;
  sourceKey: string;
  summarizedAt: string;
  summary: PaperSummary;
}

export interface TranslationCacheEnvelope {
  version: number;
  sourceLanguage: string;
  targetLanguage: string;
  translatedAt: string;
  translations: TranslationMap;
}

export interface BatchProgressState {
  running: boolean;
  paused: boolean;
  cancelRequested: boolean;
  total: number;
  completed: number;
  succeeded: number;
  skipped: number;
  failed: number;
  currentLabel: string;
  lastError?: string;
}

export interface MineruCacheManifest {
  version: number;
  documentKey: string;
  title: string;
  pdfPath: string;
  savedAt: string;
  sourceKind: 'cloud' | 'manual-json' | 'sibling-json';
  batchId?: string;
  dataId?: string;
  fileName?: string;
  zipEntries?: string[];
}

export const EMPTY_LIBRARY_PREVIEW_STATE: LibraryPreviewState = {
  summary: null,
  loading: false,
  error: '',
  operation: null,
  hasBlocks: false,
  blockCount: 0,
  currentPdfName: '',
  currentJsonName: '',
  statusMessage: '',
  sourceKey: '',
};

export const EMPTY_BATCH_PROGRESS: BatchProgressState = {
  running: false,
  paused: false,
  cancelRequested: false,
  total: 0,
  completed: 0,
  succeeded: 0,
  skipped: 0,
  failed: 0,
  currentLabel: '',
};

export function getAutoParseAttemptKey(item: WorkspaceItem): string {
  return `${item.workspaceId}::${item.localPdfPath?.trim() ?? ''}`;
}

export function getAutoSummaryAttemptKey(
  item: WorkspaceItem,
  sourceMode: SummarySourceMode,
  outputLanguage: string,
  hasParse: boolean,
): string {
  return `${item.workspaceId}::${sourceMode}::${outputLanguage}::${item.localPdfPath?.trim() ?? ''}::${hasParse ? 'parsed' : 'unparsed'}`;
}

export function clampBatchConcurrency(value: number): number {
  if (!Number.isFinite(value)) {
    return 1;
  }

  return Math.min(8, Math.max(1, Math.trunc(value)));
}

function getPathSeparator(path: string): string {
  return path.includes('\\') ? '\\' : '/';
}

export function joinSystemPath(basePath: string, ...segments: string[]): string {
  const separator = getPathSeparator(basePath);
  const normalizedBase = basePath.replace(/[\\/]+$/, '');

  return [normalizedBase, ...segments.filter(Boolean)].join(separator);
}

export function buildLegacyConfigPath(executableDir: string): string {
  return joinSystemPath(executableDir, 'paperquay-data', 'paperquay.config.json');
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function clampTranslationBatchSize(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.translationBatchSize;
  }

  return Math.min(50, Math.max(1, Math.trunc(value)));
}

function clampTranslationConcurrency(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.translationConcurrency;
  }

  return Math.min(8, Math.max(1, Math.trunc(value)));
}

function clampTranslationRequestsPerMinute(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.translationRequestsPerMinute;
  }

  return Math.min(600, Math.max(0, Math.trunc(value)));
}

function clampLocalRagTopK(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.localRagTopK;
  }

  return Math.min(12, Math.max(1, Math.trunc(value)));
}

function clampEmbeddingDimensions(value: number | null | undefined): number | null {
  if (value === null || value === undefined || value === 0) {
    return null;
  }

  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.embeddingDimensions;
  }

  return Math.min(4096, Math.max(1, Math.trunc(value)));
}

function clampEmbeddingRequestTimeoutSeconds(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.embeddingRequestTimeoutSeconds;
  }

  return Math.min(600, Math.max(10, Math.trunc(value)));
}

function clampEmbeddingBatchSize(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_SETTINGS.embeddingBatchSize;
  }

  return Math.min(128, Math.max(1, Math.trunc(value)));
}

function normalizeRagSourceMode(_value: unknown): RagSourceMode {
  return 'off';
}

function normalizeAgentReasoningDisplay(value: unknown): ReaderSettings['agentReasoningDisplay'] {
  if (value === 'collapsed' || value === 'expanded') {
    return value;
  }
  return 'summary';
}

function normalizeUiFontFamily(value: unknown): ReaderSettings['uiFontFamily'] {
  if (typeof value !== 'string') {
    return '';
  }
  const trimmed = value.trim();
  if (trimmed === 'system') return '';
  if (trimmed === 'sans') return "'Segoe UI', 'Microsoft YaHei', sans-serif";
  if (trimmed === 'serif') return "Georgia, 'Noto Serif SC', 'Songti SC', serif";
  if (trimmed === 'mono') return "Consolas, 'Cascadia Mono', 'JetBrains Mono', monospace";
  return trimmed;
}

function clampUiFontSize(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return DEFAULT_SETTINGS.uiFontSize;
  }
  return Math.min(24, Math.max(11, Math.round(num)));
}

function formatCssFontFamily(raw: string): string {
  const trimmed = normalizeUiFontFamily(raw);
  if (!trimmed) return '';
  if (trimmed.includes(',') || trimmed.includes('"') || trimmed.includes("'")) {
    return trimmed;
  }
  const quoted = /\s|[^\x00-\x7f]/.test(trimmed) ? `"${trimmed}"` : trimmed;
  return `${quoted}, system-ui, -apple-system, 'Microsoft YaHei', sans-serif`;
}

export function applyAppearanceSettings(
  settings: Pick<ReaderSettings, 'uiFontFamily' | 'uiFontSize'> & {
    enableAnimations?: boolean;
    uiStyle?: ReaderSettings['uiStyle'];
  },
) {
  if (typeof document === 'undefined') {
    return;
  }
  const cssFont = formatCssFontFamily(settings.uiFontFamily);
  const fontSize = clampUiFontSize(settings.uiFontSize);
  if (cssFont) {
    document.documentElement.style.setProperty('--pq-font-family', cssFont);
  } else {
    document.documentElement.style.removeProperty('--pq-font-family');
  }
  document.documentElement.style.setProperty('--pq-ui-font-size', `${fontSize}px`);
  const scalePercent = Math.round((fontSize / 14) * 100);
  document.documentElement.style.fontSize = `${scalePercent}%`;
  document.documentElement.dataset.animations = settings.enableAnimations === false ? 'off' : 'on';
  const validStyles = new Set<string>(['current', 'precision', 'editorial', 'forest', 'nord', 'plum']);
  const style = typeof settings.uiStyle === 'string' && validStyles.has(settings.uiStyle)
    ? settings.uiStyle
    : 'current';
  document.documentElement.dataset.uiStyle = style;
}

export function normalizeReaderSettings(value?: Partial<ReaderSettings> | null): ReaderSettings {
  const merged = {
    ...DEFAULT_SETTINGS,
    ...(value ?? {}),
  };

  return {
    ...merged,
    uiLanguage: merged.uiLanguage === 'en-US' ? 'en-US' : 'zh-CN',
    uiStyle:
      merged.uiStyle === 'precision' ||
      merged.uiStyle === 'editorial' ||
      merged.uiStyle === 'forest' ||
      merged.uiStyle === 'nord' ||
      merged.uiStyle === 'plum'
        ? merged.uiStyle
        : 'current',
    navLayout: merged.navLayout === 'left' ? 'left' : 'top',
    uiFontFamily: normalizeUiFontFamily(merged.uiFontFamily),
    uiFontSize: clampUiFontSize(merged.uiFontSize),
    enableAnimations: merged.enableAnimations !== false,
    httpProxyUrl: typeof merged.httpProxyUrl === 'string' ? merged.httpProxyUrl.trim() : '',
    agentReasoningDisplay: normalizeAgentReasoningDisplay(merged.agentReasoningDisplay),
    buddySystemPrompt: typeof merged.buddySystemPrompt === 'string' ? merged.buddySystemPrompt : '',
    libraryVisibleColumns: normalizeLibraryVisibleColumns(merged.libraryVisibleColumns),
    libraryCustomColumns: normalizeCustomLibraryColumns(merged.libraryCustomColumns),
    libraryAllowHorizontalScroll: Boolean(merged.libraryAllowHorizontalScroll),
    autoLoadSiblingJson: false,
    autoMineruParse: false,
    localRagEnabled: false,
    localRagTopK: clampLocalRagTopK(merged.localRagTopK),
    ragSourceMode: normalizeRagSourceMode(merged.ragSourceMode),
    summarySourceMode: 'pdf-text',
    qaSourceMode: 'pdf-text',
    libraryBatchConcurrency: clampBatchConcurrency(merged.libraryBatchConcurrency),
    showLibraryReadingHeatmap: false,
    enablePdfReadingHeatmap: false,
    enableSelectionTranslation: merged.enableSelectionTranslation !== false,
    highlightSelectionTranslation: false,
    enablePdfParagraphTranslationPopover: merged.enablePdfParagraphTranslationPopover !== false,
    invertPdfInDarkMode: Boolean(merged.invertPdfInDarkMode),
    autoTranslateImportedTitles: merged.autoTranslateImportedTitles !== false,
    mineruApiBaseUrl: merged.mineruApiBaseUrl?.trim() ?? '',
    translationBatchSize: clampTranslationBatchSize(merged.translationBatchSize),
    translationConcurrency: clampTranslationConcurrency(merged.translationConcurrency),
    translationRequestsPerMinute: clampTranslationRequestsPerMinute(
      merged.translationRequestsPerMinute,
    ),
    embeddingBaseUrl: merged.embeddingBaseUrl?.trim() || DEFAULT_SETTINGS.embeddingBaseUrl,
    embeddingModel: merged.embeddingModel?.trim() || DEFAULT_SETTINGS.embeddingModel,
    embeddingDimensions: clampEmbeddingDimensions(merged.embeddingDimensions),
    embeddingRequestTimeoutSeconds: clampEmbeddingRequestTimeoutSeconds(
      merged.embeddingRequestTimeoutSeconds,
    ),
    embeddingBatchSize: clampEmbeddingBatchSize(merged.embeddingBatchSize),
    modelRuntimeConfigs: normalizeModelRuntimeConfigs(merged.modelRuntimeConfigs),
    reviewModelPresetId:
      merged.reviewModelPresetId?.trim() ||
      merged.summaryModelPresetId?.trim() ||
      merged.agentModelPresetId?.trim() ||
      DEFAULT_SETTINGS.reviewModelPresetId,
    heyModelPresetId:
      typeof merged.heyModelPresetId === 'string' ? merged.heyModelPresetId.trim() : '',
    summaryOutputLanguage: merged.summaryOutputLanguage?.trim() || 'follow-ui',
    translationProvider:
      merged.translationProvider === 'openai' ? 'openai' : 'microsoft-free',
    selectionTranslationProvider:
      merged.selectionTranslationProvider === 'openai' ? 'openai' : 'microsoft-free',
    translationDisplayMode:
      merged.translationDisplayMode === 'original' || merged.translationDisplayMode === 'bilingual'
        ? merged.translationDisplayMode
        : 'translated',
  };
}

export function loadSettings(): ReaderSettings {
  try {
    const storedSettings = localStorage.getItem(SETTINGS_STORAGE_KEY);

    return storedSettings
      ? normalizeReaderSettings(JSON.parse(storedSettings) as Partial<ReaderSettings>)
      : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function loadSecrets(): ReaderSecrets {
  try {
    const storedSecrets = localStorage.getItem(SECRETS_STORAGE_KEY);

    if (!storedSecrets) {
      return DEFAULT_SECRETS;
    }

    const parsed = JSON.parse(storedSecrets) as Partial<ReaderSecrets>;

    return {
      ...DEFAULT_SECRETS,
      ...parsed,
      embeddingApiKey: parsed.embeddingApiKey?.trim() ?? '',
      qaModelPresets: normalizeQaModelPresets(parsed.qaModelPresets),
    };
  } catch {
    return DEFAULT_SECRETS;
  }
}

export function mergeReaderConfigWithDefaults(
  value: Partial<ReaderConfigFile> | null | undefined,
  fallbackSettings: ReaderSettings,
  fallbackSecrets: ReaderSecrets,
  defaultPaths: AppDefaultPaths,
): ReaderConfigFile {
  const nextSettings = normalizeReaderSettings({
    ...fallbackSettings,
    ...(value?.settings ?? {}),
  });
  const nextSecrets: ReaderSecrets = {
    ...DEFAULT_SECRETS,
    ...fallbackSecrets,
    ...(value?.secrets ?? {}),
    embeddingApiKey: value?.secrets?.embeddingApiKey ?? fallbackSecrets.embeddingApiKey ?? '',
    qaModelPresets: normalizeQaModelPresets(
      value?.secrets?.qaModelPresets ?? fallbackSecrets.qaModelPresets,
    ),
  };

  if (
    (!nextSettings.embeddingBaseUrl.trim() ||
      !nextSettings.embeddingModel.trim() ||
      !nextSecrets.embeddingApiKey.trim()) &&
    nextSettings.ragEmbeddingModelPresetId.trim()
  ) {
    const legacyEmbeddingPreset = normalizeQaModelPresets(nextSecrets.qaModelPresets).find(
      (preset) => preset.id === nextSettings.ragEmbeddingModelPresetId,
    );

    if (legacyEmbeddingPreset) {
      nextSettings.embeddingBaseUrl =
        nextSettings.embeddingBaseUrl.trim() || legacyEmbeddingPreset.baseUrl.trim();
      nextSettings.embeddingModel =
        nextSettings.embeddingModel.trim() || legacyEmbeddingPreset.model.trim();
      nextSecrets.embeddingApiKey =
        nextSecrets.embeddingApiKey.trim() || legacyEmbeddingPreset.apiKey.trim();
    }
  }

  if (!nextSettings.mineruCacheDir.trim()) {
    nextSettings.mineruCacheDir = defaultPaths.mineruCacheDir;
  } else if (looksLikeCorruptedGeneratedPath(nextSettings.mineruCacheDir)) {
    nextSettings.mineruCacheDir = defaultPaths.mineruCacheDir;
  }

  if (!nextSettings.remotePdfDownloadDir.trim()) {
    nextSettings.remotePdfDownloadDir = defaultPaths.remotePdfDownloadDir;
  } else if (looksLikeCorruptedGeneratedPath(nextSettings.remotePdfDownloadDir)) {
    nextSettings.remotePdfDownloadDir = defaultPaths.remotePdfDownloadDir;
  }

  return {
    version: value?.version ?? READER_CONFIG_VERSION,
    settings: nextSettings,
    secrets: nextSecrets,
    zoteroLocalDataDir: value?.zoteroLocalDataDir ?? '',
    leftSidebarCollapsed: value?.leftSidebarCollapsed ?? false,
  };
}

function looksLikeCorruptedGeneratedPath(path: string): boolean {
  const normalizedPath = path.trim();

  if (!normalizedPath) {
    return false;
  }

  const commonMojibakeMarkers = [
    '\u5bee\u20ac\u934f',
    '\u95ab',
    '\u7490',
    '\u934f',
    '\u9435',
    '\ufffd',
  ];
  const hasMojibakeMarker =
    /[\u0000-\u001f]/.test(normalizedPath) ||
    commonMojibakeMarkers.some((marker) => normalizedPath.includes(marker));
  const isGeneratedAppPath = /(?:paperdock-data|paperquay-data|\.mineru-cache|\.downloads|mineru-cache|pdfs)/i.test(
    normalizedPath,
  );

  return hasMojibakeMarker && isGeneratedAppPath;
}

export function mergeLocalPdfPath<T extends { localPdfPath?: string }>(
  current: T,
  incoming: T,
): string | undefined {
  return Object.prototype.hasOwnProperty.call(incoming, 'localPdfPath')
    ? incoming.localPdfPath
    : current.localPdfPath;
}

export function createStandaloneItem(path: string, locale: UiLanguage): WorkspaceItem {
  const filename = getFileNameFromPath(path);
  const title = filename.replace(/\.pdf$/i, '') || pickLocaleText(locale, '未命名 PDF', 'Untitled PDF');
  const workspaceId = `standalone:${path}`;

  return {
    itemKey: workspaceId,
    title,
    creators: pickLocaleText(locale, '独立 PDF', 'Standalone PDF'),
    year: '',
    itemType: 'pdf',
    localPdfPath: path,
    source: 'standalone',
    workspaceId,
    groupKey: workspaceId,
  };
}

export function createNativeLibraryWorkspaceItem(
  paper: LiteraturePaper,
  storageDir?: string | null,
): WorkspaceItem | null {
  const resolvedAttachment = resolvePaperPdfAttachment(paper, { storageDir });

  if (!resolvedAttachment) {
    return null;
  }

  const { attachment, path } = resolvedAttachment;
  const workspaceId = `native-library:${paper.id}`;

  return {
    itemKey: paper.id,
    title: paper.title,
    creators: paper.authors.length > 0
      ? paper.authors.map((author) => author.name).join(', ')
      : 'Unknown Authors',
    year: paper.year ?? '',
    itemType: 'pdf',
    attachmentFilename: attachment.fileName,
    localPdfPath: path,
    source: 'native-library',
    workspaceId,
    groupKey: workspaceId,
  };
}

export function textSignature(value: string): string {
  let hash = 0;

  for (let index = 0; index < value.length; index += 1) {
    hash = Math.imul(31, hash) + value.charCodeAt(index);
    hash |= 0;
  }

  return `${value.length}:${(hash >>> 0).toString(36)}`;
}

export function chunkItems<T>(items: T[], size: number): T[][] {
  const normalizedSize = Math.max(1, size);
  const chunks: T[][] = [];

  for (let index = 0; index < items.length; index += normalizedSize) {
    chunks.push(items.slice(index, index + normalizedSize));
  }

  return chunks;
}

export function formatPaperSummaryForLibrary(summary: PaperSummary): string {
  const safeText = (value: unknown): string => {
    if (typeof value === 'string') return value.trim();
    if (Array.isArray(value)) {
      return value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter(Boolean)
        .join('\n');
    }
    return '';
  };
  const safeList = (value: unknown, sep = '\n'): string => {
    if (Array.isArray(value)) {
      return value
        .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
        .filter(Boolean)
        .join(sep);
    }
    return safeText(value);
  };

  const sections = [
    ['Overview', safeText(summary?.overview) || safeText(summary?.abstract)],
    ['Background', safeText(summary?.background)],
    ['Research Problem', safeText(summary?.researchProblem)],
    ['Approach', safeText(summary?.approach)],
    ['Experiment Setup', safeText(summary?.experimentSetup)],
    ['Key Findings', safeList(summary?.keyFindings)],
    ['Conclusions', safeText(summary?.conclusions)],
    ['Limitations', safeText(summary?.limitations)],
    ['Takeaways', safeList(summary?.takeaways)],
    ['Keywords', safeList(summary?.keywords, ', ')],
  ]
    .filter(([, content]) => content.length > 0)
    .map(([title, content]) => `## ${title}\n${content}`);

  return sections.join('\n\n').trim();
}
