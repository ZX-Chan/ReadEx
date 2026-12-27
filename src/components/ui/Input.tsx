import { forwardRef, type InputHTMLAttributes, type SelectHTMLAttributes } from 'react';
import { cn } from '../../utils/cn';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...props },
  ref,
) {
  return (
    <input
      ref={ref}
      className={cn(
        'pq-input h-8 w-full rounded-[var(--pq-radius-sm)] px-2.5 text-pq-sm text-[var(--pq-text)] placeholder:text-[var(--pq-text-faint)] disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        'pq-input h-8 rounded-[var(--pq-radius-sm)] px-2 text-pq-sm text-[var(--pq-text)] disabled:opacity-50',
        className,
      )}
      {...props}
    />
  );
});
