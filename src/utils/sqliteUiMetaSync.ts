import { registerInstallSave, trackPendingWrite } from '../services/pendingWrites';
import { getLibraryUiMeta, setLibraryUiMeta } from '../services/library';
import {
  CATEGORY_COLORS_STORAGE_KEY,
  CATEGORY_COLORS_UPDATED_EVENT,
  loadCategoryColors,
  type CategoryColorMap,
} from './categoryColors';
import {
  CUSTOM_FIELD_VALUES_UPDATED_EVENT,
  loadCustomFieldValues,
  type CustomFieldValuesMap,
} from './customColumns';
import {
  SAVED_VIEWS_STORAGE_KEY,
  SAVED_VIEWS_UPDATED_EVENT,
  loadSavedLibraryViews,
  type SavedLibraryView,
} from './savedViews';

const CUSTOM_FIELDS_STORAGE_KEY = 'readit-custom-fields-v1';
const CITATIONS_CACHE_KEY = 'readit-citations-v1';
export const CITATIONS_CACHE_UPDATED_EVENT = 'readex-citations-updated';
const SQLITE_UI_META_KEY = 'readex_ui_state_v1';

interface SqliteUiStatePayload {
  version: 1;
  updatedAt: number;
  customFieldValues?: CustomFieldValuesMap;
  savedViews?: SavedLibraryView[];
  categoryColors?: CategoryColorMap;
  citationsCache?: Record<string, unknown>;
}

function readCitationsCacheRaw(): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(CITATIONS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function hasAnyPayloadData(payload: Partial<SqliteUiStatePayload>): boolean {
  return (
    Object.keys(payload.customFieldValues ?? {}).length > 0 ||
    (payload.savedViews ?? []).length > 0 ||
    Object.keys(payload.categoryColors ?? {}).length > 0 ||
    Object.keys(payload.citationsCache ?? {}).length > 0
  );
}

function collectLocalPayload(): SqliteUiStatePayload {
  return {
    version: 1,
    updatedAt: Date.now(),
    customFieldValues: loadCustomFieldValues(),
    savedViews: loadSavedLibraryViews(),
    categoryColors: loadCategoryColors(),
    citationsCache: readCitationsCacheRaw(),
  };
}

let syncStarted = false;
let suppressPersist = false;

export function startSqliteUiMetaSync(): () => void {
  if (typeof window === 'undefined' || syncStarted) {
    return () => {};
  }
  syncStarted = true;

  let persistTimer: number | null = null;
  let hydrated = false;

  const schedulePersist = () => {
    if (!hydrated || suppressPersist) return;
    if (persistTimer !== null) window.clearTimeout(persistTimer);
    persistTimer = window.setTimeout(() => {
      persistTimer = null;
      void trackPendingWrite(setLibraryUiMeta(SQLITE_UI_META_KEY, collectLocalPayload())).catch(() => {});
    }, 450);
  };

  void (async () => {
    try {
      const remote = await getLibraryUiMeta<SqliteUiStatePayload>(SQLITE_UI_META_KEY);
      const local = collectLocalPayload();

      if (remote && typeof remote === 'object' && remote.version === 1) {
        suppressPersist = true;
        try {
          if (remote.customFieldValues && typeof remote.customFieldValues === 'object') {
            const mergedFields = { ...local.customFieldValues, ...remote.customFieldValues };
            window.localStorage.setItem(CUSTOM_FIELDS_STORAGE_KEY, JSON.stringify(mergedFields));
            window.dispatchEvent(new CustomEvent(CUSTOM_FIELD_VALUES_UPDATED_EVENT));
          }
          if (Array.isArray(remote.savedViews)) {
            const localViews = local.savedViews ?? [];
            const nextViews = remote.savedViews.length > 0 ? remote.savedViews : localViews;
            window.localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(nextViews));
            window.dispatchEvent(new CustomEvent(SAVED_VIEWS_UPDATED_EVENT));
          }
          if (remote.categoryColors && typeof remote.categoryColors === 'object') {
            const mergedColors = { ...local.categoryColors, ...remote.categoryColors };
            window.localStorage.setItem(CATEGORY_COLORS_STORAGE_KEY, JSON.stringify(mergedColors));
            window.dispatchEvent(new CustomEvent(CATEGORY_COLORS_UPDATED_EVENT));
          }
          if (remote.citationsCache && typeof remote.citationsCache === 'object') {
            const mergedCitations = { ...local.citationsCache, ...remote.citationsCache };
            window.localStorage.setItem(CITATIONS_CACHE_KEY, JSON.stringify(mergedCitations));
            window.dispatchEvent(new CustomEvent(CITATIONS_CACHE_UPDATED_EVENT));
          }
        } finally {
          suppressPersist = false;
        }
      } else if (hasAnyPayloadData(local)) {
        // First run after upgrade: migrate existing localStorage data into SQLite once.
        await setLibraryUiMeta(SQLITE_UI_META_KEY, local);
      }
    } catch {
      // Leave localStorage intact if IPC is unavailable.
    } finally {
      hydrated = true;
    }
  })();

  const unregister = registerInstallSave(async () => {
    if (persistTimer === null) return;
    window.clearTimeout(persistTimer);
    persistTimer = null;
    await setLibraryUiMeta(SQLITE_UI_META_KEY, collectLocalPayload());
  });
  window.addEventListener(CUSTOM_FIELD_VALUES_UPDATED_EVENT, schedulePersist);
  window.addEventListener(SAVED_VIEWS_UPDATED_EVENT, schedulePersist);
  window.addEventListener(CATEGORY_COLORS_UPDATED_EVENT, schedulePersist);
  window.addEventListener(CITATIONS_CACHE_UPDATED_EVENT, schedulePersist);

  return () => {
    unregister();
    syncStarted = false;
    if (persistTimer !== null) window.clearTimeout(persistTimer);
    window.removeEventListener(CUSTOM_FIELD_VALUES_UPDATED_EVENT, schedulePersist);
    window.removeEventListener(SAVED_VIEWS_UPDATED_EVENT, schedulePersist);
    window.removeEventListener(CATEGORY_COLORS_UPDATED_EVENT, schedulePersist);
    window.removeEventListener(CITATIONS_CACHE_UPDATED_EVENT, schedulePersist);
  };
}
