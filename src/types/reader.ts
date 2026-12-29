export type BBox = [number, number, number, number];

export type BBoxCoordinateSystem = "pdf" | "normalized-1000";

export type BBoxPageSize = [number, number];

export type PdfSource =
  | { kind: "local-path"; path: string }
  | {
      kind: "remote-url";
      url: string;
      headers?: Record<string, string>;
      fileName?: string;
    }
  | null;

export interface PdfScrollPosition {
  sourceKey: string;
  top: number;
  left: number;
  page: number;
  /** Centered page for display. The top anchor above preserves exact scroll offsets. */
  readingPage?: number;
  pageOffsetTop: number;
  pageOffsetRatio?: number;
  pageHeight?: number;
  updatedAt: number;
}

export interface PdfReadingHeatmap {
  sourceKey: string;
  bins: number[];
  totalMs: number;
  updatedAt: number;
}

export type MineruKnownBlockType =
  | "paragraph"
  | "title"
  | "list"
  | "image"
  | "table"
  | "caption"
  | "equation"
  | "page_header"
  | "page_footer"
  | "page_number"
  | "page_footnote"
  | (string & {});

export interface MineruBlockBase {
  type: MineruKnownBlockType;
  content: unknown;
  bbox?: BBox;
  bboxCoordinateSystem?: BBoxCoordinateSystem;
  bboxPageSize?: BBoxPageSize;
}

export type MineruPage = MineruBlockBase[];

export interface PositionedMineruBlock extends MineruBlockBase {
  blockId: string;
  pageIndex: number;
  blockIndex: number;
  contentSourceBlockId?: string;
}

export interface PdfHighlightTarget {
  lineBboxes?: BBox[];
  blockId: string;
  pageIndex: number;
  bbox: BBox;
  bboxCoordinateSystem?: BBoxCoordinateSystem;
  bboxPageSize?: BBoxPageSize;
}

export interface ClientAnchorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PdfBlockSelectContext {
  anchorClientX: number;
  anchorClientY: number;
  anchorClientRect?: ClientAnchorRect;
  placement?: TextSelectionPlacement;
  pdfLocation?: TextSelectionPayload["pdfLocation"];
}

export interface RenderableMineruBlock {
  block: PositionedMineruBlock;
  plainText: string;
  markdown: string;
  mathText?: string;
  tableHtml?: string;
  captionText?: string;
  assetPath?: string;
  isInteractive: boolean;
}

export type TranslationDisplayMode = "original" | "translated" | "bilingual";

export type UiLanguage = "zh-CN" | "en-US";

export interface TranslationMap {
  [blockId: string]: string;
}

export interface TranslationBlockInput {
  blockId: string;
  text: string;
}

export interface SummaryBlockInput {
  blockId: string;
  blockType: string;
  pageIndex: number;
  text: string;
}

export interface TranslationBlockOutput {
  blockId: string;
  translatedText: string;
}

export type SummarySourceMode = "pdf-text" | "mineru-markdown";

export type QaSourceMode = "pdf-text" | "mineru-markdown";

export const LOCAL_CLI_KINDS = ['agy', 'pi', 'hermes', 'claude', 'codex', 'opencode'] as const;
export type LocalCliKind = (typeof LOCAL_CLI_KINDS)[number];

export type OpenAICompatibleApiMode = "chat_completions" | "responses" | "local_cli";
export type TranslationProvider = "microsoft-free" | "openai";

export interface MicrosoftFreeTranslateOptions {
  sourceLanguage: string;
  targetLanguage: string;
  blocks: TranslationBlockInput[];
}

export interface MicrosoftFreeTranslateTextOptions {
  sourceLanguage: string;
  targetLanguage: string;
  text: string;
}

export interface OpenAICompatibleTranslateOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode?: OpenAICompatibleApiMode;
  cliKind?: LocalCliKind;
  cliPath?: string;
  temperature?: number;
  reasoningEffort?: ModelReasoningEffort;
  reasoningMode?: ModelReasoningMode;
  reasoningMeta?: ModelReasoningMetadata;
  sourceLanguage: string;
  targetLanguage: string;
  blocks: TranslationBlockInput[];
  batchSize?: number;
  concurrency?: number;
  requestsPerMinute?: number;
}

export interface OpenAICompatibleTranslateTextOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode?: OpenAICompatibleApiMode;
  cliKind?: LocalCliKind;
  cliPath?: string;
  temperature?: number;
  reasoningEffort?: ModelReasoningEffort;
  reasoningMode?: ModelReasoningMode;
  reasoningMeta?: ModelReasoningMetadata;
  sourceLanguage: string;
  targetLanguage: string;
  text: string;
  requestsPerMinute?: number;
}

export interface OpenAICompatibleTestOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode?: OpenAICompatibleApiMode;
  cliKind?: LocalCliKind;
  cliPath?: string;
}

export interface OpenAICompatibleTestResult {
  ok: boolean;
  endpoint: string;
  model: string;
  responseModel?: string;
  latencyMs: number;
  firstTokenMs?: number;
  message: string;
}

export interface OpenAICompatibleModelListOptions {
  baseUrl: string;
  apiKey: string;
  apiMode?: OpenAICompatibleApiMode;
  cliKind?: LocalCliKind;
  cliPath?: string;
}

export interface OpenAICompatibleModelInfo {
  id: string;
  ownedBy?: string;
  created?: number;
  reasoning?: ModelReasoningMetadata;
}

export interface OpenAICompatibleModelListResult {
  endpoint: string;
  models: OpenAICompatibleModelInfo[];
}

export type RagSourceMode = "off" | "mineru-markdown" | "pdf-text" | "hybrid";

export interface RagChunkInput {
  chunkId: string;
  chunkIndex: number;
  pageIndex: number | null;
  blockId?: string | null;
  text: string;
}

export interface RagIndexedChunkInput extends RagChunkInput {
  embedding: number[];
}

export interface RagIndexDocumentRequest {
  documentKey: string;
  title: string;
  sourceType: RagSourceMode;
  sourceSignature: string;
  embeddingModelKey: string;
  totalChunkCount: number;
  chunks: RagIndexedChunkInput[];
}

export type RagDocumentIndexState = "pending" | "ready" | "failed";

export interface RagDocumentIndexStatus {
  documentKey: string;
  sourceType: Exclude<RagSourceMode, "off" | "hybrid">;
  sourceSignature: string;
  embeddingModelKey: string;
  embeddingDimension: number;
  totalChunkCount: number;
  chunkCount: number;
  indexedChunkCount: number;
  indexedAt: number;
  status: RagDocumentIndexState;
  lastError?: string | null;
  failedAt?: number | null;
  retryAfterMs?: number | null;
  cooldownUntil?: number | null;
}

export interface RagRetrievalResult {
  chunkId: string;
  sourceType: Exclude<RagSourceMode, "off" | "hybrid">;
  pageIndex: number | null;
  blockId?: string | null;
  text: string;
  score: number;
}

export interface RagReportDocumentIndexFailureRequest {
  documentKey: string;
  title: string;
  sourceType: Exclude<RagSourceMode, "off" | "hybrid">;
  sourceSignature: string;
  embeddingModelKey: string;
  totalChunkCount: number;
  errorMessage: string;
  retryAfterMs?: number | null;
}

export type ModelProviderKind = "api" | "local_cli";

export type ModelReasoningLevel = "minimal" | "low" | "medium" | "high" | "xhigh" | "max";

export type ModelReasoningMode = "auto" | "none" | "toggle" | "levels";

export type ModelReasoningProtocol =
  | "none"
  | "openai_effort"
  | "thinking_toggle"
  | "thinking_and_effort"
  | "enable_thinking";

