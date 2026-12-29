import clsx from 'clsx';
import { Search, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Modal, topModal } from '../../components/ui/Modal';
import { registerInstallSave } from '../../services/pendingWrites';
import { useSyncEditor } from './readerPreferencesSyncSection';
import { findPreferences } from './preferenceSearch';
import './preferences.css';

import { useTabMarker } from '../../hooks/usePanelMotion';
import { useWheelScrollDelegate } from '../../hooks/useWheelScrollDelegate';
import { pickLocaleText, type PreferencesSectionKey } from './readerShared';
import {
  buildReaderPreferencesSections,
  ReaderPreferencesContent,
} from './readerPreferencesContent';
import type { ReaderPreferencesWindowProps } from './readerPreferencesTypes';

export type { ReaderPreferencesWindowProps } from './readerPreferencesTypes';

function normalizeSection(section: PreferencesSectionKey | undefined): PreferencesSectionKey {
  if (section === 'embedding') return 'models';
  if (section === 'reading') return 'translation';
  if (section === 'backup') return 'sync';
  if (!section || section === 'mineru') return 'general';
  return section;
}

export default function ReaderPreferencesWindow({
  open,
  onClose,
  preferredSection,
  settings,
  translatedCount = 0,
  ...contentProps
}: ReaderPreferencesWindowProps) {
  const l = <T,>(zh: T, en: T) => pickLocaleText(settings.uiLanguage, zh, en);
  const sections = buildReaderPreferencesSections(l);
  const [selected, setSelected] = useState<PreferencesSectionKey>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [resultIndex, setResultIndex] = useState(0);
  const results = useMemo(() => findPreferences(searchQuery), [searchQuery]);
  const searching = Boolean(searchQuery.trim());
  const hit = results[resultIndex] ?? results[0];
  const activeSection = hit?.section ?? selected;
  const target = hit?.target;
  const syncVisible = open && activeSection === 'sync' && (!searching || !!hit);
  const syncEditor = useSyncEditor(syncVisible, l);
  const sidebarRef = useRef<HTMLElement | null>(null);
  useTabMarker(sidebarRef, open ? (searching ? target ?? null : activeSection) : null);
  const contentRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const handleSidebarWheelCapture = useWheelScrollDelegate({ rootRef: sidebarRef });
  const handleContentWheelCapture = useWheelScrollDelegate({ rootRef: contentRef });
  const viewRef = useRef<HTMLDivElement | null>(null);
  const search = (value: string) => {
    setResultIndex(0);
    setSearchQuery(value);
    if (!value && hit) setSelected(hit.section);
  };

  useLayoutEffect(() => {
    if (!open) return;
    setSearchQuery('');
    setResultIndex(0);
    if (preferredSection) setSelected(normalizeSection(preferredSection));
  }, [open, preferredSection]);

  useLayoutEffect(() => {
    if (!open) return;
    const view = viewRef.current;
    const item = target ? view?.querySelector<HTMLElement>('#' + target) : null;
    const highlighted = item?.closest<HTMLElement>('[data-pref-row]') ?? item;
    if (view) view.scrollTop = 0;
    if (item instanceof HTMLDetailsElement) item.open = true;
    highlighted?.setAttribute('data-pref-match', '');
    const frame = requestAnimationFrame(() => {
      sidebarRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
      if (!highlighted || !view) return;
      const top = highlighted.getBoundingClientRect().top - view.getBoundingClientRect().top;
      if (top >= 0 && top + highlighted.clientHeight <= view.clientHeight) return;
      const margin = Math.min(76, Math.max(16, (view.clientHeight - highlighted.clientHeight) / 3));
      view.scrollTop += top - margin;
    });
    return () => {
      cancelAnimationFrame(frame);
      highlighted?.removeAttribute('data-pref-match');
    };
  }, [open, activeSection, target, searching]);

  const returnToConnection = () => {
    setSearchQuery('');
    setSelected('sync');
    setResultIndex(0);
    requestAnimationFrame(() => {
      const view = viewRef.current;
      const error = view?.querySelector<HTMLElement>('[data-sync-save-error]');
      const target = error ?? view?.querySelector<HTMLElement>('#pref-gh-sync-repo');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'center' });
    });
  };

  const saveConnection = async () => {
    if (syncEditor.saving) return false;
    if (!syncEditor.dirty || await syncEditor.persistForm()) return true;
    returnToConnection();
    return false;
  };

  const closePreferences = async () => {
    if (await saveConnection()) onClose();
  };

  useEffect(() => {
    if (open && (syncEditor.dirty || syncEditor.saving)) return registerInstallSave(saveConnection);
  }, [open, syncEditor]);

  useEffect(() => {
    if (!open) return;
    const keyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.defaultPrevented) return;
      const top = topModal();
      if (!top?.classList.contains('paperquay-settings') || document.querySelector('dialog[open]')) return;
      const find = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f';
      if (!find && event.key !== 'Escape') return;
      if (!find && event.target instanceof Element && event.target.closest('[aria-expanded="true"][role="combobox"]')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const input = searchInputRef.current;
      if (find) {
        input?.focus();
        input?.select();
      } else if (searchQuery) {
        search('');
        input?.focus();
      } else void closePreferences();
    };
    window.addEventListener('keydown', keyDown, true);
    return () => window.removeEventListener('keydown', keyDown, true);
  }, [open, onClose, searchQuery, hit, syncEditor]);

  const focusResult = () => {
    const element = target ? viewRef.current?.querySelector<HTMLElement>('#' + target) : null;
    if (!element) return;
    const selector = 'input:not(:disabled), select:not(:disabled), textarea, button:not(:disabled), summary';
    const control = element.matches(selector) ? element : element.querySelector<HTMLElement>(selector);
    control?.focus();
  };

  if (!open) return null;
  const current = sections.find(section => section.key === activeSection);
  const groups: { label: string; keys: PreferencesSectionKey[] }[] = [
    { label: l('使用偏好', 'Preferences'), keys: ['general', 'translation'] },
    { label: l('人工智能', 'AI'), keys: ['summaryQa', 'models'] },
    { label: l('数据与系统', 'Data & system'), keys: ['library', 'sync', 'updates'] },
  ];
  return (
    <Modal open={open} layer="settings" ariaLabel={l('设置', 'Settings')}
      onClose={closePreferences} closeOnEscape={false}
      panelClassName="paperquay-settings relative flex h-[min(720px,calc(100vh-32px))] max-w-[980px] flex-col">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-[var(--pq-border)] bg-[var(--pq-sidebar)] px-3.5">
        <h1 className="shrink-0 text-pq-base font-semibold text-[var(--pq-text)] md:w-44">{l('设置', 'Settings')}</h1>
        <div className="flex h-8 min-w-0 max-w-[460px] flex-1 items-center gap-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-pq-sm text-[var(--pq-text-muted)] focus-within:border-[var(--pq-accent)]">
          <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
          <input ref={searchInputRef} value={searchQuery} onChange={event => search(event.target.value)}
            aria-label={l('搜索设置项', 'Search settings')} aria-keyshortcuts="Control+F Meta+F"
            onKeyDown={event => {
              if (event.nativeEvent.isComposing || !hit) return;
              if (event.key === 'Enter') { event.preventDefault(); focusResult(); }
              else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                setResultIndex((resultIndex + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
              }
            }}
            placeholder={l('搜索设置', 'Search settings')}
            className="min-w-0 flex-1 bg-transparent text-pq-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]" />
          {searchQuery ? (
            <>
              <span className="tabular-nums" role="status">{results.length ? (resultIndex + 1) + '/' + results.length : '0'}</span>
              <button type="button" aria-label={l('清空搜索', 'Clear search')} onClick={() => { search(''); searchInputRef.current?.focus(); }}><X size={14} /></button>
            </>
          ) : <kbd className="hidden font-sans text-pq-xs text-[var(--pq-text-faint)] sm:inline">Ctrl F</kbd>}
        </div>
        {syncEditor.dirty && !syncVisible && (
          <button type="button" onClick={returnToConnection} className="shrink-0 text-pq-sm text-[var(--pq-accent)] hover:underline">
            {l('同步连接待保存', 'Unsaved connection')}
          </button>
        )}
        <button type="button" onClick={closePreferences} disabled={syncEditor.saving} className="pq-icon-button ml-auto h-7 w-7 shrink-0"
          title={l('关闭 (Esc)', 'Close (Esc)')} aria-label={l('关闭', 'Close')}>
          <X className="h-4 w-4" strokeWidth={1.8} />
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside ref={sidebarRef} onWheelCapture={handleSidebarWheelCapture} className="rx-prefs-nav" aria-label={l('设置分类', 'Settings sections')}>
          {searching ? results.map((result, i) => {
            const section = sections.find(s => s.key === result.section);
            return (
              <button key={result.target} type="button" aria-current={hit === result} onClick={() => setResultIndex(i)}>
                {section?.icon}
                <span className="min-w-0">
                  <span className="block truncate">{l(result.zh, result.en)}</span>
                  <span className="hidden truncate text-pq-xs text-[var(--pq-text-muted)] md:block">{section?.title}</span>
                </span>
              </button>
            );
          }) : groups.map(group => (
            <div key={group.label}>
              <div className="hidden px-2 pb-1 text-pq-xs font-semibold tracking-[0.04em] text-[var(--pq-text-faint)] md:block">{group.label}</div>
              {group.keys.map(key => {
                const section = sections.find(s => s.key === key);
                if (!section) return null;
                return (
                  <button key={key} type="button" aria-current={activeSection === key} onClick={() => setSelected(key)}>
                    {section.icon}<span>{section.title}</span>
                  </button>
                );
              })}
            </div>
          ))}
          {searching && !hit && <button type="button" onClick={() => { search(''); searchInputRef.current?.focus(); }}>{l('显示全部设置', 'All settings')}</button>}
        </aside>
        <section ref={contentRef} onWheelCapture={handleContentWheelCapture}
          className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--pq-surface-1)]">
          <div ref={viewRef} data-wheel-scroll-target className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-5 pb-10 sm:px-7">
            <div className="mx-auto max-w-[680px]">
              {searching && !hit ? (
                <div role="status" className="mx-auto mt-12 max-w-sm text-center">
                  <h2 className="text-pq-md font-semibold">{l('没有找到匹配的设置', 'No matching settings')}</h2>
                  <p className="mt-2 text-pq-base text-[var(--pq-text-muted)]">{l('换个关键词试试，或按 Esc 返回。', 'Try another term or press Esc to return.')}</p>
                </div>
              ) : (
                <>
                  <h2 key={activeSection} className="rx-section-title mb-4 text-pq-md font-semibold tracking-tight text-[var(--pq-text)]">{current?.title}</h2>
                  <ReaderPreferencesContent activeSection={activeSection} syncEditor={syncEditor} l={l} settings={settings} {...contentProps} />
                </>
              )}
            </div>
          </div>
        </section>
      </div>
    </Modal>
  );
}
