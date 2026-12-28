import { useEffect, useState } from 'react';
import { Check, Undo2, X } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { DeskChange } from './readingDesk';
import { useReadingDesk, type DeskFeedback } from './useReadingDesk';

type DirectChange = Extract<DeskChange, { kind: 'write' | 'erase' | 'enqueue' | 'dequeue' }>;

// The list dialog offers its own persistent Undo. Outside the dialog, keep
// just the inverse of the last edit and never replace an older snapshot.
export function saveWithFeedback(change: DirectChange) {
  const { queue, slips, save } = useReadingDesk.getState();
  if (!save(change)) return false;
  let feedback: DeskFeedback;
  if (change.kind === 'enqueue') {
    const previous = new Set(queue);
    const ids = useReadingDesk.getState().queue.filter(id => !previous.has(id));
    if (!ids.length) return true;
    feedback = { tab: 'queue', removed: false, count: ids.length, undo: () => save({ kind: 'dequeueMany', ids }) };
  } else if (change.kind === 'dequeue') {
    const at = queue.indexOf(change.id);
    if (at < 0) return true;
    feedback = { tab: 'queue', removed: true, undo: () => save({ kind: 'insert', id: change.id, at }) };
  } else {
    const workspaceId = change.kind === 'write' ? change.slip.workspaceId : change.workspaceId;
    const previous = slips.find(item => item.workspaceId === workspaceId);
    feedback = {
      tab: 'slips', removed: change.kind === 'erase',
      undo: () => save(previous ? { kind: 'write', slip: previous } : { kind: 'erase', workspaceId }),
    };
  }
  useReadingDesk.setState({ feedback });
  return true;
}

const clearFeedback = () => useReadingDesk.setState({ feedback: undefined });

export function DeskFeedbackToast() {
  const l = useLocaleText();
  const action = useReadingDesk(state => state.feedback);
  const [held, setHeld] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    if (!action) setHeld(false);
  }, [action]);
  useEffect(() => {
    if (!action || held) return;
    const timer = window.setTimeout(clearFeedback, 5000);
    return () => window.clearTimeout(timer);
  }, [action, held]);
  if (!action) return null;
  const { tab, count = 1, removed, undo, item } = action;
  const text = tab === 'recall'
    ? removed ? l('已移出回想卡', 'Card removed') : l('已加入回想卡', 'Recall card saved')
    : tab === 'slips'
      ? removed ? l('已移除便签', 'Reminder removed') : l('已记下续读位置', 'Reading reminder saved')
      : removed ? l('已移出稍后读', 'Removed from list')
        : count > 1 ? l(count + ' 篇已加入稍后读', count + ' papers added to list') : l('已加入稍后读', 'Added to reading list');
  return (
    <div className="rx-desk-feedback" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
      <span role="status"><Check size={15} />{failed ? l('未能撤销，请打开清单查看', 'Could not undo. Check your list.') : text}</span>
      <button type="button" data-desk-view onClick={() => useReadingDesk.getState().open(tab, item)}>
        {l('查看', 'View')}
      </button>
      {!failed && <button type="button" data-desk-undo onClick={() => undo() ? clearFeedback() : setFailed(true)}>
        <Undo2 size={13} />{l('撤销', 'Undo')}
      </button>}
      <button type="button" onClick={clearFeedback} aria-label={l('收起提示', 'Dismiss')}><X size={14} /></button>
    </div>
  );
}
