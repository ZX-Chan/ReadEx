import {
  useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import {
  ArrowUpRight, BookOpen, Check, ChevronLeft, ChevronRight, Copy, Expand, FileText,
  Image as Picture, Maximize, Minus, Pin, Plus, Quote, Scan, Sigma, Table2, X,
} from 'lucide-react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { DocumentChatAttachment } from '../../types/reader';
import { useLocaleText } from '../../i18n/uiLanguage';
import { referenceLabel, type PaperReference, type ReferencePlace } from './pdfReferenceIndex';
import { renderReferencePage, type RenderedReferencePage } from './pdfReferenceRender';
import { fullPage, referenceBounds, type ReferenceBounds } from './pdfReferenceBounds';
import { pdfCanvasAttachment, type PdfArea } from './pdfCanvasAttachment';
import { referencePopupPosition } from './pdfReferencePosition';
import { PdfReferenceCanvas, ReferenceBitmap } from './PdfReferenceCanvas';

interface PreviewProps {
  item: PaperReference;
  pdf: PDFDocumentProxy;
  anchor?: DOMRect;
  panel?: DOMRect;
  group?: PaperReference[];
  onDismiss: () => void;
  onEnter: () => void;
  onLeave: () => void;
  onOpen: (item: PaperReference) => void;
  onLocate: (place: ReferencePlace, ratio?: number) => void;
  onAttach?: (attachment: DocumentChatAttachment) => void;
  onPin: (shot: DocumentChatAttachment) => void;
}

const icons = { figure: Picture, table: Table2, equation: Sigma, citation: BookOpen };

function usePage(pdf: PDFDocumentProxy, page: number) {
  const [state, setState] = useState<{ pdf: PDFDocumentProxy; page: number; result?: RenderedReferencePage }>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void renderReferencePage(pdf, page, signal).then(result => {
      if (!signal.aborted) setState({ pdf, page, result });
    }).catch(() => {
      if (!signal.aborted) setState({ pdf, page });
    });
    return () => controller.abort();
  }, [pdf, page]);
  if (!state || state.page !== page || state.pdf !== pdf) return;
  return state.result ?? null;
}

function useLabels(item: PaperReference) {
  const l = useLocaleText();
  const name = l(referenceLabel(item), referenceLabel(item, true));
  const label = name + ' · p.' + item.page;
  const quote = {
    figure: l('引用图注', 'Quote caption'),
    table: l('引用表题', 'Quote title'),
    equation: l('引用公式', 'Quote equation'),
    citation: l('引用条目', 'Quote entry'),
  }[item.kind];
  return { name, label, quote };
}

interface Tools {
  item: PaperReference;
  canvas?: HTMLCanvasElement;
  bounds: ReferenceBounds;
  message: string;
  onQuote?: () => void;
  onJump: () => void;
}

export function PdfReferencePreview(props: PreviewProps) {
  const { pdf, item, anchor, group, onDismiss, onEnter, onLeave, onOpen, onLocate, onAttach, onPin } = props;
  const l = useLocaleText();
  const { name, label, quote } = useLabels(item);
  const [crop, setCrop] = useState(false);
  const page = usePage(pdf, item.page);
  const bounds = useMemo(() => page ? referenceBounds(page.lines, item) : { preview: fullPage }, [item, page]);
  const message = page === null ? l('预览无法加载，可直接前往原文', 'Preview unavailable. Open the source instead.')
    : l('正在读取原页…', 'Loading page…');
  const [failedPin, setFailedPin] = useState(false);
  const pin = (rect: PdfArea) => {
    if (!page) return;
    const shot = pdfCanvasAttachment(page.canvas, rect, item.page, label + '.png');
    if (shot) onPin(shot);
    else setFailedPin(true);
  };
  const onQuote = onAttach && (() => onAttach({
    id: crypto.randomUUID(), kind: 'quote', name: label, textContent: item.text, mimeType: 'text/plain',
    size: item.text.length, summary: item.text.replace(/\s+/g, ' ').slice(0, 86),
    pdfLocation: { pageNumber: item.page },
  }));
  const onJump = () => onLocate(item, bounds.preview === fullPage ? undefined :
    bounds.preview.top + bounds.preview.height / 2);
  const Icon = icons[item.kind];
  if (!group && anchor && props.panel) {
    return (
      <div data-ref-preview role="dialog" aria-label={label} className="pq-ref-popup"
        onMouseEnter={onEnter} onMouseLeave={onLeave} style={referencePopupPosition(anchor, props.panel)}>
        <header>
          <Icon size={15} /><strong>{name}</strong><span>p.{item.page}</span>
          <button type="button" data-ref-jump onClick={onJump}>{l('看原文', 'Source')}<ArrowUpRight size={13} /></button>
        </header>
        {item.kind === 'citation' || page === null ? (
          <p className="pq-ref-excerpt">{item.text}</p>
        ) : (
          <button type="button" className="pq-ref-picture" onClick={() => onOpen(item)}
            title={l('放大预览', 'Enlarge preview')}>
            {page ? <ReferenceBitmap page={page.canvas} area={bounds.preview} label={label} /> : message}
          </button>
        )}
        <footer>
          <button type="button" data-ref-expand onClick={() => onOpen(item)}>
            <Expand size={14} />{l('展开预览', 'Expand')}
          </button>
          {page && item.kind !== 'citation' && (
            <button type="button" data-ref-pin onClick={() => pin(bounds.preview)}
              title={l('留在旁边对照，翻页后仍可查看', 'Keep this preview visible while scrolling')}>
              <Pin size={14} />{l('钉在旁边', 'Pin')}
            </button>
          )}
          {onQuote && <button type="button" data-ref-quote onClick={onQuote}
            title={l('只把原文文字加到草稿', 'Add the original text to your draft')}>
            <Quote size={14} />{quote}
          </button>}
        </footer>
        {failedPin && <p role="alert">{l('未能截取原图', 'Could not capture this image')}</p>}
      </div>
    );
  }
  if (!group) return null;
  return (
    <ReferenceDialog {...{ item, group, onOpen, onDismiss, label, crop }} onCancelCrop={() => setCrop(false)}>
      <Inspector key={item.page + ':' + item.offset} {...{ item, bounds, message, onQuote, onJump, onAttach, onLocate, crop, setCrop }}
        canvas={page?.canvas} pin={pin} failedPin={failedPin} />
    </ReferenceDialog>
  );
}

