import type {
  PositionedMineruBlock,
  ReaderSettings,
  SummaryBlockInput,
} from '../types/reader';
import {
  buildRenderableBlocks,
  extractTextFromMineruBlock,
} from './mineru';
import { buildPdfJsDataDocumentInit } from '../utils/pdfJsCompatibility';
import { pdfDocumentText } from './pdfDocumentText';
export { resolveSummaryOutputLanguage } from './summaryLanguage';

export const SUMMARY_PROMPT_VERSION = 'summary-prompt-v4';

export function buildSummaryBlockInputs(
  blocks: PositionedMineruBlock[],
): SummaryBlockInput[] {
  return blocks
    .map((block) => ({
      blockId: block.blockId,
      blockType: block.type,
      pageIndex: block.pageIndex,
      text: extractTextFromMineruBlock(block),
    }))
    .filter((block) => block.text.trim().length > 0);
}

export function buildMineruMarkdownDocument(
  blocks: PositionedMineruBlock[],
  mineruPath?: string,
): string {
  return buildRenderableBlocks(blocks, mineruPath)
    .map((renderable) => renderable.markdown.trim())
    .filter(Boolean)
    .join('\n\n');
}

export async function extractPdfTextByPdfJs(
  pdfData: Uint8Array,
  options: { preserveLines?: boolean } = {},
): Promise<string> {
  // pdf.js 可能会转移传入的 ArrayBuffer，这里始终复制一份，避免后续再次问答或摘要时原始数据被 detached。
  const safePdfData = new Uint8Array(pdfData);
  const { getDocument } = await import('./pdfEngine');
  const loadingTask = getDocument(buildPdfJsDataDocumentInit(safePdfData) as any);
  const pdfDocument = await loadingTask.promise;
  try {
    return await pdfDocumentText(pdfDocument, { ...options, cleanupPages: true });
  } finally {
    await pdfDocument.destroy();
  }
}
