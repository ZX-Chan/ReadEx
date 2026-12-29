import { useRef, type ReactNode } from 'react';
import { useClosingPanel } from '../hooks/usePanelMotion';

interface SideDrawerProps {
  open: boolean;
  side: 'left' | 'right';
  className: string;
  children: ReactNode;
  onClose: () => void;
}

export function SideDrawer({ open, side, className, children, onClose }: SideDrawerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useClosingPanel(ref, open ? side : null);
  if (!visible) return null;
  return (
    <div ref={ref} data-drawer={side} data-closing={!open || undefined}
      className={`absolute inset-0 flex ${className}`}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      {children}
    </div>
  );
}
