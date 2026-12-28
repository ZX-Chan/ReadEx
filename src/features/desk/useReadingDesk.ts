import { create } from 'zustand';
import { changeDesk, normalizeDesk, type DeskChange, type ReadingDesk } from './readingDesk';

const key = 'readex-reading-desk-v1';
export type DeskTab = 'queue' | 'slips' | 'recall' | 'album';

function loadDesk() {
  try {
    return normalizeDesk(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return normalizeDesk(null);
  }
}

export interface DeskFeedback {
  tab: DeskTab;
  removed: boolean;
  count?: number;
  item?: string;
  undo: () => boolean;
}

interface DeskState extends ReadingDesk {
  tab: DeskTab | null;
  focusCard?: string;
  feedback?: DeskFeedback;
  open: (tab: DeskTab | null, item?: string) => void;
  save: (change: DeskChange) => boolean;
  writeFailed: boolean;
}

export const useReadingDesk = create<DeskState>()((set, get) => ({
  ...loadDesk(),
  tab: null,
  writeFailed: false,
  open: (tab, focusCard) => set({ tab, focusCard, feedback: undefined }),
  save: change => {
    const { queue, slips } = get();
    const current = { queue, slips };
    const next = changeDesk(current, change);
    if (current === next) return true;
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // A saved marker is a promise. Never dismiss the user's draft on failure.
      set({ writeFailed: true });
      return false;
    }
    set({ ...next, writeFailed: false, feedback: undefined });
    return true;
  },
}));

function onStorage(event: StorageEvent) {
  if (event.key === key || event.key === null) useReadingDesk.setState({ ...loadDesk(), writeFailed: false, feedback: undefined });
}
window.addEventListener('storage', onStorage);
if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('storage', onStorage));
