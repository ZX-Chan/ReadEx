import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Check, Copy, MessageSquarePlus, Palette, Search, X } from 'lucide-react';
import { PENS, penName, readPenNames } from './selectionPens';
import { PenLegend, PenSwatch } from './PenLegend';
import { PaperSheet } from './PaperSheet';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import type { DocumentChatAttachment } from '../../types/reader';
import { clipMatches, copyHighlights, countPens, pendingQuotes, type HighlightClip } from './highlightClips';

export interface PickerView {
  ids: string[];
  query: string;
  pen: string;
  pickedOnly: boolean;
}

interface HighlightPickerProps {
  title: string;
  clips: HighlightClip[];
  draft: DocumentChatAttachment[];
  busy: boolean;
  initial?: PickerView;
  onInspect: (item: HighlightClip, selection: PickerView) => void;
  onApply: (items: DocumentChatAttachment[]) => void;
  onClose: () => void;
}

export function HighlightPicker({ title, clips, draft, busy, initial, onInspect, onApply, onClose }: HighlightPickerProps) {
  const english = useAppLocale() === 'en-US';
  const l = useLocaleText();
  const [ids, setIds] = useState(() => new Set(initial?.ids));
  const [query, setQuery] = useState(initial?.query ?? '');
  const [only, setPickedOnly] = useState(initial?.pickedOnly ?? false);
  const [copied, setCopied] = useState<'yes' | 'failed'>();
  const [names, setNames] = useState(readPenNames);
  const [editing, setEditing] = useState(false);
  const [filter, setPen] = useState(initial?.pen ?? '');
  const chosen = useMemo(() => clips.filter(c => ids.has(c.id)), [clips, ids]);
  const pickedOnly = only && chosen.length > 0;
  const pool = pickedOnly ? chosen : clips;
  const counts = useMemo(() => countPens(pool), [pool]);
  const inks = Array.from(counts.keys()).sort((a, b) =>
    PENS.findIndex(p => p.key === a) - PENS.findIndex(p => p.key === b));
  const pen = counts.has(filter) ? filter : '';
  const visible = useMemo(() => pool.filter(c => clipMatches(c, query, pen)), [pool, query, pen]);
  const { additions, tokens } = useMemo(() => pendingQuotes(chosen, draft, english), [chosen, draft, english]);
  const label = l('挑选高亮', 'Pick highlights');
  const clear = () => { setIds(new Set()); setPickedOnly(false); setCopied(undefined); };
  const toggle = (clip: HighlightClip) => {
    setCopied(undefined);
    const next = new Set(ids);
    if (ids.has(clip.id)) next.delete(clip.id);
    else next.add(clip.id);
    setIds(next);
    if (!next.size) setPickedOnly(false);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyHighlights(chosen, title, english));
      setCopied('yes');
    } catch { setCopied('failed'); }
  };
  const canAttach = additions.length > 0 && !busy;
  return (
    <PaperSheet label={label} title={title} count={clips.length} className="rx-highlight-picker" onClose={onClose}>
      <div className="rx-clip-controls">
        <label>
          <Search size={15} />
          <input data-dialog-focus value={query} onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Escape' && (query || pen)) {
                e.preventDefault();
                if (query) setQuery('');
                else setPen('');
              }
              if (e.key === 'Enter' && visible.length === 1) { e.preventDefault(); toggle(visible[0]); }
            }}
            aria-label={l('查找高亮和下划线', 'Find highlights and underlines')}
            placeholder={l('搜索原句或页码，如 p.3', 'Find text or a page, e.g. p.3')} />
          {query && <button type="button" onClick={() => setQuery('')} aria-label={l('清空搜索', 'Clear search')}><X size={14} /></button>}
        </label>
        <button type="button" data-picked-only disabled={!chosen.length}
          aria-pressed={pickedOnly} onClick={() => { setPickedOnly(!pickedOnly); setQuery(''); setPen(''); }}>
          {l('已选', 'Selected')} {chosen.length}
        </button>
        {chosen.length > 0 && <button type="button" onClick={clear}>{l('清空', 'Clear')}</button>}
      </div>
      <div className="rx-pen-filter" role="group" aria-label={l('按标记筛选', 'Filter by pen')}>
        <button type="button" data-pen-filter="all" onClick={() => setPen('')} aria-pressed={!pen}>
          {l('全部', 'All')} <span>{clips.length}</span>
        </button>
        {inks.map(key => {
          const base = penName(key, english);
          const name = names[key] || base;
          const hint = names[key] ? base + ' · ' + name : base;
          return (
            <button key={key} type="button" data-pen-filter={key} aria-pressed={pen === key}
              onClick={() => setPen(pen === key ? '' : key)} title={hint} aria-label={hint + ' · ' + counts.get(key)}>
              <PenSwatch pen={key} /><strong>{name}</strong><span>{counts.get(key)}</span>
            </button>
          );
        })}
        <button type="button" data-pen-edit aria-haspopup="dialog" onClick={() => setEditing(true)}
          title={l('给荧光笔起名', 'Name your pens')} aria-label={l('给荧光笔起名', 'Name your pens')}>
          <Palette size={15} /><span>{l('起名', 'Name pens')}</span>
        </button>
      </div>
      <div className="rx-clip-results" data-wheel-scroll-target
        style={{ maxHeight: Math.max(10, clips.slice(0, 6).reduce((em, c) =>
          em + 4 + 2 * Math.ceil(c.text.length / 68), 0)) + 'em' }}>
        {visible.map(clip => (
          <div key={clip.id} className="rx-clip-row">
            <label>
              <input type="checkbox" checked={ids.has(clip.id)} onChange={() => toggle(clip)} data-mark-page={clip.page} />
              <span>
                <span className="rx-clip-meta">
                  {clip.pens.map(key => (
                    <span key={key} className="rx-pen-label" title={penName(key, english)}>
                      <PenSwatch pen={key} />{names[key] || penName(key, english)}
                    </span>
                  ))}
                  {clip.partial && <small>{clip.partial === 'possible' ? l('旧摘录，可能不完整', 'May be incomplete')
                    : l('长选区，仅保留开头', 'Beginning of a long selection')}</small>}
                </span>
                <span className="rx-clip-text" dir="auto">{clip.text}</span>
              </span>
            </label>
            <button type="button" data-clip-jump={clip.page}
              onClick={() => onInspect(clip, { ids: [...ids], query, pen, pickedOnly })}
              title={l('回到原页，保留勾选', 'Go to source and keep selection')}>
              p.{clip.page} <ArrowUpRight size={13} />
            </button>
          </div>
        ))}
        {!visible.length && <p role="status">{l('这几条里没有找到匹配的原句。', 'No matching passages here.')}</p>}
      </div>
      <footer>
        <div aria-live="polite">
          <p>{tokens ? l('新增引文约 ', 'Added quotes ≈ ') + tokens.toLocaleString() + ' tokens'
            : chosen.length ? l('选中的原句已在草稿里', 'Already in the draft') : l('勾选一处或多处原文', 'Choose one or more passages')}
          {draft.length > 0 && ' · ' + l('保留已有附件 ' + draft.length + ' 个', 'Keeping existing attachments (' + draft.length + ')')}</p>
          <small>{copied === 'failed' ? l('复制失败，请重试', 'Could not copy. Please try again.')
            : l('本轮切到「仅附件」，不带历史和批注。', 'Switches to attachments only. Excludes history and margin notes.')}</small>
        </div>
        <div className="rx-clip-actions">
          <button type="button" disabled={!chosen.length} onClick={copy} data-copy-highlights>
            {copied === 'yes' ? <Check size={14} /> : <Copy size={14} />}
            {copied === 'yes' ? l('已复制', 'Copied') : l('带出处复制', 'Copy with pages')}
          </button>
          <button type="button" disabled={!canAttach} onClick={() => onApply(additions)} data-add-highlights>
            <MessageSquarePlus size={15} />{l('加入草稿', 'Add to draft')}
          </button>
        </div>
      </footer>
      {editing && createPortal(<PenLegend names={names} onClose={() => setEditing(false)}
        onSaved={value => { setNames(value); setEditing(false); }} />, document.body)}
    </PaperSheet>
  );
}
