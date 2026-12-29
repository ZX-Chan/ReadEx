import {
  memo, useCallback, useEffect, useMemo, useRef, useState,
} from 'react';
import { Bookmark, ListTree, PanelLeftClose } from 'lucide-react';
import { useClosingPanel, useTabMarker } from '../../hooks/usePanelMotion';
import { usePageCommands } from '../../components/pageCommands';
import type { BuddySectionRange, PaperAnnotation } from '../../types/reader';
import type { BuddyIndex } from '../reader/buddyIndex';
import type { ReadingPosition } from '../reader/buddyContext';
import { useLocaleText } from '../../i18n/uiLanguage';
import { PdfNavigationList } from './PdfNavigationList';
import { PdfThumbnailGrid } from './PdfThumbnailGrid';
import { PdfReferenceList, type ReferenceListProps } from './PdfReferenceList';
import { usePdfBookmarks, usePdfSections } from './usePdfNavigation';
import type { NavigationMode, OutlineDocument, PdfNavigationTarget } from './pdfNavigation';
import './pdfNavigation.css';

const DEFAULT_WIDTH = 266;
const WIDTH_KEY = 'readex-pdf-nav-width-v1';
const clampWidth = (value: number) => Math.round(Math.max(236, Math.min(392, value)));
function readWidth() {
  try {
    const value = Number(window.localStorage.getItem(WIDTH_KEY));
    if (Number.isFinite(value) && value > 0) return clampWidth(value);
  } catch { /* Keep the default when storage is unavailable. */ }
  return DEFAULT_WIDTH;
}

interface SidebarProps {
  active: boolean;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  documentId: string;
  pdf: OutlineDocument | null;
  index?: BuddyIndex;
  position?: ReadingPosition;
  mode: NavigationMode;
  onModeChange: (mode: NavigationMode) => void;
  annotations: PaperAnnotation[];
  pageCount: number;
  currentPage: number;
  pageThumbnails: Record<number, string>;
  onThumbnailFocus: (page: number) => void;
  onNavigate: (target: PdfNavigationTarget) => void;
  onPreview: ReferenceListProps['onPreview'];
  onPickHighlights?: () => void;
  onChooseSections?: (sections: BuddySectionRange[]) => void;

}

