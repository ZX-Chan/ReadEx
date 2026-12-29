import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import type { BuddyScope, BuddySectionRange, DocumentChatAttachment, DocumentChatMessage } from '../../types/reader';
import { buildBuddyIndex, findReadingPassage, type BuddyIndex, type ReadingFragment } from './buddyIndex';
import type { PaperReference } from '../pdf/pdfReferenceIndex';
import { planBuddyTurn, type BuddyPlan, type ReadingPosition } from './buddyContext';

export interface BuddyControls {
  setEdit?: (edit?: import('./buddyDrafts').Draft['edit']) => void;
  drafts?: ReadonlyMap<string, import('./buddyDrafts').Draft>;
  swapSaved?: (id: string, index: number) => void;
  composePrompt?: (prompt: import('./buddyDrafts').DraftPrompt) => void;
  clips?: import('./highlightClips').HighlightClip[];
  questions?: import('./useReadingQuestions').QuestionControls;
  scope: BuddyScope;
  setScope: (scope: BuddyScope) => void;
  sections: BuddySectionRange[];
  chooseSections: (ranges: BuddySectionRange[]) => void;
  pinned: boolean;
  pinnedPage?: number;
  viewportHeading?: string;
  focusHeading?: string;
  togglePin: () => void;
  chooseFocus: (source: 'previous' | 'viewport') => void;
  pinFragment: (fragment: ReadingFragment) => void;
  preview?: BuddyPlan;
  index?: BuddyIndex;
  loadingAttachments: boolean;
  fullTokens?: number;
  currentPage: number;
  ready: boolean;
  visibleLine?: string;
  viewport?: ReadingPosition;
  onCrop?: () => void;
  pickHighlights?: () => void;
  inspectReference: (item: PaperReference) => void;
}

interface ReadingOptions {
  sourceKey: string;
  currentPage: number;
  active: boolean;
  sessionId: string;
  pinned: ReadingPosition | null;
  setPinned: (update: SetStateAction<ReadingPosition | null | undefined>) => void;
  sections: BuddySectionRange[];
  chooseSections: (ranges: BuddySectionRange[]) => void;
  scope: BuddyScope;
  setScope: (next: SetStateAction<BuddyScope>) => void;
  title: string;
  loadText: () => Promise<string>;
  question: string;
  streaming: boolean;
  loadingAttachments: boolean;
  history: DocumentChatMessage[];
  attachments: DocumentChatAttachment[];
  lens: string;
  systemPromptFor: (scope: BuddyScope) => string;
  onCrop: () => void;
  inspectReference: BuddyControls['inspectReference'];
}

const emptyHistory: DocumentChatMessage[] = [];