function ReferenceDialog({ item, group, onOpen, onDismiss, label, children, crop, onCancelCrop }: {
  crop: boolean; onCancelCrop: () => void;
  item: PaperReference; group: PaperReference[]; onOpen: PreviewProps['onOpen'];
  onDismiss: () => void; label: string; children: ReactNode;
}) {
  const l = useLocaleText();
  const ref = useRef<HTMLDialogElement>(null);
  const escape = crop ? onCancelCrop : onDismiss;
  const position = group.indexOf(item);
  const Icon = icons[item.kind];
  const previous = group[position - 1], next = group[position + 1];
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} role="dialog" aria-modal="true" data-ref-preview aria-label={label}
      className="pq-ref-dialog" onCancel={event => { event.preventDefault(); escape(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const r = event.currentTarget.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) onDismiss();
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          escape();
        } else if (!crop && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
          const target = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : null;
          if (target) { event.preventDefault(); onOpen(target); }
        }
      }}>
      <header>
        <Icon size={17} /><strong aria-live="polite">{label}</strong>
        {group.length > 1 && (
          <div className="pq-ref-switch">
            <button type="button" onClick={() => onOpen(previous)} disabled={crop || !previous} data-ref-prev
              title={l('上一项', 'Previous') + ' (←)'}><ChevronLeft size={16} /></button>
            <span>{position + 1} / {group.length}</span>
            <button type="button" onClick={() => onOpen(next)} disabled={crop || !next} data-ref-next
              title={l('下一项', 'Next') + ' (→)'}><ChevronRight size={16} /></button>
          </div>
        )}
        <button type="button" onClick={onDismiss} data-ref-close title={l('关闭', 'Close') + ' (Esc)'}><X size={17} /></button>
      </header>
      {children}
    </dialog>
  );
}