export interface ModelReasoningMetadata {
  supportsReasoning?: boolean;
  supportedEfforts?: ModelReasoningLevel[];
  protocol?: "openai_effort" | "thinking_toggle" | "thinking_and_effort" | "enable_thinking";
}

export interface ResolvedModelReasoningCapability {
  mode: "none" | "builtin" | "toggle" | "levels";
  levels: Array<"off" | "on" | ModelReasoningLevel>;
  protocol: ModelReasoningProtocol;
  source: "override" | "builtin" | "detected" | "rule" | "fallback";
  fixedReasoning?: boolean;
}

export interface ModelProviderModelItem {
  id: string;
  model: string;
  label?: string;
  reasoningMode?: ModelReasoningMode;
  reasoningMeta?: ModelReasoningMetadata;
}

export interface ModelProviderConfig {
  id: string;
  name: string;
  kind: ModelProviderKind;
  apiMode: OpenAICompatibleApiMode;
  baseUrl: string;
  apiKey: string;
  cliKind?: LocalCliKind;
  cliPath?: string;
  models: ModelProviderModelItem[];
}

export interface QaModelPreset {
  id: string;
  label: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode: OpenAICompatibleApiMode;
  cliKind?: LocalCliKind;
  cliPath?: string;
  labelCustomized?: boolean;
  providerId?: string;
  providerName?: string;
  reasoningMode?: ModelReasoningMode;
  reasoningMeta?: ModelReasoningMetadata;
}

export type ModelReasoningEffort =
  | "auto"
  | "off"
  | "on"
  | "minimal"
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max";

export type ModelRuntimeRole =
  | "translation"
  | "selectionTranslation"
  | "summary"
  | "review"
  | "agent"
  | "qa";

export interface ModelRuntimeConfig {
  temperature?: number;
  reasoningEffort?: ModelReasoningEffort;
}

export interface PaperSummarySection {
  title: string;
  content: string;
}

export interface PaperSummary {
  title: string;
  abstract: string;
  overview: string;
  background: string;
  researchProblem: string;
  approach: string;
  experimentSetup: string;
  keyFindings: string[];
  conclusions: string;
  limitations: string;
  takeaways: string[];
  keywords: string[];
}

export interface PaperAnnotation {
  id: string;
  blockId: string;
  blockType: string;
  pageIndex: number;
  bbox: BBox;
  bboxCoordinateSystem?: BBoxCoordinateSystem;
  bboxPageSize?: BBoxPageSize;
  note: string;
  quote?: string;
  quoteTruncated?: boolean;
  /** A new ink explicitly chosen for an existing manual mark. */
  markInk?: string;
  /** Text fragments in the same coordinate system as the navigation bbox. */
  lineBboxes?: BBox[];
  sourceMessageId?: string;
  sourceSessionId?: string;
  createdAt: number;
  updatedAt: number;
}

export type ZoteroRelatedNoteKind = "zotero-note" | "markdown" | "text";

export type ZoteroRelatedNoteFormat = "html" | "markdown" | "plain";

export interface ZoteroRelatedNote {
  id: string;
  parentItemKey: string;
  title: string;
  kind: ZoteroRelatedNoteKind;
  content: string;
  contentFormat: ZoteroRelatedNoteFormat;
  sourceLabel: string;
  filePath?: string;
}

/** Region selection stays local until explicitly added to a draft. */
export type PdfCropTarget = false | 'draft' | 'pin';

export type DocumentChatAttachmentKind = "image" | "file" | "screenshot" | "quote" | "paper";

export interface DocumentChatAttachment {
  id: string;
  kind: DocumentChatAttachmentKind;
  name: string;
  mimeType: string;
  size: number;
  filePath?: string;
  dataUrl?: string;
  textContent?: string;
  summary?: string;
  pdfLocation?: {
    pageNumber?: number;
    bbox?: BBox;
    bboxCoordinateSystem?: BBoxCoordinateSystem;
    bboxPageSize?: BBoxPageSize;
  } | null;
}

