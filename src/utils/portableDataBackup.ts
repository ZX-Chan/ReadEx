import {
  CATEGORY_COLORS_STORAGE_KEY,
  CATEGORY_COLORS_UPDATED_EVENT,
  loadCategoryColors,
  type CategoryColorMap,
} from './categoryColors';
import { CUSTOM_FIELD_VALUES_UPDATED_EVENT, loadCustomFieldValues } from './customColumns';
import { SAVED_VIEWS_UPDATED_EVENT, loadSavedLibraryViews, saveSavedLibraryViews } from './savedViews';
import type { CustomLibraryColumn, LibraryColumnKey } from '../types/reader';

const CUSTOM_FIELDS_STORAGE_KEY = 'readit-custom-fields-v1';
const CITATIONS_CACHE_KEY = 'readit-citations-v1';

export interface PortableLibraryMetaBackup {
  schema: 'readex-library-meta-v1';
  exportedAt: string;
  customFieldValues: Record<string, Record<string, string | number | boolean | string[]>>;
  citationsCache: Record<string, unknown>;
  savedViews: ReturnType<typeof loadSavedLibraryViews>;
  categoryColors?: CategoryColorMap;
  libraryCustomColumns?: CustomLibraryColumn[];
  libraryVisibleColumns?: LibraryColumnKey[];
  libraryAllowHorizontalScroll?: boolean;
}

export function buildPortableLibraryMetaBackup(options?: {
  libraryCustomColumns?: CustomLibraryColumn[];
  libraryVisibleColumns?: LibraryColumnKey[];
  libraryAllowHorizontalScroll?: boolean;
}): PortableLibraryMetaBackup {
  let citationsCache: Record<string, unknown> = {};
  try {
    const raw = window.localStorage.getItem(CITATIONS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        citationsCache = parsed as Record<string, unknown>;
      }
    }
  } catch {
    citationsCache = {};
  }

  return {
    schema: 'readex-library-meta-v1',
    exportedAt: new Date().toISOString(),
    customFieldValues: loadCustomFieldValues(),
    citationsCache,
    savedViews: loadSavedLibraryViews(),
    categoryColors: loadCategoryColors(),
    libraryCustomColumns: options?.libraryCustomColumns,
    libraryVisibleColumns: options?.libraryVisibleColumns,
    libraryAllowHorizontalScroll: options?.libraryAllowHorizontalScroll,
  };
}

export function downloadPortableLibraryMetaBackup(backup: PortableLibraryMetaBackup): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `readex-library-meta-${dateStamp}.json`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function applyPortableLibraryMetaBackup(
  rawText: string,
): {
  restoredFields: number;
  restoredViews: number;
  libraryCustomColumns?: CustomLibraryColumn[];
  libraryVisibleColumns?: LibraryColumnKey[];
  libraryAllowHorizontalScroll?: boolean;
} {
  const parsed = JSON.parse(rawText) as Partial<PortableLibraryMetaBackup>;
  if (!parsed || parsed.schema !== 'readex-library-meta-v1') {
    throw new Error('Invalid ReadEx backup file.');
  }

  let restoredFields = 0;
  if (parsed.customFieldValues && typeof parsed.customFieldValues === 'object') {
    const merged = { ...loadCustomFieldValues(), ...parsed.customFieldValues };
    restoredFields = Object.keys(parsed.customFieldValues).length;
    window.localStorage.setItem(CUSTOM_FIELDS_STORAGE_KEY, JSON.stringify(merged));
    window.dispatchEvent(new CustomEvent(CUSTOM_FIELD_VALUES_UPDATED_EVENT));
  }

  if (parsed.citationsCache && typeof parsed.citationsCache === 'object') {
    let current: Record<string, unknown> = {};
    try {
      const existing = window.localStorage.getItem(CITATIONS_CACHE_KEY);
      if (existing) current = JSON.parse(existing) as Record<string, unknown>;
    } catch {
      current = {};
    }
    window.localStorage.setItem(CITATIONS_CACHE_KEY, JSON.stringify({ ...current, ...parsed.citationsCache }));
  }

  let restoredViews = 0;
  if (Array.isArray(parsed.savedViews)) {
    const existing = loadSavedLibraryViews();
    const byId = new Map(existing.map((item) => [item.id, item]));
    for (const view of parsed.savedViews) {
      if (view && typeof view.id === 'string' && typeof view.name === 'string' && view.filters) {
        byId.set(view.id, view);
        restoredViews += 1;
      }
    }
    saveSavedLibraryViews([...byId.values()]);
    window.dispatchEvent(new CustomEvent(SAVED_VIEWS_UPDATED_EVENT));
  }

  if (parsed.categoryColors && typeof parsed.categoryColors === 'object' && !Array.isArray(parsed.categoryColors)) {
    const mergedColors = { ...loadCategoryColors(), ...parsed.categoryColors };
    window.localStorage.setItem(CATEGORY_COLORS_STORAGE_KEY, JSON.stringify(mergedColors));
    window.dispatchEvent(new CustomEvent(CATEGORY_COLORS_UPDATED_EVENT));
  }

  return {
    restoredFields,
    restoredViews,
    libraryCustomColumns: Array.isArray(parsed.libraryCustomColumns) ? parsed.libraryCustomColumns : undefined,
    libraryVisibleColumns: Array.isArray(parsed.libraryVisibleColumns) ? parsed.libraryVisibleColumns : undefined,
    libraryAllowHorizontalScroll:
      typeof parsed.libraryAllowHorizontalScroll === 'boolean' ? parsed.libraryAllowHorizontalScroll : undefined,
  };
}
