import { cn } from '../../utils/cn';

export interface SwitchProps {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  onChange: (next: boolean) => void;
}

export function Switch({
  id,
  checked,
  disabled = false,
  ariaLabel,
  className,
  onChange,
}: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn('pq-switch', className)}
    >
      <span className="pq-switch-thumb" />
    </button>
  );
}
