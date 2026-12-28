import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown, ArrowUp, BookHeart, BookMarked, BookmarkCheck, Check, ChevronRight, Clock3, Copy,
  Layers, ListChecks, ListPlus, Search, Trash2, Undo2, X,
} from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import { listLibraryPapers } from '../../services/library';
import { useThemeStore } from '../../stores/useThemeStore';
import type { LiteraturePaper } from '../../types/library';
import { usePostcardCount } from '../appearance/postcardStorage';
import { SceneArt } from '../appearance/SceneArt';
import { paperAuthors, paperPdfPath } from '../literature/literatureUi';
import { LIBRARY_PREFIX, type DeskChange, type ReadingSlip } from './readingDesk';
import type { DiscussionLink } from '../literature/readingResume';
import { DeskFeedbackToast, saveWithFeedback } from './DeskFeedback';
import { useRecall } from './useRecall';
import { useReadingDesk, type DeskTab } from './useReadingDesk';
import './readingDesk.css';

const PostcardCollection = lazy(() => import('./PostcardCollection'));
const RecallPanel = lazy(() => import('./RecallPanel'));

export function DeskLink({ onClose }: { onClose?: () => void }) {
  const l = useLocaleText();
  const queued = useReadingDesk(state => state.queue.length);
  const reminders = useReadingDesk(state => state.slips.length);
  const cards = useRecall(state => state.cards.length);
  const postcards = usePostcardCount();
  const open = useReadingDesk(state => state.open);
  return (
    <button type="button" className="rx-desk-link" aria-haspopup="dialog"
      title={l('稍后读、续读便签、回想卡和卡册', 'Read later, reminders, recall cards and postcards')}
      onClick={() => { onClose?.(); open(queued ? 'queue' : reminders ? 'slips' : cards ? 'recall' : postcards ? 'album' : 'queue'); }}>
      <BookMarked size={15} strokeWidth={1.8} />
      <span>{l('阅读清单', 'Reading list')}</span>
      {queued || reminders || cards || postcards ? <small>{queued || reminders || cards || postcards}</small> : <ChevronRight size={13} />}
    </button>
  );
}

export function QueueButton({ id }: { id: string }) {
  const l = useLocaleText();
  const queued = useReadingDesk(state => state.queue.includes(id));
  const open = useReadingDesk(state => state.open);
  const label = queued ? l('移出稍后读', 'Remove from reading list') : l('加入稍后读', 'Read later');
  return (
    <button type="button" className="rx-queue-button" data-read-later={id} aria-pressed={queued}
      aria-label={label} title={label} onClick={() => {
        if (!saveWithFeedback(queued ? { kind: 'dequeue', id } : { kind: 'enqueue', ids: [id] })) open('queue');
      }}>
      {queued ? <ListChecks /> : <ListPlus />}
    </button>
  );
}

export function EnqueueSelection({ ids, onDone }: { ids: string[]; onDone?: () => void }) {
  const l = useLocaleText();
  const queue = useReadingDesk(state => state.queue);
  const saved = useMemo(() => new Set(queue), [queue]);
  const open = useReadingDesk(state => state.open);
  const all = ids.every(id => saved.has(id));
  return (
    <button type="button" className={'rx-enqueue-selection' + (onDone ? ' rx-in-menu' : '')} onClick={() => {
      if (all || !saveWithFeedback({ kind: 'enqueue', ids })) open('queue');
      onDone?.();
    }}>
      {all ? <ListChecks size={15} /> : <ListPlus size={15} />}
      {all ? l('查看稍后读', 'View reading list') : l('加入稍后读', 'Read later')}
    </button>
  );
}

export interface DeskProps {
  storageDir?: string;
  onOpenPaper: (paper: LiteraturePaper, page?: number, discussion?: DiscussionLink) => void;
  canOpenLocal: (workspaceId: string) => boolean;
  onOpenLocal: (workspaceId: string, page?: number, discussion?: DiscussionLink) => void;
}

interface DeskRow {
  workspaceId: string;
  paper?: LiteraturePaper;
  slip?: ReadingSlip;
  title: string;
  detail: string;
  available: boolean;
}

export function DeskHost(props: DeskProps) {
  const tab = useReadingDesk(state => state.tab);
  return createPortal(tab ? <ReadingDesk {...props} tab={tab} /> : <DeskFeedbackToast />, document.body);
}

