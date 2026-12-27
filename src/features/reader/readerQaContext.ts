import type {
  DocumentChatAttachment,
  DocumentChatCitation,
  QaModelPreset,
  DocumentChatQaContext,
  DocumentChatQaContextOrigin,
  DocumentChatQaContextState,
  RagDocumentIndexStatus,
} from '../../types/reader';
import type { BuddyPlan } from './buddyContext';
import { isSectionSelection } from './buddySections.ts';

export interface QaRequestContextResolution {
  blocks: {
    blockId: string;
    blockType: string;
    pageIndex: number;
    text: string;
  }[];
  documentText: string;
  qaContext: DocumentChatQaContext;
  citations: DocumentChatCitation[];
}

export interface LocalRagResolutionSuccess {
  kind: 'retrieved';
  documentText: string;
  retrievedChunkCount: number;
  citations: DocumentChatCitation[];
  indexedChunkCount?: number;
  totalChunkCount?: number;
}

export interface LocalRagResolutionSkipped {
  kind:
    | 'disabled'
    | 'missing-embedding-config'
    | 'no-sources'
    | 'indexing'
    | 'empty';
  indexedChunkCount?: number;
  totalChunkCount?: number;
  errorMessage?: string | null;
}

export interface LocalRagResolutionFailed {
  kind: 'failed';
  errorMessage: string;
}

export type LocalRagResolution =
  | LocalRagResolutionSuccess
  | LocalRagResolutionSkipped
  | LocalRagResolutionFailed;

export type QaContextBadgeTone = 'success' | 'warning' | 'neutral';

type LocaleTextPicker = (zh: string, en: string) => string;

/** Current local transports other than Codex accept text only. Check again
 * when submitting so replay, detached windows and shortcuts share the guard. */
export function cliImageIssue(
  preset: QaModelPreset | null,
  attachments: DocumentChatAttachment[] | undefined,
  l: LocaleTextPicker,
) {
  if (preset?.apiMode !== 'local_cli' ||
      !attachments?.some(a => a.kind === 'image' || a.kind === 'screenshot')) return '';
  if (preset.cliKind === 'codex') {
    return attachments.some(a => (a.kind === 'image' || a.kind === 'screenshot') && a.dataUrl &&
      !/^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(a.dataUrl))
      ? l('请使用 PNG、JPEG、WebP 或 GIF 图片。', 'Use a PNG, JPEG, WebP or GIF image.') : '';
  }
  const name = preset.cliKind || 'agy';
  return l(
    `当前 ${name} 接口只接收文字。可切换到 Codex 或支持图片的 API，也可以移除图片改引文字。`,
    `The ${name} interface accepts text only. Switch to Codex or a vision API, or replace the image with a quote.`,
  );
}

export function formatBuddyIssue(issue: NonNullable<BuddyPlan['issue']>, l: LocaleTextPicker) {
  return {
    'too-many-pages': l('智能模式一次最多指定 8 页。请分开问，或选择本轮全文。', 'Auto accepts up to 8 specific pages. Split the question or choose Full text for this turn.'),
    'no-text': l('没有可读文本。可以框选页面，再用支持图片的模型提问。', 'No readable text. Select a PDF region and use a vision model.'),
    'missing-page': l('指定页缺少可读文本。请核对页码或框选原文。', 'No text on a requested page. Check the page number or select a PDF region.'),
    'missing-material': l('历史记录缺少附件原件。请重新添加后提问。', 'Original attachment unavailable. Add the material again to ask.'),
    'no-attachments': l('请先添加引文、图片或文件。', 'Attach a quote, image or file first.'),
    'unavailable-sections': l('所选章节已变化或没有可读正文，请从目录重新选择。', 'Selection changed or unavailable. Choose sections from the outline again.'),
    'missing-section': l('未识别到章节，请切换到当前页或智能范围。', 'No section detected. Choose this page or Auto.'),
  }[issue];
}

function toQaContextState(kind: LocalRagResolution['kind']): DocumentChatQaContextState {
  switch (kind) {
    case 'retrieved':
      return 'retrieved';
    case 'disabled':
      return 'disabled';
    case 'missing-embedding-config':
      return 'missing-embedding-config';
    case 'no-sources':
      return 'no-sources';
    case 'indexing':
      return 'indexing';
    case 'empty':
      return 'empty';
    case 'failed':
      return 'failed';
  }
}

