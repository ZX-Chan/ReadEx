import { BookOpenCheck, Bot, Columns2, FileText, GitBranch, Library, NotebookText, X } from 'lucide-react';
import type { DragEvent, MouseEvent } from 'react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { AppTab } from '../../stores/useTabsStore';
import { cn } from '../../utils/cn';

export type TabDropPosition = 'before' | 'after';

interface TabItemProps {
  tab: AppTab;
  active: boolean;
  isSplit?: boolean;
  showDividerAfter?: boolean;
  dragging: boolean;
  dropPosition: TabDropPosition | null;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>, tabId: string) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>, tabId: string) => void;
  onDragLeave: (event: DragEvent<HTMLDivElement>, tabId: string) => void;
  onDrop: (event: DragEvent<HTMLDivElement>, tabId: string) => void;
  onDragEnd: () => void;
  onContextMenu: (event: MouseEvent<HTMLDivElement>, tab: AppTab) => void;
}

function TabItem({
  tab,
  active,
  isSplit = false,
  showDividerAfter = false,
  dragging,
  dropPosition,
  onSelect,
  onClose,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onContextMenu,
}: TabItemProps) {
  const l = useLocaleText();
  const Icon =
    tab.type === 'library'
      ? Library
      : tab.type === 'agent'
        ? Bot
        : tab.type === 'review'
          ? BookOpenCheck
          : tab.type === 'graph'
            ? GitBranch
            : tab.type === 'notes' || tab.type === 'note'
              ? NotebookText
              : FileText;
  const closable = tab.type !== 'library';
  const isHomeTab = tab.type === 'library';

  const handleClose = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onClose(tab.id);
  };

  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (event.button === 1 && closable) {
      event.preventDefault();
      event.stopPropagation();
      onClose(tab.id);
    }
  };

  return (
    <div className="relative flex h-[28px] shrink-0 items-center">
      <div
        role="button"
        aria-current={active ? 'page' : undefined}
        data-active-tab={active}
        tabIndex={0}
        draggable
        onClick={() => onSelect(tab.id)}
        onMouseDown={handleMouseDown}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            onSelect(tab.id);
          }
        }}
        onDragStart={(event) => onDragStart(event, tab.id)}
        onDragOver={(event) => onDragOver(event, tab.id)}
        onDragLeave={(event) => onDragLeave(event, tab.id)}
        onDrop={(event) => onDrop(event, tab.id)}
        onDragEnd={onDragEnd}
        onContextMenu={(event) => onContextMenu(event, tab)}
        title={tab.title}
        className={cn(
          'group relative flex h-full min-w-0 cursor-default items-center gap-1.5 rounded-[var(--pq-radius-md)] border pl-2.5 pr-1.5 text-pq-sm leading-none tracking-[-0.005em] transition-colors duration-150',
          isHomeTab ? 'w-auto max-w-[144px]' : 'min-w-[88px] max-w-[216px]',
          !closable && 'pr-2.5',
          dragging ? 'opacity-45 scale-[0.98]' : '',
          active
            ? 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] font-medium text-[var(--pq-text)] shadow-[0_1px_2px_rgba(15,23,42,0.06)] dark:border-[var(--pq-border-strong)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)]'
            : 'border-transparent bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
        )}
      >
        {dropPosition === 'before' ? (
          <span className="pointer-events-none absolute -left-[3px] bottom-1 top-1 w-[2px] rounded-full bg-[var(--pq-accent)]" />
        ) : null}
        {dropPosition === 'after' ? (
          <span className="pointer-events-none absolute -right-[3px] bottom-1 top-1 w-[2px] rounded-full bg-[var(--pq-accent)]" />
        ) : null}
        <span
          className={cn(
            'inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center transition-colors',
            active
              ? 'text-[var(--pq-accent)]'
              : 'text-[var(--pq-text-faint)] group-hover:text-[var(--pq-text-muted)]',
          )}
        >
          <Icon className="h-[13px] w-[13px]" strokeWidth={active ? 2 : 1.75} />
        </span>
        <span className="min-w-0 flex-1 truncate text-left">{tab.title}</span>
        {isSplit ? (
          <span
            className="inline-flex shrink-0 items-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] p-0.5 text-[var(--pq-accent)]"
            title={l('正在右侧分屏对照', 'Open in split view')}
            aria-label={l('正在右侧分屏对照', 'Open in split view')}
          >
            <Columns2 className="h-3 w-3" strokeWidth={1.9} />
          </span>
        ) : null}
        {tab.type === 'note' && tab.externalUpdate ? (
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--pq-accent)]"
            title={l('此笔记有外部更新', 'This note has external updates')}
            aria-label={l('此笔记有外部更新', 'This note has external updates')}
          />
        ) : null}
        {closable ? (
          <button
            type="button"
            draggable={false}
            onClick={handleClose}
            className={cn(
              'ml-0.5 inline-flex h-[18px] w-[18px] shrink-0 cursor-default items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-active)] hover:text-[var(--pq-text)]',
              active ? 'opacity-75 hover:opacity-100' : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
            )}
            aria-label={l(`关闭 ${tab.title}`, `Close ${tab.title}`)}
          >
            <X className="h-3 w-3" strokeWidth={2.1} />
          </button>
        ) : null}
      </div>
      {showDividerAfter ? (
        <span
          aria-hidden="true"
          className="pointer-events-none mx-[1px] h-3.5 w-px shrink-0 rounded-full bg-[var(--pq-border-subtle)]"
        />
      ) : null}
    </div>
  );
}

export default TabItem;
