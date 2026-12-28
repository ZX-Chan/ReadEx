import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Copy, Search, X } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { PaperSheet } from './PaperSheet';
import type { BuddyIndex } from './buddyIndex';
import { paperAcronyms, type PaperAcronym } from './paperAcronyms';
import './paperAcronyms.css';

interface Props {
  index: BuddyIndex;
  title: string;
  onInspect: (row: PaperAcronym) => void;
  onClose: () => void;
}

export function AcronymSheet({ index, title, onInspect, onClose }: Props) {
  const l = useLocaleText();
  const rows = paperAcronyms(index);
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [alpha, setAlpha] = useState(false);
  const [copied, setCopied] = useState<'yes' | 'failed'>();
  const visible = useMemo(() => {
    const tokens = query.toLowerCase().trim().split(/\s+/);
    const matches = rows.filter(row => {
      const text = (row.short + ' ' + row.long + ' p.' + row.page).toLowerCase();
      return tokens.every(part => text.includes(part));
    });
    if (alpha) matches.sort((a, b) => a.short.localeCompare(b.short, 'en'));
    return matches;
  }, [rows, query, alpha]);
  const update = (text: string) => {
    if (results.current) results.current.scrollTop = 0;
    setQuery(text);
    setCopied(undefined);
  };
  const copy = async () => {
    try {
      const text = [title, ...visible.map(row => row.short + ' — ' + row.long + '  ·  p.' + row.page)].join('\n');
      await navigator.clipboard.writeText(text);
      setCopied('yes');
    } catch { setCopied('failed'); }
  };
  return (
    <PaperSheet label={l('本文缩写', 'Paper abbreviations')} count={rows.length}
      title={title} className="rx-acronyms" onClose={onClose}>
      <div className="rx-clip-controls">
        <label>
          <Search size={15} />
          <input data-dialog-focus ref={search} value={query} onChange={e => update(e.target.value)}
            aria-label={l('查缩写、全称或页码', 'Find abbreviation, name or page')}
            placeholder={l('查缩写、全称或页码', 'Find abbreviation, name or page')}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape' && query) { event.preventDefault(); update(''); }
              if (event.key === 'Enter' && visible.length === 1) onInspect(visible[0]);
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                results.current?.querySelector('button')?.focus();
              }
            }} />
          {query && <button type="button" aria-label={l('清空搜索', 'Clear search')}
            onClick={() => { update(''); search.current?.focus(); }}><X size={14} /></button>}
        </label>
        <button type="button" aria-pressed={alpha} title={l('按字母排序', 'Sort alphabetically')}
          onClick={() => { setAlpha(!alpha); update(query); }}>A–Z</button>
      </div>
      <div className="rx-clip-results" data-wheel-scroll-target ref={results}
        style={{ maxHeight: Math.min(29, Math.max(8, rows.length * 4)) + 'em' }}>
        {visible.map(row => (
          <button type="button" key={row.short + '/' + row.long} title={row.quote}
            data-acronym={row.short} onClick={() => onInspect(row)}
            onKeyDown={event => {
              const prev = event.key === 'ArrowUp';
              if (!prev && event.key !== 'ArrowDown') return;
              event.preventDefault();
              const next = prev ? event.currentTarget.previousElementSibling : event.currentTarget.nextElementSibling;
              if (next instanceof HTMLButtonElement) next.focus();
              else if (prev) search.current?.focus();
            }}>
            <b>{row.short}</b><span>{row.long}</span>
            <small>p.{row.page} <ArrowUpRight size={14} /></small>
          </button>
        ))}
        {!visible.length && <p role="status">{rows.length ? l('没有匹配的缩写。', 'No matching abbreviations.') :
          l('没有找到首字母对应的括号写法。选中原文点「溯源」，仍能查到它在哪几页出现。', 'No clear pairs in parentheses. Select a term in the PDF and use Trace to find mentions.')}</p>}
      </div>
      <footer>
        <small role="status">{copied === 'failed' ? l('复制失败，请重试', 'Could not copy. Please try again.')
          : l('按文中括号和首字母匹配，点一行回原页核对。', 'Matched by initials and parentheses. Select a row to verify.')}</small>
        <button type="button" data-copy-acronyms onClick={copy} disabled={!visible.length}>
          {copied === 'yes' ? <Check size={14} /> : <Copy size={14} />}
          {copied === 'yes' ? l('已复制', 'Copied') : l('复制', 'Copy') + ' ' + visible.length}
        </button>
      </footer>
    </PaperSheet>
  );
}
