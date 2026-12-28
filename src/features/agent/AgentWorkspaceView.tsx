import { organizeShortcut } from './AgentWorkspace.model';
import { parseBuddyAction } from './buddyActions';
import { trackColumnResize } from '../../utils/columnResize';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  type WheelEventHandler,
} from 'react';
import { createPortal } from 'react-dom';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import {
  ArrowUp,
  Brain,
  Camera,
  BookOpen,
  Check,
  Folder,
  HelpCircle,
  ImagePlus,
  Loader2,
  Paperclip,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Search,
  Square,
  Tags,
  Trash2,
  X,
} from 'lucide-react';
import { ModelPresetPicker } from '../../components/ModelPresetPicker';
import {
  coerceReasoningEffortForCapability,
  getReasoningOptionsForCapability,
  resolveModelReasoningCapability,
} from '../reader/readerShared';
import { useContainerWidth } from '../../hooks/useContainerWidth';
import { isImeComposing, useImeSafeTextareaValue } from '../../hooks/useImeSafeTextareaValue';
import type { LibraryAgentPlan, LibraryAgentRagCitation } from '../../services/libraryAgent';
import type { LiteratureCategory, LiteraturePaper } from '../../types/library';
import { buildTagHueMap } from '../../utils/tagColors';
import type {
  AgentReasoningDisplayMode,
  DocumentChatAttachment,
  ModelReasoningEffort,
  QaModelPreset,
  UiLanguage,
} from '../../types/reader';
import type {
  AgentChatMessage,
  AgentHistorySession,
  AgentToolCallView,
} from './AgentWorkspace.types';
import { AssistantMessageCard, UserMessageCard } from './AgentWorkspaceMessages';
import { formatFileSize } from '../../utils/files';

interface AgentWorkspaceViewProps {
  activeSessionId: string;
  activeSessionRunning: boolean;
  agentAttachments: DocumentChatAttachment[];
  agentModelPresets: QaModelPreset[];
  agentRagEnabled: boolean;
  applyingPlan: boolean;
  approvedItemIds: Set<string>;
  categories?: LiteratureCategory[];
  chatScrollRef: Ref<HTMLDivElement>;
  composerValue: string;
  conversationPanelRef: Ref<HTMLElement>;
  error: string;
  libraryError: string;
  expandedStepKeys: Set<string>;
  expandedToolIds: Set<string>;
  filteredPapers: LiteraturePaper[];
  formatHistoryTime: (timestamp: number) => string;
  formatPaperMeta: (paper: LiteraturePaper, locale: UiLanguage) => string;
  handleAgentChoice: (instruction: string, paperScopeIds?: string[]) => void;
  handleClearAgentHistory: () => void;
  handleConversationWheelCapture: WheelEventHandler<HTMLElement>;
  handleDeleteHistorySession: (sessionId: string) => void;
  handleHistoryWheelCapture: WheelEventHandler<HTMLElement>;
  handleModifyPreviousParameters: () => void;
  handleNewAgentSession: () => void;
  handleOpenHistorySession: (session: AgentHistorySession) => void;
  handleRetryAgent: (instruction: string) => void;
  historySidebarCollapsed: boolean;
  historySidebarRef: Ref<HTMLElement>;
  l: (zh: string, en: string) => string;
  lastInstruction: string;
  loading: boolean;
  locale: UiLanguage;
  localizedToolLabel: (tool: LibraryAgentPlan['tool']) => string;
  messages: AgentChatMessage[];
  onApplyPlan: (options?: { applyCategories?: boolean; applyTags?: boolean }) => void;
  onAgentPresetChange: (presetId: string) => void;
  onAgentReasoningEffortChange: (reasoningEffort: ModelReasoningEffort) => void;
  onCancelPlan: () => void;
  onCaptureScreenshot: () => void;
  onClearSelection: () => void;
  onComposerChange: (value: string) => void;
  onCopyToolParameters: (toolCall: AgentToolCallView) => void;
  onHistorySidebarCollapsedChange: (collapsed: boolean) => void;
  onInlinePaperSelectionContinue: (instruction: string, paperIds: string[]) => void;
  onInspectPlanItem: (itemId: string, paperTitle: string) => void;
  onOpenRagCitation: (citation: LibraryAgentRagCitation) => void;
  onPaperSearchQueryChange: (value: string) => void;
  onRefreshPapers: () => void;
  onRemoveAttachment: (attachmentId: string) => void;
  onFindPapers: () => void;
  onRecommendPapers: () => void;
  onSelectAllVisible: () => void;
  onSelectPaperIds?: (paperIds: string[]) => void;
  onSelectFileAttachments: () => void;
  onSelectImageAttachments: () => void;
  onSubmitPrompt: (value: string) => void;
  onOrganizeSelected: () => void;
  onStopAgent?: () => void;
  onToggleAgentRag: () => void;
  onTogglePaper: (paperId: string) => void;
  onUseFullLibraryRag: () => void;
  onTogglePlanItem: (itemId: string) => void;
  onToggleStep: (stepKey: string) => void;
  onToggleTool: (toolCallId: string) => void;
  paperSearchQuery: string;
  papers: LiteraturePaper[];
  plan: LibraryAgentPlan | null;
  promptSuggestions: string[];
  reasoningDisplay: AgentReasoningDisplayMode;
  selectedAgentPresetId: string;
  selectedAgentReasoningEffort: ModelReasoningEffort;
  selectedPaperIds: Set<string>;
  selectedPapers: LiteraturePaper[];
  selectedTags: string[];
  screenshotLoading: boolean;
  statusMessage?: string;
  onDismissStatusMessage?: () => void;
  setStatusMessage: (message: string) => void;
  sortedHistorySessions: AgentHistorySession[];
}

const agentIconButtonClass =
  'pq-icon-button h-7 w-7 border border-[var(--pq-border)] bg-[var(--pq-surface-1)] disabled:opacity-50';
const agentHistoryIconButtonClass =
  'pq-icon-button h-7 w-7 border border-transparent bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-50';
const agentToolbarButtonClass = 'pq-button h-7 px-2 text-pq-sm';
const agentToolbarPrimaryButtonClass = 'pq-button-primary h-7 px-2.5 text-pq-sm';
const agentComposerIconButtonClass =
  'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:cursor-not-allowed disabled:opacity-40';
