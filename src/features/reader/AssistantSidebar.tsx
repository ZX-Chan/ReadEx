import {
  ExternalLink,
  FileText,
  Info,
  Languages,
  Minus,
  MessageSquare,
  PanelRightOpen,
  Plus,
  Settings2,
} from 'lucide-react';
import { lazy, useEffect, useRef, useState } from 'react';
import { useClosingPanel, useTabMarker } from '../../hooks/usePanelMotion';
import { useLocaleText } from '../../i18n/uiLanguage';
import type {
  Note,
  NoteAnchor,
  NoteAnchorInsertRequest,
  UpdateNoteRequest,
} from '../../types/notes';
import type { LiteraturePaper } from '../../types/library';
import type {
  AssistantPanelKey,
  DocumentChatAttachment,
  DocumentChatCitation,
  DocumentChatMessage,
  DocumentChatRenderMode,
  DocumentChatSession,
  ModelReasoningEffort,
  QaModelPreset,
  SelectedExcerpt,
} from '../../types/reader';
import { cn } from '../../utils/cn';
import { OnFirstUse } from '../../components/OnFirstUse';
import { ChatPanel, ChatWorkspacePanel } from './assistantSidebarChat';
import type { QaPassageHoverPayload } from './qaSourceLinkage';
import {
  InfoDrawerContent,
  TranslateDrawerContent,
} from './assistantSidebarDrawers';
import { SectionCard, SelectionPanel, SummaryPanel } from './assistantSidebarPrimitives';

const NotesSidebar = lazy(() => import('../notes/NotesSidebar').then(m => ({ default: m.NotesSidebar })));

export interface AssistantSidebarCoreProps {
  activePanel: AssistantPanelKey;
  onActivePanelChange: (panel: AssistantPanelKey) => void;
  documentTitle?: string;
  documentMeta?: string;
  documentSource?: string;
  documentPdfName?: string;
  documentJsonName?: string;
  blockCount?: number;
  translatedCount?: number;
  statusMessage?: string;
  hasBlocks: boolean;
  aiConfigured: boolean;
  summaryConfigured?: boolean;
  qaConfigured?: boolean;
  selectionTranslationConfigured?: boolean;
  notes: Note[];
  activeNoteId: string | null;
  notePaperCandidates?: LiteraturePaper[];
  notesLoading: boolean;
  notesSaving: boolean;
  notesError: string;
  pendingAnchorInsert?: NoteAnchorInsertRequest | null;
  onPendingAnchorInsertHandled?: (requestId: string) => void;
  noteEditorSourceId?: string;
  externalUpdateNote?: Note | null;
  onExternalUpdateApply?: (note: Note) => void;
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
  qaLoading: boolean;
  qaRunningSessionIds?: string[];
  qaError: string;
  screenshotLoading?: boolean;
  chatLayoutMode?: 'compact' | 'workspace';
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
  onQaPassagePin?: (payload: QaPassageHoverPayload) => void;
  onQuoteAttachmentClick?: (attachment: DocumentChatAttachment, messageId?: string) => void;
  onClearAiPinnedTarget?: () => void;
  currentPdfPage?: number;
  buddyControls?: import('./useBuddyReading').BuddyControls;
  activePinnedAnchorKey?: string | null;
  activePinnedMessageId?: string | null;
  buddyLocateSignal?: { messageId: string; anchorKey?: string; nonce: number } | null;
  onCreateStandaloneNote: () => void;
  onSelectNote: (note: Note) => void;
  onUpdateNote: (noteId: string, patch: UpdateNoteRequest, options?: { sourceId?: string }) => Note | void | Promise<Note | void>;
  onDeleteNote: (noteId: string) => void;
  onJumpToNoteAnchor: (note: Note, anchor: NoteAnchor) => void;
  onNotePaperClick?: (paperId: string) => void;
  onAddSelectionToNote: () => void;
  annotationCount?: number;
  onExportAnnotationsToNote?: () => void;
  onSaveAssistantMessageAsNote: (message: DocumentChatMessage) => void;
  onPinAssistantMessageToPdf?: (message: DocumentChatMessage, distill?: boolean) => void;
  pinningMessageId?: string | null;
  onJumpToPdfPage?: (pageNumber: number) => void;
  onAddAttachment?: (attachment: DocumentChatAttachment) => void;
  onLoadPdfText?: () => Promise<string>;
  readerLens?: string;
  onReaderLensChange?: (lens: string) => void;
  livingNoteMessageIds?: readonly string[];
  currentWorkspaceId?: string;
  selectedExcerpt: SelectedExcerpt | null;
  selectedExcerptTranslation: string;
  selectedExcerptTranslating: boolean;
  selectedExcerptError: string;
  onAppendSelectedExcerptToQa: () => void;
  onTranslateSelectedExcerpt: () => void;
  onClearSelectedExcerpt: () => void;
  onOpenPreferences?: () => void;
}

