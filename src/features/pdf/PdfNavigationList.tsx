import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Bookmark, BookmarkPlus, Check, ChevronRight, Highlighter, ListTree, MessageSquarePlus, PencilLine, Search, StickyNote, X,
} from 'lucide-react';
import { Fold, navigateBranch } from '../../components/Fold';
import { groupOutline, type OutlineNode } from '../../utils/folderTree';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { BuddySectionRange, PaperAnnotation } from '../../types/reader';
import { overlappingSections, sectionRanges } from '../reader/buddySections';
import type { BuddyIndex } from '../reader/buddyIndex';
import type { ReadingPosition } from '../reader/buddyContext';
import {
  activeSection, bookmarkTitle, matchesNavigation, type PdfBookmark, type PdfNavigationTarget, type PdfSection,
} from './pdfNavigation';

interface ListProps {
  mode: 'outline' | 'bookmarks';
  page: number;
  position?: ReadingPosition;
  sections: PdfSection[];
  foldedSections: Set<string>;
  toggleSection: (id: string) => void;
  inferred: boolean;
  loading: boolean;
  index?: BuddyIndex;
  annotations: PaperAnnotation[];
  bookmarks: PdfBookmark[];
  update: (bookmark: PdfBookmark, action: 'add' | 'rename' | 'remove') => void;
  onNavigate: (target: PdfNavigationTarget) => void;
  onPickHighlights?: () => void;
  onChooseSections?: (ranges: BuddySectionRange[]) => void;
  onShowPages: () => void;
  onToggleBookmark: () => void;
}

