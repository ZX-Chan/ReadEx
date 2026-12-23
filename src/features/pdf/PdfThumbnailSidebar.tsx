import { forwardRef, memo, type WheelEventHandler } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '../../utils/cn';

type LocaleText = (zh: string, en: string) => string;

interface PdfThumbnailSidebarProps {
  collapsed: boolean;
  pageCount: number;
  currentPage: number;
  pageThumbnails: Record<number, string>;
  onToggleCollapsed: () => void;
  onScrollToPage: (pageIndex: number) => void;
  onWheelCapture: WheelEventHandler<HTMLElement>;
  l: LocaleText;
}

export const PdfThumbnailSidebar = memo(forwardRef<HTMLElement, PdfThumbnailSidebarProps>(function PdfThumbnailSidebar(
  {
    collapsed,
    pageCount,
    currentPage,
    pageThumbnails,
    onToggleCollapsed,
    onScrollToPage,
    onWheelCapture,
    l,
  },
  ref,
) {
  const toggleLabel = collapsed
    ? l('展开缩略图', 'Show thumbnails')
    : l('收起缩略图', 'Hide thumbnails');

  return (
    <>
      <button
        type="button"
        onClick={onToggleCollapsed}
        className={cn(
          'absolute left-2.5 top-2.5 z-40 inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-soft)] transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
          !collapsed && 'translate-x-[122px] border-transparent bg-transparent shadow-none',
        )}
        title={toggleLabel}
        aria-label={toggleLabel}
      >
        {collapsed ? (
          <PanelLeftOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
        ) : (
          <PanelLeftClose className="h-3.5 w-3.5" strokeWidth={1.8} />
        )}
      </button>

      <aside
        ref={ref}
        onWheelCapture={onWheelCapture}
        aria-hidden={collapsed}
        className={cn(
          'absolute inset-y-0 left-0 z-30 flex min-h-0 w-[168px] flex-col border-r border-[var(--pq-border)] bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform',
          collapsed
            ? 'pointer-events-none -translate-x-full opacity-0'
            : 'pointer-events-auto translate-x-0 opacity-100',
        )}
      >
        <div className="flex h-12 shrink-0 items-center border-b border-[var(--pq-border-subtle)] px-3">
          <span className="text-[12px] font-medium text-[var(--pq-text-muted)]">
            {l('缩略图', 'Pages')}
          </span>
        </div>

        <div
          data-wheel-scroll-target
          className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-2.5 py-2.5"
        >
          <div className="space-y-2">
            {Array.from({ length: Math.max(pageCount, 0) }, (_, pageIndex) => {
              const isActivePage = currentPage === pageIndex + 1;
              const thumbnailUrl = pageThumbnails[pageIndex];

              return (
                <button
                  key={`thumbnail-${pageIndex}`}
                  type="button"
                  tabIndex={collapsed ? -1 : 0}
                  onClick={() => onScrollToPage(pageIndex)}
                  className={cn(
                    'w-full rounded-[6px] border p-1.5 text-left transition-colors',
                    isActivePage
                      ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]'
                      : 'border-[var(--pq-border-subtle)] bg-transparent hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)]',
                  )}
                >
                  <div className="overflow-hidden rounded-[4px] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)]">
                    {thumbnailUrl ? (
                      <img
                        src={thumbnailUrl}
                        alt={l(`第 ${pageIndex + 1} 页`, `Page ${pageIndex + 1}`)}
                        className="block h-auto w-full"
                      />
                    ) : (
                      <div className="flex aspect-[0.74] w-full items-center justify-center text-[11px] text-[var(--pq-text-faint)]">
                        {pageIndex + 1}
                      </div>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] tabular-nums text-[var(--pq-text-muted)]">
                    <span>{pageIndex + 1}</span>
                    {isActivePage ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--pq-accent)]" />
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </aside>
    </>
  );
}));
