import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';

interface LocalDialogProps {
  label: string;
  className: string;
  anchor?: RefObject<HTMLElement>;
  onDismiss: () => void;
  children: ReactNode;
}

// Use the native top layer: the app keeps inactive workspaces mounted and
// their document shortcuts should not receive keystrokes from a dialog.
export function LocalDialog({ label, className, anchor, onDismiss, children }: LocalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const node = ref.current!;
    node.showModal();
    node.querySelector<HTMLElement>('[data-dialog-focus]')?.focus({ preventScroll: true });
    const place = () => {
      const rect = anchor?.current?.getBoundingClientRect();
      if (!rect) return;
      const { width, height } = node.getBoundingClientRect();
      const left = Math.min(rect.right - width, window.innerWidth - width - 10);
      const top = rect.bottom + 8 + height <= window.innerHeight - 10
        ? rect.bottom + 8 : Math.max(10, Math.min(rect.top - height - 8, window.innerHeight - height - 10));
      Object.assign(node.style, { margin: '0', inset: 'auto', top: top + 'px', left: Math.max(10, left) + 'px' });
    };
    place();
    const resize = new ResizeObserver(place);
    if (anchor) {
      resize.observe(node);
      window.addEventListener('resize', place);
    }
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', place);
      node.close();
    };
  }, [anchor]);
  return (
    <dialog ref={ref} data-local-dialog className={className} aria-label={label}
      onCancel={event => { event.preventDefault(); onDismiss(); }}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === 'Escape' && !event.nativeEvent.isComposing && !event.defaultPrevented) {
          event.preventDefault();
          onDismiss();
        }
      }}
      onPointerDown={event => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}
