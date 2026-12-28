import { summaryCacheKey } from '../../services/summaryJobs';
import { resolveSummaryOutputLanguage, SUMMARY_PROMPT_VERSION } from '../../services/summarySource';
import type { OpenAICompatibleSummaryOptions, QaModelPreset, ReaderSettings, WorkspaceItem } from '../../types/reader';
import { getModelRuntimeConfig } from './readerShared';

// Both the open PDF and the library must use the exact same generation inputs.
export async function prepareOverview(
  item: WorkspaceItem,
  preset: QaModelPreset,
  settings: ReaderSettings,
  content: Pick<OpenAICompatibleSummaryOptions, 'blocks' | 'documentText'>,
  path?: string,
) {
  const runtime = getModelRuntimeConfig(settings, 'summary');
  const options: OpenAICompatibleSummaryOptions = {
    baseUrl: preset.baseUrl,
    apiKey: preset.apiKey.trim(),
    model: preset.model,
    apiMode: preset.apiMode,
    cliKind: preset.cliKind,
    cliPath: preset.cliPath,
    temperature: runtime.temperature,
    reasoningEffort: runtime.reasoningEffort,
    reasoningMode: preset.reasoningMode,
    reasoningMeta: preset.reasoningMeta,
    title: item.title,
    authors: item.creators || undefined,
    year: item.year || undefined,
    outputLanguage: resolveSummaryOutputLanguage(settings),
    ...content,
  };
  const job = {
    documentId: item.localPdfPath?.trim() || path || item.workspaceId,
    presetId: preset.id,
    promptVersion: SUMMARY_PROMPT_VERSION,
  };
  return { options, job, sourceKey: await summaryCacheKey(options, job) };
}
