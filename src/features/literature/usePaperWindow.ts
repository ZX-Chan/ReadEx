import { useLayoutEffect, useRef, useState } from 'react';

// Keep every row's focus and drag target in document order. In large
// collections mount the expensive columns / book covers near the viewport.
// The two layouts have independent heights, including wrapped titles.
export function usePaperWindow(papers: readonly { id: string }[], shelf: boolean, enabled: boolean) {
  const scroller = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState<ReadonlySet<string>>(() => new Set());
  const anchor = useRef<{ row: Element; y: number; offset: number; atEnd: boolean }>();
  const defer = enabled && papers.length > 96 && typeof IntersectionObserver !== 'undefined';

  useLayoutEffect(() => {
    const root = scroller.current;
    if (!root || !defer) return;
    const heightKey = shelf ? '--rx-cover-height' : '--rx-list-height';
    const heights = new ResizeObserver(entries => {
      for (const entry of entries) {
        const row = entry.target as HTMLElement;
        const size = entry.borderBoxSize[0]?.blockSize;
        if (size && !row.hasAttribute('data-row-placeholder')) {
          row.style.setProperty(heightKey, size + 'px');
        }
      }
    });
    let live = true;
    const visible = new Set<string>();
    const observer = new IntersectionObserver(entries => {
      if (!live) return;
      let changed = false;
      for (const entry of entries) {
        const row = entry.target as HTMLElement;
        const id = row.dataset.paperRowId;
        if (!id) continue;
        // Don't remove a focused inline editor while the user scrolls.
        if (entry.isIntersecting || row.contains(document.activeElement)) {
          if (!visible.has(id)) {
            visible.add(id);
            heights.observe(row, { box: 'border-box' });
            changed = true;
          }
        } else if (visible.delete(id)) {
          heights.unobserve(row);
          changed = true;
        }
      }
      if (!changed) return;
      if (root.scrollTop > 1) {
        // A scrollbar jump can reveal several unmeasured, multi-line rows
        // above the target at once. Keep the first visible one in place.
        const bounds = root.getBoundingClientRect();
        const first = entries.find(entry => entry.isIntersecting &&
          entry.boundingClientRect.bottom > bounds.top && entry.boundingClientRect.top < bounds.bottom);
        if (first) {
          anchor.current = {
            row: first.target, y: first.boundingClientRect.top, offset: root.scrollTop,
            atEnd: root.scrollHeight - root.clientHeight - root.scrollTop < 2,
          };
        }
      }
      setNearby(new Set(visible));
    }, { root, rootMargin: '720px 0px' });
    root.querySelectorAll('[data-paper-row-id]').forEach(row => observer.observe(row));
    return () => {
      live = false;
      anchor.current = undefined;
      observer.disconnect();
      heights.disconnect();
    };
  }, [defer, papers, shelf]);

  useLayoutEffect(() => {
    const root = scroller.current;
    const saved = anchor.current;
    anchor.current = undefined;
    if (!saved || !root?.contains(saved.row) || Math.abs(root.scrollTop - saved.offset) > 1) return;
    root.scrollTop = saved.atEnd ? root.scrollHeight
      : saved.offset + saved.row.getBoundingClientRect().top - saved.y;
  }, [nearby]);

  // Always keep the first screen ready for filtering and Home.
  const mounted = (id: string, index: number) => !defer || index < 24 || nearby.has(id);
  return { scroller, mounted };
}
