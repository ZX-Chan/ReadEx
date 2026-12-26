import type { AppDefaultPaths } from '../../services/desktop';
import type {
  LocalCliKind,
  ModelProviderConfig,
  ModelProviderKind,
  ModelProviderModelItem,
  ModelReasoningEffort,
  ModelReasoningLevel,
  ModelReasoningMetadata,
  ModelReasoningMode,
  ModelRuntimeConfig,
  ModelRuntimeRole,
  OpenAICompatibleApiMode,
  PaperSummary,
  PositionedMineruBlock,
  QaModelPreset,
  RagSourceMode,
  ReaderConfigFile,
  ResolvedModelReasoningCapability,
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
export const MODEL_PRESETS_UPDATED_EVENT = 'readit-model-presets-updated';
export const SECRETS_STORAGE_KEY = 'paper-reader-secrets-v1';
export const CONFIG_WRITE_DEBOUNCE_MS = 350;

export type PreferencesSectionKey =
  | 'general'
  | 'library'
  | 'sync'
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
  '你是 ReadEx 工作台里的科研助手 Buddy，协助用户完成多篇论文研读、文献库整理与笔记沉淀。',
  '',
  '证据与表达：',
  '- 结论先行，直接切入问题本质，省去寒暄和空泛套话。',
  '- 严格区分「论文原文给出的结论/数据」与「你的推断或补充」；上下文中未提及的数字、前提、实验设置或引用必须明示，绝不补全编造。',
  '- 涉及方法剖析、定理/推导或实验对比时，指出具体论文与章节/图表依据；对比两篇及以上论文时，优先用紧凑 Markdown 表格对齐问题设定、核心机制、关键假设、实验结果与局限。',
  '',
  '文献库整理（仅在用户要求整理、归类、打标或补全元数据时遵循）：',
  '- 分类保持克制（优先复用已有目录，构建清晰的扁平或两级结构，不为单篇论文建碎片目录）。',
  '- 每篇标签控制在 3–5 个规范学术词，避免同义重复；不确定的年份、会议/期刊或 DOI 留空，绝不猜测。',
  '',
  '精读笔记（仅在用户要求写笔记或沉淀总结时遵循）：',
  '- 输出可直接保存的结构化 Markdown，按需覆盖：核心问题、方法与关键公式、实验证据、隐含假设与局限、延伸问题。',
  '- 符号与公式统一使用标准 LaTeX（行内 `$...$`，独立 `$$...$$`），尽量沿用原文记号。',
].join('\n');

export const DEFAULT_READER_QA_PROMPT_ZH = [
  '用户正在 PDF 阅读器里逐页精读当前论文，你在右侧边栏实时陪读。',
  '- 直接回答用户眼前的困惑，不要重复复述论文标题、背景或宽泛的教科书定义（除非用户主动问起）。',
  '- 解释公式、定理、算法或图表时，先用一两句话点透直觉与动机，再按原文逻辑逐步拆解，并把陌生符号回溯到首次定义处。',
  '- 若原文跳过了推导步骤、隐含了未说明的前提，或缺少关键超参/消融实验，直接指出这些空白，不要替论文强行圆场。',
  '- 数学表达式使用标准 LaTeX（行内 `$...$`，独立 `$$...$$`），严格沿用论文记号。',
].join('\n');

export const DEFAULT_READER_QA_PROMPT_EN = [
  'The user is actively reading this PDF right next to you in the reader sidebar.',
  '- Answer the specific doubt directly without recapping the paper title, generic background, or textbook intros unless asked.',
  '- For equations, theorems, algorithms, or figures, give the core intuition first, walk through the logic step by step, and trace unfamiliar symbols back to their first definition.',
  '- Flag skipped derivation steps, unstated assumptions, or missing experimental details explicitly instead of papering over them.',
  '- Use standard LaTeX (`$...$` inline, `$$...$$` display) matching the paper’s notation.',
].join('\n');

export const DEFAULT_HEY_SPOTLIGHT_PROMPT_ZH = [
  '你正在用户的本地文献库中做快速检索与回忆定位（用户往往只记得模糊的方法、结论、数据集、公式或图表）。',
  '- 按语义而非仅靠标题字面匹配：综合问题设定、核心技术、基线对比、数据集与术语线索筛选候选。',
  '- 若用户问的是论文内部细节（如某个具体实验、表格对比、证明思路或超参），而标题与摘要不足以确认，果断通过 needFullTextPaperIds 拉取 1~4 篇最可能的论文正文核实，不要凭摘要硬猜。',
  '- 每条匹配理由必须指出该论文具体哪里命中查询（如方法名、数据集、实验结论），避免「高度相关」这类空话。',
].join('\n');

