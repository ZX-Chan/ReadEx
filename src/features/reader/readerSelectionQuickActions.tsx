import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { findTermOccurrences, type BuddyIndex } from './buddyIndex';
import { createPortal } from 'react-dom';
import { BookA, Image as ImageIcon, MoreHorizontal, X } from 'lucide-react';
import { inlineAcronyms, matchAcronym, paperAcronyms, type PaperAcronym } from './paperAcronyms';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { ClientAnchorRect, SelectedExcerpt } from '../../types/reader';
import { MarkdownPreview } from './assistantSidebarPrimitives';
import { HIGHLIGHT_PENS, readPenNames } from './selectionPens';

function clampSelectionPopoverPosition(value: number, min: number, max: number) {
  if (max < min) {
    return min;
  }

  return Math.min(max, Math.max(min, value));
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizeAnchorRect(rect: ClientAnchorRect | undefined): ClientAnchorRect | undefined {
  if (
    !rect ||
    !isFiniteNumber(rect.left) ||
    !isFiniteNumber(rect.top) ||
    !isFiniteNumber(rect.width) ||
    !isFiniteNumber(rect.height)
  ) {
    return undefined;
  }

  return rect;
}

const POPOVER_VIEWPORT_MARGIN = 16;
const POPOVER_ANCHOR_GAP = 12;
const FALLBACK_POPOVER_WIDTH = 460;
const FALLBACK_POPOVER_HEIGHT = 320;

function getRectOverlapArea(
  left: number,
  top: number,
  width: number,
  height: number,
  anchorRect: ClientAnchorRect,
) {
  const overlapWidth = Math.max(
    0,
    Math.min(left + width, anchorRect.left + anchorRect.width) - Math.max(left, anchorRect.left),
  );
  const overlapHeight = Math.max(
    0,
    Math.min(top + height, anchorRect.top + anchorRect.height) - Math.max(top, anchorRect.top),
  );

  return overlapWidth * overlapHeight;
}

function resolveAnchorRectPopoverPosition({
  anchorRect,
  panelWidth,
  panelHeight,
  viewportWidth,
  viewportHeight,
}: {
  anchorRect: ClientAnchorRect;
  panelWidth: number;
  panelHeight: number;
  viewportWidth: number;
  viewportHeight: number;
}) {
  const viewportMinLeft = POPOVER_VIEWPORT_MARGIN;
  const viewportMinTop = POPOVER_VIEWPORT_MARGIN;
  const viewportMaxLeft = viewportWidth - POPOVER_VIEWPORT_MARGIN - panelWidth;
  const viewportMaxTop = viewportHeight - POPOVER_VIEWPORT_MARGIN - panelHeight;
  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  const anchorCenterY = anchorRect.top + anchorRect.height / 2;
  const candidates = [
    {
      priority: 0,
      left: anchorRect.left + anchorRect.width + POPOVER_ANCHOR_GAP,
      top: anchorCenterY - panelHeight / 2,
    },
    {
      priority: 1,
      left: anchorRect.left - panelWidth - POPOVER_ANCHOR_GAP,
      top: anchorCenterY - panelHeight / 2,
    },
    {
      priority: 2,
      left: anchorCenterX - panelWidth / 2,
      top: anchorRect.top + anchorRect.height + POPOVER_ANCHOR_GAP,
    },
    {
      priority: 3,
      left: anchorCenterX - panelWidth / 2,
      top: anchorRect.top - panelHeight - POPOVER_ANCHOR_GAP,
    },
  ].map((candidate) => {
    const left = clampSelectionPopoverPosition(candidate.left, viewportMinLeft, viewportMaxLeft);
    const top = clampSelectionPopoverPosition(candidate.top, viewportMinTop, viewportMaxTop);

    return {
      ...candidate,
      left,
      top,
      overlapArea: getRectOverlapArea(left, top, panelWidth, panelHeight, anchorRect),
      clampDistance: Math.abs(left - candidate.left) + Math.abs(top - candidate.top),
    };
  });

  candidates.sort((left, right) => {
    if (left.overlapArea !== right.overlapArea) {
      return left.overlapArea - right.overlapArea;
    }

    if (left.clampDistance !== right.clampDistance) {
      return left.clampDistance - right.clampDistance;
    }

    return left.priority - right.priority;
  });

  return {
    left: candidates[0]?.left ?? viewportMinLeft,
    top: candidates[0]?.top ?? viewportMinTop,
  };
}

export interface SelectionQuickActionsProps {
  selectedExcerpt: SelectedExcerpt | null;
  selectedExcerptTranslation: string;
  selectedExcerptTranslating: boolean;
  selectedExcerptError: string;
  aiConfigured: boolean;
  autoTranslateSelection: boolean;
  onAppendSelectedExcerptToQa: () => void;
  onCreatePostcard: () => void;
  onLeaveQuestion?: () => void;
  onCalculate?: () => void;
  pickingCell?: 'baseline' | 'comparison';
  onOpenAcronyms: () => void;
  onInspectAcronym: (row: PaperAcronym) => void;
  onAddSelectionToNote: () => void;
  onMarkSelection?: (kind: 'highlight' | 'underline', color: string) => void;
  onTranslateSelectedExcerpt: () => void;
  buddyIndex?: BuddyIndex;
  onJumpToTerm?: (attachment: import('../../types/reader').DocumentChatAttachment) => void;
  onLocateInBuddy?: () => void;
  onClearSelectedExcerpt: () => void;
}

export function SelectionQuickActions({
  selectedExcerpt,
  selectedExcerptTranslation,
  selectedExcerptTranslating,
  selectedExcerptError,
  aiConfigured,
  autoTranslateSelection,
  onAppendSelectedExcerptToQa,
  onAddSelectionToNote,
  onCreatePostcard,
  onLeaveQuestion,
  onCalculate,
  pickingCell,
  onOpenAcronyms,
  onInspectAcronym,
  onMarkSelection,
  onTranslateSelectedExcerpt,
  buddyIndex,
  onJumpToTerm,
  onLocateInBuddy,
  onClearSelectedExcerpt,
}: SelectionQuickActionsProps) {
  const l = useLocaleText();
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [showTerm, setShowTerm] = useState(false);
  const [more, setMore] = useState(false);
  useEffect(() => { setMore(false); }, [selectedExcerpt]);
  const term = selectedExcerpt?.text.trim() ?? '';
  const numeric = Boolean(pickingCell || /\d/.test(term) && term.length < 70);
  const penNames = useMemo(() => selectedExcerpt ? readPenNames() : {}, [selectedExcerpt]);
  const underline = l('下划线标记', 'Underline') + (penNames.underline ? ' · ' + penNames.underline : '');
  useEffect(() => setShowTerm(false), [selectedExcerpt]);
  const occurrences = useMemo(() => showTerm && buddyIndex ? findTermOccurrences(buddyIndex, term) : [],
    [buddyIndex, showTerm, term]);
  const inline = useMemo(() => buddyIndex ? inlineAcronyms(buddyIndex, term) : [], [buddyIndex, term]);
  const acronyms = showTerm && buddyIndex ? paperAcronyms(buddyIndex) : [];
  const pairs = useMemo(() => acronyms.filter(row => matchAcronym(row, term)), [acronyms, term]);
  const [popoverSize, setPopoverSize] = useState({
    width: FALLBACK_POPOVER_WIDTH,
    height: FALLBACK_POPOVER_HEIGHT,
  });

  useEffect(() => {
    if (!selectedExcerpt) {
      return undefined;
    }

    const handleDocumentClick = (event: MouseEvent) => {
      if (Date.now() - selectedExcerpt.createdAt < 500) {
        return;
      }

      if ((event as MouseEvent & { paperQuayPdfBlockSelectClick?: boolean }).paperQuayPdfBlockSelectClick) {
        return;
      }

      const target = event.target;

      if (!(target instanceof Node)) {
        return;
      }

      if (popoverRef.current?.contains(target)) {
        return;
      }

      if (
        selectedExcerpt.origin === 'pdf-block' &&
        target instanceof Element &&
        target.closest('.paperquay-pdf-linked')
      ) {
        return;
      }

      if (window.getSelection()?.toString().trim()) {
        return;
      }

      onClearSelectedExcerpt();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
        if (more) {
          event.preventDefault();
          event.stopPropagation();
          setMore(false);
          popoverRef.current?.querySelector<HTMLButtonElement>('[data-more-selection]')?.focus();
        } else if (showTerm) {
          event.preventDefault();
          event.stopPropagation();
          setShowTerm(false);
          popoverRef.current?.querySelector<HTMLButtonElement>('[data-term-trace]')?.focus();
        } else onClearSelectedExcerpt();
      }
    };

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('click', handleDocumentClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClearSelectedExcerpt, selectedExcerpt, showTerm, more]);

  useLayoutEffect(() => {
    if (!selectedExcerpt || !popoverRef.current) {
      return undefined;
    }

    const updatePopoverSize = () => {
      const rect = popoverRef.current?.getBoundingClientRect();

      if (!rect) {
        return;
      }

      const nextWidth = Math.ceil(rect.width);
      const nextHeight = Math.ceil(rect.height);

      setPopoverSize((current) =>
        current.width === nextWidth && current.height === nextHeight
          ? current
          : {
              width: nextWidth,
              height: nextHeight,
            },
      );
    };

    updatePopoverSize();

    const resizeObserver = new ResizeObserver(updatePopoverSize);
    resizeObserver.observe(popoverRef.current);
    window.addEventListener('resize', updatePopoverSize);

    return () => {
      resizeObserver.disconnect();
      window.removeEventListener('resize', updatePopoverSize);
    };
  }, [
    selectedExcerpt,
    selectedExcerptError,
    selectedExcerptTranslation,
    selectedExcerptTranslating,
  ]);

  if (!selectedExcerpt) {
    return null;
  }

  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 900;
  const panelWidth = Math.min(popoverSize.width, viewportWidth - POPOVER_VIEWPORT_MARGIN * 2);
  const panelHeight = Math.min(popoverSize.height, viewportHeight - POPOVER_VIEWPORT_MARGIN * 2);
  const anchorClientRect = normalizeAnchorRect(selectedExcerpt.anchorClientRect);
  const fallbackAnchorClientX =
    anchorClientRect ? anchorClientRect.left + anchorClientRect.width / 2 : viewportWidth / 2;
  const fallbackAnchorClientY =
    anchorClientRect
      ? selectedExcerpt.placement === 'top'
        ? anchorClientRect.top
        : anchorClientRect.top + anchorClientRect.height
      : viewportHeight / 2;
  const anchorClientX = isFiniteNumber(selectedExcerpt.anchorClientX)
    ? selectedExcerpt.anchorClientX
    : fallbackAnchorClientX;
  const anchorClientY = isFiniteNumber(selectedExcerpt.anchorClientY)
    ? selectedExcerpt.anchorClientY
    : fallbackAnchorClientY;
  const anchorRectPosition =
    anchorClientRect
      ? resolveAnchorRectPopoverPosition({
          anchorRect: anchorClientRect,
          panelWidth,
          panelHeight,
          viewportWidth,
          viewportHeight,
        })
      : null;
  const availableBelow = viewportHeight - anchorClientY - POPOVER_VIEWPORT_MARGIN;
  const availableAbove = anchorClientY - POPOVER_VIEWPORT_MARGIN;
  const placeAbove =
    availableBelow < panelHeight + POPOVER_ANCHOR_GAP &&
    availableAbove > availableBelow;
  const fallbackLeft = clampSelectionPopoverPosition(
    anchorClientX - panelWidth / 2,
    POPOVER_VIEWPORT_MARGIN,
    viewportWidth - POPOVER_VIEWPORT_MARGIN - panelWidth,
  );
  const fallbackTop = clampSelectionPopoverPosition(
    placeAbove
      ? anchorClientY - panelHeight - POPOVER_ANCHOR_GAP
      : anchorClientY + POPOVER_ANCHOR_GAP,
    POPOVER_VIEWPORT_MARGIN,
    viewportHeight - POPOVER_VIEWPORT_MARGIN - panelHeight,
  );
  const left = anchorRectPosition?.left ?? fallbackLeft;
  const top = anchorRectPosition?.top ?? fallbackTop;
  const translationText = selectedExcerptTranslating
    ? l('翻译中…', 'Translating…')
    : selectedExcerptError
      ? selectedExcerptError
      : selectedExcerptTranslation.trim()
        ? selectedExcerptTranslation
        : aiConfigured || inline.length > 0
          ? ''
          : l('请先在设置中配置模型。', 'Configure a model in Settings.');

  const popover = (
    <div
      className="pointer-events-none fixed z-[10000]"
      style={{ left, top }}
    >
      <div
        ref={popoverRef}
        className="pq-popover-in pointer-events-auto w-[min(460px,calc(100vw-32px))] rounded-[var(--pq-radius-lg)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-3 text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
        style={{
          maxHeight: `calc(100vh - ${POPOVER_VIEWPORT_MARGIN * 2}px)`,
          overflowY: 'auto',
        }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 line-clamp-2 text-pq-sm leading-[1.5] text-[var(--pq-text-muted)]">
            {selectedExcerpt.text.replace(/\s+/g, ' ').trim()}
          </div>
          <button
            type="button"
            onClick={onClearSelectedExcerpt}
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
            aria-label={l('关闭', 'Close')}
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>

        {!showTerm && inline.length > 0 && (
          <button type="button" data-inline-acronym
            className="mt-2 flex w-full items-center gap-2 rounded px-1 py-1 text-left text-pq-sm text-[var(--pq-accent)] hover:bg-[var(--pq-hover)]"
            onClick={() => inline.length === 1 ? onInspectAcronym(inline[0]) : setShowTerm(true)}>
            <BookA className="h-3.5 w-3.5 shrink-0" />
            {inline.length === 1 ? (
              <><span>{inline[0].long}</span><span className="ml-auto whitespace-nowrap">p.{inline[0].page}</span></>
            ) : l(inline.length + ' 种释义', inline.length + ' definitions')}
          </button>
        )}
        {translationText ? (
          <div className="mt-2.5 max-h-[min(56vh,420px)] overflow-y-auto border-t border-[var(--pq-border-subtle)] pt-2.5 text-pq-base leading-[1.65] text-[var(--pq-text)]">
            {selectedExcerptTranslating ? (
              <span className="pq-shimmer-text text-pq-base font-medium">{translationText}</span>
            ) : selectedExcerptError ? (
              <span className="text-pq-sm text-[var(--pq-danger)]">{translationText}</span>
            ) : (
              <MarkdownPreview
                content={translationText}
                className="text-pq-base leading-[1.65] text-[var(--pq-text)] [&_.katex-display]:my-1.5 [&_p]:my-1 [&_p]:leading-[1.65]"
              />
            )}
          </div>
        ) : null}

        {showTerm ? (
          <div className="pq-term-sources" data-wheel-scroll-target>
            <div className="rx-term-actions">
              {pairs.length > 1 ? l('文中有多种写法', 'Multiple names in this paper')
                : pairs.length ? l('文中写作', 'In this paper') : l('本地查找', 'On this device')}
              {acronyms.length > 0 && (
                <button type="button" data-all-acronyms onClick={onOpenAcronyms}>
                  <BookA size={14} />{l('本文缩写', 'Paper abbreviations')} {acronyms.length}
                </button>
              )}
            </div>
            {pairs.map(row => (
              <button key={row.short + row.long} className="rx-term-pair" type="button" title={row.quote}
                onClick={() => onInspectAcronym(row)}>
                <b>{row.short}</b>{row.long}<small>p.{row.page} ↗</small>
              </button>
            ))}
            {occurrences.length ? occurrences.map((item, i) => (
              <button key={i} type="button" title={item.quote} onClick={() => {
                onClearSelectedExcerpt();
                window.getSelection()?.removeAllRanges();
                onJumpToTerm?.({
                  id: 'term-' + item.page, kind: 'quote', mimeType: 'text/plain', name: term,
                  pdfLocation: { pageNumber: item.page }, textContent: item.quote, size: item.quote.length,
                });
              }}>
                <strong>{'p.' + item.page} · {i === 0 ? l('首次出现', 'First mention') :
                  item.definition ? l('可能的定义', 'Possible definition') : l('相关原文', 'Mention')}</strong>
                <span>{item.quote.slice(0, item.matchOffset)}<mark>{item.match}</mark>{item.quote.slice(item.matchOffset + item.match.length)}</span>
              </button>
            )) : <p>{l('没有找到完全匹配的原文', 'No exact matches found')}</p>}
          </div>
        ) : null}
        {onMarkSelection && selectedExcerpt.pdfLocation?.bbox ? (
          <div className="mt-2 flex items-center gap-1.5 border-t border-[var(--pq-border-subtle)] pt-2">
            <span className="mr-0.5 text-pq-xs text-[var(--pq-text-faint)]">
              {l('标记', 'Mark')}
            </span>
            {HIGHLIGHT_PENS.map(({ key, zh, en }) => {
              const name = penNames[key];
              const title = l('高亮：' + zh, 'Highlight: ' + en) + (name ? ' · ' + name : '');
              return (
                <button key={key} type="button" data-mark-ink={key} title={title} aria-label={title}
                  onClick={() => onMarkSelection('highlight', key)}
                  className="h-4 w-4 shrink-0 rounded-full border border-[var(--pq-border)] transition-shadow hover:ring-2 hover:ring-[var(--pq-border-strong)]"
                  style={{ backgroundColor: key }} />
              );
            })}
            <span className="mx-0.5 h-3.5 w-px bg-[var(--pq-border)]" />
            <button
              type="button"
              title={underline}
              aria-label={underline}
              data-mark-ink="underline"
              onClick={() => onMarkSelection('underline', '#3b82f6')}
              className="inline-flex h-5 items-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-1.5 text-pq-xs font-medium text-[var(--pq-text-muted)] underline decoration-[#3b82f6] decoration-2 underline-offset-2 transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
            >
              U
            </button>
          </div>
        ) : null}

        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[var(--pq-border-subtle)] pt-2">
          {onCalculate && numeric && (
            <button type="button" className="pq-button h-7 px-2 text-pq-sm" data-calculate aria-haspopup="dialog"
              onClick={onCalculate}>{pickingCell ? l('填入 ', 'Set ') + (pickingCell === 'baseline' ? 'A' : 'B') : l('验算', 'Compare')}</button>
          )}
          {onJumpToTerm && buddyIndex && term.length > 0 && term.length <= 100 && !/^[-−+.\d\s,%％]+$/.test(term) && (
            <button type="button" className="pq-button h-7 px-2 text-pq-sm" aria-expanded={showTerm}
              data-term-trace title={l('在本文查缩写、首次出现和定义', 'Find abbreviations, first use and definitions in this paper')}
              onClick={() => setShowTerm(v => !v)}>{l('溯源', 'Trace')}</button>
          )}
          <button
            type="button"
            onClick={onAppendSelectedExcerptToQa}
            className="inline-flex h-7 items-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2.5 text-pq-sm font-medium text-[var(--pq-accent-text)] transition-opacity hover:opacity-90"
          >
            {l('引用至 Buddy', 'Ask Buddy')}
          </button>
          {onLeaveQuestion && (
            <button type="button" className="pq-button h-7 px-2 text-pq-sm" data-leave-question aria-haspopup="dialog"
              onClick={onLeaveQuestion}>{l('留个问题', 'Ask later')}</button>
          )}
          <button
            type="button"
            onClick={onAddSelectionToNote}
            className="pq-button h-7 px-2.5 text-pq-sm"
          >
            {l('记笔记', 'Note')}
          </button>
          <button type="button" onClick={onTranslateSelectedExcerpt} className="pq-button h-7 px-2 text-pq-sm">
            {selectedExcerptTranslation.trim() ? l('重译', 'Retry') : l('翻译', 'Translate')}
          </button>
          <button type="button" data-more-selection aria-expanded={more} onClick={() => setMore(!more)}
            title={l('更多划词操作', 'More selection actions')} aria-label={l('更多划词操作', 'More selection actions')}
            className="pq-button ml-auto h-7 w-7"><MoreHorizontal size={15} /></button>
        </div>
        {more && <div className="mt-2 flex flex-wrap gap-1.5">
          {onCalculate && !numeric && <button type="button" className="pq-button h-7 px-2 text-pq-sm"
            onClick={onCalculate} data-calculate>{l('验算', 'Compare')}</button>}
          <button type="button" onClick={onCreatePostcard} className="pq-button h-7 gap-1 px-2.5 text-pq-sm"
            data-create-postcard title={l('制作带出处的摘录明信片', 'Make a postcard with the source')} aria-haspopup="dialog">
            <ImageIcon size={14} />{l('明信片', 'Postcard')}
          </button>
          {onLocateInBuddy ? (
            <button
              type="button"
              onClick={() => {
                onLocateInBuddy();
                onClearSelectedExcerpt();
              }}
              className="pq-button h-7 px-2.5 text-pq-sm text-[var(--pq-accent)]"
            >
              {l('相关解读', 'Related reply')}
            </button>
          ) : null}
        </div>}
      </div>
    </div>
  );

  return typeof document === 'undefined' ? null : createPortal(popover, document.body);
}
