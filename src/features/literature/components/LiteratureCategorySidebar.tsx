import clsx from 'clsx';
import { DeskLink } from '../../desk/ReadingDeskPanel';
import { DeskCat } from '../../desk/DeskCat';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  BookOpenText,
  ChevronRight,
  CornerUpLeft,
  FileDown,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../../i18n/uiLanguage';
import type {
  LiteratureCategory,
  LiteraturePaper,
  LiteratureTag,
} from '../../../types/library';
import type { PaperResume } from '../readingResume';
import type { SavedLibraryView } from '../../../utils/savedViews';
import {
  CATEGORY_COLORS_UPDATED_EVENT,
  FOLDER_COLOR_OPTIONS,
  loadCategoryColors,
  resolveEffectiveCategoryHex,
  setCategoryColor,
  type CategoryColorMap,
} from '../../../utils/categoryColors';
import { Fold, navigateBranch, useDragExpand } from '../../../components/Fold';
import { groupOutline, type OutlineNode } from '../../../utils/folderTree';
import { FloatingMenuSurface } from '../../../components/FloatingMenuSurface';
import { useWheelScrollDelegate } from '../../../hooks/useWheelScrollDelegate';
import {
  categoryIcon,
  categoryDisplayName,
  type FlatLiteratureCategory,
} from '../literatureUi';

type CategoryDropPosition = 'before' | 'inside' | 'after';

interface LiteratureCategorySidebarProps {
  recentPapers?: Array<{ paper: LiteraturePaper; resume?: PaperResume }>;
  onOpenRecent?: (paper: LiteraturePaper) => void;
  categories: FlatLiteratureCategory[];
  selectedCategoryId: string | null;
  tags?: LiteratureTag[];
  selectedTagId?: string | null;
  savedViews?: SavedLibraryView[];
  onApplySavedView?: (view: SavedLibraryView) => void;
  onDeleteSavedView?: (viewId: string) => void;
  onSelectTag?: (tagId: string | null) => void;
  onCreateCategory: (parentCategory?: LiteratureCategory | null) => void;
  onSelectCategory: (categoryId: string) => void;
  onRenameCategory: (category: LiteratureCategory) => void;
  onDeleteCategory: (category: LiteratureCategory) => void;
  onExportCategoryBibtex?: (category: LiteratureCategory) => void;
  onCategoryMove: (categoryId: string, parentId: string | null) => void;
  onCategoryReorder?: (
    categoryId: string,
    targetCategoryId: string,
    position: CategoryDropPosition,
  ) => void;
  onCategoryStepReorder?: (category: LiteratureCategory, direction: 'up' | 'down') => void;
  externalDragOverCategoryId?: string | null;
  onCategoryDrop: (
    event: DragEvent<HTMLElement>,
    category: LiteratureCategory,
  ) => void;
  onClose?: () => void;
}

interface CategoryContextMenuState {
  x: number;
  y: number;
  category: FlatLiteratureCategory | null;
}

