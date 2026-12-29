import './pageLayout.css';
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type RefObject } from 'react';
import type { ImmersiveControls } from './useReaderPanels';
import { BookA, Calculator, Highlighter, MessageCircleQuestion, Maximize2, Minimize2, ScanLine } from 'lucide-react';
import { usePageCommands } from '../../components/pageCommands';
import { BuddyCalculationPanel } from './BuddyCalculationPanel';
import { startComparison, type ComparisonDraft } from './buddyCalculation';
import { AcronymSheet } from './AcronymSheet';
import type { PaperAcronym } from './paperAcronyms';
import { isEditableTarget } from '../pdf/pdfPageDomUtils';
import { SlipButton } from '../desk/ReadingSlip';
import BlockViewer from '../blocks/BlockViewer';
import PdfViewer from '../pdf/PdfViewer';
import type { AttachTextDocument } from '../../services/pdfDocumentText';
import type { PdfPageJump } from '../pdf/pdfReferenceIndex';
import { useContainerWidth } from '../../hooks/useContainerWidth';
import { useLocaleText } from '../../i18n/uiLanguage';
import { ReaderWorkspaceOverview } from './readerWorkspaceOverview';
import { ReaderWorkspaceHeader } from './readerWorkspaceHeader';
import { FloatingAssistantPanel, SelectionQuickActions } from './readerWorkspaceOverlays';
import {
  formatReaderDocumentSource,
  loadStoredBoolean,
  WORKSPACE_HEADER_COLLAPSED_STORAGE_KEY,
  type ReaderWorkspaceDocument,
} from './readerWorkspaceShared';
import type { QaPassageHoverPayload, QaSourceHoverTarget } from './qaSourceLinkage';
import type { Note } from '../../types/notes';
import type {
  DocumentChatAttachment,
  PdfCropTarget,
  DocumentChatCitation,
  DocumentChatMessage,
  DocumentChatRenderMode,
  DocumentChatSession,
  ModelReasoningEffort,
  PaperAnnotation,
  PaperSummary,
  PdfHighlightTarget,
  PdfBlockSelectContext,
  PdfReadingHeatmap,
  PdfScrollPosition,
  PdfSource,
  PositionedMineruBlock,
  QaModelPreset,
  ReaderViewMode,
  SelectedExcerpt,
  TextSelectionPayload,
  TextSelectionSource,
  TranslationDisplayMode,
  TranslationMap,
  WorkspaceStage,
} from '../../types/reader';

import type { PostcardSource } from '../appearance/paintPostcard';

const ReadingPostcard = lazy(() => import('../appearance/ReadingPostcard'));

