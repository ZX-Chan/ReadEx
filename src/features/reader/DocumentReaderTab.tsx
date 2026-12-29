import { trackColumnResize } from '../../utils/columnResize';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { registerInstallSave } from '../../services/pendingWrites';
import ReaderWorkspace from './ReaderWorkspace';
import type { ImmersiveControls } from './useReaderPanels';
import { AnnotationUndo } from './AnnotationUndo';
import { recolorMark, rememberRemoval, restoreAnnotation, type AnnotationRemoval } from './annotationEdits';
import { highlightClips, savedHighlight } from './highlightClips';
import { HighlightPicker, type PickerView } from './HighlightPicker';
import {
  captureSystemScreenshot,
  downloadRemoteFileToPath,
  loadPdfBinary,
  listLocalDirectoryFiles,
  localPathExists,
  prewarmReaderCli,
  readLocalBinaryFile,
  readLocalTextFile,
  readLocalTextFileIfExists,
  runMineruCloudParse,
  selectChatAttachmentPaths,
  selectLocalMineruJsonPath,
} from '../../services/desktop';
import {
  indexLibraryPaperText,
} from '../../services/library';
import {
  createNote as createStoredNote,
  getNote as getStoredNote,
  deleteNote as deleteStoredNote,
  listNotes as listStoredNotes,
  type NoteMutationOptions,
  updateNote as updateStoredNote,
} from '../../services/notes';
import type { LocalDirectoryFileEntry } from '../../services/desktop';
import {
  extractTextFromMineruBlock,
  extractTranslatableMarkdownFromMineruBlock,
  flattenMineruPages,
  mineruApiRequiresToken,
  parseMineruMarkdownPages,
  parseMineruPages,
  resolveMineruBlockContentSource,
} from '../../services/mineru';
import {
  askDocumentOpenAICompatible,
  askDocumentOpenAICompatibleStream,
  cancelDocumentQaStream,
} from '../../services/qa';
import {
  buildAnnotationSummaryPrompt,
  buildFallbackAnnotationNote,
  resolveReaderLensPrompt,
  type ReaderLensKey,
} from './readerBuddyTools';
import { useRecall } from '../desk/useRecall';
import type { DiscussionLink } from '../literature/readingResume';
import { blankChat, prepareRevision, scopeForCrop, stableHistory } from './buddyConversation';
import { useBuddyDraft } from './useBuddyDraft';
import { scopeAfterSend, type DraftPrompt } from './buddyDrafts';
import { readerPrompt } from './buddyPrompts';
import type { ReadingPosition } from './buddyContext';
import { excerptAttachedPdf } from './buddyIndex';
import { useBuddyReading } from './useBuddyReading';
import { useReadingQuestions } from './useReadingQuestions';
import { ReadingQuestions } from './ReadingQuestions';
import { questionAttachment } from './buddyQuestions';
import type { ReadingMaterial } from './readingNote';
import { hasNoteEditorDraft } from '../notes/noteEditorUtils';
import { prepareOverview } from './prepareOverview';
import { summarizeDocumentOpenAICompatible } from '../../services/summary';
import {
  emitJumpToNoteAnchor,
  NOTE_CHANGED_EVENT,
  type JumpToNoteAnchorEventDetail,
  type NoteChangedEventDetail,
} from '../../app/appEvents';
import {
  buildMineruMarkdownDocument,
  buildSummaryBlockInputs,
  extractPdfTextByPdfJs,
  resolveSummaryOutputLanguage,
  SUMMARY_PROMPT_VERSION,
} from '../../services/summarySource';
import { createReaderTextSource } from '../../services/pdfDocumentText';
import {
  buildZoteroAttachmentPdfUrl,
  listLocalZoteroRelatedNotes,
  lookupZoteroKey,
} from '../../services/zotero';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import type { LiteraturePaper, LiteraturePaperTaskState } from '../../types/library';
import type {
  CreateNoteRequest,
  Note,
  NoteAnchor,
  NoteAnchorInsertRequest,
  UpdateNoteRequest,
} from '../../types/notes';
import {
  buildPaperTaskState as buildLocalizedPaperTaskState,
  isPaperTaskRunning,
} from './paperTaskState';
import type {
  AssistantPanelKey,
  BuddyScope,
  BuddySectionRange,
  DocumentChatAttachment,
  PdfCropTarget,
  DocumentChatCitation,
  DocumentChatMessage,
  DocumentChatRenderMode,
  DocumentChatSession,
  MineruPage,
  ModelReasoningEffort,
  PaperAnnotation,
  PaperSummary,
  PdfBlockSelectContext,
  PdfHighlightTarget,
  PdfReadingHeatmap,
  PdfScrollPosition,
  PdfSource,
  PositionedMineruBlock,
  QaModelPreset,
  ReaderViewMode,
  ReaderSettings,
  SelectedExcerpt,
  SummaryBlockInput,
  TextSelectionPayload,
  TextSelectionSource,
  TranslationDisplayMode,
  WorkspaceItem,
  WorkspaceStage,
  ZoteroRelatedNote,
} from '../../types/reader';
import {
  buildMineruCachePaths,
  guessSiblingJsonPaths,
  guessSiblingMarkdownPath,
} from '../../utils/mineruCache';
import {
  loadPaperHistory,
  PAPER_READING_HEATMAP_UPDATED_EVENT,
  savePaperHistory,
} from '../../utils/paperHistory';
import { getFileNameFromPath } from '../../utils/text';
import type { PdfPageJump, PaperReference } from '../pdf/pdfReferenceIndex';
import { getPdfSourceSignature } from '../pdf/pdfDocumentSource';
import {
  buildAttachmentFromPath,
  buildQaSessionTitle,
  buildRemotePdfDownloadPath,
  buildScreenshotAttachmentFromPath,
  clampPaneRatio,
  createChatMessage,
  createQaSession,
  getMineruJsonDisplayName,
  getPreviewPdfName,
  isEditableTarget,
  isSameLocalPath,
  LibraryPreviewSyncPayload,
  loadPaneRatio,
  normalizeSelectedText,
  PANE_RATIO_STORAGE_KEY,
  ReaderDocumentTranslationSnapshot,
  ReaderTabBridgeState,
  updateQaSession,
} from './documentReaderShared';
import { appendUniqueChatAttachments } from './documentReaderAttachments';
import {
  removeQaSession,
  resolveActiveQaSession,
  resolveQaModelPreset,
  resolveQaSessionSelection,
} from './documentReaderQaSessions';
import {
  buildQuoteMarkdown as buildNoteQuoteMarkdown,
  createNoteAnchorFromSelection,
  titleFromText,
} from '../notes/noteUtils';
import {
  chunkItems,
  getModelRuntimeConfig,
  isModelPresetConfigured,
  pickLocaleText,
  resolveModelPreset,
  resolveModelReasoningCapability,
} from './readerShared';
import type { DocumentChatQaContext } from '../../types/reader';
import { buildQaContext, cliImageIssue, formatBuddyIssue, formatQaContextStatus } from './readerQaContext';
import { useDocumentTranslation } from './useDocumentTranslation';
import {
  buildPendingNoteAnchorInsert,
  buildNoteAnchorJumpDetail,
  findPaperReadingNote,
  buildNoteAnchorPdfHighlightTarget,
  buildNotePdfHighlightTarget,
  buildReaderNotesEditorSourceId,
  buildSelectedExcerptNoteCreateRequest,
  isNoteEventRecord,
  resolveReaderNoteAnchorTarget,
  resolveNoteAnchorWorkspaceId,
  sortReaderNotes,
} from './documentReaderNotes';
import {
  buildReaderLocalPdfPathCandidates,
  restorePaperQaHistory,
  restorePdfSourceHistory,
  upsertRecentPdfReadingHeatmap,
  upsertRecentPdfScrollPosition,
} from './documentReaderHistory';
import {
  buildAvailablePdfOptions,
  canSwitchToOriginalPdf,
  resolveAnnotationSaveDirectory,
  resolveCurrentLocalPdfPath,
  resolveCurrentPdfVariantLabel,
  resolveOriginalPdfPath,
} from './documentReaderPdfOptions.ts';
import {
  writeMineruParseCache,
  writePreviewSummaryCache,
} from './readerLibraryPreview';
import {
  loadSavedMineruPages,
  loadSavedSummaryCache,
  resolveSavedPdfPath,
} from './documentReaderCache';
import {
  buildPaperSummarySourceKey,
  loadMineruMarkdownDocument,
} from './documentReaderSummarySource';
import { buildReaderAssistantSidebarProps } from './readerAssistantSidebarProps';
import { formatReaderDocumentSource } from './readerWorkspaceShared';
import {
  buildQaSourceBlockIndex,
  findBuddyMatchesForPdfSelection,
  matchPdfTextSpansForQaTarget,
  resolveQaPassageToSourceTarget,
  type QaPassageHoverPayload,
  type QaPinnedLinkTarget,
  type QaSourceHoverTarget,
} from './qaSourceLinkage';

type StateSetter<T> = (value: T | ((current: T) => T)) => void;

const GLOBAL_READER_NOTE_EDITOR_SOURCE_ID = buildReaderNotesEditorSourceId('global');

function requestDeferredReaderStartupWork(callback: () => void) {
  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };

  if (typeof idleWindow.requestIdleCallback === 'function') {
    const handle = idleWindow.requestIdleCallback(callback, { timeout: 280 });
    return () => idleWindow.cancelIdleCallback?.(handle);
  }

  const handle = window.setTimeout(callback, 80);
  return () => window.clearTimeout(handle);
}

interface DocumentReaderTabProps {
  room?: ImmersiveControls;
  onEnterImmersive: () => void;
  tabId: string;
  document: WorkspaceItem;
  isActive: boolean;
  isVisible: boolean;
  targetPage?: number;
  onTargetPageOpened: () => void;
  discussionLink: DiscussionLink | null;
  onDiscussionOpened: () => void;
  settings: ReaderSettings;
  zoteroLocalDataDir: string;
  mineruApiToken: string;
  translationApiKey: string;
  summaryApiKey: string;
  qaModelPresets: QaModelPreset[];
  zoteroApiKey: string;
  zoteroUserId: string;
  onZoteroUserIdChange: (value: string) => void;
  onQaActivePresetChange: (presetId: string) => void;
  onDocumentResolved: (item: WorkspaceItem) => void;
  onLibraryPreviewSync: (payload: LibraryPreviewSyncPayload) => void;
  onPersistOverview: (item: WorkspaceItem, summary: PaperSummary, sourceKey: string) => Promise<void>;
  librarySummary?: PaperSummary | null;
  librarySummaryKey?: string;
  onOpenPreferences: () => void;
  onOpenStandalonePdf: () => void;
  onBridgeStateChange: (tabId: string, bridge: ReaderTabBridgeState | null) => void;
  onTranslationDisplayModeChange: (mode: TranslationDisplayMode) => void;
  translationTargetLanguageLabel: string;
  assistantActivePanel: AssistantPanelKey;
  setAssistantActivePanel: StateSetter<AssistantPanelKey>;
  overlayAssistant: boolean;
  assistantDetached: boolean;
  setAssistantDetached: StateSetter<boolean>;
  notes: Note[];
  setNotes: StateSetter<Note[]>;
  activeNoteId: string | null;
  setActiveNoteId: StateSetter<string | null>;
  notesLoading: boolean;
  setNotesLoading: StateSetter<boolean>;
  notesSaving: boolean;
  setNotesSaving: StateSetter<boolean>;
  notesError: string;
  setNotesError: StateSetter<string>;
  notePaperCandidates?: LiteraturePaper[];
  onNotePaperClick?: (paperId: string) => void;
  pendingNoteAnchorJump?: JumpToNoteAnchorEventDetail | null;
  onPendingNoteAnchorJumpHandled?: (requestId?: string) => void;
  translationSnapshot?: ReaderDocumentTranslationSnapshot | null;
}