const defaultAgentReasoningOptions: Array<{ value: ModelReasoningEffort; labelZh: string; labelEn: string }> = [
  { value: 'auto', labelZh: '自动', labelEn: 'Auto' },
  { value: 'low', labelZh: '低', labelEn: 'Low' },
  { value: 'medium', labelZh: '中', labelEn: 'Medium' },
  { value: 'high', labelZh: '高', labelEn: 'High' },
  { value: 'xhigh', labelZh: '极高', labelEn: 'XHigh' },
];

function AgentReasoningPicker({
  l,
  onChange,
  options,
  value,
  title,
}: {
  l: (zh: string, en: string) => string;
  onChange: (reasoningEffort: ModelReasoningEffort) => void;
  options?: Array<{ value: ModelReasoningEffort; labelZh: string; labelEn: string }>;
  value: ModelReasoningEffort;
  title?: string;
}) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const activeOptions = options ?? defaultAgentReasoningOptions;
  const selectedOption = activeOptions.find((option) => option.value === value) ?? activeOptions[0];
  const updateMenuPosition = useCallback(() => {
    const button = buttonRef.current;

    if (!button || typeof window === 'undefined') {
      return;
    }

    const rect = button.getBoundingClientRect();
    const width = 120;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));

    setMenuStyle({
      bottom: Math.max(12, window.innerHeight - rect.top + 4),
      left,
      width,
    });
  }, []);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    updateMenuPosition();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        (rootRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }

      setOpen(false);
    };
    const handleViewportChange = () => updateMenuPosition();

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updateMenuPosition]);

  const menu = open ? (
    <div
      ref={menuRef}
      className="pq-popover-in fixed z-[9999] overflow-hidden rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-1 shadow-[var(--pq-shadow-dialog)]"
      style={menuStyle}
    >
      {activeOptions.map((option) => {
        const selected = option.value === (selectedOption?.value ?? 'auto');

        return (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              onChange(option.value);
              setOpen(false);
            }}
            className={[
              'flex w-full items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] px-2 py-1 text-left text-pq-sm transition-colors',
              selected
                ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
            ].join(' ')}
          >
            <span>{l(option.labelZh, option.labelEn)}</span>
            {selected ? <Check className="h-3 w-3" strokeWidth={2.2} /> : null}
          </button>
        );
      })}
    </div>
  ) : null;

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        title={`${title ?? l('思考强度', 'Reasoning effort')}: ${l(selectedOption.labelZh, selectedOption.labelEn)}`}
        aria-label={title ?? l('选择思考强度', 'Choose reasoning effort')}
        aria-expanded={open}
        className={[
          'inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] px-1.5 text-pq-sm font-medium transition-colors',
          (selectedOption?.value ?? 'auto') === 'auto'
            ? 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]'
            : 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
        ].join(' ')}
      >
        <Brain className="h-3 w-3" strokeWidth={1.8} />
        {value !== 'auto' ? <span>{l(selectedOption.labelZh, selectedOption.labelEn)}</span> : null}
      </button>

      {typeof document === 'undefined' || !menu ? null : createPortal(menu, document.body)}
    </div>
  );
}

