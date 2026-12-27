import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, RefreshCw, X } from 'lucide-react';
import clsx from 'clsx';
import { useAppLocale, useLocaleText } from '../../../i18n/uiLanguage';
import { useWheelScrollDelegate } from '../../../hooks/useWheelScrollDelegate';
import type { LiteratureCategory, LiteraturePaper } from '../../../types/library';
import { findDuplicatePaperMatch } from '../../../utils/paperDuplicates';
import { getFileNameFromPath } from '../../../utils/text';
import type { ImportDraftItem } from '../importTypes';
import { categoryDisplayName } from '../literatureUi';

interface ImportConfirmationDialogProps {
  open: boolean;
  drafts: ImportDraftItem[];
  categories: LiteratureCategory[];
  existingPapers?: LiteraturePaper[];
  working: boolean;
  metadataWorking: boolean;
  onDraftChange: (path: string, patch: Partial<ImportDraftItem>) => void;
  onRemoveDraft: (path: string) => void;
  onRemoveDuplicates?: (paths: string[]) => void;
  onAutoFillMetadata: () => void;
  onClose: () => void;
  onConfirm: () => void;
}

function userCategories(categories: LiteratureCategory[]) {
  return categories.filter((category) => !category.isSystem);
}

function CompactInput({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="pq-input h-7 w-full px-2 text-pq-sm"
    />
  );
}

