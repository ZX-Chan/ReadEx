import { useEffect, useRef, useState } from 'react';
import katex from 'katex';
import { Trash2 } from 'lucide-react';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';

export interface MathEditTarget {
  kind: 'inline' | 'block';
  pos: number;
  latex: string;
  x: number;
  y: number;
}

interface MathEditPopoverProps {
  target: MathEditTarget;
  onSave: (nextLatex: string) => void;
  onDelete: () => void;
  onClose: () => void;
}

export function MathEditPopover({
  target,
  onSave,
  onDelete,
  onClose,
}: MathEditPopoverProps) {
  const [latex, setLatex] = useState(target.latex);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setLatex(target.latex);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [target.latex, target.pos]);

  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    if (!latex.trim()) {
      el.textContent = '';
      return;
    }
    try {
      katex.render(latex, el, {
        displayMode: target.kind === 'block',
        throwOnError: false,
        strict: 'ignore',
      });
    } catch {
      el.textContent = latex;
    }
  }, [latex, target.kind]);

  const handleCommit = () => {
    const trimmed = latex.trim();
    if (!trimmed) {
      onDelete();
      return;
    }
    onSave(trimmed);
  };

  return (
    <FloatingMenuSurface
      x={target.x}
      y={target.y}
      onClose={onClose}
      className="pq-popover-in w-[min(420px,calc(100vw-24px))] rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-2.5 shadow-[var(--pq-shadow-dialog)]"
    >
      <div className="mb-1.5 flex items-center justify-between text-pq-xs font-medium text-[var(--pq-text-faint)]">
        <span>{target.kind === 'block' ? '块级公式 (LaTeX)' : '行内公式 (LaTeX)'}</span>
        <span className="tabular-nums opacity-80">
          {target.kind === 'block' ? 'Ctrl+Enter 保存' : 'Enter 保存'}
        </span>
      </div>

      <textarea
        ref={inputRef}
        value={latex}
        rows={target.kind === 'block' ? 4 : 2}
        onChange={(event) => setLatex(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
            return;
          }
          if (
            event.key === 'Enter' &&
            ((target.kind === 'inline' && !event.shiftKey) || event.ctrlKey || event.metaKey)
          ) {
            event.preventDefault();
            handleCommit();
          }
        }}
        placeholder="例如：E = mc^2 或 \frac{a}{b}"
        className="w-full resize-y rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2.5 py-1.5 font-mono text-pq-base leading-[1.55] text-[var(--pq-text)] outline-none focus:border-[var(--pq-accent)]"
      />

      <div
        ref={previewRef}
        className="mt-2 min-h-[36px] overflow-x-auto rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-3 py-2 text-center text-[var(--pq-text)]"
      />

      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onDelete}
          className="inline-flex h-7 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-transparent px-2 text-pq-sm text-[var(--pq-danger)] hover:bg-[var(--pq-error-bg)]"
        >
          <Trash2 className="h-3 w-3" strokeWidth={1.8} />
          <span>删除</span>
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            className="pq-button h-7 px-2.5 text-pq-sm"
          >
            取消
          </button>
          <button
            type="button"
            onClick={handleCommit}
            className="pq-button-primary h-7 px-2.5 text-pq-sm"
          >
            保存
          </button>
        </div>
      </div>
    </FloatingMenuSurface>
  );
}
