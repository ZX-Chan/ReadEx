import type { ReactNode } from 'react';
import { cn } from '../utils/cn';
import { FloatingMenuSurface } from './FloatingMenuSurface';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  tone?: 'default' | 'accent' | 'danger';
  onSelect: () => void | Promise<void>;
}

export type ContextMenuEntry = ContextMenuItem | { type: 'separator'; id: string };

interface ContextMenuProps {
  x: number;
  y: number;
  title?: string;
  entries: ContextMenuEntry[];
  onClose: () => void;
  width?: number;
}

function isSeparator(entry: ContextMenuEntry): entry is { type: 'separator'; id: string } {
  return 'type' in entry && entry.type === 'separator';
}

export function ContextMenu({
  x,
  y,
  title,
  entries,
  onClose,
  width = 224,
}: ContextMenuProps) {
  return (
    <FloatingMenuSurface
      x={x}
      y={y}
      onClose={onClose}
      className="pq-card p-1 shadow-[var(--pq-shadow-dialog)]"
      style={{ width }}
    >
      {title ? (
        <div className="border-b border-[var(--pq-border-subtle)] px-2.5 py-2 text-xs font-medium text-[var(--pq-text-muted)]">
          <div className="truncate">{title}</div>
        </div>
      ) : null}

      <div className="py-1">
        {entries.map((entry) => {
          if (isSeparator(entry)) {
            return <div key={entry.id} className="my-1 border-t border-[var(--pq-border-subtle)]" />;
          }

          return (
            <button
              key={entry.id}
              type="button"
              disabled={entry.disabled}
              onClick={() => {
                if (entry.disabled) return;
                onClose();
                void entry.onSelect();
              }}
              className={cn(
                'flex h-8 w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 text-left text-xs font-medium transition disabled:opacity-45',
                entry.tone === 'danger'
                  ? 'text-[var(--pq-error)] hover:bg-[var(--pq-error-bg)]'
                  : entry.tone === 'accent'
                    ? 'text-[var(--pq-accent)] hover:bg-[var(--pq-accent-bg)]'
                    : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
              )}
            >
              {entry.icon ? <span className="flex h-4 w-4 shrink-0 items-center justify-center">{entry.icon}</span> : null}
              <span className="truncate">{entry.label}</span>
            </button>
          );
        })}
      </div>
    </FloatingMenuSurface>
  );
}