export function buildQaContext(options: {
  origin: DocumentChatQaContextOrigin;
  rag?: LocalRagResolution | null;
}): DocumentChatQaContext {
  if (!options.rag) {
    return {
      origin: options.origin,
      retrievalState: 'disabled',
    };
  }

  return {
    origin: options.origin,
    retrievalState: toQaContextState(options.rag.kind),
    retrievedChunkCount:
      options.rag.kind === 'retrieved' ? options.rag.retrievedChunkCount : undefined,
    indexedChunkCount:
      options.rag.kind === 'retrieved' || options.rag.kind === 'indexing'
        ? options.rag.indexedChunkCount
        : undefined,
    totalChunkCount:
      options.rag.kind === 'retrieved' || options.rag.kind === 'indexing'
        ? options.rag.totalChunkCount
        : undefined,
    errorMessage:
      options.rag.kind === 'failed' || options.rag.kind === 'indexing'
        ? options.rag.errorMessage ?? null
        : undefined,
  };
}

export function summarizeRagIndexStatuses(
  statuses: Array<RagDocumentIndexStatus | null>,
): Pick<LocalRagResolutionSkipped, 'indexedChunkCount' | 'totalChunkCount' | 'errorMessage'> {
  const validStatuses = statuses.filter(Boolean) as RagDocumentIndexStatus[];

  if (validStatuses.length === 0) {
    return {};
  }

  const indexedChunkCount = validStatuses.reduce(
    (count, status) => count + Math.max(0, status.indexedChunkCount),
    0,
  );
  const totalChunkCount = validStatuses.reduce(
    (count, status) => count + Math.max(0, status.totalChunkCount),
    0,
  );
  const failedStatus = validStatuses.find((status) => status.lastError?.trim());

  return {
    indexedChunkCount,
    totalChunkCount,
    errorMessage: failedStatus?.lastError ?? null,
  };
}

function formatOriginLabel(origin: DocumentChatQaContextOrigin, l: LocaleTextPicker): string {
  switch (origin) {
    case 'local-rag':
      return 'RAG';
    case 'pdf-text':
      return l('PDF 全文', 'PDF text');
    case 'mineru-markdown':
      return l('文档全文', 'Document text');
  }
}

function hasRetrievedChunks(context: DocumentChatQaContext): boolean {
  return typeof context.retrievedChunkCount === 'number' && context.retrievedChunkCount > 0;
}

function formatIndexedProgress(
  context: DocumentChatQaContext,
  l: LocaleTextPicker,
): string {
  if (
    typeof context.indexedChunkCount !== 'number' ||
    typeof context.totalChunkCount !== 'number'
  ) {
    return '';
  }

  return l(
    `当前索引 ${context.indexedChunkCount}/${context.totalChunkCount} 段`,
    `Current index coverage: ${context.indexedChunkCount}/${context.totalChunkCount} chunks`,
  );
}

export function isQaContextRagRetrieved(
  context: DocumentChatQaContext | undefined,
): boolean {
  return Boolean(context && context.origin === 'local-rag' && context.retrievalState === 'retrieved');
}

export function getQaContextBadgeTone(
  context: DocumentChatQaContext | undefined,
): QaContextBadgeTone {
  if (!context) {
    return 'neutral';
  }

  if (isQaContextRagRetrieved(context)) {
    return 'success';
  }

  if (context.retrievalState === 'disabled') {
    return 'neutral';
  }

  return 'warning';
}

export function formatQaContextBadge(
  context: DocumentChatQaContext | undefined,
  l: LocaleTextPicker,
): string | null {
  if (!context) {
    return null;
  }

  const focus = context.reading;
  if (focus) {
    const name = {
      auto: l('智能', 'Auto'), passage: l('当前段', 'Passage'), page: l('当前页', 'Page'), section: l('章节', 'Section'),
      sections: focus.sections?.length === 2 ? l('对照', 'Compare') : l('选节', 'Selected'),
      attachments: l('仅附件', 'Attachments'), full: l('全文', 'Full text'),
    }[focus.scope];
    if (focus.scope === 'attachments' || focus.scope === 'full') return name;
    if (focus.scope === 'passage' && focus.passageNumber) {
      return 'p.' + focus.page + ' · ' + l('第 ' + focus.passageNumber + ' 段', 'Passage ' + focus.passageNumber);
    }
    if (focus.scope === 'sections') return isSectionSelection(focus.sections)
      ? name + ' · ' + [...new Set(focus.sections.map(item => 'p.' + item.startPage))].join(' / ') : name;
    const tail = focus.truncated && focus.scope !== 'auto' ? l('节选', ' excerpt') : '';
    return name + tail + ' · p.' + focus.page;
  }

  if (isQaContextRagRetrieved(context)) {
    return hasRetrievedChunks(context)
      ? l(`本地 RAG · ${context.retrievedChunkCount} 组`, `Local RAG · ${context.retrievedChunkCount} groups`)
      : l('本地 RAG', 'Local RAG');
  }

  if (context.retrievalState !== 'disabled') {
    return l(
      `回退 · ${formatOriginLabel(context.origin, l)}`,
      `Fallback · ${formatOriginLabel(context.origin, l)}`,
    );
  }

  return formatOriginLabel(context.origin, l);
}

