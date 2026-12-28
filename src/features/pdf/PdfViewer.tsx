import {
  memo,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Download, FilePlus2, MessageSquareText, Search, X } from 'lucide-react';
import { usePageCommands } from '../../components/pageCommands';
import {
  AnnotationEditorType,
  AnnotationMode,
} from 'pdfjs-dist';
import { getDocument } from '../../services/pdfEngine';
import 'pdfjs-dist/web/pdf_viewer.css';
import EmptyState from '../../components/EmptyState';
import { ContextMenu, type ContextMenuEntry } from '../../components/ContextMenu';

import { useThemeStore } from '../../stores/useThemeStore';
import { PdfAnnotationPopover } from './PdfAnnotationPopover';
import { PdfFindBar } from './PdfFindBar';
import { approveWritePath, selectSavePdfPath, writeLocalBinaryFile } from '../../services/desktop';
import {
  extractTranslatableMarkdownFromMineruBlock,
  extractTextFromMineruBlock,
  resolveMineruBlockContentSource,
} from '../../services/mineru';
import type {
  PaperAnnotation,
  PdfHighlightTarget,
  PdfBlockSelectContext,
  PdfReadingHeatmap,
  PdfScrollPosition,
  PdfSource,
  PositionedMineruBlock,
  TextSelectionPayload,
} from '../../types/reader';
import {
  bboxToRect,
  isValidBBox,
  shouldCreateHotspot,
  type PageSize,
} from '../../utils/bbox';
import { cn } from '../../utils/cn';
import { useLocaleText } from '../../i18n/uiLanguage';
import { buildPathInDirectory, getParentDirectory, normalizePathForCompare } from '../../utils/path';
import { getFileNameFromPath } from '../../utils/text';
import {
  applyPdfAnnotationToolColors,
  buildPdfJsHighlightColorOptions,
  loadPdfAnnotationToolColors,
  persistPdfAnnotationToolColors,
  type PdfAnnotationColorTool,
} from './annotationColors';
import { buildPdfJsDocumentInit, getPdfSourceSignature } from './pdfDocumentSource';
import type { AttachTextDocument } from '../../services/pdfDocumentText';
import { PdfPageOverlay } from './PdfPageOverlay';
import { PdfReadingHeatmapBar } from './PdfReadingHeatmapBar';
import {
  getPdfReadingProgressRatio,
  usePdfReadingHeatmap,
} from './pdfReadingHeatmap';
import type { ImmersiveControls } from '../reader/useReaderPanels';
import { ReadingRail, WindowMargins, useRoomWidth } from './ImmersiveReader';
import { PdfThumbnailSidebar } from './PdfThumbnailSidebar';
import { usePdfReadingGuide } from './PdfReadingGuide';
import { findQuoteFragments, highlightQuote, hitsQuote } from './pdfQuoteHighlight';
import { headingSpanIndex, type NavigationMode, type PdfNavigationTarget, type PdfSection } from './pdfNavigation';
import {
  arePageHostsEqual,
  ensurePageOverlayElement,
  getPageElementHeight,
  getPageTargetFromEvent,
  getRenderedPageSize,
  getScopedSelectionPayload,
  hasActiveTextSelection,
  isAnnotationUiTarget,
  isEditableTarget,
  resolveBlockClientRect,
  resolvePdfBlockHitByPoint,
  resolveScrollAnchorPage,
  selectionBelongsToContainer,
  type PageHostState,
} from './pdfPageDomUtils';
import { createPdfPaneFit, type PdfScaleMode } from './pdfPaneFit';
import {
  buildAnnotatedFileName,
  buildAnnotatedSiblingPath,
  buildScrollRestoreKey,
  buildThumbnailPageIndexes,
  clampScrollRatio,
  detachPdfViewerDocument,
  isPdfDocumentUsable,
  isPdfLifecycleCancellation,
  loadStoredBoolean,
  releaseCanvas,
  releasePdfDocument,
  releasePdfDocumentSoon,
  releasePdfLoadingTask,
  resolveBBoxBaseSize,
  suppressPdfLifecycleRejection,
} from './pdfViewerUtils';
import {
  PdfViewerToolbar,
  type AnnotationEditorTool,
} from './PdfViewerToolbar';
import { usePdfSourceHistory } from './usePdfSourceHistory';
import { PdfBuddyRegion, type PdfBuddyProps } from './PdfBuddyRegion';
import {
  matchPdfTextSpansForQaTarget,
  type QaSourceHoverTarget,
} from '../reader/qaSourceLinkage';
import { referenceIndex, type PdfPageJump } from './pdfReferenceIndex';
import { usePdfReferences } from './usePdfReferences';
import { usePdfComparison } from './PdfComparison';
import { PdfExportDialog } from './PdfExportDialog';
import { markKind } from './pdfMarkGeometry';

const PDF_THUMBNAILS_COLLAPSED_STORAGE_KEY = 'paperquay-pdf-thumbnails-collapsed-v2';
const PDF_READING_HEATMAP_BAR_VISIBLE_STORAGE_KEY =
  'paperquay-pdf-reading-heatmap-bar-visible-v1';
const USER_SCROLL_RESTORE_GUARD_MS = 700;
const SCROLL_EMIT_TRAILING_MS = 360;

const OVERLAY_PAGE_RADIUS = 1;
const PDF_VIEWER_MAX_CANVAS_PIXELS = 5_242_880;
// Reuse the canvas during wheel zoom; redraw at full resolution after input pauses.
const PDF_WHEEL_ZOOM_DRAWING_DELAY_MS = 60;
const PDF_SELECTION_COMMIT_RETRY_DELAYS = [48, 120, 240, 420];

type BBoxPageSizeSource = Pick<
  PositionedMineruBlock | PdfHighlightTarget | PaperAnnotation,
  'bboxCoordinateSystem' | 'bboxPageSize'
> | null;

interface PdfViewerProps extends PdfBuddyProps {
  room?: ImmersiveControls;
  roomSlip?: ReactNode;
  onRevealPdf?: () => void;
  source: PdfSource;
  pdfData: Uint8Array | null;
  attachTextDocument?: AttachTextDocument;
  scrollPosition?: PdfScrollPosition | null;
  historyHost?: HTMLDivElement | null;
  readingPage?: number;
  navigationId?: string;
  onPickHighlights?: () => void;
  onChooseSections?: (sections: import('../../types/reader').BuddySectionRange[]) => void;
  navigationIndex?: import('../reader/buddyIndex').BuddyIndex;
  navigationPosition?: import('../reader/buddyContext').ReadingPosition;
  readingHeatmap?: PdfReadingHeatmap | null;
  currentPdfName?: string;
  defaultSaveDirectory?: string;
  originalPdfPath?: string;
  translating?: boolean;
  translationProgressCompleted?: number;
  translationProgressTotal?: number;
  hideToolbar?: boolean;
  blocks: PositionedMineruBlock[];
  annotations: PaperAnnotation[];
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
  activeHighlight: PdfHighlightTarget | null;
  highlightScrollSignal?: number;
  selectedAnnotationId?: string | null;
  smoothScroll: boolean;
  active?: boolean;
  /** Visible panes share layout updates, only the focused pane owns shortcuts. */
  visible?: boolean;
  enableReadingHeatmap?: boolean;
  softPageShadow: boolean;
  invertPdfInDarkMode?: boolean;
  jumpToPageSignal?: PdfPageJump | null;
  onBlockHover: (block: PositionedMineruBlock | null) => void;
  onBlockSelect: (block: PositionedMineruBlock, context?: PdfBlockSelectContext) => void;
  onAddBlockToNote?: (block: PositionedMineruBlock, selection: TextSelectionPayload) => void;
  blockClickOpensQuickActions?: boolean;
  onAnnotationSelect?: (annotationId: string) => void;
  onAnnotationUpdate?: (annotationId: string, note: string, pen?: string) => void;
  onAnnotationDelete?: (annotationId: string, note?: string) => void;
  onTextSelect?: (selection: TextSelectionPayload) => void;
  onScrollPositionChange?: (position: PdfScrollPosition) => void;
  onReadingHeatmapChange?: (heatmap: PdfReadingHeatmap) => void;
  onSaveSuccess?: (path: string) => void;
}

function resolveToolMode(mode: AnnotationEditorTool) {
  switch (mode) {
    case 'freetext':
      return AnnotationEditorType.FREETEXT;
    case 'ink':
      return AnnotationEditorType.INK;
    case 'none':
    default:
      return AnnotationEditorType.NONE;
  }
}

function sourceNeedsPdfPageSize(source: BBoxPageSizeSource): boolean {
  return Boolean(
    source &&
      source.bboxCoordinateSystem !== 'normalized-1000' &&
      !source.bboxPageSize,
  );
}

function resolveOverlayOriginalPage(
  cachedPageSize: PageSize | undefined,
  renderedPage: PageSize,
  sources: BBoxPageSizeSource[],
): PageSize | null {
  if (cachedPageSize) {
    return cachedPageSize;
  }

  return sources.some(sourceNeedsPdfPageSize) ? null : renderedPage;
}

function setNumberStateIfChanged(
  setter: (value: number | ((current: number) => number)) => void,
  value: number,
) {
  setter((current) => (current === value ? current : value));
}

function setStringStateIfChanged(
  setter: (value: string | ((current: string) => string)) => void,
  value: string,
) {
  setter((current) => (current === value ? current : value));
}

function setBooleanStateIfChanged(
  setter: (value: boolean | ((current: boolean) => boolean)) => void,
  value: boolean,
) {
  setter((current) => (current === value ? current : value));
}

