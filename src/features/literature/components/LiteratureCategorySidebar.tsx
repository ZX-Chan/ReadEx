import clsx from 'clsx';
import { useRef, useState, type DragEvent, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  CornerUpLeft,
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
  LiteratureTag,
} from '../../../types/library';
import { useWheelScrollDelegate } from '../../../hooks/useWheelScrollDelegate';
import {
  categoryIcon,
  categoryDisplayName,
  type FlatLiteratureCategory,
} from '../literatureUi';

type CategoryDropPosition = 'before' | 'inside' | 'after';

interface LiteratureCategorySidebarProps {
  categories: FlatLiteratureCategory[];
  selectedCategoryId: string | null;
  tags?: LiteratureTag[];
  selectedTagId?: string | null;
  onSelectTag?: (tagId: string | null) => void;
  onCreateCategory: (parentCategory?: LiteratureCategory | null) => void;
  onSelectCategory: (categoryId: string) => void;
  onRenameCategory: (category: LiteratureCategory) => void;
  onDeleteCategory: (category: LiteratureCategory) => void;
  onCategoryMove: (categoryId: string, parentId: string | null) => void;
  onCategoryReorder?: (
    categoryId: string,
    targetCategoryId: string,
    position: CategoryDropPosition,
  ) => void;
  onCategoryStepReorder?: (category: LiteratureCategory, direction: 'up' | 'down') => void;
  externalDragOverCategoryId?: string | null;
  onCategoryDrop: (
    event: DragEvent<HTMLButtonElement>,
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
  categories,
  selectedCategoryId,
  tags = [],
  selectedTagId = null,
  onSelectTag,
  onCreateCategory,
  onSelectCategory,
  onRenameCategory,
  onDeleteCategory,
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
  const [collapsedCategoryIds, setCollapsedCategoryIds] = useState<Set<string>>(() => new Set());
  const [draggingCategoryId, setDraggingCategoryId] = useState<string | null>(null);
  const [dragOverCategoryId, setDragOverCategoryId] = useState<string | null>(null);
  const [dragDropPosition, setDragDropPosition] = useState<CategoryDropPosition>('inside');
  const [rootDragOver, setRootDragOver] = useState(false);
  const [tagsExpanded, setTagsExpanded] = useState(false);

  const categoryIdsWithChildren = new Set(
    categories
      .filter((category) => category.parentId)
      .map((category) => category.parentId as string),
  );
  const visibleCategories = (() => {
    let collapsedDepth: number | null = null;

    return categories.filter((category) => {
      if (collapsedDepth !== null) {
        if (category.depth > collapsedDepth) {
          return false;
        }

        collapsedDepth = null;
      }

      if (!category.isSystem && collapsedCategoryIds.has(category.id)) {
        collapsedDepth = category.depth;
      }

      return true;
    });
  })();
  const systemCategories = visibleCategories.filter(
    (category) => category.isSystem || category.systemKey,
  );
  const userCategories = visibleCategories.filter(
    (category) => !category.isSystem && !category.systemKey,
  );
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

  const expandCategory = (categoryId: string) => {
    setCollapsedCategoryIds((current) => {
      if (!current.has(categoryId)) {
        return current;
      }

      const next = new Set(current);
      next.delete(categoryId);
      return next;
    });
  };

  const openContextMenu = (
    event: MouseEvent,
    category: FlatLiteratureCategory | null,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const isUserCategory = Boolean(category && !category.isSystem);
    setContextMenu({
      x: Math.max(12, Math.min(event.clientX, window.innerWidth - 224)),
      y: Math.max(12, Math.min(event.clientY, window.innerHeight - (isUserCategory ? 300 : 60))),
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

  const handleCategoryDragStart = (
    event: DragEvent<HTMLButtonElement>,
    category: LiteratureCategory,
  ) => {
    if (category.isSystem) {
      event.preventDefault();
      return;
    }

    setDraggingCategoryId(category.id);
    event.dataTransfer.setData('application/x-paperquay-category-id', category.id);
    event.dataTransfer.effectAllowed = 'move';
  };

  const resolveDropPosition = (
    event: DragEvent<HTMLButtonElement>,
  ): CategoryDropPosition => {
    const rect = event.currentTarget.getBoundingClientRect();
    const offsetY = event.clientY - rect.top;
    if (offsetY < rect.height * 0.28) {
      return 'before';
    }
    if (offsetY > rect.height * 0.72) {
      return 'after';
    }
    return 'inside';
  };

  const handleCategoryDragEnd = () => {
    setDraggingCategoryId(null);
    setDragOverCategoryId(null);
    setDragDropPosition('inside');
    setRootDragOver(false);
  };

  const handleCategoryRowDrop = (
    event: DragEvent<HTMLButtonElement>,
    category: LiteratureCategory,
  ) => {
    event.preventDefault();
    const position = resolveDropPosition(event);
    setDragOverCategoryId(null);
    setDragDropPosition('inside');
    setRootDragOver(false);

    const draggedCategoryId = event.dataTransfer.getData('application/x-paperquay-category-id');

    if (draggedCategoryId) {
      if (!category.isSystem && draggedCategoryId !== category.id) {
        if (onCategoryReorder) {
          onCategoryReorder(draggedCategoryId, category.id, position);
        } else {
          onCategoryMove(draggedCategoryId, category.id);
        }
      }
      return;
    }

    onCategoryDrop(event, category);
  };

  const handleRootDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOverCategoryId(null);
    setRootDragOver(false);

    const draggedCategoryId = event.dataTransfer.getData('application/x-paperquay-category-id');

    if (draggedCategoryId) {
      onCategoryMove(draggedCategoryId, null);
    }
  };

  const hasDragType = (event: DragEvent, type: string) =>
    Array.from(event.dataTransfer.types).includes(type);

  const renderCategoryRow = (category: FlatLiteratureCategory) => {
    const hasChildren = categoryIdsWithChildren.has(category.id);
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

    return (
      <div key={category.id} className="group relative flex items-center">
        {isReorderLineBefore ? (
          <div
            className="pointer-events-none absolute right-2 top-0 z-10 h-[2px] bg-[var(--pq-accent)]"
            style={{ left: `${10 + category.depth * 16}px` }}
          />
        ) : null}
        {isReorderLineAfter ? (
          <div
            className="pointer-events-none absolute bottom-0 right-2 z-10 h-[2px] bg-[var(--pq-accent)]"
            style={{ left: `${10 + category.depth * 16}px` }}
          />
        ) : null}
        <button
          type="button"
          data-paperquay-category-drop-id={!category.isSystem ? category.id : undefined}
          data-paperquay-category-name={!category.isSystem ? category.name : undefined}
          draggable={!category.isSystem}
          onDragStart={(event) => handleCategoryDragStart(event, category)}
          onDragEnd={handleCategoryDragEnd}
          onClick={() => {
            onSelectTag?.(null);
            onSelectCategory(category.id);
          }}
          onContextMenu={(event) => openContextMenu(event, category)}
          onDoubleClick={() => {
            if (hasChildren && !category.isSystem) {
              toggleCategoryCollapse(category.id);
            }
          }}
          onDragOver={(event) => {
            const isCategoryDrag = hasDragType(event, 'application/x-paperquay-category-id');
            if (
              canDropOnCategory &&
              (isCategoryDrag ||
                hasDragType(event, 'application/x-paperquay-paper-id') ||
                hasDragType(event, 'text/plain'))
            ) {
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              setDragOverCategoryId(category.id);
              setDragDropPosition(isCategoryDrag ? resolveDropPosition(event) : 'inside');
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
            setDraggingCategoryId(null);
            handleCategoryRowDrop(event, category);
          }}
          className={clsx(
            'flex h-8 min-w-0 flex-1 items-center justify-between rounded-[6px] pr-2.5 text-left text-[13.5px] transition-colors',
            draggingCategoryId === category.id && 'opacity-45',
            dragOver
              ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)] ring-1 ring-[var(--pq-accent-border-strong)]'
              : isSelected
                ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                : 'font-normal text-[var(--pq-text)]/90 hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
          )}
          style={{ paddingLeft: `${category.isSystem ? 10 : 6 + category.depth * 16}px` }}
          aria-expanded={hasChildren ? !collapsed : undefined}
        >
          <span className="flex min-w-0 items-center gap-2">
            {!category.isSystem ? (
              hasChildren ? (
                <span
                  role="button"
                  tabIndex={0}
                  onClick={(event) => {
                    event.stopPropagation();
                    toggleCategoryCollapse(category.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      event.stopPropagation();
                      toggleCategoryCollapse(category.id);
                    }
                  }}
                  title={collapsed ? l('展开', 'Expand') : l('折叠', 'Collapse')}
                  className={clsx(
                    'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] transition-colors hover:bg-[var(--pq-active)]',
                    isSelected ? 'text-[var(--pq-accent)]' : 'text-[var(--pq-text-faint)]',
                  )}
                >
                  <ChevronRight
                    className={clsx('h-3 w-3 transition-transform', !collapsed && 'rotate-90')}
                    strokeWidth={2}
                  />
                </span>
              ) : (
                <span aria-hidden="true" className="inline-block h-4 w-4 shrink-0" />
              )
            ) : null}
            <span
              className={clsx(
                'shrink-0',
                isSelected
                  ? 'text-[var(--pq-accent)]'
                  : category.systemKey === 'favorites'
                    ? 'text-[var(--pq-warning)]'
                    : 'text-[var(--pq-text-faint)] group-hover:text-[var(--pq-text-muted)]',
              )}
            >
              {!category.isSystem ? (
                hasChildren && !collapsed ? (
                  <FolderOpen className="h-[15px] w-[15px]" strokeWidth={1.75} />
                ) : (
                  <Folder className="h-[15px] w-[15px]" strokeWidth={1.75} />
                )
              ) : (
                categoryIcon(category)
              )}
            </span>
            <span className="truncate">{categoryDisplayName(category, locale)}</span>
          </span>
          <span
            className={clsx(
              'ml-2 shrink-0 text-[12px] tabular-nums',
              isSelected
                ? 'font-medium text-[var(--pq-accent)]'
                : category.paperCount > 0
                  ? 'text-[var(--pq-text-faint)]'
                  : 'text-[var(--pq-text-faint)] opacity-45',
            )}
          >
            {category.paperCount}
          </span>
        </button>
      </div>
    );
  };

  return (
    <aside
      ref={rootRef}
      onWheelCapture={handleWheelCapture}
      className="flex h-full min-h-0 flex-col overflow-hidden bg-[var(--pq-sidebar)] select-none"
    >
      <div
        data-wheel-scroll-target
        className="h-0 min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2.5 py-2"
      >
        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between px-2.5">
            <span className="text-[12px] font-medium text-[var(--pq-text-faint)]">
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
            {systemCategories.map(renderCategoryRow)}
          </div>
        </div>

        <div
          className={clsx(
            'mb-3 rounded-[var(--pq-radius-sm)] transition-colors',
            rootDragOver && 'bg-[var(--pq-accent-soft)] p-1 ring-1 ring-[var(--pq-accent-ring)]',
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
            <span className="text-[12px] font-medium text-[var(--pq-text-faint)]">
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
          {draggingCategoryId ? (
            <div
              className={clsx(
                'mx-1.5 mb-1.5 rounded-[10px] border border-dashed px-2.5 py-1.5 text-center text-[11px] font-medium transition-all duration-[180ms]',
                rootDragOver
                  ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                  : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)]/60 text-[var(--pq-text-muted)]',
              )}
            >
              {l('松开鼠标移至顶层分类', 'Drop here to move to top level')}
            </div>
          ) : null}
          {userCategories.length > 0 ? (
            <div className="space-y-0.5">
              {userCategories.map(renderCategoryRow)}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onCreateCategory(null)}
              className="w-full rounded-[10px] px-2.5 py-2 text-left text-[11.5px] text-[var(--pq-text-faint)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text-muted)]"
            >
              {l('右键或点击 + 新建分类', 'Right-click or + to add')}
            </button>
          )}
        </div>

        {tags.length > 0 ? (
          <div className="mb-4">
            <div className="mb-1.5 flex items-center justify-between px-2.5">
              <button
                type="button"
                onClick={() => setTagsExpanded((prev) => !prev)}
                aria-expanded={tagsExpanded}
                className="inline-flex items-center gap-1 rounded-[4px] py-0.5 text-[12px] font-medium text-[var(--pq-text-faint)] transition-colors hover:text-[var(--pq-text)]"
              >
                <ChevronRight
                  className={clsx('h-3 w-3 transition-transform duration-150', tagsExpanded && 'rotate-90')}
                  strokeWidth={2}
                />
                <span>{l('标签', 'Tags')}</span>
                <span className="ml-0.5 text-[11px] tabular-nums opacity-70">{tags.length}</span>
              </button>
              {selectedTagId ? (
                <button
                  type="button"
                  onClick={() => onSelectTag?.(null)}
                  className="text-[10.5px] font-medium text-[var(--pq-accent)] hover:underline"
                >
                  {l('清除', 'Clear')}
                </button>
              ) : null}
            </div>
            {tagsExpanded ? (
            <div className="pq-fade-in flex flex-wrap gap-2 px-1.5">
              {tags.map((tag) => {
                const active = selectedTagId === tag.id;

                return (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSelectTag?.(active ? null : tag.id)}
                    className={clsx(
                      'inline-flex max-w-full items-center rounded-[6px] px-3 py-1.5 text-[13px] leading-tight transition-colors',
                      active
                        ? 'bg-[var(--pq-accent)] font-medium text-[var(--pq-accent-text)]'
                        : 'bg-[var(--pq-surface-3)] text-[var(--pq-text)]/90 hover:bg-[var(--pq-active)] hover:text-[var(--pq-text)]',
                    )}
                  >
                    <span className="truncate">{tag.name}</span>
                  </button>
                );
              })}
            </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {contextMenu ? createPortal(
        <div
          className="fixed inset-0 z-[10000]"
          onClick={closeContextMenu}
          onContextMenu={(event) => {
            event.preventDefault();
            closeContextMenu();
          }}
        >
          <div
            className="pq-acrylic min-w-48 overflow-hidden p-1.5"
            style={{
              left: contextMenu.x,
              top: contextMenu.y,
              position: 'fixed',
            }}
            onClick={(event) => event.stopPropagation()}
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
                  className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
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
                    className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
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
                  className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-[13px] text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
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
                      className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-[13px] text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)] disabled:opacity-40 disabled:hover:bg-transparent"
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
                      className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-[13px] text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)] disabled:opacity-40 disabled:hover:bg-transparent"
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
                    className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-[13px] text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
                  >
                    <CornerUpLeft className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.8} />
                    {l('移至顶层分类', 'Move to Top Level')}
                  </button>
                ) : null}
                <div className="my-1 border-t border-[var(--pq-border-subtle)]" />
                <button
                  type="button"
                  onClick={() => {
                    const category = contextMenu.category;

                    if (category) {
                      onDeleteCategory(category);
                    }
                    closeContextMenu();
                  }}
                  className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-[13px] text-[var(--pq-danger)] transition hover:bg-[var(--pq-error-bg)]"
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
                className="flex w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left text-[13px] text-[var(--pq-text)] transition hover:bg-[var(--pq-hover)]"
              >
                <FolderPlus className="h-4 w-4 text-[var(--pq-accent)]" strokeWidth={1.9} />
                {l('新建顶层分类', 'New Root Category')}
              </button>
            )}
          </div>
        </div>,
        document.body,
      ) : null}
    </aside>
  );
}
