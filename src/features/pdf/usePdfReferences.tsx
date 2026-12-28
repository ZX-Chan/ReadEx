import { useCallback, useEffect, useRef, useState, type MouseEvent, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { BuddyIndex } from '../reader/buddyIndex';
import type { DocumentChatAttachment } from '../../types/reader';
import { referenceIndex, type PaperReference, type ReferencePlace } from './pdfReferenceIndex';
import { referenceAtPoint } from './pdfReferenceHit';
import { forgetReferencePage } from './pdfReferenceRender';
import { PdfReferencePreview } from './PdfReferencePreview';
import './pdfReference.css';

interface Preview {
  item: PaperReference;
  group?: PaperReference[];
  anchor?: DOMRect;
  panel?: DOMRect;
}

interface Options {
  active: boolean;
  hoverEnabled: boolean;
  containerRef: RefObject<HTMLDivElement>;
  index?: BuddyIndex;
  pdf: PDFDocumentProxy | null;
  onLocate: (place: ReferencePlace, ratio?: number) => void;
  onAttach?: (attachment: DocumentChatAttachment) => void;
  onPin: (shot: DocumentChatAttachment) => void;
}

export function usePdfReferences({ active, hoverEnabled, containerRef, index, pdf, onLocate, onAttach, onPin }: Options) {
  const [preview, setPreview] = useState<Preview>();
  const showTimer = useRef<number>();
  const closeTimer = useRef<number>();
  const currentHit = useRef('');
  const expanded = !!preview?.group;
  const clearTimers = useCallback(() => {
    window.clearTimeout(showTimer.current);
    window.clearTimeout(closeTimer.current);
    showTimer.current = closeTimer.current = undefined;
  }, []);
  const dismiss = useCallback(() => {
    clearTimers();
    currentHit.current = '';
    setPreview(undefined);
  }, [clearTimers]);
  const leave = useCallback(() => {
    if (expanded) return;
    if (showTimer.current !== undefined) {
      window.clearTimeout(showTimer.current);
      showTimer.current = undefined;
      currentHit.current = '';
    }
    if (preview && closeTimer.current === undefined) closeTimer.current = window.setTimeout(dismiss, 245);
  }, [dismiss, expanded, preview]);

  useEffect(() => {
    dismiss();
    return () => {
      clearTimers();
      if (pdf) forgetReferencePage(pdf);
    };
  }, [pdf, index, active, dismiss, clearTimers]);
  useEffect(() => {
    if (!active || expanded) return;
    const host = containerRef.current;
    if (!hoverEnabled) dismiss();
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Element && !event.target.closest('[data-ref-preview]')) dismiss();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !currentHit.current) return;
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    };
    const onScroll = () => { if (currentHit.current) dismiss(); };
    host?.addEventListener('scroll', onScroll);
    window.addEventListener('keydown', escape, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);
    document.addEventListener('pointerdown', outside, true);
    return () => {
      host?.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
      document.removeEventListener('pointerdown', outside, true);
    };
  }, [active, containerRef, dismiss, expanded, hoverEnabled]);

  const open = useCallback((item: PaperReference, group: PaperReference[]) => {
    clearTimers();
    currentHit.current = '';
    setPreview({ item, group });
  }, [clearTimers]);

  const move = (event: MouseEvent<HTMLDivElement>) => {
    if (expanded || !hoverEnabled || !active || !index || !pdf) return;
    if (event.buttons || event.altKey || window.getSelection()?.isCollapsed === false) return leave();
    const found = referenceAtPoint(event.target, event.clientX, event.clientY);
    if (!found) return leave();
    const { rect, token, page } = found;
    const hit = [page, token.kind, token.number, rect.left, rect.top].join('/');
    if (hit === currentHit.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = undefined;
      return;
    }
    clearTimers();
    currentHit.current = hit;
    if (preview) setPreview(undefined);
    showTimer.current = window.setTimeout(() => {
      showTimer.current = undefined;
      const item = referenceIndex(index).resolve(token, page);
      const panel = containerRef.current?.getBoundingClientRect();
      if (item && item.page <= pdf.numPages && panel?.width && panel.height) setPreview({ item, anchor: rect, panel });
      else currentHit.current = '';
    }, 285);
  };

  const surface = active && pdf && index && preview && createPortal(
    <PdfReferencePreview
      item={preview.item} anchor={preview.anchor} panel={preview.panel} group={preview.group} pdf={pdf}
      onDismiss={dismiss} onEnter={clearTimers} onLeave={leave}
      onOpen={item => open(item, preview.group ?? referenceIndex(index).entries.filter(ref => ref.kind === item.kind))}
      onLocate={(place, ratio) => { dismiss(); onLocate(place, ratio); }}
      onAttach={onAttach && (attachment => { dismiss(); onAttach(attachment); })}
      onPin={shot => { dismiss(); onPin(shot); }}
    />,
    document.body,
  );
  return { move, leave, open, surface };
}