export function formatQaContextHint(
  context: DocumentChatQaContext | undefined,
  l: LocaleTextPicker,
): string | null {
  if (!context) {
    return null;
  }

  const originLabel = formatOriginLabel(context.origin, l);
  const focus = context.reading;
  if (focus) {
    return [
      focus.heading,
      focus.pages.length && focus.scope !== 'full' ? l('参考页 ', 'Source pages ') + focus.pages.join(', ') : '',
      context.usage?.cached != null ? l('缓存命中 ', 'Cached ') + context.usage.cached + ' tokens' : '',
      context.usage ? l('用量由模型服务返回', 'Usage reported by provider') :
        l('文本输入为本地估算，不含图片和输出。', 'Local text estimate excluding images and output.'),
    ].filter(Boolean).join(' · ');
  }
  const indexProgress = formatIndexedProgress(context, l);

  switch (context.retrievalState) {
    case 'retrieved':
      return hasRetrievedChunks(context)
        ? l(
            indexProgress
              ? `已命中本地 RAG，整理出 ${context.retrievedChunkCount} 组候选上下文。${indexProgress}。`
              : `已命中本地 RAG，整理出 ${context.retrievedChunkCount} 组候选上下文。`,
            indexProgress
              ? `Used local RAG with ${context.retrievedChunkCount} context groups. ${indexProgress}.`
              : `Used local RAG with ${context.retrievedChunkCount} context groups.`,
          )
        : l('已命中本地 RAG。', 'Used local RAG retrieval.');
    case 'disabled':
      return l(
        `本次直接使用${originLabel}，未启用本地 RAG。`,
        `This answer used ${originLabel} directly without local RAG.`,
      );
    case 'missing-embedding-config':
      return l(
        `本次未命中本地 RAG：Embedding 模型未配置，已回退到${originLabel}。`,
        `RAG not used: the local embedding model is not configured. Fell back to ${originLabel}.`,
      );
    case 'no-sources':
      return l(
        `本次未命中本地 RAG：当前文档没有可建立本地索引的文本，已回退到${originLabel}。`,
        `RAG not used: no eligible text was available for local indexing. Fell back to ${originLabel}.`,
      );
    case 'indexing':
      return l(
        indexProgress
          ? `本次未命中本地 RAG：本地索引仍在构建中，${indexProgress}，已先回退到${originLabel}。`
          : `本次未命中本地 RAG：本地索引仍在构建中，已先回退到${originLabel}。`,
        indexProgress
          ? `RAG not used: the local index is still building. ${indexProgress}. Fell back to ${originLabel} for now.`
          : `RAG not used: the local index is still building. Fell back to ${originLabel} for now.`,
      );
    case 'empty':
      return l(
        `本次未命中本地 RAG：未检索到相关片段，已回退到${originLabel}。`,
        `RAG was attempted, but no relevant chunks were retrieved. Fell back to ${originLabel}.`,
      );
    case 'failed':
      return context.errorMessage?.trim()
        ? l(
            `本次未命中本地 RAG：检索失败，已回退到${originLabel}。错误：${context.errorMessage.trim()}`,
            `RAG failed and fell back to ${originLabel}: ${context.errorMessage.trim()}`,
          )
        : l(
            `本次未命中本地 RAG：检索失败，已回退到${originLabel}。`,
            `RAG failed and fell back to ${originLabel}.`,
          );
  }
}

export function formatQaContextStatus(
  context: DocumentChatQaContext | undefined,
  l: LocaleTextPicker,
): string {
  if (!context) {
    return l('文档问答已完成', 'Document QA completed');
  }

  if (context.reading) return l('已回答', 'Answered') + ' · ' + formatQaContextBadge(context, l);
  const originLabel = formatOriginLabel(context.origin, l);

  if (isQaContextRagRetrieved(context)) {
    return hasRetrievedChunks(context)
      ? l(
          `文档问答已完成，命中本地 RAG（${context.retrievedChunkCount} 组）`,
          `Document QA completed with local RAG (${context.retrievedChunkCount} groups)`,
        )
      : l('文档问答已完成，已使用本地 RAG', 'Document QA completed with local RAG');
  }

  if (context.retrievalState === 'disabled') {
    return l(
      `文档问答已完成，使用${originLabel}`,
      `Document QA completed using ${originLabel}`,
    );
  }

  return l(
    `文档问答已完成，已回退到${originLabel}`,
    `Document QA completed after falling back to ${originLabel}`,
  );
}
