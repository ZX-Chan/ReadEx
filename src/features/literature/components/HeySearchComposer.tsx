import { useEffect, useId, useState, type RefObject } from 'react';
import { ArrowUp, ArrowUpRight, BookOpenText } from 'lucide-react';
import { useLocaleText } from '../../../i18n/uiLanguage';
import type { LiteraturePaper } from '../../../types/library';

interface Props {
  inputRef: RefObject<HTMLInputElement>;
  value: string;
  onChange: (input: string) => void;
  busy: boolean;
  followUp: boolean;
  match: (input: string) => Promise<LiteraturePaper[]>;
  onChoose: (paper: LiteraturePaper) => void;
  onSend: () => void;
}

/** Typing performs a local, debounced lookup. Enter still asks Buddy unless
 * the user explicitly highlights a local result with the arrow keys. */
export function HeySearchComposer({ inputRef, value, onChange, busy, followUp, match, onChoose, onSend }: Props) {
  const l = useLocaleText();
  const id = useId();
  const [active, setActive] = useState(-1);
  const [composing, setComposing] = useState(false);
  const [result, setResult] = useState<{ query: string; items: LiteraturePaper[] }>();
  const query = busy || followUp || composing ? '' : value.trim();
  const items = query && query === result?.query ? result.items : [];
  const choose = active >= 0 && active < items.length;

  useEffect(() => {
    setActive(-1);
    if (query.length < 2) return;
    let current = true;
    const timer = window.setTimeout(() => {
      void match(query).then(papers => {
        if (current) setResult({ query, items: papers });
      }).catch(() => {
        if (current) setResult(undefined);
      });
    }, 140);
    return () => { current = false; window.clearTimeout(timer); };
  }, [query, match]);

  const ask = l('问 Buddy', 'Ask Buddy');
  const local = l('本地匹配', 'Local matches');
  return (
    <form className="shrink-0 border-t border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-3 py-2"
      onSubmit={event => {
        event.preventDefault();
        if (busy || !value.trim() || composing) return;
        if (choose) onChoose(items[active]);
        else onSend();
      }}>
      {items.length > 0 && (
        <div className="pb-2">
          <div className="mb-1 flex items-center justify-between px-1 text-pq-xs text-[var(--pq-text-muted)]">
            <span>{local}</span>
            <span>{choose ? l('Enter 打开 · Esc 取消选择', 'Enter to open · Esc to deselect')
              : l('↓ 选择 · 直接打开不调用模型', '↓ to choose · Open without AI')}</span>
          </div>
          <div role="listbox" id={id} aria-label={local}>
            {items.map((paper, i) => {
              const byline = [paper.authors?.[0]?.name, paper.year, paper.publication].filter(Boolean).join(' · ');
              return (
                <button key={paper.id} id={id + '-' + i} type="button" data-hey-local
                  role="option" aria-selected={i === active} tabIndex={-1} title={paper.title}
                  onClick={() => onChoose(paper)}
                  className="flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2 py-1.5 text-left text-pq-base hover:bg-[var(--pq-hover)] aria-selected:bg-[var(--pq-accent-bg)] aria-selected:text-[var(--pq-accent)]">
                  <BookOpenText size={14} className="shrink-0 text-[var(--pq-accent)]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{paper.title}</span>
                    {byline && <span className="block truncate text-pq-xs text-[var(--pq-text-muted)]">{byline}</span>}
                  </span>
                  <ArrowUpRight size={14} className="shrink-0 text-[var(--pq-text-muted)]" />
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="relative">
        <input ref={inputRef} type="text" role="combobox" autoComplete="off" aria-autocomplete="list"
          aria-label={l('找文线索', 'Paper search clues')} aria-expanded={!!items.length}
          aria-controls={items.length ? id : undefined} aria-activedescendant={choose ? id + '-' + active : undefined}
          onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing || event.keyCode === 229) return;
            if (event.key === 'Enter' && event.repeat) { event.preventDefault(); return; }
            if (!items.length || event.ctrlKey || event.metaKey || event.altKey) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setActive(i => event.key === 'ArrowDown' ? Math.min(i + 1, items.length - 1) : Math.max(-1, i - 1));
            } else if (event.key === 'Escape' && choose) {
              event.preventDefault();
              event.stopPropagation();
              setActive(-1);
            }
          }}
          value={value} onChange={event => { setActive(-1); onChange(event.target.value); }} disabled={busy}
          placeholder={followUp ? l('继续补充线索，Enter 发送…', 'Add a clue, press Enter…')
            : l('输入线索，Enter 询问 Buddy…', 'Type a clue, press Enter to ask Buddy…')}
          className="h-8 w-full rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] pl-2.5 pr-9 text-pq-base text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)] focus:border-[var(--pq-accent)] disabled:opacity-60" />
        {!!value.trim() && !busy && (
          <button type="button" aria-label={ask} title={ask} disabled={composing} onClick={onSend}
            className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)] hover:opacity-90">
            <ArrowUp size={15} />
          </button>
        )}
      </div>
    </form>
  );
}