export default function ImportConfirmationDialog({
  open,
  drafts,
  categories,
  existingPapers = [],
  working,
  metadataWorking,
  onDraftChange,
  onRemoveDraft,
  onRemoveDuplicates,
  onAutoFillMetadata,
  onClose,
  onConfirm,
}: ImportConfirmationDialogProps) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const handleWheelCapture = useWheelScrollDelegate({ rootRef: panelRef });
  const editableCategories = userCategories(categories);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(() => new Set());
  const [batchCategoryId, setBatchCategoryId] = useState('');

  const duplicatePaths = new Set<string>();
  const seenBatchKeys = new Set<string>();
  for (const draft of drafts) {
    const cleanTitle = draft.title.trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]+/g, ' ').trim();
    const cleanDoi = draft.doi.trim().toLowerCase().replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '').replace(/^doi:\s*/i, '').trim();
    const batchKey = cleanDoi ? `doi:${cleanDoi}` : cleanTitle.length >= 10 ? `t:${cleanTitle}` : '';
    const matchesExisting =
      existingPapers.length > 0 && findDuplicatePaperMatch({ title: draft.title, doi: draft.doi }, existingPapers) !== null;
    const matchesBatch = Boolean(batchKey && seenBatchKeys.has(batchKey));
    if (matchesExisting || matchesBatch) {
      duplicatePaths.add(draft.path);
    } else if (batchKey) {
      seenBatchKeys.add(batchKey);
    }
  }

  useEffect(() => {
    if (!open) {
      setExpandedPaths(new Set());
      setBatchCategoryId('');
      return;
    }
    if (drafts.length === 1) {
      setExpandedPaths(new Set([drafts[0].path]));
    }
  }, [open, drafts.length]);

  useEffect(() => {
    if (!open) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !working) {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open, working]);

  if (!open) {
    return null;
  }

  const toggleExpanded = (path: string) => {
    setExpandedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const handleBatchCategoryChange = (categoryId: string) => {
    setBatchCategoryId(categoryId);
    for (const draft of drafts) {
      onDraftChange(draft.path, { categoryId });
    }
  };

  const dialog = (
    <div
      className="pq-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/35 px-4 py-6 dark:bg-black/60"
      onMouseDown={() => {
        if (!working) onClose();
      }}
    >
      <div
        ref={panelRef}
        onWheelCapture={handleWheelCapture}
        onMouseDown={(event) => event.stopPropagation()}
        className="pq-dialog-in flex max-h-[min(560px,calc(100vh-48px))] w-[min(720px,calc(100vw-32px))] flex-col overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
      >
        <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[var(--pq-border-subtle)] px-4">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-pq-base font-semibold text-[var(--pq-text)]">
              {l('导入 PDF', 'Import PDF')}
            </h2>
            <span className="shrink-0 rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-3)] px-1.5 py-[1px] text-pq-xs font-medium tabular-nums text-[var(--pq-text-muted)]">
              {drafts.length}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={working}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-50"
            aria-label={l('关闭', 'Close')}
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </header>

        <div
          data-wheel-scroll-target
          className="min-h-0 flex-1 divide-y divide-[var(--pq-border-subtle)] overflow-y-auto overscroll-y-contain"
        >
          {drafts.map((draft) => {
            const expanded = expandedPaths.has(draft.path);
            const fileName = getFileNameFromPath(draft.path);
            const summaryMeta = [draft.year, draft.publication, draft.authors]
              .map((part) => part.trim())
              .filter(Boolean)
              .join(' · ');

            return (
              <div key={draft.path} className="px-3 py-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleExpanded(draft.path)}
                    title={expanded ? l('收起详情', 'Collapse') : l('编辑元数据', 'Edit metadata')}
                    aria-expanded={expanded}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                  >
                    <ChevronRight
                      className={clsx('h-3.5 w-3.5 transition-transform duration-150', expanded && 'rotate-90')}
                      strokeWidth={2}
                    />
                  </button>

                  <div className="min-w-0 flex-1">
                    <input
                      value={draft.title}
                      onChange={(event) => onDraftChange(draft.path, { title: event.target.value })}
                      placeholder={fileName}
                      className="h-6 w-full truncate rounded-[var(--pq-radius-sm)] bg-transparent px-1 text-pq-base font-medium text-[var(--pq-text)] outline-none transition-colors hover:bg-[var(--pq-hover)] focus:bg-[var(--pq-surface-2)] focus:ring-1 focus:ring-[var(--pq-accent-border)]"
                    />
                    <div className="mt-0.5 flex items-center gap-2 px-1 text-pq-xs text-[var(--pq-text-faint)]">
                      {summaryMeta ? (
                        <span className="truncate">{summaryMeta}</span>
                      ) : (
                        <span className="truncate">{fileName}</span>
                      )}
                      {duplicatePaths.has(draft.path) ? (
                        <span
                          className="shrink-0 rounded-[var(--pq-radius-sm)] border px-1.5 py-[1px] text-pq-xs font-medium text-[var(--pq-warning)]"
                          style={{
                            borderColor: 'color-mix(in srgb, var(--pq-warning) 35%, transparent)',
                            backgroundColor: 'color-mix(in srgb, var(--pq-warning) 10%, transparent)',
                          }}
                        >
                          {l('重复', 'Dup')}
                        </span>
                      ) : null}
                      {draft.doi.trim() ? (
                        <span className="shrink-0 font-mono opacity-80">DOI</span>
                      ) : null}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveDraft(draft.path)}
                    disabled={working}
                    title={l('移除', 'Remove')}
                    aria-label={l('移除', 'Remove')}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-error-bg)] hover:text-[var(--pq-danger)] disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.9} />
                  </button>
                </div>

                {expanded ? (
                  <div className="ml-8 mr-1 mt-2 grid grid-cols-2 gap-x-2.5 gap-y-2 rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] p-2.5 sm:grid-cols-6">
                    <label className="col-span-2 sm:col-span-3">
                      <div className="mb-0.5 text-pq-xs text-[var(--pq-text-faint)]">
                        {l('作者', 'Authors')}
                      </div>
                      <CompactInput
                        value={draft.authors}
                        placeholder={l('逗号分隔', 'Comma separated')}
                        onChange={(value) => onDraftChange(draft.path, { authors: value })}
                      />
                    </label>

                    <label className="col-span-1 sm:col-span-1">
                      <div className="mb-0.5 text-pq-xs text-[var(--pq-text-faint)]">
                        {l('年份', 'Year')}
                      </div>
                      <CompactInput
                        value={draft.year}
                        placeholder="2026"
                        onChange={(value) => onDraftChange(draft.path, { year: value })}
                      />
                    </label>

                    <label className="col-span-1 sm:col-span-2">
                      <div className="mb-0.5 text-pq-xs text-[var(--pq-text-faint)]">
                        {l('会议 / 期刊', 'Venue')}
                      </div>
                      <CompactInput
                        value={draft.publication}
                        onChange={(value) => onDraftChange(draft.path, { publication: value })}
                      />
                    </label>

                    <label className="col-span-1 sm:col-span-2">
                      <div className="mb-0.5 text-pq-xs text-[var(--pq-text-faint)]">DOI</div>
                      <CompactInput
                        value={draft.doi}
                        placeholder="10.xxxx/xxxxx"
                        onChange={(value) => onDraftChange(draft.path, { doi: value })}
                      />
                    </label>

                    <label className="col-span-1 sm:col-span-2">
                      <div className="mb-0.5 text-pq-xs text-[var(--pq-text-faint)]">URL</div>
                      <CompactInput
                        value={draft.url}
                        placeholder="https://..."
                        onChange={(value) => onDraftChange(draft.path, { url: value })}
                      />
                    </label>

                    <label className="col-span-2 sm:col-span-2">
                      <div className="mb-0.5 text-pq-xs text-[var(--pq-text-faint)]">
                        {l('分类', 'Category')}
                      </div>
                      <select
                        value={draft.categoryId}
                        onChange={(event) => onDraftChange(draft.path, { categoryId: event.target.value })}
                        className="pq-input h-7 w-full px-2 text-pq-sm"
                      >
                        <option value="">{l('未分类', 'None')}</option>
                        {editableCategories.map((category) => (
                          <option key={category.id} value={category.id}>
                            {categoryDisplayName(category, locale)}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="col-span-2 sm:col-span-6">
                      <div className="mb-0.5 text-pq-xs text-[var(--pq-text-faint)]">
                        {l('摘要（可选）', 'Abstract (optional)')}
                      </div>
                      <textarea
                        value={draft.abstractText}
                        onChange={(event) => onDraftChange(draft.path, { abstractText: event.target.value })}
                        rows={2}
                        className="pq-input min-h-[48px] w-full resize-y px-2 py-1 text-pq-sm leading-[1.45]"
                      />
                    </label>

                    <div className="col-span-2 truncate text-pq-xs text-[var(--pq-text-faint)] sm:col-span-6" title={draft.path}>
                      {draft.path}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('全部归入', 'Folder')}
            </span>
            <select
              value={batchCategoryId}
              onChange={(event) => handleBatchCategoryChange(event.target.value)}
              className="pq-input h-7 w-36 px-2 text-pq-sm"
            >
              <option value="">{l('未分类', 'None')}</option>
              {editableCategories.map((category) => (
                <option key={category.id} value={category.id}>
                  {categoryDisplayName(category, locale)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            {duplicatePaths.size > 0 && onRemoveDuplicates ? (
              <button
                type="button"
                onClick={() => onRemoveDuplicates([...duplicatePaths])}
                disabled={working}
                className="pq-button h-7 px-2.5 text-pq-sm text-[var(--pq-warning)] disabled:opacity-50"
              >
                {l(`移除重复 (${duplicatePaths.size})`, `Skip Dups (${duplicatePaths.size})`)}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onAutoFillMetadata}
              disabled={working || metadataWorking || drafts.length === 0}
              className="pq-button h-7 gap-1 px-2.5 text-pq-sm disabled:opacity-50"
            >
              <RefreshCw
                className={metadataWorking ? 'h-3 w-3 animate-spin' : 'h-3 w-3'}
                strokeWidth={1.9}
              />
              {metadataWorking ? l('补全中...', 'Fetching...') : l('补全元数据', 'Fetch Metadata')}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={working}
              className="pq-button h-7 px-2.5 text-pq-sm disabled:opacity-50"
            >
              {l('取消', 'Cancel')}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={working || drafts.length === 0}
              className="inline-flex h-7 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-3 text-pq-sm font-medium text-[var(--pq-accent-text)] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {working
                ? l('导入中...', 'Importing...')
                : l(`导入 (${drafts.length})`, `Import (${drafts.length})`)}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );

  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
