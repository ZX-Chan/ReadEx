import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEventHandler,
} from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { cn } from '../../utils/cn';

type LocaleText = (zh: string, en: string) => string;

const DEFAULT_THUMB_WIDTH = 168;
const MIN_THUMB_WIDTH = 116;
const MAX_THUMB_WIDTH = 380;
const THUMB_WIDTH_STORAGE_KEY = 'readex-pdf-thumb-w-v1';

function clampThumbWidth(value: number): number {
  const viewportMax =
    typeof window === 'undefined'
      ? MAX_THUMB_WIDTH
      : Math.max(MIN_THUMB_WIDTH, Math.min(MAX_THUMB_WIDTH, window.innerWidth - 180));
  return Math.round(Math.min(viewportMax, Math.max(MIN_THUMB_WIDTH, value)));
}

function loadStoredThumbWidth(): number {
  try {
    const raw = Number(window.localStorage.getItem(THUMB_WIDTH_STORAGE_KEY));
    return Number.isFinite(raw) && raw > 0 ? clampThumbWidth(raw) : DEFAULT_THUMB_WIDTH;
  } catch {
    return DEFAULT_THUMB_WIDTH;
  }
}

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
  const [sidebarWidth, setSidebarWidth] = useState<number>(loadStoredThumbWidth);
  const [isResizing, setIsResizing] = useState(false);
  const asideNodeRef = useRef<HTMLElement | null>(null);
  const toggleBtnRef = useRef<HTMLButtonElement | null>(null);
  const rafRef = useRef<number | null>(null);

  const assignAsideRef = useCallback(
    (node: HTMLElement | null) => {
      asideNodeRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );

  useEffect(() => {
    try {
      window.localStorage.setItem(THUMB_WIDTH_STORAGE_KEY, String(sidebarWidth));
    } catch {
      // Ignore storage quota errors.
    }
  }, [sidebarWidth]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handleResizePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (collapsed || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const startX = event.clientX;
      const startWidth = sidebarWidth;
      let latestWidth = startWidth;

      setIsResizing(true);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const applyDomWidth = (nextWidth: number) => {
        if (asideNodeRef.current) {
          asideNodeRef.current.style.width = `${nextWidth}px`;
        }
        if (toggleBtnRef.current) {
          toggleBtnRef.current.style.transform = `translateX(${Math.max(0, nextWidth - 46)}px)`;
        }
      };

      const onMove = (moveEvent: PointerEvent) => {
        latestWidth = clampThumbWidth(startWidth + (moveEvent.clientX - startX));
        if (rafRef.current === null) {
          rafRef.current = window.requestAnimationFrame(() => {
            rafRef.current = null;
            applyDomWidth(latestWidth);
          });
        }
      };

      const onUp = () => {
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        applyDomWidth(latestWidth);
        setSidebarWidth(latestWidth);
        setIsResizing(false);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [collapsed, sidebarWidth],
  );

  const toggleLabel = collapsed
    ? l('展开缩略图', 'Show thumbnails')
    : l('收起缩略图', 'Hide thumbnails');

  return (
    <>
      <button
        ref={toggleBtnRef}
        type="button"
        onClick={onToggleCollapsed}
        style={{
          transform: collapsed ? 'translateX(0px)' : `translateX(${Math.max(0, sidebarWidth - 46)}px)`,
          transition: isResizing
            ? 'none'
            : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), background-color 150ms ease, border-color 150ms ease, color 150ms ease',
        }}
        className={cn(
          'absolute left-2.5 top-2.5 z-40 inline-flex h-7 w-7 items-center justify-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-soft)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
          !collapsed && 'border-transparent bg-transparent shadow-none',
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
        ref={assignAsideRef}
        onWheelCapture={onWheelCapture}
        aria-hidden={collapsed}
        style={{
          width: sidebarWidth,
          transition: isResizing
            ? 'none'
            : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
        className={cn(
          'absolute inset-y-0 left-0 z-30 flex min-h-0 flex-col border-r border-[var(--pq-border)] bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)] will-change-transform',
          collapsed
            ? 'pointer-events-none -translate-x-full opacity-0'
            : 'pointer-events-auto translate-x-0 opacity-100',
        )}
      >
        <div className="flex h-12 shrink-0 items-center border-b border-[var(--pq-border-subtle)] px-3">
          <span className="text-pq-sm font-medium text-[var(--pq-text-muted)]">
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
                    'w-full rounded-[var(--pq-radius-sm)] border p-1.5 text-left transition-colors',
                    isActivePage
                      ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]'
                      : 'border-[var(--pq-border-subtle)] bg-transparent hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)]',
                  )}
                >
                  <div className="overflow-hidden rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)]">
                    {thumbnailUrl ? (
                      <img
                        src={thumbnailUrl}
                        alt={l(`第 ${pageIndex + 1} 页`, `Page ${pageIndex + 1}`)}
                        className="block h-auto w-full"
                      />
                    ) : (
                      <div className="flex aspect-[0.74] w-full items-center justify-center text-pq-xs text-[var(--pq-text-faint)]">
                        {pageIndex + 1}
                      </div>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between text-pq-xs tabular-nums text-[var(--pq-text-muted)]">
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

        <div
          onPointerDown={handleResizePointerDown}
          onDoubleClick={() => setSidebarWidth(DEFAULT_THUMB_WIDTH)}
          title={l('拖动调整缩略图大小，双击恢复默认', 'Drag to resize thumbnails, double-click to reset')}
          className="group/thumbresize absolute -right-[5px] bottom-0 top-0 z-40 flex w-[10px] cursor-col-resize touch-none items-center justify-center"
        >
          <span
            className={cn(
              'w-[2px] rounded-full transition-colors duration-150',
              isResizing
                ? 'h-full bg-[var(--pq-accent)]'
                : 'h-10 bg-transparent group-hover/thumbresize:h-full group-hover/thumbresize:bg-[var(--pq-accent)]',
            )}
          />
        </div>
      </aside>
    </>
  );
}));