function DocumentReaderTab({
  room,
  onEnterImmersive,
  tabId,
  document,
  isActive,
  isVisible,
  targetPage,
  onTargetPageOpened,
  discussionLink,
  onDiscussionOpened,
  settings,
  zoteroLocalDataDir,
  mineruApiToken,
  translationApiKey,
  summaryApiKey,
  qaModelPresets,
  zoteroApiKey,
  zoteroUserId,
  onZoteroUserIdChange,
  onQaActivePresetChange,
  onDocumentResolved,
  onLibraryPreviewSync,
  onPersistOverview,
  librarySummary,
  librarySummaryKey,
  onOpenPreferences,
  onOpenStandalonePdf,
  onBridgeStateChange,
  onTranslationDisplayModeChange,
  translationTargetLanguageLabel,
  assistantActivePanel,
  setAssistantActivePanel,
  overlayAssistant,
  assistantDetached,
  setAssistantDetached,
  notes,
  setNotes,
  activeNoteId,
  setActiveNoteId,
  notesLoading,
  setNotesLoading,
  notesSaving,
  setNotesSaving,
  notesError,
  setNotesError,
  notePaperCandidates = [],
  onNotePaperClick,
  pendingNoteAnchorJump = null,
  onPendingNoteAnchorJumpHandled,
  translationSnapshot = null,
}: DocumentReaderTabProps) {
  const locale = useAppLocale();
  const l = useLocaleText();
  const readerNoteEditorSourceId = GLOBAL_READER_NOTE_EDITOR_SOURCE_ID;
  const layoutRef = useRef<HTMLDivElement>(null);
  const tabRootRef = useRef<HTMLDivElement | null>(null);
  const releasePdfSelection = useCallback(() => {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const root = tabRootRef.current?.querySelector('.pdf-annotation-scroll');
    if (root?.contains(selection.getRangeAt(0).commonAncestorContainer)) selection.removeAllRanges();
  }, []);
  const summaryRequestIdRef = useRef(0);
  const openDocumentRequestIdRef = useRef(0);
  const lastDocumentSignatureRef = useRef('');
  const lastCapturedSelectionRef = useRef<{
    source: TextSelectionSource;
    text: string;
    capturedAt: number;
  } | null>(null);
  const paperOpenedAtRef = useRef(Date.now());
  const restoredHistoryRef = useRef('');
  const qaHistoryReadyWorkspaceRef = useRef('');
  const qaHistoryExpectedRef = useRef<{
    workspaceId: string;
    qaSessions: DocumentChatSession[];
    selectedQaSessionId: string;
  } | null>(null);
  // Own the conversation and drafts in the document tab, including during split view.
  const [qaSessions, setQaSessions] = useState<DocumentChatSession[]>(() => [createQaSession(locale)]);
  const [selectedQaSessionId, setSelectedQaSessionId] = useState(() => qaSessions[0].id);
  const {
    qaInput, setQaInput, qaAttachments, setQaAttachments, qaError, setQaError, discardDraft,
    drafts, swapSaved, seedDraft, restoreFailed, pinned, setPinned, setEdit,
    scope, setScope, sections: chosenSections, setSections, loadingAttachments, setLoadingAttachments,
  } = useBuddyDraft(selectedQaSessionId);
  const [selectedQaPresetId, setSelectedQaPresetId] = useState(settings.qaActivePresetId);
  const [qaRagEnabled, setQaRagEnabled] = useState(false);
  const [qaAnswerRenderMode, setQaAnswerRenderMode] = useState<DocumentChatRenderMode>('markdown');
  const [qaReasoningEffort, setQaReasoningEffort] = useState<ModelReasoningEffort>(
    () => getModelRuntimeConfig(settings, 'qa').reasoningEffort ?? 'auto',
  );
  const [qaRunningSessionIds, setQaRunningSessionIds] = useState<string[]>([]);

  const qaSessionsRef = useRef(qaSessions);
  const revisions = useRef(new Map<string, DocumentChatSession>());
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;
  const selectedQaSessionIdRef = useRef(selectedQaSessionId);
  const selectedQaPresetIdRef = useRef(selectedQaPresetId);
  const autoTranslatedSelectionKeyRef = useRef('');
  const historicalSummary = useRef<{ key: string; summary: PaperSummary } | null>(null);
  const pendingHistoryActiveBlockIdRef = useRef<string | null>(null);
  const localeRef = useRef(locale);
  const lRef = useRef(l);

  const [currentDocument, setCurrentDocument] = useState<WorkspaceItem>(document);
  const [pdfSource, setPdfSource] = useState<PdfSource>(null);
  const [pdfData, setPdfData] = useState<Uint8Array | null>(null);
  const [pdfPath, setPdfPath] = useState('');
  const pdfScrollPositionsRef = useRef<Record<string, PdfScrollPosition>>({});
  const pdfReadingHeatmapsRef = useRef<Record<string, PdfReadingHeatmap>>({});
  const currentPdfPageRef = useRef<number>(1);
  const [currentPdfPage, setCurrentPdfPage] = useState(1);
  const [jumpToPageSignal, setJumpToPageSignal] = useState<PdfPageJump | null>(null);
  const [pinningMessageId, setPinningMessageId] = useState<string | null>(null);
  const [readerLens, setReaderLens] = useState<ReaderLensKey>('default');
  const [mineruPath, setMineruPath] = useState('');
  const [mineruPages, setMineruPages] = useState<MineruPage[]>([]);
  const [flatBlocks, setFlatBlocks] = useState<PositionedMineruBlock[]>([]);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [hoveredBlockId, setHoveredBlockId] = useState<string | null>(null);
  const [aiHoveredTarget, setAiHoveredTarget] = useState<QaSourceHoverTarget | null>(null);
  const [aiPinnedTarget, setAiPinnedTarget] = useState<QaPinnedLinkTarget | null>(null);
  const [aiLinkedJumpSignal, setAiLinkedJumpSignal] = useState(0);
  const [buddyLocateSignal, setBuddyLocateSignal] = useState<{
    messageId: string;
    anchorKey?: string;
    nonce: number;
  } | null>(null);
  const [activePdfHighlight, setActivePdfHighlight] = useState<PdfHighlightTarget | null>(null);
  const [pdfHighlightSignal, setPdfHighlightSignal] = useState(0);
  const [blockScrollSignal, setBlockScrollSignal] = useState(0);
  const [leftPaneWidthRatio, setLeftPaneWidthRatio] = useState(loadPaneRatio);
  const [isDraggingSplitter, setIsDraggingSplitter] = useState(false);
  const [workspaceStage, setWorkspaceStage] = useState<WorkspaceStage>('reading');
  const [readingViewMode, setReadingViewMode] = useState<ReaderViewMode>('pdf-only');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState(() => l('就绪', 'Ready'));
  const [paperSummary, setPaperSummary] = useState<PaperSummary | null>(null);
  const [paperSummaryLoading, setPaperSummaryLoading] = useState(false);
  const [paperSummaryError, setPaperSummaryError] = useState('');
  const [paperSummarySourceKey, setPaperSummarySourceKey] = useState('');
  const [libraryOperation, setLibraryOperation] = useState<LiteraturePaperTaskState | null>(null);
  const [capturingScreenshot, setCapturingScreenshot] = useState(false);
  const [selectedExcerpt, setSelectedExcerpt] = useState<SelectedExcerpt | null>(null);
  const [pendingNoteAnchorInsert, setPendingNoteAnchorInsert] = useState<NoteAnchorInsertRequest | null>(null);
  const [pendingBlockAnchorJump, setPendingBlockAnchorJump] =
    useState<JumpToNoteAnchorEventDetail | null>(null);
  const [readerNoteExternalUpdate, setReaderNoteExternalUpdate] = useState<Note | null>(null);
  const updateLibraryOperation = useCallback(
    (
      kind: LiteraturePaperTaskState['kind'],
      status: LiteraturePaperTaskState['status'],
      message: string,
      completed?: number | null,
      total?: number | null,
    ) => {
      setLibraryOperation(
        buildLocalizedPaperTaskState({
          locale: localeRef.current,
          kind,
          status,
          message,
          completed,
          total,
        }),
      );
    },
    [],
  );
  const [annotations, setAnnotations] = useState<PaperAnnotation[]>([]);
  const [removal, setRemoval] = useState<AnnotationRemoval | undefined>();
  const clips = useMemo(() => highlightClips(annotations), [annotations]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const inspectedClips = useRef<PickerView>();
  const openPicker = useCallback(() => {
    setActivePdfHighlight(mark => mark?.blockId.startsWith('quote:inspect-') ? null : mark);
    setPickerOpen(true);
  }, []);
  const dismissPicker = useCallback(() => {
    inspectedClips.current = undefined;
    setPickerOpen(false);
  }, []);
  const [selectedAnnotationId, setSelectedAnnotationId] = useState<string | null>(null);
  const [zoteroRelatedNotes, setZoteroRelatedNotes] = useState<ZoteroRelatedNote[]>([]);
  const [zoteroRelatedNotesLoading, setZoteroRelatedNotesLoading] = useState(false);
  const [zoteroRelatedNotesError, setZoteroRelatedNotesError] = useState('');
  const [projectPdfFiles, setProjectPdfFiles] = useState<LocalDirectoryFileEntry[]>([]);
  const readerLocaleText = useCallback(
    (zh: string, en: string) => pickLocaleText(settings.uiLanguage, zh, en),
    [settings.uiLanguage],
  );
  const selectedSectionTitle = useMemo(
    () =>
      currentDocument.source === 'standalone'
        ? readerLocaleText('独立文献', 'Standalone Document')
        : readerLocaleText('我的文库', 'My Library'),
    [currentDocument.source, readerLocaleText],
  );
  const documentSource = useMemo(
    () => formatReaderDocumentSource(readerLocaleText, currentDocument, selectedSectionTitle),
    [currentDocument, readerLocaleText, selectedSectionTitle],
  );

  useEffect(() => {
    localeRef.current = locale;
    lRef.current = l;
  }, [l, locale]);

  const hasDocument = Boolean(currentDocument && pdfSource);
  const translationModelPreset =
    resolveModelPreset(qaModelPresets, settings.translationModelPresetId) ?? qaModelPresets[0] ?? null;
  const selectionTranslationModelPreset =
    resolveModelPreset(qaModelPresets, settings.selectionTranslationModelPresetId) ??
    translationModelPreset;
  const summaryModelPreset =
    resolveModelPreset(qaModelPresets, settings.summaryModelPresetId) ?? translationModelPreset;
  const activeQaPreset = resolveQaModelPreset(qaModelPresets, selectedQaPresetId);
  const activeQaSession = useMemo(
    () => resolveActiveQaSession(qaSessions, selectedQaSessionId),
    [qaSessions, selectedQaSessionId],
  );
  const qaMessages = activeQaSession?.messages ?? [];
  const selectedQaSessionLoading = Boolean(
    activeQaSession && qaRunningSessionIds.includes(activeQaSession.id),
  );
  const selectionTranslationConfigured =
    settings.selectionTranslationProvider === 'microsoft-free' ||
    isModelPresetConfigured(selectionTranslationModelPreset);
  const translationConfigured =
    settings.translationProvider === 'microsoft-free' ||
    isModelPresetConfigured(translationModelPreset);
  const summaryConfigured = isModelPresetConfigured(summaryModelPreset);
  const qaConfigured = isModelPresetConfigured(activeQaPreset);
  const shouldWarm = settings.prewarmReaderCli && isActive && hasDocument && workspaceStage === 'reading' &&
    (assistantActivePanel === 'chat' || assistantDetached) && qaConfigured &&
    activeQaPreset?.apiMode === 'local_cli' && !activeQaPreset.cliPath?.trim() &&
    (activeQaPreset.cliKind === 'codex' || activeQaPreset.cliKind === 'agy');
  useEffect(() => {
    if (!shouldWarm || !activeQaPreset) return;
    // Debounce tab and preset switches. Refresh on a deliberate return to the
    // composer after the idle timeout, never per keystroke or PDF scroll.
    let last = -Infinity;
    const start = () => {
      if (performance.now() - last < 240000 || window.document.visibilityState === 'hidden') return;
      last = performance.now();
      const brief = (readerLens === 'brief' || scope === 'passage') && qaReasoningEffort === 'auto' &&
        resolveModelReasoningCapability(activeQaPreset).levels.includes('low');
      void prewarmReaderCli(activeQaPreset, brief ? 'low' : qaReasoningEffort);
    };
    const timer = window.setTimeout(start, 650);
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof Element && event.target.closest('.pq-assistant-composer textarea')) start();
    };
    window.document.addEventListener('focusin', onFocus);
    window.document.addEventListener('visibilitychange', start);
    return () => {
      window.clearTimeout(timer);
      window.document.removeEventListener('focusin', onFocus);
      window.document.removeEventListener('visibilitychange', start);
    };
  }, [activeQaPreset, qaReasoningEffort, readerLens, scope, shouldWarm]);
  const aiConfigured = summaryConfigured || qaConfigured;
  const screenshotBusy = capturingScreenshot;
  const {
    applySelectedExcerptTranslation,
    blockTranslations,
    handleCancelDocumentTranslation,
    handleClearTranslations,
    handleRetranslateBlock,
    handleTranslateDocument,
    handleTranslateSelectedExcerpt,
    resetDocumentTranslationState,
    resetSelectedExcerptTranslationState,
    selectedExcerptError,
    selectedExcerptTranslation,
    selectedExcerptTranslating,
    translatedCount,
    translating,
    translationCancelling,
    translationProgressCompleted,
    translationProgressTotal,
  } = useDocumentTranslation({
    currentDocument,
    flatBlocks,
    libraryOperationRunning: isPaperTaskRunning(libraryOperation, 'translation'),
    onOpenPreferences,
    selectedExcerpt,
    selectionTranslationModelPreset,
    settings,
    setError,
    setStatusMessage,
    translationModelPreset,
    translationSnapshot,
    updateLibraryOperation,
    lRef,
  });
  const currentPdfName =
    pdfSource?.kind === 'remote-url'
      ? pdfSource.fileName ||
        currentDocument.attachmentFilename ||
        currentDocument.attachmentTitle ||
        `${currentDocument.title}.pdf`
      : pdfPath
        ? getFileNameFromPath(pdfPath)
        : l('未打开', 'Not Opened');
  const currentJsonName = mineruPath
    ? mineruPath.startsWith('cloud:')
      ? mineruPath.replace(/^cloud:/, '')
      : getFileNameFromPath(mineruPath)
    : l('未加载', 'Not Loaded');
  const originalPdfPath = useMemo(
    () => resolveOriginalPdfPath(document, settings.remotePdfDownloadDir),
    [document, settings.remotePdfDownloadDir],
  );
  const currentLocalPdfPath = resolveCurrentLocalPdfPath(pdfPath, pdfSource);
  const pdfScrollSourceKey = useMemo(
    () => (pdfSource ? getPdfSourceSignature(pdfSource, pdfPath || currentDocument.workspaceId) : ''),
    [currentDocument.workspaceId, pdfPath, pdfSource],
  );
  const pdfScrollPosition = pdfScrollSourceKey
    ? pdfScrollPositionsRef.current[pdfScrollSourceKey] ?? null
    : null;
  const pdfReadingHeatmap = pdfScrollSourceKey
    ? pdfReadingHeatmapsRef.current[pdfScrollSourceKey] ?? null
    : null;

  qaSessionsRef.current = qaSessions;
  selectedQaSessionIdRef.current = selectedQaSessionId;
  selectedQaPresetIdRef.current = selectedQaPresetId;

  const saveCurrentPaperHistory = useCallback(
    (
      nextPdfScrollPositions = pdfScrollPositionsRef.current,
      nextPdfReadingHeatmaps = pdfReadingHeatmapsRef.current,
      force = false,
    ) => {
      if (
        (!isVisible && !force) ||
        !currentDocument.workspaceId ||
        !pdfSource ||
        qaHistoryReadyWorkspaceRef.current !== currentDocument.workspaceId
      ) {
        return;
      }

      const stable = stableHistory(qaSessionsRef.current, selectedQaSessionIdRef.current, revisions.current);
      savePaperHistory({
        version: 6,
        workspaceId: currentDocument.workspaceId,
        document: currentDocument,
        lastOpenedAt: paperOpenedAtRef.current,
        lastUpdatedAt: Date.now(),
        lastPdfPath:
          pdfPath || (pdfSource.kind === 'local-path' ? pdfSource.path : ''),
        pdfScrollPositions: nextPdfScrollPositions,
        pdfReadingHeatmaps: nextPdfReadingHeatmaps,
        lastMineruPath: mineruPath,
        lastActiveBlockId: activeBlockId,
        workspaceStage,
        readingViewMode,
        selectedQaPresetId: selectedQaPresetIdRef.current,
        selectedQaSessionId: stable.selected || null,
        paperSummary: paperSummary ?? historicalSummary.current?.summary ?? null,
        paperSummarySourceKey: paperSummarySourceKey || historicalSummary.current?.key || '',
        workspaceNoteMarkdown: '',
        annotations,
        qaSessions: stable.sessions,
      });
    },
    [
      activeBlockId,
      annotations,
      currentDocument,
      isVisible,
      mineruPath,
      paperSummary,
      paperSummarySourceKey,
      pdfPath,
      pdfSource,
      readingViewMode,
      workspaceStage,
    ],
  );
  const forceSaveCurrentPaperHistoryRef = useRef<() => void>(() => undefined);
  forceSaveCurrentPaperHistoryRef.current = () => {
    saveCurrentPaperHistory(
      pdfScrollPositionsRef.current,
      pdfReadingHeatmapsRef.current,
      true,
    );
  };
  const handlePdfScrollPositionChange = useCallback((position: PdfScrollPosition) => {
    const next = upsertRecentPdfScrollPosition(pdfScrollPositionsRef.current, position);

    if (!next) {
      return;
    }

    pdfScrollPositionsRef.current = next;
    saveCurrentPaperHistory(next, pdfReadingHeatmapsRef.current);
  }, [saveCurrentPaperHistory]);
  const handlePdfReadingHeatmapChange = useCallback((heatmap: PdfReadingHeatmap) => {
    const next = upsertRecentPdfReadingHeatmap(pdfReadingHeatmapsRef.current, heatmap);

    if (!next) {
      return;
    }

    pdfReadingHeatmapsRef.current = next;
    saveCurrentPaperHistory(pdfScrollPositionsRef.current, next);
    window.dispatchEvent(
      new CustomEvent(PAPER_READING_HEATMAP_UPDATED_EVENT, {
        detail: {
          workspaceId: currentDocument.workspaceId,
          sourceKey: heatmap.sourceKey,
        },
      }),
    );
  }, [saveCurrentPaperHistory]);
  const currentPdfVariantLabel = useMemo(
    () => resolveCurrentPdfVariantLabel({
      currentLocalPdfPath,
      originalPdfPath,
      pdfSource,
      localize: l,
    }),
    [currentLocalPdfPath, l, originalPdfPath, pdfSource],
  );
  const canOpenOriginalPdf = canSwitchToOriginalPdf(currentLocalPdfPath, originalPdfPath);
  const annotationSaveDirectory = useMemo(
    () => resolveAnnotationSaveDirectory({
      mineruCacheDir: settings.mineruCacheDir,
      document,
      originalPdfPath,
      currentLocalPdfPath,
    }),
    [currentLocalPdfPath, document, originalPdfPath, settings.mineruCacheDir],
  );
  const availablePdfOptions = useMemo(
    () => buildAvailablePdfOptions({
      originalPdfPath,
      projectPdfFiles,
      currentLocalPdfPath,
      currentPdfVariantLabel,
    }),
    [currentLocalPdfPath, currentPdfVariantLabel, originalPdfPath, projectPdfFiles],
  );

  useEffect(() => {
    const fallbackFiles: LocalDirectoryFileEntry[] = currentLocalPdfPath
      ? [
          {
            path: currentLocalPdfPath,
            name: getFileNameFromPath(currentLocalPdfPath),
            size: 0,
            modifiedAtMs: 0,
          },
        ]
      : [];

    if (!annotationSaveDirectory.trim()) {
      setProjectPdfFiles(fallbackFiles);
      return;
    }

    let cancelled = false;

    void listLocalDirectoryFiles(annotationSaveDirectory, 'pdf')
      .then((entries) => {
        if (cancelled) {
          return;
        }

        setProjectPdfFiles(entries);
      })
      .catch(() => {
        if (cancelled) {
          return;
        }

        setProjectPdfFiles(fallbackFiles);
      });

    return () => {
      cancelled = true;
    };
  }, [annotationSaveDirectory, currentLocalPdfPath]);

  const blockById = useMemo(
    () => new Map(flatBlocks.map((block) => [block.blockId, block])),
    [flatBlocks],
  );
  const activeBlock = useMemo(
    () => (activeBlockId ? blockById.get(activeBlockId) ?? null : null),
    [activeBlockId, blockById],
  );
  const resolveBlockContentSource = useCallback(
    (block: PositionedMineruBlock) =>
      resolveMineruBlockContentSource(block, blockById),
    [blockById],
  );

  const activeBlockSummary = useMemo(() => {
    if (!activeBlock) {
      return l(`第 ${currentPdfPage} 页`, `p.${currentPdfPage}`);
    }

    return `P${activeBlock.pageIndex + 1} · ${activeBlock.type}`;
  }, [activeBlock, currentPdfPage, l]);

  const summaryBlockInputs = useMemo<SummaryBlockInput[]>(
    () => buildSummaryBlockInputs(flatBlocks),
    [flatBlocks],
  );

  const paperSummaryNextSourceKey = useMemo(() => {
    return buildPaperSummarySourceKey({
      item: currentDocument,
      promptVersion: SUMMARY_PROMPT_VERSION,
      summaryLanguage: resolveSummaryOutputLanguage(settings),
      summarySourceMode: settings.summarySourceMode,
      pdfSource,
      pdfPath,
      currentPdfName,
      mineruPath,
      currentJsonName,
      blockCount: flatBlocks.length,
    });
  }, [
    currentDocument,
    currentJsonName,
    currentPdfName,
    flatBlocks.length,
    mineruPath,
    pdfSource,
    pdfPath,
    settings.summaryOutputLanguage,
    settings.summarySourceMode,
    settings.uiLanguage,
  ]);
  const libraryPreviewSourceKey =
    paperSummarySourceKey ||
    paperSummaryNextSourceKey ||
    `${currentDocument.workspaceId}::preview::${currentJsonName}::${flatBlocks.length}`;

  useEffect(() => {
    if (!currentDocument.workspaceId) {
      return;
    }

    const previewPayload: LibraryPreviewSyncPayload = {
      item: currentDocument,
      hasBlocks: Boolean(pdfSource) || flatBlocks.length > 0,
      blockCount: flatBlocks.length,
      currentPdfName,
      currentJsonName,
      statusMessage,
      sourceKey: libraryPreviewSourceKey,
      summary: paperSummary,
    };

    if (libraryOperation) {
      previewPayload.loading = paperSummaryLoading || libraryOperation.status === 'running';
      previewPayload.error = libraryOperation.status === 'error' ? libraryOperation.message : '';
      previewPayload.operation = libraryOperation;
    } else if (paperSummaryLoading || paperSummaryError) {
      previewPayload.loading = paperSummaryLoading;
      previewPayload.error = paperSummaryError;
    }

    onLibraryPreviewSync(previewPayload);
  }, [
    currentDocument,
    currentJsonName,
    currentPdfName,
    flatBlocks.length,
    libraryOperation,
    libraryPreviewSourceKey,
    onLibraryPreviewSync,
    paperSummary,
    paperSummaryError,
    paperSummaryLoading,
    statusMessage,
  ]);

  const resetDocumentState = useCallback(() => {
    // Allow the next opened document, including reopening the same workspace item,
    // to restore cached reading history before any auto-generation runs.
    restoredHistoryRef.current = '';
    setMineruPath('');
    setMineruPages([]);
    setFlatBlocks([]);
    resetDocumentTranslationState();
    setActiveBlockId(null);
    setHoveredBlockId(null);
    setActivePdfHighlight(null);
    setBlockScrollSignal(0);
    pdfScrollPositionsRef.current = {};
    pdfReadingHeatmapsRef.current = {};
    setPaperSummary(null);
    setPaperSummaryLoading(false);
    setPaperSummaryError('');
    setPaperSummarySourceKey('');
    setLibraryOperation(null);
    summaryRequestIdRef.current++;
    historicalSummary.current = null;
    setSelectedAnnotationId(null);
    setCapturingScreenshot(false);
    setSelectedExcerpt(null);
    setAnnotations([]);
    setZoteroRelatedNotes([]);
    setZoteroRelatedNotesLoading(false);
    setZoteroRelatedNotesError('');
    lastCapturedSelectionRef.current = null;
    autoTranslatedSelectionKeyRef.current = '';
  }, [resetDocumentTranslationState]);

  const applyMineruPages = useCallback(
    (
      pages: MineruPage[],
      nextMineruPath: string,
      options?: {
        item?: WorkspaceItem;
        pdfPath?: string;
        pdfSource?: PdfSource;
        statusMessage?: string;
      },
    ) => {
      const blocks = flattenMineruPages(pages);

      setMineruPages(pages);
      setFlatBlocks(blocks);
      setMineruPath(nextMineruPath);
      setActiveBlockId(null);
      setHoveredBlockId(null);
      setActivePdfHighlight(null);
      setBlockScrollSignal((current) => current + 1);

      if (!options?.item) {
        return;
      }

      const currentJsonDisplayName = getMineruJsonDisplayName(nextMineruPath);

      onLibraryPreviewSync({
        item: options.item,
        hasBlocks: blocks.length > 0,
        blockCount: blocks.length,
        currentPdfName: getPreviewPdfName(
          options.item,
          options.pdfPath ?? '',
          options.pdfSource ?? null,
        ),
        currentJsonName: currentJsonDisplayName,
        statusMessage:
          options.statusMessage ??
          lRef.current(
            blocks.length > 0
              ? `已加载 ${blocks.length} 个结构块`
              : '已加载结构化 JSON，但还没有可用的结构块',
            blocks.length > 0
              ? `Loaded ${blocks.length} structured blocks`
              : 'Loaded the structured JSON, but no usable blocks are available yet',
          ),
        sourceKey: `${options.item.workspaceId}::${currentJsonDisplayName}::${blocks.length}`,
      });
    },
    [onLibraryPreviewSync],
  );

  const saveMineruParseCache = useCallback(
    async ({
      item,
      pdfPath: currentPdfPath,
      sourceKind,
      contentJsonText,
      middleJsonText,
      markdownText,
      batchId,
      dataId,
      fileName,
      zipEntries,
    }: {
      item: WorkspaceItem;
      pdfPath: string;
      sourceKind: Parameters<typeof writeMineruParseCache>[0]['sourceKind'];
      contentJsonText?: string | null;
      middleJsonText?: string | null;
      markdownText?: string | null;
      batchId?: string;
      dataId?: string;
      fileName?: string;
      zipEntries?: string[];
    }) => {
      return writeMineruParseCache({
        item,
        pdfPath: currentPdfPath,
        sourceKind,
        contentJsonText,
        middleJsonText,
        markdownText,
        batchId,
        dataId,
        fileName,
        zipEntries,
        mineruCacheDir: settings.mineruCacheDir,
      });
    },
    [settings.mineruCacheDir],
  );

  const saveSummaryCache = useCallback(
    async (item: WorkspaceItem, sourceKey: string, summary: PaperSummary) => {
      await writePreviewSummaryCache({
        item,
        mineruCacheDir: settings.mineruCacheDir,
        sourceKey,
        summary,
      });
    },
    [settings.mineruCacheDir],
  );

  const tryLoadSavedSummary = useCallback(
    async (item: WorkspaceItem, sourceKey: string) => {
      return loadSavedSummaryCache({
        item,
        mineruCacheDir: settings.mineruCacheDir,
        sourceKey,
        readText: readLocalTextFileIfExists,
      });
    },
    [settings.mineruCacheDir],
  );

  const tryLoadSavedMineruPages = useCallback(
    async (item: WorkspaceItem) => {
      return loadSavedMineruPages({
        item,
        mineruCacheDir: settings.mineruCacheDir,
        l: lRef.current,
        readText: readLocalTextFileIfExists,
        parsePages: parseMineruPages,
        parseMarkdownPages: parseMineruMarkdownPages,
      });
    },
    [settings.mineruCacheDir],
  );

  const tryResolveSavedPdfPath = useCallback(
    async (item: WorkspaceItem) => {
      return resolveSavedPdfPath({
        item,
        mineruCacheDir: settings.mineruCacheDir,
        readText: readLocalTextFileIfExists,
        loadPdf: loadPdfBinary,
      });
    },
    [settings.mineruCacheDir],
  );

  const createHighlightTarget = useCallback(
    (block: PositionedMineruBlock): PdfHighlightTarget | null =>
      block.bbox
        ? {
            blockId: block.blockId,
            pageIndex: block.pageIndex,
            bbox: block.bbox,
            bboxCoordinateSystem: block.bboxCoordinateSystem,
            bboxPageSize: block.bboxPageSize,
          }
        : null,
    [],
  );

  const createSelectionHighlightTarget = useCallback(
    (excerpt: SelectedExcerpt): PdfHighlightTarget | null => {
      const location = excerpt.pdfLocation;

      if (!location?.bbox || typeof location.pageNumber !== 'number') {
        return null;
      }

      return {
        blockId: excerpt.blockId || `selection:${excerpt.createdAt}`,
        lineBboxes: excerpt.lineBboxes,
        pageIndex: Math.max(0, location.pageNumber - 1),
        bbox: location.bbox,
        bboxCoordinateSystem: location.bboxCoordinateSystem,
        bboxPageSize: location.bboxPageSize,
      };
    },
    [],
  );

  const activateBlock = useCallback(
    (
      block: PositionedMineruBlock,
      nextStatus: string,
      options?: {
        syncPdfHighlight?: boolean;
        scrollPdfHighlight?: boolean;
        syncBlockList?: boolean;
      },
    ) => {
      const nextPdfHighlight =
        options?.syncPdfHighlight === false ? null : createHighlightTarget(block);

      setActiveBlockId(block.blockId);
      setHoveredBlockId(block.blockId);
      setActivePdfHighlight(nextPdfHighlight);

      if (nextPdfHighlight && options?.scrollPdfHighlight !== false) {
        setPdfHighlightSignal((current) => current + 1);
      }

      if (options?.syncBlockList !== false) {
        setBlockScrollSignal((current) => current + 1);
      }

      if (nextStatus.trim()) {
        setStatusMessage(nextStatus);
      }
    },
    [createHighlightTarget],
  );

  const clearSelection = useCallback(() => {
    setActiveBlockId(null);
    setHoveredBlockId(null);
    setActivePdfHighlight(null);
    setStatusMessage(lRef.current('已清除当前选中块', 'Cleared the current block selection'));
  }, []);

  const resetLayout = useCallback(() => {
    setLeftPaneWidthRatio(0.5);
    setStatusMessage(lRef.current('已重置为默认布局', 'Restored the default layout'));
  }, []);

  const restorePdfScrollPositionsForSource = useCallback(
    (workspaceId: string, source: Exclude<PdfSource, null>, fallback: string) => {
      const history = loadPaperHistory(workspaceId);
      const sourceKey = getPdfSourceSignature(source, fallback || workspaceId);
      const nextHistory = restorePdfSourceHistory(history, sourceKey);

      pdfScrollPositionsRef.current = nextHistory.pdfScrollPositions;
      pdfReadingHeatmapsRef.current = nextHistory.pdfReadingHeatmaps;
    },
    [],
  );

  const openWorkspaceDocument = useCallback(
    async (
      item: WorkspaceItem,
      source: Exclude<PdfSource, null>,
      openingStatus: string,
      nextStage: WorkspaceStage,
    ): Promise<boolean> => {
      const requestId = openDocumentRequestIdRef.current + 1;
      openDocumentRequestIdRef.current = requestId;
      setLoading(true);
      setError('');
      setStatusMessage(openingStatus);
      try {
        let resolvedSource = source;
        let resolvedPdfPath = source.kind === 'local-path' ? source.path : '';
        let nextStatus = '';
        const resolvedItem =
          source.kind === 'local-path' ? { ...item, localPdfPath: source.path } : item;

        let nextResolvedItem = resolvedItem;

        if (source.kind === 'local-path' && !(await localPathExists(source.path))) {
          throw new Error(
            lRef.current(
              `PDF 文件不存在：${source.path}`,
              `PDF file does not exist: ${source.path}`,
            ),
          );
        }

        if (source.kind === 'remote-url' && settings.remotePdfDownloadDir.trim()) {
          const downloadPath = buildRemotePdfDownloadPath(
            settings.remotePdfDownloadDir,
            item,
            source,
          );

          try {
            await downloadRemoteFileToPath(source.url, downloadPath, source.headers);
            resolvedPdfPath = downloadPath;
            nextResolvedItem = { ...item, localPdfPath: downloadPath };
            nextStatus = lRef.current(
              `${openingStatus}，并已保存到本地下载目录`,
              `${openingStatus}, and saved to the local download directory`,
            );
          } catch {
            nextStatus = lRef.current(
              `${openingStatus}，但保存到本地下载目录失败`,
              `${openingStatus}, but saving to the local download directory failed`,
            );
          }
        }

        resetDocumentState();
        restorePdfScrollPositionsForSource(
          nextResolvedItem.workspaceId,
          resolvedSource,
          resolvedPdfPath || nextResolvedItem.workspaceId,
        );
        setPdfSource(resolvedSource);
        setPdfData(null);
        setPdfPath(resolvedPdfPath);
        setCurrentDocument(nextResolvedItem);
        setWorkspaceStage(nextStage);
        onDocumentResolved(nextResolvedItem);

        requestDeferredReaderStartupWork(() => {
          void (async () => {
            const isCurrentOpen = () => openDocumentRequestIdRef.current === requestId;

            if (!isCurrentOpen()) {
              return;
            }

            if (resolvedSource.kind !== 'local-path') {
              return;
            }

            const cachedMineru = await tryLoadSavedMineruPages(nextResolvedItem);

            if (!isCurrentOpen()) {
              return;
            }

            if (cachedMineru) {
              return;
            }

            if (!settings.autoLoadSiblingJson) {
              return;
            }

            for (const siblingJsonPath of guessSiblingJsonPaths(resolvedSource.path)) {
              try {
                const jsonText = await readLocalTextFileIfExists(siblingJsonPath);
                if (!jsonText || !isCurrentOpen()) {
                  continue;
                }

                const pages = parseMineruPages(jsonText);

                if (!isCurrentOpen()) {
                  return;
                }

                const siblingStatusMessage = lRef.current(
                  `已自动加载《${item.title}》同目录的 MinerU JSON`,
                  `Automatically loaded the MinerU JSON next to "${item.title}"`,
                );

                applyMineruPages(pages, siblingJsonPath, {
                  item: nextResolvedItem,
                  pdfPath: resolvedSource.path,
                  pdfSource: resolvedSource,
                  statusMessage: siblingStatusMessage,
                });
                setStatusMessage(siblingStatusMessage);

                await saveMineruParseCache({
                  item: nextResolvedItem,
                  pdfPath: resolvedSource.path,
                  sourceKind: 'sibling-json',
                  contentJsonText: siblingJsonPath.toLowerCase().endsWith('middle.json') ? null : jsonText,
                  middleJsonText: siblingJsonPath.toLowerCase().endsWith('middle.json') ? jsonText : null,
                }).catch(() => undefined);
                return;
              } catch {
                // Cache restore is opportunistic. Keep the PDF open even if parsing is unavailable.
              }
            }

            const siblingMarkdownPath = guessSiblingMarkdownPath(resolvedSource.path);

            try {
              const markdownText = await readLocalTextFileIfExists(siblingMarkdownPath);
              if (!markdownText?.trim() || !isCurrentOpen()) {
                return;
              }

              const pages = parseMineruMarkdownPages(markdownText);
              const blockCount = flattenMineruPages(pages).length;

              if (blockCount === 0 || !isCurrentOpen()) {
                return;
              }

              const markdownStatusMessage = lRef.current(
                `已自动加载《${item.title}》同目录的 MinerU Markdown`,
                `Automatically loaded the MinerU Markdown next to "${item.title}"`,
              );

              applyMineruPages(pages, siblingMarkdownPath, {
                item: nextResolvedItem,
                pdfPath: resolvedSource.path,
                pdfSource: resolvedSource,
                statusMessage: markdownStatusMessage,
              });
              setStatusMessage(markdownStatusMessage);

              await saveMineruParseCache({
                item: nextResolvedItem,
                pdfPath: resolvedSource.path,
                sourceKind: 'sibling-json',
                markdownText,
              }).catch(() => undefined);
            } catch {
              // Markdown fallback is best-effort. Keep the PDF open even if parsing is unavailable.
            }
          })().catch(() => undefined);
        });

        setStatusMessage(nextStatus);
        return true;
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : lRef.current('打开文献失败', 'Failed to open the paper'));
        setStatusMessage(lRef.current('打开文献失败', 'Failed to open the paper'));
        return false;
      } finally {
        setLoading(false);
      }
    },
    [
      applyMineruPages,
      onDocumentResolved,
      resetDocumentState,
      restorePdfScrollPositionsForSource,
      saveMineruParseCache,
      settings.autoLoadSiblingJson,
      settings.remotePdfDownloadDir,
      tryLoadSavedMineruPages,
    ],
  );

  const openDocumentItem = useCallback(async () => {
    const history = loadPaperHistory(document.workspaceId);
    const cachedPdfPath = await tryResolveSavedPdfPath(document);
    const candidateLocalPaths = buildReaderLocalPdfPathCandidates({
      historyLastPdfPath: history?.lastPdfPath,
      documentLocalPdfPath: document.localPdfPath,
      remotePdfDownloadPath:
        document.attachmentKey && settings.remotePdfDownloadDir.trim()
          ? buildRemotePdfDownloadPath(settings.remotePdfDownloadDir, document)
          : null,
      cachedPdfPath,
    });

    if (candidateLocalPaths.length > 0) {
      for (const candidatePath of candidateLocalPaths) {
        const opened = await openWorkspaceDocument(
          { ...document, localPdfPath: candidatePath },
          { kind: 'local-path', path: candidatePath },
          lRef.current(`正在打开《${document.title}》`, `Opening "${document.title}"`),
          'reading',
        );

        if (opened) {
          return;
        }
      }
    }

    if (document.localPdfPath && candidateLocalPaths.length === 0) {
      await openWorkspaceDocument(
        document,
        { kind: 'local-path', path: document.localPdfPath },
        lRef.current(`正在打开《${document.title}》`, `Opening "${document.title}"`),
        'reading',
      );
      return;
    }

    if (!document.attachmentKey) {
      resetDocumentState();
      setPdfSource(null);
      setPdfData(null);
      setPdfPath('');
      setCurrentDocument(document);
      setError(lRef.current('该条目没有可打开的 PDF 附件', 'This item has no PDF attachment that can be opened'));
      setStatusMessage(lRef.current('该条目没有可打开的 PDF 附件', 'This item has no PDF attachment that can be opened'));
      return;
    }

    if (!zoteroApiKey.trim()) {
      resetDocumentState();
      setPdfSource(null);
      setPdfData(null);
      setPdfPath('');
      setCurrentDocument(document);
      onOpenPreferences();
      setError(
        lRef.current(
          '当前条目的本地 PDF 不存在，请先在设置中填写 Zotero Web API Key',
          'The local PDF is unavailable. Configure the Zotero Web API key in Settings first.',
        ),
      );
      setStatusMessage(lRef.current('缺少 Zotero Web API Key', 'Missing Zotero Web API key'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      let userId = zoteroUserId.trim();

      if (!userId) {
        const keyInfo = await lookupZoteroKey(zoteroApiKey.trim());
        userId = keyInfo.userId;
        onZoteroUserIdChange(userId);
      }

      const remoteSource: Exclude<PdfSource, null> = {
        kind: 'remote-url',
        url: buildZoteroAttachmentPdfUrl(userId, document.attachmentKey),
        fileName: document.attachmentFilename || document.attachmentTitle || `${document.title}.pdf`,
        headers: {
          'Zotero-API-Key': zoteroApiKey.trim(),
          'Zotero-API-Version': '3',
        },
      };

      const resolvedDocument: WorkspaceItem = {
        ...document,
        localPdfPath: undefined,
      };

      await openWorkspaceDocument(
        resolvedDocument,
        remoteSource,
        lRef.current(
          `已通过 Zotero Web API 打开《${document.title}》`,
          `Opened "${document.title}" via the Zotero Web API`,
        ),
        'reading',
      );
    } catch (nextError) {
      setError(
        nextError instanceof Error
          ? nextError.message
          : lRef.current('打开 Zotero 文献失败', 'Failed to open the Zotero paper'),
      );
      setStatusMessage(lRef.current('打开 Zotero 文献失败', 'Failed to open the Zotero paper'));
    } finally {
      setLoading(false);
    }
  }, [
    document,
    onOpenPreferences,
    onZoteroUserIdChange,
    openWorkspaceDocument,
    resetDocumentState,
    settings.remotePdfDownloadDir,
    tryResolveSavedPdfPath,
    zoteroApiKey,
    zoteroUserId,
  ]);

  const handleOpenMineruJson = useCallback(async () => {
    if (!pdfSource) {
      setStatusMessage(lRef.current('请先打开 PDF，再选择 MinerU JSON', 'Open a PDF before selecting a MinerU JSON file'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      const path = await selectLocalMineruJsonPath();

      if (!path) {
        setStatusMessage(lRef.current('已取消选择 MinerU JSON', 'Cancelled MinerU JSON selection'));
        return;
      }

      const jsonText = await readLocalTextFile(path);
      const pages = parseMineruPages(jsonText);

      applyMineruPages(pages, path, {
        item: currentDocument,
        pdfPath,
        pdfSource,
        statusMessage: lRef.current('已加载结构化 JSON', 'Loaded the structured JSON'),
      });
      if (currentDocument && pdfPath) {
        await saveMineruParseCache({
          item: currentDocument,
          pdfPath,
          sourceKind: 'manual-json',
          contentJsonText: jsonText,
        }).catch(() => undefined);
      }

      setStatusMessage(lRef.current('已加载结构化 JSON', 'Loaded the structured JSON'));
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : lRef.current('打开 MinerU JSON 失败', 'Failed to open the MinerU JSON'));
      setStatusMessage(lRef.current('打开 MinerU JSON 失败', 'Failed to open the MinerU JSON'));
    } finally {
      setLoading(false);
    }
  }, [applyMineruPages, currentDocument, pdfPath, pdfSource, saveMineruParseCache]);

  const handlePdfBlockSelect = useCallback(
    (block: PositionedMineruBlock, context?: PdfBlockSelectContext) => {
      const contentBlock = resolveBlockContentSource(block);
      const clickedHighlight =
        context?.pdfLocation?.bbox && context.pdfLocation.pageNumber
          ? {
              blockId: block.blockId,
              pageIndex: Math.max(0, context.pdfLocation.pageNumber - 1),
              bbox: context.pdfLocation.bbox,
              bboxCoordinateSystem: context.pdfLocation.bboxCoordinateSystem,
              bboxPageSize: context.pdfLocation.bboxPageSize,
            }
          : createHighlightTarget(block);

      activateBlock(contentBlock, lRef.current(
        `已从 PDF 选中结构块 ${contentBlock.blockId}`,
        `Selected block ${contentBlock.blockId} from the PDF`,
      ), {
        syncPdfHighlight: false,
      });
      setActivePdfHighlight(clickedHighlight);

      if (
        readingViewMode !== 'pdf-only' ||
        !context ||
        !settings.enablePdfParagraphTranslationPopover
      ) {
        return;
      }

      const blockText = extractTranslatableMarkdownFromMineruBlock(contentBlock).trim().slice(0, 4_000);

      if (!blockText) {
        return;
      }

      const translatedText = blockTranslations[contentBlock.blockId]?.trim() ?? '';

      lastCapturedSelectionRef.current = null;
      autoTranslatedSelectionKeyRef.current = '';

      setSelectedExcerpt({
        text: blockText,
        source: 'pdf',
        origin: 'pdf-block',
        blockId: contentBlock.blockId,
        createdAt: Date.now(),
        anchorClientX: context.anchorClientX,
        anchorClientY: context.anchorClientY,
        anchorClientRect: context.anchorClientRect,
        placement: context.placement ?? 'bottom',
        pdfLocation: context.pdfLocation,
      });
      applySelectedExcerptTranslation(translatedText);
      setStatusMessage(
        translatedText
          ? lRef.current('已显示当前段落的缓存译文', 'Showing the cached translation for this paragraph')
          : lRef.current(
              '当前段落还没有缓存译文，可先运行全文翻译或点击立即翻译',
              'This paragraph has no cached translation yet. Run full translation first or click Translate Now.',
            ),
      );
    },
    [
      activateBlock,
      applySelectedExcerptTranslation,
      blockTranslations,
      createHighlightTarget,
      readingViewMode,
      resolveBlockContentSource,
      settings.enablePdfParagraphTranslationPopover,
    ],
  );

  const handlePdfBlockHover = useCallback((block: PositionedMineruBlock | null) => {
    setHoveredBlockId(block?.blockId ?? null);
  }, []);

  const handleBlockClick = useCallback(
    (block: PositionedMineruBlock) => {
      activateBlock(block, lRef.current(
        `已定位到右侧结构块 ${block.blockId}`,
        `Focused block ${block.blockId} in the block panel`,
      ), {
        syncBlockList: false,
      });
    },
    [activateBlock],
  );

  const handleCloudParse = useCallback(async () => {
    if (isPaperTaskRunning(libraryOperation, 'mineru')) {
      return;
    }

    if (!pdfPath) {
      const message = lRef.current('请先打开 PDF，再调用云端解析', 'Open a PDF before starting cloud parsing');
      setStatusMessage(message);
      updateLibraryOperation('mineru', 'error', message, 100, 100);
      return;
    }

    if (mineruApiRequiresToken(settings.mineruApiBaseUrl) && !mineruApiToken.trim()) {
      onOpenPreferences();
      const message = lRef.current('请先在设置中填写 MinerU API Token', 'Configure the MinerU API token in Settings first');
      setError(message);
      setStatusMessage(message);
      updateLibraryOperation('mineru', 'error', message, 100, 100);
      return;
    }

    setLoading(true);
    setError('');
    const runningMessage = lRef.current('正在将 PDF 发送到 MinerU 解析…', 'Sending the PDF to MinerU for parsing...');
    setStatusMessage(runningMessage);
    updateLibraryOperation('mineru', 'running', runningMessage, 20, 100);

    try {
      const cachePaths =
        currentDocument && settings.mineruCacheDir.trim()
          ? buildMineruCachePaths(settings.mineruCacheDir.trim(), currentDocument)
          : null;
      const result = await runMineruCloudParse({
        apiToken: mineruApiToken.trim(),
        apiBaseUrl: settings.mineruApiBaseUrl,
        pdfPath,
        extractDir: cachePaths?.directory,
        language: 'ch',
        modelVersion: 'vlm',
        enableFormula: true,
        enableTable: true,
        isOcr: false,
        timeoutSecs: 900,
        pollIntervalSecs: 5,
      });
      const jsonText = result.contentJsonText ?? result.middleJsonText;

      if (!jsonText) {
        throw new Error(
          lRef.current(
            'MinerU 解析成功，但未返回可用的 JSON 内容',
            'MinerU parsing succeeded, but no usable JSON payload was returned.',
          ),
        );
      }

      const pages = parseMineruPages(jsonText);
      let nextMineruPath =
        result.contentJsonPath || result.middleJsonPath || `cloud:${result.fileName}:${result.batchId}`;
      let nextStatusMessage = lRef.current(
        `云端解析完成，批次号 ${result.batchId}`,
        `Cloud parsing finished. Batch ID: ${result.batchId}`,
      );

      if (currentDocument) {
        const savedPaths = await saveMineruParseCache({
          item: currentDocument,
          pdfPath,
          sourceKind: 'cloud',
          contentJsonText: result.contentJsonText,
          middleJsonText: result.middleJsonText,
          markdownText: result.markdownText,
          batchId: result.batchId,
          dataId: result.dataId,
          fileName: result.fileName,
          zipEntries: result.zipEntries,
        }).catch(() => null);

        if (savedPaths) {
          nextMineruPath =
            result.contentJsonPath ||
            result.middleJsonPath ||
            (result.contentJsonText?.trim() ? savedPaths.contentJsonPath : savedPaths.middleJsonPath);
          nextStatusMessage = lRef.current(
            `已保存云端解析结果到：${savedPaths.directory}`,
            `Saved the cloud parsing output to: ${savedPaths.directory}`,
          );
        }
      }

      applyMineruPages(pages, nextMineruPath, {
        item: currentDocument,
        pdfPath,
        pdfSource,
        statusMessage: nextStatusMessage,
      });
      setStatusMessage(nextStatusMessage);
      const blockCount = flattenMineruPages(pages).length;
      updateLibraryOperation('mineru', 'success', nextStatusMessage, blockCount, blockCount || null);
    } catch (nextError) {
      const message =
        nextError instanceof Error ? nextError.message : lRef.current('云端解析失败', 'Cloud parsing failed');
      setError(message);
      setStatusMessage(lRef.current('云端解析失败', 'Cloud parsing failed'));
      updateLibraryOperation('mineru', 'error', message, 100, 100);
    } finally {
      setLoading(false);
    }
  }, [
    applyMineruPages,
    currentDocument,
    libraryOperation,
    mineruApiToken,
    onOpenPreferences,
    pdfPath,
    saveMineruParseCache,
    settings.mineruCacheDir,
    settings.mineruApiBaseUrl,
    updateLibraryOperation,
  ]);

  const loadMineruMarkdownForSummary = useCallback(async () => {
    return loadMineruMarkdownDocument({
      item: currentDocument,
      flatBlocks,
      mineruPath,
      mineruCacheDir: settings.mineruCacheDir,
      readText: readLocalTextFileIfExists,
      buildFallbackMarkdown: buildMineruMarkdownDocument,
      l: lRef.current,
    });
  }, [
    currentDocument,
    flatBlocks,
    mineruPath,
    settings.mineruCacheDir,
  ]);

  const pdfTextKey = pdfScrollSourceKey ? currentDocument.workspaceId + '::' + pdfScrollSourceKey : '';
  const { read: loadCachedPdfDocumentText, attach: attachTextDocument } = useMemo(() =>
    createReaderTextSource(
      async () => {
        const bytes = pdfSource && await loadPdfBinary(pdfSource);
        return bytes ? extractPdfTextByPdfJs(bytes, { preserveLines: true }) : '';
      },
      text => {
        const prefix = 'native-library:';
        if (currentDocument.workspaceId.startsWith(prefix)) {
          void indexLibraryPaperText(currentDocument.workspaceId.slice(prefix.length), text).catch(() => {});
        }
      },
    ), [currentDocument.workspaceId, pdfTextKey, pdfSource]);

  useEffect(() => {
    dismissPicker();
  }, [currentDocument.workspaceId, selectedQaSessionId, dismissPicker]);

  const [cropRequested, setCropRequested] = useState<PdfCropTarget>(false);
  const changeCropTarget = useCallback((target: PdfCropTarget) => {
    if (target) {
      if (overlayAssistant) setAssistantActivePanel(null);
      setWorkspaceStage('reading');
    }
    setCropRequested(target);
  }, [overlayAssistant, setAssistantActivePanel]);
  const requestCrop = useCallback(() => changeCropTarget('draft'), [changeCropTarget]);
  const chooseSections = useCallback((ranges: BuddySectionRange[]) => {
    setSections(ranges);
    setScope(ranges.length ? 'sections' : 'auto');
    setQaError('');
    if (ranges.length) setAssistantActivePanel('chat');
  }, [setAssistantActivePanel, setQaError, setScope, setSections]);
  const systemPromptFor = useCallback((mode: BuddyScope) => {
    return readerPrompt(mode, settings.uiLanguage, settings.buddyPrompts?.readerQa);
  }, [settings.buddyPrompts?.readerQa, settings.uiLanguage]);
  const inspectReference = useCallback(({ page, kind, number }: PaperReference) => {
    setWorkspaceStage('reading');
    setJumpToPageSignal({ pageIndex: page - 1, nonce: Date.now() + Math.random(), reference: { kind, number } });
  }, []);
  const { controls, prepare: prepareBuddy, index: buddyIndex, trackViewport } = useBuddyReading({
    sourceKey: pdfTextKey,
    currentPage: currentPdfPage,
    active: isActive,
    sessionId: selectedQaSessionId,
    scope, setScope, pinned, setPinned, sections: chosenSections, chooseSections,
    title: currentDocument.title,
    loadText: loadCachedPdfDocumentText,
    question: qaInput,
    history: qaMessages,
    streaming: selectedQaSessionLoading,
    loadingAttachments,
    attachments: qaAttachments,
    lens: resolveReaderLensPrompt(readerLens, settings.uiLanguage, settings.buddyPrompts?.lenses),
    systemPromptFor,
    onCrop: requestCrop, inspectReference,
  });

  const questions = useReadingQuestions(currentDocument.workspaceId, isActive, buddyIndex, controls.viewport);
  // A comparison or a reference question is a draft, never a send. Start clean
  // if a chat already contains materials or an unrelated conversation.
  const composePrompt = useCallback((prompt: DraftPrompt) => {
    const canReuse = activeQaSession && !selectedQaSessionLoading && !capturingScreenshot &&
      blankChat(activeQaSession, drafts.get(activeQaSession.id));
    const session = canReuse ? activeQaSession : createQaSession(localeRef.current);
    if (!canReuse) {
      setQaSessions(current => [...current, session]);
      setSelectedQaSessionId(session.id);
    }
    seedDraft(session.id, prompt);
  }, [activeQaSession, selectedQaSessionLoading, capturingScreenshot, drafts, seedDraft]);
  const buddyControls = useMemo(() => ({
    ...controls, questions: questions.controls, pickHighlights: clips.length ? openPicker : undefined,
    clips, drafts, swapSaved, composePrompt, setEdit,
  }), [controls, questions.controls, clips, openPicker, drafts, swapSaved, composePrompt, setEdit]);

  const handleReadingPosition = useCallback((position: ReadingPosition) => {
    currentPdfPageRef.current = position.page;
    setCurrentPdfPage(position.page);
    trackViewport(position);
  }, [trackViewport]);

  const resolveSummaryRequest = useCallback(async () => {
    if (!pdfSource) {
      throw new Error(
        lRef.current(
          '请先加载 PDF，再生成概览。',
          'Load a PDF before generating an overview.',
        ),
      );
    }

    const documentText = await loadCachedPdfDocumentText();

    if (!documentText.trim()) {
      throw new Error(
        lRef.current(
          '当前 PDF 未提取到可用文本，请确认 PDF 包含可读取的文本层或重新加载 PDF。',
          'No usable text was extracted from the current PDF. Please confirm the PDF has a readable text layer or reload the PDF.',
        ),
      );
    }

    return {
      blocks: summaryBlockInputs,
      documentText,
    };
  }, [
    loadCachedPdfDocumentText,
    pdfSource,
    summaryBlockInputs,
  ]);

  const prepareCurrentOverview = useCallback(async () => {
    if (!summaryModelPreset) return null;
    const content = await resolveSummaryRequest();
    return prepareOverview(currentDocument, summaryModelPreset, settings, content, pdfPath);
  }, [currentDocument, pdfPath, resolveSummaryRequest, settings, summaryModelPreset]);

  const handleGeneratePaperSummary = useCallback(
    async (replaceExisting = false) => {
      if (paperSummaryLoading || isPaperTaskRunning(libraryOperation, 'overview')) {
        return;
      }

      if (!currentDocument) {
        return;
      }

      if (!pdfSource) {
        const message = lRef.current(
          '请先加载 PDF，再生成概览。',
          'Load a PDF before generating an overview.',
        );
        setPaperSummaryError(message);
        setStatusMessage(lRef.current('请先加载 PDF 后再生成概览', 'Load a PDF before generating the overview'));
        updateLibraryOperation('overview', 'error', message, 100, 100);
        return;
      }

      if (!summaryModelPreset || !isModelPresetConfigured(summaryModelPreset)) {
        const message = lRef.current(
          '请先在设置中配置概览模型或本地 CLI。',
          'Configure the overview model or a local CLI in Settings first.',
        );
        setPaperSummaryError(message);
        setStatusMessage(lRef.current('缺少概览模型配置', 'Missing overview model'));
        updateLibraryOperation('overview', 'error', message, 100, 100);

        onOpenPreferences();

        return;
      }

      const requestId = summaryRequestIdRef.current + 1;
      summaryRequestIdRef.current = requestId;

      setPaperSummaryLoading(true);
      setPaperSummaryError('');
      const runningMessage = lRef.current('正在生成论文概览…', 'Generating the paper overview...');
      setStatusMessage(runningMessage);
      updateLibraryOperation('overview', 'running', runningMessage, 25, 100);

      try {
        const prepared = await prepareCurrentOverview();
        if (!prepared || summaryRequestIdRef.current !== requestId) return;
        const { sourceKey } = prepared;
        const cachedSummary = replaceExisting ? null : await tryLoadSavedSummary(currentDocument, sourceKey);

        if (cachedSummary) {
          if (summaryRequestIdRef.current !== requestId) {
            return;
          }

          setPaperSummary(cachedSummary);
          setPaperSummarySourceKey(sourceKey);
          const successMessage = lRef.current('已从本地缓存恢复论文概览', 'Restored the paper overview from the local cache');
          setStatusMessage(successMessage);
          updateLibraryOperation('overview', 'success', successMessage, 100, 100);
          return;
        }

        if (summaryRequestIdRef.current !== requestId) return;
        const summary = await summarizeDocumentOpenAICompatible(
          prepared.options, { ...prepared.job, force: replaceExisting },
        );

        if (summaryRequestIdRef.current !== requestId) {
          return;
        }

        // Persist the explicit replacement before changing the visible version.
        await onPersistOverview(currentDocument, summary, sourceKey);
        await saveSummaryCache(currentDocument, sourceKey, summary).catch(() => undefined);
        if (summaryRequestIdRef.current !== requestId) return;
        setPaperSummary(summary);
        setPaperSummarySourceKey(sourceKey);
        const successMessage = lRef.current('论文概览已生成', 'Paper overview generated');
        setStatusMessage(successMessage);
        updateLibraryOperation('overview', 'success', successMessage, 100, 100);
      } catch (nextError) {
        if (summaryRequestIdRef.current !== requestId) {
          return;
        }

        const message =
          nextError instanceof Error
            ? nextError.message
            : lRef.current('生成论文概览失败', 'Failed to generate the paper overview');
        setPaperSummaryError(message);
        setStatusMessage(lRef.current('论文概览生成失败', 'Failed to generate the paper overview'));
        updateLibraryOperation('overview', 'error', message, 100, 100);
      } finally {
        if (summaryRequestIdRef.current === requestId) {
          setPaperSummaryLoading(false);
        }
      }
    },
    [
      currentDocument,
      libraryOperation,
      onOpenPreferences,
      onPersistOverview,
      paperSummaryLoading,
      prepareCurrentOverview,
      saveSummaryCache,
      summaryModelPreset,
      tryLoadSavedSummary,
      updateLibraryOperation,
    ],
  );

  const handleTextSelect = useCallback((selection: TextSelectionPayload, source: TextSelectionSource) => {
    if (!settings.enableSelectionTranslation) {
      return;
    }

    const normalizedText = normalizeSelectedText(selection.text);

    if (!normalizedText) {
      return;
    }

    const now = Date.now();
    const lastCapturedSelection = lastCapturedSelectionRef.current;

    if (
      lastCapturedSelection &&
      lastCapturedSelection.source === source &&
      lastCapturedSelection.text === normalizedText &&
      now - lastCapturedSelection.capturedAt < 250
    ) {
      return;
    }

    lastCapturedSelectionRef.current = {
      source,
      text: normalizedText,
      capturedAt: now,
    };

    const anchorClientRect =
      selection.anchorClientRect &&
      Number.isFinite(selection.anchorClientRect.left) &&
      Number.isFinite(selection.anchorClientRect.top) &&
      Number.isFinite(selection.anchorClientRect.width) &&
      Number.isFinite(selection.anchorClientRect.height)
        ? selection.anchorClientRect
        : undefined;
    const fallbackAnchorClientX =
      anchorClientRect
        ? anchorClientRect.left + anchorClientRect.width / 2
        : window.innerWidth / 2;
    const fallbackAnchorClientY =
      anchorClientRect
        ? selection.placement === 'top'
          ? anchorClientRect.top
          : anchorClientRect.top + anchorClientRect.height
        : window.innerHeight / 2;

    setSelectedExcerpt({
      text: normalizedText,
      lineBboxes: selection.lineBboxes,
      source,
      blockId: selection.blockId,
      createdAt: Date.now(),
      anchorClientX: Number.isFinite(selection.anchorClientX)
        ? selection.anchorClientX
        : fallbackAnchorClientX,
      anchorClientY: Number.isFinite(selection.anchorClientY)
        ? selection.anchorClientY
        : fallbackAnchorClientY,
      anchorClientRect,
      placement: selection.placement,
      pdfLocation: selection.pdfLocation,
    });
    resetSelectedExcerptTranslationState();
    setStatusMessage(
      source === 'pdf'
        ? lRef.current('已选中 PDF 划词', 'Selected text from the PDF')
        : lRef.current('已选中结构块文本', 'Selected text from the structured block'),
    );
  }, [resetSelectedExcerptTranslationState, settings.enableSelectionTranslation]);

  const handleAppendSelectedExcerptToQa = useCallback(() => {
    if (!selectedExcerpt) {
      return;
    }

    const rawText = selectedExcerpt.text.trim();
    if (!rawText) {
      return;
    }

    const pageNum = selectedExcerpt.pdfLocation?.pageNumber;
    const label = pageNum
      ? lRef.current(`第 ${pageNum} 页引文`, `p.${pageNum} quote`)
      : lRef.current('论文引文', 'Excerpt');
    const summary = rawText.replace(/\s+/g, ' ').slice(0, 72);
    const attachment: DocumentChatAttachment = {
      id: `quote-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      kind: 'quote',
      name: label,
      mimeType: 'text/plain',
      size: rawText.length,
      textContent: rawText,
      summary: rawText.length > 72 ? `${summary}…` : summary,
      pdfLocation: selectedExcerpt.pdfLocation ?? {
        pageNumber: currentPdfPageRef.current,
      },
    };

    setQaAttachments((current) => appendUniqueChatAttachments(current, [attachment]));
    releasePdfSelection();
    lastCapturedSelectionRef.current = null;
    autoTranslatedSelectionKeyRef.current = '';
    setSelectedExcerpt(null);
    setActivePdfHighlight((current) =>
      current && (current.blockId.startsWith('selection:') || current.blockId === selectedExcerpt.blockId)
        ? null
        : current,
    );
    resetSelectedExcerptTranslationState();
    setAssistantActivePanel('chat');
    setStatusMessage(lRef.current('已作为引用加入 Buddy', 'Attached quote to Buddy'));
  }, [releasePdfSelection, resetSelectedExcerptTranslationState, selectedExcerpt, setAssistantActivePanel, setQaAttachments]);

  const handleClearSelectedExcerpt = useCallback(() => {
    releasePdfSelection();
    lastCapturedSelectionRef.current = null;
    autoTranslatedSelectionKeyRef.current = '';
    setSelectedExcerpt(null);
    setActivePdfHighlight((current) =>
      current && current.blockId.startsWith('selection:') ? null : current,
    );
    resetSelectedExcerptTranslationState();
    setStatusMessage(lRef.current('已清除划词内容', 'Cleared the selected excerpt'));
  }, [releasePdfSelection, resetSelectedExcerptTranslationState]);

  const handleReadingViewModeChange = useCallback(
    (mode: ReaderViewMode) => {
      setReadingViewMode(mode);
      if (mode !== 'pdf-only' && selectedExcerpt?.origin === 'pdf-block') {
        handleClearSelectedExcerpt();
      }
    },
    [handleClearSelectedExcerpt, selectedExcerpt?.origin],
  );

  useEffect(() => {
    if (
      !selectedExcerpt ||
      !settings.highlightSelectionTranslation ||
      !selectedExcerptTranslation.trim()
    ) {
      return;
    }

    if (selectedExcerpt.source === 'pdf') {
      const highlightTarget = createSelectionHighlightTarget(selectedExcerpt);

      if (highlightTarget) {
        setActivePdfHighlight(highlightTarget);
      }

      return;
    }

    const targetBlock = selectedExcerpt.blockId
      ? blockById.get(selectedExcerpt.blockId) ?? null
      : null;

    if (targetBlock) {
      activateBlock(targetBlock, '', {
        syncPdfHighlight: true,
        scrollPdfHighlight: false,
        syncBlockList: false,
      });
    }
  }, [
    activateBlock,
    blockById,
    createSelectionHighlightTarget,
    selectedExcerpt,
    selectedExcerptTranslation,
    settings.highlightSelectionTranslation,
  ]);

  useEffect(() => {
    if (!selectedExcerpt) {
      return;
    }

    if (
      selectedExcerpt.origin === 'pdf-block'
        ? !settings.enablePdfParagraphTranslationPopover
        : !settings.enableSelectionTranslation
    ) {
      handleClearSelectedExcerpt();
    }
  }, [
    handleClearSelectedExcerpt,
    selectedExcerpt,
    settings.enablePdfParagraphTranslationPopover,
    settings.enableSelectionTranslation,
  ]);

  const legacyHandlePdfAnnotationSaveSuccess = useCallback((path: string) => {
    setStatusMessage(
      lRef.current(
        `已切换到标注后的 PDF：${path}`,
        `Switched to the annotated PDF: ${path}`,
      ),
    );
  }, []);

  const switchCurrentPdfFile = useCallback(
    async (path: string, nextStatusMessage: string) => {
      setLoading(true);
      setError('');

      try {
        const nextSource: Exclude<PdfSource, null> = { kind: 'local-path', path };

        if (!(await localPathExists(path))) {
          throw new Error(
            lRef.current(
              `PDF 文件不存在：${path}`,
              `PDF file does not exist: ${path}`,
            ),
          );
        }

        setPdfSource(nextSource);
        setPdfData(null);
        setPdfPath(path);
        setCurrentDocument((current) => ({ ...current, localPdfPath: path }));
        setStatusMessage(nextStatusMessage);
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : lRef.current('切换 PDF 失败', 'Failed to switch PDF'));
        setStatusMessage(lRef.current('切换 PDF 失败', 'Failed to switch PDF'));
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const handlePdfAnnotationSaveSuccess = useCallback(
    (path: string) => {
      void switchCurrentPdfFile(
        path,
        lRef.current(
          `已切换到已保存的批注版 PDF：${getFileNameFromPath(path)}`,
          `Switched to the saved annotated PDF: ${getFileNameFromPath(path)}`,
        ),
      );
    },
    [switchCurrentPdfFile],
  );

  const handleOpenOriginalPdf = useCallback(() => {
    if (!originalPdfPath) {
      setStatusMessage(lRef.current('当前论文没有可切换的原始 PDF', 'No original PDF is available for this paper'));
      return;
    }

    void switchCurrentPdfFile(
      originalPdfPath,
      lRef.current(
        `已切换到原始 PDF：${getFileNameFromPath(originalPdfPath)}`,
        `Switched to the original PDF: ${getFileNameFromPath(originalPdfPath)}`,
      ),
    );
  }, [originalPdfPath, switchCurrentPdfFile]);

  const handleSelectProjectPdf = useCallback(
    (path: string) => {
      if (!path.trim()) {
        return;
      }

      if (currentLocalPdfPath && isSameLocalPath(path, currentLocalPdfPath)) {
        return;
      }

      void switchCurrentPdfFile(
        path,
        lRef.current(
          `已切换到 PDF：${getFileNameFromPath(path)}`,
          `Switched to PDF: ${getFileNameFromPath(path)}`,
        ),
      );
    },
    [currentLocalPdfPath, switchCurrentPdfFile],
  );

  const handleOpenFloatingAssistant = useCallback(() => {
    setAssistantDetached(true);
    setAssistantActivePanel('chat');
    setWorkspaceStage('reading');
    setStatusMessage(
      lRef.current('文档问答已切换为独立浮动窗口', 'Moved document chat to a detached floating window'),
    );
  }, []);

  const handleAttachAssistant = useCallback(() => {
    setAssistantDetached(false);
    setAssistantActivePanel('chat');
    setStatusMessage(lRef.current('文档问答已停靠回右侧面板', 'Docked document chat back to the right sidebar'));
  }, []);

  const handleCreateQaSession = useCallback(() => {
    if (activeQaSession && !selectedQaSessionLoading && !capturingScreenshot &&
        blankChat(activeQaSession, drafts.get(activeQaSession.id))) return;
    const nextSession = createQaSession(localeRef.current);

    setQaSessions((current) => [...current, nextSession]);
    setSelectedQaSessionId(nextSession.id);

    setStatusMessage(lRef.current('已创建新会话', 'Created a new chat session'));
  }, [activeQaSession, capturingScreenshot, drafts, selectedQaSessionLoading]);

  const handleSelectQaSession = useCallback(
    (sessionId: string) => {
      if (sessionId === selectedQaSessionId) {
        return;
      }

      const nextSession = resolveQaSessionSelection(qaSessions, sessionId);

      if (!nextSession) {
        return;
      }

      setSelectedQaSessionId(nextSession.id);

      setStatusMessage(
        lRef.current(`已切换到会话：${nextSession.title}`, `Switched to session: ${nextSession.title}`),
      );
    },
    [qaSessions, selectedQaSessionId],
  );

  const handleDeleteQaSession = useCallback(
    (sessionId: string) => {
      if (qaRunningSessionIds.includes(sessionId) || [...revisions.current.values()].some(source => source.id === sessionId)) {
        setStatusMessage(lRef.current('当前会话正在回复，完成后再删除。', 'This chat is replying. Delete it after the reply finishes.'));
        return;
      }

      const nextSelection = removeQaSession(
        qaSessions,
        sessionId,
        () => createQaSession(localeRef.current),
      );

      if (!nextSelection.removed) {
        return;
      }

      setQaSessions(nextSelection.sessions);
      setSelectedQaSessionId((current) =>
        current === sessionId ? nextSelection.selectedSessionId : current,
      );

      useRecall.getState().forget([currentDocument.workspaceId], sessionId);
      discardDraft(sessionId);
      setStatusMessage(lRef.current('已删除会话', 'Deleted the chat session'));
    },
    [currentDocument.workspaceId, discardDraft, qaRunningSessionIds, qaSessions],
  );

  const handleQaPresetChange = useCallback(
    (presetId: string) => {
      const nextPreset = resolveQaModelPreset(qaModelPresets, presetId);

      if (!nextPreset) {
        return;
      }

      setSelectedQaPresetId(nextPreset.id);
      onQaActivePresetChange(nextPreset.id);
      setStatusMessage(
        lRef.current(`已切换问答模型：${nextPreset.label}`, `Switched QA model: ${nextPreset.label}`),
      );
    },
    [onQaActivePresetChange, qaModelPresets],
  );

  const handleRemoveAttachment = useCallback((attachmentId: string) => {
    if (scope === 'attachments' && qaAttachments.length === 1 && qaAttachments[0].id === attachmentId) {
      setScope('auto');
    }
    setQaAttachments((current) => current.filter((attachment) => attachment.id !== attachmentId));
  }, [qaAttachments, scope, setQaAttachments, setScope]);

  const reloadNotes = useCallback(async () => {
    setNotesLoading(true);
    setNotesError('');

    try {
      const nextNotes = await listStoredNotes({ limit: 1000 });

      setNotes(nextNotes);
      setReaderNoteExternalUpdate((current) =>
        current && nextNotes.some((note) => note.id === current.id) ? current : null,
      );
      setActiveNoteId((current) =>
        current && nextNotes.some((note) => note.id === current)
          ? current
          : nextNotes[0]?.id ?? null,
      );
    } catch (nextError) {
      setNotes([]);
      setActiveNoteId(null);
      setNotesError(
        nextError instanceof Error
          ? nextError.message
          : lRef.current('加载笔记失败', 'Failed to load notes'),
      );
    } finally {
      setNotesLoading(false);
    }
  }, [setActiveNoteId, setNotes, setNotesError, setNotesLoading]);

  const handleJumpToPdfPage = useCallback((pageNumber: number) => {
    if (!Number.isFinite(pageNumber) || pageNumber < 1) return;
    setWorkspaceStage('reading');
    if (overlayAssistant) setAssistantActivePanel(null);
    setJumpToPageSignal({
      pageIndex: Math.max(0, Math.round(pageNumber) - 1),
      nonce: Date.now() + Math.random(),
    });
  }, [overlayAssistant, setAssistantActivePanel]);

  const handleSelectNote = useCallback((note: Note) => {
    setActiveNoteId(note.id);
    setAssistantActivePanel('notes');
  }, []);

  const handleJumpToNote = useCallback((note: Note) => {
    setActiveNoteId(note.id);
    setSelectedAnnotationId(null);
    setWorkspaceStage('reading');
    setAssistantActivePanel('notes');

    if (note.paperId && note.paperId !== currentDocument.workspaceId) {
      setStatusMessage(lRef.current('该笔记属于其他文献，请先打开对应文献', 'This note belongs to another paper. Open that paper first.'));
      return;
    }

    const highlightTarget = buildNotePdfHighlightTarget(note);

    if (!highlightTarget) {
      setStatusMessage(lRef.current('该笔记没有绑定 PDF 位置', 'This note is not linked to a PDF location'));
      return;
    }

    setActivePdfHighlight(highlightTarget);
    setPdfHighlightSignal((current) => current + 1);
    setStatusMessage(
      lRef.current(
        `已定位到笔记：${note.title || '未命名笔记'}`,
        `Located note: ${note.title || 'Untitled Note'}`,
      ),
    );
  }, [currentDocument.workspaceId, setActiveNoteId, setAssistantActivePanel]);

  const applyNoteAnchorJump = useCallback((detail: JumpToNoteAnchorEventDetail) => {
    const agentRagJump = detail.jumpSource === 'agent-rag';
    const label = detail.anchorLabel || detail.noteTitle || lRef.current('未命名引用', 'Untitled reference');
    const targetBlock = detail.blockId
      ? flatBlocks.find((block) => block.blockId === detail.blockId)
      : null;

    if (targetBlock) {
      setSelectedAnnotationId(null);
      setWorkspaceStage('reading');
      setPendingBlockAnchorJump((current) =>
        current?.requestId === detail.requestId ? null : current,
      );

      if (!agentRagJump) {
        setActiveNoteId(detail.noteId);
        setAssistantActivePanel('notes');
      }

      activateBlock(
        targetBlock,
        lRef.current(`已定位到引用：${label}`, `Located reference: ${label}`),
      );
      return true;
    }

    if (detail.blockId && flatBlocks.length === 0) {
      setPendingBlockAnchorJump(detail);
      return false;
    }

    const pageIndex =
      typeof detail.pageIndex === 'number' && Number.isFinite(detail.pageIndex)
        ? Math.max(0, Math.trunc(detail.pageIndex))
        : null;
    if (detail.sourceType === 'ai-chat' && pageIndex !== null && !detail.pdfLocation?.bbox) {
      setSelectedAnnotationId(null);
      setActiveNoteId(detail.noteId);
      setAssistantActivePanel('notes');
      setActivePdfHighlight(null);
      setAiHoveredTarget(null);
      const excerptText = detail.previewText?.trim();
      setAiPinnedTarget(excerptText ? {
        pageNumber: pageIndex + 1,
        blockIds: [], matchKind: 'quote', excerptText,
        label: detail.anchorLabel,
      } : null);
      handleJumpToPdfPage(pageIndex + 1);
      if (excerptText) setAiLinkedJumpSignal(signal => signal + 1);
      return true;
    }

    const pageHighlightTarget: PdfHighlightTarget | null =
      pageIndex !== null
        ? {
            blockId: `agent-rag:${detail.anchorId || pageIndex}`,
            pageIndex,
            bbox: [0, 0, 1000, 1000] as [number, number, number, number],
            bboxCoordinateSystem: 'normalized-1000',
            bboxPageSize: [1000, 1000],
          }
        : null;
    const highlightTarget = buildNoteAnchorPdfHighlightTarget(detail) ?? pageHighlightTarget;

    if (!highlightTarget) {
      if (detail.blockId) {
        setPendingBlockAnchorJump(detail);
      }
      setStatusMessage(lRef.current('该引用没有绑定 PDF 位置', 'This reference is not linked to a PDF location'));
      return false;
    }

    setSelectedAnnotationId(null);
    setWorkspaceStage('reading');
    setPendingBlockAnchorJump((current) =>
      current?.requestId === detail.requestId ? null : current,
    );

    if (!agentRagJump) {
      setActiveNoteId(detail.noteId);
      setAssistantActivePanel('notes');
    }

    setActivePdfHighlight(highlightTarget);
    setPdfHighlightSignal((current) => current + 1);
    setStatusMessage(
      lRef.current(
        `已定位到引用：${label}`,
        `Located reference: ${label}`,
      ),
    );
    return true;
  }, [activateBlock, flatBlocks, handleJumpToPdfPage, setActiveNoteId, setAssistantActivePanel]);

  const handleJumpToNoteAnchor = useCallback((note: Note, anchor: NoteAnchor) => {
    const targetWorkspaceId = resolveNoteAnchorWorkspaceId(note, anchor);
    const detail = buildNoteAnchorJumpDetail(note, anchor);

    if (targetWorkspaceId && targetWorkspaceId !== currentDocument.workspaceId) {
      setActiveNoteId(note.id);
      setAssistantActivePanel('notes');
      emitJumpToNoteAnchor(detail);
      return;
    }

    applyNoteAnchorJump(detail);
  }, [applyNoteAnchorJump, currentDocument.workspaceId, setActiveNoteId, setAssistantActivePanel]);

  const handleCreateNote = useCallback(
    async (request: CreateNoteRequest) => {
      setNotesSaving(true);
      setNotesError('');

      try {
        const created = await createStoredNote(
          {
            ...request,
            paperId: request.paperId || currentDocument.workspaceId,
          },
          { sourceId: readerNoteEditorSourceId },
        );

        setNotes((current) => [created, ...current.filter((note) => note.id !== created.id)]);
        setReaderNoteExternalUpdate((current) => (current?.id === created.id ? null : current));
        setActiveNoteId(created.id);
        setAssistantActivePanel('notes');
        setStatusMessage(lRef.current('已创建笔记', 'Created note'));
        return created;
      } catch (nextError) {
        setNotesError(
          nextError instanceof Error
            ? nextError.message
            : lRef.current('创建笔记失败', 'Failed to create note'),
        );
        return null;
      } finally {
        setNotesSaving(false);
      }
    },
    [currentDocument.workspaceId, readerNoteEditorSourceId],
  );

  const handleCreateStandaloneNote = useCallback(() => {
    void handleCreateNote({
      paperId: currentDocument.workspaceId,
      type: 'standalone',
      title: lRef.current('新的阅读笔记', 'New Reading Note'),
      content: '',
      tags: [],
      color: '#f3f4f6',
    });
  }, [currentDocument.workspaceId, handleCreateNote]);

  const handleUpdateNote = useCallback(async (
    noteId: string,
    patch: UpdateNoteRequest,
    options: NoteMutationOptions = {},
  ) => {
    setNotesSaving(true);
    setNotesError('');
    let savedNote: Note | undefined;

    try {
      const updated = await updateStoredNote(noteId, patch, {
        ...options,
        sourceId: options.sourceId ?? readerNoteEditorSourceId,
      });
      savedNote = updated;

      setNotes((current) =>
        sortReaderNotes(current.map((note) => (note.id === updated.id ? updated : note))),
      );
      setReaderNoteExternalUpdate((current) => (current?.id === updated.id ? null : current));
      if (!options.sourceId) setActiveNoteId(updated.id);
      setStatusMessage(lRef.current('已保存笔记', 'Saved note'));
    } catch (nextError) {
      setNotesError(
        nextError instanceof Error
          ? nextError.message
          : lRef.current('保存笔记失败', 'Failed to save note'),
      );
    } finally {
      setNotesSaving(false);
    }
    return savedNote;
  }, [readerNoteEditorSourceId]);

  const livingNote = useMemo(() => findPaperReadingNote(
    notes, currentDocument.workspaceId, currentDocument.itemKey,
  ), [currentDocument.itemKey, currentDocument.workspaceId, notes]);

  const handleAddSelectionToNote = useCallback(async (excerptOverride?: SelectedExcerpt) => {
    const excerpt = excerptOverride ?? selectedExcerpt;

    if (!excerpt?.text.trim()) {
      setStatusMessage(lRef.current('请先在 PDF 或正文中划词', 'Select text in the PDF or document first'));
      return;
    }

    const anchor = createNoteAnchorFromSelection(excerpt, currentDocument.workspaceId, currentDocument.title);
    let targetNote: Note | null = livingNote ?? resolveReaderNoteAnchorTarget(notes, activeNoteId);

    if (!targetNote) {
      const shortPaperTitle =
        currentDocument.title.length > 26
          ? `${currentDocument.title.slice(0, 26)}…`
          : currentDocument.title;
      targetNote = await handleCreateNote(
        buildSelectedExcerptNoteCreateRequest({
          paperId: currentDocument.workspaceId,
          selectedExcerpt: excerpt,
          title: lRef.current(`《${shortPaperTitle}》精读笔记`, `${shortPaperTitle} — Reading Note`),
        }),
      );

      if (!targetNote) {
        return;
      }
    }

    setActiveNoteId(targetNote.id);
    setAssistantActivePanel('notes');
    setPendingNoteAnchorInsert(buildPendingNoteAnchorInsert(targetNote.id, anchor));
    setStatusMessage(lRef.current('已插入当前笔记，保存后同步定位', 'Inserted into the current note. Save to sync the reference.'));
  }, [
    activeNoteId,
    currentDocument.title,
    currentDocument.workspaceId,
    handleCreateNote,
    livingNote,
    notes,
    selectedExcerpt,
    setActiveNoteId,
    setAssistantActivePanel,
  ]);

  const handleAddBlockToNote = useCallback(
    (block: PositionedMineruBlock, selection: TextSelectionPayload) => {
      const normalizedText = normalizeSelectedText(selection.text);

      if (!normalizedText) {
        setStatusMessage(lRef.current('当前结构块没有可引用文本', 'This block has no text to cite.'));
        return;
      }

      const blockPdfLocation =
        selection.pdfLocation ??
        (block.bbox
          ? {
              pageNumber: block.pageIndex + 1,
              bbox: block.bbox,
              bboxCoordinateSystem: block.bboxCoordinateSystem,
              bboxPageSize: block.bboxPageSize,
            }
          : undefined);

      const nextExcerpt: SelectedExcerpt = {
        text: normalizedText,
        source: 'blocks',
        origin: 'pdf-block',
        blockId: selection.blockId ?? block.blockId,
        createdAt: Date.now(),
        anchorClientX: selection.anchorClientX,
        anchorClientY: selection.anchorClientY,
        anchorClientRect: selection.anchorClientRect,
        placement: selection.placement,
        pdfLocation: blockPdfLocation,
      };

      setSelectedExcerpt(nextExcerpt);
      resetSelectedExcerptTranslationState();
      void handleAddSelectionToNote(nextExcerpt);
    },
    [handleAddSelectionToNote, resetSelectedExcerptTranslationState],
  );

  const handlePendingNoteAnchorInsertHandled = useCallback((requestId: string) => {
    setPendingNoteAnchorInsert((current) =>
      current?.requestId === requestId ? null : current,
    );
  }, []);

  const handleDeleteNote = useCallback(async (noteId: string) => {
    setNotesSaving(true);
    setNotesError('');

    try {
      await deleteStoredNote(noteId, { sourceId: readerNoteEditorSourceId });
      setReaderNoteExternalUpdate((current) => (current?.id === noteId ? null : current));
      setNotes((current) => {
        const nextNotes = current.filter((note) => note.id !== noteId);
        setActiveNoteId((activeId) => (activeId === noteId ? nextNotes[0]?.id ?? null : activeId));
        return nextNotes;
      });
      setStatusMessage(lRef.current('已删除笔记', 'Deleted note'));
    } catch (nextError) {
      setNotesError(
        nextError instanceof Error
          ? nextError.message
          : lRef.current('删除笔记失败', 'Failed to delete note'),
      );
    } finally {
      setNotesSaving(false);
    }
  }, [readerNoteEditorSourceId]);

  const handleReaderNoteExternalUpdateApply = useCallback((note: Note) => {
    setReaderNoteExternalUpdate((current) => (current?.id === note.id ? null : current));
    setNotes((current) => {
      const exists = current.some((item) => item.id === note.id);
      const nextNotes = exists
        ? current.map((item) => (item.id === note.id ? note : item))
        : [note, ...current];

      return sortReaderNotes(nextNotes);
    });
    setActiveNoteId((current) => current ?? note.id);
  }, [setActiveNoteId, setNotes]);

  const qaAttachmentsRef = useRef(qaAttachments);
  qaAttachmentsRef.current = qaAttachments;

  const handleAddCustomAttachment = useCallback(
    (attachment: DocumentChatAttachment) => {
      const next = appendUniqueChatAttachments(qaAttachmentsRef.current, [attachment]);
      qaAttachmentsRef.current = next;
      setQaAttachments(next);
      setStatusMessage(
        lRef.current(`已挂载：${attachment.name}`, `Attached: ${attachment.name}`),
      );
    },
    [setQaAttachments],
  );

  const handlePdfCrop = useCallback((attachment: DocumentChatAttachment, origin?: 'reference' | 'pin') => {
    // An isolated caption or crop should not send the surrounding paper by
    // default. Keep explicit reading scopes and in-progress comparisons intact.
    const nextScope = scopeForCrop(scope, buddyControls.pinned, qaAttachmentsRef.current.length, origin, qaInput);
    if (scope !== nextScope) setScope(nextScope);
    handleAddCustomAttachment(attachment);
    setCropRequested(false);
    setAssistantActivePanel('chat');
    setQaError('');
    setSelectedExcerpt(null);
  }, [buddyControls.pinned, handleAddCustomAttachment, qaInput, scope, setAssistantActivePanel, setQaError, setScope]);

  const readingNoteBusy = useRef(false);

  const saveReadingMaterial = useCallback(async (material: ReadingMaterial) => {
    if (readingNoteBusy.current) return;
    const t = lRef.current;
    const paperId = currentDocument.workspaceId;
    readingNoteBusy.current = true;
    try {
      // Read the current stored copy. Another editor or a just-closed sidebar
      // may have committed an edit since the chat was opened.
      const [{ buildReadingNote, appendReadingNote }, target] = await Promise.all([
        import('./readingNote'),
        livingNote ? getStoredNote(livingNote.id)
          : listStoredNotes({ paperId, limit: 1000 }).then(items =>
              findPaperReadingNote(items, paperId, currentDocument.itemKey)),
      ]);
      if (livingNote && !target) {
        await reloadNotes();
        setStatusMessage(t('笔记已移除，请再试一次', 'The note was removed. Please try again.'));
        return;
      }
      if (target && hasNoteEditorDraft(readerNoteEditorSourceId, target.id)) {
        handleSelectNote(target);
        setStatusMessage(t('精读笔记有未保存的修改，请先保存，再追加回答',
          'Save your pending edits to the reading note before appending this answer.'));
        return;
      }
      const addition = buildReadingNote({
        paperId, title: currentDocument.title, index: buddyIndex, english: locale === 'en-US',
      }, material, target);
      if (!addition) {
        if (target) {
          handleSelectNote(target);
          setStatusMessage(t('已在精读笔记中，未重复添加', 'Already in the reading note.'));
        } else setStatusMessage(t('暂无可保存的回答', 'No answer to save yet.'));
        return;
      }
      const saved = target
        ? await handleUpdateNote(target.id, appendReadingNote(target, addition))
        : await handleCreateNote(addition);
      if (!saved) {
        setStatusMessage(t('笔记保存失败，原回答已保留，可重试', 'Could not save the note. The answer is still here.'));
        return;
      }
      handleSelectNote(saved);
      setStatusMessage(target
        ? t('已追加至「' + saved.title + '」', 'Appended to ' + saved.title)
        : t('已保存为精读笔记', 'Saved as a reading note'));
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : t('保存笔记失败', 'Failed to save note'));
    } finally {
      readingNoteBusy.current = false;
    }
  }, [buddyIndex, currentDocument.itemKey, currentDocument.title, currentDocument.workspaceId,
    handleCreateNote, handleSelectNote, handleUpdateNote, livingNote, locale, readerNoteEditorSourceId, reloadNotes]);

  const handleSaveAssistantMessageAsNote = useCallback((message: DocumentChatMessage) => {
    const session = qaSessions.find(item => item.messages.some(entry => entry.id === message.id));
    if (session && message.content.trim() && !qaRunningSessionIds.includes(session.id)) {
      void saveReadingMaterial({ session, answer: message });
    }
  }, [qaRunningSessionIds, qaSessions, saveReadingMaterial]);

  const handleSaveQaSessionAsNote = useCallback(() => {
    if (activeQaSession && !selectedQaSessionLoading) void saveReadingMaterial({ session: activeQaSession });
  }, [activeQaSession, saveReadingMaterial, selectedQaSessionLoading]);

  const handleUpdateAnnotation = useCallback((annotationId: string, nextNote: string, pen?: string) => {
    setAnnotations((current) =>
      current.map((annotation) =>
        annotation.id === annotationId
          ? { ...(pen ? recolorMark(annotation, pen) : annotation), note: nextNote, updatedAt: Date.now() }
          : annotation,
      ),
    );
    setStatusMessage(lRef.current('批注已保存', 'Annotation saved'));
  }, []);

  const exportableAnnotationCount = useMemo(
    () =>
      annotations.filter(
        (item) =>
          item.blockType === 'user-highlight' ||
          item.blockType === 'user-underline' ||
          item.blockType === 'buddy-note',
      ).length,
    [annotations],
  );

  const handleExportAnnotationsToNote = useCallback(() => {
    const items = annotations
      .filter(
        (item) =>
          item.blockType === 'user-highlight' ||
          item.blockType === 'user-underline' ||
          item.blockType === 'buddy-note',
      )
      .slice()
      .sort((left, right) => {
        if (left.pageIndex !== right.pageIndex) return left.pageIndex - right.pageIndex;
        return (left.bbox?.[1] ?? 0) - (right.bbox?.[1] ?? 0);
      });

    if (items.length === 0) {
      setStatusMessage(lRef.current('当前论文暂无高亮或批注可汇入', 'No highlights or annotations to export'));
      return;
    }

    void saveReadingMaterial({ marks: items });
  }, [annotations, saveReadingMaterial]);

  const handleMarkSelection = useCallback(
    (kind: 'highlight' | 'underline', color: string) => {
      const excerpt = selectedExcerpt;
      const loc = excerpt?.pdfLocation;
      if (!excerpt?.text.trim() || !loc?.bbox) {
        return;
      }
      const now = Date.now();
      const prefix = kind === 'underline' ? 'user-ul' : 'user-hl';
      const nextAnnotation: PaperAnnotation = {
        id: `${prefix}-${now}-${Math.random().toString(16).slice(2, 8)}`,
        blockId: `${prefix}:${color}:${now}`,
        blockType: kind === 'underline' ? 'user-underline' : 'user-highlight',
        pageIndex: Math.max(0, Math.round(loc.pageNumber - 1)),
        bbox: loc.bbox,
        bboxCoordinateSystem: loc.bboxCoordinateSystem,
        bboxPageSize: loc.bboxPageSize,
        note: '',
        ...savedHighlight(excerpt.text),
        lineBboxes: excerpt.lineBboxes,
        createdAt: now,
        updatedAt: now,
      };
      setAnnotations((current) => [nextAnnotation, ...current]);
      handleClearSelectedExcerpt();
      setStatusMessage(
        kind === 'underline'
          ? lRef.current('已添加下划线', 'Underline added')
          : lRef.current('已添加高亮', 'Highlight added'),
      );
    },
    [handleClearSelectedExcerpt, selectedExcerpt],
  );

  const handlePinAssistantMessageToPdf = useCallback(
    async (message: DocumentChatMessage, distill = false) => {
      if (pinningMessageId) {
        return;
      }

      const session =
        qaSessions.find((item) => item.messages.some((sessionMessage) => sessionMessage.id === message.id)) ??
        activeQaSession;
      const messageIndex = session?.messages.findIndex((sessionMessage) => sessionMessage.id === message.id) ?? -1;
      const precedingUser =
        messageIndex >= 0
          ? [...(session?.messages.slice(0, messageIndex) ?? [])]
              .reverse()
              .find((sessionMessage) => sessionMessage.role === 'user') ?? null
          : null;
      const question = precedingUser?.content.trim() ?? '';
      const answer = message.content.trim();
      if (!answer) {
        return;
      }

      const quoteWithBbox = precedingUser?.attachments?.find(
        (attachment) => (attachment.kind === 'quote' || attachment.kind === 'screenshot') &&
          attachment.pdfLocation?.bbox && attachment.pdfLocation?.pageNumber,
      );
      const anyWithPage = precedingUser?.attachments?.find(
        (attachment) => attachment.pdfLocation?.pageNumber,
      );
      const isBodyBlockType = (type?: string) => {
        const normalized = (type || '').toLowerCase();
        return normalized !== 'title' && normalized !== 'header' && normalized !== 'footer' && normalized !== 'page_number';
      };

      // Resolve the exact paragraph/text bbox in priority order so the vertical line
      // attaches directly next to the annotated text instead of the title or blank margin.
      let resolvedPinBbox: [number, number, number, number] | null = quoteWithBbox?.pdfLocation?.bbox ?? null;
      let resolvedPinPageIndex: number | null = quoteWithBbox?.pdfLocation?.pageNumber
        ? Math.max(0, quoteWithBbox.pdfLocation.pageNumber - 1)
        : null;
      let resolvedPinCoordSys = quoteWithBbox?.pdfLocation?.bboxCoordinateSystem;
      let resolvedPinPageSize = quoteWithBbox?.pdfLocation?.bboxPageSize;
      let resolvedPinBlockId: string | null = null;

      if (!resolvedPinBbox && selectedExcerpt?.pdfLocation?.bbox && selectedExcerpt.pdfLocation.pageNumber) {
        resolvedPinBbox = selectedExcerpt.pdfLocation.bbox;
        resolvedPinPageIndex = Math.max(0, selectedExcerpt.pdfLocation.pageNumber - 1);
        resolvedPinCoordSys = selectedExcerpt.pdfLocation.bboxCoordinateSystem;
        resolvedPinPageSize = selectedExcerpt.pdfLocation.bboxPageSize;
      }

      const inlineAnchors: Array<{ pageNumber?: number; quote: string }> = [];
      const anchorRegex = /\[\[p\.(\d+)\|([^\]]+)\]\]/g;
      let anchorMatch: RegExpExecArray | null = null;
      while ((anchorMatch = anchorRegex.exec(answer)) !== null) {
        const pNum = Number(anchorMatch[1]);
        const qText = (anchorMatch[2] || '').trim();
        if (qText) {
          inlineAnchors.push({
            pageNumber: Number.isFinite(pNum) && pNum >= 1 ? pNum : undefined,
            quote: qText,
          });
        }
      }

      const resolvedTarget = !resolvedPinBbox
        ? resolveQaPassageToSourceTarget({
            payload: {
              text: `${question}\n${answer}`,
              citations: message.citations,
              sourceAnchors: inlineAnchors.length > 0 ? inlineAnchors : undefined,
            },
            blocks: flatBlocks,
            index: flatBlocks.length > 0 ? buildQaSourceBlockIndex(flatBlocks) : null,
            preferredPageNumber: anyWithPage?.pdfLocation?.pageNumber ?? currentPdfPageRef.current ?? 1,
          })
        : null;

      if (!resolvedPinBbox && flatBlocks.length > 0 && resolvedTarget && resolvedTarget.blockIds.length > 0) {
        const candidateBlocks = resolvedTarget.blockIds
          .map((id) => flatBlocks.find((block) => block.blockId === id && Boolean(block.bbox)))
          .filter((block): block is NonNullable<typeof block> => Boolean(block));
        const matchedBlock =
          candidateBlocks.find((block) => isBodyBlockType(block.type)) ??
          candidateBlocks[0] ??
          null;
        if (matchedBlock?.bbox) {
          resolvedPinBbox = matchedBlock.bbox;
          resolvedPinPageIndex = matchedBlock.pageIndex;
          resolvedPinCoordSys = matchedBlock.bboxCoordinateSystem;
          resolvedPinPageSize = matchedBlock.bboxPageSize;
          resolvedPinBlockId = matchedBlock.blockId;
        }
      }

      if (!resolvedPinBbox && message.citations && message.citations.length > 0 && flatBlocks.length > 0) {
        for (const citation of message.citations) {
          const matchedBlock = citation.blockId
            ? flatBlocks.find((block) => block.blockId === citation.blockId && Boolean(block.bbox) && isBodyBlockType(block.type))
            : undefined;
          if (matchedBlock?.bbox) {
            resolvedPinBbox = matchedBlock.bbox;
            resolvedPinPageIndex = matchedBlock.pageIndex;
            resolvedPinCoordSys = matchedBlock.bboxCoordinateSystem;
            resolvedPinPageSize = matchedBlock.bboxPageSize;
            resolvedPinBlockId = matchedBlock.blockId;
            break;
          }
        }
      }

      // Pure/unparsed PDF fallback: match directly against rendered PDF.js .textLayer spans
      // so annotations attach to the exact annotated sentence/paragraph even without MinerU blocks.
      if (!resolvedPinBbox && resolvedTarget && tabRootRef.current) {
        const pageElements = Array.from(
          tabRootRef.current.querySelectorAll<HTMLElement>('.page[data-page-number]'),
        );
        const domPages: Array<{
          pageNumber: number;
          visible: boolean;
          spans: string[];
          spanEls: HTMLElement[];
          pageEl: HTMLElement;
        }> = [];
        for (const pageEl of pageElements) {
          const pageNumber = Number(pageEl.getAttribute('data-page-number') || '0');
          if (!Number.isFinite(pageNumber) || pageNumber < 1) continue;
          const textLayer = pageEl.querySelector<HTMLElement>('.textLayer');
          if (!textLayer) continue;
          const spanEls = Array.from(textLayer.querySelectorAll<HTMLElement>('span:not(.markedContent)'));
          if (spanEls.length === 0) continue;
          const pageRect = pageEl.getBoundingClientRect();
          const visible = pageRect.bottom > 0 && pageRect.top < window.innerHeight;
          domPages.push({
            pageNumber,
            visible,
            spans: spanEls.map((el) => el.textContent || ''),
            spanEls,
            pageEl,
          });
        }
        const spanMatch = matchPdfTextSpansForQaTarget(domPages, resolvedTarget);
        if (spanMatch && spanMatch.spanIndexes.length > 0) {
          const matchedDomPage = domPages.find((p) => p.pageNumber === spanMatch.pageNumber);
          if (matchedDomPage) {
            const pageRect = matchedDomPage.pageEl.getBoundingClientRect();
            if (pageRect.width > 10 && pageRect.height > 10) {
              let minX = Infinity;
              let minY = Infinity;
              let maxX = -Infinity;
              let maxY = -Infinity;
              for (const idx of spanMatch.spanIndexes) {
                const el = matchedDomPage.spanEls[idx];
                if (!el) continue;
                const r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) continue;
                minX = Math.min(minX, r.left - pageRect.left);
                minY = Math.min(minY, r.top - pageRect.top);
                maxX = Math.max(maxX, r.right - pageRect.left);
                maxY = Math.max(maxY, r.bottom - pageRect.top);
              }
              if (Number.isFinite(minX) && maxX > minX && maxY > minY) {
                const x0 = Math.max(0, Math.min(980, Math.round((minX / pageRect.width) * 1000)));
                const y0 = Math.max(0, Math.min(980, Math.round((minY / pageRect.height) * 1000)));
                const x1 = Math.max(x0 + 20, Math.min(1000, Math.round((maxX / pageRect.width) * 1000)));
                const y1 = Math.max(y0 + 18, Math.min(1000, Math.round((maxY / pageRect.height) * 1000)));
                resolvedPinBbox = [x0, y0, x1, y1];
                resolvedPinPageIndex = spanMatch.pageNumber - 1;
                resolvedPinCoordSys = 'normalized-1000';
                resolvedPinPageSize = undefined;
              }
            }
          }
        }
      }

      const targetPageNumber =
        (resolvedPinPageIndex !== null ? resolvedPinPageIndex + 1 : null) ??
        resolvedTarget?.pageNumber ??
        anyWithPage?.pdfLocation?.pageNumber ??
        message.qaContext?.reading?.page ??
        currentPdfPageRef.current ??
        1;
      const targetPageIndex = Math.max(0, targetPageNumber - 1);

      if (!resolvedPinBbox && activeBlock && activeBlock.pageIndex === targetPageIndex && activeBlock.bbox && isBodyBlockType(activeBlock.type)) {
        resolvedPinBbox = activeBlock.bbox;
        resolvedPinPageIndex = activeBlock.pageIndex;
        resolvedPinCoordSys = activeBlock.bboxCoordinateSystem;
        resolvedPinPageSize = activeBlock.bboxPageSize;
        resolvedPinBlockId = activeBlock.blockId;
      }

      let distilledNote = '';
      try {
        if (distill && activeQaPreset && qaConfigured) {
          setPinningMessageId(message.id);
          setStatusMessage(lRef.current('正在提炼批注要点…', 'Distilling PDF annotation…'));
          const prompt = buildAnnotationSummaryPrompt({
            question: question || lRef.current('理解这段内容', 'Understand this passage'),
            answer,
            quote: quoteWithBbox?.textContent ?? selectedExcerpt?.text ?? anyWithPage?.summary,
            locale: localeRef.current,
            customInstruction: settings.buddyPrompts?.marginAnnotation,
          });
          distilledNote = (
            await askDocumentOpenAICompatible({
              purpose: 'margin-note',
              baseUrl: activeQaPreset.baseUrl,
              apiKey: activeQaPreset.apiKey.trim(),
              model: activeQaPreset.model,
              apiMode: activeQaPreset.apiMode,
              cliKind: activeQaPreset.cliKind,
              cliPath: activeQaPreset.cliPath,
              answerRenderMode: 'markdown',
              temperature: 0.2,
              reasoningEffort: 'low',
              responseLanguage: settings.uiLanguage === 'en-US' ? 'English' : 'Simplified Chinese',
              title: currentDocument.title,
              documentText: '',
              blocks: [],
              messages: [{ id: `pin-prompt-${Date.now()}`, role: 'user', content: prompt, createdAt: Date.now() }],
            })
          ).trim();
        }
      } catch {
        // Fall through to deterministic summary so the annotation always saves cleanly.
      } finally {
        setPinningMessageId(null);
      }

      if (!distilledNote) {
        distilledNote = buildFallbackAnnotationNote(question, answer, localeRef.current);
      }

      const now = Date.now();
      const hasExactBbox = Boolean(resolvedPinBbox);
      const existingPagePins = annotations.filter(
        (item) => item.pageIndex === targetPageIndex && item.blockId.startsWith('buddy-page:'),
      ).length;
      const slotTop = 90 + (existingPagePins % 8) * 64;
      const nextAnnotation: PaperAnnotation = {
        id: `buddy-ann-${now}-${Math.random().toString(16).slice(2, 8)}`,
        blockId: resolvedPinBlockId
          ? `buddy-block:${resolvedPinBlockId}:${now}`
          : hasExactBbox
            ? `buddy-quote:${now}`
            : `buddy-page:${now}`,
        blockType: 'buddy-note',
        pageIndex: resolvedPinPageIndex ?? targetPageIndex,
        bbox: resolvedPinBbox ?? [72, slotTop, 920, slotTop + 56],
        bboxCoordinateSystem: hasExactBbox
          ? resolvedPinCoordSys
          : 'normalized-1000',
        bboxPageSize: hasExactBbox ? resolvedPinPageSize : undefined,
        note: distilledNote,
        sourceMessageId: message.id,
        sourceSessionId: session?.id,
        quote:
          quoteWithBbox?.textContent?.slice(0, 320) ||
          quoteWithBbox?.summary ||
          selectedExcerpt?.text?.slice(0, 320) ||
          (anyWithPage?.kind === 'screenshot' || anyWithPage?.kind === 'image'
            ? anyWithPage.name
            : undefined),
        createdAt: now,
        updatedAt: now,
      };

      setAnnotations((current) => [nextAnnotation, ...current]);
      handleJumpToPdfPage((resolvedPinPageIndex ?? targetPageIndex) + 1);
      setStatusMessage(
        lRef.current(
          `已批注到第 ${(resolvedPinPageIndex ?? targetPageIndex) + 1} 页`,
          `Pinned to p.${(resolvedPinPageIndex ?? targetPageIndex) + 1}`,
        ),
      );
    },
    [
      activeBlock,
      activeQaPreset,
      activeQaSession,
      annotations,
      currentDocument.title,
      flatBlocks,
      handleJumpToPdfPage,
      pinningMessageId,
      qaConfigured,
      qaSessions,
      selectedExcerpt,
      settings.buddyPrompts?.marginAnnotation,
      settings.uiLanguage,
    ],
  );

  const handleCreateAnnotation = useCallback(
    (note: string) => {
      if (!activeBlock || !activeBlock.bbox) {
        setStatusMessage(lRef.current('请先选中一个可批注的结构块', 'Select an annotatable block first'));
        return;
      }

      const normalizedNote = note.trim();
      const quote =
        selectedExcerpt?.text.trim() || extractTextFromMineruBlock(activeBlock).slice(0, 240);

      if (!normalizedNote && !quote) {
        setStatusMessage(lRef.current('批注内容不能为空', 'The annotation content cannot be empty'));
        return;
      }

      const now = Date.now();
      const nextAnnotation: PaperAnnotation = {
        id: `annotation-${now}-${Math.random().toString(16).slice(2, 8)}`,
        blockId: activeBlock.blockId,
        blockType: activeBlock.type,
        pageIndex: activeBlock.pageIndex,
        bbox: activeBlock.bbox,
        bboxCoordinateSystem: activeBlock.bboxCoordinateSystem,
        bboxPageSize: activeBlock.bboxPageSize,
        note: normalizedNote,
        quote,
        createdAt: now,
        updatedAt: now,
      };

      setAnnotations((current) => [nextAnnotation, ...current]);
      setSelectedAnnotationId(nextAnnotation.id);
      setStatusMessage(
        lRef.current(
          `已创建批注并关联结构块 ${activeBlock.blockId}`,
          `Created an annotation linked to block ${activeBlock.blockId}`,
        ),
      );
    },
    [activeBlock, selectedExcerpt],
  );

  const dismissRemoval = useCallback(() => setRemoval(undefined), []);
  useEffect(dismissRemoval, [currentDocument.workspaceId, pdfScrollSourceKey, dismissRemoval]);

  const handleDeleteAnnotation = useCallback((annotationId: string, note?: string) => {
    const removed = rememberRemoval(annotations, annotationId, note);
    if (!removed) return;
    setRemoval(removed);
    setAnnotations(current => current.filter(annotation => annotation.id !== annotationId));
    setSelectedAnnotationId(current => current === annotationId ? null : current);
    setStatusMessage(lRef.current('已删除批注', 'Deleted the annotation'));
  }, [annotations]);

  const handleSelectAnnotation = useCallback(
    (annotationId: string) => {
      if (annotationId.startsWith('note-anchor:')) {
        const [, noteId, anchorId] = annotationId.split(':');
        const targetNote = notes.find((note) => note.id === noteId);
        const targetAnchor = targetNote?.anchors.find((anchor) => anchor.id === anchorId);

        if (!targetNote || !targetAnchor) {
          setStatusMessage(lRef.current('该 PDF 摘录已不存在', 'This PDF clip no longer exists'));
          return;
        }

        handleJumpToNoteAnchor(targetNote, targetAnchor);
        return;
      }

      if (annotationId.startsWith('note:')) {
        const noteId = annotationId.slice('note:'.length);
        const targetNote = notes.find((note) => note.id === noteId);

        if (!targetNote) {
          setStatusMessage(lRef.current('该 PDF 笔记已不存在', 'This PDF note no longer exists'));
          return;
        }

        handleJumpToNote(targetNote);
        return;
      }

      const targetAnnotation = annotations.find((annotation) => annotation.id === annotationId);

      if (!targetAnnotation) {
        return;
      }

      setSelectedAnnotationId(targetAnnotation.id);
      if (
        targetAnnotation.blockType === 'buddy-note' ||
        targetAnnotation.blockType === 'user-highlight' ||
        targetAnnotation.blockType === 'user-underline'
      ) {
        setStatusMessage(
          lRef.current(
            `已打开第 ${targetAnnotation.pageIndex + 1} 页批注`,
            `Opened p.${targetAnnotation.pageIndex + 1} annotation`,
          ),
        );
        return;
      }

      const targetBlock = flatBlocks.find((block) => block.blockId === targetAnnotation.blockId);

      if (!targetBlock) {
        return;
      }

      activateBlock(
        targetBlock,
        lRef.current(
          `已定位到批注 ${targetAnnotation.blockId}`,
          `Focused annotation ${targetAnnotation.blockId}`,
        ),
      );
    },
    [activateBlock, annotations, flatBlocks, handleJumpToNote, handleJumpToNoteAnchor, notes],
  );

  const handleSelectQaCitation = useCallback(
    (citation: DocumentChatCitation) => {
      const samePageBlocks =
        citation.pageIndex !== null && citation.pageIndex !== undefined
          ? flatBlocks.filter((block) => block.pageIndex === citation.pageIndex)
          : [];
      const samePageBodyBlock =
        samePageBlocks.find((block) => block.type !== 'title') ?? samePageBlocks[0] ?? null;
      const targetBlock =
        (citation.blockId
          ? flatBlocks.find((block) => block.blockId === citation.blockId)
          : null) ??
        samePageBodyBlock;

      if (!targetBlock) {
        if (citation.pageIndex !== null && citation.pageIndex !== undefined) {
          const pageNumber = citation.pageIndex + 1;
          setAiHoveredTarget(null);
          setAiPinnedTarget({
            blockIds: [],
            pageNumber,
            excerptText: citation.previewText?.trim() || undefined,
            matchKind: 'citation',
            label: `[${citation.label}]`,
          });
          setWorkspaceStage('reading');
          handleJumpToPdfPage(pageNumber);
          setAiLinkedJumpSignal((current) => current + 1);
          setStatusMessage(
            lRef.current(
              `已定位到引用 [${citation.label}] · 第 ${pageNumber} 页`,
              `Focused citation [${citation.label}] · p.${pageNumber}`,
            ),
          );
          return;
        }
        setStatusMessage(
          lRef.current(
            `未找到引用 ${citation.label} 对应的位置`,
            `Could not find the location for citation ${citation.label}`,
          ),
        );
        return;
      }

      setAiHoveredTarget(null);
      setAiPinnedTarget({
        blockIds: [targetBlock.blockId],
        pageNumber: targetBlock.pageIndex + 1,
        excerptText: citation.previewText?.trim() || undefined,
        matchKind: 'citation',
        label: `[${citation.label}]`,
      });
      setWorkspaceStage('reading');
      setAssistantActivePanel('chat');
      activateBlock(
        targetBlock,
        lRef.current(
          `已定位到引用 [${citation.label}] · ${targetBlock.blockId}`,
          `Focused citation [${citation.label}] · ${targetBlock.blockId}`,
        ),
      );
    },
    [activateBlock, flatBlocks, handleJumpToPdfPage],
  );

  const qaSourceBlockIndex = useMemo(
    () => buildQaSourceBlockIndex(flatBlocks, blockTranslations),
    [blockTranslations, flatBlocks],
  );

  const activeAiLinkTarget = aiHoveredTarget ?? aiPinnedTarget;
  const activeAiLinkMode: 'hover' | 'pinned' | null = aiHoveredTarget
    ? 'hover'
    : aiPinnedTarget
      ? 'pinned'
      : null;

  const aiLinkedBlockIds = useMemo(
    () => activeAiLinkTarget?.blockIds ?? [],
    [activeAiLinkTarget],
  );

  const handleQaPassageHover = useCallback(
    (payload: QaPassageHoverPayload | null) => {
      if (!payload) {
        setAiHoveredTarget((current) => (current === null ? current : null));
        return;
      }
      const resolved = resolveQaPassageToSourceTarget({
        payload,
        blocks: flatBlocks,
        index: qaSourceBlockIndex,
        preferredPageNumber: currentPdfPageRef.current,
      });
      setAiHoveredTarget((current) => {
        if (!resolved && !current) return current;
        if (
          resolved &&
          current &&
          resolved.matchKind === current.matchKind &&
          resolved.pageNumber === current.pageNumber &&
          resolved.excerptText === current.excerptText &&
          resolved.blockIds.length === current.blockIds.length &&
          resolved.blockIds.every((id, idx) => id === current.blockIds[idx]) &&
          (resolved.searchTerms?.join('|') ?? '') === (current.searchTerms?.join('|') ?? '') &&
          (resolved.anchorPhrases?.join('|') ?? '') === (current.anchorPhrases?.join('|') ?? '')
        ) {
          return current;
        }
        return resolved;
      });
    },
    [flatBlocks, qaSourceBlockIndex],
  );

  const handleQaPassagePin = useCallback(
    (payload: QaPassageHoverPayload) => {
      const resolved = resolveQaPassageToSourceTarget({
        payload,
        blocks: flatBlocks,
        index: qaSourceBlockIndex,
        preferredPageNumber: currentPdfPageRef.current,
      });
      if (!resolved) {
        return;
      }

      const pinned: QaPinnedLinkTarget = {
        ...resolved,
        messageId: payload.messageId,
        anchorKey: payload.anchorKey ?? payload.sourceAnchors?.[0]?.anchorKey,
        label: payload.label ?? (resolved.pageNumber ? `p.${resolved.pageNumber}` : undefined),
      };
      setAiHoveredTarget(null);
      setAiPinnedTarget(pinned);

      if (resolved.blockIds.length > 0) {
        const targetBlock = flatBlocks.find((block) => block.blockId === resolved.blockIds[0]);
        if (targetBlock) {
          setWorkspaceStage('reading');
          activateBlock(
            targetBlock,
            lRef.current(
              `已锁定到对应原文 · 第 ${targetBlock.pageIndex + 1} 页`,
              `Pinned to source · p.${targetBlock.pageIndex + 1}`,
            ),
          );
          return;
        }
      }

      setWorkspaceStage('reading');
      if (resolved.pageNumber) {
        handleJumpToPdfPage(resolved.pageNumber);
        setStatusMessage(
          lRef.current(
            `已锁定到第 ${resolved.pageNumber} 页对应位置`,
            `Pinned to p.${resolved.pageNumber}`,
          ),
        );
      }
      setAiLinkedJumpSignal((current) => current + 1);
    },
    [activateBlock, flatBlocks, handleJumpToPdfPage, qaSourceBlockIndex],
  );

  const handleQaPassageDoubleClick = handleQaPassagePin;

  const handleQuoteAttachmentClick = useCallback(
    (attachment: DocumentChatAttachment, messageId?: string) => {
      const pageNumber = attachment.pdfLocation?.pageNumber;
      if (!pageNumber || pageNumber < 1) return;
      const excerpt = (attachment.textContent || attachment.summary || '').trim();
      setAiHoveredTarget(null);
      setAiPinnedTarget({
        blockIds: [],
        pageNumber,
        excerptText: excerpt || undefined,
        matchKind: 'quote',
        messageId,
        label: attachment.name || `p.${pageNumber}`,
      });
      if (attachment.pdfLocation?.bbox) {
        setActivePdfHighlight({
          blockId: `quote:${attachment.id}`,
          lineBboxes: attachment.id.startsWith('clip-')
            ? annotations.find(item => 'clip-' + item.id === attachment.id)?.lineBboxes : undefined,
          pageIndex: Math.max(0, pageNumber - 1),
          bbox: attachment.pdfLocation.bbox,
          bboxCoordinateSystem: attachment.pdfLocation.bboxCoordinateSystem,
          bboxPageSize: attachment.pdfLocation.bboxPageSize,
        });
        setPdfHighlightSignal((current) => current + 1);
      }
      setWorkspaceStage('reading');
      handleJumpToPdfPage(pageNumber);
      setAiLinkedJumpSignal((current) => current + 1);
    },
    [annotations, handleJumpToPdfPage],
  );

  const handleLocateBuddyMessage = useCallback(
    (messageId?: string, sessionId?: string, anchorKey?: string) => {
      if (sessionId && sessionId !== selectedQaSessionId && qaSessions.some((s) => s.id === sessionId)) {
        setSelectedQaSessionId(sessionId);
      }
      const targetMessageId =
        messageId ??
        aiPinnedTarget?.messageId ??
        [...qaMessages].reverse().find((m) => m.role === 'assistant')?.id;
      if (!targetMessageId) return;
      setAssistantActivePanel('chat');
      setBuddyLocateSignal({
        messageId: targetMessageId,
        anchorKey: anchorKey ?? (messageId ? undefined : aiPinnedTarget?.anchorKey),
        nonce: Date.now(),
      });
    },
    [aiPinnedTarget, qaMessages, qaSessions, selectedQaSessionId],
  );

  useEffect(() => {
    if (!isActive || !discussionLink || !pdfSource ||
        qaHistoryReadyWorkspaceRef.current !== discussionLink.workspaceId) return;
    const { sessionId, messageId } = discussionLink;
    const session = qaSessions.find(s => s.id === sessionId);
    if (session?.messages.some(m => m.id === messageId)) {
      handleLocateBuddyMessage(messageId, sessionId);
    }
    onDiscussionOpened();
  }, [isActive, discussionLink, pdfSource, qaSessions, handleLocateBuddyMessage, onDiscussionOpened]);

  const handleClearAiPinnedTarget = useCallback(() => {
    setActivePdfHighlight(current => current?.blockId?.startsWith('quote:') ? null : current);
    setAiPinnedTarget(null);
    setAiHoveredTarget(null);
  }, []);

  const selectedExcerptBuddyMatch = useMemo(
    () => {
      if (!selectedExcerpt) return null;
      const ordered = [...qaSessions].sort((a, b) => b.updatedAt - a.updatedAt);
      let best: (NonNullable<ReturnType<typeof findBuddyMatchesForPdfSelection>> & { sessionId: string }) | null = null;
      for (const session of ordered) {
        const match = findBuddyMatchesForPdfSelection(
          session.messages, selectedExcerpt.pdfLocation?.pageNumber, selectedExcerpt.text,
        );
        if (match && (!best || match.score > best.score ||
          (match.score === best.score && session.id === selectedQaSessionId))) {
          best = { ...match, sessionId: session.id };
        }
      }
      return best;
    },
    [qaSessions, selectedExcerpt, selectedQaSessionId],
  );

  useEffect(() => {
    setAiHoveredTarget(null);
    setAiPinnedTarget(null);
  }, [mineruPath, pdfPath, selectedQaSessionId]);

  useEffect(() => {
    setCurrentPdfPage(1);
    setJumpToPageSignal(null);
  }, [pdfPath]);

  useEffect(() => {
    if (!aiPinnedTarget || !isActive) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="dialog"]'))
      ) {
        return;
      }
      handleClearAiPinnedTarget();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isActive, aiPinnedTarget, handleClearAiPinnedTarget]);

  const handleSelectQaAttachments = useCallback(
    async (kind: 'image' | 'file') => {
      if (loadingAttachments) return;
      setLoadingAttachments(true);
      try {
        const paths = await selectChatAttachmentPaths(kind);

        if (paths.length === 0) {
          setStatusMessage(
            kind === 'image'
              ? lRef.current('已取消选择图片附件', 'Cancelled image attachment selection')
              : lRef.current('已取消选择文件附件', 'Cancelled file attachment selection'),
          );
          return;
        }

        const attachments: DocumentChatAttachment[] = [];
        // Read files one at a time so multiple large PDFs don't multiply peak memory.
        for (const path of paths) {
          if (/\.pdf$/i.test(path)) {
            const name = getFileNameFromPath(path);
            const bytes = await readLocalBinaryFile(path);
            const excerpt = excerptAttachedPdf(await extractPdfTextByPdfJs(bytes, { preserveLines: true }));
            if (!excerpt.text) {
              throw new Error(name + lRef.current(' 没有可读文本，请打开后框选原文。', ' has no text layer. Open it and select a region.'));
            }
            attachments.push({
              id: crypto.randomUUID(), kind: 'file', name, filePath: path, size: bytes.byteLength,
              mimeType: 'application/pdf', textContent: excerpt.text,
              summary: lRef.current('PDF 节选 · ', 'PDF excerpts · ') + excerpt.pages.map(n => 'p.' + n).join(', '),
            });
          } else {
            const attachment = await buildAttachmentFromPath(path, kind, localeRef.current);
            attachments.push(kind === 'image'
              ? { ...attachment, pdfLocation: { pageNumber: currentPdfPageRef.current } }
              : attachment);
          }
        }

        setQaError('');
        setQaAttachments((current) => appendUniqueChatAttachments(current, attachments));
        setStatusMessage(
          lRef.current(`已添加 ${attachments.length} 个附件`, `Added ${attachments.length} attachment(s)`),
        );
      } catch (nextError) {
        setQaError(
          nextError instanceof Error ? nextError.message : lRef.current('加载问答附件失败', 'Failed to load chat attachments'),
        );
      } finally {
        setLoadingAttachments(false);
      }
    },
    [loadingAttachments, setLoadingAttachments, setQaAttachments, setQaError],
  );

  const handleCaptureSystemScreenshotNative = useCallback(async () => {
    if (capturingScreenshot) {
      return;
    }

    try {
      setCapturingScreenshot(true);
      setQaError('');
      setStatusMessage(lRef.current('正在启动系统截图...', 'Starting system screenshot...'));

      const screenshot = await captureSystemScreenshot();

      if (!screenshot) {
        setStatusMessage(lRef.current('已取消系统截图', 'System screenshot cancelled'));
        return;
      }

      const baseAttachment = await buildScreenshotAttachmentFromPath(screenshot.path, localeRef.current);
      const attachment: DocumentChatAttachment = {
        ...baseAttachment,
        pdfLocation: { pageNumber: currentPdfPageRef.current },
      };

      setQaAttachments((current) => {
        const attachmentKey = `${attachment.filePath || attachment.name}:${attachment.size}`;

        if (
          current.some(
            (item) => `${item.filePath || item.name}:${item.size}` === attachmentKey,
          )
        ) {
          return current;
        }

        return [...current, attachment];
      });
      setStatusMessage(
        lRef.current(`已添加系统截图：${attachment.name}`, `Screenshot attached: ${attachment.name}`),
      );
    } catch (nextError) {
      setQaError(
        nextError instanceof Error ? nextError.message : lRef.current('系统截图失败', 'System screenshot failed'),
      );
    } finally {
      setCapturingScreenshot(false);
    }
  }, [capturingScreenshot, setQaAttachments, setQaError]);

  const activeQaRequestIdBySessionRef = useRef(new Map<string, string>());
  const pendingQaTurns = useRef(new Map<string, AbortController>());
  useEffect(() => {
    const turns = pendingQaTurns.current;
    revisions.current.clear();
    const requests = activeQaRequestIdBySessionRef.current;
    setQaRunningSessionIds(current => current.length ? [] : current);
    return () => {
      for (const turn of turns.values()) turn.abort();
      for (const id of requests.values()) void cancelDocumentQaStream(id);
      turns.clear();
      requests.clear();
    };
  }, [pdfTextKey]);

  const handleStopQa = useCallback(() => {
    const sessionId = activeQaSession?.id ?? selectedQaSessionId;
    if (!sessionId) {
      return;
    }
    pendingQaTurns.current.get(sessionId)?.abort();
    const requestId = activeQaRequestIdBySessionRef.current.get(sessionId);
    if (!requestId) {
      return;
    }
    void cancelDocumentQaStream(requestId);
  }, [activeQaSession, selectedQaSessionId]);

  const runQaStreamTurn = useCallback(
    async (
      currentSession: DocumentChatSession,
      nextMessages: DocumentChatMessage[],
      options: {
        previousSession: DocumentChatSession;
        previousAttachments?: DocumentChatAttachment[];
        clearComposer: boolean;
        editId?: string;
      },
    ) => {
      if (!currentDocument || !activeQaPreset || !qaConfigured) {
        return;
      }

      if (pendingQaTurns.current.has(currentSession.id)) return;
      const lastUserMsg = nextMessages[nextMessages.length - 1];
      const imageIssue = cliImageIssue(activeQaPreset, lastUserMsg?.attachments, lRef.current);
      if (imageIssue) {
        setQaError(imageIssue);
        return;
      }
      const revising = !options.clearComposer;
      const branch = options.previousSession.id !== currentSession.id;
      if (revising) revisions.current.set(currentSession.id, options.previousSession);
      if (options.editId) setEdit(undefined);
      const started = performance.now();
      const local = activeQaPreset.apiMode === 'local_cli';
      const turn = new AbortController();
      pendingQaTurns.current.set(currentSession.id, turn);
      const ownsSession = () => pendingQaTurns.current.get(currentSession.id) === turn &&
        qaHistoryReadyWorkspaceRef.current === currentDocument.workspaceId;
      const nextAssistantMessage = createChatMessage('assistant', '', {
        modelId: activeQaPreset.id,
        modelLabel: activeQaPreset.label,
        renderMode: qaAnswerRenderMode,
      });
      const streamingMessages: DocumentChatMessage[] = [
        ...nextMessages,
        nextAssistantMessage,
      ];
      const messageIndex = nextMessages.length - 1;
      const forkedFrom = branch ? {
        sessionId: options.previousSession.id,
        questionId: options.previousSession.messages[messageIndex].id,
        messageIndex,
      } : currentSession.forkedFrom;
      const pendingSession: DocumentChatSession = {
        ...currentSession,
        forkedFrom,
        title: buildQaSessionTitle(localeRef.current, nextMessages.slice(forkedFrom?.messageIndex ?? 0)),
        createdAt: currentSession.createdAt || lastUserMsg?.createdAt || Date.now(),
        updatedAt: nextAssistantMessage.createdAt,
        messages: streamingMessages,
      };

      setQaSessions((current) => updateQaSession(current, pendingSession));
      setSelectedQaSessionId(currentSession.id);
      if (options.clearComposer) {
        setQaInput('');
        setQaAttachments([]);
        setScope(scopeAfterSend(scope));
      }
      setQaRunningSessionIds((current) =>
        current.includes(currentSession.id) ? current : [...current, currentSession.id],
      );
      setQaError('');

      let streamedAnswer = '';
      let streamedReasoning = '';

      try {
        const plan = await prepareBuddy(nextMessages, turn.signal);
        turn.signal.throwIfAborted();
        if (!ownsSession()) return;
        if (plan.issue) throw new Error(formatBuddyIssue(plan.issue, lRef.current));
        let qaContext: DocumentChatQaContext = {
          ...buildQaContext({ origin: 'pdf-text' }),
          reading: plan.reading,
        };
        const storedMessages = [
          ...nextMessages.slice(0, -1),
          { ...lastUserMsg, qaContext },
        ];
        const outgoingMessages = [
          ...plan.history,
          { ...lastUserMsg, content: plan.content, attachments: plan.attachments },
        ];

        const updateStreamingAnswer = (answer: string) => {
          if (!ownsSession()) return;

          streamedAnswer = answer;
          const updatedAssistantMessage: DocumentChatMessage = {
            ...nextAssistantMessage,
            content: answer,
            reasoningContent: streamedReasoning || undefined,
            qaContext: { ...qaContext },
            createdAt: Date.now(),
          };

          setQaSessions((current) =>
            updateQaSession(current, {
              ...pendingSession,
              updatedAt: updatedAssistantMessage.createdAt,
              messages: [
                ...storedMessages,
                updatedAssistantMessage,
              ],
            }),
          );
        };

        const answer = await askDocumentOpenAICompatibleStream(
          {
            baseUrl: activeQaPreset.baseUrl,
            apiKey: activeQaPreset.apiKey.trim(),
            model: activeQaPreset.model,
            apiMode: activeQaPreset.apiMode,
            cliKind: activeQaPreset.cliKind,
            cliPath: activeQaPreset.cliPath,
            answerRenderMode: qaAnswerRenderMode,
            conversationId: currentSession.id,
            ...(local && { prewarmCli: settings.prewarmReaderCli }),
            temperature: getModelRuntimeConfig(settings, 'qa').temperature,
            reasoningEffort: (readerLens === 'brief' || plan.reading.scope === 'passage') && qaReasoningEffort === 'auto' &&
              resolveModelReasoningCapability(activeQaPreset).levels.includes('low') ? 'low' : qaReasoningEffort,
            reasoningMode: activeQaPreset.reasoningMode,
            reasoningMeta: activeQaPreset.reasoningMeta,
            responseLanguage: settings.uiLanguage === 'en-US' ? 'English' : 'Simplified Chinese',
            customSystemPrompt: plan.systemPrompt,
            title: plan.reading.scope === 'attachments' ? '' : currentDocument.title,
            documentText: plan.documentText,
            blocks: [],
            messages: outgoingMessages,
          },
          {
            signal: turn.signal,
            onRequestId: (requestId) => {
              activeQaRequestIdBySessionRef.current.set(currentSession.id, requestId);
            },
            onUsage: usage => {
              qaContext = { ...qaContext, usage: { ...qaContext.usage, ...usage } };
              if (streamedAnswer) updateStreamingAnswer(streamedAnswer);
            },
            onDelta: (_delta, fullText) => {
              if (local && !qaContext.timing && fullText.trim()) {
                qaContext = { ...qaContext, timing: { firstTokenMs: Math.round(performance.now() - started) } };
              }
              updateStreamingAnswer(fullText);
            },
            onReasoningDelta: (_delta, fullReasoning) => {
              streamedReasoning = fullReasoning;
              updateStreamingAnswer(streamedAnswer);
            },
            onAborted: (partialText) => {
              if (revising) turn.abort();
              if (partialText && partialText !== streamedAnswer) {
                updateStreamingAnswer(partialText);
              }
              if (ownsSession()) {
                setStatusMessage(lRef.current('已停止生成', 'Generation stopped'));
              }
            },
          },
        );

        if (revising) turn.signal.throwIfAborted();
        if (!answer.trim() && !streamedAnswer.trim()) throw new Error(lRef.current('模型未返回正文，请重试。', 'No answer returned. Please retry.'));
        if (qaContext.timing && !turn.signal.aborted) {
          qaContext = { ...qaContext, timing: { ...qaContext.timing, durationMs: Math.round(performance.now() - started) } };
        }
        if (answer !== streamedAnswer || qaContext.timing) {
          updateStreamingAnswer(answer);
        }

        if (ownsSession()) {
          setStatusMessage(turn.signal.aborted ? lRef.current('已停止生成', 'Generation stopped') :
            formatQaContextStatus(qaContext, lRef.current));
        }
      } catch (nextError) {
        const sessionStillActive = ownsSession();

        if (sessionStillActive && (revising || !streamedAnswer.trim())) {
          if (branch) {
            // Never roll back changes made in the source chat while the fork ran.
            const draft = draftsRef.current.get(currentSession.id);
            const keepDraft = !blankChat(currentSession, draft);
            setQaSessions(current => keepDraft ? updateQaSession(current, currentSession)
              : current.filter(chat => chat.id !== currentSession.id));
            if (!keepDraft) {
              setSelectedQaSessionId(id => id === currentSession.id ? options.previousSession.id : id);
              discardDraft(currentSession.id);
            }
          } else {
            setQaSessions(current => updateQaSession(current, options.previousSession));
          }
          if (options.editId) {
            const edit = { id: options.editId, text: lastUserMsg.content };
            setEdit(current => current ?? edit);
          }
          if (options.clearComposer) {
            restoreFailed(currentSession.id, {
              input: lastUserMsg.content, attachments: options.previousAttachments ?? [], scope, sections: chosenSections, pinned,
            });
          }
        }

        if (sessionStillActive) {
          if (turn.signal.aborted) setStatusMessage(lRef.current('已停止生成', 'Generation stopped'));
          else setQaError(nextError instanceof Error ? nextError.message : lRef.current('文档问答失败', 'Document QA failed'));
        }
      } finally {
        if (pendingQaTurns.current.get(currentSession.id) === turn) {
          revisions.current.delete(currentSession.id);
          pendingQaTurns.current.delete(currentSession.id);
          activeQaRequestIdBySessionRef.current.delete(currentSession.id);
          setQaRunningSessionIds((current) => current.filter((sessionId) => sessionId !== currentSession.id));
        }
      }
    },
    [
      activeQaPreset,
      currentDocument,
      qaAnswerRenderMode,
      qaConfigured,
      qaReasoningEffort,
      readerLens,
      scope,
      setScope,
      chosenSections,
      restoreFailed,
      discardDraft,
      pinned,
      setEdit,
      prepareBuddy,
      setQaInput,
      setQaAttachments,
      setQaError,
      settings,
    ],
  );

  const handleSubmitQa = useCallback(async (inputOverride?: string) => {
    const question = (inputOverride ?? qaInput).trim();

    if (!currentDocument || !question || loadingAttachments || capturingScreenshot) {
      return;
    }

    if (!activeQaPreset) {
      setQaError(lRef.current('请先在设置中选择可用的问答模型配置。', 'Select an available QA model preset in Settings first.'));
      onOpenPreferences();
      return;
    }

    if (!qaConfigured) {
      setQaError(lRef.current('问答模型未配置，请先填写 Base URL 和 API Key。', 'The QA model is not configured. Fill in the Base URL and API key first.'));
      onOpenPreferences();
      return;
    }

    const currentSession = activeQaSession ?? createQaSession(localeRef.current);
    if (qaRunningSessionIds.includes(currentSession.id)) {
      setQaError(lRef.current('当前会话正在回复，请等待完成后再发送。', 'This chat is already replying. Wait for it to finish before sending again.'));
      return;
    }

    const previousAttachments = qaAttachmentsRef.current;
    const nextUserMessage = createChatMessage('user', question, {
      attachments: previousAttachments,
      modelId: activeQaPreset.id,
      modelLabel: activeQaPreset.label,
    });
    const nextMessages: DocumentChatMessage[] = [
      ...currentSession.messages,
      nextUserMessage,
    ];

    await runQaStreamTurn(currentSession, nextMessages, {
      previousSession: currentSession,
      previousAttachments,
      clearComposer: true,
    });
  }, [
    activeQaPreset,
    activeQaSession,
    currentDocument,
    onOpenPreferences,
    qaConfigured,
    qaInput,
    loadingAttachments,
    capturingScreenshot,
    qaRunningSessionIds,
    runQaStreamTurn,
  ]);

  const reviseQa = useCallback(async (messageId: string, edit?: string) => {
    if (!currentDocument || !activeQaSession || qaRunningSessionIds.includes(activeQaSession.id)) return;
    if (!activeQaPreset || !qaConfigured) {
      setQaError(lRef.current('请先配置问答模型。', 'Set up a chat model first.'));
      onOpenPreferences();
      return;
    }
    const revision = prepareRevision(activeQaSession, messageId, edit);
    if (!revision) return;
    const { messages, branch } = revision;
    const question = messages[messages.length - 1];
    messages[messages.length - 1] = {
      ...question,
      ...(branch && { id: crypto.randomUUID() }),
      ...(edit != null && { createdAt: Date.now() }),
      modelId: activeQaPreset.id,
      modelLabel: activeQaPreset.label,
    };
    await runQaStreamTurn(branch ? createQaSession(localeRef.current) : activeQaSession, messages, {
      previousSession: activeQaSession, clearComposer: false, editId: edit == null ? undefined : messageId,
    });
  }, [activeQaPreset, activeQaSession, currentDocument, onOpenPreferences, qaConfigured, qaRunningSessionIds, runQaStreamTurn, setQaError]);

  const handleEditUserMessage = reviseQa;
  const handleRegenerateAssistantMessage = reviseQa;

  useEffect(() => {
    const workspaceId = currentDocument.workspaceId;

    if (!workspaceId) {
      qaHistoryReadyWorkspaceRef.current = '';
      qaHistoryExpectedRef.current = null;
      return;
    }

    qaHistoryReadyWorkspaceRef.current = '';
    const history = loadPaperHistory(workspaceId);
    const restoredQa = restorePaperQaHistory(
      history,
      () => createQaSession(localeRef.current),
      selectedQaPresetIdRef.current,
    );

    qaHistoryExpectedRef.current = {
      workspaceId,
      qaSessions: restoredQa.qaSessions,
      selectedQaSessionId: restoredQa.selectedQaSessionId,
    };
    setQaSessions(restoredQa.qaSessions);
    setSelectedQaSessionId(restoredQa.selectedQaSessionId);
    setSelectedQaPresetId(restoredQa.selectedQaPresetId);
    discardDraft();
    setQaRunningSessionIds([]);
  }, [currentDocument.workspaceId, discardDraft]);

  useEffect(() => {
    if (qaModelPresets.length && !qaModelPresets.some(p => p.id === selectedQaPresetId)) {
      setSelectedQaPresetId(qaModelPresets.find(p => p.id === settings.qaActivePresetId)?.id ?? qaModelPresets[0].id);
    }
  }, [qaModelPresets, selectedQaPresetId, settings.qaActivePresetId]);

  useEffect(() => {
    const expected = qaHistoryExpectedRef.current;

    if (
      !expected ||
      expected.workspaceId !== currentDocument.workspaceId ||
      qaSessions !== expected.qaSessions ||
      selectedQaSessionId !== expected.selectedQaSessionId
    ) {
      return;
    }

    qaHistoryReadyWorkspaceRef.current = expected.workspaceId;
    qaHistoryExpectedRef.current = null;
  }, [currentDocument.workspaceId, qaSessions, selectedQaSessionId]);

  useEffect(() => {
    if (!currentDocument.workspaceId || !pdfSource) {
      return;
    }

    if (restoredHistoryRef.current === currentDocument.workspaceId) {
      return;
    }

    restoredHistoryRef.current = currentDocument.workspaceId;
    const history = loadPaperHistory(currentDocument.workspaceId);

    paperOpenedAtRef.current = history?.lastOpenedAt ?? Date.now();
    pendingHistoryActiveBlockIdRef.current = history?.lastActiveBlockId ?? null;

    if (!history) {
      setReadingViewMode('pdf-only');
      return;
    }

    setWorkspaceStage(history.workspaceStage);
    setReadingViewMode('pdf-only');
    historicalSummary.current = history.paperSummary
      ? { key: history.paperSummarySourceKey, summary: history.paperSummary }
      : null;
    setAnnotations(history.annotations);

    if (history.paperSummary || history.annotations.length > 0) {
      setStatusMessage(lRef.current('已恢复上次阅读记录', 'Restored the last reading history'));
    }
  }, [
    currentDocument.workspaceId,
    pdfSource,
  ]);

  // Explicit page links win over the last open stage and saved scroll position.
  // Only the matching foreground tab consumes the request. Normal opens do not jump.
  useEffect(() => {
    if (!isActive || !pdfSource || !targetPage) return;
    handleJumpToPdfPage(targetPage);
    onTargetPageOpened();
  }, [isActive, pdfSource, targetPage, handleJumpToPdfPage, onTargetPageOpened]);

  useEffect(() => {
    if (currentDocument.source !== 'zotero-local' || !currentDocument.itemKey.trim()) {
      setZoteroRelatedNotes([]);
      setZoteroRelatedNotesLoading(false);
      setZoteroRelatedNotesError('');
      return;
    }

    if (!zoteroLocalDataDir.trim()) {
      setZoteroRelatedNotes([]);
      setZoteroRelatedNotesLoading(false);
      setZoteroRelatedNotesError('');
      return;
    }

    let cancelled = false;

    setZoteroRelatedNotesLoading(true);
    setZoteroRelatedNotesError('');

    void listLocalZoteroRelatedNotes({
      dataDir: zoteroLocalDataDir.trim(),
      itemKey: currentDocument.itemKey,
    })
      .then((notes) => {
        if (cancelled) {
          return;
        }

        setZoteroRelatedNotes(notes);
      })
      .catch((nextError) => {
        if (cancelled) {
          return;
        }

        setZoteroRelatedNotes([]);
        setZoteroRelatedNotesError(
          nextError instanceof Error
            ? nextError.message
            : lRef.current('加载 Zotero 关联笔记失败', 'Failed to load Zotero related notes'),
        );
      })
      .finally(() => {
        if (cancelled) {
          return;
        }

        setZoteroRelatedNotesLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [currentDocument.itemKey, currentDocument.source, zoteroLocalDataDir]);

  useEffect(() => {
    void reloadNotes();
  }, [reloadNotes]);

  useEffect(() => {
    const handleNoteChanged = (event: Event) => {
      const detail = (event as CustomEvent<NoteChangedEventDetail>).detail;
      if (!detail?.noteId) return;

      if (detail.action === 'deleted') {
        setReaderNoteExternalUpdate((current) => (current?.id === detail.noteId ? null : current));
        setNotes((current) => {
          const nextNotes = current.filter((note) => note.id !== detail.noteId);
          setActiveNoteId((activeId) => (activeId === detail.noteId ? nextNotes[0]?.id ?? null : activeId));
          return nextNotes;
        });
        return;
      }

      if (!isNoteEventRecord(detail.note)) {
        void reloadNotes();
        return;
      }

      const nextNote = detail.note;
      const fromThisReaderSidebar = detail.sourceId === readerNoteEditorSourceId;
      const isCurrentEditorNote = activeNoteId === nextNote.id;

      if (isCurrentEditorNote && !fromThisReaderSidebar) {
        setReaderNoteExternalUpdate(nextNote);
        return;
      }

      if (fromThisReaderSidebar) {
        setReaderNoteExternalUpdate((current) => (current?.id === nextNote.id ? null : current));
      }

      setNotes((current) => {
        const exists = current.some((note) => note.id === nextNote.id);
        const nextNotes = exists
          ? current.map((note) => (note.id === nextNote.id ? nextNote : note))
          : [nextNote, ...current];

        return sortReaderNotes(nextNotes);
      });
      setActiveNoteId((current) => current ?? nextNote.id);
    };

    window.addEventListener(NOTE_CHANGED_EVENT, handleNoteChanged);
    return () => window.removeEventListener(NOTE_CHANGED_EVENT, handleNoteChanged);
  }, [activeNoteId, readerNoteEditorSourceId, reloadNotes, setActiveNoteId, setNotes]);

  useEffect(() => {
    if (!pendingNoteAnchorJump) {
      return;
    }

    const targetWorkspaceId = (
      pendingNoteAnchorJump.targetPaperId ||
      pendingNoteAnchorJump.anchorPaperId ||
      pendingNoteAnchorJump.notePaperId ||
      ''
    ).trim();

    if (targetWorkspaceId && targetWorkspaceId !== currentDocument.workspaceId) {
      return;
    }

    if (!pdfSource && !pendingNoteAnchorJump.blockId && typeof pendingNoteAnchorJump.pageIndex !== 'number') {
      return;
    }

    if (applyNoteAnchorJump(pendingNoteAnchorJump)) {
      onPendingNoteAnchorJumpHandled?.(pendingNoteAnchorJump.requestId);
    }
  }, [
    applyNoteAnchorJump,
    currentDocument.workspaceId,
    onPendingNoteAnchorJumpHandled,
    pdfSource,
    pendingNoteAnchorJump,
  ]);

  useEffect(() => {
    if (!pendingBlockAnchorJump || flatBlocks.length === 0) {
      return;
    }

    if (applyNoteAnchorJump(pendingBlockAnchorJump)) {
      onPendingNoteAnchorJumpHandled?.(pendingBlockAnchorJump.requestId);
    }
  }, [
    applyNoteAnchorJump,
    flatBlocks.length,
    onPendingNoteAnchorJumpHandled,
    pendingBlockAnchorJump,
  ]);

  useEffect(() => {
    const pendingBlockId = pendingHistoryActiveBlockIdRef.current;

    if (!pendingBlockId || flatBlocks.length === 0) {
      return;
    }

    const targetBlock = flatBlocks.find((block) => block.blockId === pendingBlockId);
    pendingHistoryActiveBlockIdRef.current = null;

    if (!targetBlock) {
      return;
    }

    setActiveBlockId(targetBlock.blockId);
    setBlockScrollSignal((current) => current + 1);
  }, [flatBlocks]);

  useEffect(() => {
    saveCurrentPaperHistory();
  }, [saveCurrentPaperHistory]);

  useEffect(() => {
    if (
      qaHistoryReadyWorkspaceRef.current !== currentDocument.workspaceId
    ) {
      return undefined;
    }

    const timer = window.setTimeout(() => forceSaveCurrentPaperHistoryRef.current(), 300);
    return () => window.clearTimeout(timer);
  }, [
    currentDocument.workspaceId,
    isActive,
    qaSessions,
    qaRunningSessionIds,
    saveCurrentPaperHistory,
    selectedQaPresetId,
    selectedQaSessionId,
  ]);

  useEffect(() => {
    const handleBeforeUnload = () => forceSaveCurrentPaperHistoryRef.current();
    window.addEventListener('beforeunload', handleBeforeUnload);
    const unregister = registerInstallSave(handleBeforeUnload);
    return () => {
      unregister();
      window.removeEventListener('beforeunload', handleBeforeUnload);
      forceSaveCurrentPaperHistoryRef.current();
    };
  }, [currentDocument.workspaceId, isActive]);

  useEffect(() => {
    localStorage.setItem(PANE_RATIO_STORAGE_KEY, String(leftPaneWidthRatio));
  }, [leftPaneWidthRatio]);

  const assistantSidebarProps = useMemo(
    () =>
      buildReaderAssistantSidebarProps({
        l: readerLocaleText,
        activePanel: assistantActivePanel,
        onActivePanelChange: setAssistantActivePanel,
        currentDocument,
        documentSource,
        currentPdfName,
        currentJsonName,
        blockCount: flatBlocks.length,
        translatedCount,
        statusMessage,
        hasBlocks: Boolean(pdfSource) || flatBlocks.length > 0,
        aiConfigured,
        summaryConfigured,
        qaConfigured,
        selectionTranslationConfigured,
        notes,
        activeNoteId,
        notePaperCandidates,
        notesLoading,
        notesSaving,
        notesError,
        pendingAnchorInsert: pendingNoteAnchorInsert,
        onPendingAnchorInsertHandled: handlePendingNoteAnchorInsertHandled,
        noteEditorSourceId: readerNoteEditorSourceId,
        externalUpdateNote: readerNoteExternalUpdate,
        onExternalUpdateApply: handleReaderNoteExternalUpdateApply,
        qaSessions,
        selectedQaSessionId,
        qaMessages,
        qaInput,
        qaAttachments,
        qaModelPresets,
        selectedQaPresetId,
        qaRagEnabled,
        qaAnswerRenderMode,
        qaReasoningEffort,
        qaLoading: selectedQaSessionLoading,
        qaRunningSessionIds,
        qaError,
        screenshotLoading: screenshotBusy,
        onQaInputChange: setQaInput,
        onQaSubmit: (inputOverride?: string) => {
          void handleSubmitQa(inputOverride);
        },
        onQaStop: handleStopQa,
        onSaveQaSessionAsNote: handleSaveQaSessionAsNote,
        onQaEditUserMessage: (messageId: string, newContent: string) => {
          void handleEditUserMessage(messageId, newContent);
        },
        onQaRegenerateAssistantMessage: (messageId: string) => {
          void handleRegenerateAssistantMessage(messageId);
        },
        onQaPresetChange: handleQaPresetChange,
        onQaRagEnabledChange: setQaRagEnabled,
        onQaAnswerRenderModeChange: setQaAnswerRenderMode,
        onQaReasoningEffortChange: setQaReasoningEffort,
        onQaSessionCreate: handleCreateQaSession,
        onQaSessionSelect: handleSelectQaSession,
        onQaSessionDelete: handleDeleteQaSession,
        onSelectImageAttachments: () => {
          void handleSelectQaAttachments('image');
        },
        onSelectFileAttachments: () => {
          void handleSelectQaAttachments('file');
        },
        onCaptureScreenshot: () => {
          void handleCaptureSystemScreenshotNative();
        },
        onRemoveAttachment: handleRemoveAttachment,
        onCitationClick: handleSelectQaCitation,
        onQaPassageHover: handleQaPassageHover,
        onQaPassageDoubleClick: handleQaPassageDoubleClick,
        onQaPassagePin: handleQaPassagePin,
        onQuoteAttachmentClick: handleQuoteAttachmentClick,
        onClearAiPinnedTarget: handleClearAiPinnedTarget,
        currentPdfPage,
        buddyControls,
        activePinnedAnchorKey: aiPinnedTarget?.anchorKey ?? null,
        activePinnedMessageId: aiPinnedTarget?.messageId ?? null,
        buddyLocateSignal,
        onCreateStandaloneNote: handleCreateStandaloneNote,
        onSelectNote: handleSelectNote,
        onUpdateNote: (noteId, patch, options) => {
          return handleUpdateNote(noteId, patch, options);
        },
        onDeleteNote: (noteId) => {
          void handleDeleteNote(noteId);
        },
        onJumpToNoteAnchor: handleJumpToNoteAnchor,
        onNotePaperClick,
        onAddSelectionToNote: () => {
          void handleAddSelectionToNote();
        },
        annotationCount: exportableAnnotationCount,
        onExportAnnotationsToNote: handleExportAnnotationsToNote,
        onSaveAssistantMessageAsNote: handleSaveAssistantMessageAsNote,
        onPinAssistantMessageToPdf: (message, distill) => {
          void handlePinAssistantMessageToPdf(message, distill);
        },
        pinningMessageId,
        onJumpToPdfPage: handleJumpToPdfPage,
        onAddAttachment: handleAddCustomAttachment,
        onLoadPdfText: loadCachedPdfDocumentText,
        readerLens,
        onReaderLensChange: (nextLens) => setReaderLens(nextLens as ReaderLensKey),
        livingNoteMessageIds: livingNote?.aiChatMessageIds,
        currentWorkspaceId: currentDocument.workspaceId,
        selectedExcerpt,
        selectedExcerptTranslation,
        selectedExcerptTranslating,
        selectedExcerptError,
        onAppendSelectedExcerptToQa: handleAppendSelectedExcerptToQa,
        onTranslateSelectedExcerpt: () => {
          void handleTranslateSelectedExcerpt();
        },
        onClearSelectedExcerpt: handleClearSelectedExcerpt,
        onOpenPreferences,
      }),
    [
      activeNoteId,
      aiConfigured,
      summaryConfigured,
      qaConfigured,
      selectionTranslationConfigured,
      assistantActivePanel,
      currentDocument,
      currentJsonName,
      currentPdfName,
      documentSource,
      flatBlocks.length,
      handleAddSelectionToNote,
      exportableAnnotationCount,
      handleExportAnnotationsToNote,
      handleAppendSelectedExcerptToQa,
      handleCaptureSystemScreenshotNative,
      handleClearSelectedExcerpt,
      handleCreateQaSession,
      handleCreateStandaloneNote,
      handleDeleteNote,
      handleDeleteQaSession,
      handleJumpToNoteAnchor,
      onNotePaperClick,
      handlePendingNoteAnchorInsertHandled,
      handleQaPresetChange,
      handleReaderNoteExternalUpdateApply,
      handleRemoveAttachment,
      handleSaveAssistantMessageAsNote,
      handlePinAssistantMessageToPdf,
      handleJumpToPdfPage,
      handleAddCustomAttachment,
      loadCachedPdfDocumentText,
      livingNote,
      pinningMessageId,
      readerLens,
      handleSelectNote,
      handleSelectQaAttachments,
      handleSelectQaCitation,
      handleQaPassageHover,
      handleQaPassageDoubleClick,
      handleQaPassagePin,
      handleQuoteAttachmentClick,
      handleClearAiPinnedTarget,
      currentPdfPage,
      buddyControls,
      aiPinnedTarget?.anchorKey,
      aiPinnedTarget?.messageId,
      buddyLocateSignal,
      handleSelectQaSession,
      handleSubmitQa,
      handleEditUserMessage,
      handleRegenerateAssistantMessage,
      handleTranslateSelectedExcerpt,
      handleUpdateNote,
      notePaperCandidates,
      notes,
      notesError,
      notesLoading,
      notesSaving,
      onOpenPreferences,
      pendingNoteAnchorInsert,
      qaAnswerRenderMode,
      qaAttachments,
      qaError,
      qaRunningSessionIds,
      selectedQaSessionLoading,
      qaMessages,
      qaModelPresets,
      qaRagEnabled,
      qaReasoningEffort,
      qaInput,
      qaSessions,
      readerLocaleText,
      readerNoteExternalUpdate,
      readerNoteEditorSourceId,
      screenshotBusy,
      selectedExcerpt,
      selectedExcerptError,
      selectedExcerptTranslating,
      selectedExcerptTranslation,
      selectedQaPresetId,
      selectedQaSessionId,
      statusMessage,
      translatedCount,
    ],
  );


  useEffect(() => {
    const signature = `${document.workspaceId}::${document.attachmentKey ?? ''}`;

    if (lastDocumentSignatureRef.current === signature) {
      return;
    }

    lastDocumentSignatureRef.current = signature;
    setQaRagEnabled(false);
    void openDocumentItem();
  }, [document.attachmentKey, document.workspaceId, openDocumentItem]);

  // Automatic requests belong to the shared library queue. Read-only restoration
  // in each tab must never submit another model call or write back old history.
  useEffect(() => {
    // Wait until the overview is visible. Opening a PDF must let PDF.js attach
    // first instead of starting an independent full-file read for a cache key.
    if (workspaceStage !== 'overview' || !isVisible) return;
    if (!paperSummaryNextSourceKey || !summaryModelPreset || paperSummaryLoading) return;
    if (!librarySummary && !historicalSummary.current && !settings.mineruCacheDir.trim()) return;
    const ticket = summaryRequestIdRef.current;
    let cancelled = false;
    void (async () => {
      const prepared = await prepareCurrentOverview();
      if (!prepared || cancelled || ticket !== summaryRequestIdRef.current) return;
      const { sourceKey } = prepared;
      if (paperSummary && paperSummarySourceKey === sourceKey && librarySummary === paperSummary) return;
      const historical = historicalSummary.current;
      const restored = await tryLoadSavedSummary(currentDocument, sourceKey)
        ?? (librarySummary && librarySummaryKey === sourceKey ? librarySummary : null)
        ?? (historical?.key === sourceKey ? historical.summary : null);
      if (cancelled || ticket !== summaryRequestIdRef.current || !restored) return;
      setPaperSummary(restored);
      setPaperSummarySourceKey(sourceKey);
      setPaperSummaryError('');
    })().catch(() => { /* Cache misses stay local. The manual action surfaces extraction errors. */ });
    return () => { cancelled = true; };
  }, [currentDocument, librarySummary, librarySummaryKey, paperSummary, paperSummaryLoading,
    paperSummaryNextSourceKey, paperSummarySourceKey, prepareCurrentOverview, settings.mineruCacheDir,
    summaryModelPreset, tryLoadSavedSummary, workspaceStage, isVisible]);

  useEffect(() => {
    if (
      !selectedExcerpt ||
      selectedExcerpt.origin === 'pdf-block' ||
      !selectionTranslationConfigured ||
      !settings.enableSelectionTranslation ||
      !settings.autoTranslateSelection
    ) {
      return;
    }

    const autoTranslatedSelectionKey = `${selectedExcerpt.createdAt}:${selectedExcerpt.source}:${selectedExcerpt.text}`;

    if (autoTranslatedSelectionKeyRef.current === autoTranslatedSelectionKey) {
      return;
    }

    autoTranslatedSelectionKeyRef.current = autoTranslatedSelectionKey;
    void handleTranslateSelectedExcerpt(false);
  }, [
    handleTranslateSelectedExcerpt,
    selectedExcerpt,
    selectionTranslationConfigured,
    settings.autoTranslateSelection,
    settings.enableSelectionTranslation,
  ]);

  useEffect(() => {
    if (!isActive) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.key === 'Escape') {
        clearSelection();
        handleClearSelectedExcerpt();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearSelection, handleClearSelectedExcerpt, isActive]);

  useEffect(() => {
    if (!isDraggingSplitter) {
      return undefined;
    }

    const handlePointerMove = (event: PointerEvent) => {
      const layoutRect = layoutRef.current?.getBoundingClientRect();

      if (!layoutRect || layoutRect.width <= 0) {
        return;
      }

      setLeftPaneWidthRatio(clampPaneRatio((event.clientX - layoutRect.left) / layoutRect.width));
    };

    const handlePointerUp = () => {
      setIsDraggingSplitter(false);
    };

    return trackColumnResize(handlePointerMove, handlePointerUp);
  }, [isDraggingSplitter]);

  const handleBridgeTranslate = useCallback(() => {
    void handleTranslateDocument();
  }, [handleTranslateDocument]);

  const handleBridgeCancelTranslate = useCallback(() => {
    handleCancelDocumentTranslation();
  }, [handleCancelDocumentTranslation]);

  const handleBridgeCloudParse = useCallback(() => {
    void handleCloudParse();
  }, [handleCloudParse]);

  const handleBridgeGenerateSummary = useCallback(() => {
    void handleGeneratePaperSummary();
  }, [handleGeneratePaperSummary]);

  const bridgeState = useMemo<ReaderTabBridgeState>(
    () => ({
      translating,
      translatedCount,
      assistantSidebarProps,
      onDetachAssistant: handleOpenFloatingAssistant,
      onAttachAssistant: handleAttachAssistant,
      onTranslate: handleBridgeTranslate,
      onCancelTranslate: handleBridgeCancelTranslate,
      onClearTranslations: handleClearTranslations,
      onCloudParse: handleBridgeCloudParse,
      onGenerateSummary: handleBridgeGenerateSummary,
    }),
    [
      assistantSidebarProps,
      handleAttachAssistant,
      handleBridgeCancelTranslate,
      handleBridgeCloudParse,
      handleBridgeGenerateSummary,
      handleBridgeTranslate,
      handleClearTranslations,
      handleOpenFloatingAssistant,
      translatedCount,
      translating,
    ],
  );

  useEffect(() => {
    onBridgeStateChange(tabId, bridgeState);

    return () => {
      onBridgeStateChange(tabId, null);
    };
  }, [bridgeState, onBridgeStateChange, tabId]);

  return (
    <div ref={tabRootRef} className="relative h-full min-h-0" hidden={!isVisible}>
      <ReaderWorkspace
        room={room}
        onEnterImmersive={onEnterImmersive}
        active={isActive}
        visible={isVisible}
        currentDocument={currentDocument}
        selectedSectionTitle={
          currentDocument.source === 'standalone'
            ? settings.uiLanguage === 'en-US'
              ? 'Standalone Document'
              : '独立文献'
            : settings.uiLanguage === 'en-US'
              ? 'My Library'
              : '我的文库'
        }
        currentPdfName={currentPdfName}
        currentJsonName={currentJsonName}
        mineruPath={mineruPath}
        translatedCount={translatedCount}
        translationProgressCompleted={translationProgressCompleted}
        translationProgressTotal={translationProgressTotal}
        workspaceStage={workspaceStage}
        onStageChange={setWorkspaceStage}
        readingViewMode={readingViewMode}
        onReadingViewModeChange={handleReadingViewModeChange}
        loading={loading}
        translating={translating}
        translationCancelling={translationCancelling}
        error={error}
        statusMessage={statusMessage}
        activeBlockSummary={activeBlockSummary}
        currentPdfVariantLabel={currentPdfVariantLabel}
        canOpenOriginalPdf={canOpenOriginalPdf}
        onOpenOriginalPdf={handleOpenOriginalPdf}
        currentPdfPath={currentLocalPdfPath || availablePdfOptions[0]?.path || ''}
        availablePdfOptions={availablePdfOptions}
        onCurrentPdfPathChange={handleSelectProjectPdf}
        pdfAnnotationSaveDirectory={annotationSaveDirectory}
        originalPdfPath={originalPdfPath}
        pdfSource={pdfSource}
        pdfData={pdfData}
        pdfScrollPosition={pdfScrollPosition}
        pdfReadingHeatmap={pdfReadingHeatmap}
        onPdfScrollPositionChange={handlePdfScrollPositionChange}
        onPdfReadingHeatmapChange={handlePdfReadingHeatmapChange}
        blocks={flatBlocks}
        translations={blockTranslations}
        translationDisplayMode={settings.translationDisplayMode}
        translationLanguageLabel={translationTargetLanguageLabel}
        activeBlockId={activeBlockId}
        hoveredBlockId={hoveredBlockId}
        aiLinkedBlockIds={aiLinkedBlockIds}
        aiLinkedHoverTarget={activeAiLinkTarget}
        aiLinkMode={activeAiLinkMode}
        aiPinnedLabel={aiPinnedTarget?.label}
        aiPinnedMessageId={aiPinnedTarget?.messageId}
        aiLinkedJumpSignal={aiLinkedJumpSignal}
        onClearAiPinnedTarget={handleClearAiPinnedTarget}
        onJumpBackToBuddy={handleLocateBuddyMessage}
        currentPdfPage={currentPdfPage}
        buddyControls={buddyControls}
        onReadingPosition={handleReadingPosition}
        onRevealPdf={overlayAssistant ? () => setAssistantActivePanel(null) : undefined}
        cropRequested={cropRequested}
        onCropRequestedChange={changeCropTarget}
        onPdfCrop={handlePdfCrop}
        buddyIndex={buddyIndex}
        readerLens={readerLens}
        onReaderLensChange={assistantSidebarProps.onReaderLensChange}
        onLoadPdfText={loadCachedPdfDocumentText}
        attachTextDocument={attachTextDocument}
        onPinAssistantMessageToPdf={assistantSidebarProps.onPinAssistantMessageToPdf}
        pinningMessageId={pinningMessageId}
        activePinnedAnchorKey={aiPinnedTarget?.anchorKey ?? null}
        activePinnedMessageId={aiPinnedTarget?.messageId ?? null}
        buddyLocateSignal={buddyLocateSignal}
        onQaPassagePin={handleQaPassagePin}
        onQuoteAttachmentClick={handleQuoteAttachmentClick}
        onLocateSelectionInBuddy={
          selectedExcerptBuddyMatch
            ? () =>
                handleLocateBuddyMessage(
                  selectedExcerptBuddyMatch.messageId,
                  selectedExcerptBuddyMatch.sessionId,
                  selectedExcerptBuddyMatch.anchorKey,
                )
            : undefined
        }
        activePdfHighlight={activePdfHighlight}
        pdfHighlightSignal={pdfHighlightSignal}
        blockScrollSignal={blockScrollSignal}
        smoothScroll={settings.smoothScroll}
        enablePdfReadingHeatmap={settings.enablePdfReadingHeatmap}
        softPageShadow={settings.softPageShadow}
        invertPdfInDarkMode={settings.invertPdfInDarkMode}
        jumpToPageSignal={jumpToPageSignal}
        compactReading={settings.compactReading}
        showBlockMeta={settings.showBlockMeta}
        hidePageDecorationsInBlockView={settings.hidePageDecorationsInBlockView}
        leftPaneWidthRatio={leftPaneWidthRatio}
        layoutRef={layoutRef}
        onStartResize={() => setIsDraggingSplitter(true)}
        onResetLayout={resetLayout}
        onPdfBlockHover={handlePdfBlockHover}
        onPdfBlockSelect={handlePdfBlockSelect}
        onBlockClick={handleBlockClick}
        onAddBlockToNote={handleAddBlockToNote}
        onRetranslateBlock={(block) => void handleRetranslateBlock(block)}
        onTranslationDisplayModeChange={onTranslationDisplayModeChange}
        onTextSelect={handleTextSelect}
        onOpenStandalonePdf={onOpenStandalonePdf}
        onOpenMineruJson={() => void handleOpenMineruJson()}
        onCloudParse={() => void handleCloudParse()}
        onTranslateDocument={() => void handleTranslateDocument()}
        onCancelTranslateDocument={handleCancelDocumentTranslation}
        onOpenPreferences={onOpenPreferences}
        notes={notes}
        onAddSelectionToNote={() => void handleAddSelectionToNote()}
        onMarkSelection={handleMarkSelection}
        annotations={annotations}
        selectedAnnotationId={selectedAnnotationId}
        onSelectAnnotation={handleSelectAnnotation}
        onUpdateAnnotation={handleUpdateAnnotation}
        onDeleteAnnotation={handleDeleteAnnotation}
        paperSummary={paperSummary}
        paperSummaryLoading={paperSummaryLoading}
        paperSummaryError={paperSummaryError}
        onGenerateSummary={() => void handleGeneratePaperSummary(Boolean(paperSummary))}
        qaSessions={qaSessions}
        selectedQaSessionId={selectedQaSessionId}
        qaMessages={qaMessages}
        qaInput={qaInput}
        qaAttachments={qaAttachments}
        qaModelPresets={qaModelPresets}
        selectedQaPresetId={selectedQaPresetId}
        qaRagEnabled={qaRagEnabled}
        qaAnswerRenderMode={qaAnswerRenderMode}
        qaReasoningEffort={qaReasoningEffort}
        screenshotLoading={screenshotBusy}
        onQaInputChange={setQaInput}
        onQaSubmit={(inputOverride?: string) => void handleSubmitQa(inputOverride)}
        onQaStop={handleStopQa}
        onSaveQaSessionAsNote={handleSaveQaSessionAsNote}
        onQaEditUserMessage={(messageId: string, newContent: string) => void handleEditUserMessage(messageId, newContent)}
        onQaRegenerateAssistantMessage={(messageId: string) => void handleRegenerateAssistantMessage(messageId)}
        onAddAttachment={attachment => {
          handleAddCustomAttachment(attachment);
          setAssistantActivePanel('chat');
        }}
        onJumpToPdfPage={handleJumpToPdfPage}
        onQaPresetChange={handleQaPresetChange}
        onQaRagEnabledChange={setQaRagEnabled}
        onQaAnswerRenderModeChange={setQaAnswerRenderMode}
        onQaReasoningEffortChange={setQaReasoningEffort}
        onQaSessionCreate={handleCreateQaSession}
        onQaSessionSelect={handleSelectQaSession}
        onQaSessionDelete={handleDeleteQaSession}
        onSelectImageAttachments={() => void handleSelectQaAttachments('image')}
        onSelectFileAttachments={() => void handleSelectQaAttachments('file')}
        onCaptureScreenshot={() => void handleCaptureSystemScreenshotNative()}
        onRemoveAttachment={handleRemoveAttachment}
        onCitationClick={handleSelectQaCitation}
        onQaPassageHover={handleQaPassageHover}
        onQaPassageDoubleClick={handleQaPassageDoubleClick}
        onSaveAssistantMessageAsNote={handleSaveAssistantMessageAsNote}
        qaLoading={selectedQaSessionLoading}
        qaRunningSessionIds={qaRunningSessionIds}
        qaError={qaError}
        selectedExcerpt={selectedExcerpt}
        selectedExcerptTranslation={selectedExcerptTranslation}
        selectedExcerptTranslating={selectedExcerptTranslating}
        selectedExcerptError={selectedExcerptError}
        autoTranslateSelection={settings.enableSelectionTranslation && settings.autoTranslateSelection}
        onAppendSelectedExcerptToQa={handleAppendSelectedExcerptToQa}
        onTranslateSelectedExcerpt={() => void handleTranslateSelectedExcerpt()}
        onClearSelectedExcerpt={handleClearSelectedExcerpt}
        onPdfAnnotationSaveSuccess={handlePdfAnnotationSaveSuccess}
        aiConfigured={aiConfigured}
        summaryConfigured={summaryConfigured}
        qaConfigured={qaConfigured}
        selectionTranslationConfigured={selectionTranslationConfigured}
        assistantDetached={assistantDetached && isActive}
        leftSidebarCollapsed={false}
        onToggleLeftSidebar={() => undefined}
        onAttachAssistant={handleAttachAssistant}
        showLibraryToggle={false}
      />
      {questions.entry && (
        <ReadingQuestions book={questions}
          model={qaConfigured ? activeQaPreset?.model || activeQaPreset?.label : undefined}
          busy={selectedQaSessionLoading}
          systemPrompt={systemPromptFor('attachments')}
          lens={resolveReaderLensPrompt(readerLens, settings.uiLanguage, settings.buddyPrompts?.lenses)}
          onConfigure={onOpenPreferences}
          onStatus={setStatusMessage}
          onJump={quote => handleQuoteAttachmentClick(questionAttachment(quote, 'locate'))}
          onSend={pair => {
            if (!activeQaSession || !activeQaPreset || !qaConfigured || selectedQaSessionLoading ||
                pendingQaTurns.current.has(activeQaSession.id)) return;
            const message = createChatMessage('user', pair.question, {
              modelId: activeQaPreset.id,
              modelLabel: activeQaPreset.label,
              attachments: pair.attachments,
              qaContext: { ...buildQaContext({ origin: 'pdf-text' }), reading: pair.reading },
            });
            // A separately previewed turn never mutates the composer or its scope.
            questions.close();
            setAssistantActivePanel('chat');
            void runQaStreamTurn(activeQaSession, [...activeQaSession.messages, message], {
              previousSession: activeQaSession, clearComposer: false,
            });
          }}
        />
      )}
      {isActive && removal && (
        <AnnotationUndo key={removal.mark.id} page={removal.mark.pageIndex + 1}
          onDismiss={dismissRemoval}
          onUndo={() => {
            setAnnotations(current => restoreAnnotation(current, removal));
            dismissRemoval();
            setStatusMessage(l('已恢复批注', 'Annotation restored'));
          }} />
      )}
      {isActive && pickerOpen && (
        <HighlightPicker
          title={currentDocument.title} clips={clips} draft={qaAttachments}
          busy={loadingAttachments || selectedQaSessionLoading}
          initial={inspectedClips.current}
          onClose={dismissPicker}
          onInspect={(clip, selection) => {
            inspectedClips.current = selection;
            setPickerOpen(false);
            const mark = annotations.find(item => item.id === clip.id);
            if (!mark) return;
            handleClearAiPinnedTarget();
            handleJumpToPdfPage(clip.page);
            setSelectedAnnotationId(mark.id);
            setActivePdfHighlight({ ...mark, blockId: 'quote:inspect-' + clip.id });
            setPdfHighlightSignal(signal => signal + 1);
            setStatusMessage(l('打开「挑选高亮」继续选择', 'Open Pick highlights to continue'));
          }}
          onApply={quotes => {
            dismissPicker();
            const next = appendUniqueChatAttachments(qaAttachmentsRef.current, quotes);
            qaAttachmentsRef.current = next;
            setQaAttachments(next);
            setScope('attachments');
            setQaError('');
            handleClearSelectedExcerpt();
            setAssistantActivePanel('chat');
            setStatusMessage(l('已加入草稿，可预览原句后再发送', 'Quotes added. Preview your draft before sending.'));
          }}
        />
      )}
    </div>
  );
}

export default DocumentReaderTab;

