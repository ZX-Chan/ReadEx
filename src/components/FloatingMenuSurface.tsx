import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const VIEWPORT_MARGIN = 8;

interface FloatingMenuSurfaceProps {
  x: number;
  y: number;
  placement?: 'down' | 'up';
  onClose: () => void;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * Viewport-clamped portal menu that measures its real rendered DOM size before paint.
 * Prevents context menus and popovers from ever being clipped by app window edges.
 */
export function FloatingMenuSurface({
  x,
  y,
  placement = 'down',
  onClose,
  className = '',
  style,
  children,
}: FloatingMenuSurfaceProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: x, top: y });

  useLayoutEffect(() => {
    const update = () => {
      const el = menuRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      let left = x;
      if (left + rect.width > vw - VIEWPORT_MARGIN) {
        left = Math.max(VIEWPORT_MARGIN, vw - rect.width - VIEWPORT_MARGIN);
      }
      left = Math.max(VIEWPORT_MARGIN, left);

      let top = placement === 'up' ? y - rect.height : y;
      if (placement === 'up') {
        if (top < VIEWPORT_MARGIN) {
          top = Math.max(VIEWPORT_MARGIN, Math.min(y + 12, vh - rect.height - VIEWPORT_MARGIN));
        }
      } else if (top + rect.height > vh - VIEWPORT_MARGIN) {
        const above = y - rect.height;
        top =
          above >= VIEWPORT_MARGIN
            ? above
            : Math.max(VIEWPORT_MARGIN, vh - rect.height - VIEWPORT_MARGIN);
      }
      top = Math.max(VIEWPORT_MARGIN, top);

      setCoords((prev) => (prev.left === left && prev.top === top ? prev : { left, top }));
    };

    update();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('resize', update);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [onClose, placement, x, y]);

  const node = (
    <div
      className="fixed inset-0 z-[10000]"
      onClick={onClose}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        ref={menuRef}
        className={`fixed max-h-[calc(100vh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto ${className}`}
        style={{
          ...style,
          left: coords.left,
          top: coords.top,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );

  return typeof document === 'undefined' ? node : createPortal(node, document.body);
}