export const PdfThumbnailSidebar = memo(function PdfThumbnailSidebar({
  active, collapsed, setCollapsed, documentId, pdf, index, position, mode, onModeChange, annotations, pageCount,
  currentPage, pageThumbnails, onThumbnailFocus, onNavigate, onChooseSections, onPickHighlights, onPreview,
}: SidebarProps) {
  const l = useLocaleText();
  const [width, setWidth] = useState(readWidth);
  const [foldedSections, setFoldedSections] = useState(() => new Set<string>());
  useEffect(() => setFoldedSections(new Set()), [documentId]);
  const toggleSection = (id: string) => setFoldedSections(current => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const drag = useRef<{ left: number; width: number }>();
  const panel = useRef<HTMLElement | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const shown = useClosingPanel(panel, !collapsed && pageCount && pdf ? mode : null);
  useTabMarker(tabsRef, shown);
  const toggle = useRef<HTMLButtonElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const { bookmarks: all, update, feedback } = usePdfBookmarks(documentId);
  const { sections, inferred, loading } = usePdfSections(pdf, index, !collapsed && mode === 'outline');
  const bookmarks = useMemo(() => all.filter(item => item.page <= pageCount), [all, pageCount]);
  const current = bookmarks.find(item => item.page === currentPage);
  const notes = useMemo(() => annotations.filter(mark =>
    mark.pageIndex >= 0 && mark.pageIndex < pageCount &&
    ['user-highlight', 'user-underline', 'buddy-note'].includes(mark.blockType),
  ), [annotations, pageCount]);
  const total = bookmarks.length + notes.length;
  const changeBookmark = useCallback(() => {
    if (!pageCount || !documentId) return;
    if (current) update(current, 'remove');
    else {
      const ratio = position?.page === currentPage ? position.ratio : undefined;
      update({ page: currentPage, ratio: ratio == null ? undefined : Math.max(0, Math.min(1, ratio)) }, 'add');
    }
  }, [current, currentPage, documentId, pageCount, position, update]);

  const close = useCallback(() => {
    setCollapsed(true);
    window.requestAnimationFrame(() => toggle.current?.focus({ preventScroll: true }));
  }, [setCollapsed]);
  usePageCommands(active && !!pageCount, () => [
    { id: 'outline', title: collapsed || mode !== 'outline' ? l('展开论文目录', 'Show PDF outline') : l('收起论文目录', 'Hide PDF outline'),
      keywords: '目录 章节 对照 选节 outline compare sections', Icon: ListTree, subtitle: 'Ctrl+Shift+O',
      run: () => {
        if (!collapsed && mode === 'outline') close();
        else { onModeChange('outline'); setCollapsed(false); }
      } },
    { id: 'bookmarks', title: l('打开书签与批注', 'Show bookmarks and marks'),
      keywords: '书签 批注 高亮 标注 bookmarks notes highlights', Icon: Bookmark,
      run: () => { onModeChange('bookmarks'); setCollapsed(false); } },
  ]);
  const docked = () => panel.current != null && getComputedStyle(panel.current).position === 'relative';
  const navigate = (target: PdfNavigationTarget) => {
    if (!docked()) close();
    else if (document.activeElement?.matches('.pq-navigation-search input')) {
      panel.current?.querySelector<HTMLButtonElement>('[data-pdf-go]')?.focus();
    }
    onNavigate(target);
  };

  useEffect(() => {
    if (!active || !pageCount) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || document.querySelector('dialog[open]')) return;
      if (event.key === 'Escape' && !collapsed && !document.querySelector('[data-ref-preview]')) {
        event.preventDefault();
        close();
        return;
      }
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('textarea, input, select, [role="dialog"]') && !target.closest('.pq-navigation-search'))) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      if (event.key.toLowerCase() === 'd' && !event.shiftKey) {
        event.preventDefault();
        changeBookmark();
      } else if (event.key.toLowerCase() === 'o' && event.shiftKey) {
        event.preventDefault();
        if (!collapsed && mode === 'outline') close();
        else { onModeChange('outline'); setCollapsed(false); }
      }
    };
    const onOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (target instanceof Element && target.closest('.pq-navigation-feedback, [data-ref-preview]')) return;
      if (!collapsed && !docked() && !panel.current?.contains(target) && !controls.current?.contains(target)) setCollapsed(true);
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onOutside, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside, true);
    };
  }, [active, changeBookmark, close, collapsed, mode, onModeChange, pageCount, setCollapsed]);

  if (!pageCount || !pdf) return null;

  const label = l('阅读导航', 'Reading navigation');
  const bookmarkLabel = current ? l('移除本页书签', 'Remove bookmark') : l('收藏当前页', 'Bookmark this page');
  const tabs: Array<[NavigationMode, string]> = [
    ['outline', l('目录', 'Outline')], ['references', l('图表', 'Index')],
    ['bookmarks', l('书签', 'Marks')], ['pages', l('缩略图', 'Pages')],
  ];
  return (
    <>
      <div ref={controls} className="pq-navigation-controls" hidden={!collapsed || !active}>
        <button type="button" ref={toggle} title={label + '  Ctrl + Shift + O'} aria-label={label}
          aria-expanded={!collapsed} onClick={() => setCollapsed(false)}>
          <ListTree size={16} />
        </button>
        <button type="button" title={bookmarkLabel + '  Ctrl + D'} aria-label={bookmarkLabel}
          aria-pressed={Boolean(current)} onClick={changeBookmark}>
          <Bookmark size={15} fill={current ? 'currentColor' : 'none'} />
        </button>
      </div>
      {feedback && (
        <div className="pq-navigation-feedback" role="status" data-open={!collapsed}
          onPointerDown={event => event.stopPropagation()}>
          {feedback.text}
          {feedback.undo && (
            <button type="button" onClick={() => update(feedback.undo!, 'add')}>{l('撤销', 'Undo')}</button>
          )}
        </div>
      )}
      {shown && (
        <aside ref={panel} data-closing={collapsed || undefined} style={{ width }} className="pq-pdf-navigation" aria-label={label}>
          <div className="pq-navigation-header">
            <div role="group" ref={tabsRef} aria-label={label}>
              {tabs.map(([name, title]) => (
                <button type="button" key={name} data-pdf-panel={name} aria-pressed={mode === name}
                  title={name === 'references' ? l('图表、公式与参考文献', 'Figures, tables, equations and references') : undefined}
                  onClick={() => onModeChange(name)}>
                  {title}{name === 'bookmarks' && total > 0 && <small>{total}</small>}
                </button>
              ))}
            </div>
            <button type="button" title={l('收起导航', 'Close navigation')} onClick={close}>
              <PanelLeftClose size={15} />
            </button>
          </div>
          {mode === 'references' ? (
            <PdfReferenceList index={index} onPreview={onPreview} onLocate={place => navigate({ kind: 'reference', place })} />
          ) : mode === 'pages' ? (
            <PdfThumbnailGrid {...{ currentPage, pageCount, pageThumbnails }} onFocusPage={onThumbnailFocus}
              onJump={page => navigate({ kind: 'page', page })} />
          ) : (
            <PdfNavigationList key={mode} page={currentPage} annotations={notes}
              {...{ mode, position, sections, inferred, loading, index, bookmarks, update, foldedSections, toggleSection }}
              onPickHighlights={onPickHighlights && (() => {
                if (!docked()) setCollapsed(true);
                onPickHighlights();
              })}
              onChooseSections={onChooseSections && (ranges => {
                if (!docked()) setCollapsed(true);
                onChooseSections(ranges);
              })}
              onNavigate={navigate} onShowPages={() => onModeChange('pages')} onToggleBookmark={changeBookmark} />
          )}
          <div className="pq-navigation-resize"
            title={l('拖动调整导航宽度，双击恢复默认', 'Drag to resize, double-click to reset')}
            onPointerDown={event => {
              if (event.button !== 0 || !panel.current) return;
              event.preventDefault();
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = { left: event.clientX, width: panel.current.offsetWidth };
            }}
            onPointerMove={event => {
              if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
              setWidth(clampWidth(drag.current.width + event.clientX - drag.current.left));
            }}
            onLostPointerCapture={() => {
              drag.current = undefined;
              try { window.localStorage.setItem(WIDTH_KEY, String(width)); } catch { /* Session only. */ }
            }}
            onDoubleClick={() => {
              setWidth(DEFAULT_WIDTH);
              try { window.localStorage.removeItem(WIDTH_KEY); } catch { /* Session only. */ }
            }} />
        </aside>
      )}
    </>
  );
});