export default function LiteratureCategorySidebar({
  recentPapers = [],
  onOpenRecent,
  categories,
  selectedCategoryId,
  tags = [],
  selectedTagId = null,
  savedViews = [],
  onApplySavedView,
  onDeleteSavedView,
  onSelectTag,
  onCreateCategory,
  onSelectCategory,
  onRenameCategory,
  onDeleteCategory,
  onExportCategoryBibtex,
  onCategoryMove,
  onCategoryReorder,
  onCategoryStepReorder,
  externalDragOverCategoryId = null,
  onCategoryDrop,
  onClose,
}: LiteratureCategorySidebarProps) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const rootRef = useRef<HTMLElement | null>(null);
  const handleWheelCapture = useWheelScrollDelegate({ rootRef });
  const [contextMenu, setContextMenu] = useState<CategoryContextMenuState | null>(null);
  const [viewContextMenu, setViewContextMenu] = useState<{ x: number; y: number; view: SavedLibraryView } | null>(null);
  const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<Set<string>>(() => new Set());
  const [draggingCategoryId, setDraggingCategoryId] = useState<string | null>(null);
  const cancelDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => cancelDrag.current?.(), []);
  const suppressClickCategoryIdRef = useRef<string | null>(null);
  const [dragGhost, setDragGhost] = useState<{ name: string; x: number; y: number; color: string | null } | null>(null);
  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(null);
  const [dragDropPosition, setDragDropPosition] = useState<CategoryDropPosition>('inside');
  const [rootDragOver, setRootDragOver] = useState(false);
  const [categoryColors, setCategoryColors] = useState<CategoryColorMap>(() => loadCategoryColors());

  useEffect(() => {
    const sync = () => setCategoryColors(loadCategoryColors());
    window.addEventListener(CATEGORY_COLORS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(CATEGORY_COLORS_UPDATED_EVENT, sync);
  }, []);

  const parentById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const cat of categories) {
      map.set(cat.id, cat.parentId ?? null);
    }
    return map;
  }, [categories]);

  const isDescendantOf = (candidateId: string, possibleAncestorId: string): boolean => {
    let cursor = parentById.get(candidateId) ?? null;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor)) {
      if (cursor === possibleAncestorId) return true;
      seen.add(cursor);
      cursor = parentById.get(cursor) ?? null;
    }
    return false;
  };

  const categoryIdsWithChildren = new Set(
    categories
      .filter((category) => category.parentId)
      .map((category) => category.parentId as string),
  );
  const systemCategories = categories.filter(category => category.isSystem || category.systemKey);
  const userCategories = useMemo(() => groupOutline(
    categories.filter(category => !category.isSystem && !category.systemKey),
  ), [categories]);
  const contextMenuCategoryHasChildren =
    contextMenu?.category ? categoryIdsWithChildren.has(contextMenu.category.id) : false;

  const toggleCategoryCollapse = (categoryId: string) => {
    setCollapsedCategoryIds((current) => {
      const next = new Set(current);

      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }

      return next;
    });
  };

  const expandCategory = useCallback((categoryId: string) => {
    setCollapsedCategoryIds((current) => {
      if (!current.has(categoryId)) {
        return current;
      }

      const next = new Set(current);
      next.delete(categoryId);
      return next;
    });
  }, []);

  const expandTarget = externalDragOverCategoryId ?? (dragDropPosition === 'inside' ? dragOverCategoryId : null);
  useDragExpand(expandTarget && collapsedCategoryIds.has(expandTarget) ? expandTarget : null, expandCategory);

  const openContextMenu = (
    event: MouseEvent,
    category: FlatLiteratureCategory | null,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setViewContextMenu(null);
    setContextMenu({
      x: event.clientX,
      y: event.clientY,
      category,
    });
  };

  const contextMenuSiblings = contextMenu?.category && !contextMenu.category.isSystem
    ? categories.filter(
        (item) =>
          !item.isSystem &&
          (item.parentId ?? null) === (contextMenu.category?.parentId ?? null),
      )
    : [];
  const contextMenuSiblingIndex = contextMenu?.category
    ? contextMenuSiblings.findIndex((item) => item.id === contextMenu.category?.id)
    : -1;
  const canMoveUp = contextMenuSiblingIndex > 0;
  const canMoveDown =
    contextMenuSiblingIndex >= 0 && contextMenuSiblingIndex < contextMenuSiblings.length - 1;

  const closeContextMenu = () => {
    setContextMenu(null);
  };

  const handleCategoryPointerDown = (
    event: ReactPointerEvent<HTMLElement>,
    category: FlatLiteratureCategory,
    effectiveHex: string | null,
  ) => {
    if (category.isSystem || event.button !== 0) return;
    if ((event.target as HTMLElement | null)?.closest('[data-category-chevron="true"]')) return;

    cancelDrag.current?.();
    suppressClickCategoryIdRef.current = null;
    const pointerId = event.pointerId;
    const previousCursor = document.body.style.cursor;
    const previousSelection = document.body.style.userSelect;
    const startX = event.clientX;
    const startY = event.clientY;
    let started = false;
    let activeTargetId: string | null = null;
    let activePos: CategoryDropPosition = 'inside';
    let overRoot = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('keydown', onKey, true);
      cancelDrag.current = null;
      if (!started) return;
      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousSelection;
      setDraggingCategoryId(null);
      setDragGhost(null);
      setDragOverCategoryId(null);
      setDragDropPosition('inside');
      setRootDragOver(false);
    };

    const cancel = () => {
      if (started) suppressClickCategoryIdRef.current = category.id;
      cleanup();
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) cancel();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!started || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    };

    const onMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== pointerId) return;
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!started) {
        if (Math.hypot(dx, dy) < 5) return;
        started = true;
        setDraggingCategoryId(category.id);
        document.body.style.cursor = 'grabbing';
        document.body.style.userSelect = 'none';
      }

      setDragGhost({
        name: categoryDisplayName(category, locale),
        x: moveEvent.clientX + 12,
        y: moveEvent.clientY + 12,
        color: effectiveHex,
      });

      // Respect clipping during a fold. Measuring every child row here can
      // both force layout and identify a currently invisible drop target.
      const root = rootRef.current;
      const sidebarRect = root?.getBoundingClientRect();
      const withinSidebarX = sidebarRect && moveEvent.clientX >= sidebarRect.left && moveEvent.clientX <= sidebarRect.right;
      const rowSelector = '[data-paperquay-category-drop-id]';
      let matchedRow: HTMLElement | null = null;
      if (withinSidebarX) {
        for (const offset of [0, -2, 2]) {
          const row = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY + offset)?.closest<HTMLElement>(rowSelector);
          if (row && root?.contains(row) && !row.closest('[inert]')) {
            matchedRow = row;
            break;
          }
        }
      }

      if (matchedRow) {
        const targetId = matchedRow.getAttribute('data-paperquay-category-drop-id');
        if (targetId === category.id || (targetId && isDescendantOf(targetId, category.id))) {
          if (activeTargetId !== null || overRoot) {
            activeTargetId = null;
            overRoot = false;
            setDragOverCategoryId(null);
            setRootDragOver(false);
          }
          return;
        }
        if (targetId) {
          const rect = matchedRow.getBoundingClientRect();
          const offsetY = moveEvent.clientY - rect.top;
          const pos: CategoryDropPosition =
            offsetY < rect.height * 0.35
              ? 'before'
              : offsetY > rect.height * 0.65
                ? 'after'
                : 'inside';
          if (activeTargetId !== targetId || activePos !== pos || overRoot) {
            activeTargetId = targetId;
            activePos = pos;
            overRoot = false;
            setDragOverCategoryId(targetId);
            setDragDropPosition(pos);
            setRootDragOver(false);
          }
          return;
        }
      }

      const rowNodes = withinSidebarX && category.parentId
        ? Array.from(root?.querySelectorAll<HTMLElement>(rowSelector) ?? []).filter(row => !row.closest('[inert]')) : [];
      const lastRowRect = rowNodes[rowNodes.length - 1]?.getBoundingClientRect();
      const clearlyBelowList = Boolean(
        withinSidebarX &&
          category.parentId &&
          lastRowRect &&
          moveEvent.clientY > lastRowRect.bottom + 6 &&
          (!sidebarRect || moveEvent.clientY <= sidebarRect.bottom),
      );
      if (activeTargetId !== null || overRoot !== clearlyBelowList) {
        activeTargetId = null;
        overRoot = clearlyBelowList;
        setDragOverCategoryId(null);
        setRootDragOver(clearlyBelowList);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      const targetId = activeTargetId;
      const pos = activePos;
      const dropToRoot = overRoot;
      const didStart = started;
      cleanup();

      if (!didStart) return;
      suppressClickCategoryIdRef.current = category.id;
      window.setTimeout(() => {
        if (suppressClickCategoryIdRef.current === category.id) {
          suppressClickCategoryIdRef.current = null;
        }
      }, 80);

      if (targetId) {
        if (pos === 'inside') expandCategory(targetId);
        if (onCategoryReorder) {
          onCategoryReorder(category.id, targetId, pos);
        } else {
          onCategoryMove(category.id, targetId);
        }
      } else if (dropToRoot && category.parentId) {
        onCategoryMove(category.id, null);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('blur', cancel);
    window.addEventListener('keydown', onKey, true);
    cancelDrag.current = cancel;
  };

  const handleCategoryRowDrop = (
    event: DragEvent<HTMLElement>,
    category: LiteratureCategory,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    setDragOverCategoryId(null);
    setDragDropPosition('inside');
    setRootDragOver(false);
    onCategoryDrop(event, category);
  };

  const handleRootDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOverCategoryId(null);
    setRootDragOver(false);
  };

  const hasDragType = (event: DragEvent, type: string) =>
    Array.from(event.dataTransfer.types).includes(type);

  const renderCategoryRow = (category: FlatLiteratureCategory, hasChildren: boolean) => {
    const collapsed = hasChildren && collapsedCategoryIds.has(category.id);
    const canDropOnCategory = !category.isSystem;
    const isCategoryDragOver = dragOverCategoryId === category.id;
    const isReorderLineBefore =
      isCategoryDragOver && Boolean(draggingCategoryId) && dragDropPosition === 'before';
    const isReorderLineAfter =
      isCategoryDragOver && Boolean(draggingCategoryId) && dragDropPosition === 'after';
    const dragOver =
      (isCategoryDragOver && (!draggingCategoryId || dragDropPosition === 'inside')) ||
      externalDragOverCategoryId === category.id;
    const isSelected = selectedCategoryId === category.id && !selectedTagId;

    const effectiveHex = !category.isSystem
      ? resolveEffectiveCategoryHex(category.id, categoryColors, parentById)
      : null;

    return (
      <div
        key={category.id}
        data-paperquay-category-drop-id={!category.isSystem ? category.id : undefined}
        data-paperquay-category-name={!category.isSystem ? category.name : undefined}
        onPointerDown={(event) => handleCategoryPointerDown(event, category, effectiveHex)}
        onDragOver={(event) => {
          if (
            canDropOnCategory &&
            (hasDragType(event, 'application/x-paperquay-paper-id') ||
              hasDragType(event, 'text/plain'))
          ) {
            event.preventDefault();
            event.stopPropagation();
            event.dataTransfer.dropEffect = 'move';
            setDragOverCategoryId(category.id);
            setDragDropPosition('inside');
          }
        }}
        onDragLeave={(event) => {
          const nextTarget = event.relatedTarget;
          if (!(nextTarget instanceof Node) || !event.currentTarget.contains(nextTarget)) {
            setDragOverCategoryId((current) => (current === category.id ? null : current));
            setDragDropPosition('inside');
          }
        }}
        onDrop={(event) => {
          handleCategoryRowDrop(event, category);
        }}
        className="group relative flex items-center"
      >
        {isReorderLineBefore ? (
          <div
            className="pointer-events-none absolute right-2 top-[-1px] z-10 flex items-center"
            style={{ left: `${10 + category.depth * 16}px` }}
          >
            <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-[var(--pq-accent)]" />
            <span className="h-[2px] flex-1 bg-[var(--pq-accent)]" />
          </div>
        ) : null}
        {isReorderLineAfter ? (
          <div
            className="pointer-events-none absolute bottom-[-1px] right-2 z-10 flex items-center"
            style={{ left: `${10 + category.depth * 16}px` }}
          >
            <span className="h-[6px] w-[6px] shrink-0 rounded-full bg-[var(--pq-accent)]" />
            <span className="h-[2px] flex-1 bg-[var(--pq-accent)]" />
          </div>
        ) : null}
        {hasChildren && (
          <button
            type="button"
            data-category-chevron="true"
            data-branch-toggle
            aria-expanded={!collapsed}
            aria-label={(collapsed ? l('展开', 'Expand') : l('收起', 'Collapse')) + ' ' + category.name}
            title={collapsed ? l('展开', 'Expand') : l('收起', 'Collapse')}
            className={clsx(
              'absolute z-10 flex h-6 w-5 items-center justify-center rounded-[var(--pq-radius-sm)] transition-colors hover:bg-[var(--pq-active)]',
              isSelected ? 'text-[var(--pq-accent)]' : 'text-[var(--pq-text-faint)]',
            )}
            style={{ left: 4 + category.depth * 16 }}
            onClick={() => toggleCategoryCollapse(category.id)}
            onContextMenu={event => openContextMenu(event, category)}
          >
            <ChevronRight size={13} strokeWidth={2} />
          </button>
        )}
        <button
          type="button"
          data-branch-label={!category.isSystem || undefined}
          onClick={() => {
            if (suppressClickCategoryIdRef.current === category.id) {
              suppressClickCategoryIdRef.current = null;
              return;
            }
            onSelectTag?.(null);
            onSelectCategory(category.id);
          }}
          onContextMenu={(event) => openContextMenu(event, category)}
          onDoubleClick={() => {
            if (hasChildren && !category.isSystem) {
              toggleCategoryCollapse(category.id);
            }
          }}
          className={clsx(
            'flex h-8 min-w-0 flex-1 items-center justify-between rounded-[var(--pq-radius-sm)] pr-2.5 text-left text-pq-base transition-colors',
            !category.isSystem && 'cursor-grab active:cursor-grabbing',
            draggingCategoryId === category.id && 'opacity-40',
            dragOver
              ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)] ring-1 ring-[var(--pq-accent-border-strong)]'
              : isSelected
                ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                : 'font-normal text-[var(--pq-text)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
          )}
          style={{ paddingLeft: `${category.isSystem ? 10 : 6 + category.depth * 16}px` }}
          aria-expanded={hasChildren ? !collapsed : undefined}
          aria-current={isSelected ? 'page' : undefined}
        >
          <span className="flex min-w-0 items-center gap-2">
            {!category.isSystem && <span aria-hidden="true" className="inline-block h-4 w-4 shrink-0" />}
            <span
              className={clsx(
                'shrink-0',
                effectiveHex
                  ? ''
                  : isSelected
                    ? 'text-[var(--pq-accent)]'
                    : category.systemKey === 'favorites'
                      ? 'text-[var(--pq-warning)]'
                      : 'text-[var(--pq-text-faint)] group-hover:text-[var(--pq-text-muted)]',
              )}
              style={effectiveHex ? { color: effectiveHex } : undefined}
            >
              {!category.isSystem ? (
                hasChildren && !collapsed ? (
                  <FolderOpen
                    className="h-[15px] w-[15px]"
                    strokeWidth={1.75}
                    style={effectiveHex ? { fill: `color-mix(in srgb, ${effectiveHex} 20%, transparent)` } : undefined}
                  />
                ) : (
                  <Folder
                    className="h-[15px] w-[15px]"
                    strokeWidth={1.75}
                    style={effectiveHex ? { fill: `color-mix(in srgb, ${effectiveHex} 18%, transparent)` } : undefined}
                  />
                )
              ) : (
                categoryIcon(category)
              )}
            </span>
            <span className="truncate">{categoryDisplayName(category, locale)}</span>
          </span>
          <span
            className={clsx(
              'ml-2 shrink-0 text-pq-sm tabular-nums',
              isSelected
                ? 'font-medium text-[var(--pq-accent)]'
                : 'text-[var(--pq-text-faint)]',
            )}
          >
            {category.paperCount}
          </span>
        </button>
      </div>
    );
  };

  const renderBranch = ({ item, children }: OutlineNode<FlatLiteratureCategory>): JSX.Element => (
    <div key={item.id} data-branch>
      {renderCategoryRow(item, children.length > 0)}
      {children.length > 0 && (
        <Fold open={!collapsedCategoryIds.has(item.id)}>{() => (
          <div className="space-y-0.5 pt-0.5">{children.map(renderBranch)}</div>
        )}</Fold>
      )}
    </div>
  );

  return (
    <aside
      ref={rootRef}
      onWheelCapture={handleWheelCapture}
      className="pq-library-nav flex h-full min-h-0 flex-col overflow-hidden bg-[var(--pq-sidebar)] select-none"
    >
      <div
        data-wheel-scroll-target
        className="h-0 min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2.5 py-2"
      >
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between px-2.5">
            <span className="text-pq-sm font-medium text-[var(--pq-text-faint)]">
              {l('文库', 'Library')}
            </span>
            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                className="pq-icon-button h-6 w-6"
                title={l('收起侧栏', 'Close Sidebar')}
                aria-label={l('收起侧栏', 'Close Sidebar')}
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.9} />
              </button>
            ) : null}
          </div>
          <div className="space-y-0.5">
            {systemCategories.map(item => renderCategoryRow(item, false))}
            <DeskLink onClose={onClose} />
          </div>
        </div>

        {savedViews.length > 0 && onApplySavedView ? (
          <div className="mb-4">
            <div className="mb-1.5 flex items-center justify-between px-2.5">
              <span className="text-pq-sm font-medium text-[var(--pq-text-faint)]">
                {l('智能视图', 'Saved Views')}
              </span>
            </div>
            <div className="space-y-0.5">
              {savedViews.map((view) => (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => onApplySavedView(view)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    setContextMenu(null);
                    setViewContextMenu({ x: event.clientX, y: event.clientY, view });
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 text-left text-pq-base text-[var(--pq-text)] transition-colors hover:bg-[var(--pq-hover)]"
                >
                  <Bookmark className="h-[14px] w-[14px] shrink-0 text-[var(--pq-text-muted)]" strokeWidth={1.75} />
                  <span className="truncate">{view.name}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div
          data-category-root-drop="true"
          className={clsx(
            'mb-3 rounded-[var(--pq-radius-sm)] transition-colors',
            rootDragOver && 'bg-[var(--pq-accent-soft)] ring-1 ring-[var(--pq-accent-ring)]',
          )}
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes('application/x-paperquay-category-id')) {
              event.preventDefault();
              setRootDragOver(true);
            }
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setRootDragOver(false);
            }
          }}
          onDrop={handleRootDrop}
          onContextMenu={(event) => openContextMenu(event, null)}
        >
          <div className="mb-1.5 flex items-center justify-between px-2.5">
            <span className="text-pq-sm font-medium text-[var(--pq-text-faint)]">
              {l('研究分类', 'Collections')}
            </span>
            <button
              type="button"
              onClick={() => onCreateCategory(null)}
              className="pq-icon-button h-6 w-6"
              title={l('新建分类', 'New Category')}
              aria-label={l('新建分类', 'New Category')}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
          {userCategories.length > 0 ? (
            <div className="space-y-0.5" onKeyDown={navigateBranch}>
              {userCategories.map(renderBranch)}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onCreateCategory(null)}
              className="w-full rounded-[var(--pq-radius-lg)] px-2.5 py-2 text-left text-pq-sm text-[var(--pq-text-faint)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text-muted)]"
            >
              {l('右键或点击 + 新建分类', 'Right-click or + to add')}
            </button>
          )}
        </div>
      </div>

      {onOpenRecent && recentPapers.length > 0 && (
        <section className="pq-library-recent">
          <h3 title={l('当前列表最近读过的论文', 'Recently opened in this list')}>{l('继续阅读', 'Continue reading')}</h3>
          {recentPapers.map(({ paper, resume }) => (
            <button type="button" key={paper.id} title={paper.title} onClick={() => onOpenRecent(paper)}>
              <BookOpenText size={14} strokeWidth={1.75} />
              <span className="truncate">{paper.title}</span>
              {resume?.page ? <small>p.{resume.page}</small> : null}
            </button>
          ))}
        </section>
      )}

      <DeskCat />

      {contextMenu ? (
        <FloatingMenuSurface
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={closeContextMenu}
          className="pq-acrylic min-w-48 p-1.5"
        >
            {contextMenu.category && !contextMenu.category.isSystem ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const category = contextMenu.category;

                    if (category) {
                      expandCategory(category.id);
                      onCreateCategory(category);
                    }
                    closeContextMenu();
                  }}
                  className="flex w-full items-center gap-2 rounded-[var(--pq-radius-lg)] px-3 py-2 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                >
                  <FolderPlus className="h-4 w-4 text-[var(--pq-accent)]" strokeWidth={1.9} />
                  {l('新建子分类', 'New Subcategory')}
                </button>
                {contextMenuCategoryHasChildren ? (
                  <button
                    type="button"
                    onClick={() => {
                      const category = contextMenu.category;

                      if (category) {
                        toggleCategoryCollapse(category.id);
                      }
                      closeContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--pq-radius-lg)] px-3 py-2 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                  >
                    <ChevronRight
                      className={clsx(
                        'h-4 w-4 text-[var(--pq-text-muted)] transition-transform',
                        !collapsedCategoryIds.has(contextMenu.category.id) && 'rotate-90',
                      )}
                      strokeWidth={1.9}
                    />
                    {collapsedCategoryIds.has(contextMenu.category.id)
                      ? l('展开分类', 'Expand Category')
                      : l('折叠分类', 'Collapse Category')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const category = contextMenu.category;

                    if (category) {
                      onRenameCategory(category);
                    }
                    closeContextMenu();
                  }}
                  className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                >
                  <Pencil className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                  {l('重命名分类', 'Rename Category')}
                </button>
                {onCategoryStepReorder ? (
                  <>
                    <div className="my-1 border-t border-[var(--pq-border-subtle)]" />
                    <button
                      type="button"
                      disabled={!canMoveUp}
                      onClick={() => {
                        const category = contextMenu.category;
                        if (category && canMoveUp) {
                          onCategoryStepReorder(category, 'up');
                        }
                        closeContextMenu();
                      }}
                      className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)] disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      <ArrowUp className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                      {l('上移', 'Move Up')}
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveDown}
                      onClick={() => {
                        const category = contextMenu.category;
                        if (category && canMoveDown) {
                          onCategoryStepReorder(category, 'down');
                        }
                        closeContextMenu();
                      }}
                      className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)] disabled:opacity-40 disabled:hover:bg-transparent"
                    >
                      <ArrowDown className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                      {l('下移', 'Move Down')}
                    </button>
                  </>
                ) : null}
                {contextMenu.category.parentId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const category = contextMenu.category;
                      if (category) {
                        onCategoryMove(category.id, null);
                      }
                      closeContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                  >
                    <CornerUpLeft className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                    {l('移至顶层分类', 'Move to Top Level')}
                  </button>
                ) : null}
                <div className="my-1 border-t border-[var(--pq-border-subtle)]" />
                <div className="flex items-center justify-between gap-1 px-2.5 py-1.5">
                  <button
                    type="button"
                    title={l('默认', 'Default')}
                    onClick={() => {
                      const cat = contextMenu.category;
                      if (cat) setCategoryColors(setCategoryColor(cat.id, null));
                      closeContextMenu();
                    }}
                    className={clsx(
                      'flex h-4 w-4 items-center justify-center rounded-full border text-pq-xs text-[var(--pq-text-faint)] transition-transform hover:scale-110',
                      contextMenu.category && !categoryColors[contextMenu.category.id]
                        ? 'border-[var(--pq-text)] ring-1 ring-[var(--pq-accent)]'
                        : 'border-[var(--pq-border-strong)]',
                    )}
                  >
                    <X className="h-2.5 w-2.5" strokeWidth={2.4} />
                  </button>
                  {FOLDER_COLOR_OPTIONS.map((option) => {
                    const active = contextMenu.category && categoryColors[contextMenu.category.id] === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        title={l(option.labelZh, option.labelEn)}
                        aria-label={l(option.labelZh, option.labelEn)}
                        onClick={() => {
                          const cat = contextMenu.category;
                          if (cat) setCategoryColors(setCategoryColor(cat.id, option.id));
                          closeContextMenu();
                        }}
                        className={clsx(
                          'h-4 w-4 rounded-full border transition-transform hover:scale-110',
                          active ? 'border-[var(--pq-text)] ring-1 ring-[var(--pq-accent)]' : 'border-transparent',
                        )}
                        style={{ backgroundColor: option.color }}
                      />
                    );
                  })}
                </div>
                {onExportCategoryBibtex ? (
                  <button
                    type="button"
                    onClick={() => {
                      const category = contextMenu.category;
                      if (category) {
                        onExportCategoryBibtex(category);
                      }
                      closeContextMenu();
                    }}
                    className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                  >
                    <FileDown className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                    {l('导出 .bib', 'Export .bib')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const category = contextMenu.category;

                    if (category) {
                      onDeleteCategory(category);
                    }
                    closeContextMenu();
                  }}
                  className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base text-[var(--pq-danger)] transition hover:bg-[var(--pq-error-bg)]"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {l('删除分类', 'Delete Category')}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  onCreateCategory(null);
                  closeContextMenu();
                }}
                className="flex w-full items-center gap-2 rounded-[var(--pq-radius-lg)] px-3 py-2 text-left text-pq-base text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
              >
                <FolderPlus className="h-4 w-4 text-[var(--pq-accent)]" strokeWidth={1.9} />
                {l('新建顶层分类', 'New Root Category')}
              </button>
            )}
        </FloatingMenuSurface>
      ) : null}

      {viewContextMenu && onDeleteSavedView ? (
        <FloatingMenuSurface
          x={viewContextMenu.x}
          y={viewContextMenu.y}
          onClose={() => setViewContextMenu(null)}
          className="pq-popover-in w-40 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-1 shadow-[var(--pq-shadow-dialog)]"
        >
          <button
            type="button"
            onClick={() => {
              onDeleteSavedView(viewContextMenu.view.id);
              setViewContextMenu(null);
            }}
            className="flex h-7 w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2 text-left text-pq-sm text-[var(--pq-danger)] transition-colors hover:bg-[var(--pq-error-bg)]"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span>{l('删除视图', 'Delete View')}</span>
          </button>
        </FloatingMenuSurface>
      ) : null}

      {dragGhost && typeof document !== 'undefined' ? createPortal(
        <div
          className="pointer-events-none fixed z-[10001] inline-flex max-w-[200px] items-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] px-2.5 py-1 text-pq-sm font-medium text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
          style={{ left: dragGhost.x, top: dragGhost.y }}
        >
          <Folder
            className="h-3.5 w-3.5 shrink-0"
            strokeWidth={1.8}
            style={
              dragGhost.color
                ? { color: dragGhost.color, fill: `color-mix(in srgb, ${dragGhost.color} 20%, transparent)` }
                : { color: 'var(--pq-accent)' }
            }
          />
          <span className="truncate">{dragGhost.name}</span>
        </div>,
        document.body,
      ) : null}
    </aside>
  );
}
