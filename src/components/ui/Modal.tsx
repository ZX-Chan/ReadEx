import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../utils/cn';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'summary',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

export type ModalLayer = 'modal' | 'settings' | 'palette';

const LAYER_CLASSES: Record<ModalLayer, string> = {
  modal: 'z-50',
  settings: 'z-[60]',
  palette: 'z-[70]',
};

export interface ModalProps {
  open: boolean;
  onClose?: () => void;
  layer?: ModalLayer;
  align?: 'center' | 'top';
  backdropClassName?: string;
  panelClassName?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  ariaLabel?: string;
  ariaModal?: boolean;
  children: ReactNode;
}

export function topModal() {
  const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
  return dialogs[dialogs.length - 1];
}

export function Modal({
  open,
  onClose,
  layer = 'modal',
  align = 'center',
  backdropClassName,
  panelClassName,
  closeOnBackdrop = true,
  closeOnEscape = true,
  ariaLabel,
  ariaModal = true,
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open || typeof document === 'undefined') return undefined;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusFrame = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (panel.contains(document.activeElement)) return;
      const autoFocusTarget = panel.querySelector<HTMLElement>('[autofocus]');
      const firstFocusable =
        autoFocusTarget ?? panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR) ?? panel;
      firstFocusable.focus();
    });

    const handleTabKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel || document.querySelector('dialog[open]')) return;
      const top = topModal();
      if (top && top !== panel) return;
      const focusables = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.getClientRects().length > 0 || el === document.activeElement,
      );
      if (focusables.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const activeEl = document.activeElement as HTMLElement | null;
      if (event.shiftKey) {
        if (!activeEl || activeEl === first || !panel.contains(activeEl)) {
          event.preventDefault();
          last.focus();
        }
      } else if (!activeEl || activeEl === last || !panel.contains(activeEl)) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener('keydown', handleTabKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      window.removeEventListener('keydown', handleTabKeyDown);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus({ preventScroll: true });
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open || !closeOnEscape || !onClose) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) {
        if (document.querySelector('dialog[open]')) return;
        const top = topModal();
        if (top && top !== panelRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, closeOnEscape, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={cn(
        'pq-fade-in fixed inset-0 flex justify-center bg-black/35 p-4 dark:bg-black/60',
        align === 'top' ? 'items-start pt-[14vh]' : 'items-center',
        LAYER_CLASSES[layer],
        backdropClassName,
      )}
      onMouseDown={(event) => {
        if (closeOnBackdrop && onClose && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal={ariaModal}
        aria-label={ariaLabel}
        className={cn(
          'pq-dialog-in w-full overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)] outline-none',
          panelClassName,
        )}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
