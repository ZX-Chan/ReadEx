import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Check, ChevronDown, Sparkles } from 'lucide-react';
import type { QaModelPreset } from '../types/reader';
import { cn } from '../utils/cn';

interface ModelPresetPickerProps {
  l: (zh: string, en: string) => string;
  presets: QaModelPreset[];
  selectedPresetId: string;
  onChange: (presetId: string) => void;
  title: string;
  className?: string;
  compact?: boolean;
  pill?: boolean;
  ghost?: boolean;
}

export function ModelPresetPicker({
  l,
  presets,
  selectedPresetId,
  onChange,
  title,
  className,
  compact = false,
  pill = false,
  ghost = false,
}: ModelPresetPickerProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const selectedPreset = useMemo(
    () => presets.find((preset) => preset.id === selectedPresetId) ?? presets[0] ?? null,
    [presets, selectedPresetId],
  );
  const updateMenuPosition = useCallback(() => {
    const button = buttonRef.current;

    if (!button || typeof window === 'undefined') {
      return;
    }

    const rect = button.getBoundingClientRect();
    const viewportPadding = 12;
    const availableWidth = window.innerWidth - viewportPadding * 2;
    const width = ghost
      ? Math.min(availableWidth, Math.max(Math.round(rect.width), 156))
      : Math.min(availableWidth, Math.max(Math.round(rect.width), compact ? 180 : 210));
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
    const spaceAbove = rect.top - viewportPadding;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;

    if (openUpward) {
      setMenuStyle({
        bottom: Math.max(viewportPadding, window.innerHeight - rect.top + 4),
        left,
        width: ghost ? undefined : width,
        minWidth: ghost ? 148 : undefined,
        maxWidth: ghost ? Math.min(availableWidth, 210) : undefined,
        maxHeight: Math.min(260, Math.max(140, spaceAbove - 6)),
      });
    } else {
      setMenuStyle({
        top: rect.bottom + 4,
        left,
        width: ghost ? undefined : width,
        minWidth: ghost ? 148 : undefined,
        maxWidth: ghost ? Math.min(availableWidth, 210) : undefined,
        maxHeight: Math.min(260, Math.max(140, spaceBelow - 6)),
      });
    }
  }, [compact, ghost]);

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

  const menu = open ? (
    <div
      ref={menuRef}
      className="pq-card pq-model-menu fixed z-[9999] flex origin-top flex-col overflow-hidden rounded-[7px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-0 shadow-[var(--pq-shadow-dialog)]"
      style={menuStyle}
    >
      {ghost ? null : (
        <div className="shrink-0 border-b border-[var(--pq-border-subtle)] px-2.5 py-1.5">
          <div className="truncate text-[11px] font-medium text-[var(--pq-text-muted)]">{title}</div>
        </div>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-1">
        {presets.length === 0 ? (
          <div className="px-2 py-1.5 text-[11.5px] text-[var(--pq-text-muted)]">
            {l('请先在设置中添加模型', 'Add a model in Settings')}
          </div>
        ) : (
          presets.map((preset) => {
            const selected = preset.id === selectedPreset?.id;

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onChange(preset.id);
                  setOpen(false);
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-[5px] px-2 py-1 text-left text-[11.5px] transition-colors',
                  selected
                    ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                    : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
                )}
              >
                <span className="min-w-0 flex-1 truncate font-medium">
                  {preset.label || preset.model || (preset.apiMode === 'local_cli' ? `CLI · ${preset.cliKind ?? 'agy'}` : l('未命名', 'Unnamed'))}
                </span>
                {selected ? <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} /> : null}
              </button>
            );
          })
        )}
      </div>
    </div>
  ) : null;

  return (
    <div ref={rootRef} className={cn('relative shrink-0', className)}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        title={title}
        aria-label={title}
        aria-expanded={open}
        className={cn(
          'group flex items-center gap-1 transition-colors',
          ghost
            ? 'h-6 max-w-[144px] rounded-[5px] px-1.5 text-[11.5px] font-medium text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]'
            : pill
              ? 'h-9 w-[136px] max-w-[190px] gap-2 rounded-full border border-[rgba(15,23,42,0.10)] bg-white px-3 text-sm text-[var(--pq-text-muted)] shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_20px_rgba(15,23,42,0.04)] hover:border-[rgba(13,148,136,0.22)] hover:bg-white hover:shadow-[0_2px_5px_rgba(15,23,42,0.06),0_12px_26px_rgba(15,23,42,0.06)] sm:w-[156px] sm:px-4 dark:border-white/10 dark:bg-white/8'
              : 'pq-input h-10 max-w-[190px] gap-2 rounded-xl px-3 text-sm text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-accent-soft)]',
          compact && !ghost ? 'w-10 justify-center px-0' : !pill && !ghost && 'w-[190px]',
        )}
      >
        {ghost ? null : pill ? (
          <Sparkles
            className="h-4 w-4 shrink-0 text-[var(--pq-accent)] opacity-70 transition group-hover:opacity-100"
            strokeWidth={1.9}
          />
        ) : (
          <Bot
            className="h-4 w-4 shrink-0 text-slate-400 dark:text-[var(--pq-text-faint)]"
            strokeWidth={1.8}
          />
        )}
        {compact ? null : (
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-left',
              ghost ? 'max-w-[116px] font-medium' : 'font-semibold',
              pill ? 'text-[var(--pq-text-muted)]' : ghost ? 'text-current' : 'text-[var(--pq-text)]',
            )}
          >
            {selectedPreset?.label || selectedPreset?.model || (selectedPreset?.apiMode === 'local_cli' ? `CLI · ${selectedPreset.cliKind ?? 'agy'}` : l('选择模型', 'Select model'))}
          </span>
        )}
        {compact ? null : (
          <ChevronDown
            className={cn(
              'shrink-0 text-[var(--pq-text-faint)] transition-transform duration-150',
              ghost ? 'h-2.5 w-2.5' : 'h-3 w-3',
              open && 'rotate-180',
            )}
            strokeWidth={2}
          />
        )}
      </button>

      {typeof document === 'undefined' || !menu ? null : createPortal(menu, document.body)}
    </div>
  );
}
