import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button, IconButton, Input, Modal } from '../../../components/ui';

interface LibraryTextInputDialogProps {
  open: boolean;
  title: string;
  description?: string;
  label: string;
  initialValue: string;
  placeholder?: string;
  suggestions?: string[];
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  validate?: (trimmedValue: string) => string | null;
  onClose: () => void;
  onSubmit: (value: string) => void;
}

export default function LibraryTextInputDialog({
  open,
  title,
  description,
  label,
  initialValue,
  placeholder,
  suggestions,
  confirmLabel,
  cancelLabel,
  busy = false,
  validate,
  onClose,
  onSubmit,
}: LibraryTextInputDialogProps) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const suggestionsId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }

    setValue(initialValue);
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [initialValue, open]);

  const trimmedValue = value.trim();
  const validationError = trimmedValue && validate ? validate(trimmedValue) : null;
  const canSubmit = Boolean(trimmedValue) && !validationError && !busy;

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      closeOnBackdrop={!busy}
      closeOnEscape={!busy}
      layer="settings"
      panelClassName="max-w-md p-5"
      ariaLabel={title}
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-pq-md font-semibold text-[var(--pq-text)]">
            {title}
          </h2>
          {description ? (
            <p className="mt-1.5 text-pq-base leading-5 text-[var(--pq-text-muted)]">
              {description}
            </p>
          ) : null}
        </div>
        <IconButton size="md" onClick={onClose} disabled={busy} aria-label={cancelLabel}>
          <X className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
      </div>

      <label className="mt-4 block">
        <span className="mb-1.5 block text-pq-sm font-medium text-[var(--pq-text-muted)]">
          {label}
        </span>
        <Input
          ref={inputRef}
          value={value}
          placeholder={placeholder}
          list={suggestions?.length ? suggestionsId : undefined}
          aria-invalid={Boolean(validationError)}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && canSubmit) {
              onSubmit(trimmedValue);
            }
          }}
          className={validationError ? 'border-[var(--pq-error)] focus:border-[var(--pq-error)]' : undefined}
        />
        {validationError ? (
          <p role="alert" className="mt-1.5 text-pq-sm font-medium text-[var(--pq-error)]">
            {validationError}
          </p>
        ) : null}
        {suggestions?.length ? (
          <datalist id={suggestionsId}>
            {suggestions.map((suggestion) => <option key={suggestion} value={suggestion} />)}
          </datalist>
        ) : null}
      </label>

      <div className="mt-5 flex justify-end gap-2">
        <Button variant="ghost" size="lg" onClick={onClose} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button
          variant="primary"
          size="lg"
          onClick={() => {
            if (canSubmit) {
              onSubmit(trimmedValue);
            }
          }}
          disabled={!canSubmit}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