interface ReaderWorkspaceProps {
  room?: ImmersiveControls;
  onEnterImmersive: () => void;
  active: boolean;
  visible: boolean;
  currentDocument: ReaderWorkspaceDocument;
  selectedSectionTitle: string;
  currentPdfName: string;
  currentJsonName: string;
  mineruPath: string;
  translatedCount: number;
  translationProgressCompleted: number;
  translationProgressTotal: number;
  workspaceStage: WorkspaceStage;
  onStageChange: (stage: WorkspaceStage) => void;
  readingViewMode: ReaderViewMode;
  onReadingViewModeChange: (mode: ReaderViewMode) => void;
  loading: boolean;
  translating: boolean;
  translationCancelling: boolean;
  error: string;
  statusMessage: string;
  activeBlockSummary: string;
  currentPdfVariantLabel: string;
  canOpenOriginalPdf: boolean;
  onOpenOriginalPdf: () => void;
  currentPdfPath: string;
  availablePdfOptions: Array<{
    path: string;
    label: string;
  }>;
  onCurrentPdfPathChange: (path: string) => void;
  pdfAnnotationSaveDirectory: string;
  originalPdfPath: string;
  pdfSource: PdfSource;
  pdfData: Uint8Array | null;
  attachTextDocument: AttachTextDocument;
  pdfScrollPosition: PdfScrollPosition | null;
  pdfReadingHeatmap: PdfReadingHeatmap | null;
  onPdfScrollPositionChange: (position: PdfScrollPosition) => void;
  onPdfReadingHeatmapChange: (heatmap: PdfReadingHeatmap) => void;
  blocks: PositionedMineruBlock[];
  translations: TranslationMap;
  translationDisplayMode: TranslationDisplayMode;
  translationLanguageLabel: string;
  activeBlockId: string | null;
  hoveredBlockId: string | null;
  aiLinkedBlockIds?: string[];
  aiLinkedHoverTarget?: QaSourceHoverTarget | null;
  aiLinkMode?: 'hover' | 'pinned' | null;
  aiPinnedLabel?: string;
  aiPinnedMessageId?: string;
  aiLinkedJumpSignal?: number;
  onClearAiPinnedTarget?: () => void;
  onJumpBackToBuddy?: (messageId?: string, sessionId?: string) => void;
  currentPdfPage?: number;
  buddyControls: import('./useBuddyReading').BuddyControls;
  buddyIndex?: import('./buddyIndex').BuddyIndex;
  onReadingPosition: (position: import('./buddyContext').ReadingPosition) => void;
  onRevealPdf?: () => void;
  cropRequested: PdfCropTarget;
  onCropRequestedChange: (target: PdfCropTarget) => void;
  onPdfCrop: (attachment: DocumentChatAttachment, origin?: 'reference' | 'pin') => void;
  readerLens: string;
  onReaderLensChange?: (nextLens: string) => void;
  onLoadPdfText: () => Promise<string>;
  onPinAssistantMessageToPdf?: (message: DocumentChatMessage, distill?: boolean) => void;
  pinningMessageId?: string | null;
  activePinnedAnchorKey?: string | null;
  activePinnedMessageId?: string | null;
  buddyLocateSignal?: { messageId: string; anchorKey?: string; nonce: number } | null;
  onQaPassagePin?: (payload: QaPassageHoverPayload) => void;
  onQuoteAttachmentClick?: (attachment: DocumentChatAttachment, messageId?: string) => void;
  onLocateSelectionInBuddy?: () => void;
  activePdfHighlight: PdfHighlightTarget | null;
  pdfHighlightSignal: number;
  blockScrollSignal: number;
  smoothScroll: boolean;
  enablePdfReadingHeatmap: boolean;
  softPageShadow: boolean;
  invertPdfInDarkMode?: boolean;
  jumpToPageSignal?: PdfPageJump | null;
  compactReading: boolean;
  showBlockMeta: boolean;
  hidePageDecorationsInBlockView: boolean;
  leftPaneWidthRatio: number;
  layoutRef: RefObject<HTMLDivElement>;
  onStartResize: () => void;
  onResetLayout: () => void;
  onPdfBlockHover: (block: PositionedMineruBlock | null) => void;
  onPdfBlockSelect: (block: PositionedMineruBlock, context?: PdfBlockSelectContext) => void;
  onBlockClick: (block: PositionedMineruBlock) => void;
  onAddBlockToNote: (block: PositionedMineruBlock, selection: TextSelectionPayload) => void;
  onRetranslateBlock: (block: PositionedMineruBlock) => void;
  onTranslationDisplayModeChange: (mode: TranslationDisplayMode) => void;
  onTextSelect: (selection: TextSelectionPayload, source: TextSelectionSource) => void;
  onOpenStandalonePdf: () => void;
  onOpenMineruJson: () => void;
  onCloudParse: () => void;
  onTranslateDocument: () => void;
  onCancelTranslateDocument: () => void;
  onOpenPreferences: () => void;
  notes: Note[];
  onAddSelectionToNote: () => void;
  onMarkSelection?: (kind: 'highlight' | 'underline', color: string) => void;
  annotations: PaperAnnotation[];
  selectedAnnotationId: string | null;
  onSelectAnnotation: (annotationId: string) => void;
  onUpdateAnnotation?: (annotationId: string, note: string, pen?: string) => void;
  onDeleteAnnotation?: (annotationId: string, note?: string) => void;
  paperSummary: PaperSummary | null;
  paperSummaryLoading: boolean;
  paperSummaryError: string;
  onGenerateSummary: () => void;
  qaSessions: DocumentChatSession[];
  selectedQaSessionId: string;
  qaMessages: DocumentChatMessage[];
  qaInput: string;
  qaAttachments: DocumentChatAttachment[];
  qaModelPresets: QaModelPreset[];
  selectedQaPresetId: string;
  qaRagEnabled: boolean;
  qaAnswerRenderMode: DocumentChatRenderMode;
  qaReasoningEffort: ModelReasoningEffort;
  screenshotLoading: boolean;
  qaRunningSessionIds?: string[];
  onQaInputChange: (value: string) => void;
  onQaSubmit: (inputOverride?: string) => void;
  onQaStop?: () => void;
  onQaEditUserMessage?: (messageId: string, newContent: string) => void;
  onQaRegenerateAssistantMessage?: (messageId: string) => void;
  onSaveQaSessionAsNote?: () => void;
  onQaPresetChange: (presetId: string) => void;
  onQaRagEnabledChange: (value: boolean) => void;
  onQaAnswerRenderModeChange: (mode: DocumentChatRenderMode) => void;
  onQaReasoningEffortChange: (reasoningEffort: ModelReasoningEffort) => void;
  onQaSessionCreate: () => void;
  onQaSessionSelect: (sessionId: string) => void;
  onQaSessionDelete: (sessionId: string) => void;
  onSelectImageAttachments: () => void;
  onSelectFileAttachments: () => void;
  onCaptureScreenshot: () => void;
  onRemoveAttachment: (attachmentId: string) => void;
  onCitationClick: (citation: DocumentChatCitation) => void;
  onQaPassageHover?: (payload: QaPassageHoverPayload | null) => void;
  onQaPassageDoubleClick?: (payload: QaPassageHoverPayload) => void;
  onSaveAssistantMessageAsNote: (message: DocumentChatMessage) => void;
  onAddAttachment?: (attachment: DocumentChatAttachment) => void;
  onJumpToPdfPage?: (pageNumber: number) => void;
  qaLoading: boolean;
  qaError: string;
  selectedExcerpt: SelectedExcerpt | null;
  selectedExcerptTranslation: string;
  selectedExcerptTranslating: boolean;
  selectedExcerptError: string;
  autoTranslateSelection: boolean;
  onAppendSelectedExcerptToQa: () => void;
  onTranslateSelectedExcerpt: () => void;
  onClearSelectedExcerpt: () => void;
  onPdfAnnotationSaveSuccess: (path: string) => void;
  aiConfigured: boolean;
  summaryConfigured?: boolean;
  qaConfigured?: boolean;
  selectionTranslationConfigured?: boolean;
  assistantDetached: boolean;
  leftSidebarCollapsed: boolean;
  onToggleLeftSidebar: () => void;
  onAttachAssistant: () => void;
  showLibraryToggle?: boolean;
}

