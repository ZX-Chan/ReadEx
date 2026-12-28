import { useState } from 'react';
import { desktopErrorMessage } from '../../platform/electron/core';
import { ChevronRight, GitMerge } from 'lucide-react';
import type { GithubRemarkConflict } from '../../services/githubSync';
import type { ReaderPreferencesLocalizer } from './readerPreferencesTypes';

type Props = {
  l: ReaderPreferencesLocalizer;
  disabled: boolean;
  repository: string;
  onSave: (item: GithubRemarkConflict, text: string) => Promise<void>;
};

const action = 'pq-button min-h-7 rounded-[var(--pq-radius-sm)] px-2 text-pq-sm disabled:opacity-50';

type MergeDraft = { text: string; revision: string };
const unsaved = new Map<string, MergeDraft | null>();

// This scratch text stays on this device, outside paper history and the sync payload.
function readDraft(key: string): MergeDraft | null {
  if (unsaved.has(key)) return unsaved.get(key) ?? null;
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null');
    return typeof value?.text === 'string' && typeof value.revision === 'string' ? value : null;
  } catch { return null; }
}

function saveDraft(key: string, draft: MergeDraft | null) {
  try {
    if (draft) localStorage.setItem(key, JSON.stringify(draft));
    else localStorage.removeItem(key);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, draft);
  }
}

function RemarkPair({ item, disabled, onSave, l, repository }: Props & { item: GithubRemarkConflict }) {
  const key = 'readex-remark-draft-v1:' + repository + ':' + item.paperId;
  const [draft, setText] = useState(() => readDraft(key));
  const setDraft = (value: MergeDraft | null) => {
    saveDraft(key, value);
    setText(value);
  };
  const [error, setError] = useState('');
  const changed = Boolean(draft && draft.revision !== item.revision);
  const select = (text: string) => {
    setDraft({ text, revision: item.revision });
    setError('');
  };
  const save = async () => {
    if (!draft || changed || disabled) return;
    setError('');
    try {
      await onSave(item, draft.text);
      saveDraft(key, null);
    } catch (reason) {
      setError(desktopErrorMessage(reason));
    }
  };
  const version = (label: string, text: string, time?: number) => (
    <div className="min-w-0 flex-1">
      <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-1 text-pq-sm font-medium">
        {label}
        {time ? <time className="text-pq-xs font-normal text-[var(--pq-text-muted)]">{new Date(time).toLocaleString()}</time> : null}
      </div>
      <p className="max-h-36 select-text overflow-auto whitespace-pre-wrap break-words leading-5">{text || l('（空白）', '(empty)')}</p>
    </div>
  );
  return (
    <details open={draft ? true : undefined} className="group/remark border-t border-[var(--pq-border-subtle)]">
      <summary className="flex cursor-pointer list-none items-center gap-1 py-2 font-medium">
        <ChevronRight className="h-3.5 w-3.5 shrink-0 group-open/remark:rotate-90" />
        <span className="break-words">{item.title || item.paperId}</span>
        {draft && <span className="ml-auto shrink-0 text-pq-xs text-[var(--pq-text-muted)]">
          {unsaved.has(key) ? l('草稿仅本次可用', 'Draft for this session') : l('本机草稿', 'Local draft')}
        </span>}
      </summary>
      <div className="space-y-2 pb-3">
        <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(205px,100%),1fr))' }}>
          {version(l('这台设备', 'This device'), item.local, item.localAt)}
          {version(l('云端', 'Remote'), item.remote, item.remoteAt)}
        </div>
        {item.previous.length > 0 && (
          <details className="text-[var(--pq-text-muted)]">
            <summary className="cursor-pointer">{l('其他版本', 'Previous versions')} · {item.previous.length}</summary>
            {item.previous.map((text, i) => (
              <div key={i} className="my-2 flex items-start gap-2">
                {version('#' + (i + 1), text)}
                <button type="button" disabled={disabled} className={action} onClick={() => select(text)}>{l('使用这版', 'Use this version')}</button>
              </div>
            ))}
          </details>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={disabled} className={action} onClick={() => select(item.local)}>{l('用本机版', 'Use local')}</button>
          <button type="button" disabled={disabled} className={action} onClick={() => select(item.remote)}>{l('用云端版', 'Use remote')}</button>
          <button type="button" disabled={disabled} className={action} onClick={() => select([...new Set([item.local, item.remote].filter(Boolean))].join('\n\n'))}>
            {l('合并两版', 'Combine both')}
          </button>
          {draft && <button type="button" className={action + ' ml-auto'} disabled={disabled}
            onClick={() => { setDraft(null); setError(''); }}>{l('放弃草稿', 'Discard draft')}</button>}
        </div>
        {draft && (
          <>
            <textarea aria-label={l('最终备注', 'Final remark')} rows={4} className="pq-input w-full resize-y px-2 py-1.5 leading-5"
              value={draft.text} disabled={disabled} onChange={event => setDraft({ ...draft, text: event.target.value })} />
            {changed && <p role="alert">{l('备注又有变化。已保留草稿，请对照后重新选择。', 'The versions changed. Your draft is here. Compare and choose again.')}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-pq-sm text-[var(--pq-text-muted)]">
                {draft.text.trim() ? l('保存后，下次同步会发送这版。', 'Your saved version will sync next time.') : l('保存将清空备注。', 'Saving will clear the remark.')}
              </span>
              {changed ? (
                <button type="button" disabled={disabled} className={action} onClick={() => select(draft.text)}>{l('继续用我的草稿', 'Keep my draft')}</button>
              ) : (
                <button type="button" disabled={disabled} onClick={() => void save()}
                  className="h-8 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-button-bg)] px-3 text-[var(--pq-accent-button-text)] disabled:opacity-50">
                  {l('保存备注', 'Save remark')}
                </button>
              )}
            </div>
          </>
        )}
        {error && <p role="alert" className="break-words text-[var(--pq-error)]">{error}</p>}
      </div>
    </details>
  );
}

export function SyncRemarkReview({ items, ...props }: Props & { items?: GithubRemarkConflict[] }) {
  if (!items?.length) return null;
  const { l } = props;
  return (
    <div data-remark-conflicts className="rounded-[var(--pq-radius-md)] border border-[var(--pq-accent-border-strong)] px-3 text-pq-base">
      <div className="flex items-center gap-1.5 pt-3 font-semibold text-[var(--pq-accent)]">
        <GitMerge className="h-4 w-4" />
        {l(`${items.length} 条备注需要核对`, `Review conflicting remarks (${items.length})`)}
      </div>
      <p className="mb-2 mt-1 text-pq-sm text-[var(--pq-text-muted)]">
        {l('两边都改过。两版都已保留，这些论文的记录暂停上传，其他内容照常同步。', 'Both versions are safe. Uploads for these papers are on hold. Other records still sync.')}
      </p>
      {items.map(item => <RemarkPair key={props.repository + ':' + item.paperId} item={item} {...props} />)}
    </div>
  );
}
