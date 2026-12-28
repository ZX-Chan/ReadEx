import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  BookOpen,
  ChevronDown,
  Check,
  Clipboard,
  FilePlus2,
  ImagePlus,
  Loader2,
  Paperclip,
  PlayCircle,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { createNote } from '../../services/notes';
import type { LibraryAgentPlan, LibraryAgentRagCitation } from '../../services/libraryAgent';
import type { LiteraturePaper } from '../../types/library';
import type { AgentReasoningDisplayMode, UiLanguage } from '../../types/reader';
import type { AgentChatMessage, AgentToolCallView } from './AgentWorkspace.types';
import AgentMarkdown from './AgentMarkdown';
import { PlanDiffCard, ToolCallCard, TraceTimeline } from './AgentExecutionCards';
import { formatFileSize } from '../../utils/files';

const agentPlanPrimaryActionClass =
  'pq-button-primary h-8 px-3 text-pq-sm disabled:opacity-50';
const agentPlanSecondaryActionClass =
  'inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-pq-sm font-medium text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)] disabled:cursor-not-allowed disabled:opacity-50';

function PaperSelectionRequestCard({
  activeSessionRunning,
  formatPaperMeta,
  l,
  loading,
  locale,
  message,
  onContinueWithSelectedPapers,
  papers,
}: {
  activeSessionRunning: boolean;
  formatPaperMeta: (paper: LiteraturePaper, locale: UiLanguage) => string;
  l: (zh: string, en: string) => string;
  loading: boolean;
  locale: UiLanguage;
  message: AgentChatMessage;
  onContinueWithSelectedPapers: (instruction: string, paperIds: string[]) => void;
  papers: LiteraturePaper[];
}) {
  const request = message.paperSelectionRequest;
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [localSelectedPaperIds, setLocalSelectedPaperIds] = useState<Set<string>>(() => new Set());
  const visiblePapers = useMemo(() => {
    const normalizedQuery = localSearchQuery.trim().toLocaleLowerCase();

    if (!normalizedQuery) {
      return papers;
    }

    return papers.filter((paper) =>
      [
        paper.title,
        paper.year,
        paper.publication,
        paper.doi,
        paper.url,
        paper.abstractText,
        paper.authors.map((author) => author.name).join(' '),
        paper.keywords.join(' '),
        paper.tags.map((tag) => tag.name).join(' '),
      ]
        .filter(Boolean)
        .join('\n')
        .toLocaleLowerCase()
        .includes(normalizedQuery),
    );
  }, [localSearchQuery, papers]);

  if (!request) {
    return null;
  }

  const toggleLocalPaper = (paperId: string) => {
    setLocalSelectedPaperIds((current) => {
      const next = new Set(current);

      if (next.has(paperId)) {
        next.delete(paperId);
      } else {
        next.add(paperId);
      }

      return next;
    });
  };

  return (
    <div className="mt-4 overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--pq-border-subtle)] px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--pq-text)]">
            <BookOpen className="h-4 w-4 text-[var(--pq-accent)]" strokeWidth={1.9} />
            {l('选择要提供给模型的论文', 'Choose papers for the model')}
            <span className="rounded-full bg-[var(--pq-accent-soft)] px-2.5 py-0.5 text-pq-xs font-semibold text-[var(--pq-accent)]">
              {request.mode === 'pdf-text' ? 'PDF text' : 'Summary'}
            </span>
          </div>
          <div className="mt-1 max-w-2xl text-xs leading-5 text-[var(--pq-text-muted)]">
            {request.reason}
          </div>
        </div>
        <div className="text-xs font-semibold text-[var(--pq-text-faint)]">
          {localSelectedPaperIds.size}/{papers.length}
        </div>
      </div>

      <div className="p-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label className="pq-input flex min-w-[220px] flex-1 items-center gap-2 px-3 py-2 text-sm text-[var(--pq-text-muted)]">
            <Search className="h-4 w-4 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={2} />
            <input
              value={localSearchQuery}
              onChange={(event) => setLocalSearchQuery(event.target.value)}
              placeholder={l('搜索标题、作者、年份、标签...', 'Search title, author, year, tags...')}
              className="min-w-0 flex-1 bg-transparent text-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
            />
          </label>
          <button
            type="button"
            onClick={() => setLocalSelectedPaperIds(new Set(visiblePapers.map((paper) => paper.id)))}
            disabled={activeSessionRunning || visiblePapers.length === 0}
            className="pq-button px-3 py-2 text-xs disabled:opacity-50"
          >
            {l('选择当前结果', 'Select Results')}
          </button>
          <button
            type="button"
            onClick={() => setLocalSelectedPaperIds(new Set())}
            disabled={activeSessionRunning || localSelectedPaperIds.size === 0}
            className="pq-button px-3 py-2 text-xs disabled:opacity-50"
          >
            {l('清空', 'Clear')}
          </button>
        </div>

        <div
          data-wheel-scroll-target
          className="max-h-72 overflow-y-auto overscroll-y-contain rounded-[var(--pq-radius-md)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface)]"
        >
          {loading ? (
            <div className="flex h-32 items-center justify-center text-sm text-[var(--pq-text-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" strokeWidth={2} />
              {l('正在加载文库...', 'Loading library...')}
            </div>
          ) : papers.length === 0 ? (
            <div className="p-4 text-sm leading-6 text-[var(--pq-text-muted)]">
              {l('当前文库为空。先导入 PDF 后，再把论文提供给 Agent。', 'The library is empty. Import PDFs before providing papers to the Agent.')}
            </div>
          ) : visiblePapers.length === 0 ? (
            <div className="p-4 text-sm leading-6 text-[var(--pq-text-muted)]">
              {l('没有匹配的论文。换一个关键词再试。', 'No matching papers. Try another keyword.')}
            </div>
          ) : (
            <div className="divide-y divide-[var(--pq-border-subtle)]">
              {visiblePapers.map((paper) => {
                const selected = localSelectedPaperIds.has(paper.id);

                return (
                  <button
                    key={paper.id}
                    type="button"
                    onClick={() => toggleLocalPaper(paper.id)}
                    disabled={activeSessionRunning}
                    className={[
                      'flex w-full items-center gap-3 px-3 py-2.5 text-left transition disabled:opacity-60',
                      selected ? 'bg-[var(--pq-accent-soft)]' : 'hover:bg-[var(--pq-surface-2)]',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'flex h-4 w-4 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] border',
                        selected
                          ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                          : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-transparent',
                      ].join(' ')}
                    >
                      <Check className="h-3 w-3" strokeWidth={2.5} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-[var(--pq-text)]">
                        {paper.title}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-[var(--pq-text-muted)]">
                        {formatPaperMeta(paper, locale) || l('暂无元数据', 'No metadata')}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-[var(--pq-text-faint)]">
            {l('选中后会继续同一条任务，不会立即修改本地文库。', 'After selection, the same task continues. Local library writes still require approval.')}
          </div>
          <button
            type="button"
            onClick={() => onContinueWithSelectedPapers(request.instruction, [...localSelectedPaperIds])}
            disabled={activeSessionRunning || localSelectedPaperIds.size === 0}
            className="pq-button-primary px-4 py-2 text-sm disabled:opacity-50"
          >
            <PlayCircle className="h-4 w-4" />
            {l('继续', 'Continue')}
          </button>
        </div>
      </div>
    </div>
  );
}

function buildReasoningTail(thinking: string): string {
  const cleaned = thinking
    .replace(/\r/g, '')
    .replace(/^[#>*\-\d.]+\s+/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  if (!cleaned) {
    return '';
  }
  return cleaned.length > 480 ? cleaned.slice(-480) : cleaned;
}

function AgentRagCitationChips({
  citations,
  l,
  onOpenCitation,
}: {
  citations?: LibraryAgentRagCitation[];
  l: (zh: string, en: string) => string;
  onOpenCitation?: (citation: LibraryAgentRagCitation) => void;
}) {
  if (!citations?.length) {
    return null;
  }

  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {citations.map((citation) => {
        const pageLabel =
          citation.pageIndex !== null && citation.pageIndex !== undefined
            ? l(`第 ${citation.pageIndex + 1} 页`, `p.${citation.pageIndex + 1}`)
            : citation.sourceType;

        return (
          <button
            key={`${citation.paperId}:${citation.id}`}
            type="button"
            onClick={() => onOpenCitation?.(citation)}
            disabled={!onOpenCitation}
            className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-accent-border)] hover:bg-[var(--pq-accent-soft)] hover:text-[var(--pq-accent)] disabled:cursor-not-allowed disabled:opacity-60"
            title={citation.previewText || citation.paperTitle}
          >
            <span className="font-semibold text-[var(--pq-accent)]">[{citation.label}]</span>
            <span className="max-w-[200px] truncate">{citation.paperTitle}</span>
            <span className="text-[var(--pq-text-faint)]">{pageLabel}</span>
          </button>
        );
      })}
    </div>
  );
}

export function UserMessageCard({ message }: { message: AgentChatMessage }) {
  return (
    <article className="pq-msg-in flex justify-end">
      <div className="max-w-[min(82%,580px)] rounded-[var(--pq-radius-lg)] bg-[var(--pq-surface-2)] px-3.5 py-2 text-pq-base leading-[1.6] text-[var(--pq-text)]">
        <div className="whitespace-pre-wrap break-words">{message.content}</div>
        {message.attachments && message.attachments.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {message.attachments.map((attachment) => {
              const AttachmentIcon =
                attachment.kind === 'image'
                  ? ImagePlus
                  : attachment.kind === 'screenshot'
                    ? Camera
                    : Paperclip;

              return (
                <span
                  key={attachment.id}
                  className="inline-flex items-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 py-0.5 text-pq-xs text-[var(--pq-text-muted)]"
                >
                  <AttachmentIcon className="h-3 w-3" strokeWidth={1.8} />
                  <span className="max-w-[160px] truncate">{attachment.name}</span>
                  <span className="opacity-70">{formatFileSize(attachment.size)}</span>
                </span>
              );
            })}
          </div>
        ) : null}
        {message.meta ? (
          <div className="mt-1 text-pq-xs text-[var(--pq-text-faint)]">{message.meta}</div>
        ) : null}
      </div>
    </article>
  );
}

function deriveNoteTitleFromMarkdown(content: string): string {
  const heading = content.match(/^#{1,3}\s+(.+?)\s*$/m)?.[1];
  const raw = heading || content.split(/\r?\n+/).find((line) => line.trim().length > 0) || 'AI 笔记';
  const cleaned = raw
    .replace(/[`*_~>#]/g, '')
    .replace(/\$\$?[^$]+\$\$?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return 'AI 笔记';
  return cleaned.length > 36 ? `${cleaned.slice(0, 36).trim()}…` : cleaned;
}

export function AssistantMessageCard({
  activeSessionRunning,
  approvedItemIds,
  applyingPlan,
  composerValue,
  expandedStepKeys,
  expandedToolIds,
  formatPaperMeta,
  handleAgentChoice,
  handleModifyPreviousParameters,
  handleRetryAgent,
  isActivePlan,
  l,
  lastInstruction,
  loading,
  locale,
  localizedToolLabel,
  message,
  onApplyPlan,
  onCancelPlan,
  onCopyToolParameters,
  onContinueWithSelectedPapers,
  onOpenRagCitation,
  onInspectPlanItem,
  onTogglePlanItem,
  onToggleStep,
  onToggleTool,
  papers,
  reasoningDisplay = 'summary',
  setStatusMessage,
}: {
  activeSessionRunning: boolean;
  approvedItemIds: Set<string>;
  applyingPlan: boolean;
  composerValue: string;
  expandedStepKeys: Set<string>;
  expandedToolIds: Set<string>;
  formatPaperMeta: (paper: LiteraturePaper, locale: UiLanguage) => string;
  handleAgentChoice: (instruction: string, paperScopeIds?: string[]) => void;
  handleModifyPreviousParameters: () => void;
  handleRetryAgent: (instruction: string) => void;
  isActivePlan: boolean;
  l: (zh: string, en: string) => string;
  lastInstruction: string;
  loading: boolean;
  locale: UiLanguage;
  localizedToolLabel: (tool: LibraryAgentPlan['tool']) => string;
  message: AgentChatMessage;
  onApplyPlan: (options?: { applyCategories?: boolean; applyTags?: boolean }) => void;
  onCancelPlan: () => void;
  onCopyToolParameters: (toolCall: AgentToolCallView) => void;
  onContinueWithSelectedPapers: (instruction: string, paperIds: string[]) => void;
  onOpenRagCitation?: (citation: LibraryAgentRagCitation) => void;
  onInspectPlanItem: (itemId: string, paperTitle: string) => void;
  onTogglePlanItem: (itemId: string) => void;
  onToggleStep: (stepKey: string) => void;
  onToggleTool: (toolCallId: string) => void;
  papers: LiteraturePaper[];
  reasoningDisplay?: AgentReasoningDisplayMode;
  setStatusMessage: (message: string) => void;
}) {
  const messagePlan = message.plan;
  const toolCall = message.toolCall;
  const [applyCategoriesChecked, setApplyCategoriesChecked] = useState(true);
  const [applyTagsChecked, setApplyTagsChecked] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [savedNoteOk, setSavedNoteOk] = useState(false);
  const isWelcomeMessage = Boolean(message.trace?.some((step) => step.id === 'welcome-intent'));
  const nonWelcomeTrace = useMemo(
    () => (isWelcomeMessage ? [] : message.trace ?? []),
    [isWelcomeMessage, message.trace],
  );
  const hasTraceError = nonWelcomeTrace.some((step) => step.status === 'error');
  const thinkingText = (message.thinking ?? '').trim();
  const hasActivity = Boolean(thinkingText || nonWelcomeTrace.length > 0 || toolCall);
  const defaultExpanded = hasTraceError || reasoningDisplay === 'expanded';
  const [detailsExpanded, setDetailsExpanded] = useState(defaultExpanded);
  const reasoningTailRef = useRef<HTMLDivElement | null>(null);
  const isReplyingState =
    activeSessionRunning &&
    (message.meta === '执行中' ||
      message.meta === 'Running' ||
      message.meta === 'streaming / Running' ||
      Boolean(message.meta && /streaming/i.test(message.meta)));

  useEffect(() => {
    setDetailsExpanded(hasTraceError || reasoningDisplay === 'expanded');
  }, [hasTraceError, reasoningDisplay]);

  const reasoningPreview = useMemo(() => {
    if (thinkingText) {
      return buildReasoningTail(thinkingText);
    }
    const lastStep = [...nonWelcomeTrace].reverse().find((step) => step.summary?.trim());
    return lastStep?.summary?.trim() ?? '';
  }, [nonWelcomeTrace, thinkingText]);

  useEffect(() => {
    const el = reasoningTailRef.current;
    if (!el || detailsExpanded) return;
    el.scrollTop = el.scrollHeight;
  }, [detailsExpanded, reasoningPreview]);

  const activityHeaderLabel = useMemo(() => {
    if (hasTraceError) {
      return l('执行出错', 'Error');
    }
    if (thinkingText && nonWelcomeTrace.length > 0) {
      return l('思考与执行', 'Thought & steps');
    }
    if (thinkingText) {
      return l('思考过程', 'Thought');
    }
    return l('执行过程', 'Steps');
  }, [hasTraceError, l, nonWelcomeTrace.length, thinkingText]);
  const organizePlan = messagePlan?.tool === 'classify' || messagePlan?.tool === 'smart-tags';
  const hasCategoryChanges = Boolean(messagePlan?.items.some((item) => Boolean(item.targetCategoryName)));
  const hasDeleteChanges = Boolean(messagePlan?.items.some((item) => item.tool === 'delete-category' || Boolean(item.deleteCategoryId || item.deleteCategoryName)));
  const checkedDeleteCount = isActivePlan && messagePlan
    ? messagePlan.items.filter(
        (item) =>
          approvedItemIds.has(item.id) &&
          (item.tool === 'delete-category' || Boolean(item.deleteCategoryId || item.deleteCategoryName)),
      ).length
    : 0;
  const hasTagChanges = Boolean(messagePlan?.items.some((item) => Boolean(item.updateRequest?.tags?.length)));
  const folderSummary = useMemo(() => {
    if (!messagePlan) return { add: [] as Array<[string, number]>, del: [] as string[] };
    const addCounts = new Map<string, number>();
    const delNames = new Set<string>();
    for (const item of messagePlan.items) {
      if (item.tool === 'delete-category' || item.deleteCategoryId || item.deleteCategoryName) {
        delNames.add(item.paperTitle || item.deleteCategoryName || item.deleteCategoryId || '');
      } else if (item.targetCategoryName) {
        const key = item.targetCategoryParentName
          ? `${item.targetCategoryParentName} / ${item.targetCategoryName}`
          : item.targetCategoryName;
        addCounts.set(key, (addCounts.get(key) ?? 0) + 1);
      }
    }
    return {
      add: Array.from(addCounts.entries()).sort((a, b) => b[1] - a[1]),
      del: Array.from(delNames),
    };
  }, [messagePlan]);

  return (
    <article className="pq-msg-in min-w-0">
      <div className="min-w-0 space-y-2.5">
        {hasActivity ? (
          <div className="min-w-0">
            <button
              type="button"
              onClick={() => setDetailsExpanded((prev) => !prev)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--pq-radius-sm)] py-0.5 text-pq-sm text-[var(--pq-text-faint)] transition-colors hover:text-[var(--pq-text)]"
            >
              <ChevronDown
                className={`h-3 w-3 shrink-0 transition-transform duration-150 ${detailsExpanded ? '' : '-rotate-90'}`}
                strokeWidth={2}
              />
              <span
                className={
                  hasTraceError
                    ? 'font-medium text-[var(--pq-danger)]'
                    : isReplyingState && thinkingText
                      ? 'pq-shimmer-text font-medium'
                      : 'font-medium'
                }
              >
                {activityHeaderLabel}
              </span>
              {nonWelcomeTrace.length > 0 ? (
                <span className="tabular-nums opacity-80">
                  · {nonWelcomeTrace.length} {l('步', 'steps')}
                </span>
              ) : null}
              {message.meta ? (
                <span className="truncate tabular-nums opacity-70">· {message.meta}</span>
              ) : null}
            </button>

            {!detailsExpanded && reasoningDisplay === 'summary' && reasoningPreview ? (
              <button
                type="button"
                onClick={() => setDetailsExpanded(true)}
                className="mt-1 block w-full rounded-r-[5px] border-l-2 border-[var(--pq-border)] bg-transparent py-0.5 pl-2.5 pr-1 text-left text-pq-sm leading-[1.55] text-[var(--pq-text-faint)] outline-none transition-colors hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text-muted)]"
              >
                <div
                  ref={reasoningTailRef}
                  className="max-h-[3.15em] overflow-hidden whitespace-pre-wrap break-words"
                  style={
                    reasoningPreview.length > 90
                      ? {
                          maskImage: 'linear-gradient(to bottom, transparent 0%, black 34%, black 100%)',
                          WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 34%, black 100%)',
                        }
                      : undefined
                  }
                >
                  {reasoningPreview}
                </div>
              </button>
            ) : null}

            {detailsExpanded ? (
              <div className="mt-1.5 space-y-2.5 border-l-2 border-[var(--pq-border)] pl-3">
                {thinkingText ? (
                  <div className="whitespace-pre-wrap text-pq-base leading-[1.6] text-[var(--pq-text-muted)]">
                    {thinkingText}
                  </div>
                ) : null}
                {nonWelcomeTrace.length > 0 ? (
                  <TraceTimeline
                    steps={nonWelcomeTrace}
                    traceKey={message.id}
                    expandedStepKeys={expandedStepKeys}
                    onToggleStep={onToggleStep}
                  />
                ) : null}
                {toolCall ? (
                  <ToolCallCard
                    toolCall={toolCall}
                    expanded={expandedToolIds.has(toolCall.id)}
                    onToggle={() => onToggleTool(toolCall.id)}
                    onCopyParameters={() => onCopyToolParameters(toolCall)}
                    onRetry={() => handleRetryAgent(lastInstruction || composerValue)}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="min-w-0">
          {(() => {
            const isPlaceholderContent =
              message.content.trim() === 'Agent 正在回复...' ||
              message.content.trim() === 'Agent is replying...' ||
              message.content.trim() === '正在回复...';
            if (isReplyingState && isPlaceholderContent) {
              return (
                <div className="inline-flex items-center gap-2 py-0.5 text-pq-base font-medium leading-[1.6]">
                  <span className="pq-status-dot shrink-0" />
                  <span className="pq-shimmer-text">{l('思考中…', 'Thinking…')}</span>
                </div>
              );
            }
            return (
              <>
                <div className="text-pq-base leading-[1.68] text-[var(--pq-text)]">
                  <AgentMarkdown
                    content={message.content}
                    citations={message.ragCitations}
                    onCitationClick={onOpenRagCitation}
                  />
                </div>
                {isReplyingState ? (
                  <div className="mt-1.5 inline-flex items-center gap-2 text-pq-sm font-medium text-[var(--pq-text-faint)]">
                    <span className="pq-shimmer-text">{l('Writing…', 'Writing…')}</span>
                    <span className="pq-thinking-dots inline-flex items-center gap-[3px]">
                      <span />
                      <span />
                      <span />
                    </span>
                  </div>
                ) : null}
              </>
            );
          })()}
          <AgentRagCitationChips
            citations={message.ragCitations}
            l={l}
            onOpenCitation={onOpenRagCitation}
          />
          {message.choices && message.choices.length > 0 ? (
            <div className="mt-3 grid gap-1.5">
              {message.choices.map((choice) => (
                <button
                  key={choice.id}
                  type="button"
                  onClick={() => handleAgentChoice(choice.instruction, message.paperScopeIds)}
                  disabled={activeSessionRunning}
                  className="group rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 py-2 text-left transition-colors hover:border-[var(--pq-accent-border)] hover:bg-[var(--pq-accent-soft)] disabled:opacity-60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-pq-base font-medium text-[var(--pq-text)] group-hover:text-[var(--pq-accent)]">
                      {choice.label}
                    </span>
                    <PlayCircle className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)] group-hover:text-[var(--pq-accent)]" />
                  </div>
                  {choice.description ? (
                    <div className="mt-0.5 text-pq-sm text-[var(--pq-text-muted)]">
                      {choice.description}
                    </div>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {message.paperSelectionRequest ? (
          <PaperSelectionRequestCard
            activeSessionRunning={activeSessionRunning}
            formatPaperMeta={formatPaperMeta}
            l={l}
            loading={loading}
            locale={locale}
            message={message}
            onContinueWithSelectedPapers={onContinueWithSelectedPapers}
            papers={papers}
          />
        ) : null}

        {messagePlan && messagePlan.items.length > 0 ? (
          <div className="mt-4 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-3.5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-pq-base font-semibold text-[var(--pq-text)]">
                  {l('变更预览', 'Proposed Changes')}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-pq-sm text-[var(--pq-text-muted)]">
                {hasCategoryChanges ? (
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={applyCategoriesChecked}
                      onChange={(event) => setApplyCategoriesChecked(event.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--pq-accent)]"
                    />
                    <span>{l('应用分类', 'Categories')}</span>
                  </label>
                ) : null}
                {hasTagChanges ? (
                  <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={applyTagsChecked}
                      onChange={(event) => setApplyTagsChecked(event.target.checked)}
                      className="h-3.5 w-3.5 accent-[var(--pq-accent)]"
                    />
                    <span>{l('附带标签', 'Tags')}</span>
                  </label>
                ) : null}
                <span className="tabular-nums text-[var(--pq-text-faint)]">
                  {messagePlan.items.length} {l('项', 'items')}
                </span>
              </div>
            </div>
            {folderSummary.add.length > 0 || folderSummary.del.length > 0 ? (
              <div className="mb-2.5 flex flex-wrap items-center gap-1.5 text-pq-sm">
                {folderSummary.add.map(([name, count]) => (
                  <span
                    key={`add-${name}`}
                    className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-1.5 py-0.5 text-[var(--pq-accent)]"
                  >
                    + {name} ({count})
                  </span>
                ))}
                {folderSummary.del.map((name) => (
                  <span
                    key={`del-${name}`}
                    className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] px-1.5 py-0.5 text-[var(--pq-danger)]"
                  >
                    − {name}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="grid max-h-[380px] gap-2 overflow-y-auto pr-1 xl:grid-cols-2">
              {messagePlan.items.map((item) => (
                <PlanDiffCard
                  key={item.id}
                  item={item}
                  approved={isActivePlan && approvedItemIds.has(item.id)}
                  onToggle={() => {
                    if (isActivePlan) {
                      onTogglePlanItem(item.id);
                    } else {
                      setStatusMessage(
                        l(
                          '这是历史计划，只能查看，不能修改审批状态。',
                          'This is a historical plan. You can view it, but cannot change its approval state.',
                        ),
                      );
                    }
                  }}
                  onInspect={() => onInspectPlanItem(item.id, item.paperTitle)}
                />
              ))}
            </div>
          </div>
        ) : null}

        {messagePlan ? (
          <div className="mt-3 space-y-2">
            {checkedDeleteCount > 0 ? (
              <div className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] px-2.5 py-1.5 text-pq-xs text-[var(--pq-error)]">
                {l(
                  `已勾选 ${checkedDeleteCount} 项删除分类操作，应用前将再次确认。`,
                  `${checkedDeleteCount} category deletion(s) checked; you will be asked to confirm before applying.`,
                )}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onApplyPlan({
                    applyCategories: hasCategoryChanges ? applyCategoriesChecked : false,
                    applyTags: hasTagChanges ? applyTagsChecked : false,
                  })
                }
                disabled={
                  applyingPlan ||
                  activeSessionRunning ||
                  !isActivePlan ||
                  approvedItemIds.size === 0 ||
                  (!hasDeleteChanges && (hasCategoryChanges || hasTagChanges) && !(hasCategoryChanges && applyCategoriesChecked) && !(hasTagChanges && applyTagsChecked))
                }
                className={agentPlanPrimaryActionClass}
              >
                <PlayCircle className="h-4 w-4" />
                {isActivePlan && organizePlan
                  ? l('核对变更 (' + approvedItemIds.size + ')', 'Review changes (' + approvedItemIds.size + ')')
                  : isActivePlan
                  ? l(
                      `应用到文库 (${approvedItemIds.size}/${messagePlan.items.length})`,
                      `Apply to Library (${approvedItemIds.size}/${messagePlan.items.length})`,
                    )
                  : l('历史计划', 'Historical Plan')}
              </button>
            <button
              type="button"
              onClick={handleModifyPreviousParameters}
              className={agentPlanSecondaryActionClass}
            >
              <Clipboard className="h-4 w-4" />
              {l('修改参数', 'Modify Parameters')}
            </button>
            <button
              type="button"
              onClick={onCancelPlan}
              disabled={applyingPlan || activeSessionRunning || !isActivePlan}
              className={agentPlanSecondaryActionClass}
            >
              <X className="h-4 w-4" />
              {l('取消', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={() => handleRetryAgent(lastInstruction)}
              disabled={!lastInstruction || applyingPlan || activeSessionRunning}
              className={agentPlanSecondaryActionClass}
            >
              <RotateCcw className="h-4 w-4" />
              {l('重新生成', 'Regenerate')}
            </button>
            </div>
          </div>
        ) : null}

        {!isWelcomeMessage && !activeSessionRunning && message.content.trim().length > 16 ? (
          <div className="pt-0.5">
            <button
              type="button"
              disabled={savingNote || savedNoteOk}
              onClick={() => {
                if (savingNote || savedNoteOk) return;
                setSavingNote(true);
                const scopedIds = [...new Set((message.paperScopeIds ?? []).filter(Boolean))];
                const firstPaperId = scopedIds[0] || 'global';
                const noteTitle = deriveNoteTitleFromMarkdown(message.content);
                void createNote({
                  paperId: firstPaperId,
                  linkedPaperId: scopedIds[0] || null,
                  linkedPaperIds: scopedIds,
                  type: 'ai-chat',
                  title: noteTitle,
                  content: message.content,
                  contentText: message.content,
                  contentJson: null,
                  tags: ['AI笔记'],
                })
                  .then(() => {
                    setSavedNoteOk(true);
                    setStatusMessage(l(`已存为笔记：${noteTitle}`, `Saved note: ${noteTitle}`));
                  })
                  .catch((err) => {
                    setStatusMessage(err instanceof Error ? err.message : l('保存笔记失败', 'Failed to save note'));
                  })
                  .finally(() => setSavingNote(false));
              }}
              className="inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] px-1.5 py-0.5 text-pq-xs text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-75"
            >
              {savingNote ? (
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
              ) : savedNoteOk ? (
                <Check className="h-3 w-3 text-[var(--pq-accent)]" strokeWidth={2.2} />
              ) : (
                <FilePlus2 className="h-3 w-3" strokeWidth={1.8} />
              )}
              <span>
                {savedNoteOk ? l('已存为笔记', 'Saved to Notes') : l('存为笔记', 'Save as Note')}
              </span>
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}
