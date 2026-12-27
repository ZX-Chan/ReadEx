import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquareText, Pencil, Trash2, X } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { PaperAnnotation } from '../../types/reader';
import { MarkdownPreview } from '../reader/assistantSidebarPrimitives';

interface PdfAnnotationPopoverProps {
  annotation: PaperAnnotation;
  anchorRect?: { left: number; top: number; right: number; bottom: number };
  onSave: (annotationId: string, nextNote: string) => void;
  onDelete: (annotationId: string) => void;
  onClose: () => void;
  onJumpToBuddyMessage?: (messageId: string, sessionId?: string) => void;
}

function computeInitialPopoverPosition(
  anchorRect?: { left: number; top: number; right: number; bottom: number },
): { x: number; y: number } {
  const margin = 12;
  const gap = 10;
  const estimatedWidth = Math.min(460, window.innerWidth - margin * 2);
  const estimatedHeight = 280;

  if (!anchorRect) {
    return {
      x: Math.max(margin, (window.innerWidth - estimatedWidth) / 2),
      y: Math.max(margin, (window.innerHeight - estimatedHeight) / 3),
    };
  }

  let x = anchorRect.right + gap;
  if (x + estimatedWidth > window.innerWidth - margin) {
    x = anchorRect.left - estimatedWidth - gap;
  }
  if (x < margin) {
    x = Math.min(
      Math.max(margin, anchorRect.left),
      Math.max(margin, window.innerWidth - estimatedWidth - margin),
    );
  }

  const y = Math.min(
    Math.max(margin, anchorRect.top - 8),
    Math.max(margin, window.innerHeight - estimatedHeight - margin),
  );

  return { x, y };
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
  const [draft, setDraft] = useState(annotation.note);
  const [editing, setEditing] = useState(() => !isSimpleMark && !annotation.note.trim());
  const [pos, setPos] = useState<{ x: number; y: number }>(() =>
    computeInitialPopoverPosition(anchorRect),
  );
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  useEffect(() => {
    setDraft(annotation.note);
    setEditing(!isSimpleMark && !annotation.note.trim());
  }, [annotation.id, annotation.note, isSimpleMark]);

  useEffect(() => {
    setPos(computeInitialPopoverPosition(anchorRect));
  }, [annotation.id, anchorRect]);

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
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      const nextX = Math.min(maxX, Math.max(8, drag.originX + (event.clientX - drag.startX)));
      const nextY = Math.min(maxY, Math.max(8, drag.originY + (event.clientY - drag.startY)));
      card.style.left = `${nextX}px`;
      card.style.top = `${nextY}px`;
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const commitIfChanged = () => {
    const trimmed = draft.trim();
    if (trimmed !== annotation.note.trim()) {
      onSave(annotation.id, trimmed);
    }
  };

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
      onPointerDown={handleCardPointerDown}
      style={{ left: pos.x, top: pos.y }}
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
            onClick={() => {
              onDelete(annotation.id);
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
            onBlur={commitIfChanged}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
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
