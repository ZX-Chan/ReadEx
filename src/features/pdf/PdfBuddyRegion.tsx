import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { pdfCanvasAttachment } from './pdfCanvasAttachment';
import { findQuoteFragments, highlightQuote } from './pdfQuoteHighlight';
import { Pin, ScanLine, X } from 'lucide-react';
import type { DocumentChatAttachment, PdfCropTarget } from '../../types/reader';
import type { ReadingPosition } from '../reader/buddyContext';
import { useLocaleText } from '../../i18n/uiLanguage';
import { GUIDE_MOVE, guidedHit, readingLineDistance, type GuidePoint, type VisibleSegment } from './readingGuide';

type Rect = { left: number; top: number; width: number; height: number };
type Drag = { x: number; y: number; page: number; host: HTMLElement; bounds: DOMRect; pointer: number };

export interface PdfBuddyProps {
  guideQuote?: { page: number; text: string };
  cropRequested?: PdfCropTarget;
  onCropRequestedChange?: (target: PdfCropTarget) => void;
  onPdfCrop?: (attachment: DocumentChatAttachment, origin?: 'reference' | 'pin') => void;
  onReadingPosition?: (position: ReadingPosition) => void;
}

function selectionRect(drag: Drag, event: PointerEvent): Rect {
  const rect = drag.bounds;
  const x = Math.max(rect.left, Math.min(rect.right, event.clientX));
  const y = Math.max(rect.top, Math.min(rect.bottom, event.clientY));
  return { left: Math.min(x, drag.x), top: Math.min(y, drag.y), width: Math.abs(x - drag.x), height: Math.abs(y - drag.y) };
}

function cropCanvas(drag: Drag, area: Rect, name: string): DocumentChatAttachment | null {
  // PDF.js replaces its canvas when a high-resolution render finishes.
  const { host, page, bounds: rect } = drag;
  const canvas = host.querySelector<HTMLCanvasElement>('.canvasWrapper canvas');
  if (!canvas?.isConnected || !rect.width || !rect.height || !canvas.width || !canvas.height) return null;
  const current = canvas.getBoundingClientRect();
  if (Math.abs(current.width - rect.width) > 2 || Math.abs(current.height - rect.height) > 2 ||
      Math.abs(current.left - rect.left) > 2 || Math.abs(current.top - rect.top) > 2) return null;
  const x = (area.left - rect.left) / rect.width;
  const y = (area.top - rect.top) / rect.height;
  const w = area.width / rect.width;
  const h = area.height / rect.height;
  return pdfCanvasAttachment(canvas, { left: x, top: y, width: w, height: h }, page, name);
}

