import clsx from 'clsx';
import { usePageCommands } from '../../../components/pageCommands';
import { ReadingBanner } from '../../appearance/ReadingBanner';
import { EnqueueSelection } from '../../desk/ReadingDeskPanel';
import { LibraryBatchTools, type LibraryBatchControls } from './LibraryBatchTools';
import { LibraryEmpty } from './LibraryEmpty';
import { PaperCover, PaperLayout, PaperPager } from './PaperCover';
import { PAGE_SIZE, paperPage, selectPaperPage } from '../paperShelf';
import { usePaperWindow } from '../usePaperWindow';
import { parseHeySearch } from '../heySearch';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpDown,
  CornerDownLeft,
  BookmarkPlus,
  Check,
  ChevronDown,
  ExternalLink,
  FileDown,
  LayoutGrid,
  List,
  FilePlus2,
  FileText,
  Filter,
  FolderInput,
  GripVertical,
  Languages,
  Link2,
  NotebookText,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../../i18n/uiLanguage';
import { useWheelScrollDelegate } from '../../../hooks/useWheelScrollDelegate';
import type {
  ListPapersRequest,
  LiteratureCategory,
  LiteraturePaper,
  LiteratureTag,
} from '../../../types/library';
import type { CustomLibraryColumn, LibraryColumnKey, PdfReadingHeatmap } from '../../../types/reader';
import {
  collectCustomColumnOptionPool,
  setPaperCustomFieldValue,
  useCustomFieldValues,
} from '../../../utils/customColumns';
import {
  loadPaperHistoryMap,
  PAPER_READING_HEATMAP_UPDATED_EVENT,
} from '../../../utils/paperHistory';
import { paperAuthors } from '../literatureUi';
import type { LibraryFilterSnapshot } from '../../../utils/savedViews';
import { openExternalUrl } from '../../../services/desktop';
import { displayVenueName, lookupVenueRankings } from '../../../utils/venueRankings';
import { canHaveJournalRank, lookupJournalRank } from '../../../utils/journalRank';
import { useJournalRanks } from '../useJournalRanks';
import { RankingFilter, VenueBadges } from './VenueBadges';
import { buildTagHueMap, tagBadgeStyle } from '../../../utils/tagColors';
import { FloatingMenuSurface } from '../../../components/FloatingMenuSurface';
import { emitOpenNote } from '../../../app/appEvents';
import type { Note } from '../../../types/notes';

function formatCitationCount(count: number | undefined): string {
  if (typeof count !== 'number' || !Number.isFinite(count)) return '—';
  if (count >= 1000) return `${(count / 1000).toFixed(count >= 10000 ? 0 : 1)}k`;
  return String(count);
}

