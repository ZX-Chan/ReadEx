import {
  DEFAULT_QA_PRESET_ID,
  DEFAULT_SETTINGS,
  SECRETS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  isModelPresetConfigured,
  normalizeReaderSettings,
  resolveModelPreset,
  resolveSecretsModelProvidersAndPresets,
} from '../reader/readerShared';
import {
  askDocumentOpenAICompatible,
  askDocumentOpenAICompatibleStream,
  cancelDocumentQaStream,
} from '../../services/qa';
import { readReaderConfigFile } from '../../services/readerConfig';
import type { LiteraturePaper } from '../../types/library';
import type {
  QaModelPreset,
  ReaderConfigFile,
  ReaderSecrets,
  ReaderSettings,
} from '../../types/reader';
import {
  matrixEvidence,
  parseMatrixAiResponse,
  type MatrixAiParsedResult,
} from './graphUtils';

function readStorageJson<T>(key: string): Partial<T> {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<T>) : {};
  } catch {
    return {};
  }
}

export async function resolveGraphAiPreset(): Promise<{
  preset: QaModelPreset | null;
  settings: ReaderSettings;
}> {
  let persisted: Partial<ReaderConfigFile> | null = null;
  try {
    persisted = await readReaderConfigFile();
  } catch {
    persisted = null;
  }

  const storedSettings = readStorageJson<ReaderSettings>(SETTINGS_STORAGE_KEY);
  const storedSecrets = readStorageJson<ReaderSecrets>(SECRETS_STORAGE_KEY);
  const settings = normalizeReaderSettings({
    ...DEFAULT_SETTINGS,
    ...(persisted?.settings ?? {}),
    ...storedSettings,
  });
  const secrets = {
    ...(persisted?.secrets ?? {}),
    ...storedSecrets,
  };
  const presets = resolveSecretsModelProvidersAndPresets(secrets).qaModelPresets;
  const preset =
    resolveModelPreset(presets, settings.qaActivePresetId) ??
    resolveModelPreset(presets, settings.agentModelPresetId) ??
    resolveModelPreset(presets, settings.summaryModelPresetId) ??
    resolveModelPreset(presets, DEFAULT_QA_PRESET_ID) ??
    presets.find((item) => isModelPresetConfigured(item)) ??
    null;

  return { preset, settings };
}

export async function streamRelatedWorkOutline(params: {
  preset: QaModelPreset;
  title: string;
  systemContext: string;
  userPrompt: string;
  locale: 'zh-CN' | 'en-US';
  onRequestId?: (requestId: string) => void;
  onDelta?: (fullText: string) => void;
}): Promise<string> {
  const { preset, title, systemContext, userPrompt, locale, onRequestId, onDelta } = params;
  return askDocumentOpenAICompatibleStream(
    {
      baseUrl: preset.baseUrl,
      apiKey: preset.apiKey.trim(),
      model: preset.model,
      apiMode: preset.apiMode,
      cliKind: preset.cliKind,
      cliPath: preset.cliPath,
      answerRenderMode: 'markdown',
      temperature: 0.35,
      reasoningEffort: 'medium',
      reasoningMode: preset.reasoningMode,
      reasoningMeta: preset.reasoningMeta,
      responseLanguage: locale === 'en-US' ? 'English' : 'Chinese',
      title,
      purpose: 'related-work',
      documentText: systemContext,
      blocks: [],
      messages: [
        {
          id: `rw-${Date.now()}`,
          role: 'user',
          content: userPrompt,
          createdAt: Date.now(),
        },
      ],
    },
    {
      onRequestId,
      onDelta: (_delta, fullText) => onDelta?.(fullText),
    },
  );
}

export async function runMatrixAiComparison(params: {
  preset: QaModelPreset;
  papers: LiteraturePaper[];
  locale: 'zh-CN' | 'en-US';
}): Promise<MatrixAiParsedResult> {
  const { preset, papers, locale } = params;
  const isEn = locale === 'en-US';

  const { paperDossier } = matrixEvidence(papers, locale);

  const prompt = isEn
    ? [
        'Analyze the selected papers in the document context and output ONLY a valid JSON object (no markdown fences needed, or a single ```json block) with this exact schema:',
        '{',
        '  "rows": [',
        '    {',
        '      "paperId": "<exact paperId>",',
        '      "problem": "<concise core problem tackled, 1-2 sentences>",',
        '      "method": "<concise methodology / key mechanism, 1-2 sentences>",',
        '      "benchmark": "<datasets, benchmarks, or key metrics evaluated, concise>",',
        '      "limitations": "<key limitations, assumptions, or scope constraints, concise>"',
        '    }',
        '  ],',
        '  "synthesis": "<Markdown synthesis comparing these papers: main technical trade-offs, evolution trajectory, and 2-3 concrete research gaps>"',
        '}',
        'Use only the supplied excerpts and metadata. Write under 40 words per cell. Mark unsupported claims as "Not stated in supplied material". Cite paper numbers [n] in the synthesis. Label hypotheses.',
      ].join('\n')
    : [
        '请基于上下文中选中的多篇论文，严格输出一个合法的 JSON 对象（可直接输出 JSON 或单个 ```json 代码块），结构如下：',
        '{',
        '  "rows": [',
        '    {',
        '      "paperId": "<精确的 paperId>",',
        '      "problem": "<核心研究问题，1~2 句精炼概括>",',
        '      "method": "<核心方法与技术路线，1~2 句精炼概括>",',
        '      "benchmark": "<实验基准、数据集与主要评估结果>",',
        '      "limitations": "<主要局限性、假设前提或适用边界>"',
        '    }',
        '  ],',
        '  "synthesis": "<Markdown 格式的综合对比总结：包含技术路线对比、演进规律以及 2~3 个值得深入的研究空白>"',
        '}',
        '用简体中文，每格不超过 50 字。只依据给出的题录和摘录，缺少依据时写「所给材料未说明」。综合分析用 [n] 引用论文序号，推断单独标明。',
      ].join('\n');

  const raw = await askDocumentOpenAICompatible({
    baseUrl: preset.baseUrl,
    apiKey: preset.apiKey.trim(),
    model: preset.model,
    apiMode: preset.apiMode,
    cliKind: preset.cliKind,
    cliPath: preset.cliPath,
    answerRenderMode: 'markdown',
    temperature: 0.2,
    reasoningEffort: 'low',
    reasoningMode: preset.reasoningMode,
    reasoningMeta: preset.reasoningMeta,
    responseLanguage: isEn ? 'English' : 'Chinese',
    title: isEn ? 'Literature Comparison Matrix' : '文献对比矩阵',
    purpose: 'matrix',
    documentText: paperDossier,
    blocks: [],
    messages: [
      {
        id: `matrix-${Date.now()}`,
        role: 'user',
        content: prompt,
        createdAt: Date.now(),
      },
    ],
  });

  return parseMatrixAiResponse(raw, new Set(papers.map((p) => p.id)));
}

export { cancelDocumentQaStream };