function Inspector({ item, canvas, bounds, message, onQuote, onJump, onAttach, onLocate, crop, setCrop, pin, failedPin }:
  Tools & Pick<PreviewProps, 'onAttach' | 'onLocate'> & {
    crop: boolean; setCrop: (value: boolean) => void;
    pin: (rect: PdfArea) => void; failedPin: boolean;
  }) {
  const l = useLocaleText();
  const { label, quote } = useLabels(item);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [whole, setWhole] = useState(false);
  const [selection, setSelection] = useState<PdfArea>();
  const [zoom, setZoom] = useState(1);
  const area = whole ? fullPage : bounds.preview;
  const ready = !!(selection && canvas && selection.width * canvas.width >= 18 && selection.height * canvas.height >= 18);
  const title = {
    figure: l('图注', 'Figure caption'), table: l('表题', 'Table title'),
    equation: l('公式原文', 'Equation text'), citation: l('参考文献', 'Reference'),
  }[item.kind];
  const addCrop = () => {
    if (!ready || !canvas || !selection || !onAttach) return;
    const result = pdfCanvasAttachment(canvas, selection, item.page, label + '.png');
    if (result) onAttach(result);
    else setError(l('无法获取图片，请重新框选。', 'Could not capture the image. Try again.'));
  };
  const cancelCrop = () => { setCrop(false); setSelection(undefined); setError(''); };
  return (
    <div className="pq-ref-content">
      <section className="pq-ref-viewer">
        {canvas ? <PdfReferenceCanvas page={canvas} marker={whole ? bounds.caption : undefined} {...{
          area, label, zoom, crop, selection: crop ? selection : undefined, onSelect: setSelection,
        }} /> : <div className="pq-ref-pending" role="status">{message}</div>}
        <div className="pq-ref-tools">
          {bounds.caption && <button type="button" data-ref-whole aria-pressed={whole} onClick={() => {
            setWhole(!whole); setZoom(1); cancelCrop();
          }}>
            {whole ? <Scan size={14} /> : <FileText size={14} />}
            {whole ? l('返回局部', 'Detail') : l('查看整页', 'Full page')}
          </button>}
          {canvas && !bounds.caption && <span>{l('原始页面', 'Original page')}</span>}
          <button type="button" data-ref-pin disabled={!canvas || (crop && !ready)}
            onClick={() => pin(crop && selection ? selection : area)}
            title={l('钉在旁边，不会加入提问草稿', 'Pin for comparison without adding it to your draft')}>
            <Pin size={14} />
            {crop ? l('钉住选区', 'Pin crop') : area === fullPage ? l('钉住整页', 'Pin page') : l('钉在旁边', 'Pin')}
          </button>
          <div className="pq-ref-zoom">
            <button type="button" data-ref-minus disabled={!canvas || zoom <= 1}
              title={l('缩小', 'Zoom out')} onClick={() => setZoom(n => n - .25)}><Minus size={14} /></button>
            <button type="button" data-ref-fit title={l('适应窗口', 'Fit to window')} onClick={() => setZoom(1)}>
              {zoom === 1 ? <Maximize size={13} /> : Math.round(zoom * 100) + '%'}
            </button>
            <button type="button" data-ref-plus disabled={!canvas || zoom >= 4}
              title={l('放大', 'Zoom in')} onClick={() => setZoom(n => n + .25)}><Plus size={14} /></button>
          </div>
        </div>
      </section>
      <aside>
        <div className="pq-ref-details">
          <h3>{title}
            <button type="button" title={l('复制原文', 'Copy text')} onClick={async () => {
              try { await navigator.clipboard.writeText(item.text); setError(''); setCopied(true); }
              catch { setError(l('请选中原文后复制。', 'Select the text to copy it.')); }
            }}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>
          </h3>
          <p>{item.text}</p>
          {item.kind === 'equation' && <small>{l('提取的符号可能不全，以原页为准。', 'Check extracted symbols against the page.')}</small>}
          {item.mentions.length > 0 && (
            <div className="pq-ref-mentions">
              <h3>{l('正文提及', 'Mentioned on')}<span>{item.mentions.length}</span></h3>
              {item.mentions.map(place => (
                <button type="button" key={place.page} data-ref-mention={place.page} onClick={() => onLocate(place)}>
                  <b>p.{place.page}</b>
                  <span>{place.emphasis ? (
                    <>{place.text.slice(0, place.emphasis[0])}<mark>{place.text.slice(...place.emphasis)}</mark>{place.text.slice(place.emphasis[1])}</>
                  ) : place.text}</span>
                  <ArrowUpRight size={13} />
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="pq-ref-actions">
          {(error || failedPin) && <div role="alert">{error || l('未能截取原图，请重新框选。', 'Could not capture this image. Try a new crop.')}</div>}
          {crop ? (
            <>
              <small role="status">{ready
                ? l('可移动选区或拖动四角。只添加框内图片。', 'Move or resize the selection. Only the selected image will be added.')
                : l('在原页上拖动，框出想问的部分。', 'Drag over the part of the page you want to discuss.')}</small>
              <div>
                <button type="button" data-ref-cancel onClick={cancelCrop}>{l('取消', 'Cancel')}</button>
                <button type="button" data-ref-confirm disabled={!ready} className="pq-ref-primary" onClick={addCrop}>
                  <Plus size={15} />{l('添加截图', 'Add crop')}
                </button>
              </div>
            </>
          ) : (
            <>
              <button type="button" data-ref-jump onClick={onJump}>
                {l('前往第 ' + item.page + ' 页', 'Go to page ' + item.page)}<ArrowUpRight size={14} />
              </button>
              {onAttach && onQuote && (
                <>
                  <div>
                    <button type="button" data-ref-crop disabled={!canvas} onClick={() => { setSelection(undefined); setError(''); setCrop(true); }}>
                      <Scan size={14} />{l('框选原图', 'Crop')}
                    </button>
                    <button type="button" data-ref-quote className="pq-ref-primary" onClick={onQuote}>
                      <Quote size={14} />{quote}
                    </button>
                  </div>
                  <small>{l('加入提问草稿，发送前可修改。', 'Add to your draft. Review before sending.')}</small>
                </>
              )}
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
