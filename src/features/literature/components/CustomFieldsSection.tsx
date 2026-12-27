import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { useLocaleText } from '../../../i18n/uiLanguage';
import type { CustomLibraryColumn } from '../../../types/reader';
import {
  collectCustomColumnOptionPool,
  setPaperCustomFieldValue,
  useCustomFieldValues,
} from '../../../utils/customColumns';
import { buildTagHueMap, tagBadgeStyle } from '../../../utils/tagColors';

interface CustomFieldsSectionProps {
  paperId: string;
  customColumns: CustomLibraryColumn[];
}

export function CustomFieldsSection({ paperId, customColumns }: CustomFieldsSectionProps) {
  const l = useLocaleText();
  const valuesMap = useCustomFieldValues();
  const paperFields = valuesMap[paperId] ?? {};
  const [openTagColId, setOpenTagColId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');

  if (customColumns.length === 0) {
    return null;
  }

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--pq-border-subtle)] pt-3">
      {customColumns.map((col) => {
        const rawValue = paperFields[col.id];

        if (col.type === 'checkbox') {
          const checked = Boolean(rawValue);
          return (
            <label key={col.id} className="flex items-center justify-between gap-2 text-pq-sm">
              <span className="truncate text-[var(--pq-text-muted)]">{col.name}</span>
              <button
                type="button"
                aria-pressed={checked}
                onClick={() => setPaperCustomFieldValue(paperId, col.id, !checked)}
                className={[
                  'flex h-4 w-4 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors',
                  checked
                    ? 'border-[var(--pq-accent)] bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                    : 'border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-transparent',
                ].join(' ')}
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </button>
            </label>
          );
        }

        if (col.type === 'select') {
          const strVal = typeof rawValue === 'string' ? rawValue : '';
          const options = collectCustomColumnOptionPool(col, valuesMap);
          return (
            <div key={col.id} className="flex items-center justify-between gap-2 text-pq-sm">
              <span className="shrink-0 truncate text-[var(--pq-text-muted)]">{col.name}</span>
              <select
                value={strVal}
                onChange={(event) => setPaperCustomFieldValue(paperId, col.id, event.target.value)}
                className="h-7 max-w-[168px] min-w-[96px] rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm text-[var(--pq-text)] outline-none focus:border-[var(--pq-border-strong)]"
              >
                <option value="">{l('未设置', 'None')}</option>
                {options.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          );
        }

        if (col.type === 'tags') {
          const selectedTags = Array.isArray(rawValue)
            ? rawValue.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
            : [];
          const pool = collectCustomColumnOptionPool(col, valuesMap);
          const hueMap = buildTagHueMap(pool);
          const isPickerOpen = openTagColId === col.id;
          const addTag = (tag: string) => {
            const trimmed = tag.trim();
            if (!trimmed || selectedTags.includes(trimmed)) {
              return;
            }
            setPaperCustomFieldValue(paperId, col.id, [...selectedTags, trimmed]);
            setTagDraft('');
          };

          return (
            <div key={col.id} className="space-y-1 text-pq-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[var(--pq-text-muted)]">{col.name}</span>
                <button
                  type="button"
                  onClick={() => {
                    setOpenTagColId(isPickerOpen ? null : col.id);
                    setTagDraft('');
                  }}
                  className="inline-flex h-5 items-center gap-0.5 rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border-strong)] bg-transparent px-1.5 text-pq-xs text-[var(--pq-text-muted)] hover:border-[var(--pq-accent)] hover:text-[var(--pq-accent)]"
                >
                  <Plus className="h-2.5 w-2.5" />
                  <span>{l('添加', 'Add')}</span>
                </button>
              </div>
              {selectedTags.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {selectedTags.map((tag) => (
                    <span
                      key={tag}
                      style={tagBadgeStyle(hueMap.get(tag) ?? 210)}
                      className="pq-tag-badge inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] px-1.5 py-[2px] text-pq-xs font-medium"
                    >
                      <span>{tag}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setPaperCustomFieldValue(
                            paperId,
                            col.id,
                            selectedTags.filter((item) => item !== tag),
                          )
                        }
                        className="opacity-70 hover:opacity-100"
                        aria-label={l('移除', 'Remove')}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              {isPickerOpen ? (
                <div className="rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-1.5">
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      addTag(tagDraft);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      autoFocus
                      value={tagDraft}
                      onChange={(event) => setTagDraft(event.target.value)}
                      placeholder={l('输入新值回车添加', 'New value…')}
                      className="h-6 min-w-0 flex-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm text-[var(--pq-text)] outline-none"
                    />
                    <button
                      type="submit"
                      className="h-6 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2 text-pq-xs font-medium text-[var(--pq-accent-text)]"
                    >
                      {l('加', 'Add')}
                    </button>
                  </form>
                  {pool.filter((opt) => !selectedTags.includes(opt)).length > 0 ? (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {pool
                        .filter(
                          (opt) =>
                            !selectedTags.includes(opt) &&
                            (!tagDraft.trim() || opt.toLowerCase().includes(tagDraft.trim().toLowerCase())),
                        )
                        .map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => addTag(opt)}
                            className="rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-1.5 py-0.5 text-pq-xs text-[var(--pq-text-muted)] hover:border-[var(--pq-accent)] hover:text-[var(--pq-accent)]"
                          >
                            {opt}
                          </button>
                        ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        }

        const isNumber = col.type === 'number';
        return (
          <div key={col.id} className="flex items-center justify-between gap-2 text-pq-sm">
            <span className="shrink-0 truncate text-[var(--pq-text-muted)]">{col.name}</span>
            <input
              type={isNumber ? 'number' : 'text'}
              value={rawValue === undefined || rawValue === null ? '' : String(rawValue)}
              onChange={(event) => {
                const raw = event.target.value;
                if (isNumber) {
                  const num = raw.trim() === '' ? null : Number(raw);
                  setPaperCustomFieldValue(
                    paperId,
                    col.id,
                    num !== null && Number.isFinite(num) ? num : null,
                  );
                } else {
                  setPaperCustomFieldValue(paperId, col.id, raw);
                }
              }}
              placeholder={l('未填', 'Empty')}
              className="h-7 max-w-[168px] min-w-[96px] rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)] focus:border-[var(--pq-border-strong)]"
            />
          </div>
        );
      })}
    </div>
  );
}