export type DocumentChatQaContextOrigin =
  | "local-rag"
  | "pdf-text"
  | "mineru-markdown";

export type DocumentChatQaContextState =
  | "retrieved"
  | "disabled"
  | "missing-embedding-config"
  | "no-sources"
  | "indexing"
  | "empty"
  | "failed";

export type BuddyScope = "auto" | "passage" | "page" | "section" | "sections" | "full" | "attachments";

/** Inclusive start and exclusive end in the tab-local PDF text index. */
export interface BuddySectionRange {
  title: string;
  startPage: number;
  start: number;
  endPage: number;
  end: number;
}

export interface BuddyReadingContext {
  scope: BuddyScope;
  passageNumber?: number;
  sections?: BuddySectionRange[];
  page: number;
  offset: number;
  heading?: string;
  pages: number[];
  source: "viewport" | "previous" | "explicit" | "attachment" | "pinned";
  paperTokens: number;
  historyTokens: number;
  estimatedInput: number;
  imageCount: number;
  truncated: boolean;
}

export interface ChatTokenUsage {
  input?: number;
  output?: number;
  cached?: number;
}

export interface DocumentChatQaContext {
  origin: DocumentChatQaContextOrigin;
  retrievalState: DocumentChatQaContextState;
  reading?: BuddyReadingContext;
  usage?: ChatTokenUsage;
  timing?: { firstTokenMs: number; durationMs?: number };
  retrievedChunkCount?: number;
  indexedChunkCount?: number;
  totalChunkCount?: number;
  errorMessage?: string | null;
}

export interface DocumentChatCitation {
  id: string;
  label: string;
  sourceType: Exclude<RagSourceMode, "off" | "hybrid">;
  pageIndex: number | null;
  blockId?: string | null;
  previewText?: string;
}

export type DocumentChatRenderMode = "markdown" | "html";

export interface DocumentChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  modelId?: string;
  modelLabel?: string;
  renderMode?: DocumentChatRenderMode;
  qaContext?: DocumentChatQaContext;
  citations?: DocumentChatCitation[];
  attachments?: DocumentChatAttachment[];
  reasoningContent?: string;
}

export interface DocumentChatSession {
  id: string;
  forkedFrom?: { sessionId: string; questionId: string; messageIndex: number };
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: DocumentChatMessage[];
}

export type AssistantPanelKey =
  | "chat"
  | "translate"
  | "info"
  | "notes"
  | null;

export type WorkspaceStage = "overview" | "reading";

export type ReaderViewMode = "dual-pane" | "pdf-only" | "blocks-only";

export type TextSelectionSource = "pdf" | "blocks";

export type TextSelectionPlacement = "top" | "bottom";

export type SelectedExcerptOrigin = "text-selection" | "pdf-block";

export interface TextSelectionPayload {
  lineBboxes?: BBox[];
  text: string;
  blockId?: string;
  anchorClientX: number;
  anchorClientY: number;
  anchorClientRect?: ClientAnchorRect;
  placement: TextSelectionPlacement;
  pdfLocation?: {
    pageNumber: number;
    boundingRect?: { x: number; y: number; width: number; height: number };
    bbox?: BBox;
    bboxCoordinateSystem?: BBoxCoordinateSystem;
    bboxPageSize?: BBoxPageSize;
    highlightColor?: string;
  };
}

export interface SelectedExcerpt {
  lineBboxes?: BBox[];
  text: string;
  source: TextSelectionSource;
  origin?: SelectedExcerptOrigin;
  blockId?: string;
  createdAt: number;
  anchorClientX?: number;
  anchorClientY?: number;
  anchorClientRect?: ClientAnchorRect;
  placement?: TextSelectionPlacement;
  pdfLocation?: TextSelectionPayload["pdfLocation"];
}