// The extraction is shared with overview and subsequent questions. Cancelling
// this turn should release the composer immediately without killing the index.
async function waitForIndex(pending: Promise<BuddyIndex>, signal: AbortSignal) {
  signal.throwIfAborted();
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
  });
  try {
    return await Promise.race([pending, cancelled]);
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

export function useBuddyReading({
  sourceKey, currentPage, active, sessionId, pinned, setPinned, scope, setScope, sections, chooseSections, title, loadText, question, history, streaming, attachments,
  lens, systemPromptFor, onCrop, inspectReference, loadingAttachments,
}: ReadingOptions) {
  const [focusChoice, chooseFocus] = useState<'previous' | 'viewport'>();
  const lastId = history[history.length - 1]?.id;
  // A PDF jump can cross several pages after the user has made a choice.
  // Keep that choice for this draft, even while the viewport settles.
  const hasDraft = Boolean(question.trim());
  useEffect(() => { chooseFocus(undefined); }, [sourceKey, sessionId, lastId, scope, pinned, attachments.length, hasDraft]);
  const [viewport, setViewport] = useState<ReadingPosition | null>(null);
  const [loaded, setLoaded] = useState<{ key: string; index: BuddyIndex } | null>(null);
  const index = sourceKey && loaded?.key === sourceKey ? loaded.index : undefined;
  const position = useMemo(() => viewport?.page === currentPage ? viewport : { page: currentPage },
    [currentPage, viewport]);

  useEffect(() => {
    // Don't leave an expensive one-shot choice armed in another chat.
    return () => setScope(current => current === 'full' ? 'auto' : current);
  }, [sourceKey, sessionId, setScope]);

  useEffect(() => {
    setViewport(null);
    setLoaded(null);
  }, [sourceKey]);

  const getIndex = useMemo(() => {
    let pending: Promise<BuddyIndex> | undefined;
    return () => {
      if (!pending) {
        pending = loadText().then(buildBuddyIndex).catch(error => {
          pending = undefined;
          throw error;
        });
      }
      return pending;
    };
  }, [loadText]);

  const scheduleEarlyIndex = useRef<() => void>();
  const trackViewport = useCallback((next: ReadingPosition) => {
    if (next.needle) scheduleEarlyIndex.current?.();
    setViewport(prev => prev?.page === next.page && prev.pageCount === next.pageCount && prev.needle === next.needle && prev.guided === next.guided &&
      prev.lineChar === next.lineChar &&
      Math.abs((prev.ratio ?? 0) - (next.ratio ?? 0)) < .002 ? prev : next);
  }, []);

  useEffect(() => {
    if (!active || !sourceKey || index) return;
    let disposed = false;
    let started = false;
    let idle: number | undefined;
    const start = () => {
      if (started || disposed) return;
      started = true;
      void getIndex().then(value => {
        if (!disposed) setLoaded({ key: sourceKey, index: value });
      }).catch(() => {
        // A new attempt is made on explicit submission.
        if (!disposed) setLoaded({ key: sourceKey, index: buildBuddyIndex('') });
      });
    };
    // The first measured line means the PDF has already painted. Start in
    // idle time, keeping the old deadline for scans and continuous scrolling.
    scheduleEarlyIndex.current = () => {
      if (!started && idle === undefined) idle = window.requestIdleCallback(start);
    };
    const timer = window.setTimeout(start, 650);
    return () => {
      disposed = true;
      scheduleEarlyIndex.current = undefined;
      if (idle !== undefined) window.cancelIdleCallback(idle);
      window.clearTimeout(timer);
    };
  }, [active, sourceKey, getIndex, index]);

  const context = useMemo(() => ({ scope, sections, pinned, position, title, lens, focusChoice, systemPrompt: systemPromptFor(scope) }),
    [scope, sections, pinned, position, title, lens, focusChoice, systemPromptFor]);
  const deferredQuestion = useDeferredValue(question.trim());
  // Streaming deltas should only re-render the answer, never re-run retrieval.
  const previewHistory = streaming ? emptyHistory : history;
  const preview = useMemo(() => {
    if (!active || !index) return;
    return planBuddyTurn({ ...context, index, question: deferredQuestion, history: previewHistory, attachments });
  }, [active, index, context, deferredQuestion, previewHistory, attachments]);

  const pinFragment = useCallback(({ page, start, text }: ReadingFragment) => {
    setPinned({ page, offset: start, needle: text.slice(0, 100) });
  }, [setPinned]);

  // Automatic retrieval can point to a different page. Pin the visible text,
  // including the line under the guide. Reference chips pin their own target.
  const togglePin = useCallback(() => {
    setPinned(current => current ? null : position);
  }, [position, setPinned]);
  const viewportHeading = useMemo(() => index &&
    findReadingPassage(index, position.page, position.needle, position.ratio, position.offset)?.heading,
  [index, position]);
  const focusHeading = useMemo(() => !pinned ? viewportHeading : index &&
    findReadingPassage(index, pinned.page, pinned.needle, pinned.ratio, pinned.offset)?.heading,
  [viewportHeading, index, pinned]);

  const prepare = useCallback(async (messages: DocumentChatMessage[], signal: AbortSignal) => {
    const prompt = messages[messages.length - 1];
    const material = prompt.attachments ?? [];
    const attachmentsOnly = (prompt.qaContext?.reading?.scope ?? scope) === 'attachments';
    const resolved = attachmentsOnly ? buildBuddyIndex('') : await waitForIndex(getIndex(), signal).catch(error => {
      signal.throwIfAborted();
      if (material.some(item => item.dataUrl || item.textContent)) return buildBuddyIndex('');
      throw error;
    });
    if (!attachmentsOnly && resolved !== index && resolved.pages.size) setLoaded({ key: sourceKey, index: resolved });
    const systemPrompt = systemPromptFor(prompt.qaContext?.reading?.scope ?? scope);
    const turn = planBuddyTurn({
      ...context, systemPrompt, index: resolved, question: prompt.content, history: messages.slice(0, -1),
      attachments: material, replay: prompt.qaContext?.reading,
    });
    return { ...turn, systemPrompt };
  }, [context, getIndex, index, scope, sourceKey, systemPromptFor]);

  const controls = useMemo<BuddyControls>(() => ({
    scope, setScope, sections, chooseSections, pinned: Boolean(pinned), chooseFocus, togglePin, pinFragment, preview, index, fullTokens: index?.fullTokens,
    currentPage, pinnedPage: pinned?.page, viewportHeading, focusHeading,
    viewport: position, visibleLine: preview?.guideQuote?.text || (pinned ?? position).needle, ready: Boolean(index), onCrop, inspectReference, loadingAttachments,
  }), [scope, setScope, sections, chooseSections, pinned, togglePin, pinFragment, preview, index, currentPage, viewportHeading, focusHeading, position, onCrop, inspectReference, loadingAttachments]);

  return { controls, prepare, index, trackViewport };
}
