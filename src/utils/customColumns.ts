import { useEffect, useState } from 'react';
import type { CustomLibraryColumn } from '../types/reader';

export type CustomFieldValue = string | number | boolean | string[];
export type CustomFieldValuesMap = Record<string, Record<string, CustomFieldValue>>;

const STORAGE_KEY = 'readit-custom-fields-v1';
export const CUSTOM_FIELD_VALUES_UPDATED_EVENT = 'readex:custom-field-values-updated';

export function loadCustomFieldValues(): CustomFieldValuesMap {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as CustomFieldValuesMap) : {};
  } catch {
    return {};
  }
}

export function saveCustomFieldValues(map: CustomFieldValuesMap): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors cleanly.
  }
  window.dispatchEvent(new CustomEvent(CUSTOM_FIELD_VALUES_UPDATED_EVENT));
}

export function setPaperCustomFieldValue(
  paperId: string,
  columnId: string,
  value: CustomFieldValue | null | undefined,
): void {
  const current = loadCustomFieldValues();
  const nextPaperFields = { ...(current[paperId] ?? {}) };
  const isEmpty =
    value === null ||
    value === undefined ||
    value === '' ||
    value === false ||
    (Array.isArray(value) && value.length === 0);

  if (isEmpty) {
    delete nextPaperFields[columnId];
  } else {
    nextPaperFields[columnId] = value;
  }

  const next: CustomFieldValuesMap = { ...current };
  if (Object.keys(nextPaperFields).length === 0) {
    delete next[paperId];
  } else {
    next[paperId] = nextPaperFields;
  }
  saveCustomFieldValues(next);
}

export function useCustomFieldValues(): CustomFieldValuesMap {
  const [values, setValues] = useState<CustomFieldValuesMap>(() => loadCustomFieldValues());

  useEffect(() => {
    const sync = () => setValues(loadCustomFieldValues());
    window.addEventListener(CUSTOM_FIELD_VALUES_UPDATED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(CUSTOM_FIELD_VALUES_UPDATED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return values;
}

export function collectCustomColumnOptionPool(
  column: CustomLibraryColumn,
  valuesMap: CustomFieldValuesMap,
): string[] {
  const pool = new Set<string>();
  for (const opt of column.options ?? []) {
    const trimmed = opt.trim();
    if (trimmed) pool.add(trimmed);
  }
  for (const paperFields of Object.values(valuesMap)) {
    const val = paperFields?.[column.id];
    if (Array.isArray(val)) {
      for (const item of val) {
        if (typeof item === 'string' && item.trim()) pool.add(item.trim());
      }
    } else if (typeof val === 'string' && val.trim()) {
      pool.add(val.trim());
    }
  }
  return Array.from(pool);
}