export interface OpenAICompatibleSummaryOptions {
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode?: OpenAICompatibleApiMode;
  cliKind?: LocalCliKind;
  cliPath?: string;
  temperature?: number;
  reasoningEffort?: ModelReasoningEffort;
  reasoningMode?: ModelReasoningMode;
  reasoningMeta?: ModelReasoningMetadata;
  responseLanguage?: string;
  title: string;
  authors?: string;
  year?: string;
  outputLanguage?: string;
  blocks: SummaryBlockInput[];
  documentText?: string;
}

export interface OpenAICompatibleQaOptions {
  purpose?: 'library-search' | 'margin-note' | 'matrix' | 'related-work';
  conversationId?: string;
  prewarmCli?: boolean;
  baseUrl: string;
  apiKey: string;
  model: string;
  apiMode?: OpenAICompatibleApiMode;
  cliKind?: LocalCliKind;
  cliPath?: string;
  answerRenderMode?: DocumentChatRenderMode;
  temperature?: number;
  reasoningEffort?: ModelReasoningEffort;
  reasoningMode?: ModelReasoningMode;
  reasoningMeta?: ModelReasoningMetadata;
  responseLanguage?: string;
  customSystemPrompt?: string;
  title: string;
  authors?: string;
  year?: string;
  excerptText?: string;
  documentText?: string;
  blocks: SummaryBlockInput[];
  messages: DocumentChatMessage[];
}

export interface ZoteroLibraryItem {
  itemKey: string;
  title: string;
  creators: string;
  year: string;
  itemType: string;
  attachmentKey?: string;
  attachmentTitle?: string;
  attachmentFilename?: string;
  localPdfPath?: string;
  collectionKeys?: string[];
}

export interface ZoteroCollection {
  collectionKey: string;
  name: string;
  parentCollectionKey?: string | null;
  itemCount: number;
  libraryId?: number | null;
  groupName?: string | null;
}

export interface ZoteroLocalLibrarySnapshot {
  collections: ZoteroCollection[];
  items: ZoteroLibraryItem[];
}

export interface ZoteroKeyInfo {
  userId: string;
  username?: string;
}

export interface ZoteroDownloadResult {
  path: string;
  filename: string;
}

export type WorkspaceItemSource =
  | "zotero-local"
  | "standalone"
  | "onboarding"
  | "native-library";

export interface WorkspaceItem extends ZoteroLibraryItem {
  source: WorkspaceItemSource;
  workspaceId: string;
  groupKey: string;
}

export type UiFontFamily = string;
export type UiStyle = 'current' | 'precision' | 'editorial' | 'forest' | 'nord' | 'plum';
export type NavLayout = 'top' | 'left';

export type AgentReasoningDisplayMode = 'collapsed' | 'summary' | 'expanded';

export type CustomColumnType = 'text' | 'number' | 'select' | 'tags' | 'checkbox';

export interface CustomLibraryColumn {
  id: string;
  name: string;
  type: CustomColumnType;
  options?: string[];
  filterable?: boolean;
}

export type LibraryColumnKey =
  | 'title'
  | 'authors'
  | 'venue'
  | 'ccf'
  | 'citations'
  | 'year'
  | 'tags'
  | 'overview'
  | 'readStatus'
  | 'doi'
  | 'keywords'
  | 'importedAt'
  | 'lastReadAt'
  | 'source'
  | 'readingProgress'
  | 'abstract'
  | 'userNote'
  | `custom:${string}`;

export interface BuddyLensPrompts {
  brief: string;
  reviewer: string;
  reproduce: string;
  'related-work': string;
  eli5: string;
  symbols: string;
}

export interface BuddyCustomPrompts {
  readerQa: string;
  heySpotlight: string;
  marginAnnotation: string;
  lenses: BuddyLensPrompts;
}