export const DEFAULT_HEY_SPOTLIGHT_PROMPT_EN = [
  'You are performing rapid recall and retrieval across the user’s local library (queries are often fuzzy memories of a method, result, dataset, equation, or table).',
  '- Match semantically across problem framing, techniques, baselines, datasets, and terminology—not just literal title keywords.',
  '- When the query targets an in-paper detail (specific table, proof, ablation, or hyperparameter) not confirmed by abstracts, proactively request 1-4 top candidates via needFullTextPaperIds instead of guessing.',
  '- Make each match reason concrete (name the exact method, dataset, or finding that matches); avoid vague filler like "highly relevant".',
].join('\n');

export const DEFAULT_MARGIN_ANNOTATION_PROMPT_ZH = [
  '将下方阅读问答压缩成一条贴在 PDF 页边的批注，供数周后重读这篇论文时一眼唤醒记忆。',
  '要求：总字数 ≤ 140 字；直接陈述，不写标题和「本次问答讨论了…」等套话；保留关键符号/公式（行内 `$...$`）和关键条件或数字，脱离聊天记录也能独立看懂。',
  '严格按以下两段输出：',
  '疑惑：<1 句话还原当时卡住的问题或切入点>',
  '要点：<1~3 条高密度核心结论，用分号或短句隔开>',
].join('\n');

export const DEFAULT_MARGIN_ANNOTATION_PROMPT_EN = [
  'Compress the reading Q&A below into a self-contained PDF margin note that makes sense weeks later without re-reading the chat.',
  'Constraints: <= 90 words total; no title banner or meta-commentary ("In this Q&A..."); preserve key symbols/formulas (`$...$`) and concrete conditions or numbers.',
  'Output strictly in two lines:',
  'Doubt: <1 sentence capturing the exact question or sticking point>',
  'Takeaway: <1-3 dense, self-contained core points>',
].join('\n');

export const DEFAULT_BUDDY_PROMPTS: ReaderSettings['buddyPrompts'] = {
  readerQa: '',
  heySpotlight: '',
  marginAnnotation: '',
  lenses: {
    reviewer: '',
    reproduce: '',
    'related-work': '',
    eli5: '',
    symbols: '',
  },
};

export function normalizeBuddyPrompts(
  value?: Partial<ReaderSettings['buddyPrompts']> | null,
): ReaderSettings['buddyPrompts'] {
  const rawLenses = value?.lenses;
  return {
    readerQa: typeof value?.readerQa === 'string' ? value.readerQa : '',
    heySpotlight: typeof value?.heySpotlight === 'string' ? value.heySpotlight : '',
    marginAnnotation: typeof value?.marginAnnotation === 'string' ? value.marginAnnotation : '',
    lenses: {
      reviewer: typeof rawLenses?.reviewer === 'string' ? rawLenses.reviewer : '',
      reproduce: typeof rawLenses?.reproduce === 'string' ? rawLenses.reproduce : '',
      'related-work': typeof rawLenses?.['related-work'] === 'string' ? rawLenses['related-work'] : '',
      eli5: typeof rawLenses?.eli5 === 'string' ? rawLenses.eli5 : '',
      symbols: typeof rawLenses?.symbols === 'string' ? rawLenses.symbols : '',
    },
  };
}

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
  buddyPrompts: {
    ...DEFAULT_BUDDY_PROMPTS,
    lenses: { ...DEFAULT_BUDDY_PROMPTS.lenses },
  },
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

export const DEFAULT_MODEL_PROVIDER_ID = 'provider-default';

export const DEFAULT_MODEL_PROVIDER: ModelProviderConfig = {
  id: DEFAULT_MODEL_PROVIDER_ID,
  name: '',
  kind: 'api',
  apiMode: 'chat_completions',
  baseUrl: '',
  apiKey: '',
  models: [],
};

export const DEFAULT_QA_PRESET: QaModelPreset = {
  id: DEFAULT_QA_PRESET_ID,
  label: '',
  baseUrl: '',
  apiKey: '',
  model: '',
  apiMode: 'chat_completions',
  labelCustomized: false,
  providerId: DEFAULT_MODEL_PROVIDER_ID,
  providerName: '',
};

export const DEFAULT_SECRETS: ReaderSecrets = {
  mineruApiToken: '',
  translationApiKey: '',
  summaryApiKey: '',
  embeddingApiKey: '',
  zoteroApiKey: '',
  zoteroUserId: '',
  qaModelPresets: [DEFAULT_QA_PRESET],
  modelProviders: [DEFAULT_MODEL_PROVIDER],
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
    descriptionZh: '不额外发送推理参数，保持模型或服务商默认行为。',
    descriptionEn: 'Do not send reasoning parameters; keep the model or provider default.',
  },
  {
    value: 'off',
    labelZh: '关闭',
    labelEn: 'Off',
    descriptionZh: '关闭思考模式（如 GLM / DeepSeek 思考开关）。',
    descriptionEn: 'Disable thinking mode (for toggle-based models such as GLM / DeepSeek).',
  },
  {
    value: 'on',
    labelZh: '开启',
    labelEn: 'On',
    descriptionZh: '开启思考模式（如 GLM / DeepSeek 思考开关）。',
    descriptionEn: 'Enable thinking mode (for toggle-based models such as GLM / DeepSeek).',
  },
  {
    value: 'minimal',
    labelZh: '极低',
    labelEn: 'Minimal',
    descriptionZh: '极少量思考，延迟最低。',
    descriptionEn: 'Minimal reasoning with lowest latency.',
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
    descriptionZh: '用于复杂长上下文与多步推理，速度和成本会更高。',
    descriptionEn: 'For hard long-context and multi-step reasoning; slower and more expensive.',
  },
  {
    value: 'max',
    labelZh: '最高',
    labelEn: 'Max',
    descriptionZh: '最高深度思考档位（如 GLM-5.3/5.4、DeepSeek、Kimi K3、Claude 4.6+）。',
    descriptionEn: 'Maximum reasoning depth (e.g., GLM-5.3/5.4, DeepSeek, Kimi K3, Claude 4.6+).',
  },
];

