// A tiny, deterministic print design. Opening a shelf never reads a PDF.
export function coverDesign(title: string) {
  let seed = 17;
  for (const ch of title.trim().toLowerCase().replace(/\s+/g, ' ')) {
    seed = (seed * 31 + ch.codePointAt(0)!) % 1_000_003;
  }
  return {
    hue: seed % 6,
    pattern: Math.floor(seed / 6) % 6,
    reverse: Boolean(seed % 73 < 32),
  };
}

// Keep the same column on vertical movements, clamp an incomplete last row.
export function paperStep(key: string, current: number, count: number, columns: number, pageRows = 1) {
  if (!count || columns < 1) return -1;
  if (key === 'End') return count - 1;
  if (key === 'Home' || current < 0) return 0;
  switch (key) {
    case 'PageUp': return Math.max(0, current - columns * Math.max(pageRows, 1));
    case 'PageDown': return Math.min(count - 1, current + columns * Math.max(pageRows, 1));
    case 'ArrowDown': return Math.min(count - 1, current + columns);
    case 'ArrowUp': return current < columns ? current : current - columns;
    case 'ArrowLeft': return Math.max(0, current - 1);
    case 'ArrowRight': return Math.min(count - 1, current + 1);
    default: return current;
  }
}

// Filter and sort the full metadata set. Paging only bounds the live list,
// one-page bulk actions and the scope of any remote venue checks.
export const PAGE_SIZE = 500;
export function paperPage(total: number, selectedIndex: number) {
  const count = Math.ceil(total / PAGE_SIZE);
  const index = selectedIndex >= 0 && selectedIndex < total ? Math.floor(selectedIndex / PAGE_SIZE) : 0;
  const start = index * PAGE_SIZE;
  return { count, index, start, end: Math.min(total, start + PAGE_SIZE) };
}

export function selectPaperPage(selected: string[], page: string[], include: boolean) {
  if (include) return [...new Set([...selected, ...page])];
  const ids = new Set(page);
  return selected.filter(id => !ids.has(id));
}