export interface ReaderSettings {
  uiLanguage: UiLanguage;
  uiStyle: UiStyle;
  navLayout: NavLayout;
  uiFontFamily: UiFontFamily;
  uiFontSize: number;
  enableAnimations: boolean;
  httpProxyUrl: string;
  agentReasoningDisplay: AgentReasoningDisplayMode;
  buddySystemPrompt: string;
  buddyPrompts: BuddyCustomPrompts;
  libraryVisibleColumns: LibraryColumnKey[];
  libraryCustomColumns: CustomLibraryColumn[];
  libraryAllowHorizontalScroll: boolean;
  autoLoadSiblingJson: boolean;
  autoMineruParse: boolean;
  autoGenerateSummary: boolean;
  localRagEnabled: boolean;
  localRagTopK: number;
  ragSourceMode: RagSourceMode;
  libraryBatchConcurrency: number;
  showLibraryReadingHeatmap: boolean;
  enablePdfReadingHeatmap: boolean;
  enableSelectionTranslation: boolean;
  highlightSelectionTranslation: boolean;
  enablePdfParagraphTranslationPopover: boolean;
  autoTranslateSelection: boolean;
  autoTranslateImportedTitles: boolean;
  smoothScroll: boolean;
  compactReading: boolean;
  showBlockMeta: boolean;
  hidePageDecorationsInBlockView: boolean;
  softPageShadow: boolean;
  invertPdfInDarkMode: boolean;
  mineruApiBaseUrl: string;
  mineruCacheDir: string;
  remotePdfDownloadDir: string;
  translationBatchSize: number;
  translationConcurrency: number;
  translationRequestsPerMinute: number;
  translationBaseUrl: string;
  translationModel: string;
  summaryBaseUrl: string;
  summaryModel: string;
  translationModelPresetId: string;
  selectionTranslationModelPresetId: string;
  summaryModelPresetId: string;
  reviewModelPresetId: string;
  agentModelPresetId: string;
  heyModelPresetId: string;
  embeddingBaseUrl: string;
  embeddingModel: string;
  embeddingDimensions: number | null;
  embeddingRequestTimeoutSeconds: number;
  embeddingBatchSize: number;
  modelRuntimeConfigs: Partial<Record<ModelRuntimeRole, ModelRuntimeConfig>>;
  ragEmbeddingModelPresetId: string;
  summarySourceMode: SummarySourceMode;
  summaryOutputLanguage: string;
  qaSourceMode: QaSourceMode;
  translationProvider: TranslationProvider;
  selectionTranslationProvider: TranslationProvider;
  translationSourceLanguage: string;
  translationTargetLanguage: string;
  translationDisplayMode: TranslationDisplayMode;
  qaActivePresetId: string;
  prewarmReaderCli: boolean;
}

export interface ReaderSecrets {
  mineruApiToken: string;
  translationApiKey: string;
  summaryApiKey: string;
  embeddingApiKey: string;
  zoteroApiKey: string;
  zoteroUserId: string;
  qaModelPresets: QaModelPreset[];
  modelProviders?: ModelProviderConfig[];
}

export interface ReaderConfigFile {
  version: number;
  settings: ReaderSettings;
  secrets?: ReaderSecrets;
  zoteroLocalDataDir: string;
  leftSidebarCollapsed: boolean;
  settingsUpdatedAtMs?: number;
}

export interface PaperHistoryRecord {
  version: number;
  workspaceId: string;
  document: WorkspaceItem;
  lastOpenedAt: number;
  lastUpdatedAt: number;
  lastPdfPath: string;
  pdfScrollPositions: Record<string, PdfScrollPosition>;
  pdfReadingHeatmaps: Record<string, PdfReadingHeatmap>;
  lastMineruPath: string;
  lastActiveBlockId: string | null;
  workspaceStage: WorkspaceStage;
  readingViewMode: ReaderViewMode;
  selectedQaPresetId: string | null;
  selectedQaSessionId: string | null;
  paperSummary: PaperSummary | null;
  paperSummarySourceKey: string;
  workspaceNoteMarkdown: string;
  annotations: PaperAnnotation[];
  qaSessions: DocumentChatSession[];
  qaMessages?: DocumentChatMessage[];
}