export interface AssistantSidebarChromeProps {
  panelWidth?: number;
  isResizing?: boolean;
  chatLayoutMode?: 'compact' | 'workspace';
  onDetach?: () => void;
  onAttachBack?: () => void;
}

export type AssistantSidebarProps = AssistantSidebarCoreProps & AssistantSidebarChromeProps;

const SIDEBAR_ZOOM_STORAGE_KEY = 'paperquay.reader.assistantSidebarZoom';
const SIDEBAR_ZOOM_MIN = 0.8;
const SIDEBAR_ZOOM_MAX = 1.4;
const SIDEBAR_ZOOM_STEP = 0.05;

function clampSidebarZoom(value: number) {
  return Math.min(SIDEBAR_ZOOM_MAX, Math.max(SIDEBAR_ZOOM_MIN, value));
}

function readStoredSidebarZoom() {
  try {
    const storedValue = Number(window.localStorage.getItem(SIDEBAR_ZOOM_STORAGE_KEY));
    return Number.isFinite(storedValue) && storedValue > 0
      ? clampSidebarZoom(storedValue)
      : 1;
  } catch {
    return 1;
  }
}

function AssistantSidebar({
  activePanel,
  onActivePanelChange,
  panelWidth = 408,
  isResizing = false,
  documentTitle,
  documentMeta,
  documentSource,
  documentPdfName,
  documentJsonName,
  blockCount,
  translatedCount,
  statusMessage,
  hasBlocks,
  aiConfigured,
  summaryConfigured,
  qaConfigured,
  selectionTranslationConfigured,
  notes,
  activeNoteId,
  notePaperCandidates = [],
  notesLoading,
  notesSaving,
  notesError,
  pendingAnchorInsert = null,
  onPendingAnchorInsertHandled,
  noteEditorSourceId,
  externalUpdateNote = null,
  onExternalUpdateApply,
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
  qaRunningSessionIds = [],
  qaError,
  screenshotLoading = false,
  chatLayoutMode = 'compact',
  onQaInputChange,
  onQaSubmit,
  onQaStop,
  onQaEditUserMessage,
  onQaRegenerateAssistantMessage,
  onSaveQaSessionAsNote,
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
  onQaPassageHover,
  onQaPassageDoubleClick,
  onQaPassagePin,
  onQuoteAttachmentClick,
  onClearAiPinnedTarget,
  currentPdfPage,
  buddyControls,
  activePinnedAnchorKey,
  activePinnedMessageId,
  buddyLocateSignal,
  onCreateStandaloneNote,
  onSelectNote,
  onUpdateNote,
  onDeleteNote,
  onJumpToNoteAnchor,
  onNotePaperClick,
  onAddSelectionToNote,
  annotationCount = 0,
  onExportAnnotationsToNote,
  onSaveAssistantMessageAsNote,
  onPinAssistantMessageToPdf,
  pinningMessageId = null,
  onJumpToPdfPage,
  onAddAttachment,
  onLoadPdfText,
  readerLens = 'default',
  onReaderLensChange,
  livingNoteMessageIds,
  currentWorkspaceId = '',
  selectedExcerpt,
  selectedExcerptTranslation,
  selectedExcerptTranslating,
  selectedExcerptError,
  onAppendSelectedExcerptToQa,
  onTranslateSelectedExcerpt,
  onClearSelectedExcerpt,
  onDetach,
  onAttachBack,
  onOpenPreferences,
}: AssistantSidebarProps) {
  const l = useLocaleText();
  const [sidebarZoom, setSidebarZoom] = useState(readStoredSidebarZoom);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const visiblePanel = useClosingPanel(panelRef, activePanel);
  useTabMarker(railRef, activePanel);

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_ZOOM_STORAGE_KEY, String(sidebarZoom));
    } catch {
      // Keep the zoom usable for this session when storage is unavailable.
    }
  }, [sidebarZoom]);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    if (!sidebar) return;

    let lastWheelZoomAt = -Infinity;
    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || event.altKey || event.metaKey || !event.deltaY) return;

      event.preventDefault();
      event.stopPropagation();

      const now = performance.now();
      if (now - lastWheelZoomAt < 70) return;
      lastWheelZoomAt = now;
      const step = event.deltaY < 0 ? SIDEBAR_ZOOM_STEP : -SIDEBAR_ZOOM_STEP;
      setSidebarZoom((current) => clampSidebarZoom(current + step));
    };

    sidebar.addEventListener('wheel', handleWheel, { capture: true, passive: false });
    return () => sidebar.removeEventListener('wheel', handleWheel, true);
  }, []);

  const adjustSidebarZoom = (amount: number) => {
    setSidebarZoom((current) => clampSidebarZoom(current + amount));
  };
  const sidebarZoomPercent = Math.round(sidebarZoom * 100);

  const togglePanel = (panel: Exclude<AssistantPanelKey, null>) => {
    onActivePanelChange(activePanel === panel ? null : panel);
  };

  const activityItems = [
    {
      key: 'chat' as const,
      label: l('问答', 'Chat'),
      icon: MessageSquare,
      onClick: () => togglePanel('chat'),
    },
    {
      key: 'translate' as const,
      label: l('翻译', 'Translate'),
      icon: Languages,
      onClick: () => togglePanel('translate'),
    },
    {
      key: 'info' as const,
      label: l('信息', 'Info'),
      icon: Info,
      onClick: () => togglePanel('info'),
    },
    {
      key: 'notes' as const,
      label: l('摘录', 'Clips'),
      icon: FileText,
      onClick: () => togglePanel('notes'),
    },
  ];

  return (
    <div
      className="pq-reader-assistant paperquay-assistant flex h-full min-h-0 overflow-hidden"
      ref={sidebarRef}
    >
      <div
        ref={panelRef}
        data-pq-assistant-panel="true"
        data-closing={!activePanel || undefined}
        data-resizing={isResizing || undefined}
        className={cn(
          'pq-reader-pane pq-reader-sidebar-panel overflow-hidden border-l',
          !activePanel && 'border-transparent',
        )}
        style={{ width: activePanel ? panelWidth : 0 }}
      >
        <div
          data-pq-assistant-zoomed="true"
          data-pq-sidebar-zoom={sidebarZoom}
          className="pq-reader-sidebar-zoomed-content flex h-full flex-col"
          style={{
            width: panelWidth / sidebarZoom,
            minWidth: panelWidth / sidebarZoom,
            zoom: sidebarZoom,
          }}
        >
          <div className="rx-assistant-body min-h-0 flex-1" data-panel={visiblePanel}>
            {visiblePanel === 'chat' ? (
              <ChatWorkspacePanel
                sessions={qaSessions}
                selectedSessionId={selectedQaSessionId}
                messages={qaMessages}
                input={qaInput}
                loading={qaLoading}
                error={qaError}
                hasBlocks={hasBlocks}
                selectedExcerpt={selectedExcerpt}
                attachments={qaAttachments}
                qaModelPresets={qaModelPresets}
                selectedQaPresetId={selectedQaPresetId}
                qaRagEnabled={qaRagEnabled}
                qaAnswerRenderMode={qaAnswerRenderMode}
                qaReasoningEffort={qaReasoningEffort}
                screenshotLoading={screenshotLoading}
                runningSessionIds={qaRunningSessionIds}
                layoutMode={chatLayoutMode}
                onInputChange={onQaInputChange}
                onSubmit={onQaSubmit}
                onStop={onQaStop}
                onEditUserMessage={onQaEditUserMessage}
                onRegenerateAssistantMessage={onQaRegenerateAssistantMessage}
                onSaveSessionAsNote={onSaveQaSessionAsNote}
                onQaPresetChange={onQaPresetChange}
                onQaRagEnabledChange={onQaRagEnabledChange}
                onQaAnswerRenderModeChange={onQaAnswerRenderModeChange}
                onQaReasoningEffortChange={onQaReasoningEffortChange}
                onSessionCreate={onQaSessionCreate}
                onSessionSelect={onQaSessionSelect}
                onSessionDelete={onQaSessionDelete}
                onAppendSelectedExcerpt={onAppendSelectedExcerptToQa}
                onSelectImageAttachments={onSelectImageAttachments}
                onSelectFileAttachments={onSelectFileAttachments}
                onCaptureScreenshot={onCaptureScreenshot}
                onRemoveAttachment={onRemoveAttachment}
                onCitationClick={onCitationClick}
                onQaPassageHover={onQaPassageHover}
                onQaPassageDoubleClick={onQaPassageDoubleClick}
                onQaPassagePin={onQaPassagePin}
                onQuoteAttachmentClick={onQuoteAttachmentClick}
                onClearAiPinnedTarget={onClearAiPinnedTarget}
                currentPdfPage={currentPdfPage}
                buddyControls={buddyControls}
                activePinnedAnchorKey={activePinnedAnchorKey}
                activePinnedMessageId={activePinnedMessageId}
                buddyLocateSignal={buddyLocateSignal}
                onSaveAssistantMessageAsNote={onSaveAssistantMessageAsNote}
                onPinAssistantMessageToPdf={onPinAssistantMessageToPdf}
                pinningMessageId={pinningMessageId}
                onJumpToPdfPage={onJumpToPdfPage}
                onAddAttachment={onAddAttachment}
                onLoadPdfText={onLoadPdfText}
                onOpenLibraryPaper={onNotePaperClick}
                libraryPapers={notePaperCandidates}
                documentTitle={documentTitle}
                documentWorkspaceId={currentWorkspaceId}
                readerLens={readerLens}
                onReaderLensChange={onReaderLensChange}
                livingNoteMessageIds={livingNoteMessageIds}
                notesSaving={notesSaving}
                onCollapseSidebar={() => onActivePanelChange(null)}
              />
            ) : null}

            {visiblePanel === 'translate' ? (
              <TranslateDrawerContent
                selectedExcerpt={selectedExcerpt}
                selectedExcerptTranslation={selectedExcerptTranslation}
                selectedExcerptTranslating={selectedExcerptTranslating}
                selectedExcerptError={selectedExcerptError}
                aiConfigured={selectionTranslationConfigured ?? aiConfigured}
                onAppendSelectedExcerptToQa={onAppendSelectedExcerptToQa}
                onTranslateSelectedExcerpt={onTranslateSelectedExcerpt}
                onClearSelectedExcerpt={onClearSelectedExcerpt}
                onCollapse={() => onActivePanelChange(null)}
              />
            ) : null}

            {visiblePanel === 'info' ? (
              <InfoDrawerContent
                documentTitle={documentTitle}
                documentMeta={documentMeta}
                documentSource={documentSource}
                documentPdfName={documentPdfName}
                documentJsonName={documentJsonName}
                blockCount={blockCount}
                translatedCount={translatedCount}
                statusMessage={statusMessage}
                hasBlocks={hasBlocks}
                aiConfigured={summaryConfigured ?? qaConfigured ?? aiConfigured}
                onCollapse={() => onActivePanelChange(null)}
              />
            ) : null}

            <div className="h-full min-h-0" hidden={visiblePanel !== 'notes'}>
              <OnFirstUse active={activePanel === 'notes' || Boolean(pendingAnchorInsert)}
                fallback={<div role="status" className="p-3 text-pq-sm text-[var(--pq-text-muted)]">{l('正在打开笔记…', 'Opening notes…')}</div>}>
                <NotesSidebar
                  notes={notes}
                  activeNoteId={activeNoteId}
                  papers={notePaperCandidates}
                  documentTitle={documentTitle}
                  loading={notesLoading}
                  saving={notesSaving}
                  error={notesError}
                  selectedExcerpt={selectedExcerpt}
                  pendingAnchorInsert={pendingAnchorInsert}
                  onPendingAnchorInsertHandled={onPendingAnchorInsertHandled}
                  noteEditorSourceId={noteEditorSourceId}
                  externalUpdateNote={externalUpdateNote}
                  onExternalUpdateApply={onExternalUpdateApply}
                  onAddSelectionToNote={onAddSelectionToNote}
                  onPickHighlights={buddyControls?.pickHighlights}
                  annotationCount={annotationCount}
                  onExportAnnotationsToNote={onExportAnnotationsToNote}
                  onCreateStandaloneNote={onCreateStandaloneNote}
                  onSelectNote={onSelectNote}
                  onUpdateNote={onUpdateNote}
                  onDeleteNote={onDeleteNote}
                  onJumpToNoteAnchor={onJumpToNoteAnchor}
                  onPaperClick={onNotePaperClick}
                  onCollapse={() => onActivePanelChange(null)}
                />
              </OnFirstUse>
            </div>

          </div>
        </div>
      </div>

      <div className="pq-reader-pane z-10 flex h-full w-11 flex-col items-center rounded-none border-l py-3">
        <div ref={railRef} className="rx-assistant-rail flex flex-col items-center gap-1">
          {activityItems.map((item) => {
            const active = activePanel === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={item.onClick}
                title={item.label}
                aria-pressed={active}
                className={cn(
                  'relative flex h-8 w-8 items-center justify-center rounded-[var(--pq-radius-sm)] transition-colors',
                  active
                    ? 'text-[var(--pq-accent)]'
                    : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                )}
              >
                <Icon className="h-4 w-4" strokeWidth={1.8} />
              </button>
            );
          })}
        </div>

        <div className="mt-auto flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={() => adjustSidebarZoom(-SIDEBAR_ZOOM_STEP)}
            disabled={sidebarZoom <= SIDEBAR_ZOOM_MIN}
            title={l('缩小侧栏内容', 'Zoom out sidebar')}
            aria-label={l('缩小侧栏内容', 'Zoom out sidebar')}
            className="pq-icon-button h-8 w-8 disabled:opacity-40"
          >
            <Minus className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>

          <button
            type="button"
            onClick={() => setSidebarZoom(1)}
            title={l(
              `侧栏缩放 ${sidebarZoomPercent}%，点击重置，Ctrl+滚轮调整`,
              `Sidebar zoom ${sidebarZoomPercent}%, click to reset, Ctrl+scroll to adjust`,
            )}
            aria-label={l(
              `重置侧栏缩放，当前 ${sidebarZoomPercent}%`,
              `Reset sidebar zoom, currently ${sidebarZoomPercent}%`,
            )}
            className="pq-icon-button h-7 w-8 text-[10.5px] font-medium tabular-nums"
          >
            {sidebarZoomPercent}%
          </button>

          <button
            type="button"
            onClick={() => adjustSidebarZoom(SIDEBAR_ZOOM_STEP)}
            disabled={sidebarZoom >= SIDEBAR_ZOOM_MAX}
            title={l('放大侧栏内容', 'Zoom in sidebar')}
            aria-label={l('放大侧栏内容', 'Zoom in sidebar')}
            className="pq-icon-button h-8 w-8 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>

          {onDetach && activePanel === 'chat' ? (
            <button
              type="button"
              onClick={onDetach}
              title={l('弹出文档问答窗口', 'Open document chat window')}
              className="pq-icon-button h-10 w-10"
            >
              <ExternalLink className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : null}

          {onAttachBack ? (
            <button
              type="button"
              onClick={onAttachBack}
              title={l('停靠回侧边栏', 'Dock Back to Sidebar')}
              className="pq-icon-button h-10 w-10"
            >
              <PanelRightOpen className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : null}

          {onOpenPreferences ? (
            <button
              type="button"
              onClick={onOpenPreferences}
              title={l('设置', 'Settings')}
              className="pq-icon-button h-10 w-10"
            >
              <Settings2 className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export { AssistantSidebar, ChatPanel, ChatWorkspacePanel, SectionCard, SelectionPanel, SummaryPanel };
