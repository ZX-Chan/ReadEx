import { create } from 'zustand';
import { changeCard, normalizeRecall, recallKey, type RecallCard, type RecallSource } from './recall';

const storageKey = 'readex-recall-v1';

function read() {
  try {
    return normalizeRecall(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
  } catch {
    return [];
  }
}

interface RecallState {
  cards: RecallCard[];
  ids: Set<string>;
  failed: boolean;
  setCard: (source: RecallSource, card: RecallCard | null) => boolean;
  forget: (workspaces: string[], sessionId?: string) => void;
}

const snapshot = (cards: RecallCard[]) => ({ cards, ids: new Set(cards.map(recallKey)), failed: false });

export const useRecall = create<RecallState>()((set, get) => {
  function commit(cards: RecallCard[]) {
    if (cards === get().cards) return true;
    try {
      localStorage.setItem(storageKey, JSON.stringify(cards));
    } catch {
      set({ failed: true });
      return false;
    }
    set(snapshot(cards));
    return true;
  }
  return {
    ...snapshot(read()),
    setCard: (source, card) => commit(changeCard(get().cards, source, card)),
    forget: (workspaces, sessionId) => {
      const removed = new Set(workspaces);
      const cards = get().cards;
      const keep = cards.filter(card => !removed.has(card.workspaceId) || (sessionId != null && card.sessionId !== sessionId));
      if (keep.length !== cards.length) commit(keep);
    },
  };
});

function sync(event: StorageEvent) {
  if (event.key === storageKey || event.key === null) useRecall.setState(snapshot(read()));
}
window.addEventListener('storage', sync);
if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('storage', sync));