export function PdfNavigationList({
  mode, position, page, sections, foldedSections, toggleSection, inferred, loading, index,
  annotations, bookmarks, update, onNavigate, onShowPages, onToggleBookmark, onChooseSections, onPickHighlights,
}: ListProps) {
  const l = useLocaleText();
  const [filter, setFilter] = useState('');
  const [editing, setEditing] = useState<{ bookmark: PdfBookmark; draft: string }>();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const outline = mode === 'outline';
  const [picks, setPicks] = useState<BuddySectionRange[] | null>(null);
  const available = useMemo(() => outline && index && onChooseSections && !loading
    ? sectionRanges(index, sections) : undefined, [outline, index, sections, loading, Boolean(onChooseSections)]);
  const isSelected = (range: BuddySectionRange) => picks?.some(entry =>
    entry.startPage === range.startPage && entry.start === range.start);
  const toggleRange = (range: BuddySectionRange) => {
    if (isSelected(range)) setPicks(items => items?.filter(entry =>
      entry.startPage !== range.startPage || entry.start !== range.start) ?? null);
    else setPicks(items => [...(items ?? []), range]);
  };
  const focused = activeSection(sections, page, index?.pages.get(page)?.text,
    position?.page === page ? position.needle : undefined, position?.page === page ? position.ratio : 0);
  const current = bookmarks.some(item => item.page === page);
  // Search and section selection always include descendants of folded rows.
  const visible = useMemo(() => !outline ? [] : filter
    ? sections.filter(item => matchesNavigation(filter, item.page, item.title)) : sections, [outline, filter, sections]);
  const showHierarchy = !filter && !picks;
  const tree = useMemo(() => showHierarchy ? groupOutline(visible)
    : visible.map((item, index) => ({ item, index, children: [] })), [visible, showHierarchy]);
  const hasBranches = tree.some(node => node.children.length > 0);
  const marks = outline ? [] : bookmarks.map(item => ({
    item, label: bookmarkTitle(item, sections, index) || l('第 ' + item.page + ' 页', 'Page ' + item.page),
  })).filter(({ item, label }) => matchesNavigation(filter, item.page, label));
  const notes = outline ? [] : annotations.filter(note =>
    matchesNavigation(filter, note.pageIndex + 1, (note.quote ?? '') + ' ' + note.note),
  ).sort((a, b) => a.pageIndex - b.pageIndex || a.createdAt - b.createdAt);
  const count = outline ? visible.length : marks.length + notes.length;
  const total = outline ? sections.length : bookmarks.length + annotations.length;
  const placeholder = outline ? l('搜索目录', 'Search outline') : l('搜索书签与批注', 'Search bookmarks and annotations');

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, [mode]);
  useEffect(() => {
    const root = list.current;
    if (!root) return;
    if (filter) {
      root.scrollTop = 0;
      return;
    }
    const active = root.querySelector<HTMLElement>('[aria-current]');
    if (!active || active.closest('[inert]')) return;
    const { top, bottom } = active.getBoundingClientRect();
    const panel = root.getBoundingClientRect();
    if (top < panel.top || bottom > panel.bottom) root.scrollTop += top - panel.top - root.clientHeight / 3;
  }, [filter, focused, mode, page]);

  const navigateWithKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' && (editing || filter)) {
      event.stopPropagation();
      event.preventDefault();
      if (editing) setEditing(undefined);
      else setFilter('');
      input.current?.focus();
      return;
    }
    if (event.key === 'Escape' && picks) {
      event.preventDefault();
      event.stopPropagation();
      setPicks(null);
      return;
    }
    if (editing || !list.current) return;
    if (outline && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      navigateBranch(event);
      return;
    }
    const rows = Array.from(list.current.querySelectorAll<HTMLButtonElement>('[data-pdf-go]:enabled'))
      .filter(row => !row.closest('[inert]'));
    if (event.key === 'Enter' && event.target === input.current && rows[0]) {
      event.preventDefault();
      rows[0].click();
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const button = (event.target as HTMLElement).closest('[data-branch]')?.querySelector<HTMLButtonElement>('[data-pdf-go]');
    const i = rows.indexOf(button ?? event.target as HTMLButtonElement);
    if (event.key === 'ArrowUp' && i === 0) input.current?.focus();
    else rows[i < 0 ? (event.key === 'ArrowUp' ? rows.length - 1 : 0) : i + (event.key === 'ArrowUp' ? -1 : 1)]?.focus();
  };

  const renderSection = ({ item: section, index: i, children }: OutlineNode<PdfSection>): JSX.Element => {
    const key = i + '-' + section.page + '-' + section.title;
    const canFold = children.length > 0;
    const expanded = !foldedSections.has(key);
    const inset = filter ? 0 : 13 * Math.min(section.depth, 4);
    const range = available?.get(section);
    const checked = Boolean(range && isSelected(range));
    const blocked = picks && !checked && (!range ? l('没有匹配到正文', 'No matching text')
      : picks.length >= 2 ? l('最多选两节', 'Choose up to two sections')
      : picks.some(entry => overlappingSections(entry, range)) ? l('与已选章节重叠', 'Overlaps a selected section') : null);
    const button = (
      <button data-branch-label type="button" className="pq-navigation-row"
        data-pdf-go={section.page} aria-current={focused === section ? 'location' : undefined}
        disabled={Boolean(blocked)} aria-pressed={picks ? checked : undefined}
        style={{ paddingLeft: inset + (hasBranches ? 23 : 11) }}
        data-level={section.depth} title={blocked || section.title}
        onClick={() => {
          if (!picks) onNavigate({ kind: 'section', section });
          else if (range) toggleRange(range);
        }}>
        {picks && <span className="pq-section-check" aria-hidden>{checked && <Check size={11} strokeWidth={2.6} />}</span>}
        <span className="pq-navigation-label">{section.title}</span>
        <span className="pq-navigation-number">{section.page}</span>
      </button>
    );
    return (
      <div key={key} data-branch>
        <div className="relative">
          {canFold && (
            <button type="button" data-branch-toggle aria-expanded={expanded}
              aria-label={(expanded ? l('收起', 'Collapse') : l('展开', 'Expand')) + ' ' + section.title}
              className="pq-outline-toggle" style={{ left: inset }} onClick={() => toggleSection(key)}>
              <ChevronRight size={14} />
            </button>
          )}
          {button}
        </div>
        {canFold && <Fold open={expanded}>{() => children.map(renderSection)}</Fold>}
      </div>
    );
  };

  return (
    <div className="pq-navigation-body" onKeyDown={navigateWithKeys}>
      <div className="pq-navigation-search">
        <Search size={14} />
        <input ref={input} value={filter} onChange={event => setFilter(event.target.value)}
          placeholder={placeholder} aria-label={placeholder} spellCheck={false} />
        {filter && (
          <button type="button" aria-label={l('清空筛选', 'Clear filter')}
            onClick={() => { setFilter(''); input.current?.focus(); }}>
            <X size={13} />
          </button>
        )}
      </div>
      {outline ? (
        <div className="pq-navigation-subtitle">
          <span>{picks ? l('选 1–2 节', 'Pick 1–2 sections') :
            (inferred ? l('正文识别', 'From text') : l('PDF 目录', 'PDF outline')) + ' · ' + (filter ? count + '/' : '') + total}</span>
          {available && available.size > 0 && (
            <button type="button" data-pick-sections aria-pressed={picks !== null}
              onClick={() => setPicks(picks ? null : [])}>
              {picks ? <X size={13} /> : <MessageSquarePlus size={13} />}
              {picks ? l('取消', 'Cancel') : l('选节提问', 'Ask sections')}
            </button>
          )}
        </div>
      ) : (
        <button type="button" className="pq-navigation-add" onClick={onToggleBookmark}>
          {current ? <Bookmark size={14} fill="currentColor" /> : <BookmarkPlus size={14} />}
          {current ? l('移除第 ' + page + ' 页书签', 'Remove bookmark on p.' + page) : l('收藏第 ' + page + ' 页', 'Bookmark p.' + page)}
          <kbd>Ctrl D</kbd>
        </button>
      )}
      <div ref={list} data-wheel-scroll-target className="pq-navigation-list">
        {tree.map(renderSection)}
        {marks.length > 0 && <h4>{l('我的书签', 'Bookmarks')} · {marks.length}</h4>}
        {marks.map(({ item, label }) => editing?.bookmark.page === item.page ? (
          <form className="pq-navigation-edit" key={item.page}
            onSubmit={event => {
              event.preventDefault();
              update({ ...item, label: editing.draft }, 'rename');
              setEditing(undefined);
              input.current?.focus();
            }}>
            <input autoFocus maxLength={100} aria-label={l('书签名称', 'Bookmark name')} value={editing.draft}
              onFocus={event => event.currentTarget.select()}
              onChange={event => setEditing({ bookmark: item, draft: event.target.value })} />
            <button type="submit" aria-label={l('保存', 'Save')}><Check size={14} /></button>
            <button type="button" aria-label={l('取消', 'Cancel')} onClick={() => setEditing(undefined)}><X size={14} /></button>
          </form>
        ) : (
          <div className="pq-navigation-bookmark" key={item.page}>
            <button className="pq-navigation-row" type="button" data-pdf-go={item.page}
              title={label} aria-current={page === item.page ? 'page' : undefined}
              onClick={() => onNavigate({ kind: 'bookmark', bookmark: item })}>
              <Bookmark size={13} fill="currentColor" />
              <span className="pq-navigation-label">{label}</span><span className="pq-navigation-number">{item.page}</span>
            </button>
            <button type="button" className="pq-navigation-action" title={l('重命名书签', 'Rename bookmark')}
              onClick={() => setEditing({ bookmark: item, draft: label.slice(0, 100) })}><PencilLine size={13} /></button>
            <button type="button" className="pq-navigation-action" title={l('移除书签', 'Remove bookmark')}
              onClick={() => update(item, 'remove')}><X size={14} /></button>
          </div>
        ))}
        {notes.length > 0 && (
          <div className="pq-navigation-subtitle flex-wrap">
            <span>{l('高亮与批注', 'Highlights & notes')} · {notes.length}</span>
            {onPickHighlights && <button type="button" data-pick-highlights aria-haspopup="dialog" onClick={onPickHighlights}>
              <MessageSquarePlus size={13} />{l('挑选高亮', 'Pick highlights')}
            </button>}
          </div>
        )}
        {notes.map(annotation => (
          <button type="button" key={annotation.id} className="pq-navigation-row"
            data-pdf-go={annotation.pageIndex + 1} title={annotation.quote || annotation.note}
            onClick={() => onNavigate({ kind: 'annotation', annotation })}>
            {annotation.blockType === 'buddy-note' ? <StickyNote size={14} /> : <Highlighter size={14} />}
            <span className="pq-navigation-label">{annotation.quote || annotation.note || l('批注', 'Note')}</span>
            <span className="pq-navigation-number">{annotation.pageIndex + 1}</span>
          </button>
        ))}
        {!count && (
          <div role="status" className="pq-navigation-empty">
            {filter ? <Search size={20} /> : outline ? <ListTree size={22} /> : <Bookmark size={20} />}
            <span>
              {filter ? l('没有匹配的内容', 'No results')
                : outline ? loading ? l('正在读取目录…', 'Reading outline…')
                : l('没有识别到章节', 'No sections detected')
                : l('还没有书签或批注', 'No bookmarks or marks yet')}
            </span>
            {filter ? <button type="button" onClick={() => { setFilter(''); input.current?.focus(); }}>
              {l('清空筛选', 'Clear filter')}
            </button> : outline ? <button type="button" onClick={onShowPages}>
              {l('查看缩略图', 'Browse pages')}
            </button> : <span>{l('按 Ctrl + D 收藏当前位置', 'Press Ctrl + D to save this spot')}</span>}
          </div>
        )}
      </div>
      {picks && (
        <div className="pq-navigation-commit">
          <span>{picks.length === 2
            ? l('本轮对照两节，按问题节选原文', 'Compare excerpts relevant to your question')
            : picks.length ? l('可再选一节作对照', 'Pick one more section to compare')
            : l('选择章节后，在 Buddy 中编辑问题', 'Choose sections, then edit in Buddy')}</span>
          <button type="button" className="pq-button-primary" data-commit-sections disabled={!picks.length}
            onClick={() => {
              onChooseSections?.(picks);
              setPicks(null);
              setFilter('');
            }}>
            <MessageSquarePlus size={14} /> {l('加入提问', 'Add to prompt')}{picks.length ? ' · ' + picks.length : ''}
          </button>
        </div>
      )}
    </div>
  );
}