function ReadingDesk({ tab, storageDir, onOpenPaper, canOpenLocal, onOpenLocal }: DeskProps & { tab: DeskTab }) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const { queue, slips, save, open, writeFailed } = useReadingDesk();
  const scene = useThemeStore(state => state.scene);
  const night = useThemeStore(state => state.resolved === 'dark');
  const [papers, setPapers] = useState(new Map<string, LiteraturePaper>());
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [undo, setUndo] = useState<DeskChange>();
  const [query, setQuery] = useState('');
  const [copyResult, setCopyResult] = useState('');
  const isQueue = tab === 'queue';
  const isRecall = tab === 'recall';
  const isAlbum = tab === 'album';
  const postcards = usePostcardCount();
  const needsRows = !isRecall && !isAlbum;
  const cards = useRecall(state => state.cards.length);
  const title = l('阅读清单', 'Reading list');

  // Shelf order changes are local. Fetch only requested IDs, once per open,
  // so an old paper outside the main list's 1000-item window is still available.
  useEffect(() => {
    if (!needsRows) return;
    let current = true;
    const data = useReadingDesk.getState();
    const ids = [...new Set([...data.queue, ...data.slips.filter(s => s.workspaceId.startsWith(LIBRARY_PREFIX))
      .map(s => s.workspaceId.slice(LIBRARY_PREFIX.length))])];
    setLoading(true);
    setLoadFailed(false);
    void (async () => {
      const next = new Map<string, LiteraturePaper>();
      for (let i = 0; current && i < ids.length; i += 500) {
        const chunk = await listLibraryPapers({ paperIds: ids.slice(i, i + 500), limit: 500 });
        for (const paper of chunk) next.set(paper.id, paper);
      }
      if (current) setPapers(next);
    })().catch(() => { if (current) setLoadFailed(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [retry, needsRows]);

  const rows = useMemo(() => {
    if (!needsRows) return [];
    const markers = new Map(slips.map(slip => [slip.workspaceId, slip]));
    const sources = isQueue ? queue.map(id => LIBRARY_PREFIX + id) : slips.map(item => item.workspaceId);
    const needle = query.trim().toLowerCase();
    return sources.map((workspaceId): DeskRow => {
      const slip = markers.get(workspaceId);
      const native = workspaceId.startsWith(LIBRARY_PREFIX);
      const paper = native ? papers.get(workspaceId.slice(LIBRARY_PREFIX.length)) : undefined;
      const available = native ? !!paper && !!paperPdfPath(paper, storageDir) : canOpenLocal(workspaceId);
      const name = paper?.title || slip?.label || l('文库中找不到这篇论文', 'Paper no longer in library');
      const detail = paper ? [paperAuthors(paper, locale), paper.year].filter(Boolean).join(' · ') : '';
      return {
        workspaceId, paper, slip, title: name, available,
        detail: available ? detail : native ? l('暂无可打开的 PDF', 'No attached PDF') :
          l('请先重新打开原 PDF', 'Reopen the original PDF to use this mark'),
      };
    }).filter(row => !needle || [row.title, row.detail, row.slip?.thought, row.paper?.doi].join(' ').toLowerCase().includes(needle));
  }, [slips, queue, papers, query, storageDir, isQueue, needsRows, canOpenLocal, l, locale]);

  const openRow = (row: DeskRow) => {
    if (!row.available) return;
    open(null);
    if (row.paper) onOpenPaper(row.paper, row.slip?.page);
    else if (row.slip) onOpenLocal(row.workspaceId, row.slip.page);
  };
  const remove = (row: DeskRow) => {
    if (isQueue) {
      const id = row.workspaceId.slice(LIBRARY_PREFIX.length);
      const at = queue.indexOf(id);
      if (save({ kind: 'dequeue', id })) setUndo({ kind: 'insert', id, at });
    } else if (row.slip && save({ kind: 'erase', workspaceId: row.workspaceId })) {
      setUndo({ kind: 'write', slip: row.slip });
    }
  };
  const copy = async () => {
    const lines = rows.map(({ title, slip, paper }, i) => {
      const label = (i + 1) + '. ' + title + (slip ? ' · p.' + slip.page : '');
      return [label, paper?.doi && '   DOI ' + paper.doi, slip?.thought && '   ' + slip.thought.replace(/\s*\n\s*/g, ' ')].filter(Boolean).join('\n');
    });
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopyResult(l('已复制', 'Copied'));
    } catch {
      setCopyResult(l('复制失败', 'Copy failed'));
    }
  };
  useEffect(() => {
    if (!copyResult) return;
    const timer = window.setTimeout(() => setCopyResult(''), 1800);
    return () => window.clearTimeout(timer);
  }, [copyResult]);
  const count = isQueue ? queue.length : slips.length;
  const tabs = [
    ['queue', Clock3, l('稍后读', 'Read later'), queue.length],
    ['slips', BookmarkCheck, l('续读便签', 'Reminders'), slips.length],
    ['recall', Layers, l('回想卡', 'Recall cards'), cards],
    ['album', BookHeart, l('卡册', 'Album'), postcards ?? 0],
  ] as const;
  return (
    <LocalDialog label={title} className={'rx-desk-dialog rx-reading-list' + (isAlbum ? ' rx-list-album' : '')} onDismiss={() => open(null)}>
      <div className="rx-list-cover">
        <div className="rx-desk-title">
          <h2>{title}</h2>
          <button type="button" className="pq-icon-button h-7 w-7" aria-label={l('关闭', 'Close')} onClick={() => open(null)}>
            <X size={16} />
          </button>
        </div>
        <div className="rx-list-tabs">
          {tabs.map(([key, Icon, label, total]) => (
            <button type="button" key={key} aria-pressed={tab === key} data-list-tab={key}
              onClick={() => { open(key); setQuery(''); setCopyResult(''); }}>
              <Icon size={15} />{label}<small>{total}</small>
            </button>
          ))}
        </div>
        <div className="rx-list-art"><SceneArt scene={scene} night={night} /></div>
      </div>
      {isAlbum || isRecall ? (
        <Suspense fallback={<div className="rx-list-empty">{l('读取中…', 'Loading…')}</div>}>
          {isAlbum ?
            <PostcardCollection storageDir={storageDir} onOpenPaper={onOpenPaper} canOpenLocal={canOpenLocal} onOpenLocal={onOpenLocal} /> :
            <RecallPanel storageDir={storageDir} onOpenPaper={onOpenPaper} canOpenLocal={canOpenLocal} onOpenLocal={onOpenLocal} />}
        </Suspense>
      ) : (
        <>
          {(count > 5 || query) && (
            <label className="rx-list-search">
              <Search size={15} />
              <input value={query} onChange={event => setQuery(event.target.value)}
                placeholder={l('查标题、作者、DOI 或便签', 'Search titles, authors, DOIs or reminders')}
                aria-label={l('搜索清单', 'Search list')} />
              {query && <button type="button" onClick={() => setQuery('')} aria-label={l('清空', 'Clear')}><X size={14} /></button>}
            </label>
          )}
          <div className="rx-list-scroll" key={tab}>
            {loading ? <div className="rx-list-empty">{l('读取中…', 'Loading…')}</div> : loadFailed ? (
              <div className="rx-list-empty">
                <p role="alert">{l('暂时无法读取文库', 'Could not load the library')}</p>
                <button type="button" onClick={() => setRetry(t => t + 1)}>{l('再试一次', 'Retry')}</button>
              </div>
            ) : !rows.length ? (
              <div className="rx-list-empty">
                {isQueue ? <BookMarked size={25} /> : <BookmarkCheck size={25} />}
                {query ? l('没有找到匹配的论文或便签', 'No matches in this list') : isQueue
                  ? l('在文库里右键一篇论文，或多选后点「加入稍后读」。', 'Right-click a paper or select several, then choose Read later.')
                  : l('读到一半，在阅读器上方点「便签」，给下次的自己留句话。', 'Use Reminder in the reader to save a page and a thought for next time.')}
              </div>
            ) : rows.map((row, index) => (
              <div className="rx-list-row" key={row.workspaceId}>
                {isQueue && !query && <small>{String(index + 1).padStart(2, '0')}</small>}
                <button type="button" className="rx-list-open" disabled={!row.available} onClick={() => openRow(row)}>
                  <strong>{row.title}</strong>
                  {row.detail && <span>{row.detail}</span>}
                  {row.slip && <em><BookmarkCheck size={13} />p.{row.slip.page} {row.slip.thought}</em>}
                </button>
                <div className="rx-list-tools">
                  {isQueue && !query && ([-1, 1] as const).map(step => {
                    const label = step === -1 ? l('上移', 'Move up') : l('下移', 'Move down');
                    return (
                      <button type="button" key={step} title={label} aria-label={label + ' · ' + row.title}
                        disabled={index + step < 0 || index + step >= rows.length}
                        onClick={() => save({ kind: 'move', id: queue[index], step })}>
                        {step === -1 ? <ArrowUp size={15} /> : <ArrowDown size={15} />}
                      </button>
                    );
                  })}
                  <button type="button" title={isQueue ? l('读完，移出清单', 'Done, remove from list') : l('移除便签', 'Remove reminder')}
                    aria-label={(isQueue ? l('移出清单', 'Remove from list') : l('移除便签', 'Remove reminder')) + ' · ' + row.title}
                    onClick={() => remove(row)}>
                    {isQueue ? <Check size={15} /> : <Trash2 size={14} />}
                  </button>
                </div>
              </div>
            ))}
          </div>
          <div className="rx-desk-footer">
            {writeFailed ? <p role="alert">{l('未能保存，请检查存储空间。', 'Could not save. Check storage.')}</p>
              : undo ? <button type="button" onClick={() => { if (save(undo)) setUndo(undefined); }}>
                <Undo2 size={14} />{l('撤销移除', 'Undo removal')}
              </button>
                : <span>{l('仅保存在这台设备', 'Saved only on this device')}</span>}
            {!loading && !loadFailed && !!rows.length && (
              <button type="button" onClick={() => void copy()} title={l('复制当前列表的标题、DOI、页码与便签', 'Copy visible titles, DOIs, pages and reminders')}>
                <Copy size={14} />{copyResult || l('复制清单', 'Copy list')}
              </button>
            )}
          </div>
        </>
      )}
    </LocalDialog>
  );
}