export default function AgentWorkspaceView({
  activeSessionId,
  activeSessionRunning,
  agentAttachments,
  agentModelPresets,
  agentRagEnabled,
  applyingPlan,
  approvedItemIds,
  categories = [],
  chatScrollRef,
  composerValue,
  conversationPanelRef,
  error,
  libraryError,
  expandedStepKeys,
  expandedToolIds,
  filteredPapers,
  formatHistoryTime,
  formatPaperMeta,
  handleAgentChoice,
  handleClearAgentHistory,
  handleConversationWheelCapture,
  handleDeleteHistorySession,
  handleHistoryWheelCapture,
  handleModifyPreviousParameters,
  handleNewAgentSession,
  handleOpenHistorySession,
  handleRetryAgent,
  historySidebarCollapsed,
  historySidebarRef,
  l,
  lastInstruction,
  loading,
  locale,
  localizedToolLabel,
  messages,
  onApplyPlan,
  onAgentPresetChange,
  onAgentReasoningEffortChange,
  onCancelPlan,
  onCaptureScreenshot,
  onClearSelection,
  onComposerChange,
  onCopyToolParameters,
  onHistorySidebarCollapsedChange,
  onInlinePaperSelectionContinue,
  onInspectPlanItem,
  onOpenRagCitation,
  onPaperSearchQueryChange,
  onRefreshPapers,
  onRemoveAttachment,
  onFindPapers,
  onRecommendPapers,
  onSelectAllVisible,
  onSelectPaperIds,
  onSelectFileAttachments,
  onSelectImageAttachments,
  onSubmitPrompt,
  onOrganizeSelected,
  onStopAgent,
  onToggleAgentRag,
  onTogglePaper,
  onUseFullLibraryRag,
  onTogglePlanItem,
  onToggleStep,
  onToggleTool,
  paperSearchQuery,
  papers,
  plan,
  promptSuggestions,
  reasoningDisplay,
  selectedAgentPresetId,
  selectedAgentReasoningEffort,
  selectedPaperIds,
  selectedPapers,
  selectedTags,
  screenshotLoading,
  statusMessage,
  onDismissStatusMessage,
  setStatusMessage,
  sortedHistorySessions,
}: AgentWorkspaceViewProps) {
  const [paperToolOpen, setPaperToolOpen] = useState(false);
  const [pickerCategoryId, setPickerCategoryId] = useState<string | null>(null);
  const [pickerTagName, setPickerTagName] = useState<string | null>(null);
  const userCategories = useMemo(
    () => categories.filter((cat) => !cat.isSystem),
    [categories],
  );
  const pickerCategoryOptions = useMemo(() => {
    const childrenByParent = new Map<string, string[]>();
    for (const cat of userCategories) {
      if (cat.parentId) {
        const list = childrenByParent.get(cat.parentId) ?? [];
        list.push(cat.id);
        childrenByParent.set(cat.parentId, list);
      }
    }
    const collectDescendants = (id: string): Set<string> => {
      const set = new Set<string>([id]);
      const queue = [id];
      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const childId of childrenByParent.get(current) ?? []) {
          if (!set.has(childId)) {
            set.add(childId);
            queue.push(childId);
          }
        }
      }
      return set;
    };
    return userCategories
      .map((cat) => {
        const descendantIds = collectDescendants(cat.id);
        const count = papers.filter((p) => p.categoryIds.some((cid) => descendantIds.has(cid))).length;
        return { category: cat, descendantIds, count };
      })
      .filter((item) => item.count > 0);
  }, [papers, userCategories]);
  const pickerTagOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const paper of papers) {
      for (const tag of paper.tags) {
        const name = tag.name.trim();
        if (name) {
          counts.set(name, (counts.get(name) ?? 0) + 1);
        }
      }
    }
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name, count]) => ({ name, count }));
  }, [papers]);
  const tagHueMap = useMemo(
    () => buildTagHueMap(pickerTagOptions.map((item) => item.name)),
    [pickerTagOptions],
  );
  // A deleted filter must not leave an empty list with no visible chip to clear.
  useEffect(() => {
    if (loading || libraryError) return;
    if (pickerTagName && !pickerTagOptions.some(tag => tag.name === pickerTagName)) setPickerTagName(null);
    if (pickerCategoryId && !pickerCategoryOptions.some(item => item.category.id === pickerCategoryId)) setPickerCategoryId(null);
  }, [loading, libraryError, pickerCategoryId, pickerCategoryOptions, pickerTagName, pickerTagOptions]);

  const pickerVisiblePapers = useMemo(() => {
    const activeCat = pickerCategoryId
      ? pickerCategoryOptions.find((item) => item.category.id === pickerCategoryId)
      : null;
    return filteredPapers.filter((paper) => {
      if (activeCat && !paper.categoryIds.some((cid) => activeCat.descendantIds.has(cid))) {
        return false;
      }
      if (pickerTagName && !paper.tags.some((t) => t.name.trim() === pickerTagName)) {
        return false;
      }
      return true;
    });
  }, [filteredPapers, pickerCategoryId, pickerCategoryOptions, pickerTagName]);
  const [historySidebarWidth, setHistorySidebarWidth] = useState<number>(() => {
    try {
      const parsed = Number(localStorage.getItem('readit-agent-sidebar-w-v1'));
      if (Number.isFinite(parsed) && parsed >= 160 && parsed <= 420) {
        return Math.round(parsed);
      }
    } catch {
      // ignore
    }
    return 216;
  });
  const [historySidebarResizing, setHistorySidebarResizing] = useState(false);
  const [sessionContextMenu, setSessionContextMenu] = useState<{
    sessionId: string;
    x: number;
    y: number;
  } | null>(null);
  const [capabilitiesOpen, setCapabilitiesOpen] = useState(false);
  const sessionContextMenuRef = useRef<HTMLDivElement | null>(null);
  const workspaceRootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!sessionContextMenu) return undefined;
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (
        event.target instanceof Node &&
        sessionContextMenuRef.current?.contains(event.target)
      ) {
        return;
      }
      setSessionContextMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSessionContextMenu(null);
    };
    const close = () => setSessionContextMenu(null);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [sessionContextMenu]);

  const openSessionContextMenu = useCallback(
    (event: ReactMouseEvent, sessionId: string) => {
      event.preventDefault();
      event.stopPropagation();
      const width = 136;
      const height = 40;
      const x = Math.min(event.clientX, window.innerWidth - width - 8);
      const y = Math.min(event.clientY, window.innerHeight - height - 8);
      setSessionContextMenu({ sessionId, x: Math.max(8, x), y: Math.max(8, y) });
    },
    [],
  );
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const containerWidth = useContainerWidth(workspaceRootRef, 1280);
  const isCompactAgent = containerWidth < 780;
  const composerInput = useImeSafeTextareaValue(composerValue, onComposerChange);

  useEffect(() => {
    try {
      localStorage.setItem('readit-agent-sidebar-w-v1', String(historySidebarWidth));
    } catch {
      // ignore
    }
  }, [historySidebarWidth]);

  const startHistorySidebarResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = historySidebarWidth;
      setHistorySidebarResizing(true);

      const onMove = (moveEvent: globalThis.PointerEvent) => {
        const nextWidth = Math.min(420, Math.max(160, Math.round(startWidth + (moveEvent.clientX - startX))));
        setHistorySidebarWidth(nextWidth);
      };
      trackColumnResize(onMove, () => setHistorySidebarResizing(false), event.pointerId);
    },
    [historySidebarWidth],
  );

  const isFreshAgentSession =
    messages.length === 1 &&
    messages[0]?.role === 'assistant' &&
    Boolean(messages[0]?.trace?.some((step) => step.id === 'welcome-intent')) &&
    !activeSessionRunning &&
    !plan;

  useEffect(() => {
    const el = composerTextareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minH = isFreshAgentSession ? 46 : 28;
    el.style.height = `${Math.min(160, Math.max(minH, el.scrollHeight))}px`;
  }, [composerInput.value, isFreshAgentSession]);
  const action = parseBuddyAction(composerInput.value);
  const metadataTask = !agentAttachments.length && organizeShortcut(composerInput.value);
  const localAction = action?.kind === 'organize' || action?.kind === 'enqueue';
  const missingCount = selectedPaperIds.size - selectedPapers.length;
  const scopeReady = !loading && !libraryError && !missingCount;
  const canSubmitPrompt = scopeReady && !activeSessionRunning && composerInput.value.trim().length > 0;
  const submitCurrentPrompt = useCallback(() => {
    if (!canSubmitPrompt) {
      return;
    }

    if (localAction || metadataTask) {
      setPaperToolOpen(selectedPaperIds.size === 0);
      if (!selectedPaperIds.size) return;
    }
    onSubmitPrompt(composerInput.value);
  }, [canSubmitPrompt, composerInput.value, localAction, metadataTask, selectedPaperIds.size, onSubmitPrompt]);

  const historyDrawerOverlay = isCompactAgent && !historySidebarCollapsed;

  return (
    <div
      ref={workspaceRootRef}
      className="pq-agent-workspace relative h-full min-h-0 overflow-hidden bg-[var(--pq-bg-primary)] text-[var(--pq-text)]"
    >
      <div className="flex h-full min-h-0 flex-col bg-transparent">
        <main
          className="relative grid min-h-0 flex-1 overflow-hidden"
          style={{
            gridTemplateColumns: isCompactAgent
              ? '48px minmax(0, 1fr)'
              : historySidebarCollapsed
                ? '48px minmax(0, 1fr)'
                : `${historySidebarWidth}px minmax(0, 1fr)`,
            gridTemplateRows: 'minmax(0, 1fr)',
            transition: isCompactAgent || historySidebarResizing
              ? 'none'
              : 'grid-template-columns 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <aside
            ref={historySidebarRef}
            onWheelCapture={handleHistoryWheelCapture}
            className="min-h-0 border-r border-[var(--pq-border-subtle)] bg-[var(--pq-sidebar)]"
          >
            {historySidebarCollapsed || isCompactAgent ? (
              <div className="flex h-full min-h-0 flex-col items-center gap-2.5 px-1.5 py-3">
                <button
                  type="button"
                  onClick={() => onHistorySidebarCollapsedChange(false)}
                  className={agentHistoryIconButtonClass}
                  title={l('展开历史记录', 'Expand History')}
                >
                  <PanelLeftOpen className="h-4 w-4" strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  onClick={handleNewAgentSession}
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)] transition-opacity hover:opacity-90"
                  title={l('新对话', 'New Chat')}
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.2} />
                </button>
                <div
                  data-wheel-scroll-target
                  className="mt-1 flex min-h-0 flex-1 flex-col items-center gap-2 overflow-y-auto overscroll-y-contain"
                >
                  {sortedHistorySessions.slice(0, 12).map((session) => (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => handleOpenHistorySession(session)}
                      className={[
                        'h-2.5 w-2.5 rounded-full transition',
                        session.id === activeSessionId
                          ? 'bg-[var(--pq-accent)] ring-4 ring-[var(--pq-accent-ring)]'
                          : session.status === 'error'
                            ? 'bg-rose-400 hover:bg-rose-500'
                            : 'bg-[var(--pq-border-strong)] hover:bg-[var(--pq-text-faint)]',
                      ].join(' ')}
                      title={session.title}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-0 flex-col">
                <div className="px-2.5 py-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <div className="truncate px-1 text-pq-sm font-medium text-[var(--pq-text-muted)]">
                      {l('对话', 'Chats')}
                    </div>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => setCapabilitiesOpen(true)}
                        className={agentHistoryIconButtonClass}
                        title={l('能力说明', 'Capabilities')}
                        aria-label={l('能力说明', 'Capabilities')}
                      >
                        <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onHistorySidebarCollapsedChange(true)}
                        className={agentHistoryIconButtonClass}
                        title={l('折叠', 'Collapse')}
                      >
                        <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleNewAgentSession}
                    className="mt-1.5 flex h-8 w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2 text-left text-pq-base font-medium text-[var(--pq-text)] transition-colors hover:bg-[var(--pq-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-muted)]" strokeWidth={2} />
                    <span className="truncate">{l('新对话', 'New Chat')}</span>
                  </button>
                </div>

                <div
                  data-wheel-scroll-target
                  className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2 py-1"
                >
                  <div className="space-y-0.5">
                    {sortedHistorySessions.map((session) => (
                      <button
                        key={session.id}
                        type="button"
                        onClick={() => handleOpenHistorySession(session)}
                        onContextMenu={(event) => openSessionContextMenu(event, session.id)}
                        className={[
                          'flex h-8 w-full items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-2 text-left text-pq-base transition-colors',
                          session.id === activeSessionId
                            ? 'bg-[var(--pq-surface-3)] font-medium text-[var(--pq-text)]'
                            : 'bg-transparent font-normal text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                        ].join(' ')}
                        title={session.title}
                      >
                        {session.id === activeSessionId && activeSessionRunning ? (
                          <span className="pq-status-dot shrink-0" />
                        ) : null}
                        <span className="min-w-0 flex-1 truncate">{session.title}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="border-t border-[var(--pq-border-subtle)] px-3 py-2">
                  <button
                    type="button"
                    onClick={handleClearAgentHistory}
                    className="flex h-8 w-full items-center rounded-[var(--pq-radius-sm)] px-2.5 text-left text-xs font-medium text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-error-bg)] hover:text-[var(--pq-error)]"
                  >
                    {l('清空历史记录', 'Clear history')}
                  </button>
                </div>
              </div>
            )}
          </aside>

          {!isCompactAgent && !historySidebarCollapsed ? (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label={l('拖动调整侧栏宽度', 'Drag to resize sidebar')}
              title={l('拖动调整宽度（双击还原）', 'Drag to resize (double-click to reset)')}
              onPointerDown={startHistorySidebarResize}
              onDoubleClick={() => setHistorySidebarWidth(216)}
              className="group absolute bottom-0 top-0 z-30 w-2.5 -translate-x-1/2 cursor-col-resize touch-none"
              style={{ left: historySidebarWidth }}
            >
              <div
                className={[
                  'mx-auto h-full w-[2px] transition-colors',
                  historySidebarResizing
                    ? 'bg-[var(--pq-accent)]'
                    : 'bg-transparent group-hover:bg-[var(--pq-accent-border-strong)]',
                ].join(' ')}
              />
            </div>
          ) : null}

          <section
            ref={conversationPanelRef}
            onWheelCapture={handleConversationWheelCapture}
            className={isFreshAgentSession ? 'flex min-h-0 flex-col justify-center px-4 py-6 sm:px-6 sm:py-10' : 'flex min-h-0 flex-col'}
          >
            <div
              ref={chatScrollRef}
              data-wheel-scroll-target
              className={isFreshAgentSession ? 'hidden' : 'min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-4 py-4 sm:px-6'}
            >
              <div className="mx-auto max-w-[680px] space-y-5">
                {messages.map((message) =>
                  message.role === 'user' ? (
                    <UserMessageCard key={message.id} message={message} />
                  ) : (
                    <AssistantMessageCard
                      key={message.id}
                      activeSessionRunning={activeSessionRunning}
                      approvedItemIds={approvedItemIds}
                      applyingPlan={applyingPlan}
                      composerValue={composerValue}
                      expandedStepKeys={expandedStepKeys}
                      expandedToolIds={expandedToolIds}
                      formatPaperMeta={formatPaperMeta}
                      handleAgentChoice={handleAgentChoice}
                      handleModifyPreviousParameters={handleModifyPreviousParameters}
                      handleRetryAgent={handleRetryAgent}
                      isActivePlan={Boolean(message.plan && plan?.id === message.plan.id)}
                      l={l}
                      lastInstruction={lastInstruction}
                      loading={loading}
                      locale={locale}
                      localizedToolLabel={localizedToolLabel}
                      message={message}
                      onApplyPlan={onApplyPlan}
                      onCancelPlan={onCancelPlan}
                      onCopyToolParameters={onCopyToolParameters}
                      onContinueWithSelectedPapers={onInlinePaperSelectionContinue}
                      onOpenRagCitation={onOpenRagCitation}
                      onInspectPlanItem={onInspectPlanItem}
                      onTogglePlanItem={onTogglePlanItem}
                      onToggleStep={onToggleStep}
                      onToggleTool={onToggleTool}
                      papers={papers}
                      reasoningDisplay={reasoningDisplay}
                      setStatusMessage={setStatusMessage}
                    />
                  ),
                )}
              </div>
            </div>

            <div className={isFreshAgentSession ? 'bg-transparent px-0 py-0' : 'bg-transparent px-4 pb-3 pt-1.5 sm:px-6'}>
              <div className={isFreshAgentSession ? 'mx-auto w-full max-w-[660px]' : 'mx-auto max-w-[680px]'}>
                {isFreshAgentSession ? (
                  <div className="mb-4 text-center">
                    <h1 className="text-lg font-semibold tracking-tight text-[var(--pq-text)]">
                      ReadEx Buddy
                    </h1>
                  </div>
                ) : null}

                <div className="hidden">
                  {promptSuggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      type="button"
                      onClick={() => {
                        onComposerChange(suggestion);
                        setStatusMessage(
                          l(
                            '已填入示例指令，可直接发送或继续编辑。',
                            'Example instruction inserted. Send it directly or keep editing.',
                          ),
                        );
                      }}
                      className={agentToolbarButtonClass}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>

                {libraryError || (!loading && missingCount > 0) ? (
                  <div role="alert" className="mb-2 flex items-center gap-2 text-pq-sm text-[var(--pq-text-secondary)]">
                    <span className="min-w-0 flex-1 break-words">{libraryError || l(
                      `所选文献中有 ${missingCount} 篇已不在文库。`,
                      `${missingCount} selected paper(s) are no longer in the library.`,
                    )}</span>
                    <button type="button" disabled={loading} className={agentToolbarButtonClass}
                      onClick={() => {
                        if (libraryError) return onRefreshPapers();
                        if (selectedPapers.length) onSelectPaperIds?.(selectedPapers.map(paper => paper.id));
                        setPaperToolOpen(true);
                      }}>
                      {libraryError ? l('重新加载', 'Reload') : selectedPapers.length
                        ? l('移除失效项并核对', 'Review remaining papers')
                        : l('重新选择', 'Choose papers')}
                    </button>
                  </div>
                ) : error ? (
                  <div className="mb-3 whitespace-pre-wrap rounded-[var(--pq-radius-md)] border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm leading-6 text-rose-700 dark:border-rose-300/20 dark:bg-rose-400/10 dark:text-rose-200">
                    {error}
                  </div>
                ) : null}

                {agentAttachments.length > 0 ? (
                  <div className="mb-2.5 flex flex-wrap gap-1.5">
                    {agentAttachments.map((attachment) => {
                      const AttachmentIcon =
                        attachment.kind === 'image'
                          ? ImagePlus
                          : attachment.kind === 'screenshot'
                            ? Camera
                            : Paperclip;

                      return (
                        <div
                          key={attachment.id}
                          className="inline-flex items-center gap-2 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 py-1 text-pq-sm text-[var(--pq-text-muted)]"
                        >
                          {attachment.dataUrl &&
                          (attachment.kind === 'image' || attachment.kind === 'screenshot') ? (
                            <img
                              src={attachment.dataUrl}
                              alt={attachment.name}
                              className="h-6 w-6 rounded-[var(--pq-radius-sm)] object-cover"
                            />
                          ) : (
                            <AttachmentIcon className="h-3.5 w-3.5 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.8} />
                          )}
                          <span className="max-w-[160px] truncate font-medium text-[var(--pq-text)]">
                            {attachment.name}
                          </span>
                          <span className="text-pq-xs text-[var(--pq-text-faint)]">
                            {formatFileSize(attachment.size)}
                          </span>
                          <button
                            type="button"
                            onClick={() => onRemoveAttachment(attachment.id)}
                            className="inline-flex h-4 w-4 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] hover:bg-[var(--pq-active)] hover:text-[var(--pq-text)]"
                            aria-label={l('移除附件', 'Remove attachment')}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                {paperToolOpen ? (
                  <div className="mb-2.5 overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pq-border-subtle)] px-3 py-2">
                      <div className="flex items-center gap-1.5 text-pq-base font-medium text-[var(--pq-text)]">
                        <BookOpen className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                        {l('选择文献', 'Select Papers')}
                        <span className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-3)] px-1.5 py-0.5 text-pq-xs tabular-nums text-[var(--pq-text-muted)]">
                          {selectedPaperIds.size}/{papers.length}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={onRefreshPapers}
                          disabled={loading || applyingPlan}
                          className={agentIconButtonClass}
                          title={l('刷新文库', 'Refresh Library')}
                          aria-label={l('刷新文库', 'Refresh Library')}
                        >
                          <RefreshCw
                            className={loading ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'}
                            strokeWidth={1.8}
                          />
                        </button>
                        <button type="button" onClick={onFindPapers} className={agentToolbarButtonClass}>
                          {l('找文献', 'Find')}
                        </button>
                        <button type="button" onClick={onRecommendPapers} className={agentToolbarButtonClass}>
                          {l('推荐', 'Recommend')}
                        </button>
                        <button type="button" onClick={onUseFullLibraryRag} className={agentToolbarPrimaryButtonClass}>
                          {l('使用全库', 'All Papers')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaperToolOpen(false)}
                          className={agentIconButtonClass}
                          aria-label={l('收起', 'Close')}
                          title={l('收起', 'Close')}
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.8} />
                        </button>
                      </div>
                    </div>

                    <div className="p-2.5">
                      <div className="mb-2 flex flex-wrap items-center gap-1.5">
                        <label className="pq-input flex h-8 min-w-[200px] flex-1 items-center gap-2 px-2.5 text-pq-base text-[var(--pq-text-muted)]">
                          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.9} />
                          <input
                            value={paperSearchQuery}
                            onChange={(event) => onPaperSearchQueryChange(event.target.value)}
                            placeholder={l('搜索标题、作者、年份、标签...', 'Search title, author, year, tags...')}
                            className="min-w-0 flex-1 bg-transparent text-pq-base text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            if (onSelectPaperIds && (pickerCategoryId || pickerTagName)) {
                              onSelectPaperIds(pickerVisiblePapers.map((paper) => paper.id));
                            } else {
                              onSelectAllVisible();
                            }
                          }}
                          disabled={pickerVisiblePapers.length === 0}
                          className={agentToolbarButtonClass}
                        >
                          {l('全选结果', 'Select All')}
                        </button>
                        <button
                          type="button"
                          onClick={onClearSelection}
                          className={agentToolbarButtonClass}
                        >
                          {l('清空', 'Clear')}
                        </button>
                      </div>

                      {pickerCategoryOptions.length > 0 ? (
                        <div className="mb-1.5 flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          <Folder className="h-3 w-3 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
                          {pickerCategoryOptions.map(({ category, count }) => {
                            const active = pickerCategoryId === category.id;
                            return (
                              <button
                                key={category.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  setPickerCategoryId((current) => (current === category.id ? null : category.id))
                                }
                                className={[
                                  'inline-flex h-6 shrink-0 items-center gap-1 rounded-[var(--pq-radius-sm)] border px-2 text-pq-xs font-medium transition-colors',
                                  active
                                    ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                    : 'border-[var(--pq-border)] bg-transparent text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                                ].join(' ')}
                              >
                                <span className="max-w-[120px] truncate">{category.name}</span>
                                <span className="tabular-nums opacity-60">{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}

                      {pickerTagOptions.length > 0 ? (
                        <div className="mb-2 flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                          <Tags className="h-3 w-3 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
                          {pickerTagOptions.map(({ name, count }) => {
                            const active = pickerTagName === name;
                            const hue = tagHueMap.get(name) ?? 210;
                            return (
                              <button
                                key={name}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  setPickerTagName((current) => (current === name ? null : name))
                                }
                                className={[
                                  'inline-flex h-6 shrink-0 items-center gap-1 rounded-[var(--pq-radius-sm)] border px-2 text-pq-xs font-medium transition-colors',
                                  active
                                    ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                    : 'border-[var(--pq-border)] bg-transparent text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                                ].join(' ')}
                              >
                                <span
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: `hsl(${hue} 60% 48%)` }}
                                />
                                <span className="max-w-[110px] truncate">{name}</span>
                                <span className="tabular-nums opacity-60">{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      ) : null}

                      <div
                        data-wheel-scroll-target
                        className="max-h-60 overflow-y-auto overscroll-y-contain rounded-[var(--pq-radius-md)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)]"
                      >
                        {loading ? (
                          <div className="flex h-28 items-center justify-center text-pq-base text-[var(--pq-text-muted)]">
                            <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" strokeWidth={2} />
                            {l('正在加载文库...', 'Loading library...')}
                          </div>
                        ) : papers.length === 0 ? (
                          <div className="p-3 text-pq-base text-[var(--pq-text-muted)]">
                            {l('当前文库为空，请先在文库中导入 PDF。', 'Library is empty. Import PDFs first.')}
                          </div>
                        ) : pickerVisiblePapers.length === 0 ? (
                          <div className="p-3 text-pq-base text-[var(--pq-text-muted)]">
                            {l('没有匹配的文献。', 'No matching papers.')}
                          </div>
                        ) : (
                          <div className="divide-y divide-[var(--pq-border-subtle)]">
                            {pickerVisiblePapers.map((paper) => {
                              const selected = selectedPaperIds.has(paper.id);

                              return (
                                <button
                                  key={paper.id}
                                  type="button"
                                  aria-pressed={selected}
                                  onClick={() => onTogglePaper(paper.id)}
                                  className={[
                                    'flex w-full items-center gap-2.5 px-2.5 py-1.5 text-left transition-colors',
                                    selected
                                      ? 'bg-[var(--pq-accent-soft)]'
                                      : 'bg-transparent hover:bg-[var(--pq-hover)]',
                                  ].join(' ')}
                                >
                                  <span
                                    className={[
                                      'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] border',
                                      selected
                                        ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                                        : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-transparent',
                                    ].join(' ')}
                                  >
                                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                                  </span>
                                  <span className="min-w-0 flex-1">
                                    <span className="block truncate text-pq-base font-medium text-[var(--pq-text)]">
                                      {paper.title}
                                    </span>
                                    <span className="block truncate text-pq-xs text-[var(--pq-text-faint)]">
                                      {formatPaperMeta(paper, locale) || l('暂无元数据', 'No metadata')}
                                    </span>
                                  </span>
                                  <span className="hidden shrink-0 text-pq-xs tabular-nums text-[var(--pq-text-faint)] sm:inline">
                                    {paper.year || ''}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ) : null}

                {statusMessage?.trim() ? (
                  <div className="mb-2 flex items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 py-1.5 text-pq-sm text-[var(--pq-text-muted)]">
                    <span className="min-w-0 flex-1 truncate">{statusMessage}</span>
                    {onDismissStatusMessage ? (
                      <button
                        type="button"
                        onClick={onDismissStatusMessage}
                        aria-label={l('关闭提示', 'Dismiss')}
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                      >
                        <X className="h-3 w-3" strokeWidth={1.8} />
                      </button>
                    ) : null}
                  </div>
                ) : null}

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    submitCurrentPrompt();
                  }}
                  className={
                    isFreshAgentSession
                      ? 'pq-chat-composer px-3.5 pb-2 pt-3'
                      : 'pq-chat-composer px-3 pb-2 pt-2.5'
                  }
                >
                  {metadataTask && <div className="rx-buddy-action" data-metadata-task role="status">
                    {selectedPaperIds.size ? l('用选中的文献生成建议 · 发送元数据，不带全文和对话历史', 'Suggestions use selected metadata only. No PDF text or history.')
                      : l('请先选择要整理的文献', 'Choose papers to organize first')}
                  </div>}
                  {localAction && <div className="rx-buddy-action" data-local-action role="status">
                    {!selectedPaperIds.size ? l('请先选择文献', 'Select papers first')
                      : action.kind === 'enqueue' ? l('加入稍后读', 'Add to reading list') : l('预览整理', 'Preview changes')}
                    {l(' · 本机操作，不调用模型', ' · Local, no model call')}
                  </div>}
                  <textarea
                    ref={composerTextareaRef}
                    value={composerInput.value}
                    onChange={composerInput.onChange}
                    onCompositionStart={composerInput.onCompositionStart}
                    onCompositionEnd={composerInput.onCompositionEnd}
                    onBlur={composerInput.onBlur}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey) {
                        if (isImeComposing(event) || composerInput.isComposingRef.current) {
                          return;
                        }

                        event.preventDefault();
                        submitCurrentPrompt();
                      }
                    }}
                    rows={1}
                    className={
                      isFreshAgentSession
                        ? 'block max-h-40 min-h-[46px] w-full resize-none border-0 bg-transparent px-0.5 py-0 text-pq-base leading-[1.5] text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]'
                        : 'block max-h-40 min-h-[28px] w-full resize-none border-0 bg-transparent px-0.5 py-0 text-pq-base leading-[1.5] text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]'
                    }
                    placeholder={l('输入任务或问题，Enter 发送...', 'Ask anything, Enter to send...')}
                  />
                  <div className="mt-1.5 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
                      <button
                        type="button"
                        onClick={onSelectImageAttachments}
                        title={l('添加图片', 'Add images')}
                        aria-label={l('添加图片', 'Add images')}
                        className={agentComposerIconButtonClass}
                      >
                        <ImagePlus className="h-[13px] w-[13px]" strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        onClick={onSelectFileAttachments}
                        title={l('添加文件', 'Add files')}
                        aria-label={l('添加文件', 'Add files')}
                        className={agentComposerIconButtonClass}
                      >
                        <Paperclip className="h-[13px] w-[13px]" strokeWidth={1.8} />
                      </button>
                      <button
                        type="button"
                        onClick={onCaptureScreenshot}
                        disabled={screenshotLoading}
                        title={screenshotLoading ? l('截图中...', 'Capturing...') : l('截图', 'Screenshot')}
                        aria-label={screenshotLoading ? l('截图中...', 'Capturing...') : l('截图', 'Screenshot')}
                        className={agentComposerIconButtonClass}
                      >
                        {screenshotLoading ? (
                          <Loader2 className="h-[13px] w-[13px] animate-spin" strokeWidth={1.8} />
                        ) : (
                          <Camera className="h-[13px] w-[13px]" strokeWidth={1.8} />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaperToolOpen((open) => !open)}
                        title={l('选择文献', 'Select papers')}
                        aria-label={l('选择文献', 'Select papers')}
                        className={[
                          'inline-flex h-6 shrink-0 items-center gap-1 rounded-[var(--pq-radius-sm)] px-1.5 text-pq-sm font-medium transition-colors',
                          selectedPaperIds.size > 0 || paperToolOpen
                            ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                            : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                        ].join(' ')}
                      >
                        <BookOpen className="h-[13px] w-[13px]" strokeWidth={1.8} />
                        {selectedPaperIds.size > 0
                          ? l(`${selectedPaperIds.size} 篇`, `${selectedPaperIds.size}`)
                          : l('文献', 'Papers')}
                      </button>
                      {selectedPaperIds.size > 0 && <button type="button" data-organize-selected
                        disabled={!scopeReady || activeSessionRunning || applyingPlan}
                        onClick={() => { setPaperToolOpen(false); onOrganizeSelected(); }}
                        className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] px-1.5 text-pq-sm font-medium text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                        title={l('给选中的文献加标签、归类或收藏', 'Tag, file or favorite selected papers')}>
                        <Tags size={13} />{l('整理', 'Organize')}
                      </button>}
                      <span aria-hidden="true" className="mx-1 h-3 w-px bg-[var(--pq-border)]" />
                      <ModelPresetPicker
                        l={l}
                        presets={agentModelPresets}
                        selectedPresetId={selectedAgentPresetId}
                        onChange={onAgentPresetChange}
                        title={l('选择 Agent 模型', 'Choose Agent model')}
                        ghost
                      />
                      {(() => {
                        const activePreset =
                          agentModelPresets.find((preset) => preset.id === selectedAgentPresetId) ??
                          agentModelPresets[0] ??
                          null;
                        const capability = resolveModelReasoningCapability(activePreset);
                        const options = getReasoningOptionsForCapability(capability);
                        if (options.length === 0) return null;
                        const effectiveValue = coerceReasoningEffortForCapability(
                          selectedAgentReasoningEffort,
                          capability,
                        );
                        return (
                          <AgentReasoningPicker
                            l={l}
                            options={options}
                            value={effectiveValue}
                            onChange={onAgentReasoningEffortChange}
                            title={capability.mode === 'toggle' ? l('思考模式', 'Thinking mode') : l('思考强度', 'Reasoning effort')}
                          />
                        );
                      })()}
                    </div>

                    {activeSessionRunning && onStopAgent ? (
                      <button
                        type="button"
                        onClick={onStopAgent}
                        title={l('停止生成', 'Stop generating')}
                        aria-label={l('停止生成', 'Stop generating')}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-danger-button-bg)] text-[var(--pq-danger-button-text)] transition-colors hover:bg-[var(--pq-danger-button-bg-hover)]"
                      >
                        <Square className="h-2.5 w-2.5 fill-current" />
                      </button>
                    ) : (
                      <button
                        type="submit"
                        disabled={!canSubmitPrompt}
                        title={l('发送', 'Send')}
                        aria-label={l('发送', 'Send')}
                        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:bg-[var(--pq-surface-3)] disabled:text-[var(--pq-text-faint)]"
                      >
                        {activeSessionRunning ? (
                          <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2.2} />
                        ) : (
                          <ArrowUp className="h-3 w-3" strokeWidth={2.2} />
                        )}
                      </button>
                    )}
                  </div>
                </form>

                {isFreshAgentSession && promptSuggestions.length > 0 ? (
                  <div className="mt-2.5 flex flex-wrap justify-center gap-1.5">
                    {promptSuggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        onClick={() => {
                          onComposerChange(suggestion);
                          setStatusMessage(
                            l(
                              '已填入示例指令，可直接发送或继续编辑。',
                              'Example instruction inserted. Send it directly or keep editing.',
                            ),
                          );
                        }}
                        className="rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 py-0.5 text-pq-sm text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          {historyDrawerOverlay ? (
            <div
              className="absolute inset-0 z-40 flex bg-black/25"
              onClick={() => onHistorySidebarCollapsedChange(true)}
            >
              <div
                className="flex h-full w-[min(248px,82%)] flex-col overflow-hidden border-r border-[var(--pq-border)] bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)]"
                onClick={(event) => event.stopPropagation()}
              >
                <div className="px-2.5 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="truncate px-1 text-pq-sm font-medium text-[var(--pq-text-muted)]">
                      {l('对话', 'Chats')}
                    </div>
                    <button
                      type="button"
                      onClick={() => onHistorySidebarCollapsedChange(true)}
                      className={agentHistoryIconButtonClass}
                      title={l('折叠', 'Collapse')}
                    >
                      <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleNewAgentSession();
                      onHistorySidebarCollapsedChange(true);
                    }}
                    className="mt-1.5 flex h-8 w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2 text-left text-pq-base font-medium text-[var(--pq-text)] transition-colors hover:bg-[var(--pq-hover)]"
                  >
                    <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-muted)]" strokeWidth={2} />
                    <span className="truncate">{l('新对话', 'New Chat')}</span>
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto px-2 py-1">
                  <div className="space-y-0.5">
                    {sortedHistorySessions.map((session) => (
                      <button
                        key={session.id}
                        type="button"
                        onClick={() => {
                          handleOpenHistorySession(session);
                          onHistorySidebarCollapsedChange(true);
                        }}
                        onContextMenu={(event) => openSessionContextMenu(event, session.id)}
                        className={[
                          'block h-8 w-full truncate rounded-[var(--pq-radius-sm)] px-2 text-left text-pq-base transition-colors',
                          session.id === activeSessionId
                            ? 'bg-[var(--pq-surface-3)] font-medium text-[var(--pq-text)]'
                            : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                        ].join(' ')}
                        title={session.title}
                      >
                        {session.title}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ) : null}

        </main>
      </div>
      {typeof document !== 'undefined' && capabilitiesOpen
        ? createPortal(
            <div
              className="pq-fade-in fixed inset-0 z-[9998] flex items-center justify-center bg-black/30 px-4 py-6"
              onMouseDown={() => setCapabilitiesOpen(false)}
            >
              <div
                onMouseDown={(event) => event.stopPropagation()}
                className="pq-dialog-in w-[min(460px,calc(100vw-32px))] overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
              >
                <div className="flex h-10 items-center justify-between border-b border-[var(--pq-border-subtle)] px-4">
                  <span className="text-pq-base font-semibold">
                    {l('Buddy 可接入的 ReadEx 原生能力', 'ReadEx Native Capabilities')}
                  </span>
                  <button
                    type="button"
                    onClick={() => setCapabilitiesOpen(false)}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                    aria-label={l('关闭', 'Close')}
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </div>
                <div className="divide-y divide-[var(--pq-border-subtle)] px-4 py-1 text-pq-base">
                  {[
                    [l('文件夹分类与清理', 'Folders & cleanup'), l('按 3–7 个研究方向新建或复用两级文件夹归类，也可删除旧/空分类。', 'Create or reuse 2-level topic folders and delete empty/old ones.')],
                    [l('标签生成与清洗', 'Tags & cleanup'), l('批量生成学术标签，合并同义词与重复标签。', 'Batch-generate academic tags and merge duplicates.')],
                    [l('元数据与重命名', 'Metadata & rename'), l('补全作者、年份、会议、DOI，或按规则批量重命名标题。', 'Complete metadata or batch-rename paper titles.')],
                    [l('Markdown + LaTeX 笔记', 'Markdown + LaTeX Notes'), l('直接让 Agent 写推导/综述/对比，点回复下「存为笔记」即导入笔记并带 AI 图标。', 'Ask Agent to write notes with formulas, then click Save as Note.')],
                    [l('文献检索与阅读推荐', 'Retrieval & recommendations'), l('总结当前文库、对比方法、规划阅读顺序；未勾选范围默认全库。', 'Summarize, compare methods, and recommend reading order across the library.')],
                    [l('确认后写入', 'Approval before writes'), l('涉及文库修改的操作均先生成可勾选预览，不会擅自改动本地数据。', 'Library mutations always show a reviewable checklist first.')],
                  ].map(([title, desc]) => (
                    <div key={title} className="py-2.5">
                      <div className="font-medium text-[var(--pq-text)]">{title}</div>
                      <div className="mt-0.5 text-pq-sm leading-5 text-[var(--pq-text-muted)]">{desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
      {sessionContextMenu ? (
        <FloatingMenuSurface
          x={sessionContextMenu.x}
          y={sessionContextMenu.y}
          onClose={() => setSessionContextMenu(null)}
          className="pq-popover-in min-w-[132px] rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-1 shadow-[var(--pq-shadow-dialog)]"
        >
          <button
            type="button"
            onClick={() => {
              handleDeleteHistorySession(sessionContextMenu.sessionId);
              setSessionContextMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2 py-1.5 text-left text-pq-sm text-[var(--pq-danger)] transition-colors hover:bg-[var(--pq-error-bg)]"
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
            <span>{l('删除对话', 'Delete chat')}</span>
          </button>
        </FloatingMenuSurface>
      ) : null}
    </div>
  );
}
