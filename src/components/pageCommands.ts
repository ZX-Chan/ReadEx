import { useLayoutEffect, useRef } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface PageCommand {
  id: string;
  title: string;
  keywords: string;
  subtitle?: string;
  Icon: LucideIcon;
  run: () => void;
}

type Source = () => PageCommand[];
const sources = new Set<Source>();

// Keep the actual event handlers in their owning view. Take a snapshot at
// palette open, not on every cursor movement, PDF scroll or editor update.
export function usePageCommands(active: boolean, source: Source) {
  const latest = useRef(source);
  useLayoutEffect(() => { latest.current = source; });
  useLayoutEffect(() => {
    if (!active) return;
    const read = () => latest.current();
    sources.add(read);
    return () => { sources.delete(read); };
  }, [active]);
}

export function collectPageCommands() {
  return Array.from(sources, source => source()).flat();
}