function ReadingStage(props: ReaderWorkspaceProps & {

  headerCollapsed: boolean;
  historyHost: HTMLDivElement | null;
}) {
  const l = useLocaleText();
  const [calculation, setCalculation] = useState<ComparisonDraft>();
  useEffect(() => { setCalculation(undefined); }, [props.currentDocument.workspaceId]);
  const [postcard, setPostcard] = useState<PostcardSource>();
  const {
    blocks,
    translations,
    translationDisplayMode,
    readingViewMode,
    activeBlockId,
    hoveredBlockId,
    aiLinkedBlockIds,
    aiLinkedHoverTarget,
    aiLinkMode,
    aiPinnedLabel,
    aiPinnedMessageId,
    aiLinkedJumpSignal,
    onClearAiPinnedTarget,
    onJumpBackToBuddy,
    onLocateSelectionInBuddy,
    activePdfHighlight,
    pdfHighlightSignal,

    headerCollapsed,
    blockScrollSignal,
    smoothScroll,
    enablePdfReadingHeatmap,
    softPageShadow,
    invertPdfInDarkMode = false,
    jumpToPageSignal = null,
    compactReading,
    showBlockMeta,
    hidePageDecorationsInBlockView,
    leftPaneWidthRatio,
    layoutRef,
    pdfSource,
    pdfData,
    pdfScrollPosition,
    pdfReadingHeatmap,
    currentPdfName,
    currentJsonName,
    mineruPath,
    translatedCount,
    translationProgressCompleted,
    translationProgressTotal,
    translating,
    translationCancelling,
    currentDocument,
    selectedSectionTitle,
    statusMessage,
    pdfAnnotationSaveDirectory,
    originalPdfPath,
    onPdfScrollPositionChange,
    onPdfReadingHeatmapChange,
    onStartResize,
    onResetLayout,
    onPdfBlockHover,
    onPdfBlockSelect,
    onBlockClick,
    onAddBlockToNote,
    onRetranslateBlock,
    onTextSelect,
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
    qaLoading,
    qaRunningSessionIds,
    qaError,
    screenshotLoading,
    selectedExcerpt,
    selectedExcerptTranslation,
    selectedExcerptTranslating,
    selectedExcerptError,
    notes,
    annotations,
    selectedAnnotationId,
    onQaInputChange,
    onQaSubmit,
    onQaPresetChange,
    onQaRagEnabledChange,
    onQaAnswerRenderModeChange,
    onQaReasoningEffortChange,
    onQaSessionCreate,
    onQaSessionSelect,
    onQaSessionDelete,
    onSelectImageAttachments,
    onSelectFileAttachments,
    onCaptureScreenshot,
    onRemoveAttachment,
    onCitationClick,
    onAddSelectionToNote,
    onMarkSelection,
    onSaveAssistantMessageAsNote,
    onAppendSelectedExcerptToQa,
    onTranslateSelectedExcerpt,
    onClearSelectedExcerpt,
    onPdfAnnotationSaveSuccess,
    onSelectAnnotation,
    onUpdateAnnotation,
    onDeleteAnnotation,
    aiConfigured,
    onReadingViewModeChange,
    active,
  } = props;
  const [showAcronyms, setShowAcronyms] = useState(false);
  const openAcronyms = () => {
    onClearSelectedExcerpt();
    window.getSelection()?.removeAllRanges();
    setShowAcronyms(true);
  };
  const inspectAcronym = (row: PaperAcronym) => {
    setShowAcronyms(false);
    onClearSelectedExcerpt();
    window.getSelection()?.removeAllRanges();
    props.onQuoteAttachmentClick?.({
      id: 'abbr-' + row.short + '-' + row.page, kind: 'quote', name: row.short,
      mimeType: 'text/plain', pdfLocation: { pageNumber: row.page },
      textContent: row.quote, size: row.quote.length,
    });
  };
  const calculate = () => {
    setCalculation(startComparison(
      selectedExcerpt?.text ?? '',
      selectedExcerpt?.pdfLocation?.pageNumber ?? props.buddyControls.currentPage,
      calculation,
    ));
    if (selectedExcerpt) onClearSelectedExcerpt();
    window.getSelection()?.removeAllRanges();
  };
  usePageCommands(active && !!props.pdfSource, () => [{
    id: 'calculate-experiment', title: l('验算实验结果', 'Compare results'), Icon: Calculator,
    keywords: '计算 验算 表格 对比 差值 指标 百分比 提升率 calculate metrics table delta', run: calculate,
  }]);
  usePageCommands(active && !!props.buddyIndex && !!props.pdfSource, () => [{
    id: 'acronyms', title: l('本文缩写', 'Paper abbreviations'), Icon: BookA,
    keywords: '术语 全称 缩写 词表 溯源 本地 glossary acronym abbreviation terms', run: openAcronyms,
  }]);
  const showDualPane = readingViewMode === 'dual-pane';
  const readingLayoutWidth = useContainerWidth(layoutRef, 1100);
  const stackDualPaneVertically = showDualPane && readingLayoutWidth < 680;
  const matchesCurrentDocument = useCallback(
    (paperId?: string | null) => {
      const value = paperId?.trim();

      if (!value) {
        return true;
      }

      return value === currentDocument.workspaceId || value === currentDocument.itemKey;
    },
    [currentDocument.itemKey, currentDocument.workspaceId],
  );
  const notePdfAnnotations = useMemo<PaperAnnotation[]>(() => {
    const output: PaperAnnotation[] = [];

    for (const note of notes) {
      for (const anchor of note.anchors) {
        if (!matchesCurrentDocument(anchor.paperId || note.paperId)) {
          continue;
        }

        const location = anchor.pdfLocation;
        if (!location?.bbox || !location.pageNumber) continue;

        output.push({
          id: `note-anchor:${note.id}:${anchor.id}`,
          blockId: `note-anchor:${note.id}:${anchor.id}`,
          blockType: 'note-anchor',
          pageIndex: Math.max(0, location.pageNumber - 1),
          bbox: location.bbox,
          bboxCoordinateSystem: location.bboxCoordinateSystem,
          bboxPageSize: location.bboxPageSize,
          note: anchor.label || note.title || note.content,
          quote: anchor.excerpt,
          createdAt: anchor.createdAt,
          updatedAt: note.updatedAt,
        });
      }
    }

    return output;
  }, [matchesCurrentDocument, notes]);
  const pdfAnnotations = useMemo(
    () => [...notePdfAnnotations, ...annotations],
    [annotations, notePdfAnnotations],
  );
  const activeNoteAnnotationId = null;
  const handlePdfTextSelect = useCallback(
    (selection: TextSelectionPayload) => {
      onTextSelect(selection, 'pdf');
    },
    [onTextSelect],
  );
  const handleBlockTextSelect = useCallback(
    (selection: TextSelectionPayload) => {
      onTextSelect(selection, 'blocks');
    },
    [onTextSelect],
  );

  return (
    <div data-tour="linked-reading" className="relative flex min-h-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div ref={layoutRef} className={stackDualPaneVertically ? 'flex min-h-0 flex-1 flex-col' : 'flex min-h-0 flex-1'}>
          {readingViewMode !== 'blocks-only' ? (
            <section
              className="min-h-0 min-w-0 bg-[var(--pq-bg-secondary)]"
              style={
                stackDualPaneVertically
                  ? { height: '50%', width: '100%' }
                  : {
                      width: showDualPane ? `calc(${(leftPaneWidthRatio * 100).toFixed(2)}% - 4px)` : '100%',
                    }
              }
            >
              <PdfViewer
                source={pdfSource}
                pdfData={pdfData}
                attachTextDocument={props.attachTextDocument}
                scrollPosition={pdfScrollPosition}
                historyHost={props.historyHost}
                readingPage={props.currentPdfPage}
                navigationPosition={props.buddyControls.viewport}
                guideQuote={props.buddyControls.preview?.guideQuote}
                navigationIndex={props.buddyIndex}
                onChooseSections={props.buddyControls.chooseSections}
                onPickHighlights={props.buddyControls.pickHighlights}
                navigationId={currentDocument.workspaceId}
                readingHeatmap={pdfReadingHeatmap}
                currentPdfName={currentPdfName}
                defaultSaveDirectory={pdfAnnotationSaveDirectory}
                originalPdfPath={originalPdfPath}
                translating={translating}
                translationProgressCompleted={translationProgressCompleted}
                translationProgressTotal={translationProgressTotal}
                hideToolbar={headerCollapsed}
                room={props.room}
                roomSlip={props.room && props.currentPdfPage && props.onJumpToPdfPage ? (
                  <SlipButton workspaceId={currentDocument.workspaceId} page={props.currentPdfPage}
                    title={currentDocument.title} onJump={props.onJumpToPdfPage} />
                ) : null}
                blocks={blocks}
                activeBlockId={activeBlockId}
                hoveredBlockId={hoveredBlockId}
                aiLinkedBlockIds={aiLinkedBlockIds}
                aiLinkedHoverTarget={aiLinkedHoverTarget}
                aiLinkMode={aiLinkMode}
                aiPinnedLabel={aiPinnedLabel}
                aiPinnedMessageId={aiPinnedMessageId}
                aiLinkedJumpSignal={aiLinkedJumpSignal}
                onClearAiPinnedTarget={onClearAiPinnedTarget}
                onJumpBackToBuddy={onJumpBackToBuddy}
                activeHighlight={activePdfHighlight}
                highlightScrollSignal={pdfHighlightSignal}
                smoothScroll={smoothScroll}
                active={active}
                visible={props.visible}
                enableReadingHeatmap={enablePdfReadingHeatmap}
                softPageShadow={softPageShadow}
                invertPdfInDarkMode={invertPdfInDarkMode}
                jumpToPageSignal={jumpToPageSignal}
                annotations={pdfAnnotations}
                selectedAnnotationId={activeNoteAnnotationId ?? selectedAnnotationId}
                onBlockHover={onPdfBlockHover}
                onBlockSelect={onPdfBlockSelect}
                onAddBlockToNote={onAddBlockToNote}
                blockClickOpensQuickActions={readingViewMode === 'pdf-only'}
                onAnnotationSelect={onSelectAnnotation}
                onAnnotationUpdate={onUpdateAnnotation}
                onAnnotationDelete={onDeleteAnnotation}
                onTextSelect={handlePdfTextSelect}
                onScrollPositionChange={onPdfScrollPositionChange}
                onReadingPosition={props.onReadingPosition}
                onRevealPdf={props.onRevealPdf}
                cropRequested={props.cropRequested}
                onCropRequestedChange={props.onCropRequestedChange}
                onPdfCrop={props.onPdfCrop}
                onReadingHeatmapChange={onPdfReadingHeatmapChange}
                onSaveSuccess={onPdfAnnotationSaveSuccess}
              />
            </section>
          ) : null}

          {showDualPane ? (
            stackDualPaneVertically ? (
              <div className="h-1.5 shrink-0 border-y border-[var(--pq-border)] bg-[var(--pq-surface-2)]" />
            ) : (
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={l('调整阅读分栏', 'Resize reading split')}
                onDoubleClick={onResetLayout}
                onPointerDown={(event) => {
                  event.preventDefault();
                  onStartResize();
                }}
                className="group relative z-20 w-2 shrink-0 cursor-col-resize bg-transparent transition-colors duration-200"
              >
                <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[var(--pq-border)] transition-colors duration-200 group-hover:w-[3px] group-hover:bg-[var(--pq-accent)]" />
                <div className="absolute left-1/2 top-1/2 h-14 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--pq-border-strong)] transition-colors duration-200 group-hover:w-1.5 group-hover:bg-[var(--pq-accent)]" />
              </div>
            )
          ) : null}

          {readingViewMode !== 'pdf-only' ? (
            <section data-tour="block-translation" className="min-h-0 min-w-0 flex-1 bg-[var(--pq-bg-primary)]">
              <BlockViewer
                blocks={blocks}
                mineruPath={mineruPath}
                translations={translations}
                translationDisplayMode={translationDisplayMode}
                translationLanguageLabel={props.translationLanguageLabel}
                activeBlockId={activeBlockId}
                hoveredBlockId={hoveredBlockId}
                aiLinkedBlockIds={aiLinkedBlockIds}
                scrollSignal={blockScrollSignal}
                compactMode={compactReading}
                showBlockMeta={showBlockMeta}
                hidePageDecorations={hidePageDecorationsInBlockView}
                smoothScroll={smoothScroll}
                active={active}
                translationBusy={translating}
                onBlockClick={onBlockClick}
                onAddBlockToNote={onAddBlockToNote}
                onRetranslateBlock={onRetranslateBlock}
                onTranslationDisplayModeChange={props.onTranslationDisplayModeChange}
                onTextSelect={handleBlockTextSelect}
              />
            </section>
          ) : null}
        </div>
      </div>

      {postcard && (
        <Suspense fallback={null}>
          <ReadingPostcard source={postcard} workspaceId={currentDocument.workspaceId} onClose={() => setPostcard(undefined)} />
        </Suspense>
      )}
      {showAcronyms && props.buddyIndex && active && (
        <AcronymSheet index={props.buddyIndex} title={currentDocument.title || currentPdfName}
          onInspect={inspectAcronym} onClose={() => setShowAcronyms(false)} />
      )}
      {calculation && active && <BuddyCalculationPanel draft={calculation} onChange={setCalculation}
        onClose={() => setCalculation(undefined)}
        onAttach={props.onAddAttachment && (text => props.onAddAttachment?.({
          id: 'calculation-' + crypto.randomUUID(), name: l('本地验算结果', 'Local calculation'),
          mimeType: 'text/plain', kind: 'file', textContent: text, size: new Blob([text]).size,
        }))} />}
      <SelectionQuickActions
        onCalculate={calculate} pickingCell={calculation?.picking}
        onOpenAcronyms={openAcronyms}
        onInspectAcronym={inspectAcronym}
        onLeaveQuestion={props.buddyControls.questions && selectedExcerpt ? () => {
          props.buddyControls.questions?.open({
            page: selectedExcerpt.pdfLocation?.pageNumber ?? props.buddyControls.currentPage,
            text: selectedExcerpt.text.trim(),
          });
          onClearSelectedExcerpt();
        } : undefined}
        onCreatePostcard={() => {
          if (!selectedExcerpt) return;
          setPostcard({
            title: currentDocument.title || currentPdfName,
            creators: currentDocument.creators,
            year: currentDocument.year,
            page: selectedExcerpt.pdfLocation?.pageNumber,
            excerpt: selectedExcerpt.text,
          });
          onClearSelectedExcerpt();
        }}
        selectedExcerpt={selectedExcerpt}
        selectedExcerptTranslation={selectedExcerptTranslation}
        selectedExcerptTranslating={selectedExcerptTranslating}
        selectedExcerptError={selectedExcerptError}
        aiConfigured={props.selectionTranslationConfigured ?? aiConfigured}
        autoTranslateSelection={props.autoTranslateSelection}
        onAppendSelectedExcerptToQa={onAppendSelectedExcerptToQa}
        onAddSelectionToNote={onAddSelectionToNote}
        onMarkSelection={onMarkSelection}
        onTranslateSelectedExcerpt={onTranslateSelectedExcerpt}
        onLocateInBuddy={onLocateSelectionInBuddy}
        buddyIndex={props.buddyIndex}
        onJumpToTerm={props.onQuoteAttachmentClick}
        onClearSelectedExcerpt={onClearSelectedExcerpt}
      />
    </div>
  );
}