function PdfViewer({
  onReadingPosition,
  guideQuote,
  onPdfCrop,
  onRevealPdf,
  cropRequested,
  onCropRequestedChange,
  source,
  pdfData,
  attachTextDocument,
  scrollPosition = null,
  historyHost,
  readingPage,
  navigationId,
  onChooseSections,
  onPickHighlights,
  navigationIndex,
  navigationPosition,
  readingHeatmap = null,
  currentPdfName = '',
  defaultSaveDirectory = '',
  originalPdfPath = '',
  translating = false,
  translationProgressCompleted = 0,
  translationProgressTotal = 0,
  hideToolbar = false,
  room,
  roomSlip,
  blocks,
  annotations,
  activeBlockId,
  hoveredBlockId,
  aiLinkedBlockIds,
  aiLinkedHoverTarget = null,
  aiLinkMode = null,
  aiPinnedLabel,
  aiPinnedMessageId,
  aiLinkedJumpSignal = 0,
  onClearAiPinnedTarget,
  onJumpBackToBuddy,
  activeHighlight,
  highlightScrollSignal = 0,
  selectedAnnotationId = null,
  smoothScroll,
  active = true,
  visible = active,
  enableReadingHeatmap = true,
  softPageShadow,
  invertPdfInDarkMode = false,
  jumpToPageSignal = null,
  onBlockHover,
  onBlockSelect,
  onAddBlockToNote,
  blockClickOpensQuickActions = false,
  onAnnotationSelect,
  onAnnotationUpdate,
  onAnnotationDelete,
  onTextSelect,
  onScrollPositionChange,
  onReadingHeatmapChange,
  onSaveSuccess,
}: PdfViewerProps) {
  const l = useLocaleText();
  const resolvedTheme = useThemeStore((state) => state.resolved);
  const roomWidth = useRoomWidth();
  const immersive = Boolean(room);
  const [openAnnotation, setOpenAnnotation] = useState<{
    id: string;
    anchorRect?: { left: number; top: number; right: number; bottom: number };
  } | null>(null);
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [findMatches, setFindMatches] = useState<{ current: number; total: number }>({
    current: 0,
    total: 0,
  });
  const [findNotFound, setFindNotFound] = useState(false);
  const [findPending, setFindPending] = useState(false);
  const [findFocusNonce, setFindFocusNonce] = useState(0);
  const findControllerRef = useRef<any>(null);
  const findQueryRef = useRef('');
  const findCaseSensitiveRef = useRef(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const viewerRef = useRef<HTMLDivElement | null>(null);
  const loadingTaskRef = useRef<any>(null);
  const pdfViewerRef = useRef<any>(null);
  const pdfDocumentRef = useRef<any>(null);
  const eventBusRef = useRef<any>(null);
  const annotationEditorUiManagerRef = useRef<any>(null);
  const annotationEditorReadyRef = useRef(false);
  const editorToolRef = useRef<AnnotationEditorTool>('none');
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const mutationObserverRef = useRef<MutationObserver | null>(null);
  const scaleModeRef = useRef<PdfScaleMode>('page-width');
  const observedPageElementsRef = useRef<Set<HTMLDivElement>>(new Set());
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastSelectionRef = useRef<{ text: string; emittedAt: number } | null>(null);
  const lRef = useRef(l);
  const activeRef = useRef(active);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const pageSizesRef = useRef<Record<number, PageSize>>({});
  const pageThumbnailsRef = useRef<Record<number, string>>({});
  const pageHostsRef = useRef<Record<number, PageHostState>>({});
  const pendingPageSizeRequestsRef = useRef<Set<number>>(new Set());
  const selectionStartedInsideRef = useRef(false);
  const selectionCommitTimerRef = useRef<number | null>(null);
  const selectionCommitAttemptRef = useRef(0);
  const pendingBlockSelectTimerRef = useRef<number | null>(null);
  const lastHandledHighlightSignalRef = useRef(highlightScrollSignal);
  const hoveredBlockIdRef = useRef<string | null>(hoveredBlockId);
  const currentPageRef = useRef(1);
  const scrollPositionRef = useRef<PdfScrollPosition | null>(scrollPosition);
  const readingPageRef = useRef(readingPage);
  readingPageRef.current = active ? readingPage : undefined;
  const sourceSignatureRef = useRef('');
  const restoringScrollRef = useRef(false);
  const restoredScrollKeyRef = useRef('');
  const externalScrollRestoreKeyRef = useRef('');
  const pendingScrollRestoreKeyRef = useRef('');
  const lastUserScrollAtRef = useRef(0);
  const restoreEpoch = useRef(0);
  const lastEmittedPositionRef = useRef<PdfScrollPosition | null>(null);
  const beginNavigation = useCallback(() => {
    // A deliberate jump takes priority over all deferred layout/position restores.
    restoreEpoch.current += 1;
    pendingScrollRestoreKeyRef.current = '';
    lastUserScrollAtRef.current = Date.now();
  }, []);

  const [editorTool, setEditorTool] = useState<AnnotationEditorTool>('none');
  useEffect(() => {
    if (immersive) setEditorTool('none');
  }, [immersive]);
  const [pageCount, setPageCount] = useState(0);
  const pagesReady = pageCount > 0;
  const [pageSizes, setPageSizes] = useState<Record<number, PageSize>>({});
  const [pageHosts, setPageHosts] = useState<Record<number, PageHostState>>({});
  const [currentPage, setCurrentPage] = useState(1);
  const [readingProgressRatio, setReadingProgressRatio] = useState(0);
  const [zoomLabel, setZoomLabel] = useState('100%');
  const [scaleMode, setScaleMode] = useState<PdfScaleMode>('page-width');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const hasSelectionMarks = useMemo(() => annotations.some(item => markKind(item)), [annotations]);
  const [documentError, setDocumentError] = useState('');
  const [saveMessage, setSaveMessage] = useState('');
  const [hasSelectedEditor, setHasSelectedEditor] = useState(false);
  const [hasLiveTextSelection, setHasLiveTextSelection] = useState(false);
  const [annotationColors, setAnnotationColors] = useState(() => loadPdfAnnotationToolColors());
  const [activeColorTool, setActiveColorTool] = useState<PdfAnnotationColorTool>('highlight');
  const [thumbnailsCollapsed, setThumbnailsCollapsed] = useState(() =>
    loadStoredBoolean(PDF_THUMBNAILS_COLLAPSED_STORAGE_KEY, true),
  );
  const [readingHeatmapBarVisible, setReadingHeatmapBarVisible] = useState(() =>
    loadStoredBoolean(PDF_READING_HEATMAP_BAR_VISIBLE_STORAGE_KEY, true),
  );
  const [pageThumbnails, setPageThumbnails] = useState<Record<number, string>>({});
  const [thumbnailFocusPage, setThumbnailFocusPage] = useState(1);
  const [aiTextLayerTick, setAiTextLayerTick] = useState(0);
  const [navigationMode, setNavigationMode] = useState<NavigationMode>('outline');
  const [blockContextMenu, setBlockContextMenu] = useState<{
    block: PositionedMineruBlock;
    x: number;
    y: number;
    anchorClientRect?: TextSelectionPayload['anchorClientRect'];
  } | null>(null);


  useEffect(() => {
    lRef.current = l;
  }, [l]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    window.addEventListener('unhandledrejection', suppressPdfLifecycleRejection);
    return () => {
      window.removeEventListener('unhandledrejection', suppressPdfLifecycleRejection);
    };
  }, []);

  useEffect(() => {
    setZoomLabel((current) =>
      current === 'Fit Width' ? l('Fit Width', 'Fit Width') : current,
    );
  }, [l]);

  const documentInit = useMemo(() => buildPdfJsDocumentInit(source, pdfData), [pdfData, source]);
  const sourceSignature = useMemo(
    () => getPdfSourceSignature(source, currentPdfName),
    [currentPdfName, source],
  );

  useEffect(() => {
    sourceSignatureRef.current = sourceSignature;
    restoredScrollKeyRef.current = '';
    externalScrollRestoreKeyRef.current = '';
    pendingScrollRestoreKeyRef.current = '';
    restoreEpoch.current += 1;
    lastEmittedPositionRef.current = null;
    lastUserScrollAtRef.current = 0;
  }, [sourceSignature]);

  useEffect(() => {
    const currentPosition = scrollPositionRef.current;

    if (!scrollPosition) {
      if (!sourceSignature || currentPosition?.sourceKey !== sourceSignature) {
        scrollPositionRef.current = null;
      }

      return;
    }

    if (scrollPosition.sourceKey !== sourceSignature) {
      return;
    }

    if (
      !currentPosition ||
      currentPosition.sourceKey !== scrollPosition.sourceKey ||
      scrollPosition.updatedAt >= currentPosition.updatedAt
    ) {
      scrollPositionRef.current = scrollPosition;
    }
  }, [scrollPosition, sourceSignature]);

  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  useEffect(() => {
    hoveredBlockIdRef.current = hoveredBlockId;
  }, [hoveredBlockId]);

  const blockById = useMemo(() => {
    const map = new Map<string, PositionedMineruBlock>();

    for (const block of blocks) {
      map.set(block.blockId, block);
    }

    return map;
  }, [blocks]);

  const resolveBlockContentSource = useCallback(
    (block: PositionedMineruBlock) => resolveMineruBlockContentSource(block, blockById),
    [blockById],
  );

  const hasTranslatableBlockText = useCallback(
    (block: PositionedMineruBlock) => Boolean(extractTextFromMineruBlock(block).trim()),
    [],
  );

  const blocksByPage = useMemo(() => {
    const map = new Map<number, PositionedMineruBlock[]>();

    for (const block of blocks) {
      if (!shouldCreateHotspot(block)) {
        continue;
      }

      const pageBlocks = map.get(block.pageIndex) ?? [];
      pageBlocks.push(block);
      map.set(block.pageIndex, pageBlocks);
    }

    return map;
  }, [blocks]);

  const activeBlock = activeBlockId ? blockById.get(activeBlockId) ?? null : null;
  const hoveredBlock = hoveredBlockId ? blockById.get(hoveredBlockId) ?? null : null;

  const annotationsByPage = useMemo(() => {
    const map = new Map<number, PaperAnnotation[]>();

    for (const annotation of annotations) {
      if (!isValidBBox(annotation.bbox)) {
        continue;
      }

      const pageAnnotations = map.get(annotation.pageIndex) ?? [];
      pageAnnotations.push(annotation);
      map.set(annotation.pageIndex, pageAnnotations);
    }

    return map;
  }, [annotations]);

  const overlayPageIndexes = useMemo(() => {
    const indexes = new Set<number>();
    const currentPageIndex = Math.max(0, currentPage - 1);

    for (
      let pageIndex = Math.max(0, currentPageIndex - OVERLAY_PAGE_RADIUS);
      pageIndex <= Math.min(Math.max(0, pageCount - 1), currentPageIndex + OVERLAY_PAGE_RADIUS);
      pageIndex += 1
    ) {
      indexes.add(pageIndex);
    }

    if (activeBlock) indexes.add(activeBlock.pageIndex);
    if (hoveredBlock) indexes.add(hoveredBlock.pageIndex);
    if (activeHighlight) indexes.add(activeHighlight.pageIndex);
    for (const pageIndex of annotationsByPage.keys()) {
      indexes.add(pageIndex);
    }

    return Array.from(indexes).sort((left, right) => left - right);
  }, [activeBlock, activeHighlight, annotationsByPage, currentPage, hoveredBlock, pageCount]);

  const resolvePageOverlaySources = useCallback(
    (pageIndex: number): BBoxPageSizeSource[] => {
      const sources: BBoxPageSizeSource[] = [
        ...(blocksByPage.get(pageIndex) ?? []),
        ...(annotationsByPage.get(pageIndex) ?? []),
      ];

      if (activeBlock?.pageIndex === pageIndex) {
        sources.push(activeBlock);
      }

      if (hoveredBlock?.pageIndex === pageIndex) {
        sources.push(hoveredBlock);
      }

      if (activeHighlight?.pageIndex === pageIndex) {
        sources.push(blockById.get(activeHighlight.blockId) ?? activeHighlight);
      }

      return sources;
    },
    [
      activeBlock,
      activeHighlight,
      annotationsByPage,
      blockById,
      blocksByPage,
      hoveredBlock,
    ],
  );

  const requestPageSize = useCallback((pageIndex: number) => {
    const pdfDocument = pdfDocumentRef.current;

    if (
      !pdfDocument ||
      !isPdfDocumentUsable(pdfDocument) ||
      pageIndex < 0 ||
      pageIndex >= pageCount ||
      pageSizesRef.current[pageIndex] ||
      pendingPageSizeRequestsRef.current.has(pageIndex)
    ) {
      return;
    }

    pendingPageSizeRequestsRef.current.add(pageIndex);

    void pdfDocument
      .getPage(pageIndex + 1)
      .then((page: any) => {
        if (pdfDocumentRef.current !== pdfDocument) {
          page?.cleanup?.();
          return;
        }

        const viewport = page.getViewport({ scale: 1 });
        const pageSize = {
          width: viewport.width,
          height: viewport.height,
        };

        pageSizesRef.current = {
          ...pageSizesRef.current,
          [pageIndex]: pageSize,
        };
        setPageSizes(pageSizesRef.current);
        page?.cleanup?.();
      })
      .catch((pageError: unknown) => {
        if (!isPdfLifecycleCancellation(pageError)) {
          console.debug('[paperquay] Failed to resolve PDF page size', pageIndex + 1, pageError);
        }
      })
      .finally(() => {
        pendingPageSizeRequestsRef.current.delete(pageIndex);
      });
  }, [pageCount]);

  const resolveOriginalPageForSources = useCallback(
    (pageIndex: number, renderedPage: PageSize, sources: BBoxPageSizeSource[]) => {
      const originalPage = resolveOverlayOriginalPage(
        pageSizesRef.current[pageIndex],
        renderedPage,
        sources,
      );

      if (!originalPage) {
        requestPageSize(pageIndex);
      }

      return originalPage;
    },
    [requestPageSize],
  );

  const updateAnnotationToolColor = useCallback(
    (tool: PdfAnnotationColorTool, value: string) => {
      const nextColor = value.trim().toLowerCase();

      setAnnotationColors((current) => {
        if (current[tool] === nextColor) {
          return current;
        }

        return {
          ...current,
          [tool]: nextColor,
        };
      });
    },
    [],
  );

  const syncPageHosts = useCallback(() => {
    const viewer = viewerRef.current;
    const observer = resizeObserverRef.current;

    if (!viewer || !observer) {
      return false;
    }

    const nextHosts: Record<number, PageHostState> = {};
    const nextObservedElements = new Set<HTMLDivElement>();

    viewer.querySelectorAll<HTMLDivElement>('.page').forEach((element) => {
      const pageNumber = Number(element.dataset.pageNumber ?? 0);

      if (!Number.isFinite(pageNumber) || pageNumber <= 0) {
        return;
      }

      const overlayElement = ensurePageOverlayElement(element);
      nextObservedElements.add(element);

      if (!observedPageElementsRef.current.has(element)) {
        observer.observe(element);
      }

      nextHosts[pageNumber - 1] = {
        element,
        overlayElement,
        width: element.clientWidth || element.getBoundingClientRect().width,
        height: element.clientHeight || element.getBoundingClientRect().height,
      };
    });

    for (const element of observedPageElementsRef.current) {
      if (!nextObservedElements.has(element)) {
        observer.unobserve(element);
      }
    }

    observedPageElementsRef.current = nextObservedElements;

    const changed = !arePageHostsEqual(pageHostsRef.current, nextHosts);

    if (changed) {
      pageHostsRef.current = nextHosts;
      setPageHosts(nextHosts);
    }

    return changed;
  }, []);

  const buildCurrentScrollPosition = useCallback((): PdfScrollPosition | null => {
    const container = containerRef.current;
    const viewer = viewerRef.current;

    if (!container || !sourceSignature) {
      return null;
    }

    const { page, pageElement } = resolveScrollAnchorPage(
      container,
      viewer,
      currentPageRef.current || 1,
    );
    const pageHeight = pageElement ? getPageElementHeight(pageElement) : 0;
    const pageOffsetTop = pageElement
      ? Math.max(0, container.scrollTop - pageElement.offsetTop)
      : 0;

    return {
      sourceKey: sourceSignature,
      top: Math.max(0, container.scrollTop),
      left: Math.max(0, container.scrollLeft),
      page,
      readingPage: readingPageRef.current && Math.abs(readingPageRef.current - page) <= 1
        ? readingPageRef.current : page,
      pageOffsetTop,
      pageOffsetRatio: pageHeight > 0 ? clampScrollRatio(pageOffsetTop / pageHeight) : undefined,
      pageHeight: pageHeight > 0 ? pageHeight : undefined,
      updatedAt: Date.now(),
    };
  }, [sourceSignature]);

  const updateLocalScrollPosition = useCallback((options?: { syncPageState?: boolean }) => {
    const nextPosition = buildCurrentScrollPosition();

    if (!nextPosition) {
      return null;
    }

    scrollPositionRef.current = nextPosition;
    setNumberStateIfChanged(
      setReadingProgressRatio,
      // This callback participates in the document-loading effect through
      // scroll restoration. Depending on pageCount here reopens the PDF
      // as soon as the viewer reports its first page count.
      getPdfReadingProgressRatio(nextPosition, pdfDocumentRef.current?.numPages ?? 0),
    );

    if (currentPageRef.current !== nextPosition.page) {
      currentPageRef.current = nextPosition.page;

      if (options?.syncPageState !== false) {
        setNumberStateIfChanged(setCurrentPage, nextPosition.page);
      }
    }

    return nextPosition;
  }, [buildCurrentScrollPosition]);

  const emitScrollPosition = useCallback((options?: { syncPageState?: boolean }) => {
    if (!onScrollPositionChange) {
      return;
    }

    const nextPosition = updateLocalScrollPosition(options) ?? scrollPositionRef.current;

    if (!nextPosition) {
      return;
    }

    const sourceKey = sourceSignatureRef.current;

    if (!sourceKey || nextPosition.sourceKey !== sourceKey) {
      return;
    }

    lastEmittedPositionRef.current = nextPosition;
    onScrollPositionChange(nextPosition);
  }, [onScrollPositionChange, updateLocalScrollPosition]);

  const getSavedScrollPage = useCallback((pagesCount?: number) => {
    const position = scrollPositionRef.current;
    const sourceKey = sourceSignatureRef.current;

    if (!position || !sourceKey || position.sourceKey !== sourceKey) {
      return 1;
    }

    const page = Math.max(1, Math.round(position.page || 1));

    return pagesCount && pagesCount > 0 ? Math.min(page, pagesCount) : page;
  }, []);

  const applySavedScrollPosition = useCallback((options?: { force?: boolean }) => {
    const force = Boolean(options?.force);

    if (!force && Date.now() - lastUserScrollAtRef.current < USER_SCROLL_RESTORE_GUARD_MS) {
      return false;
    }

    const position = scrollPositionRef.current;
    const sourceKey = sourceSignatureRef.current;

    if (!position || !sourceKey || position.sourceKey !== sourceKey) {
      return false;
    }

    const restoreKey = buildScrollRestoreKey(position);

    if (!force && restoredScrollKeyRef.current === restoreKey) {
      return true;
    }

    const container = containerRef.current;
    const viewer = viewerRef.current;

    if (!container || !viewer) {
      return false;
    }

    const page = getSavedScrollPage();
    const pageElement = viewer.querySelector<HTMLDivElement>(
      `.page[data-page-number="${page}"]`,
    );
    const pageHeight = pageElement ? getPageElementHeight(pageElement) : 0;

    if (
      !pageElement ||
      pageHeight <= 0 ||
      (position.top > 0 && container.scrollHeight <= container.clientHeight)
    ) {
      return false;
    }

    const pageOffsetTop =
      typeof position.pageOffsetRatio === 'number' && pageHeight > 0
        ? clampScrollRatio(position.pageOffsetRatio) * pageHeight
        : Math.max(0, position.pageOffsetTop || 0);
    const rawTop = pageElement.offsetTop + pageOffsetTop;
    const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
    const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
    const top = Math.min(Math.max(0, rawTop), maxTop);
    const left = Math.min(Math.max(0, position.left), maxLeft);

    restoringScrollRef.current = true;
    container.scrollTo({ top, left, behavior: 'auto' });
    currentPageRef.current = page;
    setNumberStateIfChanged(setCurrentPage, page);
    restoredScrollKeyRef.current = restoreKey;

    if (pendingScrollRestoreKeyRef.current === restoreKey) {
      pendingScrollRestoreKeyRef.current = '';
    }

    window.setTimeout(() => {
      const appliedPosition = updateLocalScrollPosition({ syncPageState: false });

      if (appliedPosition) {
        restoredScrollKeyRef.current = buildScrollRestoreKey(appliedPosition);
      }

      restoringScrollRef.current = false;
    }, 80);

    return true;
  }, [getSavedScrollPage, updateLocalScrollPosition]);

  const primeSavedScrollPage = useCallback((pdfViewer: any, pagesCount?: number) => {
    const page = getSavedScrollPage(pagesCount);

    currentPageRef.current = page;
    setNumberStateIfChanged(setCurrentPage, page);

    try {
      const viewerPageCount =
        typeof pdfViewer?.pagesCount === 'number' ? pdfViewer.pagesCount : 0;

      if (pdfViewer?.pdfDocument && page > 0 && viewerPageCount >= page) {
        pdfViewer.currentPageNumber = page;
      } else if (pdfViewer?.pdfDocument && page > 0 && '_currentPageNumber' in pdfViewer) {
        pdfViewer._currentPageNumber = page;
      }
    } catch {
      // PDF.js may reject page changes before pages are initialized.
    }

    return page;
  }, [getSavedScrollPage]);

  const restoreSavedScroll = useCallback((options?: { force?: boolean }) => {
    const force = Boolean(options?.force);

    if (!force && Date.now() - lastUserScrollAtRef.current < USER_SCROLL_RESTORE_GUARD_MS) {
      return;
    }

    const position = scrollPositionRef.current;
    const sourceKey = sourceSignatureRef.current;

    if (!position || !sourceKey || position.sourceKey !== sourceKey) {
      return;
    }

    const restoreKey = buildScrollRestoreKey(position);

    if (!force && restoredScrollKeyRef.current === restoreKey) {
      return;
    }

    const epoch = restoreEpoch.current;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (epoch !== restoreEpoch.current) return;
        applySavedScrollPosition({ force });
      });
    });
  }, [applySavedScrollPosition]);

  const hasPendingExternalScrollRestore = useCallback(() => {
    const pendingRestoreKey = pendingScrollRestoreKeyRef.current;
    const position = scrollPositionRef.current;
    const sourceKey = sourceSignatureRef.current;

    if (!pendingRestoreKey || !position || !sourceKey || position.sourceKey !== sourceKey) {
      return false;
    }

    return pendingRestoreKey === buildScrollRestoreKey(position);
  }, []);

  const retrySavedScrollRestore = useCallback(() => {
    restoreSavedScroll({ force: hasPendingExternalScrollRestore() });
  }, [hasPendingExternalScrollRestore, restoreSavedScroll]);

  const refreshPdfViewerLayout = useCallback(() => {
    const pdfViewer = pdfViewerRef.current;

    if (!visibleRef.current || !pdfViewer) {
      return;
    }

    try {
      pdfViewer.update?.();
    } catch {
      // PDF.js can throw while a document is still being attached.
    }

    if (syncPageHosts()) {
      retrySavedScrollRestore();
    }
  }, [retrySavedScrollRestore, syncPageHosts]);

  useEffect(() => {
    if (!scrollPosition || !sourceSignature || scrollPosition.sourceKey !== sourceSignature) {
      return;
    }

    const currentPosition = scrollPositionRef.current;

    if (
      currentPosition &&
      currentPosition.sourceKey === scrollPosition.sourceKey &&
      currentPosition.updatedAt > scrollPosition.updatedAt
    ) {
      return;
    }

    const restoreKey = buildScrollRestoreKey(scrollPosition);
    // Paper history echoes the last position on the next parent render, e.g.
    // clicking a note link. Treating that echo as a new restore cancels the jump.
    const emitted = lastEmittedPositionRef.current;
    if (emitted && emitted.updatedAt === scrollPosition.updatedAt &&
        buildScrollRestoreKey(emitted) === restoreKey) return;

    if (
      externalScrollRestoreKeyRef.current === restoreKey &&
      restoredScrollKeyRef.current === restoreKey
    ) {
      return;
    }

    scrollPositionRef.current = scrollPosition;
    currentPageRef.current = Math.max(1, scrollPosition.page || 1);
    restoredScrollKeyRef.current = '';
    externalScrollRestoreKeyRef.current = restoreKey;
    pendingScrollRestoreKeyRef.current = restoreKey;
    restoreSavedScroll({ force: true });
  }, [restoreSavedScroll, scrollPosition, sourceSignature]);

  const scrollToPage = useCallback(
    (pageIndex: number) => {
      beginNavigation();
      const pageHost = pageHosts[pageIndex]?.element;

      if (pageHost) {
        pageHost.scrollIntoView({
          behavior: smoothScroll ? 'smooth' : 'auto',
          block: 'start',
        });
      } else {
        pdfViewerRef.current?.scrollPageIntoView?.({
          pageNumber: pageIndex + 1,
        });
      }

      currentPageRef.current = pageIndex + 1;
      setNumberStateIfChanged(setCurrentPage, pageIndex + 1);

      window.requestAnimationFrame(() => {
        syncPageHosts();
        window.requestAnimationFrame(syncPageHosts);
      });
    },
    [beginNavigation, pageHosts, smoothScroll, syncPageHosts],
  );

  const scrollToReadingProgress = useCallback(
    (progressRatio: number) => {
      const safeRatio = Number.isFinite(progressRatio)
        ? Math.min(0.999999, Math.max(0, progressRatio))
        : 0;
      const targetPageIndex = Math.min(
        Math.max(0, pageCount - 1),
        Math.max(0, Math.floor(safeRatio * Math.max(1, pageCount))),
      );
      const pageHost = pageHosts[targetPageIndex]?.element;
      const container = containerRef.current;

      if (!container || !pageHost || pageCount <= 0) {
        scrollToPage(targetPageIndex);
        return;
      }

      const pageProgress = safeRatio * pageCount - targetPageIndex;
      const top = pageHost.offsetTop + Math.max(0, pageHost.clientHeight * pageProgress);
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);

      restoringScrollRef.current = true;
      container.scrollTo({
        top: Math.min(Math.max(0, top), maxTop),
        left: container.scrollLeft,
        behavior: smoothScroll ? 'smooth' : 'auto',
      });
      currentPageRef.current = targetPageIndex + 1;
      setNumberStateIfChanged(setCurrentPage, targetPageIndex + 1);
      setNumberStateIfChanged(setReadingProgressRatio, safeRatio);

      window.setTimeout(() => {
        restoringScrollRef.current = false;
        emitScrollPosition();
      }, smoothScroll ? 280 : 80);
    },
    [emitScrollPosition, pageCount, pageHosts, scrollToPage, smoothScroll],
  );

  const buildBlockPdfLocation = useCallback(
    (block: PositionedMineruBlock): TextSelectionPayload['pdfLocation'] =>
      block.bbox
        ? {
            pageNumber: block.pageIndex + 1,
            bbox: block.bbox,
            bboxCoordinateSystem: block.bboxCoordinateSystem,
            bboxPageSize: block.bboxPageSize,
          }
        : undefined,
    [],
  );

  const buildBlockSelectionPayload = useCallback(
    (
      block: PositionedMineruBlock,
      options: {
        x: number;
        y: number;
        anchorClientRect?: TextSelectionPayload['anchorClientRect'];
      },
    ): TextSelectionPayload | null => {
      const contentBlock = resolveBlockContentSource(block);
      const text = extractTranslatableMarkdownFromMineruBlock(contentBlock).trim();

      if (!text) {
        return null;
      }

      return {
        text,
        blockId: contentBlock.blockId,
        anchorClientX: options.x,
        anchorClientY: options.y,
        anchorClientRect: options.anchorClientRect,
        placement: 'bottom',
        pdfLocation: buildBlockPdfLocation(block),
      };
    },
    [buildBlockPdfLocation, resolveBlockContentSource],
  );

  const blockContextMenuEntries = useMemo<ContextMenuEntry[]>(() => {
    if (!blockContextMenu || !onAddBlockToNote) {
      return [];
    }

    const selection = buildBlockSelectionPayload(blockContextMenu.block, {
      x: blockContextMenu.x,
      y: blockContextMenu.y,
      anchorClientRect: blockContextMenu.anchorClientRect,
    });

    return [
      {
        id: 'add-block-to-note',
        label: l('整块加入笔记', 'Add Whole Block to Note'),
        icon: <FilePlus2 className="h-4 w-4" strokeWidth={1.9} />,
        tone: 'accent',
        disabled: !selection,
        onSelect: () => {
          if (selection) {
            onAddBlockToNote(blockContextMenu.block, selection);
          }
        },
      },
    ];
  }, [blockContextMenu, buildBlockSelectionPayload, l, onAddBlockToNote]);

  const { heatmap: localReadingHeatmap, maxBinMs: maxReadingHeatmapBinMs } =
    usePdfReadingHeatmap({
      sourceKey: sourceSignature,
      pageCount,
      heatmap: readingHeatmap,
      active: Boolean(active && enableReadingHeatmap && documentInit && sourceSignature && pageCount > 0 && !loading),
      displayActive: readingHeatmapBarVisible,
      getCurrentScrollPosition: buildCurrentScrollPosition,
      onChange: enableReadingHeatmap ? onReadingHeatmapChange : undefined,
    });

  useEffect(() => {
    setNumberStateIfChanged(
      setReadingProgressRatio,
      getPdfReadingProgressRatio(scrollPositionRef.current, pageCount),
    );
  }, [pageCount, sourceSignature]);

  const scrollToHighlight = useCallback(
    (highlight: PdfHighlightTarget, options?: { retry?: boolean }) => {
      const retry = () => {
        if (options?.retry === false) {
          return;
        }

        window.setTimeout(() => {
          syncPageHosts();
          scrollToHighlight(highlight, { retry: false });
        }, 120);
      };
      const container = containerRef.current;
      const viewer = viewerRef.current;

      if (!container) {
        scrollToPage(highlight.pageIndex);
        retry();
        return;
      }

      const hostedPage = pageHosts[highlight.pageIndex];
      const pageElement =
        hostedPage?.element ??
        viewer?.querySelector<HTMLDivElement>(
          `.page[data-page-number="${highlight.pageIndex + 1}"]`,
        ) ??
        null;
      const renderedPage = hostedPage
        ? { width: hostedPage.width, height: hostedPage.height }
        : pageElement
          ? getRenderedPageSize(pageElement)
          : null;

      if (!pageElement || !renderedPage) {
        scrollToPage(highlight.pageIndex);
        retry();
        return;
      }

      const sourceBlock = blockById.get(highlight.blockId) ?? highlight;
      const originalPage = resolveOriginalPageForSources(
        highlight.pageIndex,
        renderedPage,
        [sourceBlock],
      );

      if (!originalPage) {
        scrollToPage(highlight.pageIndex);
        retry();
        return;
      }

      const targetRect = bboxToRect(
        highlight.bbox,
        resolveBBoxBaseSize(sourceBlock, originalPage),
        renderedPage,
      );
      const viewportLead = Math.min(180, Math.max(72, container.clientHeight * 0.28));
      const maxTop = Math.max(0, container.scrollHeight - container.clientHeight);
      const maxLeft = Math.max(0, container.scrollWidth - container.clientWidth);
      const top = Math.min(Math.max(0, pageElement.offsetTop + targetRect.top - viewportLead), maxTop);
      const left = Math.min(Math.max(0, container.scrollLeft), maxLeft);
      const page = highlight.pageIndex + 1;

      restoringScrollRef.current = true;
      container.scrollTo({
        top,
        left,
        behavior: smoothScroll ? 'smooth' : 'auto',
      });
      currentPageRef.current = page;
      setNumberStateIfChanged(setCurrentPage, page);

      window.requestAnimationFrame(() => {
        syncPageHosts();
        window.requestAnimationFrame(syncPageHosts);
      });

      window.setTimeout(() => {
        restoringScrollRef.current = false;
        emitScrollPosition();
      }, smoothScroll ? 280 : 80);
    },
    [
      blockById,
      emitScrollPosition,
      pageHosts,
      resolveOriginalPageForSources,
      scrollToPage,
      smoothScroll,
      syncPageHosts,
    ],
  );

  useEffect(() => {
    const container = containerRef.current;

    if (!visible || !container || !onScrollPositionChange || !sourceSignature) {
      return undefined;
    }

    let trailingTimer = 0;
    let scrollPositionFrame = 0;

    const flushLocalScrollPosition = () => {
      scrollPositionFrame = 0;
      updateLocalScrollPosition();
    };

    const handleScroll = () => {
      if (restoringScrollRef.current) {
        return;
      }

      if (hasPendingExternalScrollRestore()) {
        return;
      }

      lastUserScrollAtRef.current = Date.now();

      if (scrollPositionFrame === 0) {
        scrollPositionFrame = window.requestAnimationFrame(flushLocalScrollPosition);
      }

      if (trailingTimer !== 0) {
        window.clearTimeout(trailingTimer);
      }

      trailingTimer = window.setTimeout(() => {
        trailingTimer = 0;
        emitScrollPosition();
      }, SCROLL_EMIT_TRAILING_MS);
    };

    const cancelPendingExternalRestore = beginNavigation;

    container.addEventListener('wheel', cancelPendingExternalRestore, { passive: true });
    container.addEventListener('pointerdown', cancelPendingExternalRestore, { passive: true });
    container.addEventListener('keydown', cancelPendingExternalRestore);
    container.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      if (trailingTimer !== 0) {
        window.clearTimeout(trailingTimer);
      }

      if (scrollPositionFrame !== 0) {
        window.cancelAnimationFrame(scrollPositionFrame);
      }

      container.removeEventListener('scroll', handleScroll);
      container.removeEventListener('wheel', cancelPendingExternalRestore);
      container.removeEventListener('pointerdown', cancelPendingExternalRestore);
      container.removeEventListener('keydown', cancelPendingExternalRestore);

      // Do not measure hidden tab DOM during cleanup. The PDF viewer remains mounted,
      // so tab switching preserves the live scroll position without restoring.
    };
  }, [
    emitScrollPosition,
    beginNavigation,
    hasPendingExternalScrollRestore,
    onScrollPositionChange,
    visible,
    sourceSignature,
    updateLocalScrollPosition,
  ]);

  const clearSelectionCommitTimer = useCallback(() => {
    if (selectionCommitTimerRef.current !== null) {
      window.clearTimeout(selectionCommitTimerRef.current);
      selectionCommitTimerRef.current = null;
    }

    selectionCommitAttemptRef.current = 0;
  }, []);

  const clearPendingBlockSelect = useCallback(() => {
    if (pendingBlockSelectTimerRef.current !== null) {
      window.clearTimeout(pendingBlockSelectTimerRef.current);
      pendingBlockSelectTimerRef.current = null;
    }
  }, []);

  const waitForAnnotationEditorMode = useCallback((mode: number, timeout = 240) => {
    return new Promise<void>((resolve) => {
      const pdfViewer = pdfViewerRef.current;
      const eventBus = eventBusRef.current;

      if (pdfViewer?.annotationEditorMode?.mode === mode || !eventBus?.on || !eventBus?.off) {
        resolve();
        return;
      }

      let settled = false;
      const handleModeChanged = (event: { mode?: number }) => {
        if (event.mode === mode) {
          finish();
        }
      };
      const finish = () => {
        if (settled) {
          return;
        }

        settled = true;
        eventBus.off('annotationeditormodechanged', handleModeChanged);
        window.clearTimeout(timerId);
        resolve();
      };
      const timerId = window.setTimeout(finish, timeout);

      eventBus.on('annotationeditormodechanged', handleModeChanged);
    });
  }, []);

  const emitSelectedText = useCallback(() => {
    if (!activeRef.current || !onTextSelect || editorToolRef.current !== 'none') {
      return false;
    }

    const selection = getScopedSelectionPayload(containerRef.current);

    if (!selection) {
      lastSelectionRef.current = null;
      return false;
    }

    const now = Date.now();

    if (
      lastSelectionRef.current &&
      lastSelectionRef.current.text === selection.text &&
      now - lastSelectionRef.current.emittedAt < 250
    ) {
      return true;
    }

    lastSelectionRef.current = {
      text: selection.text,
      emittedAt: now,
    };
    onTextSelect(selection);
    return true;
  }, [onTextSelect]);

  const scheduleSelectionCommit = useCallback(
    (delay = PDF_SELECTION_COMMIT_RETRY_DELAYS[0], attempt = 0) => {
      if (!active || !onTextSelect || editorToolRef.current !== 'none') {
        return;
      }

      if (selectionCommitTimerRef.current !== null) {
        window.clearTimeout(selectionCommitTimerRef.current);
        selectionCommitTimerRef.current = null;
      }

      selectionCommitAttemptRef.current = attempt;
      selectionCommitTimerRef.current = window.setTimeout(() => {
        selectionCommitTimerRef.current = null;
        const committed = emitSelectedText();

        if (committed) {
          selectionCommitAttemptRef.current = 0;
          return;
        }

        const nextAttempt = selectionCommitAttemptRef.current + 1;
        const nextDelay = PDF_SELECTION_COMMIT_RETRY_DELAYS[nextAttempt];

        if (
          nextDelay !== undefined &&
          hasActiveTextSelection() &&
          editorToolRef.current === 'none' &&
          activeRef.current
        ) {
          scheduleSelectionCommit(nextDelay, nextAttempt);
          return;
        }

        selectionCommitAttemptRef.current = 0;
      }, delay);
    },
    [active, emitSelectedText, onTextSelect],
  );

  const handleDeleteSelected = useCallback(() => {
    const uiManager = annotationEditorUiManagerRef.current;

    if (uiManager?.delete) {
      uiManager.delete();
      return;
    }

    eventBusRef.current?.dispatch?.('editingaction', {
      source: pdfViewerRef.current,
      name: 'delete',
    });
  }, []);

  const handleCreatePdfHighlight = useCallback(async () => {
    const pdfViewer = pdfViewerRef.current;
    const uiManager = annotationEditorUiManagerRef.current;

    if (!pdfViewer || !uiManager) {
      setDocumentError(
        lRef.current('PDF annotation tools are not ready yet.', 'PDF annotation tools are not ready yet.'),
      );
      return;
    }

    if (!selectionBelongsToContainer(containerRef.current) || !hasActiveTextSelection()) {
      setDocumentError(
        lRef.current(
          'Select text in the PDF before creating a highlight.',
          'Select text in the PDF before creating a highlight.',
        ),
      );
      return;
    }

    try {
      setDocumentError('');
      setActiveColorTool('highlight');
      clearSelectionCommitTimer();
      clearPendingBlockSelect();

      pdfViewer.annotationEditorMode = {
        mode: AnnotationEditorType.HIGHLIGHT,
        isFromKeyboard: false,
      };
      await waitForAnnotationEditorMode(AnnotationEditorType.HIGHLIGHT);

      uiManager.highlightSelection('paperquay_toolbar');

      pdfViewer.annotationEditorMode = {
        mode: AnnotationEditorType.NONE,
        isFromKeyboard: false,
      };
      await waitForAnnotationEditorMode(AnnotationEditorType.NONE);
      setBooleanStateIfChanged(setHasLiveTextSelection, false);
    } catch (highlightError) {
      setDocumentError(
        highlightError instanceof Error
          ? highlightError.message
          : lRef.current('创建 PDF 高亮失败', 'Failed to create the PDF highlight'),
      );
    }
  }, [
    clearPendingBlockSelect,
    clearSelectionCommitTimer,
    waitForAnnotationEditorMode,
  ]);

  useEffect(() => {
    persistPdfAnnotationToolColors(annotationColors);
  }, [annotationColors]);

  useEffect(() => {
    try {
      localStorage.setItem(PDF_THUMBNAILS_COLLAPSED_STORAGE_KEY, String(thumbnailsCollapsed));
    } catch { /* Keep the panel usable without local storage. */ }
  }, [thumbnailsCollapsed]);

  useEffect(() => {
    localStorage.setItem(
      PDF_READING_HEATMAP_BAR_VISIBLE_STORAGE_KEY,
      String(readingHeatmapBarVisible),
    );
  }, [readingHeatmapBarVisible]);

  useEffect(() => {
    pageThumbnailsRef.current = pageThumbnails;
  }, [pageThumbnails]);



  useEffect(() => {
    if (!annotationEditorReadyRef.current) {
      return;
    }

    applyPdfAnnotationToolColors(annotationEditorUiManagerRef.current, annotationColors);
  }, [annotationColors]);

  const handleSave = useCallback(async () => {
    const pdfDocument = pdfDocumentRef.current;

    if (!pdfDocument || saving) {
      return;
    }

    try {
      setSaving(true);
      setDocumentError('');
      setSaveMessage('');

      const sourcePath = source?.kind === 'local-path' ? source.path : '';
      const exportDirectory = defaultSaveDirectory.trim();
      const protectedSourcePath = originalPdfPath.trim();
      const suggestedFileName = buildAnnotatedFileName(
        currentPdfName || (sourcePath ? getFileNameFromPath(sourcePath) : 'document.pdf'),
      );
      const targetPath = sourcePath
        ? exportDirectory
          ? buildPathInDirectory(exportDirectory, suggestedFileName)
          : buildAnnotatedSiblingPath(sourcePath)
        : await selectSavePdfPath({
            suggestedFileName,
            initialDirectory:
              exportDirectory || (sourcePath ? getParentDirectory(sourcePath) : undefined),
          });

      if (!targetPath) {
        setSaveMessage(lRef.current('已取消导出批注版 PDF', 'Annotated PDF export canceled'));
        return;
      }

      if (
        protectedSourcePath &&
        normalizePathForCompare(targetPath) === normalizePathForCompare(protectedSourcePath)
      ) {
        throw new Error('Cannot overwrite the original PDF. Save annotations to a separate file.');
      }

      const nextBytes = await pdfDocument.saveDocument();

      if (pdfDocumentRef.current !== pdfDocument) {
        return;
      }

      await approveWritePath(targetPath);
      await writeLocalBinaryFile(targetPath, new Uint8Array(nextBytes));
      const updatingCurrentAnnotatedFile =
        sourcePath && normalizePathForCompare(targetPath) === normalizePathForCompare(sourcePath);
      setSaveMessage(
        updatingCurrentAnnotatedFile
          ? `Updated annotated PDF: ${targetPath}`
          : exportDirectory
            ? `Saved annotated PDF to the paper project folder: ${targetPath}`
            : sourcePath
              ? `Saved annotated PDF next to the original file: ${targetPath}`
              : `Exported annotated PDF: ${targetPath}`,
      );
      onSaveSuccess?.(targetPath);
    } catch (saveError) {
      setDocumentError(
        saveError instanceof Error
          ? saveError.message
          : lRef.current('导出批注版 PDF 失败', 'Failed to export the annotated PDF'),
      );
    } finally {
      setSaving(false);
    }
  }, [currentPdfName, defaultSaveDirectory, onSaveSuccess, originalPdfPath, saving, source]);

  const fitPdfToPane = useCallback(() => {
    const viewer = pdfViewerRef.current;
    const pane = containerRef.current;
    const mode = scaleModeRef.current;
    if (!visibleRef.current || !viewer?.pagesCount || !pane?.clientWidth || !pane.clientHeight || mode === 'custom') return;
    viewer.currentScaleValue = mode;
    refreshPdfViewerLayout();
  }, [refreshPdfViewerLayout]);

  useLayoutEffect(() => {
    // The navigation sidebar can join the layout when the page count
    // arrives. Fit before following a link: a deferred PDF.js resize would
    // otherwise cancel the jump and scroll back to its previous location.
    // Continuous split-pane drags are still coalesced below.
    if (visible && pagesReady) fitPdfToPane();
  }, [visible, pagesReady, immersive, roomWidth.wide, thumbnailsCollapsed, cropRequested, fitPdfToPane]);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    const observer = new ResizeObserver(() => {
      window.requestAnimationFrame(() => {
        if (!visibleRef.current) {
          return;
        }

        if (syncPageHosts()) {
          retrySavedScrollRestore();
        }
      });
    });
    const mutationObserver = new MutationObserver(() => {
      window.requestAnimationFrame(() => {
        if (!visibleRef.current) {
          return;
        }

        if (syncPageHosts()) {
          retrySavedScrollRestore();
        }
      });
    });

    resizeObserverRef.current = observer;
    mutationObserverRef.current = mutationObserver;
    syncPageHosts();
    refreshPdfViewerLayout();

    const viewer = viewerRef.current;

    if (viewer) {
      mutationObserver.observe(viewer, {
        childList: true,
      });
    }

    const container = containerRef.current;
    const paneFit = container
      ? createPdfPaneFit(container, () => visibleRef.current ? scaleModeRef.current : null, fitPdfToPane)
      : null;
    const containerResizeObserver = paneFit && new ResizeObserver(paneFit.resize);
    if (container) containerResizeObserver?.observe(container);

    return () => {
      paneFit?.cancel();
      containerResizeObserver?.disconnect();
      observer.disconnect();
      mutationObserver.disconnect();
      observedPageElementsRef.current = new Set();
      resizeObserverRef.current = null;
      mutationObserverRef.current = null;
    };
  }, [visible, fitPdfToPane, refreshPdfViewerLayout, retrySavedScrollRestore, syncPageHosts]);

  useEffect(() => {
    if (!visible || !documentInit) {
      return undefined;
    }

    let firstFrame = 0;
    let secondFrame = 0;

    firstFrame = window.requestAnimationFrame(() => {
      refreshPdfViewerLayout();
      secondFrame = window.requestAnimationFrame(refreshPdfViewerLayout);
    });

    return () => {
      if (firstFrame !== 0) {
        window.cancelAnimationFrame(firstFrame);
      }

      if (secondFrame !== 0) {
        window.cancelAnimationFrame(secondFrame);
      }
    };
  }, [visible, documentInit, refreshPdfViewerLayout]);

  useEffect(() => {
    editorToolRef.current = editorTool;
    const pdfViewer = pdfViewerRef.current;

    if (!pdfViewer || !annotationEditorReadyRef.current) {
      return;
    }

    pdfViewer.annotationEditorMode = {
      mode: resolveToolMode(editorTool),
      isFromKeyboard: false,
    };

    if (editorTool !== 'none') {
      clearSelectionCommitTimer();
      clearPendingBlockSelect();
      window.getSelection()?.removeAllRanges();
      onBlockHover(null);
      setBooleanStateIfChanged(setHasLiveTextSelection, false);
    }
  }, [clearPendingBlockSelect, clearSelectionCommitTimer, editorTool, onBlockHover]);

  useEffect(
    () => () => {
      clearSelectionCommitTimer();
      clearPendingBlockSelect();
    },
    [clearPendingBlockSelect, clearSelectionCommitTimer],
  );

  useEffect(() => {
    if (!active || !hasSelectedEditor) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isEditableTarget(event.target)) {
        return;
      }

      if (event.key !== 'Delete' && event.key !== 'Backspace') {
        return;
      }

      event.preventDefault();
      handleDeleteSelected();
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [active, handleDeleteSelected, hasSelectedEditor]);

  useEffect(() => {
    setPageCount(0);
    pageSizesRef.current = {};
    pendingPageSizeRequestsRef.current.clear();
    setPageSizes({});
    pageHostsRef.current = {};
    setPageHosts({});
    const initialPage = getSavedScrollPage();

    currentPageRef.current = initialPage;
    restoredScrollKeyRef.current = '';
    setNumberStateIfChanged(setCurrentPage, initialPage);
    setStringStateIfChanged(setZoomLabel, '100%');
    setSaveMessage('');
    setDocumentError('');
    setExportOpen(false);
    findQueryRef.current = '';
    setFindBarOpen(false);
    setFindQuery('');
    setFindMatches({ current: 0, total: 0 });
    setFindNotFound(false);
    setFindPending(false);
    clearSelectionCommitTimer();
    clearPendingBlockSelect();
  }, [clearPendingBlockSelect, clearSelectionCommitTimer, documentInit, getSavedScrollPage]);

  useEffect(() => {
    const container = containerRef.current;
    const viewer = viewerRef.current;

    if (!container || !viewer || !documentInit) {
      if (!documentInit) {
        setPageCount(0);
        pageHostsRef.current = {};
        setPageHosts({});
        setNumberStateIfChanged(setCurrentPage, 1);
        setStringStateIfChanged(setZoomLabel, '100%');
      }

      setLoading(false);
      return undefined;
    }

    let cancelled = false;
    let detachTextDocument: (() => void) | undefined;
    setLoading(true);
    setDocumentError('');

    let eventBus: any = null;
    let linkService: any = null;
    let findController: any = null;
    let handleUpdateFindMatchesCount:
      | ((event: { matchesCount?: { current?: number; total?: number } }) => void)
      | null = null;
    let handleUpdateFindControlState:
      | ((event: {
          state?: number;
          matchesCount?: { current?: number; total?: number };
        }) => void)
      | null = null;
    let handlePagesInit: (() => void) | null = null;
    let handlePageChanging: ((event: { pageNumber?: number }) => void) | null = null;
    let handleScaleChanging: ((event: { scale?: number }) => void) | null = null;
    let handlePageRender: ((event: { source?: { canvas?: HTMLCanvasElement; zoomLayer?: HTMLElement } }) => void) | null = null;
    let handlePageRendered: ((event: { source?: { canvas?: HTMLCanvasElement }; cssTransform?: boolean }) => void) | null = null;
    let handleTextLayerRendered: (() => void) | null = null;
    let handleAnnotationEditorUiManager: ((event: { uiManager?: unknown }) => void) | null = null;
    let handleEditorStatesChanged:
      | ((event: { details?: { hasSelectedEditor?: boolean } }) => void)
      | null = null;

    void import('pdfjs-dist/web/pdf_viewer.mjs')
      .then(async ({ EventBus, PDFFindController, PDFLinkService, PDFViewer: PdfJsViewer }) => {
        if (cancelled) {
          return;
        }

        eventBus = new EventBus();
        eventBusRef.current = eventBus;
        linkService = new PDFLinkService({ eventBus });
        findController = new PDFFindController({ eventBus, linkService });
        findControllerRef.current = findController;
        viewer.textContent = '';

        const pdfViewer = new PdfJsViewer({
          container,
          viewer,
          eventBus,
          linkService,
          findController,
          removePageBorders: true,
          annotationMode: AnnotationMode.ENABLE_FORMS,
          annotationEditorMode: AnnotationEditorType.NONE,
          enableHighlightFloatingButton: false,
          annotationEditorHighlightColors: buildPdfJsHighlightColorOptions(),
          enableHWA: true,
          maxCanvasPixels: PDF_VIEWER_MAX_CANVAS_PIXELS,
        } as any);

        pdfViewerRef.current = pdfViewer;
        linkService.setViewer(pdfViewer);

        handleAnnotationEditorUiManager = (event) => {
          annotationEditorReadyRef.current = true;
          annotationEditorUiManagerRef.current = event.uiManager ?? null;
          applyPdfAnnotationToolColors(annotationEditorUiManagerRef.current, annotationColors);

          pdfViewer.annotationEditorMode = {
            mode: resolveToolMode(editorToolRef.current),
            isFromKeyboard: false,
          };
        };

        handleEditorStatesChanged = (event) => {
          setBooleanStateIfChanged(
            setHasSelectedEditor,
            Boolean(event.details?.hasSelectedEditor),
          );
        };

        handlePagesInit = () => {
          primeSavedScrollPage(pdfViewer, pdfViewer.pagesCount);
          scaleModeRef.current = 'page-width';
          setScaleMode('page-width');
          pdfViewer.currentScaleValue = 'page-width';
          pdfViewer.update?.();
          setStringStateIfChanged(setZoomLabel, lRef.current('Fit Width', 'Fit Width'));
          syncPageHosts();
          restoreSavedScroll({ force: true });
          // numPages arrives before the page elements. Publish navigation
          // and dismiss the loading state together, once jumps can land.
          setPageCount(pdfViewer.pagesCount);
          setLoading(false);
          window.requestAnimationFrame(refreshPdfViewerLayout);
        };

        handlePageChanging = (event) => {
          const pageNumber = Math.max(1, Math.round(event.pageNumber ?? 1));
          currentPageRef.current = pageNumber;
          setNumberStateIfChanged(setCurrentPage, pageNumber);
        };

        handleScaleChanging = (event) => {
          const scale = Number(event.scale);
          setStringStateIfChanged(
            setZoomLabel,
            Number.isFinite(scale)
              ? `${Math.round(scale * 100)}%`
              : lRef.current('Fit Width', 'Fit Width'),
          );
        };

        handlePageRender = (event) => {
          const { canvas, zoomLayer } = event.source ?? {};
          // PDF.js exposes a new canvas before its incremental drawing finishes.
          // Keep its existing zoom layer visible until the replacement is ready.
          if (canvas && zoomLayer && !zoomLayer.contains(canvas)) {
            canvas.classList.add('pq-pdf-render-pending');
          }
        };

        handlePageRendered = (event) => {
          if (!event.cssTransform) {
            event.source?.canvas?.classList.remove('pq-pdf-render-pending');
          }
          if (syncPageHosts()) {
            retrySavedScrollRestore();
          }
        };

        handleTextLayerRendered = () => {
          if ((!hasActiveAiLinkRef.current && !activeRef.current) || aiTextLayerRafRef.current !== null) {
            return;
          }
          aiTextLayerRafRef.current = window.requestAnimationFrame(() => {
            aiTextLayerRafRef.current = null;
            setAiTextLayerTick((prev) => prev + 1);
          });
        };

        handleUpdateFindMatchesCount = (event) => {
          if (!findQueryRef.current.trim()) {
            return;
          }
          const current = Number(event.matchesCount?.current ?? 0);
          const total = Number(event.matchesCount?.total ?? 0);
          setFindMatches({ current, total });
          if (total > 0) {
            setFindNotFound(false);
          }
        };

        handleUpdateFindControlState = (event) => {
          if (!findQueryRef.current.trim()) {
            setFindMatches({ current: 0, total: 0 });
            setFindNotFound(false);
            setFindPending(false);
            return;
          }
          const current = Number(event.matchesCount?.current ?? 0);
          const total = Number(event.matchesCount?.total ?? 0);
          setFindMatches({ current, total });
          // PDF.js FindState: FOUND=0, NOT_FOUND=1, WRAPPED=2, PENDING=3
          setFindNotFound(event.state === 1);
          setFindPending(event.state === 3);
        };

        eventBus.on('annotationeditoruimanager', handleAnnotationEditorUiManager);
        eventBus.on('annotationeditorstateschanged', handleEditorStatesChanged);
        eventBus.on('pagesinit', handlePagesInit);
        eventBus.on('pagechanging', handlePageChanging);
        eventBus.on('scalechanging', handleScaleChanging);
        eventBus.on('pagerender', handlePageRender);
        eventBus.on('pagerendered', handlePageRendered);
        eventBus.on('textlayerrendered', handleTextLayerRendered);
        eventBus.on('updatefindmatchescount', handleUpdateFindMatchesCount);
        eventBus.on('updatefindcontrolstate', handleUpdateFindControlState);

        const loadingTask = getDocument(documentInit as any);
        loadingTaskRef.current = loadingTask;
        detachTextDocument = attachTextDocument?.(loadingTask.promise);
        const pdfDocument = await loadingTask.promise;

        if (cancelled) {
          releasePdfDocument(pdfDocument);
          return;
        }

        pdfDocumentRef.current = pdfDocument;
        pdfViewer.setDocument(pdfDocument);
        linkService.setDocument(pdfDocument, null);
        primeSavedScrollPage(pdfViewer, pdfDocument.numPages);
        window.requestAnimationFrame(refreshPdfViewerLayout);
        // pagesinit above unlocks the UI. Observe a first-page failure too
        // so an unreadable document cannot leave the loading mask up.
        await pdfViewer.pagesPromise;
      })
      .catch((loadError: unknown) => {
        if (cancelled) {
          return;
        }

        if (isPdfLifecycleCancellation(loadError)) {
          setLoading(false);
          return;
        }

        setDocumentError(
          loadError instanceof Error
            ? loadError.message
            : lRef.current('PDF 渲染模块加载失败', 'Failed to load the PDF rendering module'),
        );
        setLoading(false);
      });

    return () => {
      cancelled = true;
      detachTextDocument?.();
      annotationEditorReadyRef.current = false;
      annotationEditorUiManagerRef.current = null;
      eventBusRef.current = null;
      setBooleanStateIfChanged(setHasSelectedEditor, false);

      if (eventBus && handleAnnotationEditorUiManager) {
        eventBus.off('annotationeditoruimanager', handleAnnotationEditorUiManager);
      }
      if (eventBus && handleEditorStatesChanged) {
        eventBus.off('annotationeditorstateschanged', handleEditorStatesChanged);
      }
      if (eventBus && handlePagesInit) {
        eventBus.off('pagesinit', handlePagesInit);
      }
      if (eventBus && handlePageChanging) {
        eventBus.off('pagechanging', handlePageChanging);
      }
      if (eventBus && handleScaleChanging) {
        eventBus.off('scalechanging', handleScaleChanging);
      }
      if (eventBus && handlePageRendered) {
        eventBus.off('pagerendered', handlePageRendered);
      }
      if (eventBus && handleTextLayerRendered) {
        eventBus.off('textlayerrendered', handleTextLayerRendered);
      }
      if (aiTextLayerRafRef.current !== null) {
        window.cancelAnimationFrame(aiTextLayerRafRef.current);
        aiTextLayerRafRef.current = null;
      }
      if (eventBus && handlePageRender) {
        eventBus.off('pagerender', handlePageRender);
      }
      if (eventBus && handleUpdateFindMatchesCount) {
        eventBus.off('updatefindmatchescount', handleUpdateFindMatchesCount);
      }
      if (eventBus && handleUpdateFindControlState) {
        eventBus.off('updatefindcontrolstate', handleUpdateFindControlState);
      }
      if (findController) {
        try {
          findController.setDocument(null);
        } catch {
          // Ignore teardown errors from cancelled PDF.js instances.
        }
      }
      findControllerRef.current = null;

      const pdfDocumentToDestroy = pdfDocumentRef.current;
      const pdfViewerToDetach = pdfViewerRef.current;
      detachPdfViewerDocument(pdfViewerToDetach, linkService);
      pdfDocumentRef.current = null;
      pdfViewerRef.current = null;
      pageThumbnailsRef.current = {};
      setPageThumbnails({});
      viewer.textContent = '';

      const loadingTaskToDestroy = loadingTaskRef.current;
      loadingTaskRef.current = null;

      if (pdfDocumentToDestroy) {
        releasePdfDocumentSoon(pdfDocumentToDestroy);
      } else {
        releasePdfLoadingTask(loadingTaskToDestroy);
      }

      setLoading(false);
    };
  }, [documentInit, refreshPdfViewerLayout, attachTextDocument]);

  useEffect(() => {
    const pdfDocument = pdfDocumentRef.current;

    if (!pdfDocument || pageCount <= 0) {
      if (Object.keys(pageThumbnailsRef.current).length > 0) {
        pageThumbnailsRef.current = {};
        setPageThumbnails({});
      }
      return;
    }

    if (!active) {
      return;
    }

    if (thumbnailsCollapsed || navigationMode !== 'pages') return;

    let cancelled = false;
    let activeRenderTask: any = null;
    let activeCanvas: HTMLCanvasElement | null = null;
    let activePage: any = null;
    const isCurrentDocument = () =>
      !cancelled && pdfDocumentRef.current === pdfDocument && isPdfDocumentUsable(pdfDocument);

    const pageIndexes = buildThumbnailPageIndexes(pageCount, thumbnailFocusPage, 10);

    setPageThumbnails((current) => {
      const nextEntries = Object.entries(current).filter(([pageIndex]) =>
        pageIndexes.includes(Number(pageIndex)),
      );

      const next = Object.fromEntries(nextEntries);
      pageThumbnailsRef.current = next;
      return next;
    });

    const renderThumbnails = async () => {
      for (const pageIndex of pageIndexes) {
        if (!isCurrentDocument()) {
          return;
        }

        if (pageThumbnailsRef.current[pageIndex]) {
          continue;
        }

        let page: any = null;
        let canvas: HTMLCanvasElement | null = null;

        try {
          page = await pdfDocument.getPage(pageIndex + 1);
          activePage = page;

          if (!isCurrentDocument()) {
            return;
          }

          const viewport = page.getViewport({ scale: 1 });
          const targetWidth = 320;
          const scale = targetWidth / Math.max(viewport.width, 1);
          const thumbnailViewport = page.getViewport({ scale });
          canvas = document.createElement('canvas');
          activeCanvas = canvas;
          const context = canvas.getContext('2d', { alpha: false });

          if (!context) {
            continue;
          }

          canvas.width = Math.max(1, Math.floor(thumbnailViewport.width));
          canvas.height = Math.max(1, Math.floor(thumbnailViewport.height));
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);

          const renderTask = page.render({
            canvasContext: context,
            viewport: thumbnailViewport,
          });

          activeRenderTask = renderTask;
          await renderTask.promise;
          activeRenderTask = null;

          if (!isCurrentDocument()) {
            return;
          }

          const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.78);

          setPageThumbnails((current) => {
            if (!isCurrentDocument() || current[pageIndex] === thumbnailUrl) {
              return current;
            }

            const next = {
              ...current,
              [pageIndex]: thumbnailUrl,
            };
            pageThumbnailsRef.current = next;
            return next;
          });
        } catch (thumbnailError) {
          if (!isCurrentDocument() || isPdfLifecycleCancellation(thumbnailError)) {
            return;
          }
        } finally {
          activeRenderTask = null;
          if (canvas) {
            releaseCanvas(canvas);
          }
          page?.cleanup?.();
          if (activeCanvas === canvas) {
            activeCanvas = null;
          }
          if (activePage === page) {
            activePage = null;
          }
        }
      }
    };

    void renderThumbnails();

    return () => {
      cancelled = true;
      try {
        activeRenderTask?.cancel?.();
      } catch {
        // Best-effort cancellation for stale PDF.js thumbnail renders.
      }
      if (activeCanvas) {
        releaseCanvas(activeCanvas);
        activeCanvas = null;
      }
      try {
        activePage?.cleanup?.();
      } catch {
        // Best-effort PDF.js page cleanup.
      }
      activePage = null;
    };
  }, [active, documentInit, navigationMode, pageCount, thumbnailFocusPage, thumbnailsCollapsed]);

  useEffect(() => {
    if (!active || !activeHighlight || highlightScrollSignal === lastHandledHighlightSignalRef.current) {
      return;
    }

    lastHandledHighlightSignalRef.current = highlightScrollSignal;

    window.requestAnimationFrame(() => {
      scrollToHighlight(activeHighlight);
    });
  }, [active, activeHighlight, highlightScrollSignal, scrollToHighlight]);

  useEffect(() => {
    if (!active) {
      return;
    }

    for (const pageIndex of overlayPageIndexes) {
      const host = pageHosts[pageIndex];

      if (!host) {
        continue;
      }

      const renderedPage = {
        width: host.width,
        height: host.height,
      };

      if (renderedPage.width <= 0 || renderedPage.height <= 0) {
        continue;
      }

      const originalPage = resolveOverlayOriginalPage(
        pageSizes[pageIndex],
        renderedPage,
        resolvePageOverlaySources(pageIndex),
      );

      if (!originalPage) {
        requestPageSize(pageIndex);
      }
    }
  }, [
    active,
    overlayPageIndexes,
    pageHosts,
    pageSizes,
    requestPageSize,
    resolvePageOverlaySources,
  ]);

  useEffect(() => {
    if (!active || !onTextSelect) {
      return undefined;
    }

    const isEventInsideContainer = (event: Event) => {
      const container = containerRef.current;
      const target = event.target;

      return Boolean(container && target instanceof Node && container.contains(target));
    };

    const handleSelectionStart = (event: MouseEvent | PointerEvent) => {
      selectionStartedInsideRef.current = isEventInsideContainer(event);

      if (selectionStartedInsideRef.current) {
        clearPendingBlockSelect();
      }
    };

    const handleMouseSelectionCommit = (event: MouseEvent) => {
      if (editorToolRef.current !== 'none') {
        return;
      }

      const shouldReadSelection =
        selectionStartedInsideRef.current || isEventInsideContainer(event);

      selectionStartedInsideRef.current = false;

      if (!shouldReadSelection) {
        return;
      }

      clearPendingBlockSelect();
      scheduleSelectionCommit();
    };

    const handleKeyboardSelectionCommit = (event: KeyboardEvent) => {
      if (editorToolRef.current !== 'none') {
        return;
      }

      if (!isEventInsideContainer(event)) {
        return;
      }

      scheduleSelectionCommit();
    };

    const handleSelectionChange = () => {
      const selectionInside = selectionBelongsToContainer(containerRef.current);
      const activeSelectionInside = selectionInside && hasActiveTextSelection();
      if (!activeSelectionInside) lastSelectionRef.current = null;
      setBooleanStateIfChanged(
        setHasLiveTextSelection,
        activeSelectionInside,
      );

      if (editorToolRef.current !== 'none') {
        return;
      }

      if (activeSelectionInside) {
        clearPendingBlockSelect();
        scheduleSelectionCommit(180);
        return;
      }

      if (!selectionStartedInsideRef.current && !selectionInside) {
        return;
      }

      clearPendingBlockSelect();
    };

    document.addEventListener('pointerdown', handleSelectionStart);
    document.addEventListener('mousedown', handleSelectionStart);
    document.addEventListener('mouseup', handleMouseSelectionCommit);
    document.addEventListener('keyup', handleKeyboardSelectionCommit);
    document.addEventListener('selectionchange', handleSelectionChange);

    return () => {
      setBooleanStateIfChanged(setHasLiveTextSelection, false);
      document.removeEventListener('pointerdown', handleSelectionStart);
      document.removeEventListener('mousedown', handleSelectionStart);
      document.removeEventListener('mouseup', handleMouseSelectionCommit);
      document.removeEventListener('keyup', handleKeyboardSelectionCommit);
      document.removeEventListener('selectionchange', handleSelectionChange);
    };
  }, [active, clearPendingBlockSelect, onTextSelect, scheduleSelectionCommit]);

  useEffect(() => {
    const viewer = viewerRef.current;

    if (!active || !viewer) {
      return undefined;
    }

    let pendingHoverBlock: PositionedMineruBlock | null = null;
    let hoverAnimationFrame: number | null = null;

    const flushBlockHover = () => {
      hoverAnimationFrame = null;

      const block = pendingHoverBlock;
      pendingHoverBlock = null;
      const nextBlockId = block?.blockId ?? null;

      if (hoveredBlockIdRef.current === nextBlockId) {
        return;
      }

      hoveredBlockIdRef.current = nextBlockId;
      onBlockHover(block);
    };

    const emitBlockHover = (block: PositionedMineruBlock | null) => {
      const nextBlockId = block?.blockId ?? null;
      const pendingBlockId = pendingHoverBlock?.blockId ?? null;

      if (
        (hoverAnimationFrame === null && hoveredBlockIdRef.current === nextBlockId) ||
        (hoverAnimationFrame !== null && pendingBlockId === nextBlockId)
      ) {
        return;
      }

      pendingHoverBlock = block;

      if (hoverAnimationFrame !== null) {
        return;
      }

      hoverAnimationFrame = window.requestAnimationFrame(flushBlockHover);
    };

    const getPointerPageTarget = (event: PointerEvent | MouseEvent) =>
      getPageTargetFromEvent(event.target, event.clientX, event.clientY, viewer);

    const getPointerRenderedPage = (pageTarget: ReturnType<typeof getPageTargetFromEvent>) => {
      if (!pageTarget) {
        return null;
      }

      return pageHosts[pageTarget.pageIndex] ?? getRenderedPageSize(pageTarget.pageElement);
    };

    const resolvePointerBlockHit = (event: MouseEvent | PointerEvent) => {
      const pageTarget = getPointerPageTarget(event);

      if (!pageTarget) {
        return null;
      }

      const renderedPage = getPointerRenderedPage(pageTarget);

      if (!renderedPage) {
        return null;
      }

      const pageBlocks = blocksByPage.get(pageTarget.pageIndex) ?? [];
      const originalPage = resolveOriginalPageForSources(
        pageTarget.pageIndex,
        renderedPage,
        pageBlocks,
      );

      if (!originalPage) {
        return null;
      }

      const hit = resolvePdfBlockHitByPoint(
        event.clientX,
        event.clientY,
        pageTarget.pageElement,
        pageBlocks,
        originalPage,
        renderedPage,
        resolveBlockContentSource,
        hasTranslatableBlockText,
      );

      if (!hit) {
        return null;
      }

      return {
        block: hit.block,
        anchorBlock: hit.anchorBlock,
        anchorClientRect: resolveBlockClientRect(
          pageTarget.pageElement,
          hit.anchorBlock,
          originalPage,
          renderedPage,
        ),
        pdfLocation: buildBlockPdfLocation(hit.anchorBlock),
      };
    };

    const handlePointerDown = (event: PointerEvent) => {
      clearPendingBlockSelect();

      if (editorToolRef.current !== 'none') {
        pointerStartRef.current = null;
        emitBlockHover(null);
        return;
      }

      if (isAnnotationUiTarget(event.target)) {
        return;
      }

      const pageTarget = getPointerPageTarget(event);

      if (!pageTarget) {
        pointerStartRef.current = null;
        return;
      }

      pointerStartRef.current = {
        x: event.clientX,
        y: event.clientY,
      };
    };

    const handlePointerMove = (event: PointerEvent) => {
      if (editorToolRef.current !== 'none') {
        emitBlockHover(null);
        return;
      }

      if (event.buttons !== 0 || hasActiveTextSelection() || isAnnotationUiTarget(event.target)) {
        return;
      }

      const pageTarget = getPointerPageTarget(event);

      if (!pageTarget) {
        emitBlockHover(null);
        return;
      }

      const pageBlocks = blocksByPage.get(pageTarget.pageIndex) ?? [];
      const renderedPage = getPointerRenderedPage(pageTarget);

      if (!renderedPage) {
        emitBlockHover(null);
        return;
      }

      const originalPage = resolveOriginalPageForSources(
        pageTarget.pageIndex,
        renderedPage,
        pageBlocks,
      );

      if (!originalPage) {
        emitBlockHover(null);
        return;
      }

      const hit = resolvePdfBlockHitByPoint(
        event.clientX,
        event.clientY,
        pageTarget.pageElement,
        pageBlocks,
        originalPage,
        renderedPage,
        resolveBlockContentSource,
        hasTranslatableBlockText,
      );

      emitBlockHover(hit?.block ?? null);
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (editorToolRef.current !== 'none') {
        pointerStartRef.current = null;
        return;
      }

      const pageTarget = getPointerPageTarget(event);

      if (!pageTarget) {
        pointerStartRef.current = null;
        return;
      }

      if (isAnnotationUiTarget(event.target)) {
        pointerStartRef.current = null;
        return;
      }

      const renderedPage = getPointerRenderedPage(pageTarget);

      if (!renderedPage) {
        pointerStartRef.current = null;
        return;
      }

      const pointerStart = pointerStartRef.current;
      pointerStartRef.current = null;

      if (pointerStart) {
        const movement = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);

        if (movement > 4) {
          return;
        }
      }

      if (hasActiveTextSelection()) {
        return;
      }

      const pageBlocks = blocksByPage.get(pageTarget.pageIndex) ?? [];
      const originalPage = resolveOriginalPageForSources(
        pageTarget.pageIndex,
        renderedPage,
        pageBlocks,
      );

      if (!originalPage) {
        return;
      }

      const hit = resolvePdfBlockHitByPoint(
        event.clientX,
        event.clientY,
        pageTarget.pageElement,
        pageBlocks,
        originalPage,
        renderedPage,
        resolveBlockContentSource,
        hasTranslatableBlockText,
      );

      if (hit) {
        const anchorClientRect = resolveBlockClientRect(
          pageTarget.pageElement,
          hit.anchorBlock,
          originalPage,
          renderedPage,
        );

        clearPendingBlockSelect();
        pendingBlockSelectTimerRef.current = window.setTimeout(() => {
          pendingBlockSelectTimerRef.current = null;

          if (hasActiveTextSelection()) {
            return;
          }

          onBlockSelect(hit.block, {
            anchorClientX: event.clientX,
            anchorClientY: event.clientY,
            anchorClientRect,
            placement: 'bottom',
            pdfLocation: buildBlockPdfLocation(hit.anchorBlock),
          });
        }, 48);
      }
    };

    const handleClick = (event: MouseEvent) => {
      if (editorToolRef.current !== 'none') {
        return;
      }

      if (isAnnotationUiTarget(event.target) || hasActiveTextSelection()) {
        return;
      }

      const pageTarget = getPointerPageTarget(event);

      if (!pageTarget) {
        return;
      }

      const renderedPage = getPointerRenderedPage(pageTarget);

      if (!renderedPage) {
        return;
      }

      const pageBlocks = blocksByPage.get(pageTarget.pageIndex) ?? [];
      const originalPage = resolveOriginalPageForSources(
        pageTarget.pageIndex,
        renderedPage,
        pageBlocks,
      );

      if (!originalPage) {
        return;
      }

      const hit = resolvePdfBlockHitByPoint(
        event.clientX,
        event.clientY,
        pageTarget.pageElement,
        pageBlocks,
        originalPage,
        renderedPage,
        resolveBlockContentSource,
        hasTranslatableBlockText,
      );

      if (!hit) {
        return;
      }

      clearPendingBlockSelect();
      if (blockClickOpensQuickActions) {
        (event as MouseEvent & { paperQuayPdfBlockSelectClick?: boolean }).paperQuayPdfBlockSelectClick = true;
      }
      onBlockSelect(hit.block, {
        anchorClientX: event.clientX,
        anchorClientY: event.clientY,
        anchorClientRect: resolveBlockClientRect(
          pageTarget.pageElement,
          hit.anchorBlock,
          originalPage,
          renderedPage,
        ),
        placement: 'bottom',
        pdfLocation: buildBlockPdfLocation(hit.anchorBlock),
      });
    };

    const handleContextMenu = (event: MouseEvent) => {
      if (!onAddBlockToNote || editorToolRef.current !== 'none') {
        return;
      }

      if (isAnnotationUiTarget(event.target) || hasActiveTextSelection()) {
        return;
      }

      const result = resolvePointerBlockHit(event);

      if (!result) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      clearPendingBlockSelect();
      setBlockContextMenu({
        block: result.anchorBlock,
        x: event.clientX,
        y: event.clientY,
        anchorClientRect: result.anchorClientRect,
      });
    };

    const handlePointerLeave = (event: PointerEvent) => {
      const relatedTarget = event.relatedTarget;

      if (relatedTarget instanceof Node && viewer.contains(relatedTarget)) {
        return;
      }

      emitBlockHover(null);
    };

    viewer.addEventListener('pointerdown', handlePointerDown);
    viewer.addEventListener('pointermove', handlePointerMove);
    viewer.addEventListener('pointerup', handlePointerUp);
    viewer.addEventListener('pointerleave', handlePointerLeave);
    viewer.addEventListener('click', handleClick, true);
    viewer.addEventListener('contextmenu', handleContextMenu, true);

    return () => {
      if (hoverAnimationFrame !== null) {
        window.cancelAnimationFrame(hoverAnimationFrame);
      }

      pendingHoverBlock = null;
      if (hoveredBlockIdRef.current !== null) {
        hoveredBlockIdRef.current = null;
        onBlockHover(null);
      }

      viewer.removeEventListener('pointerdown', handlePointerDown);
      viewer.removeEventListener('pointermove', handlePointerMove);
      viewer.removeEventListener('pointerup', handlePointerUp);
      viewer.removeEventListener('pointerleave', handlePointerLeave);
      viewer.removeEventListener('click', handleClick, true);
      viewer.removeEventListener('contextmenu', handleContextMenu, true);
    };
  }, [
    active,
    blockClickOpensQuickActions,
    blocksByPage,
    clearPendingBlockSelect,
    onBlockHover,
    onBlockSelect,
    onAddBlockToNote,
    pageHosts,
    buildBlockPdfLocation,
    hasTranslatableBlockText,
    resolveBlockContentSource,
    resolveOriginalPageForSources,
  ]);

  useEffect(() => {
    const container = containerRef.current;

    if (!active || !container) {
      return undefined;
    }

    const handleWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) {
        return;
      }

      event.preventDefault();

      if (event.deltaY === 0) {
        return;
      }

      // Let PDF.js preserve the point under the pointer without a scroll animation.
      const options = {
        origin: [event.clientX, event.clientY],
        drawingDelay: PDF_WHEEL_ZOOM_DRAWING_DELAY_MS,
      };
      const page = Array.from(
        viewerRef.current?.querySelectorAll<HTMLDivElement>('.page') ?? [],
      ).find((element) => {
        const rect = element.getBoundingClientRect();
        return event.clientY >= rect.top && event.clientY <= rect.bottom;
      });
      const before = page?.getBoundingClientRect();
      const anchor = before && before.width > 0 && before.height > 0
        ? {
            x: (event.clientX - before.left) / before.width,
            y: (event.clientY - before.top) / before.height,
          }
        : null;

      if (event.deltaY < 0) {
        scaleModeRef.current = 'custom';
        setScaleMode('custom');
        pdfViewerRef.current?.increaseScale?.(options);
      } else {
        scaleModeRef.current = 'custom';
        setScaleMode('custom');
        pdfViewerRef.current?.decreaseScale?.(options);
      }

      // Correct for container padding and page rounding using the actual page geometry.
      // Apply in the same event so no intermediate position is painted or restored later.
      if (page && anchor) {
        const after = page.getBoundingClientRect();
        container.scrollLeft += after.left + anchor.x * after.width - event.clientX;
        container.scrollTop += after.top + anchor.y * after.height - event.clientY;
        pdfViewerRef.current?.update?.();
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      container.removeEventListener('wheel', handleWheel);
    };
  }, [active, documentInit]);

  const restoreReadingPosition = useCallback((position: PdfScrollPosition) => {
    beginNavigation();
    const previous = scrollPositionRef.current;
    scrollPositionRef.current = { ...position, updatedAt: Date.now() };
    if (!applySavedScrollPosition({ force: true })) {
      scrollPositionRef.current = previous;
      return false;
    }
    readingPageRef.current = position.readingPage ?? position.page;
    onClearAiPinnedTarget?.();
    emitScrollPosition();
    return true;
  }, [applySavedScrollPosition, beginNavigation, emitScrollPosition, onClearAiPinnedTarget]);
  const { remember, controls: sourceHistoryControls } = usePdfSourceHistory(
    active, sourceSignature, buildCurrentScrollPosition, restoreReadingPosition,
  );
  const [sectionJump, setSectionJump] = useState<{ section: PdfSection; epoch: number; excerpt?: string } | null>(null);
  const handleNavigate = useCallback((target: PdfNavigationTarget) => {
    remember();
    beginNavigation();
    onClearAiPinnedTarget?.();
    setOpenAnnotation(null);
    setSectionJump(null);
    if (target.kind === 'annotation') {
      const mark = target.annotation;
      scrollToHighlight(mark);
      onAnnotationSelect?.(mark.id);
      if (mark.blockType === 'buddy-note') setOpenAnnotation({ id: mark.id });
      return;
    }
    if (target.kind === 'reference') {
      const { place, ratio } = target;
      const container = containerRef.current;
      const host = pageHosts[place.page - 1]?.element;
      if (container && host && ratio != null) {
        const rect = host.getBoundingClientRect();
        const top = container.scrollTop + rect.top - container.getBoundingClientRect().top +
          rect.height * ratio - container.clientHeight / 2;
        container.scrollTo({ top, behavior: smoothScroll ? 'smooth' : 'instant' });
      } else {
        scrollToPage(place.page - 1);
        setSectionJump({
          section: { page: place.page, title: place.text.split('\n')[0], depth: 0 },
          excerpt: place.text, epoch: restoreEpoch.current,
        });
      }
      return;
    }
    if (target.kind === 'section') {
      const { section } = target;
      const dest = section.destination;
      const viewer = pdfViewerRef.current;
      const type = dest?.[1] as { name?: string } | undefined;
      if (dest && type?.name && /^(XYZ|Fit[BHV]?|FitB[HV]|FitR)$/.test(type.name) && viewer?.scrollPageIntoView) {
        try {
          viewer.scrollPageIntoView({ pageNumber: section.page, destArray: dest, ignoreDestinationZoom: true });
          return;
        } catch { /* Fall back to the physical page and match the title in its text layer. */ }
      }
      scrollToPage(section.page - 1);
      setSectionJump({ section, epoch: restoreEpoch.current });
      return;
    }
    const position = target.kind === 'bookmark' ? target.bookmark : target;
    if (position.ratio != null) {
      const { page, ratio } = position;
      const host = pageHosts[page - 1]?.element;
      const container = containerRef.current;
      if (host && container) {
        const bounds = host.getBoundingClientRect();
        const top = container.scrollTop + bounds.top - container.getBoundingClientRect().top +
          bounds.height * ratio - container.clientHeight / 2;
        container.scrollTo({ top, behavior: smoothScroll ? 'smooth' : 'instant' });
        return;
      }
    }
    scrollToPage(position.page - 1);
  }, [beginNavigation, onAnnotationSelect, onClearAiPinnedTarget, pageHosts, remember, scrollToHighlight, scrollToPage, smoothScroll]);

  // A distant page's text layer may not exist until PDF.js scrolls it into view.
  // Resolve the heading once, or stop immediately on further user navigation.
  useEffect(() => {
    if (!active || !sectionJump) return;
    if (sectionJump.epoch !== restoreEpoch.current) {
      setSectionJump(null);
      return;
    }
    const { section } = sectionJump;
    const host = pageHosts[section.page - 1]?.element;
    if (!host) return;
    const layer = host.querySelector('.textLayer');
    if (!layer) return;
    const spans = Array.from(layer.querySelectorAll<HTMLElement>('span'))
      .filter(span => !span.childElementCount && span.textContent?.trim());
    if (!spans.length) return;
    const lines = spans.map(span => span.textContent ?? '');
    const match = sectionJump.excerpt ? findQuoteFragments(lines, sectionJump.excerpt)[0] : undefined;
    const found = match?.index ?? headingSpanIndex(lines, section.title);
    if (found >= 0) {
      const hit = spans[found];
      const container = containerRef.current;
      if (container) {
        const distance = hit.getBoundingClientRect().top - container.getBoundingClientRect().top;
        const top = container.scrollTop + distance -
          (sectionJump.excerpt ? container.clientHeight * .48 : Math.min(118, container.clientHeight * .18));

        const pageTop = container.scrollTop + host.getBoundingClientRect().top - container.getBoundingClientRect().top;
        container.scrollTo({ top: Math.max(pageTop, top), behavior: smoothScroll ? 'smooth' : 'instant' });
      }
      setSectionJump(null);
    }
  }, [active, aiTextLayerTick, pageHosts, sectionJump, smoothScroll]);

  const lastJumpToPageNonceRef = useRef<number | null>(null);

  const comparison = usePdfComparison({
    active: active && pagesReady,
    source: sourceSignature,
    workspaceId: navigationId,
    taking: !!cropRequested,
    onStart: onCropRequestedChange && (() => {
      setEditorTool('none');
      showSource();
      onCropRequestedChange(cropRequested === 'pin' ? false : 'pin');
    }),
    onJump: (page, ratio) => handleNavigate({ kind: 'page', page, ratio }),
    onAdd: onPdfCrop && (shot => onPdfCrop(shot, 'pin')),
  });
  const showSource = () => {
    const panel = containerRef.current?.closest('.pq-navigation-frame')?.querySelector('.pq-pdf-navigation');
    if (panel && getComputedStyle(panel).position === 'absolute') setThumbnailsCollapsed(true);
    onRevealPdf?.();
  };
  const references = usePdfReferences({
    onPin: shot => { showSource(); comparison.pin(shot); },
    active: active && !cropRequested,
    hoverEnabled: editorTool === 'none' && !hasLiveTextSelection,
    containerRef, index: navigationIndex, pdf: pdfDocumentRef.current,
    onLocate: (place, ratio) => {
      showSource();
      handleNavigate({ kind: 'reference', place, ratio });
    },
    onAttach: onPdfCrop && (attachment => onPdfCrop(attachment, 'reference')),
  });
  const openReference = references.open;
  useEffect(() => {
    if (!active || !pagesReady || !jumpToPageSignal || jumpToPageSignal.nonce === lastJumpToPageNonceRef.current) {
      return;
    }

    lastJumpToPageNonceRef.current = jumpToPageSignal.nonce;
    if (jumpToPageSignal.pageIndex < 0 || jumpToPageSignal.pageIndex >= pageCount) {
      setSaveMessage(lRef.current('当前 PDF 没有这一页，请核对文件版本。', 'Page not found. Check this PDF version.'));
      return;
    }
    if (jumpToPageSignal.reference && navigationIndex && !cropRequested) {
      const refs = referenceIndex(navigationIndex);
      const item = refs.resolve(jumpToPageSignal.reference, jumpToPageSignal.pageIndex + 1);
      if (item) {
        openReference(item, refs.entries.filter(row => row.kind === item.kind));
        return;
      }
    }
    remember();
    scrollToPage(jumpToPageSignal.pageIndex);
  }, [active, jumpToPageSignal, pagesReady, pageCount, remember, scrollToPage, navigationIndex, cropRequested, openReference]);

  useEffect(() => {
    setOpenAnnotation((current) =>
      current && annotations.some((item) => item.id === current.id) ? current : null,
    );
  }, [annotations]);

  const dispatchPdfFind = useCallback(
    (
      type: '' | 'again' | 'casesensitivitychange',
      query: string,
      options?: { caseSensitive?: boolean; findPrevious?: boolean },
    ) => {
      const eventBus = eventBusRef.current;
      if (!eventBus) {
        return;
      }
      const trimmed = query.trim();
      if (!trimmed) {
        setFindMatches({ current: 0, total: 0 });
        setFindNotFound(false);
        setFindPending(false);
        eventBus.dispatch('findbarclose', { source: null });
        return;
      }
      eventBus.dispatch('find', {
        source: null,
        type,
        query,
        phraseSearch: true,
        caseSensitive: options?.caseSensitive ?? findCaseSensitiveRef.current,
        entireWord: false,
        highlightAll: true,
        findPrevious: Boolean(options?.findPrevious),
      });
    },
    [],
  );

  const handleOpenFind = useCallback(() => {
    if (!pdfDocumentRef.current) {
      return;
    }
    const container = containerRef.current;
    const selection = window.getSelection();
    const selectedText =
      container && selection && selectionBelongsToContainer(container)
        ? selection.toString().replace(/\s+/g, ' ').trim()
        : '';

    setFindBarOpen(true);
    setFindFocusNonce((current) => current + 1);

    if (selectedText && selectedText.length <= 120) {
      findQueryRef.current = selectedText;
      setFindQuery(selectedText);
      dispatchPdfFind('', selectedText);
    } else if (findQueryRef.current.trim()) {
      dispatchPdfFind('', findQueryRef.current);
    }
  }, [dispatchPdfFind]);

  usePageCommands(active && pagesReady, () => [{
    id: 'find', title: l('在 PDF 中查找', 'Find in PDF'), Icon: Search, subtitle: 'Ctrl+F',
    keywords: '论文内搜索 查找 全文 find pdf search', run: handleOpenFind,
  }, ...(hasSelectionMarks && !saving ? [{
    id: 'export-copy', title: l('导出带标记的 PDF 副本', 'Save a marked PDF copy'), Icon: Download,
    keywords: '划词 高亮 下划线 保存 导出 pdf copy highlights underlines export', run: () => setExportOpen(true),
  }] : [])]);

  const handleFindQueryChange = useCallback(
    (nextQuery: string) => {
      findQueryRef.current = nextQuery;
      setFindQuery(nextQuery);
      dispatchPdfFind('', nextQuery);
    },
    [dispatchPdfFind],
  );

  const handleToggleFindCaseSensitive = useCallback(() => {
    const nextCase = !findCaseSensitiveRef.current;
    findCaseSensitiveRef.current = nextCase;
    setFindCaseSensitive(nextCase);
    if (findQueryRef.current.trim()) {
      dispatchPdfFind('casesensitivitychange', findQueryRef.current, {
        caseSensitive: nextCase,
      });
    }
  }, [dispatchPdfFind]);

  const handleFindStep = useCallback(
    (direction: 'next' | 'prev') => {
      if (!findQueryRef.current.trim()) {
        return;
      }
      dispatchPdfFind('again', findQueryRef.current, {
        findPrevious: direction === 'prev',
      });
    },
    [dispatchPdfFind],
  );

  const handleCloseFind = useCallback(() => {
    setFindBarOpen(false);
    setFindMatches({ current: 0, total: 0 });
    setFindNotFound(false);
    setFindPending(false);
    eventBusRef.current?.dispatch('findbarclose', { source: null });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current || !pdfDocumentRef.current) {
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('[role="dialog"]') || document.querySelector('dialog[open]')) {
        return;
      }
      if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const key = event.key.toLowerCase();
        if (key === 'f') {
          event.preventDefault();
          handleOpenFind();
          return;
        }
        const isEditingText = Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT' ||
              target.isContentEditable),
        );
        if (!isEditingText && (key === '=' || key === '+')) {
          event.preventDefault();
          scaleModeRef.current = 'custom';
          setScaleMode('custom');
          pdfViewerRef.current?.increaseScale?.();
          return;
        }
        if (!isEditingText && (key === '-' || key === '_')) {
          event.preventDefault();
          scaleModeRef.current = 'custom';
          setScaleMode('custom');
          pdfViewerRef.current?.decreaseScale?.();
          return;
        }
        if (!isEditingText && key === '0') {
          event.preventDefault();
          scaleModeRef.current = 'page-width';
          setScaleMode('page-width');
          if (pdfViewerRef.current) {
            pdfViewerRef.current.currentScaleValue = 'page-width';
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleOpenFind]);

  const lastHandledAiJumpSignalRef = useRef(0);
  const hasActiveAiLinkRef = useRef(false);
  const aiTextLayerRafRef = useRef<number | null>(null);

  const [aiMatchInfo, setAiMatchInfo] = useState<{
    status: 'matched' | 'page-only' | 'pending';
    pageNumber?: number;
    pageOffset?: number;
  } | null>(null);

  const invalidCitation = Boolean(pageCount && aiLinkedHoverTarget?.pageNumber && aiLinkedHoverTarget.pageNumber > pageCount);
  hasActiveAiLinkRef.current = Boolean(aiLinkedHoverTarget) && !invalidCitation;

  const updateAiMatchInfo = useCallback(
    (
      next: {
        status: 'matched' | 'page-only' | 'pending';
        pageNumber?: number;
        pageOffset?: number;
      } | null,
    ) => {
      setAiMatchInfo((current) => {
        if (!current && !next) return current;
        if (
          current &&
          next &&
          current.status === next.status &&
          current.pageNumber === next.pageNumber &&
          current.pageOffset === next.pageOffset
        ) {
          return current;
        }
        return next;
      });
    },
    [],
  );

  // Highlight matching PDF textLayer leaf spans for hovered or pinned Buddy links,
  // re-running automatically when PDF.js lazily renders additional text layers.
  useEffect(() => {
    const viewerEl = viewerRef.current;
    if (!viewerEl) {
      return undefined;
    }

    const highlightedSpans: HTMLElement[] = [];
    let clearQuote: (() => void) | undefined;
    let fallbackTimer: number | undefined;
    const clearHighlights = () => {
      clearQuote?.();
      window.clearTimeout(fallbackTimer);
      for (const span of highlightedSpans) {
        span.classList.remove('pq-ai-hover-highlight', 'pq-ai-pinned-highlight');
        delete span.dataset.pqAiLinked;
      }
      highlightedSpans.length = 0;
    };

    if (!active || !aiLinkedHoverTarget || invalidCitation) {
      updateAiMatchInfo(null);
      return clearHighlights;
    }

    if (aiLinkedBlockIds && aiLinkedBlockIds.length > 0) {
      updateAiMatchInfo({
        status: 'matched',
        pageNumber: aiLinkedHoverTarget.pageNumber,
        pageOffset: 0,
      });
      return clearHighlights;
    }

    const pageEls = Array.from(viewerEl.querySelectorAll<HTMLElement>('.page[data-page-number]'));
    const scrollRect = containerRef.current?.getBoundingClientRect() ?? null;
    const pageSpansByNumber = new Map<number, HTMLElement[]>();
    const matcherInputs: Array<{ pageNumber: number; visible: boolean; spans: string[] }> = [];

    for (const pageEl of pageEls) {
      const pageNumber = Number(pageEl.dataset.pageNumber ?? 0);
      if (!Number.isFinite(pageNumber) || pageNumber < 1) continue;
      const textLayer = pageEl.querySelector<HTMLElement>('.textLayer');
      if (!textLayer) continue;

      // Filter strictly to leaf text spans — PDF.js wraps lines in `span.markedContent` with height: 0.
      const spans = Array.from(textLayer.querySelectorAll<HTMLElement>('span')).filter(
        (span) =>
          !span.classList.contains('markedContent') &&
          span.childElementCount === 0 &&
          (span.textContent ?? '').trim().length > 0,
      );
      if (spans.length === 0) continue;

      const pageRect = scrollRect ? pageEl.getBoundingClientRect() : null;
      const visible = Boolean(
        scrollRect &&
          pageRect &&
          pageRect.bottom > scrollRect.top &&
          pageRect.top < scrollRect.bottom,
      );

      pageSpansByNumber.set(pageNumber, spans);
      matcherInputs.push({
        pageNumber,
        visible,
        spans: spans.map((span) => span.textContent ?? ''),
      });
    }

    const targetPageRendered =
      !aiLinkedHoverTarget.pageNumber || pageSpansByNumber.has(aiLinkedHoverTarget.pageNumber);

    // Try the verbatim phrase on the cited page before fuzzy matching.
    const specified = matcherInputs.find(page => page.pageNumber === aiLinkedHoverTarget.pageNumber);
    const precise = specified && aiLinkedHoverTarget.excerptText
      ? findQuoteFragments(specified.spans, aiLinkedHoverTarget.excerptText) : [];
    const matched = specified && precise.length
      ? { pageNumber: specified.pageNumber, spanIndexes: precise.map(piece => piece.index), pageOffset: 0 }
      : matchPdfTextSpansForQaTarget(matcherInputs, aiLinkedHoverTarget, {
          allowPageFallback: targetPageRendered,
        });
    if (matched) {
      const targetSpans = pageSpansByNumber.get(matched.pageNumber) ?? [];
      const matchedElements = matched.spanIndexes
        .map((idx) => targetSpans[idx])
        .filter((el): el is HTMLElement => Boolean(el));
      const highlightClass =
        aiLinkMode === 'pinned' ? 'pq-ai-pinned-highlight' : 'pq-ai-hover-highlight';

      clearQuote = highlightQuote(targetSpans, precise, aiLinkMode ?? 'hover');
      for (const span of matchedElements) {
        span.classList.add(highlightClass);
        span.dataset.pqAiLinked = 'true';
        highlightedSpans.push(span);
      }
      updateAiMatchInfo({
        status: 'matched',
        pageNumber: matched.pageNumber,
        pageOffset: matched.pageOffset ?? 0,
      });
      if (
        aiLinkMode === 'pinned' &&
        matchedElements.length > 0 &&
        aiLinkedJumpSignal > 0 &&
        aiLinkedJumpSignal !== lastHandledAiJumpSignalRef.current
      ) {
        lastHandledAiJumpSignalRef.current = aiLinkedJumpSignal;
        const container = containerRef.current;
        const hit = matchedElements[0];
        const page = hit.closest('.page');
        if (container && page) {
          const view = container.getBoundingClientRect();
          const rect = hit.getBoundingClientRect();
          const pageTop = page.getBoundingClientRect().top;
          const y = Math.max(pageTop, rect.top - container.clientHeight * .28);
          const x = rect.left > view.right ? rect.left - view.left - 20 :
            rect.right < view.left ? rect.right - view.right + 20 : 0;
          container.scrollTo({
            top: container.scrollTop + y - view.top,
            left: container.scrollLeft + x,
            behavior: smoothScroll ? 'smooth' : 'instant',
          });
        }
      }
    } else if (!targetPageRendered) {
      updateAiMatchInfo({
        status: 'pending',
        pageNumber: aiLinkedHoverTarget.pageNumber,
      });
      // textlayerrendered re-runs the match. Scanned pages and offscreen
      // citations may never emit it, so stop waiting without a polling loop.
      fallbackTimer = window.setTimeout(() => {
        updateAiMatchInfo({ status: 'page-only', pageNumber: aiLinkedHoverTarget.pageNumber });
      }, 1600);
    } else {
      updateAiMatchInfo({
        status: 'page-only',
        pageNumber: aiLinkedHoverTarget.pageNumber,
      });
    }

    return clearHighlights;
  }, [
    aiLinkMode,
    aiLinkedBlockIds,
    aiLinkedHoverTarget,
    aiLinkedJumpSignal,
    invalidCitation,
    active,
    aiTextLayerTick,
    pageHosts,
    smoothScroll,
    updateAiMatchInfo,
  ]);

  const hasOverlay = Boolean(openAnnotation || blockContextMenu || aiPinnedMessageId || hasSelectedEditor);
  const guide = usePdfReadingGuide({
    containerRef,
    active: active && pagesReady,
    theme: resolvedTheme,
    inverted: invertPdfInDarkMode && resolvedTheme === 'dark',
    obscured: !!cropRequested || editorTool !== 'none',
    canDismiss: !findBarOpen && !hasOverlay && thumbnailsCollapsed,
  });

  // A nested tool consumes Escape before the side panel or the layout. Check
  // this viewer's state so a hidden tab cannot intercept the visible one.
  useEffect(() => {
    if (!active || !room || cropRequested || hasOverlay || !thumbnailsCollapsed || hasLiveTextSelection) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.isComposing || event.defaultPrevented ||
          event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || isEditableTarget(event.target) ||
          window.getSelection()?.toString() || document.querySelector('dialog[open], [data-ref-close], [role="menu"], [data-pdf-zoom-menu]')) return;
      if (findBarOpen) {
        event.preventDefault();
        handleCloseFind();
      } else if (!guide.point) {
        event.preventDefault();
        if (room.panelOpen) room.toggleBuddy();
        else room.exit();
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [active, room, cropRequested, hasOverlay, thumbnailsCollapsed, hasLiveTextSelection, findBarOpen, handleCloseFind, guide.point]);

  if (!source) {
    return (
      <EmptyState
        title={l('等待打开 PDF', 'Open a PDF to start')}
        description={l('打开一篇论文后，原始 PDF 会显示在这里，并支持划词翻译、批注和 AI 问答。', 'After opening a paper, the original PDF will appear here with selection translation, annotations, and AI QA.',
        )}
      />
    );
  }

  if (!documentInit) {
    return (
      <EmptyState
        title={l('正在准备 PDF', 'Preparing the PDF')}
        description={l('The desktop app is loading the PDF content for this document.', 'The desktop app is loading the PDF content for this document.',
        )}
      />
    );
  }

  const canShowReadingHeatmapBar =
    enableReadingHeatmap && pageCount > 0 && Boolean(sourceSignature);
  const showReadingHeatmapBar = canShowReadingHeatmapBar && readingHeatmapBarVisible;
  const readingHeatmapToggleLabel = showReadingHeatmapBar
    ? l('隐藏阅读热力进度', 'Hide reading heat progress')
    : l('显示阅读热力进度', 'Show reading heat progress');

  const handleSetZoomValue = (rawValue: string) => {
    const pdfViewer = pdfViewerRef.current;
    if (!pdfViewer) {
      return;
    }

    const trimmed = rawValue.trim();
    if (trimmed === 'page-width' || trimmed === 'page-fit' || trimmed === 'auto') {
      scaleModeRef.current = trimmed;
      setScaleMode(trimmed);
      pdfViewer.currentScaleValue = trimmed;
      if (trimmed === 'page-width') {
        setStringStateIfChanged(setZoomLabel, lRef.current('Fit Width', 'Fit Width'));
      } else if (trimmed === 'page-fit') {
        setStringStateIfChanged(setZoomLabel, lRef.current('Fit Page', 'Fit Page'));
      }
      return;
    }

    const numeric = Number(trimmed.replace(/%$/, ''));
    if (!Number.isFinite(numeric) || numeric <= 0) {
      return;
    }

    const clampedScale = Math.min(4, Math.max(0.25, numeric / 100));
    scaleModeRef.current = 'custom';
    setScaleMode('custom');
    pdfViewer.currentScaleValue = String(clampedScale);
    setStringStateIfChanged(setZoomLabel, `${Math.round(clampedScale * 100)}%`);
  };

  const displayPage = active && readingPage && readingPage <= pageCount ? readingPage : currentPage;
  const openBuddyAnnotation = openAnnotation
    ? annotations.find(
        (item) =>
          item.id === openAnnotation.id &&
          (item.blockType === 'buddy-note' ||
            item.blockType === 'user-highlight' ||
            item.blockType === 'user-underline'),
      ) ?? null
    : null;

  return (
    <div
      className="paperquay-pdf-linked flex h-full min-h-0 flex-col bg-[var(--pq-bg-secondary)] dark:bg-[var(--pq-bg-primary)]"
      data-immersive={room ? roomWidth.wide ? 'wide' : 'center' : undefined}
      data-tint={guide.paper.tint}
      data-dimmed={guide.paper.brightness < 100 || undefined}
      style={{ '--rx-paper-brightness': guide.paper.brightness + '%' } as CSSProperties}
      data-soft-shadow={softPageShadow ? 'true' : 'false'}
      data-dark-invert={guide.inverted ? 'true' : 'false'}
    >
      {active && exportOpen && pdfDocumentRef.current && (
        <PdfExportDialog
          pdf={pdfDocumentRef.current} items={annotations} fileName={currentPdfName}
          directory={getParentDirectory(originalPdfPath) || (source?.kind === 'local-path' ? getParentDirectory(source.path) : '') ||
            defaultSaveDirectory.trim() || undefined}
          onClose={() => setExportOpen(false)}
          onNativeSave={() => { setExportOpen(false); void handleSave(); }}
        />
      )}
      {room && !roomWidth.wide && <WindowMargins viewport={containerRef} beginNavigation={beginNavigation} />}
      {room ? (
        <ReadingRail {...room} {...roomWidth} light={guide.controls} slip={roomSlip}
          currentPage={displayPage} pageCount={pageCount} onScrollToPage={scrollToPage}
          zoomLabel={zoomLabel} scaleMode={scaleMode} onSetZoomValue={handleSetZoomValue} />
      ) : <PdfViewerToolbar
        readingLight={guide.controls}
        cropRequested={cropRequested}
        onToggleCrop={onPdfCrop && onCropRequestedChange ? () => {
          setEditorTool('none');
          onCropRequestedChange(cropRequested ? false : 'draft');
        } : undefined}
        activeColorTool={activeColorTool}
        annotationColors={annotationColors}
        canShowReadingHeatmapBar={canShowReadingHeatmapBar}
        currentPage={displayPage}
        documentError={documentError}
        editorTool={editorTool}
        enableReadingHeatmap={enableReadingHeatmap}
        hasLiveTextSelection={hasLiveTextSelection}
        hasSelectedEditor={hasSelectedEditor}
        hideToolbar={hideToolbar}
        l={l}
        loading={loading}
        onActiveColorToolChange={setActiveColorTool}
        onAnnotationToolColorChange={updateAnnotationToolColor}
        onCreateHighlight={handleCreatePdfHighlight}
        onDeleteSelected={handleDeleteSelected}
        onEditorToolChange={setEditorTool}
        onSave={hasSelectionMarks ? () => setExportOpen(true) : handleSave}
        onScrollToPage={scrollToPage}
        onToggleReadingHeatmapBar={() => setReadingHeatmapBarVisible((current) => !current)}
        onZoomIn={() => {
          scaleModeRef.current = 'custom';
          setScaleMode('custom');
          pdfViewerRef.current?.increaseScale?.();
        }}
        onZoomOut={() => {
          scaleModeRef.current = 'custom';
          setScaleMode('custom');
          pdfViewerRef.current?.decreaseScale?.();
        }}
        onSetZoomValue={handleSetZoomValue}
        onOpenFind={handleOpenFind}
        findOpen={findBarOpen}
        scaleMode={scaleMode}
        invertPdfInDarkMode={invertPdfInDarkMode}
        pageCount={pageCount}
        readingHeatmapToggleLabel={readingHeatmapToggleLabel}
        saveMessage={saveMessage}
        saving={saving}
        showReadingHeatmapBar={showReadingHeatmapBar}
        translating={translating}
        translationProgressCompleted={translationProgressCompleted}
        translationProgressTotal={translationProgressTotal}
        zoomLabel={zoomLabel}
      />}

      <div className="pq-navigation-frame relative flex min-h-0 flex-1">
        <PdfThumbnailSidebar
          key={navigationId || sourceSignature}

          active={active && !cropRequested}
          collapsed={thumbnailsCollapsed || Boolean(cropRequested)}
          setCollapsed={setThumbnailsCollapsed}
          documentId={navigationId || sourceSignature || currentPdfName}
          pdf={pdfDocumentRef.current}
          index={navigationIndex}
          onChooseSections={onChooseSections}
          onPickHighlights={onPickHighlights}
          position={navigationPosition}
          mode={navigationMode}
          onModeChange={setNavigationMode}
          annotations={annotations}
          pageCount={pageCount}
          currentPage={displayPage}
          pageThumbnails={pageThumbnails}
          onThumbnailFocus={setThumbnailFocusPage}
          onNavigate={handleNavigate}
          onPreview={references.open}

        />

        <div className="relative min-h-0 flex-1">
          {guide.surface}
          {comparison.surface}
          <PdfBuddyRegion
            onPin={comparison.pin}
            replacing={comparison.replacing}
            guidePoint={guide.point}
            guideQuote={guide.peeking || aiLinkedHoverTarget || findBarOpen ? undefined : guideQuote}
            containerRef={containerRef}
            page={currentPage}
            pageCount={pageCount}
            active={active}
            textVersion={aiTextLayerTick}
            cropRequested={cropRequested}
            onCropRequestedChange={onCropRequestedChange}
            onPdfCrop={onPdfCrop}
            onReadingPosition={onReadingPosition}
          />
          {!cropRequested && sourceHistoryControls && (historyHost
            ? createPortal(sourceHistoryControls, historyHost)
            : <div className="absolute bottom-3 left-3 z-20 rounded-md bg-[var(--pq-surface-elevated)] p-1 shadow-[var(--pq-shadow-popover)]">
                {sourceHistoryControls}
              </div>)}
          {!cropRequested && aiLinkMode === 'pinned' && aiLinkedHoverTarget ? (
            <div className="pq-fade-in absolute left-1/2 top-2.5 z-30 flex max-w-[94%] -translate-x-1/2 items-center gap-1.5 rounded-[var(--pq-radius-md)] border border-[var(--pq-accent-border)] bg-[var(--pq-surface-elevated)] px-2.5 py-1 text-pq-xs text-[var(--pq-text)] shadow-[var(--pq-shadow-popover)]">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pq-accent)]" />
              <span className="min-w-0 truncate font-medium">
                {(() => {
                  if (invalidCitation) return l('引用页码超出范围', 'Page outside this PDF') + ' · p.' + aiLinkedHoverTarget.pageNumber;
                  const displayPage = aiMatchInfo?.pageNumber ?? aiLinkedHoverTarget.pageNumber;
                  const base = displayPage
                    ? l(`Buddy 对应 · 第 ${displayPage} 页`, `Buddy link · p.${displayPage}`)
                    : l('Buddy 对应', 'Buddy link');
                  if (aiPinnedLabel && !aiPinnedLabel.startsWith('p.')) {
                    return `${base} · ${aiPinnedLabel}`;
                  }
                  return base;
                })()}
              </span>
              {aiMatchInfo?.status === 'matched' && aiMatchInfo.pageOffset ? (
                <span className="whitespace-nowrap rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-1 py-0 text-[var(--pq-accent)]">
                  {l('已校准', 'Adjusted')}
                </span>
              ) : aiMatchInfo?.status === 'page-only' ? (
                <span className="whitespace-nowrap text-[var(--pq-text-faint)]">
                  {l('仅定位到页', 'Page only')}
                </span>
              ) : aiMatchInfo?.status === 'pending' ? (
                <span className="whitespace-nowrap text-[var(--pq-text-faint)]">
                  {l('定位中…', 'Locating…')}
                </span>
              ) : null}
              {onJumpBackToBuddy && aiPinnedMessageId ? (
                <button
                  type="button"
                  onClick={() => onJumpBackToBuddy(aiPinnedMessageId)}
                  className="ml-0.5 inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-1.5 font-medium text-[var(--pq-accent)] transition-colors hover:bg-[var(--pq-accent-bg)]"
                >
                  <MessageSquareText className="h-3 w-3" strokeWidth={1.8} />
                  <span>{l('回到对话', 'Reply')}</span>
                </button>
              ) : null}
              {onClearAiPinnedTarget ? (
                <button
                  type="button"
                  onClick={onClearAiPinnedTarget}
                  aria-label={l('清除对应高亮', 'Clear Buddy link')}
                  title={l('清除对应高亮 (Esc)', 'Clear link (Esc)')}
                  className="inline-flex h-5 w-5 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                >
                  <X className="h-3 w-3" strokeWidth={1.9} />
                </button>
              ) : null}
            </div>
          ) : null}
          <PdfFindBar
            open={findBarOpen}
            query={findQuery}
            caseSensitive={findCaseSensitive}
            currentMatch={findMatches.current}
            totalMatches={findMatches.total}
            notFound={findNotFound}
            pending={findPending}
            focusNonce={findFocusNonce}
            onQueryChange={handleFindQueryChange}
            onToggleCaseSensitive={handleToggleFindCaseSensitive}
            onNext={() => handleFindStep('next')}
            onPrev={() => handleFindStep('prev')}
            onClose={handleCloseFind}
            l={l}
          />
          {loading ? (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[var(--pq-surface-1-translucent)]">
            <div className="inline-flex items-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-4 py-2 text-pq-base text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-popover)]">
              {l('Loading PDF...', 'Loading PDF...')}
            </div>
          </div>
          ) : null}

        <div
          ref={containerRef}
          data-cropping={cropRequested || undefined}
          className={cn(
            'pdf-annotation-scroll absolute inset-0 overflow-auto pt-5',
            showReadingHeatmapBar ? 'pb-24' : 'pb-5',
          )}
          onMouseMove={references.move}
          onMouseLeave={references.leave}
          onMouseUp={active ? () => scheduleSelectionCommit() : undefined}
          onKeyUp={active ? () => scheduleSelectionCommit() : undefined}
          onClick={(event) => {
            if (!onJumpBackToBuddy || !aiPinnedMessageId) return;
            const sel = window.getSelection();
            if (sel && !sel.isCollapsed) return;
            const hit = (event.target as HTMLElement | null)?.closest('[data-pq-ai-linked="true"]');
            if (hit && hitsQuote(hit, event.clientX, event.clientY)) {
              onJumpBackToBuddy(aiPinnedMessageId);
            }
          }}
        >
          <div ref={viewerRef} className="pdfViewer" />

          {overlayPageIndexes.map((pageIndex) => {
            const host = pageHosts[pageIndex];
            const renderedPage = host
              ? {
              width: host.width,
              height: host.height,
                }
              : null;

            if (!host || !renderedPage || renderedPage.width <= 0 || renderedPage.height <= 0) {
              return null;
            }

            const pageBlocks = blocksByPage.get(pageIndex) ?? [];
            const pageAnnotations = annotationsByPage.get(pageIndex) ?? [];
            const activePageBlock =
              activeBlock?.pageIndex === pageIndex ? activeBlock : null;
            const activeHighlightSource =
              activeHighlight && activeHighlight.pageIndex === pageIndex
                ? blockById.get(activeHighlight.blockId) ?? activeHighlight
                : null;
            const originalPage = resolveOverlayOriginalPage(
              pageSizes[pageIndex],
              renderedPage,
              [
                ...pageBlocks,
                ...pageAnnotations,
                activePageBlock,
                activeHighlightSource,
              ],
            );
            const allowLinkedInteractions = editorTool === 'none' && !hasLiveTextSelection;

            if (!originalPage) {
              return null;
            }

            return createPortal(
              <PdfPageOverlay
                pageIndex={pageIndex}
                originalPage={originalPage}
                renderedPage={renderedPage}
                pageBlocks={pageBlocks}
                pageAnnotations={pageAnnotations}
                activeBlockId={activeBlockId}
                hoveredBlockId={hoveredBlockId}
                aiLinkedBlockIds={aiLinkedBlockIds}
                selectedAnnotationId={selectedAnnotationId}
                activeHighlight={activeHighlight}
                activeHighlightSource={activeHighlightSource}
                allowLinkedInteractions={allowLinkedInteractions}
                onAnnotationSelect={(annotationId, anchorRect) => {
                  const target = annotations.find((item) => item.id === annotationId);
                  if (
                    target?.blockType === 'buddy-note' ||
                    target?.blockType === 'user-highlight' ||
                    target?.blockType === 'user-underline'
                  ) {
                    if (openAnnotation?.id === target.id) {
                      setOpenAnnotation(null);
                      return;
                    }
                    setOpenAnnotation({
                      id: target.id,
                      anchorRect: anchorRect
                        ? {
                            left: anchorRect.left,
                            top: anchorRect.top,
                            right: anchorRect.right,
                            bottom: anchorRect.bottom,
                          }
                        : undefined,
                    });
                  }
                  onAnnotationSelect?.(annotationId);
                }}
                l={l}
              />,
              host.overlayElement,
              `pdf-linked-overlay-${pageIndex}`,
            );
          })}

        </div>
        {showReadingHeatmapBar ? (
          <PdfReadingHeatmapBar
            heatmap={localReadingHeatmap}
            currentProgressRatio={readingProgressRatio}
            maxBinMs={maxReadingHeatmapBinMs}
            onSeek={scrollToReadingProgress}
            label={l('阅读热力进度', 'Reading heat progress')}
            totalLabel={l('累计', 'Total')}
          />
        ) : null}
        </div>
      </div>

      {active && openBuddyAnnotation && onAnnotationUpdate && onAnnotationDelete ? (
        <PdfAnnotationPopover
          key={openBuddyAnnotation.id}
          annotation={openBuddyAnnotation}
          anchorRect={openAnnotation?.anchorRect}
          onSave={onAnnotationUpdate}
          onDelete={onAnnotationDelete}
          onJumpToBuddyMessage={
            onJumpBackToBuddy
              ? (messageId, sessionId) => {
                  setOpenAnnotation(null);
                  onJumpBackToBuddy(messageId, sessionId);
                }
              : undefined
          }
          onClose={() => setOpenAnnotation(null)}
        />
      ) : null}

      {blockContextMenu ? (
        <ContextMenu
          x={blockContextMenu.x}
          y={blockContextMenu.y}
          title={l(
            `第 ${blockContextMenu.block.pageIndex + 1} 页 · 块 ${blockContextMenu.block.blockIndex + 1}`,
            `Page ${blockContextMenu.block.pageIndex + 1} · Block ${blockContextMenu.block.blockIndex + 1}`,
          )}
          entries={blockContextMenuEntries}
          onClose={() => setBlockContextMenu(null)}
        />
      ) : null}

      {references.surface}
    </div>
  );
}

export default memo(PdfViewer);
