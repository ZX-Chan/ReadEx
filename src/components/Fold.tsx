import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useClosingPanel } from '../hooks/usePanelMotion';

// A collapsed branch keeps only its grid track. Retain the contents during
// an exit, so reversing it neither jumps nor remounts a large subtree.
export function Fold({ open, children }: { open: boolean; children: () => ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const shown = useClosingPanel(ref, open ? 'open' : null);
  return (
    <div ref={ref} data-fold={open ? 'open' : 'closed'}>
      <div>{shown && children()}</div>
    </div>
  );
}

export function useDragExpand(id: string | null, expand: (id: string) => void) {
  useEffect(() => {
    if (!id) return;
    const timer = window.setTimeout(() => expand(id), 450);
    return () => window.clearTimeout(timer);
  }, [id, expand]);
}

export function navigateBranch(event: KeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.nativeEvent.isComposing || event.altKey || event.ctrlKey ||
      event.metaKey || event.shiftKey || !(event.target instanceof HTMLElement)) return;
  const target = event.target.closest<HTMLElement>('[data-branch-label], [data-branch-toggle]');
  const branch = target?.closest<HTMLElement>('[data-branch]');
  if (!branch || !target || branch.closest('[inert]')) return;
  const label = '[data-branch-label]:enabled';
  const toggle = branch.querySelector<HTMLButtonElement>('[data-branch-toggle]:enabled');
  const open = toggle?.getAttribute('aria-expanded') === 'true';
  let next: HTMLElement | null | undefined;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const right = event.key === 'ArrowRight';
    if (toggle && right !== open) {
      toggle.click();
    } else if (right) {
      next = branch.querySelector('[data-fold="open"]')?.querySelector(label);
    } else {
      next = branch.parentElement?.closest('[data-branch]')?.querySelector(label);
    }
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(label))
      .filter(row => !row.closest('[inert]'));
    const current = branch.querySelector<HTMLElement>(label);
    if (!current) return;
    next = rows[rows.indexOf(current) + (event.key === 'ArrowUp' ? -1 : 1)];
  } else return;
  event.preventDefault();
  event.stopPropagation();
  next?.focus();
}