function ReaderWorkspace(props: ReaderWorkspaceProps) {
  const l = useLocaleText();
  const {
    currentDocument,
    selectedSectionTitle,
    currentPdfName,
    currentPdfVariantLabel,
    currentPdfPath,
    availablePdfOptions,
    workspaceStage,
    onStageChange,
    readingViewMode,
    onReadingViewModeChange,
    loading,
    translating,
    translationCancelling,
    error,
    statusMessage,
    activeBlockSummary,
    onOpenMineruJson,
    onCloudParse,
    onTranslateDocument,
    onCancelTranslateDocument,
    onOpenPreferences,
    onCurrentPdfPathChange,
    assistantDetached,
    active,
  } = props;
  const sourceLabel =
    formatReaderDocumentSource(l, currentDocument, selectedSectionTitle);
  const { room, onEnterImmersive } = props;
  const immersiveReading = Boolean(room);
  usePageCommands(active && workspaceStage === 'reading' && !!props.pdfSource, () => [
    { id: 'immersive', title: room ? l('退出沉浸阅读', 'Exit immersive reading') : l('进入沉浸阅读', 'Enter immersive reading'),
      subtitle: 'Alt+I', keywords: '窗边 沉浸 居中 专注 阅读 immersion immersive focus center',
      Icon: room ? Minimize2 : Maximize2, run: room ? room.exit : onEnterImmersive },
    ...(props.buddyControls.questions ? [{
      id: 'reading-questions', title: l('本文的问题', 'Reading questions'), Icon: MessageCircleQuestion,
      keywords: '留个问题 待解问题 线索 阅读问题 questions clues later', run: () => props.buddyControls.questions?.open(),
    }] : []),
    ...(props.buddyControls.pickHighlights ? [{
      id: 'highlights', title: l('挑选高亮', 'Pick highlights'), Icon: Highlighter,
      keywords: '高亮 摘录 对照 复制 下划线 引文 highlights quotes compare clips underline', run: props.buddyControls.pickHighlights,
    }] : []),
    ...(props.buddyControls.onCrop ? [{
      id: 'crop', title: l('框选图表或公式', 'Select a figure or equation'), Icon: ScanLine,
      subtitle: l('Alt + 拖动', 'Alt + drag'), keywords: '框选 图表 公式 原图 截图 figure crop equation', run: props.buddyControls.onCrop,
    }] : []),
  ]);
  const [historyHost, setHistoryHost] = useState<HTMLDivElement | null>(null);
  const [headerCollapsed, setHeaderCollapsed] = useState(() =>
    loadStoredBoolean(WORKSPACE_HEADER_COLLAPSED_STORAGE_KEY, false),
  );

  useEffect(() => {
    localStorage.setItem(WORKSPACE_HEADER_COLLAPSED_STORAGE_KEY, String(headerCollapsed));
  }, [headerCollapsed]);
  const floatingAssistantChatProps = {
    sessions: props.qaSessions,
    selectedSessionId: props.selectedQaSessionId,
    messages: props.qaMessages,
    input: props.qaInput,
    loading: props.qaLoading,
    error: props.qaError,
    hasBlocks: Boolean(props.currentPdfName) || props.blocks.length > 0,
    selectedExcerpt: props.selectedExcerpt,
    attachments: props.qaAttachments,
    qaModelPresets: props.qaModelPresets,
    selectedQaPresetId: props.selectedQaPresetId,
    qaRagEnabled: props.qaRagEnabled,
    qaAnswerRenderMode: props.qaAnswerRenderMode,
    qaReasoningEffort: props.qaReasoningEffort,
    screenshotLoading: props.screenshotLoading,
    runningSessionIds: props.qaRunningSessionIds ?? [],
    onInputChange: props.onQaInputChange,
    onSubmit: props.onQaSubmit,
    onStop: props.onQaStop,
    onEditUserMessage: props.onQaEditUserMessage,
    onRegenerateAssistantMessage: props.onQaRegenerateAssistantMessage,
    onSaveSessionAsNote: props.onSaveQaSessionAsNote,
    onQaPresetChange: props.onQaPresetChange,
    onQaRagEnabledChange: props.onQaRagEnabledChange,
    onQaAnswerRenderModeChange: props.onQaAnswerRenderModeChange,
    onQaReasoningEffortChange: props.onQaReasoningEffortChange,
    onSessionCreate: props.onQaSessionCreate,
    onSessionSelect: props.onQaSessionSelect,
    onSessionDelete: props.onQaSessionDelete,
    onAppendSelectedExcerpt: props.onAppendSelectedExcerptToQa,
    onSelectImageAttachments: props.onSelectImageAttachments,
    onSelectFileAttachments: props.onSelectFileAttachments,
    onCaptureScreenshot: props.onCaptureScreenshot,
    onRemoveAttachment: props.onRemoveAttachment,
    onCitationClick: props.onCitationClick,
    onQaPassageHover: props.onQaPassageHover,
    onQaPassageDoubleClick: props.onQaPassageDoubleClick,
    onQaPassagePin: props.onQaPassagePin,
    onQuoteAttachmentClick: props.onQuoteAttachmentClick,
    onClearAiPinnedTarget: props.onClearAiPinnedTarget,
    currentPdfPage: props.currentPdfPage,
    buddyControls: props.buddyControls,
    documentWorkspaceId: currentDocument.workspaceId,
    documentTitle: currentDocument.title,
    readerLens: props.readerLens,
    onReaderLensChange: props.onReaderLensChange,
    onLoadPdfText: props.onLoadPdfText,
    onPinAssistantMessageToPdf: props.onPinAssistantMessageToPdf,
    pinningMessageId: props.pinningMessageId,
    activePinnedAnchorKey: props.activePinnedAnchorKey,
    activePinnedMessageId: props.activePinnedMessageId,
    buddyLocateSignal: props.buddyLocateSignal,
    onSaveAssistantMessageAsNote: props.onSaveAssistantMessageAsNote,
    onAddAttachment: props.onAddAttachment,
    onJumpToPdfPage: props.onJumpToPdfPage,
  };

  useEffect(() => {
    if (workspaceStage !== 'reading' || !props.pdfSource) room?.exit();
  }, [workspaceStage, props.pdfSource, room]);

  useEffect(() => {
    if (!active || workspaceStage !== 'reading' || !props.pdfSource) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.shiftKey ||
          event.metaKey || isEditableTarget(event.target) || document.querySelector('dialog[open]')) return;
      if (event.altKey && event.code === 'KeyI') {
        event.preventDefault();
        if (room) room.exit();
        else onEnterImmersive();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, workspaceStage, props.pdfSource, room, onEnterImmersive]);

  return (
    <div className="rx-document-reader flex h-full min-h-0 flex-col overflow-hidden bg-[var(--pq-bg-primary)]">
      {!immersiveReading ? (
        <ReaderWorkspaceHeader
          workspaceId={currentDocument.workspaceId}
          readingPage={props.currentPdfPage}
          onJumpToPage={props.pdfSource ? props.onJumpToPdfPage : undefined}
          sourceLabel={sourceLabel}
          documentTitle={currentDocument.title}
          documentCreators={currentDocument.creators}
          documentYear={currentDocument.year}
          currentPdfName={currentPdfName}
          currentPdfVariantLabel={currentPdfVariantLabel}
          currentPdfPath={currentPdfPath}
          availablePdfOptions={availablePdfOptions}
          workspaceStage={workspaceStage}
          readingViewMode={readingViewMode}
          loading={loading}
          translating={translating}
          translationCancelling={translationCancelling}
          onStageChange={onStageChange}
          onReadingViewModeChange={onReadingViewModeChange}
          onCurrentPdfPathChange={onCurrentPdfPathChange}
          onOpenMineruJson={onOpenMineruJson}
          onCloudParse={onCloudParse}
          onTranslateDocument={onTranslateDocument}
          onCancelTranslateDocument={onCancelTranslateDocument}
          onOpenPreferences={onOpenPreferences}
          onEnterImmersive={onEnterImmersive}
          headerCollapsed={headerCollapsed}
          onToggleHeaderCollapsed={() => setHeaderCollapsed((current) => !current)}
        />
      ) : null}

      {error ? (
        <div className="border-b border-rose-500/25 bg-[var(--pq-error-bg)] px-4 py-2.5 text-sm text-[var(--pq-error)] sm:px-6">
          {error}
        </div>
      ) : null}

      {workspaceStage === 'overview' ? (
        <ReaderWorkspaceOverview
          currentDocument={props.currentDocument}
          selectedSectionTitle={props.selectedSectionTitle}
          currentPdfName={props.currentPdfName}
          currentJsonName={props.currentJsonName}
          loading={props.loading}
          translating={props.translating}
          translationCancelling={props.translationCancelling}
          blocks={props.blocks}
          translationProgressCompleted={props.translationProgressCompleted}
          translationProgressTotal={props.translationProgressTotal}
          paperSummary={props.paperSummary}
          paperSummaryLoading={props.paperSummaryLoading}
          paperSummaryError={props.paperSummaryError}
          onGenerateSummary={props.onGenerateSummary}
          onEnterReading={() => props.onStageChange('reading')}
          onOpenMineruJson={props.onOpenMineruJson}
          onCloudParse={props.onCloudParse}
          onTranslateDocument={props.onTranslateDocument}
          onCancelTranslateDocument={props.onCancelTranslateDocument}
          aiConfigured={props.summaryConfigured ?? props.aiConfigured}
        />
      ) : (
        <ReadingStage
          {...props}

          headerCollapsed={headerCollapsed}
          historyHost={historyHost}
        />
      )}


      {assistantDetached ? (
        <FloatingAssistantPanel
          title={currentDocument.title}
          onAttachAssistant={props.onAttachAssistant}
          chatProps={floatingAssistantChatProps}
        />
      ) : null}

      {!immersiveReading ? (
        <footer className="rx-reader-status flex shrink-0 items-center justify-between gap-3 border-t border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-4 py-1.5 text-pq-xs text-[var(--pq-text-faint)] sm:px-5">
          <div ref={setHistoryHost} className="-my-1 shrink-0 empty:hidden" />
          <div className="min-w-0 flex-1 truncate">
            {loading || translating ? statusMessage || l('正在处理中...', 'Processing...') :
              [props.buddyControls.viewportHeading, statusMessage].filter(Boolean).join(' · ') ||
              l('选中文本可翻译、溯源或提问', 'Select text to translate, trace a term or ask Buddy')}
          </div>
          <div className="hidden min-w-0 items-center gap-4 overflow-hidden whitespace-nowrap lg:flex text-[var(--pq-text-faint)]">
            <span>{activeBlockSummary}</span>
            <span>{l('Alt + 拖动框选', 'Alt + drag to capture')}</span>
            <span>Ctrl + {l('滚轮缩放', 'Scroll to zoom')}</span>
          </div>
        </footer>
      ) : null}
    </div>
  );
}

export default ReaderWorkspace;

