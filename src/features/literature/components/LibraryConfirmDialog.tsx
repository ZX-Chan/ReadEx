import { useEffect, useState } from 'react';
import { Button, Modal } from '../../../components/ui';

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

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      layer="settings"
      panelClassName="max-w-[336px] p-4"
      ariaLabel={title}
    >
      <h2 className="text-pq-md font-semibold leading-5 text-[var(--pq-text)]">
        {title}
      </h2>
      {description ? (
        <p className="mt-1.5 text-pq-base leading-5 text-[var(--pq-text-muted)]">
          {description}
        </p>
      ) : null}

      <div className="mt-4 flex items-center justify-between gap-3">
        {allowDontAskAgain ? (
          <label className="inline-flex select-none items-center gap-1.5 text-pq-sm text-[var(--pq-text-muted)]">
            <input
              type="checkbox"
              checked={dontAskAgain}
              onChange={(event) => setDontAskAgain(event.target.checked)}
              className="h-3.5 w-3.5 rounded-[var(--pq-radius-sm)] accent-[var(--pq-accent)]"
            />
            <span>{dontAskAgainLabel}</span>
          </label>
        ) : (
          <span />
        )}

        <div className="flex shrink-0 items-center gap-2">
          <Button variant="secondary" size="lg" onClick={onClose} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            size="lg"
            onClick={() => onConfirm(dontAskAgain)}
            disabled={busy}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
