import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BuddyIndex } from './buddyIndex';
import type { ReadingPosition } from './buddyContext';
import {
  findQuestionClues, parseReadingQuestions, questionStorageKey,
  type QuestionClue, type QuestionQuote, type ReadingQuestion,
} from './buddyQuestions';

interface Entry {
  key: string;
  source?: QuestionQuote;
  clue?: QuestionClue;
}

export interface QuestionControls {
  pending: number;
  total: number;
  suggestion?: string;
  open: (quote?: QuestionQuote) => void;
  showClue: () => void;
  dismiss: () => void;
}

export function useReadingQuestions(
  workspaceId: string, active: boolean, index: BuddyIndex | undefined, position?: ReadingPosition,
) {
  const key = questionStorageKey(workspaceId);
  const [snapshot, setSnapshot] = useState<{ key: string; raw: string | null }>();
  const [entry, setEntry] = useState<Entry>();
  const [hidden, setHidden] = useState('');
  useEffect(() => {
    if (!active) return;
    const read = (event?: Event) => {
      if (event instanceof StorageEvent && event.key && event.key !== key) return;
      try { setSnapshot({ key, raw: localStorage.getItem(key) }); }
      catch { setSnapshot({ key, raw: null }); }
    };
    read();
    window.addEventListener('storage', read);
    window.addEventListener('readex:questions-changed', read);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener('readex:questions-changed', read);
    };
  }, [key, active]);
  useEffect(() => {
    setEntry(undefined);
    setHidden('');
  }, [key]);
  const raw = snapshot?.key === key ? snapshot.raw : null;
  const items = useMemo(() => parseReadingQuestions(raw), [raw]);
  const clues = useMemo(() => active && position && items.length
    ? findQuestionClues(items, index, position) : [], [active, items, index, position]);
  useEffect(() => { setHidden(''); }, [position?.page]);
  const cue = clues.find(item => item.id + '-' + item.quote.page !== hidden);
  const controls = useMemo<QuestionControls>(() => ({
    pending: items.filter(item => !item.solved).length, total: items.length,
    suggestion: cue && items.find(item => item.id === cue.id)?.question,
    open: source => setEntry({ key, source }),
    showClue: () => setEntry({ key, clue: cue }),
    dismiss: () => { if (cue) setHidden(cue.id + '-' + cue.quote.page); },
  }), [items, cue, key]);

  const save = useCallback((next: ReadingQuestion[]) => {
    try {
      // An old dialog must not overwrite a newer list in another view.
      if (localStorage.getItem(key) !== raw) return false;
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      window.dispatchEvent(new Event('readex:questions-changed'));
      return true;
    } catch {
      return false;
    }
  }, [key, raw]);

  return {
    items, controls, save,
    entry: active && entry?.key === key ? entry : undefined,
    close: () => setEntry(undefined),
  };
}
