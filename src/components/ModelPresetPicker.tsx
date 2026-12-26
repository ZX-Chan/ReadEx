import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Bot, Check, ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import {
  getPresetModelDisplayName,
  getPresetProviderName,
  groupPresetsByProvider,
} from '../features/reader/readerShared';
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
  const providerMenuRef = useRef<HTMLDivElement | null>(null);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);
  const providerRowRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const [open, setOpen] = useState(false);
  const [activeProviderId, setActiveProviderId] = useState<string | null>(null);
  const [providerMenuStyle, setProviderMenuStyle] = useState<CSSProperties>({});
  const [modelMenuStyle, setModelMenuStyle] = useState<CSSProperties>({});

  const selectedPreset = useMemo(
    () => presets.find((preset) => preset.id === selectedPresetId) ?? presets[0] ?? null,
    [presets, selectedPresetId],
  );

  const providerGroups = useMemo(
    () => groupPresetsByProvider(presets, l),
    [presets, l],
  );

  const activeProviderGroup = useMemo(
    () => providerGroups.find((group) => group.id === activeProviderId) ?? null,
    [providerGroups, activeProviderId],
  );

  const selectedProviderId = useMemo(() => {
    if (!selectedPreset) return null;
    return (
      providerGroups.find((group) =>
        group.presets.some((preset) => preset.id === selectedPreset.id),
      )?.id ?? null
    );
  }, [providerGroups, selectedPreset]);

  const updateProviderMenuPosition = useCallback(() => {
    const button = buttonRef.current;

    if (!button || typeof window === 'undefined') {
      return;
    }

    const rect = button.getBoundingClientRect();
    const viewportPadding = 12;
    const availableWidth = window.innerWidth - viewportPadding * 2;
    const width = Math.min(availableWidth, Math.max(Math.round(rect.width), ghost ? 168 : 196));
    const left = Math.max(viewportPadding, Math.min(rect.left, window.innerWidth - width - viewportPadding));
    const spaceBelow = window.innerHeight - rect.bottom - viewportPadding;
    const spaceAbove = rect.top - viewportPadding;
    const openUpward = spaceBelow < 220 && spaceAbove > spaceBelow;

    if (openUpward) {
      setProviderMenuStyle({
        bottom: Math.max(viewportPadding, window.innerHeight - rect.top + 4),
        left,
        width,
        maxHeight: Math.min(260, Math.max(140, spaceAbove - 6)),
      });
    } else {
      setProviderMenuStyle({
        top: rect.bottom + 4,
        left,
        width,
        maxHeight: Math.min(260, Math.max(140, spaceBelow - 6)),
      });
    }
  }, [ghost]);

  const updateModelMenuPosition = useCallback((providerId: string | null) => {
    if (!providerId || typeof window === 'undefined') {
      return;
    }
    const providerMenu = providerMenuRef.current;
    if (!providerMenu) {
      return;
    }

    const menuRect = providerMenu.getBoundingClientRect();
    const rowEl = providerRowRefs.current[providerId];
    const rowRect = rowEl?.getBoundingClientRect() ?? menuRect;
    const viewportPadding = 12;
    const gap = 4;
    const subWidth = Math.min(window.innerWidth - viewportPadding * 2, 224);
    const spaceRight = window.innerWidth - menuRect.right - viewportPadding - gap;
    const spaceLeft = menuRect.left - viewportPadding - gap;

    let left: number;
    if (spaceRight >= subWidth || spaceRight >= spaceLeft) {
      left = Math.min(menuRect.right + gap, window.innerWidth - subWidth - viewportPadding);
    } else {
      left = Math.max(viewportPadding, menuRect.left - subWidth - gap);
    }

    const maxHeight = Math.min(280, window.innerHeight - viewportPadding * 2);
    const preferredTop = rowRect.top - 4;
    const estimatedHeight = Math.min(maxHeight, 220);
    const top = Math.max(
      viewportPadding,
      Math.min(preferredTop, window.innerHeight - estimatedHeight - viewportPadding),
    );

    setModelMenuStyle({
      top,
      left,
      width: subWidth,
      maxHeight,
    });
  }, []);

  useEffect(() => {
    if (!open) {
      setActiveProviderId(null);
      return undefined;
    }

    updateProviderMenuPosition();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;

      if (
        target instanceof Node &&
        (rootRef.current?.contains(target) ||
          providerMenuRef.current?.contains(target) ||
          modelMenuRef.current?.contains(target))
      ) {
        return;
      }

      setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleViewportChange = () => {
      updateProviderMenuPosition();
      updateModelMenuPosition(activeProviderId);
    };

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open, activeProviderId, updateProviderMenuPosition, updateModelMenuPosition]);

  useEffect(() => {
    if (!open || !activeProviderId) {
      return;
    }
    const rafId = window.requestAnimationFrame(() => {
      updateModelMenuPosition(activeProviderId);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [open, activeProviderId, updateModelMenuPosition]);

  const buttonModelLabel = getPresetModelDisplayName(selectedPreset, l);
  const buttonTooltip = selectedPreset
    ? `${getPresetProviderName(selectedPreset, l)} · ${buttonModelLabel}`
    : title;

  const menus = open ? (
    <>
      <div
        ref={providerMenuRef}
        className="pq-card pq-model-menu fixed z-[10020] flex origin-top flex-col overflow-hidden rounded-[7px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-0 shadow-[var(--pq-shadow-dialog)]"
        style={providerMenuStyle}
      >
        <div className="shrink-0 border-b border-[var(--pq-border-subtle)] px-2.5 py-1.5">
          <div className="truncate text-[10.5px] font-medium text-[var(--pq-text-muted)]">
            {l('选择厂商 / 平台', 'Select Provider')}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-1">
          {providerGroups.length === 0 ? (
            <div className="px-2 py-1.5 text-[11.5px] text-[var(--pq-text-muted)]">
              {l('请先在设置中启用模型', 'Enable a model in Settings')}
            </div>
          ) : (
            providerGroups.map((group) => {
              const isSelectedGroup = group.id === selectedProviderId;
              const isActiveGroup = group.id === activeProviderId;

              return (
                <button
                  key={group.id}
                  ref={(el) => {
                    providerRowRefs.current[group.id] = el;
                  }}
                  type="button"
                  onMouseEnter={() => setActiveProviderId(group.id)}
                  onClick={() => setActiveProviderId(group.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-[5px] px-2 py-1.5 text-left text-[11.5px] transition-colors',
                    isActiveGroup
                      ? 'bg-[var(--pq-hover)] text-[var(--pq-text)]'
                      : isSelectedGroup
                        ? 'text-[var(--pq-accent)] hover:bg-[var(--pq-hover)]'
                        : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span
                      className={cn(
                        'h-1.5 w-1.5 shrink-0 rounded-full',
                        isSelectedGroup ? 'bg-[var(--pq-accent)]' : 'bg-transparent',
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{group.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {group.kind === 'local_cli' ? (
                      <span className="rounded bg-[var(--pq-surface-3)] px-1 py-0.2 text-[9.5px] font-medium text-[var(--pq-text-faint)]">
                        CLI
                      </span>
                    ) : null}
                    <ChevronRight className="h-3 w-3 text-[var(--pq-text-faint)]" strokeWidth={2} />
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {activeProviderGroup ? (
        <div
          ref={modelMenuRef}
          className="pq-card pq-model-menu fixed z-[10021] flex flex-col overflow-hidden rounded-[7px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-0 shadow-[var(--pq-shadow-dialog)]"
          style={modelMenuStyle}
        >
          <div className="shrink-0 border-b border-[var(--pq-border-subtle)] px-2.5 py-1.5">
            <div className="truncate text-[10.5px] font-medium text-[var(--pq-text-muted)]">
              {activeProviderGroup.name}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-1">
            {activeProviderGroup.presets.map((preset) => {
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
                    'flex w-full items-center justify-between gap-2 rounded-[5px] px-2 py-1.5 text-left text-[11.5px] transition-colors',
                    selected
                      ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                      : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {getPresetModelDisplayName(preset, l)}
                  </span>
                  {selected ? <Check className="h-3 w-3 shrink-0" strokeWidth={2.2} /> : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </>
  ) : null;

  return (
    <div ref={rootRef} className={cn('relative shrink-0', className)}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        title={buttonTooltip}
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
            {buttonModelLabel}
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

      {typeof document === 'undefined' || !menus ? null : createPortal(menus, document.body)}
    </div>
  );
}
