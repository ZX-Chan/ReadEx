import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Brain, Check } from 'lucide-react';
import type { ModelReasoningEffort } from '../types/reader';
import { cn } from '../utils/cn';

export interface ReasoningEffortPickerOption {
  value: ModelReasoningEffort;
  labelZh: string;
  labelEn: string;
}

const DEFAULT_REASONING_OPTIONS: ReasoningEffortPickerOption[] = [
  { value: 'auto', labelZh: '自动', labelEn: 'Auto' },
  { value: 'low', labelZh: '低', labelEn: 'Low' },
  { value: 'medium', labelZh: '中', labelEn: 'Medium' },
  { value: 'high', labelZh: '高', labelEn: 'High' },
  { value: 'xhigh', labelZh: '极高', labelEn: 'XHigh' },
];

interface ReasoningEffortPickerProps {
  l: (zh: string, en: string) => string;
  value: ModelReasoningEffort;
  onChange: (reasoningEffort: ModelReasoningEffort) => void;
  options?: ReasoningEffortPickerOption[];
  title?: string;
  className?: string;
  compact?: boolean;
  ghost?: boolean;
}

export function ReasoningEffortPicker({
  l,
  value,
  onChange,
  options,
  title,
  className,
  compact = false,
  ghost = false,
}: ReasoningEffortPickerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const activeOptions = options ?? DEFAULT_REASONING_OPTIONS;
  const selectedOption = useMemo(
    () => activeOptions.find((option) => option.value === value) ?? activeOptions[0],
    [activeOptions, value],
  );
  const effectiveValue = selectedOption?.value ?? 'auto';
  const label = title ?? l('思考强度', 'Reasoning effort');

  const updateMenuPosition = useCallback(() => {
    const button = buttonRef.current;

    if (!button || typeof window === 'undefined') {
      return;
    }

    const rect = button.getBoundingClientRect();
    const width = ghost ? 116 : Math.min(window.innerWidth - 24, 152);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    if (spaceBelow >= 190 || spaceBelow >= spaceAbove) {
      setMenuStyle({
        top: rect.bottom + 6,
        left,
        width,
      });
    } else {
      setMenuStyle({
        bottom: Math.max(12, window.innerHeight - rect.top + 6),
        left,
        width,
      });
    }
  }, [ghost]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    updateMenuPosition();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        (rootRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }

      setOpen(false);
    };
    const handleViewportChange = () => updateMenuPosition();

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, updateMenuPosition]);

  if (activeOptions.length === 0 || !selectedOption) {
    return null;
  }

  const menu = open ? (
    <div
      ref={menuRef}
      className="pq-popover-in fixed z-[10000] overflow-hidden rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-1 shadow-[var(--pq-shadow-dialog)]"
      style={menuStyle}
    >
      {activeOptions.map((option) => {
        const selected = option.value === effectiveValue;

        return (
          <button
            key={option.value}
            type="button"
            onClick={() => {
              onChange(option.value);
              setOpen(false);
            }}
            className={cn(
              'flex h-7 w-full items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] bg-transparent px-2 text-left text-pq-sm transition-colors',
              selected
                ? 'font-medium text-[var(--pq-accent)]'
                : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
            )}
          >
            <span>{l(option.labelZh, option.labelEn)}</span>
            {selected ? <Check className="h-3.5 w-3.5" strokeWidth={2.2} /> : null}
          </button>
        );
      })}
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={cn('relative shrink-0', className)}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        title={`${label}: ${l(selectedOption.labelZh, selectedOption.labelEn)}`}
        aria-label={label}
        aria-expanded={open}
        className={cn(
          ghost
            ? cn(
                'inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-transparent px-1.5 text-pq-sm font-medium transition-colors hover:bg-[var(--pq-hover)]',
                effectiveValue === 'auto'
                  ? 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]'
                  : 'text-[var(--pq-accent)]',
              )
            : cn(
                'pq-icon-button border bg-transparent',
                compact ? 'h-6 w-6' : 'h-7 w-7',
                effectiveValue === 'auto'
                  ? 'border-[var(--pq-border)] text-[var(--pq-text-muted)]'
                  : 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
              ),
        )}
      >
        <Brain className="h-3 w-3 shrink-0" strokeWidth={1.8} />
        {ghost ? <span>{l(selectedOption.labelZh, selectedOption.labelEn)}</span> : null}
      </button>

      {typeof document === 'undefined' || !menu ? null : createPortal(menu, document.body)}
    </div>
  );
}
