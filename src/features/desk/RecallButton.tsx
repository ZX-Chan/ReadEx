import { useState } from 'react';
import { CheckCheck, Layers } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { recallKey, resetCard, type RecallSource } from './recall';
import { useReadingDesk } from './useReadingDesk';
import { useRecall } from './useRecall';

export function RecallButton({ source }: { source: RecallSource }) {
  const l = useLocaleText();
  const id = recallKey(source);
  const saved = useRecall(state => state.ids.has(id));
  const [error, setError] = useState(false);
  const label = saved ? l('移出回想卡', 'Remove from recall cards') : l('加入回想卡', 'Add to recall cards');
  const hint = l('阅读清单 → 回想卡', 'Reading list → Recall cards');
  return (
    <button type="button" className="rx-recall-button" aria-label={label} aria-pressed={saved}
      title={error ? l('保存失败，请检查存储空间。', 'Could not save. Check storage.') : label + ' · ' + hint}
      onClick={() => {
        const { cards, setCard } = useRecall.getState();
        const previous = cards.find(item => recallKey(item) === id) ?? null;
        const next = previous ? null : resetCard(source, Date.now());
        const ok = setCard(source, next);
        setError(!ok);
        if (!ok) return;
        const savedCards = useRecall.getState().cards;
        useReadingDesk.setState({ feedback: {
          tab: 'recall', item: id, removed: previous !== null,
          undo: () => useRecall.getState().cards === savedCards && setCard(source, previous),
        } });
      }}>
      {saved ? <CheckCheck size={15} /> : <Layers size={14} />}
      <span className={error ? 'text-[var(--pq-danger)]' : 'sr-only'} role="status">
        {error ? l('未保存', 'Not saved') : saved ? hint : ''}
      </span>
    </button>
  );
}
