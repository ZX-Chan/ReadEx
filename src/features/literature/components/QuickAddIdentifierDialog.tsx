import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../../i18n/uiLanguage';
import type { LiteratureCategory } from '../../../types/library';
import { parseQuickAddIdentifier } from '../../../utils/quickAddIdentifier';
import { categoryDisplayName } from '../literatureUi';

interface QuickAddIdentifierDialogProps {
  open: boolean;
  categories: LiteratureCategory[];
  defaultCategoryId?: string | null;
  busy: boolean;
  error: string;
  onSubmit: (payload: { input: string; categoryId: string | null }) => void;
  onClose: () => void;
}

export function QuickAddIdentifierDialog({
  open,
  categories,
  defaultCategoryId = null,
  busy,
  error,
  onSubmit,
  onClose,
}: QuickAddIdentifierDialogProps) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const [input, setInput] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const editableCategories = categories.filter((category) => !category.isSystem);
  const parsed = parseQuickAddIdentifier(input);

  useEffect(() => {
    if (!open) {
      setInput('');
      return undefined;
    }
    setCategoryId(
      defaultCategoryId && editableCategories.some((c) => c.id === defaultCategoryId)
        ? defaultCategoryId
        : '',
    );
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('keydown', handleKey);
    };
  }, [busy, defaultCategoryId, open]);

  if (!open) return null;

  const dialog = (
    <div
      className="pq-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-4 dark:bg-black/60"
      onMouseDown={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault();
          if (busy || !parsed) return;
          onSubmit({ input: input.trim(), categoryId: categoryId || null });
        }}
        className="pq-dialog-in w-[min(440px,calc(100vw-32px))] rounded-[var(--pq-radius-lg)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-4 text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-pq-base font-semibold text-[var(--pq-text)]">
            {l('通过 DOI 或论文链接添加', 'Add by DOI or paper link')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={l('关闭', 'Close')}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-50"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>

        <div className="mt-3 space-y-2.5">
          <div>
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={busy}
              aria-label={l('论文标识符或链接', 'Paper identifier or link')}
              placeholder={l('DOI、arXiv 编号或 ACL Anthology 链接', 'DOI, arXiv ID or ACL Anthology link')}
              className="pq-input h-8 w-full px-2.5 text-pq-base"
            />
            {input.trim() ? (
              <div className="mt-1 text-pq-xs text-[var(--pq-text-faint)]">
                {parsed
                  ? (parsed.kind === 'arxiv' ? 'arXiv' : parsed.kind === 'anthology' ? 'ACL Anthology' : 'DOI') + ' · ' + parsed.id
                  : l('请检查 DOI、arXiv 编号或 ACL Anthology 论文链接', 'Check the DOI, arXiv ID or ACL Anthology paper link')}
              </div>
            ) : null}
          </div>

          <label className="flex items-center justify-between gap-3">
            <span className="text-pq-sm text-[var(--pq-text-muted)]">{l('归入分类', 'Folder')}</span>
            <select
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
              disabled={busy}
              className="pq-input h-7 w-44 px-2 text-pq-sm"
            >
              <option value="">{l('未分类', 'None')}</option>
              {editableCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {categoryDisplayName(cat, locale)}
                </option>
              ))}
            </select>
          </label>

          {error ? (
            <div className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] px-2.5 py-2 text-pq-sm text-[var(--pq-error)]">
              {error}
            </div>
          ) : null}
        </div>

        <div className="mt-4 flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="pq-button h-7 px-3 text-pq-sm disabled:opacity-50"
          >
            {l('取消', 'Cancel')}
          </button>
          <button
            type="submit"
            disabled={busy || !parsed}
            className="pq-button-primary h-7 gap-1.5 px-3 text-pq-sm disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            {busy ? l('下载并入库中…', 'Fetching…') : l('添加', 'Add')}
          </button>
        </div>
      </form>
    </div>
  );

  return typeof document === 'undefined' ? null : createPortal(dialog, document.body);
}
