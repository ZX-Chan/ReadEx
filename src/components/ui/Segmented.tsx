import type { ReactNode } from 'react';
import { cn } from '../../utils/cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  title?: string;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  value: T;
  options: ReadonlyArray<SegmentedOption<T>>;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  className,
  ariaLabel,
}: SegmentedProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-0.5',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            title={option.title}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1 rounded-[var(--pq-radius-sm)] border px-2 font-medium transition-[background-color,border-color,color] disabled:opacity-40',
              size === 'sm' ? 'h-6 text-pq-xs' : 'h-7 text-pq-sm',
              active
                ? 'border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] text-[var(--pq-text)]'
                : 'border-transparent bg-transparent text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
