import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquareText, Pencil, Trash2, X } from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import type { PaperAnnotation } from '../../types/reader';
import { MarkdownPreview } from '../reader/assistantSidebarPrimitives';
import { PenSwatch } from '../reader/PenLegend';
import { PENS, penName, readPenNames } from '../reader/selectionPens';
import { markColor } from './pdfMarkGeometry';
import { annotationPosition } from './annotationPosition';

interface PdfAnnotationPopoverProps {
  annotation: PaperAnnotation;
  anchorRect?: { left: number; top: number; right: number; bottom: number };
  onSave: (annotationId: string, nextNote: string, pen?: string) => void;
  onDelete: (annotationId: string, note?: string) => void;
  onClose: () => void;
  onJumpToBuddyMessage?: (messageId: string, sessionId?: string) => void;
}

export function PdfAnnotationPopover({
  annotation,
  anchorRect,
  onSave,
  onDelete,
  onClose,
  onJumpToBuddyMessage,
}: PdfAnnotationPopoverProps) {
  const l = useLocaleText();
  const isSimpleMark =
    annotation.blockType === 'user-highlight' || annotation.blockType === 'user-underline';
  const english = useAppLocale() === 'en-US';
  const names = useMemo(() => readPenNames(), [annotation.id]);
  const ink = annotation.blockType === 'user-underline' ? 'underline' : markColor(annotation).toLowerCase();
  const [draft, setDraft] = useState(annotation.note);
  const [editing, setEditing] = useState(() => !isSimpleMark && !annotation.note.trim());
  const [pos, setPos] = useState({ x: 8, y: 8 });
  const moved = useRef(false);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  useEffect(() => {
    if (!editing) setDraft(annotation.note);
  }, [annotation.note, editing]);

  // Keep the current drag position when a note expands. Move only far
  // enough to bring the controls back into the reader's viewport.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const fit = () => {
      const view = { width: window.innerWidth, height: window.innerHeight };
      const size = card.getBoundingClientRect();
      const manual = moved.current;
      setPos(prev => {
        const next = annotationPosition(view, size, anchorRect, manual ? prev : undefined);
        return prev.x === next.x && prev.y === next.y ? prev : next;
      });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(card);
    window.addEventListener('resize', fit);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [anchorRect]);

  useEffect(() => {
    if (editing) {
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [editing]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const card = cardRef.current;
      if (!drag || !card) {
        return;
      }

      const rect = card.getBoundingClientRect();
      moved.current = true;
      const next = annotationPosition({ width: window.innerWidth, height: window.innerHeight }, rect, undefined,
        { x: drag.originX + event.clientX - drag.startX, y: drag.originY + event.clientY - drag.startY });
      card.style.left = next.x + 'px';
      card.style.top = next.y + 'px';
      card.style.bottom = 'auto';
      card.style.transform = 'none';
    };

    const handlePointerUp = () => {
      const drag = dragRef.current;
      const card = cardRef.current;
      dragRef.current = null;
      if (!card || !drag) {
        return;
      }
      const rect = card.getBoundingClientRect();
      setPos({ x: rect.left, y: rect.top });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const handleCardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (
      event.button !== 0 ||
      (event.target as HTMLElement | null)?.closest(
        'button, textarea, input, a, [contenteditable="true"], [data-annotation-preview="true"]',
      )
    ) {
      return;
    }
    const card = cardRef.current;
    if (!card) {
      return;
    }
    const rect = card.getBoundingClientRect();
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    event.preventDefault();
  };

  const commitIfChanged = useCallback(() => {
    const trimmed = draft.trim();
    if (trimmed !== annotation.note.trim()) onSave(annotation.id, trimmed);
  }, [annotation.id, annotation.note, draft, onSave]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented ||
          document.querySelector('dialog[open]')) return;
      const target = event.target;
      if (target instanceof HTMLElement && !cardRef.current?.contains(target) &&
          target.closest('input, textarea, [contenteditable="true"], [role="menu"]')) return;
      event.preventDefault();
      commitIfChanged();
      onClose();
    };
    // A note sits above the reading panels. Handle Escape before their
    // window shortcuts, but let another focused editor or a nested modal act.
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [commitIfChanged, onClose]);

  const pageNumber = annotation.pageIndex + 1;
  const quotePreview = annotation.quote?.replace(/\s+/g, ' ').trim() ?? '';

  const headerLabel =
    annotation.blockType === 'user-highlight'
      ? l('高亮标记', 'Highlight')
      : annotation.blockType === 'user-underline'
        ? l('下划线标记', 'Underline')
        : l('PDF 批注', 'PDF Annotation');

  const node = (
    <div
      ref={cardRef}
      data-annotation-editor
      role="dialog"
      aria-label={headerLabel}
      onPointerDown={handleCardPointerDown}
      style={{ left: pos.x, top: pos.y, maxHeight: 'calc(100dvh - 16px)', overflowY: 'auto', overscrollBehavior: 'contain' }}
      className="pq-popover-in fixed z-[10000] w-[min(460px,calc(100vw-24px))] select-none rounded-[var(--pq-radius-lg)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-3 text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 text-pq-sm font-medium text-[var(--pq-text)]">
          <span className="inline-flex h-4 items-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-1.5 text-pq-xs font-semibold text-[var(--pq-accent)]">
            p.{pageNumber}
          </span>
          <span className="truncate">{headerLabel}</span>
        </div>
        <div className="flex items-center gap-1">
          {annotation.sourceMessageId && onJumpToBuddyMessage ? (
            <button
              type="button"
              onClick={() => onJumpToBuddyMessage(annotation.sourceMessageId!, annotation.sourceSessionId)}
              className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-1.5 text-pq-xs font-medium text-[var(--pq-accent)] transition-colors hover:bg-[var(--pq-accent-bg)]"
              title={l('回到生成此批注的原对话', 'Jump to source Buddy reply')}
            >
              <MessageSquareText className="h-3 w-3" strokeWidth={1.8} />
              <span>{l('原对话', 'Reply')}</span>
            </button>
          ) : null}
          {!editing ? (
            <button
              type="button"
              data-annotation-edit
              onClick={() => setEditing(true)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
              title={l('编辑', 'Edit')}
              aria-label={l('编辑', 'Edit')}
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          ) : null}
          <button
            type="button"
            data-annotation-delete
            onClick={() => {
              onDelete(annotation.id, draft.trim());
              onClose();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-danger)]"
            title={l('删除批注', 'Delete annotation')}
            aria-label={l('删除批注', 'Delete annotation')}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
          <button
            type="button"
            data-annotation-close
            onClick={() => {
              commitIfChanged();
              onClose();
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
            aria-label={l('关闭', 'Close')}
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>
      </div>

      {isSimpleMark && (
        <div className="rx-annotation-pens" role="group" aria-label={l('更换画笔', 'Change pen')}>
          {PENS.map(({ key }) => {
            const label = penName(key, english);
            const title = names[key] ? names[key] + ' · ' + label : label;
            return (
              <button type="button" key={key} title={title} aria-label={title}
                data-recolor={key} aria-pressed={key === ink}
                onMouseDown={event => event.preventDefault()}
                onClick={() => { if (ink !== key) onSave(annotation.id, draft.trim(), key); }}>
                <PenSwatch pen={key} />
              </button>
            );
          })}
          <span aria-live="polite">{names[ink] || penName(ink, english)}</span>
        </div>
      )}

      {quotePreview ? (
        <div className="mt-2 line-clamp-2 border-l-2 border-[var(--pq-accent-border)] pl-2 text-pq-sm leading-[1.5] text-[var(--pq-text-muted)]">
          {quotePreview}
        </div>
      ) : null}

      {editing ? (
        <>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={event => {
              if (!(event.relatedTarget instanceof HTMLElement && event.relatedTarget.hasAttribute('data-recolor'))) commitIfChanged();
            }}
            onKeyDown={(event) => {
              if (!event.nativeEvent.isComposing && (event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                commitIfChanged();
                setEditing(false);
              }
            }}
            rows={isSimpleMark ? 4 : 8}
            placeholder={isSimpleMark ? l('添加短注…', 'Add a short note…') : l('写下疑惑与要点…', 'Write your doubts & takeaways…')}
            className={
              isSimpleMark
                ? 'mt-2 min-h-[88px] w-full resize-y select-text rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-3 py-2 text-pq-base leading-[1.6] text-[var(--pq-text)] outline-none focus:border-[var(--pq-border-strong)]'
                : 'mt-2 min-h-[168px] w-full resize-y select-text rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-3 py-2 text-pq-base leading-[1.6] text-[var(--pq-text)] outline-none focus:border-[var(--pq-border-strong)]'
            }
          />

          <div className="mt-2 flex items-center justify-end">
            <button
              type="button"
              data-annotation-save
              onClick={() => {
                commitIfChanged();
                setEditing(false);
              }}
              className="inline-flex h-6 items-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2.5 text-pq-sm font-medium text-[var(--pq-accent-text)] transition-opacity hover:opacity-90"
            >
              {l('完成', 'Done')}
            </button>
          </div>
        </>
      ) : draft.trim() ? (
        <div
          data-annotation-preview="true"
          onDoubleClick={() => setEditing(true)}
          className="mt-2 max-h-[320px] min-h-[64px] overflow-y-auto select-text rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-3 py-2.5"
        >
          <MarkdownPreview
            content={draft}
            className="space-y-1.5 text-pq-base leading-[1.6] text-[var(--pq-text)] [&_p]:my-1 [&_p]:leading-[1.6] [&_.katex-display]:my-2"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 flex w-full items-center justify-start rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border)] bg-transparent px-3 py-2 text-pq-sm text-[var(--pq-text-faint)] transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text-muted)]"
        >
          {l('添加短注…', 'Add a short note…')}
        </button>
      )}
    </div>
  );

  return typeof document === 'undefined' ? null : createPortal(node, document.body);
}
