import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, BookHeart, Check, Copy, Search, Shuffle, Trash2, Undo2, X } from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import { listLibraryPapers } from '../../services/library';
import { paperPdfPath } from '../literature/literatureUi';
import { SceneArt } from '../appearance/SceneArt';
import ReadingPostcard from '../appearance/ReadingPostcard';
import { albumMatches, postcardCopy, shuffledCard, type AlbumCard } from '../appearance/postcardAlbum';
import { changePostcard, loadAlbum } from '../appearance/postcardStorage';
import { sceneNames } from '../appearance/appearance';
import type { DeskProps } from './ReadingDeskPanel';
import { LIBRARY_PREFIX } from './readingDesk';
import { useReadingDesk } from './useReadingDesk';
import './postcardCollection.css';

const batch = 12;

export default function PostcardCollection({ storageDir, onOpenPaper, onOpenLocal, canOpenLocal }: DeskProps) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const [cards, setCards] = useState<AlbumCard[]>([]);
  const [current, setCurrent] = useState<AlbumCard>();
  const [removed, setRemoved] = useState<AlbumCard>();
  const [copied, setCopied] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [skipped, setSkipped] = useState(0);
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(batch);
  const last = useRef<string>();
  const panel = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void loadAlbum().then(result => {
      if (!active) return;
      setCards(result.cards);
      setSkipped(result.skipped);
    }).catch(() => {
      if (active) setError(l('暂时打不开本机卡册。', 'Could not open this album.'));
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [retry, l]);

  const matches = useMemo(() => cards.filter(card => albumMatches(card,query)), [cards,query]);
  useEffect(() => {
    if (grid.current) grid.current.scrollTop = 0;
    setLimit(batch);
  }, [query]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(''), 1800);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const insert = (next: AlbumCard) => setCards(rows => [next, ...rows.filter(item => item.id !== next.id)]
    .sort((a, b) => b.updatedAt - a.updatedAt));

  const edit = (item: AlbumCard | undefined) => {
    if (busy || !item) return;
    last.current = item.id;
    setCurrent(item);
  };

  const copy = async (card: AlbumCard) => {
    setError('');
    try {
      await navigator.clipboard.writeText(postcardCopy(card, locale !== 'en-US'));
      setCopied(card.id);
    } catch {
      setError(l('无法写入剪贴板。', 'Could not copy this excerpt.'));
    }
  };

  const remove = async (card: AlbumCard, undo = false) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (undo) {
        await changePostcard(undefined, card);
        insert(card);
        setRemoved(undefined);
      } else {
        await changePostcard(card, undefined);
        setCards(rows => rows.filter(item => item.id !== card.id));
        setRemoved(card);
      }
    } catch {
      setError(l('卡册有变化或保存失败，请重新读取。', 'Could not update the album. Try reloading it.'));
    } finally { setBusy(false); }
  };

  const locate = async ({ workspaceId, page }: AlbumCard) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (workspaceId.startsWith(LIBRARY_PREFIX)) {
        const paperId = workspaceId.slice(LIBRARY_PREFIX.length);
        const papers = await listLibraryPapers({ paperIds: [paperId], limit: 1 });
        if (!panel.current || useReadingDesk.getState().tab !== 'album') return;
        const paper = papers.find(item => item.id === paperId);
        if (!paper || !paperPdfPath(paper,storageDir)) {
          setError(l('找不到原 PDF。卡片和手记仍在这里。', 'The original PDF is unavailable. Your card is still here.'));
          return;
        }
        onOpenPaper(paper,page);
      } else if (canOpenLocal(workspaceId)) {
        onOpenLocal(workspaceId,page);
      } else {
        setError(l('请先在阅读器里打开原 PDF。', 'Reopen the original PDF in the reader first.'));
        return;
      }
      useReadingDesk.getState().open(null);
    } catch {
      setError(l('暂时无法打开原文。', 'Could not open the paper.'));
    } finally { setBusy(false); }
  };

  const search = l('搜索摘录、手记、论文或风景', 'Search excerpts, notes, papers or scenes');
  const removeTitle = l('从卡册移除', 'Remove from album');
  const copyTitle = l('带出处复制，不含手记', 'Copy with source, without notes');
  return (
    <div className="rx-album" ref={panel}>
      {(cards.length > 0 || query) && (
        <div className="rx-album-tools">
          <label className="rx-list-search">
            <Search size={15} />
            <input type="text" data-album-query value={query} placeholder={search} aria-label={search}
              onChange={event => setQuery(event.currentTarget.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' && query) { event.preventDefault(); setQuery(''); }
                if (event.key === 'Enter') edit(matches[0]);
              }} />
            {query && <button type="button" aria-label={l('清空', 'Clear')} onClick={() => setQuery('')}><X size={14} /></button>}
          </label>
          <button type="button" data-album-draw disabled={!matches.length || busy}
            onClick={() => edit(shuffledCard(matches,last.current))}>
            <Shuffle size={15} />{l('抽一张', 'Surprise me')}
          </button>
        </div>
      )}
      {error && (
        <div className="rx-album-status" role="alert">
          {error}
          <button type="button" data-album-retry onClick={() => setRetry(n => n+1)}>{l('重新读取', 'Reload')}</button>
        </div>
      )}
      {skipped > 0 && <p className="rx-album-status" role="alert">
        {l(skipped + ' 张卡片无法读取，已保留原数据。', 'Unreadable cards left untouched · ' + skipped)}
      </p>}
      {loading ? <div className="rx-list-empty">{l('正在翻开卡册…', 'Opening album…')}</div> :
        !matches.length ? (
          <div className="rx-album-empty">
            <BookHeart size={25} />
            {query ? l('没找到匹配的卡片。', 'No matching postcards.') : error ?
              l('请稍后再试。', 'Please try again.') :
              l('在 PDF 里选一句话，制作明信片，再点「收进卡册」。',
                'Select a passage in a PDF, create a postcard and choose Add to album.')}
          </div>
        ) : (
          <div className="rx-album-grid" ref={grid}>
            {matches.slice(0,limit).map(card => {
              const scene = l(...sceneNames[card.scene]);
              const date = new Date(card.createdAt).toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' });
              const openTitle = l('翻开卡片', 'Open postcard') + ' · ' + scene;
              const go = l('回到原文', 'Open paper');
              return (
                <article key={card.id} data-album-entry={card.id} data-window-scene={card.scene}>
                  <button type="button" className="rx-album-page" title={openTitle} data-album-edit
                    onClick={() => edit(card)}>
                    <span className="rx-album-print">
                      <SceneArt scene={card.scene} night={card.night} />
                    </span>
                    <span className="rx-album-quote">{card.excerpt}</span>
                    {card.note && <span className="rx-album-thought">{card.note}</span>}
                    <span className="rx-album-title" title={card.title}>{card.title}</span>
                  </button>
                  <footer>
                    <button type="button" data-album-locate disabled={busy} onClick={() => void locate(card)} title={go}>
                      {card.page ? 'p.' + card.page : go}<ArrowUpRight size={13} />
                    </button>
                    <span title={date}>{card.edited ? l('摘录有改动', 'Edited') : date}</span>
                    <button type="button" data-album-copy title={copyTitle} aria-label={copyTitle} onClick={() => void copy(card)}>
                      {card.id === copied ? <Check size={15} /> : <Copy size={14} />}
                    </button>
                    <button type="button" data-album-delete title={removeTitle} aria-label={removeTitle}
                      disabled={busy} onClick={() => void remove(card)}><Trash2 size={14} /></button>
                  </footer>
                </article>
              );
            })}
            {limit < matches.length && (
              <button type="button" data-album-more onClick={() => setLimit(n => n+batch)}>
                {l('再翻几张', 'Show more')} · {limit} / {matches.length}
              </button>
            )}
          </div>
        )}
      {removed && (
        <div className="rx-album-status" role="status">
          {l('已移出卡册', 'Postcard removed')}
          <button type="button" data-album-undo disabled={busy} onClick={() => void remove(removed,true)}>
            <Undo2 size={14} />{l('撤销', 'Undo')}
          </button>
          <button type="button" aria-label={l('收起', 'Dismiss')} onClick={() => setRemoved(undefined)}><X size={14} /></button>
        </div>
      )}
      {current && <ReadingPostcard key={current.id} source={current} workspaceId={current.workspaceId}
        initial={current} onStored={insert} onClose={() => setCurrent(undefined)} />}
    </div>
  );
}
