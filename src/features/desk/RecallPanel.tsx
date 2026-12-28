import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Eye, Layers, RefreshCw, RotateCcw, Trash2, Undo2 } from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import { listLibraryPapers } from '../../services/library';
import { loadPaperHistoryMap } from '../../utils/paperHistory';
import { paperPdfPath } from '../literature/literatureUi';
import { MarkdownPreview } from '../reader/assistantSidebarPrimitives';
import { stripQaSourceAnchors } from '../reader/qaPdfMatchEngine';
import type { DeskProps } from './ReadingDeskPanel';
import { LIBRARY_PREFIX } from './readingDesk';
import { collectRecall, nextRecall, recallKey, reviewDays, type RecallCard, type RecallContent } from './recall';
import { useReadingDesk } from './useReadingDesk';
import { useRecall } from './useRecall';
import './recall.css';

function readQuestions() {
  const { cards } = useRecall.getState();
  return cards.length ? collectRecall(cards, loadPaperHistoryMap()) : new Map<string, RecallContent>();
}

export default function RecallPanel({ storageDir, onOpenPaper, canOpenLocal, onOpenLocal }: DeskProps) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const { cards, failed, setCard } = useRecall();
  const [questions, setQuestions] = useState(readQuestions);
  const [now, setNow] = useState(Date.now);
  const [browse, setBrowse] = useState(false);
  const [selected, setSelected] = useState(() => useReadingDesk.getState().focusCard ?? '');
  const [revealed, setRevealed] = useState('');
  const [undo, setUndo] = useState<RecallCard>();
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState('');
  const panel = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const sorted = useMemo(() => [...cards].sort((a, b) => a.due - b.due || a.added - b.added), [cards]);
  const due = sorted.filter(card => card.due <= now);
  const later = sorted[due.length]?.due;
  const stack = browse ? sorted : due;
  const index = Math.max(0, stack.findIndex(card => recallKey(card) === selected));
  const card = stack[index];
  const id = card ? recallKey(card) : '';
  const content = questions.get(id);
  const flipped = id !== '' && id === revealed;
  const days = card ? reviewDays(card) : 1;
  const missing = cards.some(item => !questions.has(recallKey(item)));

  // A completed answer is saved after a short debounce. Re-read once if the
  // deck was opened immediately. Never attach another turn to a missing card.
  useEffect(() => {
    if (!missing) return;
    const retry = window.setTimeout(() => setQuestions(readQuestions()), 550);
    return () => window.clearTimeout(retry);
  }, [missing, cards]);

  useEffect(() => {
    if (later === undefined) return;
    const refresh = () => setNow(Date.now());
    const timer = window.setTimeout(refresh, Math.min(86_400_000, Math.max(0, later - Date.now()) + 40));
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [later, now]);

  useLayoutEffect(() => {
    setOpenError('');
    if (page.current) page.current.scrollTop = 0;
    panel.current?.focus({ preventScroll: true });
  }, [id, flipped, browse]);

  const show = (item?: RecallCard) => {
    setSelected(item ? recallKey(item) : '');
    setRevealed('');
  };
  const move = (step: number) => show(stack[(index + step + stack.length) % stack.length]);
  const grade = (remembered: boolean | null) => {
    if (!card || opening) return;
    const time = Date.now();
    if (!setCard(card, remembered === null ? null : nextRecall(card, remembered, time))) return;
    setUndo(card);
    setNow(time);
    show(stack.length > 1 ? stack[(index + 1) % stack.length] : undefined);
  };

  const locate = async () => {
    if (!content || opening) return;
    const { workspaceId, sessionId, messageId, page: target, question } = content;
    const link = { workspaceId, sessionId, messageId, question, page: target };
    setOpening(true);
    setOpenError('');
    try {
      if (workspaceId.startsWith(LIBRARY_PREFIX)) {
        const paperId = workspaceId.slice(LIBRARY_PREFIX.length);
        const papers = await listLibraryPapers({ paperIds: [paperId], limit: 1 });
        const paper = papers.find(p => p.id === paperId);
        if (!panel.current || useReadingDesk.getState().tab !== 'recall') return;
        if (!paper || !paperPdfPath(paper, storageDir)) {
          setOpenError(l('文库里已找不到原 PDF。', 'The original PDF is unavailable.'));
          return;
        }
        onOpenPaper(paper, target, link);
      } else if (canOpenLocal(workspaceId)) {
        onOpenLocal(workspaceId, target, link);
      } else {
        setOpenError(l('请先在阅读器里打开原 PDF。', 'Reopen the original PDF in the reader first.'));
        return;
      }
      useReadingDesk.getState().open(null);
    } catch {
      setOpenError(l('未能打开原文，请稍后重试。', 'Could not open this paper. Try again.'));
    } finally {
      setOpening(false);
    }
  };

  const next = later && new Date(later);
  const scheduled = next && next.toLocaleString(locale, next.getHours() || next.getMinutes()
    ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' });
  const source = [content?.title, content?.heading].filter(Boolean).join(' · ');
  return (
    <div className="rx-recall" tabIndex={-1} ref={panel} onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.repeat || event.ctrlKey || event.altKey || event.metaKey || opening || !card) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        if (stack.length > 1) move(event.key === 'ArrowLeft' ? -1 : 1);
      } else if (event.key === ' ' && event.target === panel.current && content) {
        event.preventDefault();
        setRevealed(flipped ? '' : id);
      } else if (flipped && !browse && (event.key === '1' || event.key === '2')) {
        event.preventDefault();
        grade(event.key === '2');
      }
    }}>
      {cards.length > 0 && (
        <div className="rx-recall-top">
          <div>
            <button type="button" aria-pressed={!browse} data-review="due" disabled={opening}
              onClick={() => { setBrowse(false); show(); }}>{l('待复习', 'Due')} {due.length}</button>
            <button type="button" aria-pressed={browse} data-review="all" disabled={opening}
              onClick={() => { setBrowse(true); show(); }}>{l('全部', 'All')} {cards.length}</button>
          </div>
          {stack.length > 1 && (
            <div>
              <button type="button" onClick={() => move(-1)} disabled={opening} aria-label={l('上一张', 'Previous card')}><ChevronLeft size={16} /></button>
              <span>{index + 1} / {stack.length}</span>
              <button type="button" onClick={() => move(1)} disabled={opening} aria-label={l('下一张', 'Next card')}><ChevronRight size={16} /></button>
            </div>
          )}
        </div>
      )}
      <div className="rx-recall-page" ref={page}>
        {!cards.length ? (
          <div className="rx-list-empty">
            <Layers size={26} />
            <h3>{l('给自己留一道题', 'Save a question for later')}</h3>
            <p>{l('在 Buddy 的回答下点「加入回想卡」，下次可以先自己想一遍。', 'Choose Add to recall cards below a Buddy answer. Try answering it yourself next time.')}</p>
          </div>
        ) : !card ? (
          <div className="rx-list-empty" role="status">
            <Check size={24} />
            <h3>{l('这轮复习完啦', 'All caught up')}</h3>
            <p>{scheduled && l('下一张在 ' + scheduled + ' 等你。', 'Next card due ' + scheduled + '.')}</p>
            <button type="button" onClick={() => { setBrowse(true); show(); }}>{l('随时翻翻', 'Browse cards')}</button>
          </div>
        ) : !content ? (
          <div className="rx-list-empty" role="status">
            <h3>{l('找不到这段问答', 'This chat is unavailable')}</h3>
            <p>{l('原回答可能已被编辑或删除。', 'The original reply may have been edited or deleted.')}</p>
            <button type="button" onClick={() => setQuestions(readQuestions())}><RefreshCw size={14} /> {l('重新读取', 'Reload')}</button>
          </div>
        ) : (
          <article key={id}>
            <div className="rx-recall-source">
              {content.page && <span>p.{content.page}</span>}
              <small title={source}>{source}</small>
            </div>
            <h3 aria-live="polite">{content.question}</h3>
            {flipped ? (
              <div className="rx-recall-answer">
                <h4>{l('Buddy 当时的回答', 'Buddy’s original answer')}</h4>
                <MarkdownPreview content={stripQaSourceAnchors(content.answer)} components={{
                  img: ({ alt }) => <span>{alt}</span>, a: ({ children }) => <span>{children}</span>,
                }} />
              </div>
            ) : (
              <p className="rx-recall-hint">{l('先想一想，再看看当时的回答。', 'Think it through before revealing the answer.')}</p>
            )}
          </article>
        )}
      </div>
      {content && card && (
        <div className="rx-recall-actions">
          {!flipped || browse ? (
            <button className="rx-desk-action" type="button" data-flip onClick={() => setRevealed(flipped ? '' : id)}>
              <Eye size={15} />{flipped ? l('收起回答', 'Hide answer') : l('翻开回答', 'Show answer')}
              <kbd>{l('空格', 'Space')}</kbd>
            </button>
          ) : (
            <>
              <button type="button" data-rate="again" disabled={opening} onClick={() => grade(false)}>
                <RotateCcw size={14} />{l('再想想 · 10 分钟', 'Again · 10 min')}<kbd>1</kbd>
              </button>
              <button type="button" className="rx-desk-action" data-rate="good" disabled={opening} onClick={() => grade(true)}>
                <Check size={15} />{l('想起来了', 'Got it')} · {days === 1 ? l('明天', 'Tomorrow') : l(days + ' 天后', days + ' days')}<kbd>2</kbd>
              </button>
            </>
          )}
        </div>
      )}
      {(failed || openError) && <p role="alert">{failed ? l('保存失败，请检查存储空间。', 'Could not save. Check storage.') : openError}</p>}
      <div className="rx-desk-footer">
        {undo ? (
          <button type="button" disabled={opening} onClick={() => {
            if (!setCard(undo, undo)) return;
            show(undo);
            setUndo(undefined);
          }}><Undo2 size={14} />{l('撤销', 'Undo')}</button>
        ) : <span>{browse ? l('浏览不改变排期', 'Browsing keeps your schedule') : l('本机复习，不调用模型', 'Local review · No AI calls')}</span>}
        {content && <button type="button" data-locate-recall disabled={opening} onClick={() => void locate()}>
          {l('回到原问答', 'Go to chat')}<ArrowUpRight size={14} />
        </button>}
        {card && <button type="button" disabled={opening} data-remove-recall onClick={() => grade(null)}
          aria-label={l('移出回想卡', 'Remove card')} title={l('移出回想卡，保留原问答', 'Remove card and keep the chat')}><Trash2 size={14} /></button>}
      </div>
    </div>
  );
}
