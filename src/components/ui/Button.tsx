import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border border-transparent bg-[var(--pq-accent-button-bg)] text-[var(--pq-accent-button-text)] hover:bg-[var(--pq-accent-button-bg-hover)]',
  secondary:
    'border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text)] hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)]',
  ghost:
    'border border-transparent bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
  danger:
    'border border-transparent bg-[var(--pq-danger-button-bg)] text-[var(--pq-danger-button-text)] hover:bg-[var(--pq-danger-button-bg-hover)]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-6 gap-1 px-2 text-pq-xs',
  md: 'h-7 gap-1.5 px-2.5 text-pq-sm',
  lg: 'h-8 gap-1.5 px-3 text-pq-sm',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', type = 'button', className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] font-medium transition-[background-color,border-color,color,opacity] disabled:pointer-events-none disabled:opacity-50',
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
});

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-6 w-6',
  md: 'h-7 w-7',
  lg: 'h-8 w-8',
};

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: ButtonSize;
  variant?: 'ghost' | 'secondary';
  active?: boolean;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { size = 'md', variant = 'ghost', active = false, type = 'button', className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-pressed={active || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] transition-[background-color,border-color,color,opacity] disabled:pointer-events-none disabled:opacity-40',
        variant === 'secondary'
          ? 'border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]'
          : 'border border-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
        active &&
          'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)] hover:bg-[var(--pq-accent-bg-hover)] hover:text-[var(--pq-accent)]',
        ICON_SIZE_CLASSES[size],
        className,
      )}
      {...props}
    />
  );
});