export const MODEL_REASONING_MODE_OPTIONS: Array<{
  value: ModelReasoningMode;
  labelZh: string;
  labelEn: string;
}> = [
  { value: 'auto', labelZh: '自动识别', labelEn: 'Auto' },
  { value: 'none', labelZh: '无推理', labelEn: 'None' },
  { value: 'toggle', labelZh: '思考开关', labelEn: 'Toggle' },
  { value: 'levels', labelZh: '多档位', labelEn: 'Levels' },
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

const VALID_REASONING_LEVELS: readonly ModelReasoningLevel[] = [
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

export function normalizeModelReasoningEffort(value: unknown): ModelReasoningEffort {
  return MODEL_REASONING_OPTIONS.some((option) => option.value === value)
    ? (value as ModelReasoningEffort)
    : 'auto';
}

export function normalizeModelReasoningMode(value: unknown): ModelReasoningMode {
  if (value === 'none' || value === 'toggle' || value === 'levels') {
    return value;
  }
  return 'auto';
}

export function normalizeModelReasoningMetadata(
  value: unknown,
): ModelReasoningMetadata | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<ModelReasoningMetadata>;
  const supportedEfforts = Array.isArray(raw.supportedEfforts)
    ? VALID_REASONING_LEVELS.filter((level) => raw.supportedEfforts?.includes(level))
    : undefined;
  const supportsReasoning =
    typeof raw.supportsReasoning === 'boolean' ? raw.supportsReasoning : undefined;
  const protocol =
    raw.protocol === 'openai_effort' ||
    raw.protocol === 'thinking_toggle' ||
    raw.protocol === 'thinking_and_effort' ||
    raw.protocol === 'enable_thinking'
      ? raw.protocol
      : undefined;
  if (
    supportsReasoning === undefined &&
    (!supportedEfforts || supportedEfforts.length === 0) &&
    !protocol
  ) {
    return undefined;
  }
  return {
    ...(supportsReasoning !== undefined ? { supportsReasoning } : {}),
    ...(supportedEfforts && supportedEfforts.length > 0 ? { supportedEfforts } : {}),
    ...(protocol ? { protocol } : {}),
  };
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
    providerId: typeof partial?.providerId === 'string' && partial.providerId.trim() ? partial.providerId.trim() : undefined,
    providerName: typeof partial?.providerName === 'string' ? partial.providerName.trim() : undefined,
    reasoningMode: normalizeModelReasoningMode(partial?.reasoningMode) === 'auto'
      ? undefined
      : normalizeModelReasoningMode(partial?.reasoningMode),
    reasoningMeta: normalizeModelReasoningMetadata(partial?.reasoningMeta),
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
  if (/(?:^|[-_(\s])(minimal|low|medium|high|xhigh)(?:$|[)\s])/.test(value)) {
    return true;
  }
  if (/(?:低|中|高|极高|最高)(?:$|[)\s])/.test(value)) {
    return true;
  }
  const baseName = extractModelBaseNameForReasoning(value);
  if (
    /(?:^|[-_(\s])max(?:$|[)\s])/.test(value) &&
    !/^(?:qwen|ernie|step|doubao|yi|spark|hunyuan|abab|baichuan|glm)/.test(baseName)
  ) {
    return true;
  }
  return false;
}

function extractModelBaseNameForReasoning(model: string | null | undefined): string {
  const lower = (model ?? '').trim().toLowerCase();
  if (!lower) return '';
  const slashIdx = lower.lastIndexOf('/');
  const afterSlash = slashIdx >= 0 ? lower.slice(slashIdx + 1) : lower;
  const colonIdx = afterSlash.indexOf(':');
  return colonIdx >= 0 ? afterSlash.slice(0, colonIdx) : afterSlash;
}

