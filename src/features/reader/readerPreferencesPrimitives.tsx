import clsx from 'clsx';
import { Loader2 } from 'lucide-react';
import { useAppLocale } from '../../i18n/uiLanguage';
import {
  pickLocaleText,
  type BatchProgressState,
} from './readerShared';
import type {
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from 'react';

export function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 py-2.5 text-left transition-colors hover:border-[var(--pq-border-strong)]"
    >
      <span className="min-w-0">
        <span className="block text-[13px] font-medium text-[var(--pq-text)]">{title}</span>
        <span className="mt-0.5 block text-[11.5px] leading-4 text-[var(--pq-text-muted)]">{description}</span>
      </span>
      <span
        className={clsx(
          'relative h-6 w-11 shrink-0 rounded-full transition',
          checked ? 'bg-[var(--pq-accent)]' : 'bg-[var(--pq-surface-3)]',
        )}
      >
        <span
          className={clsx(
            'absolute top-1 h-4 w-4 rounded-full bg-white shadow-sm transition',
            checked ? 'left-6' : 'left-1',
          )}
        />
      </span>
    </button>
  );
}

function ProgressBar({
  value,
  total,
  tone = 'indigo',
}: {
  value: number;
  total: number;
  tone?: 'indigo' | 'emerald';
}) {
  const ratio = total > 0 ? Math.min(100, Math.max(0, (value / total) * 100)) : 0;

  return (
    <div className="h-2 overflow-hidden rounded-full bg-[var(--pq-surface-3)]">
      <div
        className={clsx(
          'h-full rounded-full transition-all duration-300',
          tone === 'emerald' ? 'bg-[var(--pq-success)]' : 'bg-[var(--pq-accent)]',
        )}
        style={{ width: `${ratio}%` }}
      />
    </div>
  );
}

export function BatchProgressCard({
  title,
  progress,
  tone = 'indigo',
}: {
  title: string;
  progress: BatchProgressState;
  tone?: 'indigo' | 'emerald';
}) {
  const locale = useAppLocale();

  if (!progress.running && progress.total === 0 && !progress.currentLabel) {
    return null;
  }

  if (!progress.running && progress.total === 0 && progress.currentLabel) {
    return (
      <div className="mt-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-3 py-2 text-[12px] text-[var(--pq-text-muted)]">
        {progress.currentLabel}
      </div>
    );
  }

  const pct = progress.total > 0 ? Math.round((progress.completed / progress.total) * 100) : 0;

  return (
    <div className="mt-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-3.5 py-2.5">
      <div className="flex items-center justify-between gap-3 text-[12.5px]">
        <div className="flex min-w-0 items-center gap-2 font-medium text-[var(--pq-text)]">
          {progress.running && !progress.paused ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--pq-accent)]" />
          ) : null}
          <span className={progress.running && !progress.paused ? 'pq-shimmer-text truncate' : 'truncate'}>
            {title}
          </span>
        </div>
        <div className="shrink-0 tabular-nums text-[var(--pq-text-muted)]">
          {progress.total > 0 ? `${progress.completed}/${progress.total} (${pct}%)` : '…'}
        </div>
      </div>
      {progress.total > 0 ? (
        <div className="mt-2">
          <ProgressBar value={progress.completed} total={progress.total} tone={tone} />
        </div>
      ) : null}
      {progress.total > 0 ? (
        <div className="mt-2 flex flex-wrap gap-3 text-[11.5px] text-[var(--pq-text-muted)]">
          <span>{pickLocaleText(locale, `成功 ${progress.succeeded}`, `Succeeded ${progress.succeeded}`)}</span>
          <span>{pickLocaleText(locale, `跳过 ${progress.skipped}`, `Skipped ${progress.skipped}`)}</span>
          <span className={progress.failed > 0 ? 'font-medium text-[var(--pq-danger)]' : undefined}>
            {pickLocaleText(locale, `失败 ${progress.failed}`, `Failed ${progress.failed}`)}
          </span>
          {progress.paused ? (
            <span>{pickLocaleText(locale, '已暂停', 'Paused')}</span>
          ) : null}
          {progress.cancelRequested ? (
            <span>{pickLocaleText(locale, '取消中', 'Cancelling')}</span>
          ) : null}
        </div>
      ) : null}
      {progress.currentLabel ? (
        <div className="mt-1.5 truncate text-[11.5px] text-[var(--pq-text-faint)]" title={progress.currentLabel}>
          {progress.currentLabel}
        </div>
      ) : null}
      {progress.lastError ? (
        <div
          className="mt-1.5 line-clamp-3 break-words rounded-[4px] bg-[var(--pq-error-bg)] px-2 py-1 text-[11.5px] text-[var(--pq-danger)]"
          title={progress.lastError}
        >
          {progress.lastError}
        </div>
      ) : null}
    </div>
  );
}

export function SettingsField({
  label,
  description,
  children,
}: {
  label: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="pq-card space-y-2 p-3.5">
      <div>
        <div className="text-[13px] font-medium text-[var(--pq-text)]">{label}</div>
        {description ? (
          <div className="mt-0.5 text-[11.5px] leading-4 text-[var(--pq-text-muted)]">
            {description}
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function SettingsInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      {...props}
      className={clsx(
        'pq-input h-8 w-full px-2.5 text-[13px]',
        props.className,
      )}
    />
  );
}

export function SettingsSelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={clsx(
        'pq-input h-8 w-full px-2.5 text-[13px]',
        props.className,
      )}
    />
  );
}
