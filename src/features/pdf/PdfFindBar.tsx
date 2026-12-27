import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { cn } from '../../utils/cn';

type Localize = (zh: string, en: string) => string;

interface PdfFindBarProps {
  open: boolean;
  query: string;
  caseSensitive: boolean;
  currentMatch: number;
  totalMatches: number;
  notFound: boolean;
  pending: boolean;
  focusNonce: number;
  onQueryChange: (query: string) => void;
  onToggleCaseSensitive: () => void;
  onNext: () => void;
  onPrev: () => void;
  onClose: () => void;
  l: Localize;
}

export function PdfFindBar({
  open,
  query,
  caseSensitive,
  currentMatch,
  totalMatches,
  notFound,
  pending,
  focusNonce,
  onQueryChange,
  onToggleCaseSensitive,
  onNext,
  onPrev,
  onClose,
  l,
}: PdfFindBarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [focusNonce, open]);

  if (!open) {
    return null;
  }

  const countLabel = !query.trim()
    ? ''
    : pending && totalMatches === 0
      ? '…'
      : notFound || totalMatches === 0
        ? '0 / 0'
        : `${currentMatch} / ${totalMatches}`;

  return (
    <div
      role="search"
      data-pdf-find-bar="true"
      className="pq-popover-in absolute right-4 top-3 z-30 flex h-9 items-center gap-1 rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] px-2 shadow-[var(--pq-shadow-dialog)]"
    >
      <input
        ref={inputRef}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onClose();
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (event.shiftKey) {
              onPrev();
            } else {
              onNext();
            }
          }
        }}
        placeholder={l('在 PDF 中查找…', 'Find in PDF…')}
        className="h-7 w-44 border-0 bg-transparent px-1 text-pq-base text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)] sm:w-52"
      />

      {countLabel ? (
        <span
          className={cn(
            'shrink-0 px-1 text-pq-xs font-medium tabular-nums',
            notFound && query.trim()
              ? 'text-[var(--pq-danger)]'
              : 'text-[var(--pq-text-faint)]',
          )}
        >
          {countLabel}
        </span>
      ) : null}

      <button
        type="button"
        onClick={onToggleCaseSensitive}
        aria-pressed={caseSensitive}
        title={l('区分大小写', 'Match case')}
        aria-label={l('区分大小写', 'Match case')}
        className={cn(
          'inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-pq-xs font-semibold transition-colors',
          caseSensitive
            ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
            : 'bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
        )}
      >
        Aa
      </button>

      <div className="mx-0.5 h-4 w-[1px] bg-[var(--pq-border)]" />

      <button
        type="button"
        onClick={onPrev}
        disabled={!query.trim() || totalMatches === 0}
        title={l('上一个 (Shift+Enter)', 'Previous (Shift+Enter)')}
        aria-label={l('上一个匹配', 'Previous match')}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-transparent text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-35"
      >
        <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={!query.trim() || totalMatches === 0}
        title={l('下一个 (Enter)', 'Next (Enter)')}
        aria-label={l('下一个匹配', 'Next match')}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-transparent text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-35"
      >
        <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
      <button
        type="button"
        onClick={onClose}
        title={l('关闭 (Esc)', 'Close (Esc)')}
        aria-label={l('关闭查找', 'Close find')}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-transparent text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
      >
        <X className="h-3.5 w-3.5" strokeWidth={2} />
      </button>
    </div>
  );
}
