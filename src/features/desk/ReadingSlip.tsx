import { useRef, useState } from 'react';
import { ArrowUpRight, BookmarkCheck, BookmarkPlus, Check, CornerUpLeft, Trash2, X } from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { useLocaleText } from '../../i18n/uiLanguage';
import { LIBRARY_PREFIX, SLIP_LIMIT, type ReadingSlip } from './readingDesk';
import { saveWithFeedback } from './DeskFeedback';
import { useReadingDesk } from './useReadingDesk';
import './readingDesk.css';

export function usePaperSlip(paperId: string | undefined) {
  return useReadingDesk(state => paperId ? state.slips.find(item => item.workspaceId === LIBRARY_PREFIX + paperId) : undefined);
}

interface SlipProps {
  workspaceId: string;
  page: number;
  title: string;
  onJump: (page: number) => void;
}

export function SlipButton(props: SlipProps) {
  const l = useLocaleText();
  const anchor = useRef<HTMLButtonElement>(null);
  const [editingPage, setEditingPage] = useState<number | null>(null);
  const saved = useReadingDesk(state => state.slips.find(item => item.workspaceId === props.workspaceId));
  const label = l('续读便签', 'Reading reminder');
  const detail = saved ? l('第 ' + saved.page + ' 页', 'Page ' + saved.page) + (saved.thought ? ' · ' + saved.thought : '')
    : l('留句话给下次阅读的自己', 'Leave a thought for next time');
  return (
    <>
      <button type="button" ref={anchor} data-slip-trigger className="pq-button rx-slip-button h-7 px-2 text-pq-sm"
        title={label + ' · ' + detail} aria-label={label + ' · ' + detail} data-saved={!!saved}
        aria-haspopup="dialog" aria-expanded={editingPage !== null} onClick={() => setEditingPage(props.page)}>
        {saved ? <BookmarkCheck size={15} /> : <BookmarkPlus size={15} />}
        <span>{saved ? 'p.' + saved.page : l('便签', 'Reminder')}</span>
      </button>
      {editingPage != null && (
        <LocalDialog label={label} anchor={anchor} className="rx-desk-dialog rx-slip-dialog" onDismiss={() => setEditingPage(null)}>
          <SlipEditor {...props} page={editingPage} saved={saved} close={() => setEditingPage(null)} />
        </LocalDialog>
      )}
    </>
  );
}

export function SlipEditor({ page, workspaceId, title, onJump, saved, close, suggested, onSaved }: SlipProps & {
  saved?: ReadingSlip; close: () => void;
  suggested?: string; onSaved?: () => void;
}) {
  const l = useLocaleText();
  const [draft, setDraft] = useState(suggested ?? saved?.thought ?? '');
  const [target, setTarget] = useState(suggested ? page : saved?.page ?? page);
  const [failed, setFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const commit = () => {
    const ok = saveWithFeedback({ kind: 'write', slip: { workspaceId, label: title, thought: draft, page: target, updatedAt: Date.now() } });
    if (ok) { onSaved?.(); close(); }
    else setFailed(true);
  };
  return (
    <div className="rx-slip-form">
      <div className="rx-desk-title">
        <h2>{l('续读便签', 'Reading reminder')}</h2>
        <button type="button" className="pq-icon-button h-7 w-7" onClick={close} aria-label={l('关闭', 'Close')}><X size={15} /></button>
      </div>
      <div className="rx-slip-target">
        {saved && saved.page !== page ? (
          <div role="group" aria-label={l('标记位置', 'Page to mark')}>
            <button type="button" aria-pressed={target === saved.page} onClick={() => setTarget(saved.page)}>
              {l('原来 · 第 ' + saved.page + ' 页', 'Saved · p. ' + saved.page)}
            </button>
            <button type="button" aria-pressed={target === page} onClick={() => setTarget(page)}>
              {l('当前 · 第 ' + page + ' 页', 'Current · p. ' + page)}
            </button>
          </div>
        ) : <span>{l('第 ' + page + ' 页', 'Page ' + page)}</span>}
        {saved && <button type="button" className="rx-slip-back" onClick={() => { close(); onJump(saved.page); }}>
          <CornerUpLeft size={14} />{l('回到标记', 'Go to mark')}
        </button>}
      </div>
      {suggested && saved && <p className="break-words text-pq-sm text-[var(--pq-text-muted)]">
        {l('保存后会替换原便签', 'Saving replaces the previous reminder')} · {saved.thought || 'p.' + saved.page}
      </p>}
      <textarea data-slip-draft data-dialog-focus rows={3} maxLength={SLIP_LIMIT} value={draft}
        aria-label={l('下次接着想', 'For next time')}
        onKeyDown={event => {
          if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            commit();
          }
        }}
        onChange={event => { setDraft(event.target.value); setDeleting(false); }}
        placeholder={l('下次接着想什么？比如「图 3 的基线公平吗？」也可以只记页码。', 'What would you like to revisit? Leave blank to mark only the page.')}
      />
      <div className="rx-slip-status">
        <span>{l('只存在本机', 'Only on this device')}</span>
        <span>{draft.length} / {SLIP_LIMIT}</span>
      </div>
      {failed && <p role="alert">{l('写入失败，便签还没保存。请检查本机存储空间。', 'Could not save. Check the available storage on this device.')}</p>}
      <div className="rx-slip-actions">
        {saved && !suggested && <button type="button" className="rx-remove-slip" onClick={() => {
          if (!deleting) return setDeleting(true);
          if (saveWithFeedback({ kind: 'erase', workspaceId })) close();
          else setFailed(true);
        }}><Trash2 size={14} />{deleting ? l('确认移除', 'Confirm removal') : l('移除', 'Remove')}</button>}
        <button type="button" data-slip-save className="rx-desk-action" onClick={commit} title="Ctrl + Enter">
          <Check size={15} />{l('记在第 ' + target + ' 页', 'Save at p. ' + target)}
        </button>
      </div>
    </div>
  );
}

export function LibrarySlip({ paperId, onOpen }: { paperId: string; onOpen: (page: number) => void }) {
  const l = useLocaleText();
  const saved = usePaperSlip(paperId);
  if (!saved) return null;
  return (
    <button type="button" className="rx-library-slip" onClick={() => onOpen(saved.page)} title={saved.thought}>
      <span><BookmarkCheck size={14} />{l('续读便签', 'Reminder')} · {l('第 ' + saved.page + ' 页', 'p. ' + saved.page)}<ArrowUpRight size={14} /></span>
      {saved.thought && <strong>{saved.thought}</strong>}
    </button>
  );
}