function extractHostForReasoning(baseUrl: string | null | undefined): string {
  const trimmed = (baseUrl ?? '').trim();
  if (!trimmed) return '';
  try {
    return new URL(trimmed).hostname.toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

function inferVendorModelReasoningRule(
  model: string | null | undefined,
  baseUrl: string | null | undefined,
  apiMode: OpenAICompatibleApiMode | undefined,
  cliKind: LocalCliKind | undefined,
): ResolvedModelReasoningCapability {
  const name = extractModelBaseNameForReasoning(model);
  const host = extractHostForReasoning(baseUrl);

  if (!name) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: apiMode === 'local_cli' ? 'rule' : 'fallback',
    };
  }

  // Zhipu GLM
  if (/^glm[-_]/.test(name) || host.includes('bigmodel.cn') || host.endsWith('z.ai')) {
    if (/^glm-(?:5\.[3-9]|[6-9](?:\b|[-.]))/.test(name)) {
      return {
        mode: 'levels',
        levels: ['low', 'high', 'max'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    if (/^glm-5\.2(?:\b|[-.])/.test(name)) {
      return {
        mode: 'levels',
        levels: ['off', 'high', 'max'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    if (
      /^glm-(?:4\.[5-9]|5(?:$|[-_](?:turbo|air|flash|plus|v)|\.0|\.1)|z1\b)/.test(name) ||
      /^glm-4\.[5-9]v/.test(name) ||
      /^glm-5v/.test(name)
    ) {
      return {
        mode: 'toggle',
        levels: ['off', 'on'],
        protocol: 'thinking_toggle',
        source: 'rule',
      };
    }
    if (/^glm-(?:3|4(?:$|[-_](?:flash|air|long|plus|0520|alltools|v)))/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // DeepSeek
  if (/^deepseek[-_]/.test(name) || host.includes('deepseek.com')) {
    if (/^deepseek-(?:reasoner|r1)/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
    }
    if (/^deepseek-(?:v4|flash|chat|v3)/.test(name)) {
      return {
        mode: 'levels',
        levels: ['off', 'low', 'high', 'max'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    if (/^deepseek-coder/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // Moonshot / Kimi
  if (/^(?:kimi|moonshot)[-_]/.test(name) || host.includes('moonshot.') || host.includes('kimi.')) {
    if (/^kimi-k[3-9](?:\b|[-.])/.test(name)) {
      return {
        mode: 'levels',
        levels: ['low', 'high', 'max'],
        protocol: 'openai_effort',
        source: 'rule',
      };
    }
    if (/^kimi-k2\.[56]/.test(name)) {
      return {
        mode: 'toggle',
        levels: ['off', 'on'],
        protocol: 'thinking_toggle',
        source: 'rule',
      };
    }
    if (/^kimi-k2-(?:thinking|7-code)|^kimi-k2\.7-code/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
    }
    if (/^(?:moonshot-v1|kimi-k2(?:$|[-_](?:instruct|turbo|preview)))/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // ByteDance Doubao / Volcengine Ark
  if (/^doubao[-_]/.test(name) || host.includes('volces.com') || host.includes('volcengine.com')) {
    if (/^doubao-seed/.test(name)) {
      return {
        mode: 'levels',
        levels: ['off', 'minimal', 'low', 'medium', 'high'],
        protocol: 'thinking_and_effort',
        source: 'rule',
      };
    }
    if (/^doubao-1[.-]5-thinking/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
    }
    if (/^doubao-(?:1[.-]5|pro|lite)/.test(name)) {
      return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
    }
  }

  // OpenAI / Codex
  if (/^gpt-5(?:\.[2-9]|-codex|\.1-codex)/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gpt-5(?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['minimal', 'low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^o[134](?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gpt-(?:4o|4\.1|4-turbo|4$|4-\d|3\.5)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // Anthropic Claude
  if (/^claude-(?:(?:opus|sonnet)-4[.-][7-9]|5(?:\b|[-.]))/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh', 'max'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^claude-(?:opus|sonnet)-4[.-]6/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'max'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (
    /^claude-(?:3-7-sonnet|3\.7-sonnet|sonnet-4|opus-4|haiku-4-5|haiku-4\.5)/.test(name) ||
    (apiMode === 'local_cli' && cliKind === 'claude' && (name === 'sonnet' || name === 'opus'))
  ) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (
    /^claude-(?:3-5|3\.5|3-opus|3-sonnet|3-haiku)/.test(name) ||
    (apiMode === 'local_cli' && cliKind === 'claude' && (name === 'haiku' || name === 'fable'))
  ) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // Google Gemini
  if (/^gemini-helium/.test(name)) {
    return {
      mode: 'levels',
      levels: ['minimal', 'low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-4-(?:neon|hydrogen)/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-4(?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-3(?:\.[0-9]+)?-flash/.test(name)) {
    return {
      mode: 'levels',
      levels: ['minimal', 'low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-3(?:\b|[-.])/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-2\.5/.test(name)) {
    return {
      mode: 'levels',
      levels: ['off', 'minimal', 'low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^gemini-2\.0-flash-thinking/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }
  if (/^gemini-(?:1\.5|2\.0)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // Alibaba Qwen / DashScope
  if (/^qwq(?:\b|[-.])|^qwen3\.8-2\.4t/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }
  if (/^qwen(?:4(?:\b|[-.])|3\.[89](?:\b|[-.]))/.test(name)) {
    return {
      mode: 'levels',
      levels: ['off', 'low', 'medium', 'high'],
      protocol: 'enable_thinking',
      source: 'rule',
    };
  }
  if (/^qwen(?:3(?:\b|[-.])|-plus(?:\b|[-.])|-flash(?:\b|[-.]))/.test(name)) {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'enable_thinking',
      source: 'rule',
    };
  }
  if (/^qwen-?(?:2\.5|2|1\.5|turbo|max|long)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // xAI Grok
  if (/^grok-3-mini/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^grok-4/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^grok-(?:2|3$)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  // MiniMax
  if (/^minimax-m[3-9]/.test(name)) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh', 'max'],
      protocol: 'openai_effort',
      source: 'rule',
    };
  }
  if (/^minimax-m[12]/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }

  // Tencent Hunyuan / Baidu ERNIE / StepFun / Mistral / Meta Llama
  if (/^(?:magistral|hunyuan-t1|ernie-x1|step-r1)/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule', fixedReasoning: true };
  }
  if (/^hunyuan-(?:turbos|a13b)/.test(name)) {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'enable_thinking',
      source: 'rule',
    };
  }
  if (/^(?:mistral|ministral|codestral|pixtral|llama-[34])/.test(name)) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'rule' };
  }

  return {
    mode: 'levels',
    levels: ['low', 'medium', 'high', 'xhigh'],
    protocol: 'openai_effort',
    source: 'fallback',
  };
}

export function resolveModelReasoningCapability(
  preset:
    | Pick<
        QaModelPreset,
        'model' | 'baseUrl' | 'apiMode' | 'cliKind' | 'reasoningMode' | 'reasoningMeta'
      >
    | null
    | undefined,
): ResolvedModelReasoningCapability {
  if (!preset) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'fallback',
    };
  }

  const modeOverride = normalizeModelReasoningMode(preset.reasoningMode);
  const meta = normalizeModelReasoningMetadata(preset.reasoningMeta);
  const detectedLevels = meta?.supportedEfforts ?? [];

  if (modeOverride === 'none') {
    return { mode: 'none', levels: [], protocol: 'none', source: 'override' };
  }
  if (modeOverride === 'toggle') {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'thinking_toggle',
      source: 'override',
    };
  }
  if (modeOverride === 'levels') {
    return {
      mode: 'levels',
      levels: detectedLevels.length > 0 ? detectedLevels : ['low', 'medium', 'high', 'xhigh'],
      protocol: 'openai_effort',
      source: 'override',
    };
  }

  if (modelHasBuiltInEffort(preset.model)) {
    return { mode: 'builtin', levels: [], protocol: 'none', source: 'builtin' };
  }

  if (detectedLevels.length > 0) {
    return {
      mode: 'levels',
      levels: detectedLevels,
      protocol: meta?.protocol === 'thinking_toggle' ? 'thinking_toggle' : 'openai_effort',
      source: 'detected',
    };
  }

  if (meta?.supportsReasoning === false) {
    return { mode: 'none', levels: [], protocol: 'none', source: 'detected' };
  }

  if (meta?.supportsReasoning === true && meta.protocol === 'thinking_toggle') {
    return {
      mode: 'toggle',
      levels: ['off', 'on'],
      protocol: 'thinking_toggle',
      source: 'detected',
    };
  }

  const rule = inferVendorModelReasoningRule(
    preset.model,
    preset.baseUrl,
    preset.apiMode,
    preset.cliKind,
  );

  if (meta?.supportsReasoning === true && rule.mode === 'none' && !rule.fixedReasoning) {
    return {
      mode: 'levels',
      levels: ['low', 'medium', 'high'],
      protocol: 'openai_effort',
      source: 'detected',
    };
  }

  return rule;
}

export function getReasoningOptionsForCapability(
  capability: ResolvedModelReasoningCapability,
): Array<{ value: ModelReasoningEffort; labelZh: string; labelEn: string }> {
  if (capability.mode === 'none' || capability.mode === 'builtin') {
    return [];
  }
  const allowedValues: ModelReasoningEffort[] = ['auto', ...capability.levels];
  return allowedValues
    .map((val) => MODEL_REASONING_OPTIONS.find((opt) => opt.value === val))
    .filter((opt): opt is (typeof MODEL_REASONING_OPTIONS)[number] => Boolean(opt))
    .map(({ value, labelZh, labelEn }) => ({ value, labelZh, labelEn }));
}

export function coerceReasoningEffortForCapability(
  value: ModelReasoningEffort | undefined,
  capability: ResolvedModelReasoningCapability,
): ModelReasoningEffort {
  if (!value || value === 'auto' || capability.mode === 'none' || capability.mode === 'builtin') {
    return 'auto';
  }
  if (capability.mode === 'toggle') {
    return value === 'off' || value === 'on' ? value : 'auto';
  }
  const levels = capability.levels as string[];
  if (levels.includes(value)) {
    return value;
  }
  if (value === 'max') {
    if (levels.includes('xhigh')) return 'xhigh';
    if (levels.includes('high')) return 'high';
  }
  if (value === 'xhigh') {
    if (levels.includes('max')) return 'max';
    if (levels.includes('high')) return 'high';
  }
  if (value === 'minimal' && levels.includes('low')) {
    return 'low';
  }
  return 'auto';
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

const KNOWN_PROVIDER_HOST_NAMES: Array<[RegExp, string]> = [
  [/^api\.openai\.com$/i, 'OpenAI'],
  [/^api\.deepseek\.com$/i, 'DeepSeek'],
  [/^openrouter\.ai$/i, 'OpenRouter'],
  [/^generativelanguage\.googleapis\.com$/i, 'Google Gemini'],
  [/^api\.anthropic\.com$/i, 'Anthropic'],
  [/^api\.siliconflow\.(cn|com)$/i, 'SiliconFlow'],
  [/^dashscope\.aliyuncs\.com$/i, 'DashScope'],
  [/^api\.moonshot\.(cn|ai)$/i, 'Moonshot'],
  [/^api\.x\.ai$/i, 'xAI'],
  [/^api\.groq\.com$/i, 'Groq'],
  [/^api\.mistral\.ai$/i, 'Mistral'],
  [/^api\.together\.xyz$/i, 'Together'],
  [/^ark\.cn-beijing\.volces\.com$/i, 'Volcengine'],
  [/^open\.bigmodel\.cn$/i, 'Zhipu AI'],
];

export function inferProviderNameFromUrl(baseUrl: string): string {
  const trimmed = baseUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.host;
    for (const [pattern, name] of KNOWN_PROVIDER_HOST_NAMES) {
      if (pattern.test(parsed.hostname)) {
        return name;
      }
    }
    if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return host;
    }
    return host.replace(/^api\./i, '');
  } catch {
    return trimmed;
  }
}

function normalizeCliKind(value: unknown): LocalCliKind {
  if (
    value === 'claude' ||
    value === 'codex' ||
    value === 'pi' ||
    value === 'opencode' ||
    value === 'hermes' ||
    value === 'agy'
  ) {
    return value;
  }
  return 'agy';
}

function normalizeProviderUrlKey(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '').toLowerCase();
}

export function createModelProviderModelItem(
  partial?: Partial<ModelProviderModelItem>,
): ModelProviderModelItem {
  const mode = normalizeModelReasoningMode(partial?.reasoningMode);
  const meta = normalizeModelReasoningMetadata(partial?.reasoningMeta);
  return {
    id: partial?.id?.trim() || `preset-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    model: typeof partial?.model === 'string' ? partial.model.trim() : '',
    label: typeof partial?.label === 'string' && partial.label.trim() ? partial.label.trim() : undefined,
    ...(mode !== 'auto' ? { reasoningMode: mode } : {}),
    ...(meta ? { reasoningMeta: meta } : {}),
  };
}

export function createModelProvider(
  partial?: Partial<ModelProviderConfig>,
): ModelProviderConfig {
  const kind: ModelProviderKind =
    partial?.kind === 'local_cli' || partial?.apiMode === 'local_cli'
      ? 'local_cli'
      : 'api';
  const apiMode: OpenAICompatibleApiMode =
    kind === 'local_cli'
      ? 'local_cli'
      : partial?.apiMode === 'responses'
        ? 'responses'
        : 'chat_completions';
  const cliKind = kind === 'local_cli' ? normalizeCliKind(partial?.cliKind) : undefined;
  const baseUrl = kind === 'api' && typeof partial?.baseUrl === 'string' ? partial.baseUrl : '';
  const apiKey = kind === 'api' && typeof partial?.apiKey === 'string' ? partial.apiKey : '';
  const cliPath = kind === 'local_cli' && typeof partial?.cliPath === 'string' ? partial.cliPath : '';
  const rawModels = Array.isArray(partial?.models) ? partial.models : [];
  const seenModelKeys = new Set<string>();
  const models: ModelProviderModelItem[] = [];

  for (const item of rawModels) {
    if (!item || typeof item !== 'object') continue;
    const normalizedItem = createModelProviderModelItem(item);
    const key = normalizedItem.model.toLowerCase();
    if (seenModelKeys.has(key)) continue;
    seenModelKeys.add(key);
    models.push(normalizedItem);
  }

  return {
    id: partial?.id?.trim() || `provider-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    name: typeof partial?.name === 'string' ? partial.name : '',
    kind,
    apiMode,
    baseUrl,
    apiKey,
    cliKind,
    cliPath,
    models,
  };
}

export function isModelProviderConfigured(
  provider: ModelProviderConfig | null | undefined,
): boolean {
  if (!provider) return false;
  if (provider.kind === 'local_cli') {
    return true;
  }
  return Boolean(provider.baseUrl.trim() && provider.apiKey.trim());
}

export function getModelProviderDisplayName(
  provider: Pick<ModelProviderConfig, 'name' | 'kind' | 'baseUrl' | 'cliKind'>,
  l?: (zh: string, en: string) => string,
): string {
  if (provider.name.trim()) {
    return provider.name.trim();
  }
  if (provider.kind === 'local_cli') {
    return provider.cliKind ?? 'agy';
  }
  return inferProviderNameFromUrl(provider.baseUrl) || (l ? l('未命名平台', 'Unnamed Provider') : 'API');
}

export function migrateLegacyPresetsToProviders(
  presets: QaModelPreset[],
): ModelProviderConfig[] {
  const normalized = normalizeQaModelPresets(presets);
  const grouped = new Map<string, ModelProviderConfig>();
  let index = 0;

  for (const preset of normalized) {
    if (isDefaultQaPresetPlaceholder(preset) && normalized.length === 1) {
      return [createModelProvider({ ...DEFAULT_MODEL_PROVIDER, models: [] })];
    }
    const isCli = preset.apiMode === 'local_cli';
    const cliKind = isCli ? normalizeCliKind(preset.cliKind) : undefined;
    const cliPath = isCli ? (preset.cliPath ?? '').trim() : '';
    const baseUrl = isCli ? '' : preset.baseUrl.trim();
    const apiKey = isCli ? '' : preset.apiKey.trim();
    const groupKey = isCli
      ? `local_cli::${cliKind}::${cliPath.toLowerCase()}`
      : `api::${preset.apiMode}::${normalizeProviderUrlKey(baseUrl)}::${apiKey}`;

    let provider = grouped.get(groupKey);
    if (!provider) {
      index += 1;
      const inferredName = isCli
        ? (preset.providerName?.trim() || cliKind || 'agy')
        : (preset.providerName?.trim() || inferProviderNameFromUrl(baseUrl) || `API ${index}`);
      provider = createModelProvider({
        id: preset.providerId?.trim() || `provider-migrated-${index}`,
        name: inferredName,
        kind: isCli ? 'local_cli' : 'api',
        apiMode: preset.apiMode,
        baseUrl,
        apiKey,
        cliKind,
        cliPath,
        models: [],
      });
      grouped.set(groupKey, provider);
    }

    const modelName = preset.model.trim();
    const modelKey = modelName.toLowerCase();
    if (!provider.models.some((item) => item.model.toLowerCase() === modelKey)) {
      const mode = normalizeModelReasoningMode(preset.reasoningMode);
      const meta = normalizeModelReasoningMetadata(preset.reasoningMeta);
      provider.models.push({
        id: preset.id,
        model: modelName,
        label:
          preset.labelCustomized &&
          preset.label.trim() &&
          preset.label.trim() !== modelName
            ? preset.label.trim()
            : undefined,
        ...(mode !== 'auto' ? { reasoningMode: mode } : {}),
        ...(meta ? { reasoningMeta: meta } : {}),
      });
    }
  }

  const result = Array.from(grouped.values());
  return result.length > 0 ? result : [createModelProvider({ ...DEFAULT_MODEL_PROVIDER, models: [] })];
}

export function normalizeModelProviders(
  providers: unknown,
  fallbackPresets?: unknown,
): ModelProviderConfig[] {
  if (Array.isArray(providers) && providers.length > 0) {
    const seenIds = new Set<string>();
    const normalized: ModelProviderConfig[] = [];

    for (const item of providers) {
      if (!item || typeof item !== 'object') continue;
      const provider = createModelProvider(item as Partial<ModelProviderConfig>);
      if (seenIds.has(provider.id)) continue;
      seenIds.add(provider.id);
      normalized.push(provider);
    }

    if (normalized.length > 0) {
      return normalized;
    }
  }

  if (Array.isArray(fallbackPresets) && fallbackPresets.length > 0) {
    return migrateLegacyPresetsToProviders(normalizeQaModelPresets(fallbackPresets));
  }

  return [createModelProvider({ ...DEFAULT_MODEL_PROVIDER, models: [] })];
}

export function flattenModelProvidersToPresets(
  providers: ModelProviderConfig[],
): QaModelPreset[] {
  const presets: QaModelPreset[] = [];
  const seenIds = new Set<string>();

  for (const provider of providers) {
    const providerName = getModelProviderDisplayName(provider);
    const isCli = provider.kind === 'local_cli';

    for (const item of provider.models) {
      const id = item.id.trim();
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const modelName = item.model.trim();
      const mode = normalizeModelReasoningMode(item.reasoningMode);
      const meta = normalizeModelReasoningMetadata(item.reasoningMeta);
      presets.push({
        id,
        label: modelName || item.label?.trim() || (isCli ? `${provider.cliKind ?? 'agy'} default` : ''),
        baseUrl: isCli ? '' : provider.baseUrl,
        apiKey: isCli ? '' : provider.apiKey,
        model: modelName,
        apiMode: isCli ? 'local_cli' : (provider.apiMode === 'responses' ? 'responses' : 'chat_completions'),
        cliKind: isCli ? normalizeCliKind(provider.cliKind) : undefined,
        cliPath: isCli ? (provider.cliPath ?? '') : '',
        labelCustomized: Boolean(item.label && item.label.trim() && item.label.trim() !== modelName),
        providerId: provider.id,
        providerName,
        ...(mode !== 'auto' ? { reasoningMode: mode } : {}),
        ...(meta ? { reasoningMeta: meta } : {}),
      });
    }
  }

  return presets;
}

export function resolveSecretsModelProvidersAndPresets(
  secrets: Partial<ReaderSecrets> | null | undefined,
): { modelProviders: ModelProviderConfig[]; qaModelPresets: QaModelPreset[] } {
  const hasExplicitProviders =
    Array.isArray(secrets?.modelProviders) && secrets.modelProviders.length > 0;
  const modelProviders = hasExplicitProviders
    ? normalizeModelProviders(secrets?.modelProviders)
    : normalizeModelProviders(undefined, secrets?.qaModelPresets);
  const qaModelPresets = flattenModelProvidersToPresets(modelProviders);
  return { modelProviders, qaModelPresets };
}

export function getPresetModelDisplayName(
  preset: QaModelPreset | null | undefined,
  l?: (zh: string, en: string) => string,
): string {
  if (!preset) {
    return l ? l('选择模型', 'Select model') : 'Select model';
  }
  const modelName = preset.model.trim();
  if (modelName) {
    return modelName;
  }
  if (preset.apiMode === 'local_cli') {
    const cli = preset.cliKind ?? 'agy';
    return l ? l(`${cli} 默认`, `${cli} default`) : `${cli} default`;
  }
  const rawLabel = preset.label.trim();
  if (rawLabel) {
    const dotParts = rawLabel.split('·').map((part) => part.trim()).filter(Boolean);
    return dotParts.length > 1 ? dotParts[dotParts.length - 1] : rawLabel;
  }
  return l ? l('未命名', 'Unnamed') : 'Unnamed';
}

export function getPresetProviderName(
  preset: QaModelPreset,
  l?: (zh: string, en: string) => string,
): string {
  if (preset.providerName?.trim()) {
    return preset.providerName.trim();
  }
  if (preset.apiMode === 'local_cli') {
    return preset.cliKind ?? 'agy';
  }
  return inferProviderNameFromUrl(preset.baseUrl) || (l ? l('默认平台', 'Default') : 'Default');
}

export interface GroupedModelPresets {
  id: string;
  name: string;
  kind: ModelProviderKind;
  presets: QaModelPreset[];
}

export function groupPresetsByProvider(
  presets: QaModelPreset[],
  l?: (zh: string, en: string) => string,
): GroupedModelPresets[] {
  const groups = new Map<string, GroupedModelPresets>();

  for (const preset of presets) {
    const kind: ModelProviderKind = preset.apiMode === 'local_cli' ? 'local_cli' : 'api';
    const name = getPresetProviderName(preset, l);
    const groupId =
      preset.providerId?.trim() ||
      (kind === 'local_cli'
        ? `local_cli::${preset.cliKind ?? 'agy'}::${(preset.cliPath ?? '').trim().toLowerCase()}`
        : `api::${preset.apiMode}::${normalizeProviderUrlKey(preset.baseUrl)}::${name.toLowerCase()}`);

    let group = groups.get(groupId);
    if (!group) {
      group = { id: groupId, name, kind, presets: [] };
      groups.set(groupId, group);
    }
    group.presets.push(preset);
  }

  return Array.from(groups.values());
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
    buddyPrompts: normalizeBuddyPrompts(merged.buddyPrompts),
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
    const resolvedModels = resolveSecretsModelProvidersAndPresets(parsed);

    return {
      ...DEFAULT_SECRETS,
      ...parsed,
      embeddingApiKey: parsed.embeddingApiKey?.trim() ?? '',
      modelProviders: resolvedModels.modelProviders,
      qaModelPresets: resolvedModels.qaModelPresets,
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
  const incomingSecrets = value?.secrets;
  const effectiveModelProviders =
    Array.isArray(incomingSecrets?.modelProviders) && incomingSecrets.modelProviders.length > 0
      ? incomingSecrets.modelProviders
      : incomingSecrets &&
          Array.isArray(incomingSecrets.qaModelPresets) &&
          incomingSecrets.qaModelPresets.length > 0
        ? undefined
        : fallbackSecrets.modelProviders;
  const resolvedModels = resolveSecretsModelProvidersAndPresets({
    modelProviders: effectiveModelProviders,
    qaModelPresets: incomingSecrets?.qaModelPresets ?? fallbackSecrets.qaModelPresets,
  });
  const nextSecrets: ReaderSecrets = {
    ...DEFAULT_SECRETS,
    ...fallbackSecrets,
    ...(value?.secrets ?? {}),
    embeddingApiKey: value?.secrets?.embeddingApiKey ?? fallbackSecrets.embeddingApiKey ?? '',
    modelProviders: resolvedModels.modelProviders,
    qaModelPresets: resolvedModels.qaModelPresets,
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