function resolvePaperExternalUrl(paper: LiteraturePaper): string {
  const doi = paper.doi?.trim();
  if (doi) {
    const normalized = doi.replace(/^doi:\s*/i, '');
    return normalized.startsWith('http') ? normalized : `https://doi.org/${normalized}`;
  }
  const url = paper.url?.trim();
  if (!url || !/^https?:\/\//i.test(url)) return '';
  if (/^https?:\/\/(?:api\.)?openalex\.org\/W\d+/i.test(url)) return '';
  return url;
}

export interface LiteraturePaperListStatus {
  mineruParsed: boolean;
  overviewGenerated: boolean;
  checkingMineru?: boolean;
}

export type LiteraturePaperListSortBy = NonNullable<ListPapersRequest['sortBy']>;
export type LiteraturePaperListSortDirection = NonNullable<ListPapersRequest['sortDirection']>;
import type { PaperResume } from '../readingResume';

export type TitleDisplayMode = 'original' | 'bilingual';

interface LiteraturePaperListProps {
  libraryStorageDir?: string;
  batch?: LibraryBatchControls;
  reviewPaperIds?: ReadonlySet<string>;
  onFilteredSelection: (id: string | null) => void;
  locate: LiteraturePaper | null;
  onLocated: (visible: boolean) => void;
  onPageIds: (ids: string[]) => void;
  onReviewMetadata?: (paper: LiteraturePaper) => void;
  collectionName?: string;
  scope: string;
  onShowLibrary: () => void;
  resumes?: Map<string, PaperResume>;
  loading: boolean;
  working: boolean;
  papers: LiteraturePaper[];
  tags: LiteratureTag[];
  userCategories?: LiteratureCategory[];
  selectedTagId: string | null;
  paperStatuses: Record<string, LiteraturePaperListStatus>;
  notesByPaperId?: Record<string, Note[]>;
  citationsByPaperId?: Record<string, number>;
  showReadingHeatmap?: boolean;
  visibleColumns?: LibraryColumnKey[];
  customColumns?: CustomLibraryColumn[];
  allowHorizontalScroll?: boolean;
  selectedPaper: LiteraturePaper | null;
  selectedPaperIds?: string[];
  searchQuery: string;
  searchPending: boolean;
  searchFailure?: string;
  onRetrySearch: () => void;
  identifier?: { kind: string; body: boolean; onChange: (body: boolean) => void };
  fulltextSnippets?: Record<string, string>;
  searchInputRef?: RefObject<HTMLInputElement>;
  sortBy: LiteraturePaperListSortBy;
  sortDirection: LiteraturePaperListSortDirection;
  titleDisplayMode: TitleDisplayMode;
  error?: string;
  onSearchQueryChange: (value: string) => void;
  onHeySubmit?: (query: string) => void;
  applyViewSignal?: { nonce: number; filters: LibraryFilterSnapshot } | null;
  onSaveView?: (name: string, filters: LibraryFilterSnapshot) => void;
  duplicateGroupCount?: number;
  duplicateExtraCount?: number;
  onSelectDuplicates?: () => void;
  onCleanDuplicates?: () => void;
  onSortChange: (sortBy: LiteraturePaperListSortBy, sortDirection: LiteraturePaperListSortDirection) => void;
  onTitleDisplayModeChange: (mode: TitleDisplayMode) => void;
  onTagChange: (tagId: string | null) => void;
  onResolveVenues?: () => void;
  resolvingVenues?: boolean;
  onImportPdfs: () => void;
  onImportPdfFolder?: () => void;
  onQuickAddIdentifier?: () => void;
  onRefresh: () => void;
  onSelectPaper: (paperId: string) => void;
  onToggleMultiSelectPaper?: (paperId: string) => void;
  onSetMultiSelectPapers?: (paperIds: string[]) => void;
  onClearMultiSelect?: () => void;
  onBatchFavorite?: (paperIds: string[]) => void;
  onBatchAssignCategory?: (paperIds: string[], categoryId: string) => void;
  onBatchExportBibtex?: (paperIds: string[]) => void;
  onBatchTranslate?: (paperIds: string[]) => void;
  onBatchDelete?: (paperIds: string[]) => void;
  onOpenPaper: (paper: LiteraturePaper, page?: number) => void;
  onPaperDragStart: (
    event: DragEvent<HTMLDivElement>,
    paper: LiteraturePaper,
  ) => void;
  onPaperReorder: (
    draggedPaperId: string,
    targetPaperId: string,
    placement: 'before' | 'after',
  ) => void;
  onPaperDropOnCategory: (paperId: string, categoryId: string) => void;
  onPaperPointerDragOverCategory: (categoryId: string | null) => void;
  onPaperContextMenu: (
    event: MouseEvent<HTMLDivElement>,
    paper: LiteraturePaper,
  ) => void;
}

interface SortOption {
  value: `${LiteraturePaperListSortBy}:${LiteraturePaperListSortDirection}`;
  labelZh: string;
  labelEn: string;
}

const LAYOUT_KEY = 'readex-library-layout-v1';

const SORT_OPTIONS: SortOption[] = [
  { value: 'manual:asc', labelZh: '手动排序', labelEn: 'Manual Order' },
  { value: 'importedAt:desc', labelZh: '最近添加', labelEn: 'Recently Added' },
  { value: 'lastReadAt:desc', labelZh: '最近阅读', labelEn: 'Recently Read' },
  { value: 'updatedAt:desc', labelZh: '最近更新', labelEn: 'Recently Updated' },
];

export default function LiteraturePaperList({
  libraryStorageDir,
  batch,
  collectionName,
  scope,
  onShowLibrary,
  reviewPaperIds: remoteReviewIds,
  onFilteredSelection,
  locate,
  onLocated,
  onPageIds,
  onReviewMetadata,
  resumes,
  loading,
  working,
  papers,
  tags,
  userCategories = [],
  selectedTagId,
  paperStatuses,
  notesByPaperId = {},
  citationsByPaperId = {},
  showReadingHeatmap = true,
  visibleColumns,
  customColumns = [],
  allowHorizontalScroll = false,
  selectedPaper,
  selectedPaperIds = [],
  searchQuery,
  searchPending,
  searchFailure,
  onRetrySearch,
  identifier,
  fulltextSnippets = {},
  searchInputRef,
  sortBy,
  sortDirection,
  titleDisplayMode,
  error = '',
  onSearchQueryChange,
  onHeySubmit,
  applyViewSignal = null,
  onSaveView,
  duplicateGroupCount = 0,
  duplicateExtraCount = 0,
  onSelectDuplicates,
  onCleanDuplicates,
  onSortChange,
  onTitleDisplayModeChange,
  onTagChange,
  onResolveVenues,
  resolvingVenues = false,
  onImportPdfs,
  onImportPdfFolder,
  onQuickAddIdentifier,
  onRefresh,
  onSelectPaper,
  onToggleMultiSelectPaper,
  onSetMultiSelectPapers,
  onClearMultiSelect,
  onBatchFavorite,
  onBatchAssignCategory,
  onBatchExportBibtex,
  onBatchTranslate,
  onBatchDelete,
  onOpenPaper,
  onPaperDragStart,
  onPaperReorder,
  onPaperDropOnCategory,
  onPaperPointerDragOverCategory,
  onPaperContextMenu,
}: LiteraturePaperListProps) {
  const l = useLocaleText();
  const hey = parseHeySearch(searchQuery);
  const canAsk = hey !== null && !!onHeySubmit;
  const askBuddy = () => {
    if (hey == null || !onHeySubmit) return;
    onSearchQueryChange('');
    onHeySubmit(hey);
  };
  const locale = useAppLocale();
  const rootRef = useRef<HTMLElement | null>(null);
  const [shelf, setShelf] = useState(() => {
    try { return localStorage.getItem(LAYOUT_KEY) === 'shelf'; } catch { return false; }
  });
  const chooseLayout = (next: boolean) => {
    if (next === shelf) return;
    setShelf(next);
    try { localStorage.setItem(LAYOUT_KEY, next ? 'shelf' : 'list'); } catch { /* Session only. */ }
  };
  usePageCommands(true, () => !rootRef.current?.getClientRects().length ? [] : [
    { id: 'layout', title: shelf ? l('切换到列表', 'Show list') : l('切换到书架', 'Show shelf'),
      subtitle: l('保留选中论文', 'Keep selection'), Icon: shelf ? List : LayoutGrid,
      keywords: '书架 列表 封面 shelf covers layout list', run: () => chooseLayout(!shelf) },
    { id: 'search', title: l('搜索文库', 'Search the library'), subtitle: '/',
      keywords: '文库 查找 hey buddy 搜索 论文 元数据 DOI library search', Icon: Search,
      run: () => requestAnimationFrame(() => {
        searchInputRef?.current?.focus();
        searchInputRef?.current?.select();
      }) },
  ]);
  const lastLayout = useRef(shelf);
  useLayoutEffect(() => {
    if (lastLayout.current === shelf) return;
    lastLayout.current = shelf;
    // Align in the layout commit. A later animation frame can override
    // a scrollbar jump the user has already made on the new shelf.
    rootRef.current?.querySelector<HTMLElement>('[data-paper-row-id][aria-current=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [shelf]);
  const selectionAnchorIdRef = useRef<string | null>(null);
  const [searchJump, setSearchJump] = useState<'first' | 'last' | null>(null);
  const [notePicker, setNotePicker] = useState<{ notes: Note[]; x: number; y: number } | null>(null);
  const tagMenuRef = useRef<HTMLDivElement | null>(null);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const batchCatMenuRef = useRef<HTMLDivElement | null>(null);
  const handleWheelCapture = useWheelScrollDelegate({ rootRef });
  const customValuesMap = useCustomFieldValues();
  const customColumnByKey = useMemo(() => {
    const map = new Map<string, CustomLibraryColumn>();
    for (const col of customColumns) {
      map.set(`custom:${col.id}`, col);
    }
    return map;
  }, [customColumns]);
  const filterableCustomCols = useMemo(
    () =>
      customColumns.filter(
        (col) => col.filterable && (col.type === 'select' || col.type === 'tags' || col.type === 'checkbox'),
      ),
    [customColumns],
  );
  const [customFilters, setCustomFilters] = useState<Record<string, Set<string>>>({});
  const [tagMenuOpen, setTagMenuOpen] = useState(false);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [toolbarMenuAnchor, setToolbarMenuAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [batchCatAnchor, setBatchCatAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const importMenuRef = useRef<HTMLDivElement | null>(null);
  const DEFAULT_COL_WIDTHS: Record<string, number> = {
    title: 360,
    authors: 136,
    venue: 184,
    tags: 112,
    citations: 58,
    year: 56,
    doi: 148,
    keywords: 160,
    importedAt: 96,
    lastReadAt: 96,
    readingProgress: 74,
    source: 76,
    abstract: 220,
    userNote: 180,
  };
  const [colWidths, setColWidths] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('readit-paper-cols-v3');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        const next: Record<string, number> = { ...DEFAULT_COL_WIDTHS };
        for (const [key, val] of Object.entries(parsed)) {
          if (typeof val === 'number' && Number.isFinite(val)) {
            next[key] = Math.min(760, Math.max(46, Math.round(val)));
          }
        }
        return next;
      }
    } catch {
      // ignore
    }
    return DEFAULT_COL_WIDTHS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('readit-paper-cols-v3', JSON.stringify(colWidths));
    } catch {
      // ignore
    }
  }, [colWidths]);

  useEffect(() => {
    return undefined;
  }, [importMenuOpen]);

  const startColResize = (
    event: PointerEvent<HTMLDivElement>,
    col: string,
    min: number,
    max: number,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const headerRow = event.currentTarget.closest('[data-col-header-row]') as HTMLElement | null;
    const fullCols = ['title', ...orderedTableColumns];
    const colIdx = fullCols.indexOf(col);
    const neighborCol = !allowHorizontalScroll && colIdx >= 0 ? fullCols[colIdx + 1] ?? null : null;

    if (!allowHorizontalScroll && !neighborCol) {
      return;
    }

    const leftEl = headerRow?.querySelector(`[data-col-key="${col}"]`) as HTMLElement | null;
    const rightEl = neighborCol
      ? (headerRow?.querySelector(`[data-col-key="${neighborCol}"]`) as HTMLElement | null)
      : null;
    const startLeft = leftEl?.getBoundingClientRect().width || colWidths[col] || DEFAULT_COL_WIDTHS[col] || 120;
    const startRight = neighborCol
      ? rightEl?.getBoundingClientRect().width || colWidths[neighborCol] || DEFAULT_COL_WIDTHS[neighborCol] || 120
      : 0;
    const baselineWidths: Record<string, number> = {};
    if (!allowHorizontalScroll && headerRow) {
      for (const key of fullCols) {
        const el = headerRow.querySelector(`[data-col-key="${key}"]`) as HTMLElement | null;
        const measured = el?.getBoundingClientRect().width;
        if (measured && measured > 0) {
          baselineWidths[key] = Math.round(measured);
        }
      }
    }
    const minLeft = Math.min(min, Math.max(40, Math.round(startLeft + startRight - 40)));
    const minRight = Math.min(neighborCol === 'title' ? 140 : 44, Math.max(40, Math.round(startLeft + startRight - 40)));

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    const onMove = (moveEvent: globalThis.PointerEvent) => {
      const rawDelta = moveEvent.clientX - startX;
      if (neighborCol) {
        // Adjacent-pair resize: snapshot all rendered widths so fr-based tracks keep every other column frozen.
        const minDelta = minLeft - startLeft;
        const maxDelta = startRight - minRight;
        const delta = minDelta <= maxDelta ? Math.max(minDelta, Math.min(maxDelta, rawDelta)) : 0;
        const nextLeft = Math.round(startLeft + delta);
        const nextRight = Math.round(startLeft + startRight - nextLeft);
        setColWidths((prev) => ({
          ...prev,
          ...baselineWidths,
          [col]: nextLeft,
          [neighborCol]: nextRight,
        }));
        return;
      }
      setColWidths((prev) => ({
        ...prev,
        [col]: Math.min(max, Math.max(min, Math.round(startLeft + rawDelta))),
      }));
    };
    const onUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const INLINE_ONLY_COLS = useMemo(() => new Set<LibraryColumnKey>(['title', 'ccf', 'overview', 'readStatus']), []);
  const orderedVisibleColumns: LibraryColumnKey[] = useMemo(
    () =>
      visibleColumns && visibleColumns.length > 0
        ? visibleColumns
        : ['title', 'authors', 'venue', 'ccf', 'citations', 'year', 'tags', 'overview', 'readStatus'],
    [visibleColumns],
  );
  const visibleColSet = useMemo(() => new Set<LibraryColumnKey>(orderedVisibleColumns), [orderedVisibleColumns]);
  const orderedTableColumns = useMemo(
    () =>
      orderedVisibleColumns.filter(
        (key) =>
          !INLINE_ONLY_COLS.has(key) &&
          (!key.startsWith('custom:') || customColumnByKey.has(key)),
      ),
    [INLINE_ONLY_COLS, customColumnByKey, orderedVisibleColumns],
  );
  const reflowRows = !allowHorizontalScroll && orderedTableColumns.every(key =>
    ['authors', 'venue', 'citations', 'year', 'tags'].includes(key),
  );
  const showVenue = visibleColSet.has('venue');
  const showCcf = visibleColSet.has('ccf');
  const showCitations = visibleColSet.has('citations');
  const showYear = visibleColSet.has('year');
  const showTags = visibleColSet.has('tags');
  const showOverview = visibleColSet.has('overview');
  const showReadStatus = visibleColSet.has('readStatus');

  const resetColWidths = () => setColWidths(DEFAULT_COL_WIDTHS);
  const wideGridStyle = allowHorizontalScroll
    ? {
        gridTemplateColumns: [
          `${colWidths.title ?? 360}px`,
          ...orderedTableColumns.map((col) => `${colWidths[col] ?? DEFAULT_COL_WIDTHS[col] ?? 120}px`),
          'minmax(0, 1fr)',
        ].join(' '),
        minWidth: '100%',
        width: 'max-content',
      }
    : {
        gridTemplateColumns:
          orderedTableColumns.length === 0
            ? 'minmax(180px, 1fr)'
            : [
                `minmax(0, ${Math.max(80, colWidths.title ?? 360)}fr)`,
                ...orderedTableColumns.map(
                  (col) => `minmax(${col === 'year' || col === 'citations' ? '3.3rem' : '0'}, ${Math.max(36, colWidths[col] ?? DEFAULT_COL_WIDTHS[col] ?? 120)}fr)`,
                ),
              ].join(' '),
        width: '100%',
      };
  const formatDateCell = (ts?: number | null) => {
    if (!ts || !Number.isFinite(ts)) return '—';
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const [venueSortDirection, setVenueSortDirection] = useState<'asc' | 'desc' | null>(null);
  const [citationSortDirection, setCitationSortDirection] = useState<'asc' | 'desc' | null>(null);
  const [ccfFilters, setCcfFilters] = useState<Set<string>>(() => new Set());
  const [icoreFilters, setIcoreFilters] = useState<Set<string>>(() => new Set());
  const [journalFilters, setJournalFilters] = useState<Set<string>>(() => new Set());
  const [onlyReview, setOnlyReview] = useState(false);
  const [readFilters, setReadFilters] = useState<Set<'unread' | 'read'>>(() => new Set());
  const [onlyFavorite, setOnlyFavorite] = useState(false);
  const [onlyOverview, setOnlyOverview] = useState(false);
  const [onlyMissingVenue, setOnlyMissingVenue] = useState(false);
  const [venueFilters, setVenueFilters] = useState<Set<string>>(() => new Set());
  const [tagFilters, setTagFilters] = useState<Set<string>>(() => new Set());
  const [yearFrom, setYearFrom] = useState<string>('');
  const [yearTo, setYearTo] = useState<string>('');
  const [batchCategoryMenuOpen, setBatchCategoryMenuOpen] = useState(false);
  const [dropIndicator, setDropIndicator] = useState<{
    paperId: string;
    placement: 'before' | 'after';
  } | null>(null);
  const [draggingPaperId, setDraggingPaperId] = useState<string | null>(null);
  const sortDragRef = useRef<{
    paperId: string;
    paperTitle: string;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const categoryDragRef = useRef<{
    paperId: string;
    paperTitle: string;
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const [sortDraggingPaperId, setSortDraggingPaperId] = useState<string | null>(null);
  const [categoryDraggingPaperId, setCategoryDraggingPaperId] = useState<string | null>(null);
  const [dragGhost, setDragGhost] = useState<{
    paperTitle: string;
    x: number;
    y: number;
    mode: 'sort' | 'category';
    targetCategoryName: string | null;
  } | null>(null);
  const [suppressClickPaperId, setSuppressClickPaperId] = useState<string | null>(null);
  const [heatmapRevision, setHeatmapRevision] = useState(0);

  useEffect(() => {
    if (!dragGhost) {
      return undefined;
    }

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'grabbing';
    document.body.style.userSelect = 'none';

    return () => {
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
    };
  }, [dragGhost]);

  const manualSortingEnabled = sortBy === 'manual' && !selectedTagId && !venueSortDirection && !citationSortDirection;
  const sortValue = `${sortBy}:${sortDirection}`;
  const selectedIdSet = useMemo(() => new Set(selectedPaperIds), [selectedPaperIds]);
  const multiSelectActive = selectedPaperIds.length > 0;
  const [savingViewOpen, setSavingViewOpen] = useState(false);
  const [savingViewName, setSavingViewName] = useState('');
  const lastViewNonceRef = useRef(0);

  useEffect(() => {
    if (!applyViewSignal || applyViewSignal.nonce === lastViewNonceRef.current) {
      return;
    }
    lastViewNonceRef.current = applyViewSignal.nonce;
    const f = applyViewSignal.filters;
    setCcfFilters(new Set(f.ccfFilters));
    setIcoreFilters(new Set(f.icoreFilters || []));
    setJournalFilters(new Set(f.journalFilters || []));
    setOnlyReview(false);
    setVenueFilters(new Set(f.venueFilters));
    setYearFrom(f.yearFrom ?? '');
    setYearTo(f.yearTo ?? '');
    setReadFilters(new Set(f.readFilters ?? []));
    setOnlyFavorite(Boolean(f.onlyFavorite));
    setOnlyOverview(Boolean(f.onlyOverview));
    setOnlyMissingVenue(Boolean(f.onlyMissingVenue));
    setTagFilters(new Set(f.tagFilters ?? []));
    const nextCustom: Record<string, Set<string>> = {};
    for (const [k, vals] of Object.entries(f.customFilters ?? {})) {
      if (Array.isArray(vals) && vals.length > 0) {
        nextCustom[k] = new Set(vals);
      }
    }
    setCustomFilters(nextCustom);
    setTagMenuOpen(false);
  }, [applyViewSignal]);
  const currentSortLabel = useMemo(() => {
    if (venueSortDirection || citationSortDirection) {
      return locale === 'en-US' ? 'Sort' : '排序';
    }
    const found = SORT_OPTIONS.find((opt) => opt.value === sortValue);
    if (!found) {
      return locale === 'en-US' ? 'Sort' : '排序';
    }
    return locale === 'en-US' ? found.labelEn : found.labelZh;
  }, [citationSortDirection, locale, sortValue, venueSortDirection]);

  useEffect(() => {
    if (!tagMenuOpen && !sortMenuOpen && !batchCategoryMenuOpen) {
      return undefined;
    }

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTagMenuOpen(false);
        setSortMenuOpen(false);
        setBatchCategoryMenuOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [batchCategoryMenuOpen, sortMenuOpen, tagMenuOpen]);

  const heatmapsByPaperId = useMemo(() => {
    if (!showReadingHeatmap || papers.length === 0) {
      return {} as Record<string, PdfReadingHeatmap | null>;
    }

    const historyMap = loadPaperHistoryMap();
    const nextHeatmaps: Record<string, PdfReadingHeatmap | null> = {};

    for (const paper of papers) {
      const history = historyMap[`native-library:${paper.id}`];
      const latestHeatmap = Object.values(history?.pdfReadingHeatmaps ?? {})
        .filter((heatmap) => heatmap.totalMs > 0)
        .sort((left, right) => right.updatedAt - left.updatedAt)[0] ?? null;

      nextHeatmaps[paper.id] = latestHeatmap;
    }

    return nextHeatmaps;
  }, [heatmapRevision, papers, showReadingHeatmap]);

  useEffect(() => {
    if (!showReadingHeatmap) {
      return undefined;
    }

    const handleHeatmapUpdated = () => {
      setHeatmapRevision((current) => current + 1);
    };

    window.addEventListener(PAPER_READING_HEATMAP_UPDATED_EVENT, handleHeatmapUpdated);
    return () => {
      window.removeEventListener(PAPER_READING_HEATMAP_UPDATED_EVENT, handleHeatmapUpdated);
    };
  }, [showReadingHeatmap]);

  const findPointerDropTarget = (
    clientX: number,
    clientY: number,
  ): { paperId: string; placement: 'before' | 'after' } | null => {
    const element = document.elementFromPoint(clientX, clientY);
    const row = element?.closest<HTMLElement>('[data-paper-row-id]');
    const paperId = row?.dataset.paperRowId;

    if (!row || !paperId) {
      return null;
    }

    const rect = row.getBoundingClientRect();
    const placement: 'before' | 'after' =
      (shelf ? clientX < rect.left + rect.width / 2 : clientY < rect.top + rect.height / 2) ? 'before' : 'after';

    return { paperId, placement };
  };

  const findCategoryDropTarget = (
    clientX: number,
    clientY: number,
  ): { id: string; name: string | null } | null => {
    const element = document.elementFromPoint(clientX, clientY);
    const target = element?.closest<HTMLElement>('[data-paperquay-category-drop-id]');
    const id = target?.dataset.paperquayCategoryDropId;

    return id ? { id, name: target?.dataset.paperquayCategoryName ?? null } : null;
  };

  const handlePaperDragOver = (
    event: DragEvent<HTMLDivElement>,
    paper: LiteraturePaper,
  ) => {
    const draggedPaperId =
      draggingPaperId || event.dataTransfer.getData('application/x-paperquay-paper-id');

    if (!draggedPaperId || draggedPaperId === paper.id) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';

    const rect = event.currentTarget.getBoundingClientRect();
    const placement = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    setDropIndicator({ paperId: paper.id, placement });
  };

  const handlePaperDrop = (
    event: DragEvent<HTMLDivElement>,
    paper: LiteraturePaper,
  ) => {
    const draggedPaperId =
      draggingPaperId || event.dataTransfer.getData('application/x-paperquay-paper-id');

    setDropIndicator(null);
    setDraggingPaperId(null);

    if (!draggedPaperId || draggedPaperId === paper.id) {
      return;
    }

    event.preventDefault();

    const rect = event.currentTarget.getBoundingClientRect();
    const placement = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    onPaperReorder(draggedPaperId, paper.id, placement);
  };

  const resetSortDrag = () => {
    sortDragRef.current = null;
    setDropIndicator(null);
    setSortDraggingPaperId(null);
    setDragGhost(null);
    onPaperPointerDragOverCategory(null);
  };

  const resetCategoryDrag = () => {
    categoryDragRef.current = null;
    setCategoryDraggingPaperId(null);
    setDragGhost(null);
    onPaperPointerDragOverCategory(null);
  };

  const handleSortPointerDown = (
    event: PointerEvent<HTMLElement>,
    paper: LiteraturePaper,
  ) => {
    if (!manualSortingEnabled || event.button !== 0) {
      return;
    }

    if (!shelf) event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    sortDragRef.current = {
      paperId: paper.id,
      paperTitle: paper.title,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
  };

  const handleSortPointerMove = (event: PointerEvent<HTMLElement>) => {
    const dragState = sortDragRef.current;

    if (!dragState) {
      return;
    }

    const distance = Math.hypot(
      event.clientX - dragState.startX,
      event.clientY - dragState.startY,
    );

    if (!dragState.active && distance < 4) {
      return;
    }

    event.preventDefault();
    dragState.active = true;
    setSortDraggingPaperId(dragState.paperId);
    const categoryTarget = findCategoryDropTarget(event.clientX, event.clientY);
    onPaperPointerDragOverCategory(categoryTarget?.id ?? null);
    setDragGhost({
      paperTitle: dragState.paperTitle,
      x: event.clientX,
      y: event.clientY,
      mode: categoryTarget ? 'category' : 'sort',
      targetCategoryName: categoryTarget?.name ?? null,
    });
    const target = categoryTarget ? null : findPointerDropTarget(event.clientX, event.clientY);

    if (!target || target.paperId === dragState.paperId) {
      setDropIndicator(null);
      return;
    }

    setDropIndicator(target);
  };

  const handleSortPointerUp = (event: PointerEvent<HTMLElement>) => {
    const dragState = sortDragRef.current;

    if (!dragState) {
      return;
    }

    event.currentTarget.releasePointerCapture(event.pointerId);
    const categoryTarget = findCategoryDropTarget(event.clientX, event.clientY);
    const target = categoryTarget ? null : findPointerDropTarget(event.clientX, event.clientY);

    if (dragState.active && shelf) {
      setSuppressClickPaperId(dragState.paperId);
      window.setTimeout(() => setSuppressClickPaperId(null), 0);
    }
    if (dragState.active && categoryTarget) {
      onPaperDropOnCategory(dragState.paperId, categoryTarget.id);
    } else if (dragState.active && target && target.paperId !== dragState.paperId) {
      onPaperReorder(dragState.paperId, target.paperId, target.placement);
    }

    resetSortDrag();
  };

  const handleCategoryPointerDown = (
    event: PointerEvent<HTMLDivElement>,
    paper: LiteraturePaper,
  ) => {
    if (event.button !== 0) {
      return;
    }

    const targetEl = event.target as HTMLElement;
    if (targetEl.closest('[data-paper-sort-handle]') || targetEl.closest('button')) {
      return;
    }

    event.currentTarget.setPointerCapture(event.pointerId);
    categoryDragRef.current = {
      paperId: paper.id,
      paperTitle: paper.title,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
  };

  const handleCategoryPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const dragState = categoryDragRef.current;

    if (!dragState) {
      return;
    }

    const distance = Math.hypot(
      event.clientX - dragState.startX,
      event.clientY - dragState.startY,
    );

    if (!dragState.active && distance < 6) {
      return;
    }

    event.preventDefault();
    dragState.active = true;
    setCategoryDraggingPaperId(dragState.paperId);
    const categoryTarget = findCategoryDropTarget(event.clientX, event.clientY);
    onPaperPointerDragOverCategory(categoryTarget?.id ?? null);
    setDragGhost({
      paperTitle: dragState.paperTitle,
      x: event.clientX,
      y: event.clientY,
      mode: 'category',
      targetCategoryName: categoryTarget?.name ?? null,
    });
  };

  const handleCategoryPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const dragState = categoryDragRef.current;

    if (!dragState) {
      return;
    }

    event.currentTarget.releasePointerCapture(event.pointerId);
    const categoryTarget = findCategoryDropTarget(event.clientX, event.clientY);

    if (dragState.active) {
      event.preventDefault();
      setSuppressClickPaperId(dragState.paperId);
      window.setTimeout(() => setSuppressClickPaperId(null), 0);

      if (categoryTarget) {
        onPaperDropOnCategory(dragState.paperId, categoryTarget.id);
      }
    }

    resetCategoryDrag();
  };

  const handleRowKeyDown = (
    event: KeyboardEvent<HTMLDivElement>,
    paper: LiteraturePaper,
  ) => {
    if (event.target !== event.currentTarget || event.nativeEvent.isComposing) return;
    if (!event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      const forward = event.key === 'PageDown' && paper.id === pageIds[pageIds.length - 1] && page.end < visiblePapers.length;
      const back = event.key === 'PageUp' && paper.id === pageIds[0] && page.start > 0;
      if (forward || back) {
        event.preventDefault();
        jumpToPaper(forward ? page.end : page.start - 1);
        return;
      }
    }
    if (event.key === 'Escape' && !multiSelectActive && searchQuery && searchInputRef?.current) {
      event.preventDefault();
      searchInputRef.current.focus();
      searchInputRef.current.select();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      onOpenPaper(paper);
      return;
    }

    if (event.key === ' ') {
      event.preventDefault();
      onSelectPaper(paper.id);
    }
  };

  const toggleSetValue = <T,>(
    setter: (updater: (prev: Set<T>) => Set<T>) => void,
    value: T,
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const tagHueMap = useMemo(() => {
    const allNames: string[] = [];
    for (const tag of tags) allNames.push(tag.name);
    for (const paper of papers) {
      for (const tag of paper.tags ?? []) allNames.push(tag.name);
    }
    return buildTagHueMap(allNames);
  }, [papers, tags]);

  const activeFilterCount =
    (showCcf ? ccfFilters.size + icoreFilters.size + journalFilters.size : 0) +
    (onlyReview ? 1 : 0) +
    (showReadStatus ? readFilters.size : 0) +
    (onlyFavorite ? 1 : 0) +
    (showOverview && onlyOverview ? 1 : 0) +
    (showVenue && onlyMissingVenue ? 1 : 0) +
    (showVenue ? venueFilters.size : 0) +
    (showYear && (yearFrom.trim() || yearTo.trim()) ? 1 : 0) +
    (showTags ? new Set([...tagFilters, ...(selectedTagId ? [selectedTagId] : [])]).size : 0) +
    filterableCustomCols.reduce((sum, col) => sum + (customFilters[col.id]?.size ?? 0), 0);

  const resetAllFilters = () => {
    setCcfFilters(new Set());
    setIcoreFilters(new Set());
    setJournalFilters(new Set());
    setOnlyReview(false);
    setReadFilters(new Set());
    setOnlyFavorite(false);
    setOnlyOverview(false);
    setOnlyMissingVenue(false);
    setVenueFilters(new Set());
    setTagFilters(new Set());
    setCustomFilters({});
    setYearFrom('');
    setYearTo('');
    onTagChange(null);
  };

  // Sort, filter and render the same set of resolved venues. In particular
  // a locally detectable conflict needs no refresh to enter the review list.
  const venueRanks = useMemo(() => new Map(papers.map(paper =>
    [paper.id, lookupVenueRankings(paper.publication, paper)] as const)), [papers]);
  const needsJournals = useMemo(() => showCcf && papers.some(paper =>
    canHaveJournalRank(paper.publication, venueRanks.get(paper.id)!)), [papers, showCcf, venueRanks]);
  const journalIndex = useJournalRanks(needsJournals);
  const reviewPaperIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, ranks] of venueRanks) {
      if (remoteReviewIds?.has(id) || ranks.reason === 'conflict') ids.add(id);
    }
    return ids;
  }, [remoteReviewIds, venueRanks]);

  const venueFilterOptions = useMemo(() => {
    if (!showVenue) return [];
    const counts = new Map<string, { count: number; tierOrder: number }>();
    for (const paper of papers) {
      const {shortName,ccf,icore} = venueRanks.get(paper.id)!;
      if (!shortName) continue;
      const existing = counts.get(shortName);
      const tierOrder = !showCcf ? 0 : ccf ? ['A','B','C'].indexOf(ccf.tier)
        : icore?.tier ? 3 + ['A*','A','B','C'].indexOf(icore.tier) : 7;
      counts.set(shortName, { count: (existing?.count ?? 0) + 1, tierOrder });
    }

    const items = Array.from(counts.entries())
      .sort((a, b) => a[1].tierOrder - b[1].tierOrder || b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .map(([name, info]) => ({ key: name, label: name, count: info.count }));
    return items;
  }, [papers, showCcf, showVenue, venueRanks]);

  const visiblePapers = useMemo(() => {
    let list = papers;
    if (onlyReview) list = list.filter((paper) => reviewPaperIds?.has(paper.id));
    if (showCcf && (ccfFilters.size || icoreFilters.size || journalFilters.size)) {
      list = list.filter((paper) => {
        const ranks = venueRanks.get(paper.id)!;
        const {ccf, icore} = ranks;
        const legacyStar = ccf?.tier === 'B' && icore?.tier === 'A*' && ccfFilters.has('B*');
        if (ccfFilters.size && !legacyStar && !ccfFilters.has(ccf?.tier ?? 'none')) return false;
        if (icoreFilters.size && !icoreFilters.has(icore?.tier ?? 'none')) return false;
        return !journalFilters.size || journalFilters.has(lookupJournalRank(journalIndex, paper.publication, ranks)?.level ?? 'none');
      });
    }
    if (showReadStatus && readFilters.size > 0 && readFilters.size < 2) {
      list = list.filter((paper) => {
        const isUnread = (heatmapsByPaperId[paper.id]?.totalMs ?? 0) <= 0 && !paper.lastReadAt && !resumes?.has(paper.id);
        return readFilters.has('unread') ? isUnread : !isUnread;
      });
    }
    if (onlyFavorite) {
      list = list.filter((paper) => Boolean(paper.isFavorite));
    }
    if (showOverview && onlyOverview) {
      list = list.filter((paper) => Boolean(paperStatuses[paper.id]?.overviewGenerated ?? paper.aiSummary?.trim()));
    }
    if (showVenue && onlyMissingVenue) {
      list = list.filter((paper) => {
        const pub = (paper.publication ?? '').trim().toLowerCase();
        return !pub || pub === 'corr' || pub.includes('arxiv');
      });
    }
    if (showVenue && venueFilters.size > 0) {
      list = list.filter((paper) => {
        const {shortName, ccf} = venueRanks.get(paper.id)!;
        return venueFilters.has(shortName) || (!ccf && venueFilters.has('__other__'));
      });
    }
    if (showTags && tagFilters.size > 0) {
      list = list.filter((paper) => (paper.tags ?? []).some((tag) => tagFilters.has(tag.id)));
    }
    for (const col of filterableCustomCols) {
      const activeVals = customFilters[col.id];
      if (!activeVals || activeVals.size === 0) continue;
      list = list.filter((paper) => {
        const raw = customValuesMap[paper.id]?.[col.id];
        if (col.type === 'checkbox') {
          const checked = Boolean(raw);
          return (activeVals.has('true') && checked) || (activeVals.has('false') && !checked);
        }
        if (col.type === 'tags') {
          return Array.isArray(raw) && raw.some((item) => typeof item === 'string' && activeVals.has(item));
        }
        return typeof raw === 'string' && activeVals.has(raw);
      });
    }
    const minYear = showYear && yearFrom.trim() ? Number.parseInt(yearFrom.trim(), 10) : NaN;
    const maxYear = showYear && yearTo.trim() ? Number.parseInt(yearTo.trim(), 10) : NaN;
    if (Number.isFinite(minYear) || Number.isFinite(maxYear)) {
      list = list.filter((paper) => {
        const y = Number.parseInt(String(paper.year ?? ''), 10);
        if (!Number.isFinite(y)) return false;
        if (Number.isFinite(minYear) && y < minYear) return false;
        if (Number.isFinite(maxYear) && y > maxYear) return false;
        return true;
      });
    }
    if (showCitations && citationSortDirection) {
      const dir = citationSortDirection === 'asc' ? 1 : -1;
      return list.slice().sort((left, right) => {
        const lc = citationsByPaperId[left.id];
        const rc = citationsByPaperId[right.id];
        const hasL = typeof lc === 'number';
        const hasR = typeof rc === 'number';
        if (!hasL && !hasR) return 0;
        if (!hasL) return 1;
        if (!hasR) return -1;
        return (lc - rc) * dir;
      });
    }
    if (!showVenue || !venueSortDirection) return list;
    const dir = venueSortDirection === 'asc' ? 1 : -1;
    const weight = (paper: LiteraturePaper) => {
      const ranks = venueRanks.get(paper.id)!;
      if (ranks.ccf) return ['A','B','C'].indexOf(ranks.ccf.tier);
      if (ranks.icore?.tier) return 3 + ['A*','A','B','C'].indexOf(ranks.icore.tier);
      const level = lookupJournalRank(journalIndex, paper.publication, ranks)?.level;
      return level === '2' ? 7 : level === '1' ? 8 : 9;
    };
    return list.slice().sort((left, right) => {
      if (showCcf) {
        const tierDelta = weight(left) - weight(right);
        if (tierDelta !== 0) return tierDelta * dir;
      }
      const leftName = venueRanks.get(left.id)!.shortName;
      const rightName = venueRanks.get(right.id)!.shortName;
      if (!leftName && !rightName) return 0;
      if (!leftName) return 1;
      if (!rightName) return -1;
      return leftName.localeCompare(rightName) * dir;
    });
  }, [ccfFilters, icoreFilters, journalFilters, journalIndex, onlyReview, reviewPaperIds, venueRanks, citationSortDirection, citationsByPaperId, customFilters, customValuesMap, filterableCustomCols, heatmapsByPaperId, onlyFavorite, onlyMissingVenue, onlyOverview, paperStatuses, papers, readFilters, resumes, showCcf, showCitations, showOverview, showReadStatus, showTags, showVenue, showYear, tagFilters, venueFilters, venueSortDirection, yearFrom, yearTo]);

  useEffect(() => {
    if (loading || locate) return;
    if (selectedPaper && visiblePapers.some((paper) => paper.id === selectedPaper.id)) return;
    const nextId = visiblePapers[0]?.id ?? null;
    if (nextId !== (selectedPaper?.id ?? null)) onFilteredSelection(nextId);
  }, [visiblePapers, selectedPaper, loading, locate, onFilteredSelection]);

  useEffect(() => {
    if (!reviewPaperIds?.size) setOnlyReview(false);
  }, [reviewPaperIds]);

  const unreadCount = useMemo(() => visiblePapers.filter(paper =>
    !paper.lastReadAt && !resumes?.has(paper.id) && !heatmapsByPaperId[paper.id]?.totalMs).length,
  [visiblePapers, resumes, heatmapsByPaperId]);

  const page = paperPage(visiblePapers.length, visiblePapers.findIndex(p => p.id === selectedPaper?.id));
  const pagePapers = useMemo(() => visiblePapers.slice(page.start, page.end),
    [visiblePapers, page.start, page.end]);
  const pageIds = useMemo(() => pagePapers.map(p => p.id), [pagePapers]);
  const pageSelected = pageIds.filter(id => selectedIdSet.has(id)).length;
  const allOnPage = pageSelected > 0 && pageSelected === pageIds.length;
  const offPage = selectedIdSet.size - pageSelected;
  const paperWindow = usePaperWindow(pagePapers, shelf, !loading && (shelf || !allowHorizontalScroll));
  useEffect(() => {
    onPageIds(loading || searchPending ? [] : pageIds);
  }, [onPageIds, pageIds, loading, searchPending]);

  const pageFocus = useRef<string>();
  const jumpToPaper = (index: number) => {
    const paper = visiblePapers[index];
    if (!paper) return;
    selectionAnchorIdRef.current = paper.id;
    pageFocus.current = paper.id;
    onFilteredSelection(paper.id);
  };
  useLayoutEffect(() => {
    const scroller = paperWindow.scroller.current;
    if (!scroller) return;
    scroller.scrollTop = 0;
    if (!pageFocus.current) return;
    const row = Array.from(scroller.querySelectorAll<HTMLElement>('[data-paper-row-id]'))
      .find(item => item.dataset.paperRowId === pageFocus.current);
    pageFocus.current = undefined;
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [page.index, paperWindow.scroller]);

  // A Buddy result may be on a later page, or outside the user's filters.
  // In the latter case the inspector can preview it without resetting the list.
  useLayoutEffect(() => {
    if (!locate || loading || (searchPending && !error)) return;
    if (!visiblePapers.some(paper => paper.id === locate.id)) {
      onLocated(false);
      return;
    }
    if (selectedPaper?.id !== locate.id) {
      onFilteredSelection(locate.id);
      return;
    }
    selectionAnchorIdRef.current = locate.id;
    const row = paperWindow.scroller.current?.querySelector<HTMLElement>('[data-paper-row-id][aria-current=true]');
    row?.scrollIntoView({ block: 'center', inline: 'nearest' });
    onLocated(Boolean(row));
  }, [locate, loading, searchPending, error, onLocated, onFilteredSelection, visiblePapers, selectedPaper, paperWindow.scroller]);

  useEffect(() => {
    if (!searchJump || searchPending || loading) return;
    setSearchJump(null);
    if (document.activeElement !== searchInputRef?.current || canAsk) return;
    const index = searchJump === 'first' ? 0 : visiblePapers.length - 1;
    const paper = visiblePapers[index];
    if (!paper) return;
    onFilteredSelection(paper.id);
    selectionAnchorIdRef.current = paper.id;
    if (index < page.start || index >= page.end) {
      pageFocus.current = paper.id;
      return;
    }
    const row = paperWindow.scroller.current?.querySelectorAll<HTMLElement>('[data-paper-row-id]')[index - page.start];
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [searchJump, searchPending, loading, searchInputRef, canAsk, paperWindow.scroller,
    onFilteredSelection, visiblePapers, page.start, page.end]);

  const unreadOnly = readFilters.size === 1 && readFilters.has('unread');
  const titleSegments: Array<{ id: TitleDisplayMode; label: string }> = [
    { id: 'original', label: l('原标题', 'Original') },
    { id: 'bilingual', label: l('双语', 'Bilingual') },
  ];
  const activeSegmentIndex = Math.max(
    0,
    titleSegments.findIndex((seg) => seg.id === titleDisplayMode),
  );

  return (
    <section
      ref={rootRef}
      onWheelCapture={handleWheelCapture}
      className="pq-floating-canvas pq-paper-list-container relative flex h-full min-h-0 flex-col overflow-hidden"
    >
      <ReadingBanner papers={visiblePapers} storageDir={libraryStorageDir} resumes={resumes}
        readingTime={heatmapsByPaperId} onOpenPaper={onOpenPaper} onSelect={onSelectPaper} />
      <header className="shrink-0 px-3.5 pb-2 pt-3">
        <div className="rx-library-toolbar flex flex-wrap items-center gap-2">
          <div className="rx-library-search relative min-w-[160px] flex-1">
            <Search
              className={clsx(
                'pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 transition-colors',
                canAsk ? 'text-[var(--pq-accent)]' : 'text-[var(--pq-text-faint)]',
              )}
              strokeWidth={1.9}
            />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(event) => { setSearchJump(null); onSearchQueryChange(event.target.value); }}
              onBlur={() => setSearchJump(null)}
              aria-label={l('搜索文献', 'Search papers')}
              aria-keyshortcuts="/"
              onKeyDown={event => {
                if (event.nativeEvent.isComposing || event.keyCode === 229 || event.repeat) return;
                if (!canAsk && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
                    (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                  event.preventDefault();
                  setSearchJump(event.key === 'ArrowDown' ? 'first' : 'last');
                } else if (event.key === 'Enter' && canAsk) {
                  event.preventDefault();
                  askBuddy();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  if (searchQuery) onSearchQueryChange('');
                  else event.currentTarget.blur();
                }
              }}
              placeholder={l('搜索文献', 'Search papers')}
              className={clsx(
                'pq-input h-8 w-full rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] pl-9 text-pq-base text-[var(--pq-text)] placeholder:text-[var(--pq-text-faint)]',
                canAsk ? 'pr-32' : 'pr-9',
              )}
            />
            {!searchQuery && (
              <span className="rx-hey-hint" aria-hidden="true">
                {l('搜索文献，输入 hey 问 Buddy…', 'Search papers or type hey for Buddy…')}
              </span>
            )}
            {canAsk && (
              <button type="button" data-hey-submit onClick={askBuddy}
                aria-label={hey ? l('问 Buddy', 'Ask Buddy') : l('打开 Buddy', 'Open Buddy')}
                className="absolute right-8 top-1/2 -translate-y-1/2 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-bg)] px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-accent)]">
                <span>{hey ? l('问 Buddy ↵', 'Ask Buddy ↵') : l('打开 Buddy ↵', 'Open Buddy ↵')}</span>
                <CornerDownLeft size={14} />
              </button>
            )}
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                className="pq-icon-button absolute right-2 top-1/2 h-5 w-5 -translate-y-1/2"
                aria-label={l('清空搜索', 'Clear search')}
              >
                <X className="h-3 w-3" strokeWidth={2.2} />
              </button>
            ) : (
              <span className="pointer-events-none absolute right-2 top-1/2 inline-flex h-[18px] min-w-[18px] -translate-y-1/2 items-center justify-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-1 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                /
              </span>
            )}
          </div>

          <button type="button" className="rx-compact-language" aria-pressed={titleDisplayMode === 'bilingual'}
            aria-label={l('双语标题', 'Bilingual titles')} title={l('双语标题', 'Bilingual titles')}
            onClick={() => onTitleDisplayModeChange(titleDisplayMode === 'bilingual' ? 'original' : 'bilingual')}>
            <Languages size={15} />
          </button>
          <div
            role="radiogroup"
            aria-label={l('标题显示模式', 'Title display mode')}
            className="relative grid h-8 shrink-0 grid-cols-2 items-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-[2px]"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute bottom-[2px] left-[2px] top-[2px] rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-1)] transition-transform duration-150"
              style={{
                width: 'calc((100% - 4px) / 2)',
                transform: `translateX(${activeSegmentIndex * 100}%)`,
              }}
            />
            {titleSegments.map((segment) => {
              const active = titleDisplayMode === segment.id;
              return (
                <button
                  key={segment.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onTitleDisplayModeChange(segment.id)}
                  className={clsx(
                    'relative z-10 h-full rounded-[var(--pq-radius-sm)] px-2.5 text-pq-sm font-medium transition-colors duration-150',
                    active
                      ? 'text-[var(--pq-text)]'
                      : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                  )}
                >
                  {segment.label}
                </button>
              );
            })}
          </div>

          <div className="rx-library-tools flex items-center gap-1">
            <div ref={tagMenuRef} className="relative">
              <button
                type="button"
                aria-label={l('筛选', 'Filter')}
                title={l('筛选', 'Filter')}
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setToolbarMenuAnchor({ x: Math.max(8, rect.right - 352), y: rect.bottom + 4 });
                  setTagMenuOpen((open) => !open);
                  setSortMenuOpen(false);
                  setImportMenuOpen(false);
                }}
                className={clsx(
                  'inline-flex h-8 items-center gap-1 rounded-[var(--pq-radius-sm)] border px-2 text-pq-sm font-medium transition-colors',
                  activeFilterCount > 0
                    ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                    : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                )}
              >
                <Filter className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                <span className="rx-filter-label whitespace-nowrap">
                  {activeFilterCount > 0
                    ? l(`筛选 ${activeFilterCount}`, `Filter ${activeFilterCount}`)
                    : l('筛选', 'Filter')}
                </span>
                <ChevronDown className="h-3 w-3 opacity-70" strokeWidth={2} />
              </button>
              {tagMenuOpen ? (
                <FloatingMenuSurface
                  x={toolbarMenuAnchor.x}
                  y={toolbarMenuAnchor.y}
                  lockDirection
                  onClose={() => setTagMenuOpen(false)}
                  className="pq-acrylic pq-model-menu w-[min(352px,calc(100vw-24px))] space-y-3 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-pq-sm font-semibold text-[var(--pq-text)]">
                      {l('筛选', 'Filters')}
                    </span>
                    <div className="flex items-center gap-2">
                      {activeFilterCount > 0 ? (
                        <button
                          type="button"
                          onClick={resetAllFilters}
                          className="text-pq-sm text-[var(--pq-accent)] hover:underline"
                        >
                          {l('重置', 'Reset')}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setTagMenuOpen(false)}
                        aria-label={l('关闭筛选', 'Close filters')}
                        title={l('关闭筛选 (Esc)', 'Close filters (Esc)')}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                      >
                        <X className="h-3.5 w-3.5" strokeWidth={1.9} />
                      </button>
                    </div>
                  </div>

                  {showCcf && (
                    <section className="space-y-1.5">
                      <div className="mb-2 flex items-center justify-between text-pq-xs text-[var(--pq-text-faint)]">
                        <span>{l('会议与期刊分级 · 2026', 'Venue rankings · 2026')}</span>
                        <span>{l('各行同时满足', 'Match all rows')}</span>
                      </div>
                      <RankingFilter label="CCF" options={ccfFilters.has('B*') ? ['A','B','C','B*'] : ['A','B','C']}
                        active={ccfFilters} toggle={(id) => toggleSetValue(setCcfFilters,id)} />
                      <RankingFilter label="ICORE" options={['A*','A','B','C']} active={icoreFilters}
                        toggle={(id) => toggleSetValue(setIcoreFilters,id)} />
                      <RankingFilter label={l('挪威期刊', 'Norway')} options={['2','1']} active={journalFilters}
                        toggle={(id) => toggleSetValue(setJournalFilters,id)} />
                    </section>
                  )}

                  {showVenue && venueFilterOptions.length > 0 ? (
                    <div>
                      <div className="mb-1.5 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                        {l('会议 / 期刊', 'Venue')}
                      </div>
                      <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain">
                        {venueFilterOptions.map((item) => {
                          const active = venueFilters.has(item.key);
                          return (
                            <button
                              key={item.key}
                              type="button"
                              aria-pressed={active}
                              onClick={() => toggleSetValue(setVenueFilters, item.key)}
                              className={clsx(
                                'inline-flex max-w-full items-center gap-1 rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm transition-colors',
                                active
                                  ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                              )}
                            >
                              <span className="truncate">{displayVenueName(item.label, locale)}</span>
                              <span className="text-pq-xs tabular-nums opacity-65">{item.count}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {showYear ? (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-pq-xs font-medium text-[var(--pq-text-faint)]">
                      <span>{l('年份', 'Year')}</span>
                      <div className="flex gap-1">
                        {[1, 3, 5].map((span) => {
                          const currentYear = new Date().getFullYear();
                          const targetFrom = String(currentYear - span + 1);
                          const active = yearFrom === targetFrom && yearTo === String(currentYear);
                          return (
                            <button
                              key={span}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                if (active) {
                                  setYearFrom('');
                                  setYearTo('');
                                } else {
                                  setYearFrom(targetFrom);
                                  setYearTo(String(currentYear));
                                }
                              }}
                              className={clsx(
                                'rounded-[var(--pq-radius-sm)] border px-1.5 py-[1px] text-pq-xs transition-colors',
                                active
                                  ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                  : 'border-transparent text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                              )}
                            >
                              {l(`近${span}年`, `${span}y`)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={yearFrom}
                        onChange={(event) => setYearFrom(event.target.value)}
                        placeholder={l('起', 'From')}
                        className="pq-input h-7 w-full px-2 text-pq-sm tabular-nums"
                      />
                      <span className="text-pq-xs text-[var(--pq-text-faint)]">—</span>
                      <input
                        type="number"
                        value={yearTo}
                        onChange={(event) => setYearTo(event.target.value)}
                        placeholder={l('止', 'To')}
                        className="pq-input h-7 w-full px-2 text-pq-sm tabular-nums"
                      />
                    </div>
                  </div>
                  ) : null}

                  <div>
                    <div className="mb-1.5 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                      {l('状态', 'Status')}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {showReadStatus ? ([
                        { id: 'unread' as const, label: l('未读', 'Unread') },
                        { id: 'read' as const, label: l('已读', 'Read') },
                      ]).map((item) => {
                        const active = readFilters.has(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => toggleSetValue(setReadFilters, item.id)}
                            className={clsx(
                              'rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm transition-colors',
                              active
                                ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                                : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                            )}
                          >
                            {item.label}
                          </button>
                        );
                      }) : null}
                      <button
                        type="button"
                        aria-pressed={onlyFavorite}
                        onClick={() => setOnlyFavorite((v) => !v)}
                        className={clsx(
                          'rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm transition-colors',
                          onlyFavorite
                            ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                            : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                        )}
                      >
                        {l('收藏', 'Starred')}
                      </button>
                      {showOverview ? (
                        <button
                          type="button"
                          aria-pressed={onlyOverview}
                          onClick={() => setOnlyOverview((v) => !v)}
                          className={clsx(
                            'rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm transition-colors',
                            onlyOverview
                              ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                              : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                          )}
                        >
                          {l('已概览', 'Overview')}
                        </button>
                      ) : null}
                      {showVenue ? (
                        <button
                          type="button"
                          aria-pressed={onlyMissingVenue}
                          onClick={() => setOnlyMissingVenue((v) => !v)}
                          className={clsx(
                            'rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm transition-colors',
                            onlyMissingVenue
                              ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                              : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                          )}
                        >
                          {l('缺收录', 'No Venue')}
                        </button>
                      ) : null}
                      {(Boolean(reviewPaperIds?.size) || onlyReview) && (
                        <button type="button" aria-pressed={onlyReview} onClick={() => setOnlyReview((value) => !value)}
                          className={clsx('rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm',
                            onlyReview ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                              : 'border-[var(--pq-border)] text-[var(--pq-text-muted)]')}>
                          {l('待核对', 'To review')} {reviewPaperIds?.size || 0}
                        </button>
                      )}
                    </div>
                  </div>

                  {showTags && tags.length > 0 ? (
                    <div>
                      <div className="mb-1.5 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                        {l('标签', 'Tags')}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {tags.map((tag) => {
                          const active = tagFilters.has(tag.id) || selectedTagId === tag.id;
                          const hue = tagHueMap.get(tag.name.trim()) ?? 214;
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                if (selectedTagId === tag.id && !tagFilters.has(tag.id)) {
                                  onTagChange(null);
                                  return;
                                }
                                toggleSetValue(setTagFilters, tag.id);
                              }}
                              className={clsx(
                                'inline-flex max-w-[148px] items-center gap-1.5 rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm transition-colors',
                                active
                                  ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                              )}
                            >
                              <span
                                aria-hidden="true"
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: `hsl(${hue}, 62%, 48%)` }}
                              />
                              <span className="truncate">{tag.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {filterableCustomCols.map((col) => {
                    const activeVals = customFilters[col.id] ?? new Set<string>();
                    const toggleVal = (val: string) => {
                      setCustomFilters((prev) => {
                        const nextSet = new Set(prev[col.id] ?? []);
                        if (nextSet.has(val)) nextSet.delete(val);
                        else nextSet.add(val);
                        return { ...prev, [col.id]: nextSet };
                      });
                    };
                    const pool =
                      col.type === 'checkbox'
                        ? [
                            { key: 'true', label: l('是', 'Yes') },
                            { key: 'false', label: l('否', 'No') },
                          ]
                        : collectCustomColumnOptionPool(col, customValuesMap).map((v) => ({
                            key: v,
                            label: v,
                          }));
                    if (pool.length === 0) return null;
                    return (
                      <div key={col.id}>
                        <div className="mb-1.5 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                          {col.name}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {pool.map((opt) => {
                            const active = activeVals.has(opt.key);
                            return (
                              <button
                                key={opt.key}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggleVal(opt.key)}
                                className={clsx(
                                  'rounded-[var(--pq-radius-sm)] border px-2 py-1 text-pq-sm transition-colors',
                                  active
                                    ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                                    : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                                )}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}

                  {onSaveView && activeFilterCount > 0 && !onlyReview ? (
                    <div className="border-t border-[var(--pq-border-subtle)] pt-2.5">
                      {savingViewOpen ? (
                        <form
                          onSubmit={(event) => {
                            event.preventDefault();
                            const trimmed = savingViewName.trim();
                            if (!trimmed) return;
                            const customObj: Record<string, string[]> = {};
                            for (const [key, setVal] of Object.entries(customFilters)) {
                              if (setVal.size > 0) customObj[key] = [...setVal];
                            }
                            onSaveView(trimmed, {
                              ccfFilters: [...ccfFilters],
                              icoreFilters: [...icoreFilters],
                              journalFilters: [...journalFilters],
                              venueFilters: [...venueFilters],
                              yearFrom,
                              yearTo,
                              readFilters: [...readFilters],
                              onlyFavorite,
                              onlyOverview,
                              onlyMissingVenue,
                              tagFilters: [...new Set([...tagFilters, ...(selectedTagId ? [selectedTagId] : [])])],
                              customFilters: customObj,
                            });
                            setSavingViewName('');
                            setSavingViewOpen(false);
                          }}
                          className="flex items-center gap-1.5"
                        >
                          <input
                            autoFocus
                            value={savingViewName}
                            onChange={(event) => setSavingViewName(event.target.value)}
                            placeholder={l('视图名称，如 近3年CCF A', 'View name…')}
                            className="pq-input h-7 min-w-0 flex-1 px-2 text-pq-sm"
                          />
                          <button
                            type="submit"
                            className="pq-button-primary h-7 shrink-0 px-2 text-pq-sm"
                          >
                            {l('保存', 'Save')}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSavingViewOpen(false);
                              setSavingViewName('');
                            }}
                            className="pq-icon-button h-7 w-7 shrink-0"
                            aria-label={l('取消', 'Cancel')}
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSavingViewOpen(true)}
                          className="inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border-strong)] bg-transparent text-pq-sm font-medium text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-accent)] hover:text-[var(--pq-accent)]"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" strokeWidth={1.8} />
                          <span>{l('保存当前筛选为智能视图', 'Save as Smart View')}</span>
                        </button>
                      )}
                    </div>
                  ) : null}
                </FloatingMenuSurface>
              ) : null}
            </div>

            <div ref={sortMenuRef} className="relative">
              <button
                type="button"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setToolbarMenuAnchor({ x: Math.max(8, rect.right - 176), y: rect.bottom + 4 });
                  setSortMenuOpen((open) => !open);
                  setTagMenuOpen(false);
                  setImportMenuOpen(false);
                }}
                className="inline-flex h-8 items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm font-medium text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
                title={l('排序方式', 'Sort by') + ' · ' + currentSortLabel}
                aria-label={l('排序方式', 'Sort by')}
              >
                <ArrowUpDown className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                <span className="rx-sort-label max-w-[84px] truncate">{currentSortLabel}</span>
                <ChevronDown className="h-3 w-3 opacity-70" strokeWidth={2} />
              </button>
              {sortMenuOpen ? (
                <FloatingMenuSurface
                  x={toolbarMenuAnchor.x}
                  y={toolbarMenuAnchor.y}
                  onClose={() => setSortMenuOpen(false)}
                  className="pq-acrylic pq-model-menu w-44 p-1"
                >
                  {SORT_OPTIONS.map((option) => {
                    const active = !venueSortDirection && !citationSortDirection && option.value === sortValue;
                    const label = locale === 'en-US' ? option.labelEn : option.labelZh;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => {
                          const [nextBy, nextDir] = option.value.split(':') as [
                            LiteraturePaperListSortBy,
                            LiteraturePaperListSortDirection,
                          ];
                          setVenueSortDirection(null);
                          setCitationSortDirection(null);
                          onSortChange(nextBy, nextDir);
                          setSortMenuOpen(false);
                        }}
                        className={clsx(
                          'flex w-full items-center justify-between rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm transition-colors',
                          active
                            ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                            : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                        )}
                      >
                        <span className="truncate">{label}</span>
                        {active ? <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} /> : null}
                      </button>
                    );
                  })}
                </FloatingMenuSurface>
              ) : null}
            </div>

            {batch && (
              <LibraryBatchTools controls={batch} storageDir={libraryStorageDir}
                filtered={visiblePapers} selected={selectedPaperIds}
                disabled={loading || working || resolvingVenues || searchPending || Boolean(error)} />
            )}

            <button
              type="button"
              onClick={onRefresh}
              disabled={working || resolvingVenues}
              className="pq-icon-button h-8 w-8 shrink-0 border border-[var(--pq-border)] bg-[var(--pq-surface-1)]"
              title={page.count > 1 ? l('刷新文库，核对本页题录', 'Refresh library and check this page') : l('刷新', 'Refresh')}
              aria-label={l('刷新', 'Refresh')}
            >
              <RefreshCw className={clsx('h-3.5 w-3.5', (working || resolvingVenues) && 'animate-spin')} strokeWidth={1.8} />
            </button>

            <div
              ref={importMenuRef}
              className="relative inline-flex h-8 shrink-0 items-center overflow-visible rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-button-bg)] text-[var(--pq-accent-button-text)]"
            >
              <button
                type="button"
                onClick={onImportPdfs}
                disabled={working}
                className="inline-flex h-full shrink-0 items-center gap-1.5 rounded-l-[var(--pq-radius-sm)] px-2.5 text-pq-sm font-medium transition-colors hover:bg-[var(--pq-accent-button-bg-hover)] disabled:opacity-50"
                title={l('导入 PDF', 'Import PDF')}
              >
                <FilePlus2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                <span className="pq-paper-toolbar-label">{l('导入 PDF', 'Import')}</span>
              </button>
              {onImportPdfFolder ? (
                <>
                  <span aria-hidden="true" className="h-4 w-[1px] bg-current opacity-20" />
                  <button
                    type="button"
                    onClick={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      setToolbarMenuAnchor({ x: Math.max(8, rect.right - 176), y: rect.bottom + 4 });
                      setTagMenuOpen(false);
                      setSortMenuOpen(false);
                      setImportMenuOpen((open) => !open);
                    }}
                    disabled={working}
                    aria-label={l('更多导入方式', 'More import options')}
                    className="inline-flex h-full shrink-0 items-center justify-center rounded-r-[var(--pq-radius-sm)] px-1.5 transition-colors hover:bg-[var(--pq-accent-button-bg-hover)] disabled:opacity-50"
                  >
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                </>
              ) : null}
              {importMenuOpen && onImportPdfFolder ? (
                <FloatingMenuSurface
                  x={toolbarMenuAnchor.x}
                  y={toolbarMenuAnchor.y}
                  onClose={() => setImportMenuOpen(false)}
                  className="pq-acrylic w-44 p-1"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setImportMenuOpen(false);
                      onImportPdfs();
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-text)] transition-colors hover:bg-[var(--pq-hover)]"
                  >
                    <FilePlus2 className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                    <span>{l('选择 PDF 文件', 'Select PDF Files')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportMenuOpen(false);
                      onImportPdfFolder();
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-text)] transition-colors hover:bg-[var(--pq-hover)]"
                  >
                    <FolderInput className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                    <span>{l('导入整个文件夹', 'Import Folder')}</span>
                  </button>
                  {onQuickAddIdentifier ? (
                    <>
                      <div className="my-1 border-t border-[var(--pq-border-subtle)]" />
                      <button
                        type="button"
                        onClick={() => {
                          setImportMenuOpen(false);
                          onQuickAddIdentifier();
                        }}
                        className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-text)] transition-colors hover:bg-[var(--pq-hover)]"
                      >
                        <Link2 className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                        <span>{l('通过 DOI 或论文链接添加', 'Add by DOI or paper link')}</span>
                      </button>
                    </>
                  ) : null}
                </FloatingMenuSurface>
              ) : null}
            </div>
          </div>
        </div>

        {identifier && (
          <div className="rx-identifier" role="group" aria-label={l('按编号查找', 'Identifier search')}>
            <span><Link2 size={14} />{identifier.kind}</span>
            <button type="button" data-id-search="record" aria-pressed={!identifier.body}
              onClick={() => identifier.onChange(false)}>{l('本篇题录', 'Exact record')}</button>
            <button type="button" data-id-search="body" aria-pressed={identifier.body}
              onClick={() => identifier.onChange(true)}>{l('正文提及', 'PDF mentions')}</button>
            <span role="status">{searchFailure ? '' : searchPending ? l('查找中…', 'Looking up…') : identifier.body
              ? l('查找已索引 PDF，包含参考文献', 'Includes references in indexed PDFs')
              : l('只核对文库中的编号和链接', 'Checks saved identifiers and links')}</span>
          </div>
        )}

        {duplicateGroupCount > 0 ? (
          <div
            className="mt-2 flex items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] border px-2.5 py-1 text-pq-sm"
            style={{
              borderColor: 'color-mix(in srgb, var(--pq-warning) 30%, transparent)',
              backgroundColor: 'color-mix(in srgb, var(--pq-warning) 8%, transparent)',
            }}
          >
            <span className="truncate text-[var(--pq-text)]">
              {l(
                `发现 ${duplicateGroupCount} 组重复文献（${duplicateExtraCount} 条多余）`,
                `${duplicateGroupCount} duplicate group(s) (${duplicateExtraCount} extra)`,
              )}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {onSelectDuplicates ? (
                <button
                  type="button"
                  onClick={onSelectDuplicates}
                  className="bg-transparent text-pq-sm font-medium text-[var(--pq-text-muted)] hover:text-[var(--pq-text)] hover:underline"
                >
                  {l('勾选查看', 'Select')}
                </button>
              ) : null}
              {onCleanDuplicates ? (
                <button
                  type="button"
                  onClick={onCleanDuplicates}
                  className="bg-transparent text-pq-sm font-medium text-[var(--pq-warning)] hover:underline"
                >
                  {l('一键去重', 'Deduplicate')}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {papers.length > 0 ? (
          <div className="pq-collection-stats">
            <strong className="truncate">{collectionName || l('文献', 'Papers')}</strong>
            <span>{visiblePapers.length === papers.length
              ? l(papers.length + ' 篇', papers.length === 1 ? '1 paper' : papers.length + ' papers')
              : l(visiblePapers.length + ' / ' + papers.length + ' 篇', visiblePapers.length + ' / ' + papers.length + ' papers')}</span>
            {showReadStatus && (unreadCount > 0 || unreadOnly) ? (
              <button type="button" aria-pressed={unreadOnly} onClick={() => setReadFilters(unreadOnly ? new Set() : new Set(['unread']))}
                title={unreadOnly ? l('取消未读筛选', 'Clear unread filter') : l('只看未读', 'Show unread papers')}>
                {l(unreadCount + ' 篇未读', unreadCount + ' unread')}{unreadOnly && <X size={12} />}
              </button>
            ) : null}
            <PaperPager page={page} total={visiblePapers.length} onChange={index => jumpToPaper(index * PAGE_SIZE)} />
            <PaperLayout shelf={shelf} onChange={chooseLayout} />
          </div>
        ) : null}

        {error ? (
          <div className="mt-2 flex items-center gap-2 rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] px-2.5 py-1 text-pq-sm text-[var(--pq-error)]">
            <span className="truncate">{error}</span>
          </div>
        ) : null}
      </header>

      <div
        ref={paperWindow.scroller}
        aria-busy={loading || searchPending}
        data-wheel-scroll-target
        data-reflow={reflowRows || undefined}
        className={clsx(
          'h-0 min-h-0 flex-1 overscroll-y-contain',
          allowHorizontalScroll && !shelf ? 'overflow-auto' : 'overflow-y-auto overflow-x-hidden',
          multiSelectActive ? 'pb-14' : 'pb-0',
        )}
        onKeyDown={(event) => {
          const target = event.target as HTMLElement | null;
          if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) return;
          if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && onSetMultiSelectPapers && visiblePapers.length > 0) {
            event.preventDefault();
            onSetMultiSelectPapers(selectPaperPage(selectedPaperIds, pageIds, true));
            return;
          }
          if (event.key === 'Escape' && multiSelectActive && onClearMultiSelect) {
            event.preventDefault();
            onClearMultiSelect();
            return;
          }
        }}
      >
        {!shelf && !loading && visiblePapers.length > 0 ? (
          <div
            data-col-header-row="true"
            className="sticky top-0 z-20 grid shrink-0 items-stretch border-b border-l-2 border-b-[var(--pq-border)] border-l-transparent bg-[var(--pq-surface-2)] text-pq-sm font-medium text-[var(--pq-text-muted)] select-none"
            style={wideGridStyle}
          >
            <div data-col-key="title" className="relative flex h-8 min-w-0 items-center gap-2 pl-3 pr-2">
              {onSetMultiSelectPapers ? (
                <button
                  type="button"
                  onClick={() => onSetMultiSelectPapers(selectPaperPage(selectedPaperIds, pageIds, !allOnPage))}
                  aria-label={l('全选当前页', 'Select all on this page')}
                  aria-pressed={allOnPage}
                  className={clsx(
                    'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors',
                    allOnPage
                      ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                      : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] hover:border-[var(--pq-accent)]',
                  )}
                >
                  {allOnPage ? (
                    <Check className="h-2.5 w-2.5" strokeWidth={3} />
                  ) : null}
                </button>
              ) : (
                <span className="h-3.5 w-3.5 shrink-0" />
              )}
              <button
                type="button"
                onClick={() => {
                  setVenueSortDirection(null);
                  setCitationSortDirection(null);
                  onSortChange('title', sortBy === 'title' && sortDirection === 'asc' ? 'desc' : 'asc');
                }}
                className="flex h-8 min-w-0 flex-1 items-center gap-1 truncate text-left hover:text-[var(--pq-text)]"
              >
                <span>{l('标题', 'Title')}</span>
                {!venueSortDirection && !citationSortDirection && sortBy === 'title' ? <span>{sortDirection === 'asc' ? '↑' : '↓'}</span> : null}
              </button>
              <div
                onPointerDown={(event) => startColResize(event, 'title', 180, 760)}
                onDoubleClick={resetColWidths}
                className="group/resize absolute -right-[5px] top-0 bottom-0 z-10 flex w-[10px] cursor-col-resize items-center justify-center"
              >
                <span className="h-3.5 w-[1px] bg-[var(--pq-border-strong)] transition-[height,width,background-color] group-hover/resize:h-full group-hover/resize:w-[2px] group-hover/resize:bg-[var(--pq-accent)]" />
              </div>
            </div>
            {orderedTableColumns.map((colKey, colIndex) => {
              const isLastTableCol = !allowHorizontalScroll && colIndex === orderedTableColumns.length - 1;
              const handleResize = (min = 64, max = 420) =>
                isLastTableCol ? null : (
                  <div
                    onPointerDown={(event) => startColResize(event, colKey, min, max)}
                    onDoubleClick={resetColWidths}
                    className="group/resize absolute -right-[5px] top-0 bottom-0 z-10 flex w-[10px] cursor-col-resize items-center justify-center"
                  >
                    <span className="h-3.5 w-[1px] bg-[var(--pq-border-strong)] transition-[height,width,background-color] group-hover/resize:h-full group-hover/resize:w-[2px] group-hover/resize:bg-[var(--pq-accent)]" />
                  </div>
                );
              if (colKey === 'authors') {
                return (
                  <div key={colKey} data-col-key={colKey} className="relative flex h-8 min-w-0 items-center px-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setVenueSortDirection(null);
                        setCitationSortDirection(null);
                        onSortChange('author', sortBy === 'author' && sortDirection === 'asc' ? 'desc' : 'asc');
                      }}
                      className="flex w-full items-center gap-1 truncate text-left hover:text-[var(--pq-text)]"
                    >
                      <span>{l('作者', 'Authors')}</span>
                      {!venueSortDirection && !citationSortDirection && sortBy === 'author' ? <span>{sortDirection === 'asc' ? '↑' : '↓'}</span> : null}
                    </button>
                    {handleResize(72, 360)}
                  </div>
                );
              }
              if (colKey === 'venue') {
                return (
                  <div key={colKey} data-col-key={colKey} className="relative flex h-8 min-w-0 items-center px-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCitationSortDirection(null);
                        setVenueSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
                      }}
                      className="flex w-full items-center gap-1 truncate text-left hover:text-[var(--pq-text)]"
                    >
                      <span>{showCcf ? l('会议 / 期刊 · 分级', 'Venue · Rank') : l('会议 / 期刊', 'Venue')}</span>
                      {venueSortDirection ? <span>{venueSortDirection === 'asc' ? '↑' : '↓'}</span> : null}
                    </button>
                    {handleResize(96, 380)}
                  </div>
                );
              }
              if (colKey === 'citations') {
                return (
                  <div key={colKey} data-col-key={colKey} className="relative flex h-8 min-w-0 items-center justify-center px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setVenueSortDirection(null);
                        setCitationSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
                      }}
                      className="flex w-full items-center justify-center gap-0.5 truncate text-center hover:text-[var(--pq-text)]"
                    >
                      <span>{l('引用', 'Cites')}</span>
                      {citationSortDirection ? <span>{citationSortDirection === 'asc' ? '↑' : '↓'}</span> : null}
                    </button>
                    {handleResize(46, 140)}
                  </div>
                );
              }
              if (colKey === 'year') {
                return (
                  <div key={colKey} data-col-key={colKey} className="relative flex h-8 min-w-0 items-center justify-center px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setVenueSortDirection(null);
                        setCitationSortDirection(null);
                        onSortChange('year', sortBy === 'year' && sortDirection === 'desc' ? 'asc' : 'desc');
                      }}
                      className="flex w-full items-center justify-center gap-0.5 truncate text-center hover:text-[var(--pq-text)]"
                    >
                      <span>{l('年份', 'Year')}</span>
                      {!venueSortDirection && !citationSortDirection && sortBy === 'year' ? <span>{sortDirection === 'asc' ? '↑' : '↓'}</span> : null}
                    </button>
                    {handleResize(46, 120)}
                  </div>
                );
              }
              if (colKey === 'importedAt' || colKey === 'lastReadAt') {
                const isImported = colKey === 'importedAt';
                return (
                  <div key={colKey} data-col-key={colKey} className="relative flex h-8 min-w-0 items-center justify-center px-2">
                    <button
                      type="button"
                      onClick={() => {
                        setVenueSortDirection(null);
                        setCitationSortDirection(null);
                        onSortChange(colKey, sortBy === colKey && sortDirection === 'desc' ? 'asc' : 'desc');
                      }}
                      className="flex w-full items-center justify-center gap-0.5 truncate text-center hover:text-[var(--pq-text)]"
                    >
                      <span>{isImported ? l('添加时间', 'Added') : l('最近阅读', 'Last Read')}</span>
                      {!venueSortDirection && !citationSortDirection && sortBy === colKey ? <span>{sortDirection === 'asc' ? '↑' : '↓'}</span> : null}
                    </button>
                    {handleResize(72, 180)}
                  </div>
                );
              }
              const customCol = customColumnByKey.get(colKey);
              const staticLabels: Record<string, string> = {
                tags: l('标签', 'Tags'),
                doi: 'DOI',
                keywords: l('关键词', 'Keywords'),
                readingProgress: l('进度', 'Progress'),
                source: l('来源', 'Source'),
                abstract: l('摘要', 'Abstract'),
                userNote: l('备注', 'Note'),
              };
              const isCentered =
                colKey === 'readingProgress' ||
                colKey === 'source' ||
                customCol?.type === 'checkbox';
              return (
                <div
                  key={colKey}
                  data-col-key={colKey}
                  className={clsx(
                    'relative flex h-8 min-w-0 items-center',
                    isCentered ? 'justify-center px-2' : 'px-2.5',
                  )}
                >
                  <span className="truncate">{customCol?.name ?? staticLabels[colKey] ?? colKey}</span>
                  {handleResize(colKey === 'readingProgress' || colKey === 'source' || customCol?.type === 'checkbox' ? 56 : 72, 460)}
                </div>
              );
            })}
            {allowHorizontalScroll ? <div aria-hidden="true" /> : null}
          </div>
        ) : null}
        {loading || (identifier && searchPending) ? (
          <div className="divide-y divide-[var(--pq-border-subtle)]">
            <div className="h-14 animate-pulse bg-[var(--pq-surface-2)]" />
            <div className="h-14 animate-pulse bg-[var(--pq-surface-2)]" />
            <div className="h-14 animate-pulse bg-[var(--pq-surface-2)]" />
          </div>
        ) : searchFailure ? (
          <div role="alert" className="flex flex-col items-center gap-2 px-6 py-10 text-center text-pq-sm">
            <strong>{l('暂时无法读取文献', 'Could not load the results')}</strong>
            <span className="max-w-md break-words text-[var(--pq-text-muted)]">{searchFailure}</span>
            <button type="button" data-retry-search onClick={onRetrySearch} className="pq-button h-8 gap-1.5 px-3">
              <RefreshCw size={14} />{l('重新查找', 'Try again')}
            </button>
          </div>
        ) : visiblePapers.length === 0 ? (
          <LibraryEmpty query={canAsk ? '' : searchQuery} scope={scope} filtered={activeFilterCount > 0} busy={working}
            mentions={identifier?.body}
            onClear={() => { onSearchQueryChange(''); searchInputRef?.current?.focus(); }} onReset={resetAllFilters}
            onShowLibrary={onShowLibrary} onImport={onImportPdfs} onFolder={onImportPdfFolder}
            onIdentifier={onQuickAddIdentifier} />
        ) : (
          <div data-paper-shelf={shelf || undefined} className={shelf ? 'rx-paper-shelf' : 'divide-y divide-[var(--pq-border-subtle)]'}>
            {pagePapers.map((paper, rowIndex) => {
              const active = selectedPaper?.id === paper.id;
              // One Tab stop for the whole collection, followed by only
              // this paper's actions, even with hundreds of results.
              const tabIndex = active || (!selectedPaper && rowIndex === 0) ? 0 : -1;
              const renderCells = active || paperWindow.mounted(paper.id, rowIndex);
              const checked = selectedIdSet.has(paper.id);
              const showBeforeIndicator =
                dropIndicator?.paperId === paper.id && dropIndicator.placement === 'before';
              const showAfterIndicator =
                dropIndicator?.paperId === paper.id && dropIndicator.placement === 'after';
              const hasTranslatedTitle = Boolean(paper.translatedTitle?.trim());
              const overviewGenerated =
                paperStatuses[paper.id]?.overviewGenerated ?? Boolean(paper.aiSummary?.trim());
              const readingMs = heatmapsByPaperId[paper.id]?.totalMs ?? 0;
              const isUnread = readingMs <= 0 && !paper.lastReadAt && !resumes?.has(paper.id);
              const authorLabel = renderCells ? paperAuthors(paper, locale) : '';
              const venueLabel = paper.publication?.trim() || '';
              const ranks = venueRanks.get(paper.id)!;
              const journal = showCcf && renderCells ? lookupJournalRank(journalIndex, venueLabel, ranks) : null;

              const selectRange = () => {
                if (!onSetMultiSelectPapers) return false;
                const anchorId = selectionAnchorIdRef.current ?? selectedPaper?.id ?? paper.id;
                const anchor = pagePapers.findIndex(p => p.id === anchorId);
                if (anchor < 0) return false;
                const range = pagePapers.slice(Math.min(anchor, rowIndex), Math.max(anchor, rowIndex) + 1);
                onSetMultiSelectPapers([...new Set([...selectedPaperIds, ...range.map(p => p.id)])]);
                return true;
              };
              const toggleChecked = (shift: boolean) => {
                if (shift && selectRange()) return;
                selectionAnchorIdRef.current = paper.id;
                onToggleMultiSelectPaper?.(paper.id);
              };
              const primaryTitle = paper.title;
              const secondaryTitle =
                titleDisplayMode === 'bilingual' && hasTranslatedTitle
                  ? paper.translatedTitle!.trim()
                  : null;

              return (
                <div key={paper.id} className="relative min-w-0"
                  data-shelf-drop={shelf ? (showBeforeIndicator ? 'before' : showAfterIndicator ? 'after' : undefined) : undefined}>
                  {!shelf && showBeforeIndicator ? (
                    <div className="pointer-events-none absolute -top-[1px] left-0 right-0 z-20 h-[2px] bg-[var(--pq-accent)]" />
                  ) : null}
                  <div
                    role="button"
                    tabIndex={tabIndex}
                    data-paper-row-id={paper.id}
                    data-row-placeholder={renderCells ? undefined : true}
                    aria-label={renderCells ? undefined : primaryTitle}
                    draggable={false}
                    onPointerDown={event => {
                      if (shelf && manualSortingEnabled && !(event.target as Element).closest('button')) {
                        handleSortPointerDown(event, paper);
                      } else handleCategoryPointerDown(event, paper);
                    }}
                    onPointerMove={event => {
                      if (shelf && sortDragRef.current) handleSortPointerMove(event);
                      else handleCategoryPointerMove(event);
                    }}
                    onPointerUp={event => {
                      if (shelf && sortDragRef.current) handleSortPointerUp(event);
                      else handleCategoryPointerUp(event);
                    }}
                    onPointerCancel={shelf && manualSortingEnabled ? resetSortDrag : resetCategoryDrag}
                    onDragStart={(event) => {
                      setDraggingPaperId(paper.id);
                      onPaperDragStart(event, paper);
                    }}
                    onDragOver={(event) => handlePaperDragOver(event, paper)}
                    onDragLeave={() => setDropIndicator(null)}
                    onDragEnd={() => {
                      setDropIndicator(null);
                      setDraggingPaperId(null);
                    }}
                    onDrop={(event) => handlePaperDrop(event, paper)}
                    onContextMenu={(event) => onPaperContextMenu(event, paper)}
                    onClick={(event) => {
                      if (suppressClickPaperId === paper.id) {
                        return;
                      }
                      if (event.shiftKey && selectRange()) return;
                      if ((event.ctrlKey || event.metaKey || multiSelectActive) && onToggleMultiSelectPaper) {
                        toggleChecked(false);
                        return;
                      }
                      selectionAnchorIdRef.current = paper.id;
                      onSelectPaper(paper.id);
                    }}
                    onDoubleClick={event => {
                      if (!(event.target as Element).closest('button, select, input, a')) onOpenPaper(paper);
                    }}
                    onKeyDown={(event) => handleRowKeyDown(event, paper)}
                    style={shelf ? undefined : wideGridStyle}
                    aria-current={active ? 'true' : undefined}
                    data-selected={checked || undefined}
                    className={clsx(
                      shelf ? 'rx-shelf-row' : 'pq-reading-list-row group relative grid w-full items-start border-l-2 py-2.5 text-left transition-colors',
                      !shelf && (active
                        ? 'border-l-[var(--pq-accent)] bg-[var(--pq-accent-soft)]'
                        : checked
                          ? 'border-l-[var(--pq-accent)] bg-[var(--pq-accent-soft)]'
                          : dropIndicator?.paperId === paper.id
                            ? 'border-l-[var(--pq-accent)] bg-[var(--pq-accent-soft)]'
                            : rowIndex % 2 === 1
                              ? 'pq-paper-alternate border-l-transparent hover:bg-[var(--pq-hover)]'
                              : 'border-l-transparent bg-transparent hover:bg-[var(--pq-hover)]'),
                      (sortDraggingPaperId === paper.id || categoryDraggingPaperId === paper.id) && 'opacity-55',
                    )}
                  >
                    {!renderCells ? (
                      <span className="rx-placeholder-title" aria-hidden>{primaryTitle}</span>
                    ) : shelf ? (
                      <PaperCover paperId={paper.id} active={tabIndex === 0} title={primaryTitle} subtitle={secondaryTitle}
                        onJump={page => { onSelectPaper(paper.id); onOpenPaper(paper, page); }}
                        authors={visibleColSet.has('authors') ? authorLabel : ''}
                        imprint={[showVenue ? displayVenueName(ranks.shortName, locale) : '', showYear ? paper.year : ''].filter(Boolean).join(' · ')}
                        unread={showReadStatus && isUnread} favorite={!!paper.isFavorite}
                        page={resumes?.get(paper.id)?.page}
                        selectable={!!onToggleMultiSelectPaper} checked={checked} selecting={multiSelectActive} onCheck={toggleChecked}
                        snippet={!canAsk && searchQuery.trim().length >= 2 ? fulltextSnippets[paper.id] : undefined}>
                        {reviewPaperIds.has(paper.id) && onReviewMetadata ? (
                          <button type="button" tabIndex={tabIndex} className="text-pq-xs font-medium text-[var(--pq-accent)] hover:underline"
                            onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
                            onClick={event => { event.stopPropagation(); onReviewMetadata(paper); }}>
                            {l('待核对', 'Review')}
                          </button>
                        ) : showCcf && showVenue ? <VenueBadges ranks={ranks} journal={journal} compact /> : null}
                      </PaperCover>
                    ) : (
                      <>
                        <div className="flex min-w-0 items-start gap-2 pl-3 pr-2">
                          <div className="relative mt-[5px] flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                            {onToggleMultiSelectPaper ? (
                              <button
                                type="button" tabIndex={tabIndex}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  toggleChecked(event.shiftKey);
                                }}
                                aria-label={l('选择文献', 'Select paper')}
                                aria-pressed={checked}
                                className={clsx(
                                  'peer flex h-3.5 w-3.5 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors',
                                  checked
                                    ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)] opacity-100'
                                    : multiSelectActive
                                      ? 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] opacity-100 hover:border-[var(--pq-accent)]'
                                      : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:border-[var(--pq-accent)]',
                                )}
                              >
                                {checked ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                              </button>
                            ) : null}
                            {showReadStatus && !checked && !multiSelectActive && isUnread ? (
                              <span
                                title={l('未读', 'Unread')}
                                className="pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-[var(--pq-accent)] group-hover:opacity-0 peer-focus-visible:opacity-0"
                              />
                            ) : null}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start gap-1.5">
                              {paper.isFavorite ? (
                                <Star
                                  className="mt-[3px] h-3 w-3 shrink-0 text-[var(--pq-warning)]"
                                  fill="currentColor"
                                  strokeWidth={1.8}
                                />
                              ) : null}
                              <div
                                className={clsx(
                                  'min-w-0 flex-1 line-clamp-2 text-pq-base leading-[1.38] text-[var(--pq-text)]',
                                  titleDisplayMode === 'bilingual' || (showReadStatus && isUnread)
                                    ? 'font-semibold'
                                    : 'font-medium',
                                )}
                              >
                                {primaryTitle}
                              </div>
                              {showOverview && overviewGenerated ? (
                                <span
                                  title={l('已概览', 'Overview')}
                                  className="mt-[3px] shrink-0 text-[var(--pq-accent)]"
                                >
                                  <Sparkles className="h-3 w-3" strokeWidth={2} />
                                </span>
                              ) : null}
                              {(notesByPaperId[paper.id] ?? []).length > 0 ? (
                                <button
                                  type="button" tabIndex={tabIndex}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    const linked = notesByPaperId[paper.id] ?? [];
                                    if (linked.length === 1) {
                                      emitOpenNote(linked[0].id);
                                      return;
                                    }
                                    const rect = event.currentTarget.getBoundingClientRect();
                                    setNotePicker({ notes: linked, x: rect.left, y: rect.bottom + 4 });
                                  }}
                                  title={l(
                                    `打开关联笔记 (${(notesByPaperId[paper.id] ?? []).length})`,
                                    `Open linked notes (${(notesByPaperId[paper.id] ?? []).length})`,
                                  )}
                                  aria-label={l('打开关联笔记', 'Open linked notes')}
                                  className="mt-[2px] inline-flex shrink-0 items-center gap-0.5 rounded-[var(--pq-radius-sm)] p-[1px] text-[var(--pq-success)] transition-colors hover:bg-[var(--pq-hover)]"
                                >
                                  <NotebookText className="h-3 w-3" strokeWidth={2} />
                                  {(notesByPaperId[paper.id] ?? []).length > 1 ? (
                                    <span className="text-pq-xs font-semibold tabular-nums leading-none">
                                      {(notesByPaperId[paper.id] ?? []).length}
                                    </span>
                                  ) : null}
                                </button>
                              ) : null}
                            </div>
                            {secondaryTitle ? (
                              <div className="mt-1 line-clamp-2 border-l-2 border-[var(--pq-border)] pl-2 text-pq-sm font-normal leading-[1.4] text-[var(--pq-text-muted)]">
                                {secondaryTitle}
                              </div>
                            ) : null}
                            {!canAsk && searchQuery.trim().length >= 2 && fulltextSnippets[paper.id] ? (
                              <div
                                className="mt-1 line-clamp-1 text-pq-xs leading-[1.35] text-[var(--pq-text-faint)]"
                                title={fulltextSnippets[paper.id]}
                              >
                                <span className="mr-1 font-medium text-[var(--pq-accent)]">{l('正文', 'Body')}</span>
                                {fulltextSnippets[paper.id]}
                              </div>
                            ) : null}
                          </div>
                        </div>

                        {orderedTableColumns.map((colKey) => {
                          if (colKey === 'authors') {
                            return (
                              <div key={colKey} data-cell="authors" title={authorLabel} className="min-w-0 truncate px-2.5 pt-[2px] text-left text-pq-sm text-[var(--pq-text-muted)]">
                                {authorLabel || '—'}
                              </div>
                            );
                          }
                          if (colKey === 'venue') {
                            return (
                              <div key={colKey} data-cell="venue" className="flex min-w-0 items-start justify-between gap-1 px-2.5 pt-[1px]">
                                <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
                                  <span title={venueLabel || undefined}
                                    className="max-w-full truncate text-pq-sm font-medium text-[var(--pq-text)]">
                                    {displayVenueName(ranks.shortName, locale) || '—'}
                                  </span>
                                  {reviewPaperIds.has(paper.id) && onReviewMetadata ? (
                                    <button type="button" tabIndex={tabIndex} className="text-pq-xs font-medium text-[var(--pq-accent)] hover:underline"
                                      onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}
                                      onDoubleClick={(event) => event.stopPropagation()}
                                      onClick={(event) => {event.stopPropagation(); onReviewMetadata(paper);}}>
                                      {l('待核对', 'Review')}
                                    </button>
                                  ) : showCcf ? (
                                    <VenueBadges ranks={ranks} journal={journal} compact />
                                  ) : null}
                                </div>
                                {resolvePaperExternalUrl(paper) ? (
                                  <button
                                    type="button" tabIndex={tabIndex}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      void openExternalUrl(resolvePaperExternalUrl(paper));
                                    }}
                                    title={resolvePaperExternalUrl(paper)}
                                    aria-label={l('打开外部链接', 'Open external link')}
                                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] opacity-0 focus-visible:opacity-100 transition-opacity hover:bg-[var(--pq-hover)] hover:text-[var(--pq-accent)] group-hover:opacity-100"
                                  >
                                    <ExternalLink className="h-3 w-3" strokeWidth={1.9} />
                                  </button>
                                ) : null}
                              </div>
                            );
                          }
                          if (colKey === 'tags') {
                            return (
                              <div key={colKey} data-cell="tags" data-empty={!paper.tags?.length} className="flex min-w-0 flex-wrap items-start gap-1 px-2.5 pt-[1px]">
                                {(paper.tags ?? []).length > 0 ? (
                                  <>
                                    {(paper.tags ?? []).slice(0, 4).map((tag) => (
                                      <span
                                        key={tag.id}
                                        title={tag.name}
                                        style={tagBadgeStyle(tagHueMap.get(tag.name.trim()) ?? 214)}
                                        className="pq-tag-badge inline-flex max-w-full items-center truncate rounded-[var(--pq-radius-sm)] px-1.5 py-[2px] text-pq-xs font-medium leading-tight"
                                      >
                                        <span className="truncate">{tag.name}</span>
                                      </span>
                                    ))}
                                    {(paper.tags ?? []).length > 4 ? (
                                      <span className="self-center text-pq-xs text-[var(--pq-text-faint)]">
                                        +{(paper.tags ?? []).length - 4}
                                      </span>
                                    ) : null}
                                  </>
                                ) : (
                                  <span className="text-pq-sm text-[var(--pq-text-faint)]">—</span>
                                )}
                              </div>
                            );
                          }
                          if (colKey === 'doi') {
                            return (
                              <div key={colKey} className="truncate px-2.5 pt-[2px] text-left text-pq-sm text-[var(--pq-text-faint)]" title={paper.doi || undefined}>
                                {paper.doi || '—'}
                              </div>
                            );
                          }
                          if (colKey === 'citations') {
                            return (
                              <div key={colKey} data-cell="citations" data-label={l('引用', 'Cites')}
                                data-empty={citationsByPaperId[paper.id] == null}
                                className="truncate px-2 pt-[2px] text-center text-pq-sm tabular-nums text-[var(--pq-text-muted)]">
                                {formatCitationCount(citationsByPaperId[paper.id])}
                              </div>
                            );
                          }
                          if (colKey === 'year') {
                            return (
                              <div key={colKey} data-cell="year" className="relative flex min-w-0 items-center justify-center gap-0.5 px-2 pt-[2px] text-center text-pq-sm tabular-nums text-[var(--pq-text-muted)]">
                                <span className="truncate">{paper.year || '—'}</span>
                                {manualSortingEnabled ? (
                                  <span
                                    data-paper-sort-handle
                                    draggable={false}
                                    title={l('拖拽排序', 'Drag to reorder')}
                                    onPointerDown={(event) => handleSortPointerDown(event, paper)}
                                    onPointerMove={handleSortPointerMove}
                                    onPointerUp={handleSortPointerUp}
                                    onPointerCancel={resetSortDrag}
                                    className="absolute -right-1 flex h-4 w-3.5 cursor-grab items-center justify-center rounded text-[var(--pq-text-faint)] opacity-0 transition group-hover:opacity-100 hover:text-[var(--pq-accent)] active:cursor-grabbing"
                                  >
                                    <GripVertical className="h-3 w-3" strokeWidth={1.8} />
                                  </span>
                                ) : null}
                              </div>
                            );
                          }
                          if (colKey === 'keywords') {
                            const kw = (paper.keywords ?? []).join(', ');
                            return (
                              <div key={colKey} className="truncate px-2.5 pt-[2px] text-pq-sm text-[var(--pq-text-muted)]" title={kw || undefined}>
                                {kw || '—'}
                              </div>
                            );
                          }
                          if (colKey === 'importedAt') {
                            return (
                              <div key={colKey} className="px-2 pt-[2px] text-center text-pq-sm tabular-nums text-[var(--pq-text-muted)]">
                                {formatDateCell(paper.importedAt)}
                              </div>
                            );
                          }
                          if (colKey === 'lastReadAt') {
                            return (
                              <div key={colKey} className="px-2 pt-[2px] text-center text-pq-sm tabular-nums text-[var(--pq-text-muted)]">
                                {formatDateCell(paper.lastReadAt)}
                              </div>
                            );
                          }
                          if (colKey === 'readingProgress') {
                            const pct = Math.round(Math.min(100, Math.max(0, (paper.readingProgress || 0) * (paper.readingProgress <= 1 ? 100 : 1))));
                            return (
                              <div key={colKey} className="px-2 pt-[2px] text-center text-pq-sm tabular-nums text-[var(--pq-text-muted)]">
                                {pct > 0 ? `${pct}%` : '—'}
                              </div>
                            );
                          }
                          if (colKey === 'source') {
                            return (
                              <div key={colKey} className="truncate px-2 pt-[2px] text-center text-pq-sm text-[var(--pq-text-muted)]">
                                {paper.source === 'zotero' ? 'Zotero' : l('本地', 'Local')}
                              </div>
                            );
                          }
                          if (colKey === 'abstract') {
                            return (
                              <div key={colKey} className="line-clamp-2 px-2.5 pt-[2px] text-pq-sm leading-[1.35] text-[var(--pq-text-muted)]" title={paper.abstractText || undefined}>
                                {paper.abstractText?.trim() || '—'}
                              </div>
                            );
                          }
                          if (colKey === 'userNote') {
                            return (
                              <div key={colKey} className="truncate px-2.5 pt-[2px] text-pq-sm text-[var(--pq-text-muted)]" title={paper.userNote || undefined}>
                                {paper.userNote?.trim() || '—'}
                              </div>
                            );
                          }
                          const customCol = customColumnByKey.get(colKey);
                          if (customCol) {
                            const rawVal = customValuesMap[paper.id]?.[customCol.id];
                            if (customCol.type === 'checkbox') {
                              const checked = Boolean(rawVal);
                              return (
                                <div key={colKey} className="flex items-center justify-center px-2 pt-[2px]">
                                  <button
                                    type="button" tabIndex={tabIndex}
                                    aria-label={customCol.name}
                                    aria-pressed={checked}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      setPaperCustomFieldValue(paper.id, customCol.id, !checked);
                                    }}
                                    className={clsx(
                                      'flex h-4 w-4 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors',
                                      checked
                                        ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                                        : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-transparent hover:border-[var(--pq-accent)]',
                                    )}
                                  >
                                    <Check className="h-3 w-3" strokeWidth={3} />
                                  </button>
                                </div>
                              );
                            }
                            if (customCol.type === 'select') {
                              const strVal = typeof rawVal === 'string' ? rawVal : '';
                              const options = collectCustomColumnOptionPool(customCol, customValuesMap);
                              return (
                                <div key={colKey} className="flex min-w-0 items-center px-2 pt-[1px]" onClick={(e) => e.stopPropagation()}>
                                  <select tabIndex={tabIndex}
                                    aria-label={customCol.name}
                                    value={strVal}
                                    onChange={(event) =>
                                      setPaperCustomFieldValue(paper.id, customCol.id, event.target.value)
                                    }
                                    className="h-6 w-full min-w-0 truncate rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-transparent px-1.5 text-pq-sm text-[var(--pq-text)] outline-none hover:border-[var(--pq-border-strong)] focus:border-[var(--pq-accent)]"
                                  >
                                    <option value="">—</option>
                                    {options.map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              );
                            }
                            if (customCol.type === 'tags') {
                              const tagsList = Array.isArray(rawVal)
                                ? rawVal.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
                                : [];
                              const pool = collectCustomColumnOptionPool(customCol, customValuesMap);
                              const hueMap = buildTagHueMap(pool);
                              return (
                                <div key={colKey} className="flex min-w-0 flex-wrap items-start gap-1 px-2.5 pt-[1px]">
                                  {tagsList.length > 0 ? (
                                    <>
                                      {tagsList.slice(0, 3).map((tag) => (
                                        <span
                                          key={tag}
                                          style={tagBadgeStyle(hueMap.get(tag) ?? 210)}
                                          className="pq-tag-badge inline-flex max-w-full items-center truncate rounded-[var(--pq-radius-sm)] px-1.5 py-[2px] text-pq-xs font-medium leading-tight"
                                        >
                                          <span className="truncate">{tag}</span>
                                        </span>
                                      ))}
                                      {tagsList.length > 3 ? (
                                        <span className="self-center text-pq-xs text-[var(--pq-text-faint)]">
                                          +{tagsList.length - 3}
                                        </span>
                                      ) : null}
                                    </>
                                  ) : (
                                    <span className="text-pq-sm text-[var(--pq-text-faint)]">—</span>
                                  )}
                                </div>
                              );
                            }
                            const displayStr = rawVal === undefined || rawVal === null || rawVal === '' ? '—' : String(rawVal);
                            return (
                              <div
                                key={colKey}
                                className="truncate px-2.5 pt-[2px] text-pq-sm text-[var(--pq-text-muted)]"
                                title={displayStr !== '—' ? displayStr : undefined}
                              >
                                {displayStr}
                              </div>
                            );
                          }
                          return null;
                        })}
                        {allowHorizontalScroll ? <div aria-hidden="true" /> : null}
                      </>
                    )}
                  </div>
                  {!shelf && showAfterIndicator ? (
                    <div className="pointer-events-none absolute -bottom-[1px] left-0 right-0 z-20 h-[2px] bg-[var(--pq-accent)]" />
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {multiSelectActive ? (
        <div className="pointer-events-none absolute bottom-3 left-0 right-0 z-30 flex justify-center px-3">
          <div className="pq-acrylic pointer-events-auto flex flex-wrap items-center gap-1 rounded-[var(--pq-radius-md)] px-2.5 py-1.5">
            <span className="px-2 text-pq-sm font-medium tabular-nums text-[var(--pq-text)]">
              {l(`已选 ${selectedPaperIds.length} 篇`, `${selectedPaperIds.length} selected`)}
              {offPage > 0 && <span className="ml-1 text-[var(--pq-text-muted)]" data-off-page={offPage}>
                {l(`（含未显示的 ${offPage} 篇）`, `(${offPage} outside this page)`)}
              </span>}
            </span>

            {onReviewMetadata && <EnqueueSelection ids={selectedPaperIds} />}

            {onBatchFavorite ? (
              <button
                type="button"
                onClick={() => onBatchFavorite(selectedPaperIds)}
                className="inline-flex h-7 items-center gap-1 rounded-[var(--pq-radius-sm)] px-2 text-pq-sm font-medium text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
              >
                <Star className="h-3.5 w-3.5 text-[var(--pq-warning)]" strokeWidth={1.8} />
                {l('收藏', 'Favorite')}
              </button>
            ) : null}

            {onBatchAssignCategory && userCategories.length > 0 ? (
              <div ref={batchCatMenuRef} className="relative">
                <button
                  type="button"
                  onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setBatchCatAnchor({ x: rect.left, y: rect.top - 6 });
                    setBatchCategoryMenuOpen((open) => !open);
                  }}
                  className="inline-flex h-7 items-center gap-1 rounded-[var(--pq-radius-sm)] px-2 text-pq-sm font-medium text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                >
                  <FolderInput className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {l('归类', 'Move')}
                </button>
                {batchCategoryMenuOpen ? (
                  <FloatingMenuSurface
                    x={batchCatAnchor.x}
                    y={batchCatAnchor.y}
                    placement="up"
                    onClose={() => setBatchCategoryMenuOpen(false)}
                    className="pq-acrylic pq-model-menu max-h-56 w-44 p-1"
                  >
                    {userCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          onBatchAssignCategory(selectedPaperIds, cat.id);
                          setBatchCategoryMenuOpen(false);
                        }}
                        className="flex w-full items-center truncate rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-sm text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                      >
                        {cat.name}
                      </button>
                    ))}
                  </FloatingMenuSurface>
                ) : null}
              </div>
            ) : null}

            {onBatchExportBibtex ? (
              <button
                type="button"
                onClick={() => onBatchExportBibtex(selectedPaperIds)}
                className="inline-flex h-7 items-center gap-1 rounded-[var(--pq-radius-sm)] px-2 text-pq-sm font-medium text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
              >
                <FileDown className="h-3.5 w-3.5" strokeWidth={1.8} />
                {l('导出 .bib', 'Export .bib')}
              </button>
            ) : null}

            {onBatchTranslate ? (
              <button
                type="button"
                onClick={() => onBatchTranslate(selectedPaperIds)}
                className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-pq-sm font-medium text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
              >
                <Languages className="h-3.5 w-3.5" strokeWidth={1.9} />
                {l('翻译', 'Translate')}
              </button>
            ) : null}

            {onBatchDelete ? (
              <button
                type="button"
                onClick={() => onBatchDelete(selectedPaperIds)}
                className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-pq-sm font-medium text-[var(--pq-danger)] transition hover:bg-[var(--pq-error-bg)]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
                {l('删除', 'Delete')}
              </button>
            ) : null}

            {onClearMultiSelect ? (
              <button
                type="button"
                onClick={onClearMultiSelect}
                className="pq-icon-button h-7 w-7"
                title={l('取消选择', 'Clear selection')}
                aria-label={l('取消选择', 'Clear selection')}
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {dragGhost ? createPortal(
        <div
          className="pq-acrylic pointer-events-none fixed z-[10050] flex max-w-[280px] items-center gap-2.5 rounded-[var(--pq-radius-lg)] px-3 py-2 shadow-[var(--pq-shadow-dialog)] ring-1 ring-[var(--pq-accent-border-strong)]"
          style={{
            left: Math.min(dragGhost.x + 14, window.innerWidth - 296),
            top: Math.min(dragGhost.y + 14, window.innerHeight - 64),
          }}
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--pq-radius-md)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]">
            {dragGhost.targetCategoryName ? (
              <FolderInput className="h-4 w-4" strokeWidth={2} />
            ) : (
              <FileText className="h-4 w-4" strokeWidth={2} />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-pq-sm font-semibold text-[var(--pq-text)]">
              {dragGhost.paperTitle}
            </div>
            <div className="mt-0.5 truncate text-pq-xs font-medium text-[var(--pq-accent)]">
              {dragGhost.targetCategoryName
                ? l(`松开归入「${dragGhost.targetCategoryName}」`, `Drop into "${dragGhost.targetCategoryName}"`)
                : dragGhost.mode === 'sort'
                  ? l('拖动调整排序位置', 'Drag to reorder')
                  : l('拖到左侧分类以归类', 'Drop on a category to file')}
            </div>
          </div>
        </div>,
        document.body,
      ) : null}
      {notePicker ? (
        <FloatingMenuSurface
          x={notePicker.x}
          y={notePicker.y}
          onClose={() => setNotePicker(null)}
          className="pq-popover-in w-56 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-1 shadow-[var(--pq-shadow-dialog)]"
        >
            <div className="px-2 py-1 text-pq-xs font-medium text-[var(--pq-text-faint)]">
              {l('关联笔记', 'Linked Notes')}
            </div>
            <div className="max-h-56 overflow-y-auto">
              {notePicker.notes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setNotePicker(null);
                    emitOpenNote(item.id);
                  }}
                  className="flex w-full items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-2 py-1.5 text-left text-pq-sm text-[var(--pq-text)] transition-colors hover:bg-[var(--pq-hover)]"
                >
                  <NotebookText className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                  <span className="min-w-0 flex-1 truncate">{item.title || l('未命名笔记', 'Untitled')}</span>
                  {item.type === 'ai-chat' ? (
                    <Sparkles className="h-3 w-3 shrink-0 text-[var(--pq-accent)]" strokeWidth={2} />
                  ) : null}
                </button>
              ))}
            </div>
        </FloatingMenuSurface>
      ) : null}
    </section>
  );
}