export function PdfBuddyRegion({
  containerRef, page, pageCount, active, textVersion, guidePoint, guideQuote, cropRequested, onCropRequestedChange, onPdfCrop,
  onPin, replacing, onReadingPosition,
}: PdfBuddyProps & {
  containerRef: RefObject<HTMLDivElement>;
  onPin: (shot: DocumentChatAttachment) => void;
  replacing: boolean;
  guidePoint?: RefObject<GuidePoint>;
  page: number;
  pageCount: number;
  textVersion: number;
  active: boolean;
}) {
  const l = useLocaleText();
  const [area, setArea] = useState<Rect | null>(null);
  const [error, setError] = useState('');
  const errorRef = useRef(error);
  errorRef.current = error;

  const quotePage = guideQuote?.page;
  const quoteText = guideQuote?.text;
  useEffect(() => {
    if (!active || !guidePoint || !quoteText || !quotePage) return;
    const layer = containerRef.current?.querySelector('.page[data-page-number="' + quotePage + '"] .textLayer');
    if (!layer) return;
    // Keep the normal PDF selection intact. Ambiguous matches, including a
    // sentence repeated in both columns, are never underlined by the guide.
    const spans = [...layer.querySelectorAll<HTMLElement>('span')]
      .filter(span => !span.childElementCount && span.textContent?.trim());
    const parts = findQuoteFragments(spans.map(span => span.textContent!), quoteText, true);
    return highlightQuote(spans, parts, 'guide');
  }, [active, containerRef, guidePoint, quotePage, quoteText, textVersion]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !active || !onReadingPosition) return;
    let timer = 0;
    const measure = () => {
      const view = container.getBoundingClientRect();
      if (view.width <= 0 || view.height <= 0) return;
      // The saved scroll anchor is near the top edge. For questions we want
      // the page at the reading line, including when a page break is visible.
      const guide = guidePoint?.current;
      const middleY = view.top + view.height * (guide?.y ?? .5);
      const middleX = view.left + view.width * (guide?.x ?? .5);
      const center = document.elementsFromPoint(middleX, middleY)
        .find(el => container.contains(el) && el.matches('.page[data-page-number]'));
      const host = center ?? container.querySelector<HTMLElement>('.page[data-page-number="' + page + '"]');
      if (!(host instanceof HTMLElement) || !host.offsetHeight) return;
      const rect = host.getBoundingClientRect();
      if (rect.bottom <= view.top || rect.top >= view.bottom) return;
      const middle = Math.max(rect.top, Math.min(middleY, rect.bottom));
      let needle = '';
      let nearest = Infinity;
      const segments: VisibleSegment[] = [];
      let target: VisibleSegment | undefined;
      let targetNode: HTMLElement | undefined;
      const spans = host.querySelectorAll<HTMLElement>('.textLayer span');
      for (const span of spans) {
        if (span.childElementCount || !span.textContent?.trim()) continue;
        const line = span.getBoundingClientRect();
        if (line.bottom < view.top || line.top > view.bottom || line.right < view.left || line.left > view.right) continue;
        const label = span.textContent.trim();
        const distance = readingLineDistance(line, label, middle, guide ? middleX : undefined);
        if (guide) segments.push({ text: label, rect: line });
        if (distance < nearest && (guide || label.length > 2)) {
          nearest = distance;
          if (guide) {
            target = segments[segments.length - 1];
            targetNode = span;
          } else needle = label.slice(0, 100);
        }
      }
      let lineChar: number | undefined;
      if (target && targetNode) {
        // Use Chromium's glyph hit test, even when the cursor is between
        // baselines. A width estimate is sufficient for non-selectable spans.
        const { top, left, right, height } = target.rect;
        const caret = document.caretPositionFromPoint?.(middleX, top + height / 2);
        const offset = caret && caret.offsetNode.parentElement === targetNode
          ? caret.offset - (targetNode.textContent?.match(/^\s*/)?.[0].length ?? 0)
          : Math.floor((middleX - left) / Math.max(1, right - left) * target.text.length);
        ({ needle, lineChar } = guidedHit(segments, target, offset));
      }
      onReadingPosition({ page: Number(host.dataset.pageNumber) || page, pageCount, needle, lineChar,
        ratio: (middle - rect.top) / rect.height, guided: !!guide });
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(measure, 95);
    };
    schedule();
    container.addEventListener('scroll', schedule, { passive: true });
    if (guidePoint) container.addEventListener(GUIDE_MOVE, schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(container);
    return () => {
      window.clearTimeout(timer);
      container.removeEventListener('scroll', schedule);
      container.removeEventListener(GUIDE_MOVE, schedule);
      resize.disconnect();
    };
  }, [active, containerRef, page, pageCount, textVersion, onReadingPosition, guidePoint]);

  useEffect(() => {
    const container = containerRef.current;
    const save = cropRequested === 'pin' ? onPin : onPdfCrop;
    if (!container || !save || !active) {
      onCropRequestedChange?.(false);
      return;
    }
    let drag: Drag | null = null;
    const reset = () => {
      const current = drag;
      drag = null;
      if (current && container.hasPointerCapture(current.pointer)) container.releasePointerCapture(current.pointer);
      setArea(null);
    };
    const cancel = () => {
      reset();
      setError('');
      onCropRequestedChange?.(false);
    };
    const down = (event: PointerEvent) => {
      if ((!cropRequested && !event.altKey) || !event.isPrimary || event.button !== 0) return;
      const host = (event.target as HTMLElement).closest<HTMLElement>('.page[data-page-number]');
      if (!host) return;
      event.preventDefault();
      event.stopPropagation();
      const canvas = host.querySelector<HTMLCanvasElement>('.canvasWrapper canvas');
      if (!canvas?.width) {
        setError(l('页面还在渲染，请稍后再试', 'Page is rendering. Try again shortly.'));
        return;
      }
      setError('');
      const bounds = canvas.getBoundingClientRect();
      drag = {
        x: Math.min(bounds.right, Math.max(bounds.left, event.clientX)),
        y: Math.min(bounds.bottom, Math.max(bounds.top, event.clientY)),
        page: Number(host.dataset.pageNumber), host, bounds, pointer: event.pointerId,
      };
      container.setPointerCapture(event.pointerId);
      setArea(selectionRect(drag, event));
    };
    const move = (event: PointerEvent) => {
      if (!drag || drag.pointer !== event.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      setArea(selectionRect(drag, event));
    };
    const up = (event: PointerEvent) => {
      if (!drag || drag.pointer !== event.pointerId) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = selectionRect(drag, event);
      const capture = drag;
      reset();
      if (rect.width < 10 || rect.height < 10) {
        setError(l('请拖出一个更大的区域', 'Drag to select a larger area'));
        return;
      }
      const number = capture.page;
      let attachment: DocumentChatAttachment | null;
      try {
        attachment = cropCanvas(capture, rect, l('第 ' + number + ' 页框选', 'Crop · p.' + number));
      } catch {
        attachment = null;
      }
      if (!attachment) {
        setError(l('无法截取这块区域，请重试', 'Could not capture this area. Try again.'));
        return;
      }
      cancel();
      save(attachment);
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || (!cropRequested && !drag && !errorRef.current)) return;
      event.stopPropagation();
      event.preventDefault();
      cancel();
    };
    const stopDrag = () => { if (drag) reset(); };
    container.addEventListener('pointerdown', down, true);
    container.addEventListener('pointermove', move, true);
    container.addEventListener('pointerup', up, true);
    container.addEventListener('pointercancel', stopDrag);
    container.addEventListener('lostpointercapture', stopDrag);
    container.addEventListener('scroll', stopDrag);
    window.addEventListener('blur', stopDrag);
    window.addEventListener('keydown', keyDown, true);
    return () => {
      reset();
      container.removeEventListener('pointerdown', down, true);
      container.removeEventListener('pointermove', move, true);
      container.removeEventListener('pointerup', up, true);
      container.removeEventListener('pointercancel', stopDrag);
      container.removeEventListener('lostpointercapture', stopDrag);
      container.removeEventListener('scroll', stopDrag);
      window.removeEventListener('blur', stopDrag);
      window.removeEventListener('keydown', keyDown, true);
    };
  }, [active, containerRef, cropRequested, l, onCropRequestedChange, onPdfCrop, onPin]);

  if (!active) return null;
  return (
    <>
      {cropRequested || error || area ? (
        <div className="pq-region-tip" role="status">
          {cropRequested === 'pin' ? <Pin size={15} /> : <ScanLine size={15} />}
          <span>{error || (cropRequested === 'pin'
            ? replacing ? l('框选新图，替换对照窗中的原图', 'Drag to replace the pinned crop')
              : l('拖动框选，钉在旁边对照', 'Drag to pin a crop beside the page')
            : l('框选图表或公式，添加到 Buddy', 'Drag over a figure or formula to attach it'))}</span>
          {cropRequested && !area && onCropRequestedChange && (
            <button type="button" className="rx-pin-switch" data-switch-pin
              title={l('切换框选用途', 'Switch crop destination')}
              onClick={() => { setError(''); onCropRequestedChange(cropRequested === 'pin' ? 'draft' : 'pin'); }}>
              {cropRequested === 'pin' ? l('改为提问', 'Ask Buddy') : l('钉在旁边', 'Pin instead')}
            </button>
          )}
          <button type="button" className="pq-icon-button h-6 w-6" title={l('取消框选 (Esc)', 'Cancel selection (Esc)')}
            onClick={() => { setError(''); onCropRequestedChange?.(false); }}>
            <X size={14} />
          </button>
        </div>
      ) : null}
      {area && createPortal(<div className="pq-region-box" style={area} />, document.body)}
    </>
  );
}
