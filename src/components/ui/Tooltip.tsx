import { useState, type ReactNode } from 'react';
import { cn } from '../../utils/cn';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

const SIDE_CLASSES: Record<TooltipSide, string> = {
  top: 'bottom-full left-1/2 mb-1.5 -translate-x-1/2',
  bottom: 'top-full left-1/2 mt-1.5 -translate-x-1/2',
  left: 'right-full top-1/2 mr-1.5 -translate-y-1/2',
  right: 'left-full top-1/2 ml-1.5 -translate-y-1/2',
};

export interface TooltipProps {
  content: ReactNode;
  shortcut?: string;
  side?: TooltipSide;
  className?: string;
  children: ReactNode;
}

export function Tooltip({
  content,
  shortcut,
  side = 'bottom',
  className,
  children,
}: TooltipProps) {
  const [open, setOpen] = useState(false);

  return (
    <span
      className={cn('relative inline-flex items-center', className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {children}
      {open && content ? (
        <span
          role="tooltip"
          className={cn(
            'pointer-events-none absolute z-[80] flex items-center gap-1.5 whitespace-nowrap rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-elevated)] px-2 py-1 text-pq-xs font-medium text-[var(--pq-text)] shadow-[var(--pq-shadow-popover)]',
            SIDE_CLASSES[side],
          )}
        >
          <span>{content}</span>
          {shortcut ? (
            <kbd className="rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-1 py-0.5 font-mono text-pq-xs text-[var(--pq-text-muted)]">
              {shortcut}
            </kbd>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
