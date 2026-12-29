import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { computeFloatingMenuPosition } from './floatingMenuPosition';

const VIEWPORT_MARGIN = 8;

interface FloatingMenuSurfaceProps {
  x: number;
  y: number;
  placement?: 'down' | 'up';
  lockDirection?: boolean;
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
  lockDirection = false,
  onClose,
  className = '',
  style,
  children,
}: FloatingMenuSurfaceProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; maxHeight?: number }>({
    left: x,
    top: y,
  });

  useLayoutEffect(() => {
    const update = () => {
      const el = menuRef.current;
      if (!el) return;
      // Use layout dimensions even during the popover's entrance transform.
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const naturalHeight = Math.max(el.offsetHeight, Math.min(el.scrollHeight, vh - VIEWPORT_MARGIN * 2));

      const next = computeFloatingMenuPosition({
        x,
        y,
        width: el.offsetWidth,
        height: naturalHeight,
        viewportWidth: vw,
        viewportHeight: vh,
        placement,
        margin: VIEWPORT_MARGIN,
        lockDirection,
      });

      setCoords((prev) =>
        prev.left === next.left && prev.top === next.top && prev.maxHeight === next.maxHeight
          ? prev
          : next,
      );
    };

    update();
    // Local lookups and search filters can change the menu size after opening.
    const resize = new ResizeObserver(update);
    if (menuRef.current) resize.observe(menuRef.current);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('resize', update);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [lockDirection, onClose, placement, x, y]);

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
        data-menu-side={coords.top < y ? 'up' : 'down'}
        className={`fixed max-h-[calc(100vh-16px)] max-w-[calc(100vw-16px)] overflow-y-auto ${className}`}
        style={{
          ...style,
          left: coords.left,
          top: coords.top,
          maxHeight: coords.maxHeight ?? style?.maxHeight,
        }}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );

  return typeof document === 'undefined' ? node : createPortal(node, document.body);
}
