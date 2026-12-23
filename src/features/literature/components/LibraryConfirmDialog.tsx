import { useEffect, useState } from 'react';

interface LibraryConfirmDialogProps {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  danger?: boolean;
  allowDontAskAgain?: boolean;
  dontAskAgainLabel?: string;
  onClose: () => void;
  onConfirm: (dontAskAgain: boolean) => void;
}

export default function LibraryConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  busy = false,
  danger = false,
  allowDontAskAgain = false,
  dontAskAgainLabel = '不再提示',
  onClose,
  onConfirm,
}: LibraryConfirmDialogProps) {
  const [dontAskAgain, setDontAskAgain] = useState(false);

  useEffect(() => {
    if (open) {
      setDontAskAgain(false);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="pq-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/25 px-4 dark:bg-black/50"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        className="pq-dialog-in w-full max-w-[336px] rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-4 shadow-[var(--pq-shadow-dialog)]"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="text-[14px] font-semibold leading-5 text-[var(--pq-text)]">
          {title}
        </h2>
        {description ? (
          <p className="mt-1.5 text-[12.5px] leading-5 text-[var(--pq-text-muted)]">
            {description}
          </p>
        ) : null}

        <div className="mt-4 flex items-center justify-between gap-3">
          {allowDontAskAgain ? (
            <label className="inline-flex cursor-pointer select-none items-center gap-1.5 text-[12px] text-[var(--pq-text-muted)]">
              <input
                type="checkbox"
                checked={dontAskAgain}
                onChange={(event) => setDontAskAgain(event.target.checked)}
                className="h-3.5 w-3.5 rounded-[3px] accent-[var(--pq-accent)]"
              />
              <span>{dontAskAgainLabel}</span>
            </label>
          ) : (
            <span />
          )}

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="pq-button h-8 px-3 text-[12.5px] disabled:opacity-50"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              onClick={() => onConfirm(dontAskAgain)}
              disabled={busy}
              className={
                danger
                  ? 'inline-flex h-8 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-danger)] px-3 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50'
                  : 'pq-button-primary h-8 px-3 text-[12.5px] disabled:opacity-50'
              }
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
