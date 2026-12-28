import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, CircleCheck, CircleHelp, Copy, Quote, TextSearch } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { DocumentChatAttachment } from '../../types/reader';
import type { BuddyEvidence, EvidenceExcerpt } from './buddyEvidence';
import { buildQaAnchorKey, type QaPassageHoverPayload } from './qaPdfMatchEngine';
import './buddyEvidence.css';

interface EvidenceProps {
  items: BuddyEvidence[];
  onCopy?: () => Promise<void>;
  onReviewClaims?: () => void;
  focused?: boolean;
  review?: { index: number };
  messageId: string;
  onJump?: (target: QaPassageHoverPayload) => void;
  onPage?: (page: number) => void;
  onQuote?: (attachment: DocumentChatAttachment) => void;
}

export function BuddyEvidencePanel({ items, review, messageId, onJump, onQuote, onPage, onCopy, onReviewClaims, focused }: EvidenceProps) {
  const l = useLocaleText();
  const id = useId();
  const [open, setOpen] = useState(!!focused);
  const panel = useRef<HTMLDivElement>(null);
  const [copyState, setCopyState] = useState<'ready' | 'saved' | 'failed'>('ready');
  useEffect(() => {
    if (copyState === 'ready') return;
    const timer = window.setTimeout(() => setCopyState('ready'), 1800);
    return () => window.clearTimeout(timer);
  }, [copyState]);
  // Under load an animation frame can run before React commits the expanded
  // panel. Focus only after the requested row really exists in the DOM.
  const lastReview = useRef<typeof review>();
  useLayoutEffect(() => {
    if (review) setOpen(true);
  }, [review]);
  useLayoutEffect(() => {
    if (!open || !review || review === lastReview.current) return;
    const entry = panel.current?.querySelectorAll<HTMLElement>('[data-evidence]')[review.index];
    if (!entry) return;
    lastReview.current = review;
    entry.focus({ preventScroll: true });
    entry.scrollIntoView({ block: 'nearest' });
  }, [open, review]);
  const pending = items.some(item => item.status === 'pending');
  if (!items.length && !onReviewClaims) return null;
  const matched = items.filter(item => item.status === 'matched').length;
  const uncertain = items.length - matched;

  const jump = (excerpt: EvidenceExcerpt) => {
    const pageNumber = excerpt.page;
    const anchorKey = buildQaAnchorKey(pageNumber, excerpt.match);
    onJump?.({
      text: excerpt.match, messageId, anchorKey, label: 'p.' + pageNumber,
      sourceAnchors: [{ pageNumber, anchorKey, quote: excerpt.match }],
    });
  };

  const quote = (excerpt: EvidenceExcerpt) => {
    const source = [excerpt.before, excerpt.match, excerpt.after].join('').replace(/^…|…$/g, '').trim();
    onQuote?.({
      id: crypto.randomUUID(), kind: 'quote', mimeType: 'text/plain',
      name: l('原文 · 第 ' + excerpt.page + ' 页', 'Source · p.' + excerpt.page),
      textContent: source, summary: excerpt.match, size: new Blob([source]).size,
      pdfLocation: { pageNumber: excerpt.page },
    });
  };

  return (
    <div className="pq-evidence" data-uncertain={(!pending && uncertain > 0) || undefined}>
      {!focused && <div className="rx-source-tools">
      {items.length > 0 && <button type="button" className="pq-evidence-toggle" aria-expanded={open}
        aria-controls={open ? id : undefined} onClick={() => setOpen(value => !value)}>
        <TextSearch size={14} strokeWidth={1.8} />
        <span>{l('核对原文', 'Check sources')}</span>
        <span className="pq-evidence-tally">
          {pending ? l('读取中…', 'Reading…') : uncertain
            ? l(uncertain + ' 处待核对', uncertain + ' to check')
            : l(matched + ' 处引文匹配', matched + ' matched')}
        </span>
        <ChevronDown size={13} className={open ? 'rotate-180' : ''} />
      </button>}
      {onReviewClaims && (
        <button type="button" data-review-claims aria-haspopup="dialog" onClick={onReviewClaims}>
          {l('逐句核对', 'Review sentences')}
        </button>
      )}
      </div>}
      {open && (
        <div ref={panel} id={id} className="pq-evidence-body">
          {items.map(({ anchor, status, excerpt, alternatives }, i) => {
            const matchedHere = status === 'matched';
            const page = anchor.pageNumber!;
            const label = {
              matched: l('原页引文匹配', 'Found on cited page'),
              elsewhere: l('原标 p.' + page + '，仅在此页找到', 'Cited p.' + page + ', found here instead'),
              multiple: l('原页未找到，多页有相同文字', 'Not on cited page, multiple matches'),
              pending: l('正在读取文本', 'Reading text'),
              unreadable: l('该页无可读文本或页码无效', 'No readable text or invalid page'),
              short: l('引文太短，需手动核对', 'Too short to verify'),
              missing: l('未找到相同原文', 'No matching text'),
            }[status];
            return (
              <div key={i} className="pq-evidence-entry" data-evidence={status} tabIndex={-1}>
                <div className="pq-evidence-meta">
                  <button type="button" className="pq-evidence-jump" disabled={excerpt ? !onJump : !onPage}
                    onClick={() => excerpt ? jump(excerpt) : onPage?.(page)}
                    title={l('在 PDF 中查看', 'View in PDF')}>
                    p.{excerpt?.page ?? page} <ArrowUpRight size={12} />
                  </button>
                  <span>{matchedHere ? <CircleCheck size={12} /> : <CircleHelp size={12} />}{label}</span>
                  {onQuote && excerpt && (
                    <button type="button" className="pq-evidence-quote" onClick={() => quote(excerpt)}
                      title={l('引用这句原文继续提问', 'Quote this sentence in the composer')}>
                      <Quote size={12} />{l('追问', 'Quote')}
                    </button>
                  )}
                </div>
                {excerpt
                  ? <p>{excerpt.before}<mark>{excerpt.match}</mark>{excerpt.after}</p>
                  : <p>{l('回答引用的文字', 'Text cited by the answer')} · “{anchor.quote}”</p>}
                {alternatives && <div className="pq-evidence-alternatives">
                  {alternatives.map(number => <button type="button" key={number} disabled={!onJump}
                    onClick={() => jump({ page: number, match: anchor.quote, before: '', after: '' })}>
                    p.{number} <ArrowUpRight size={12} />
                  </button>)}
                </div>}
              </div>
            );
          })}
          {onCopy && <div className="pq-evidence-caption">
            <span>{l('仅核对引文与页码，结论需结合上下文判断。', 'Text matches only. Check the context before relying on a claim.')}</span>
            <button type="button" className="pq-copy-sources" disabled={pending}
              onClick={() => void onCopy().then(() => setCopyState('saved'), () => setCopyState('failed'))}>
              {copyState === 'saved' ? <Check size={13} /> : <Copy size={13} />}
              <span aria-live="polite">{copyState === 'saved' ? l('已复制', 'Copied') : copyState === 'failed'
                ? l('复制失败', 'Copy failed') : l('带出处复制', 'Copy with sources')}</span>
            </button>
          </div>}
        </div>
      )}
    </div>
  );
}
