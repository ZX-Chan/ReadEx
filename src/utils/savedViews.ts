export interface LibraryFilterSnapshot {
  ccfFilters: string[];
  icoreFilters?: string[];
  journalFilters?: string[];
  venueFilters: string[];
  yearFrom: string;
  yearTo: string;
  readFilters: Array<'unread' | 'read'>;
  onlyFavorite: boolean;
  onlyOverview: boolean;
  onlyMissingVenue: boolean;
  tagFilters: string[];
  customFilters: Record<string, string[]>;
}

export interface SavedLibraryView {
  id: string;
  name: string;
  filters: LibraryFilterSnapshot;
  createdAt: number;
}

export const SAVED_VIEWS_STORAGE_KEY = 'readex-saved-views-v1';
export const SAVED_VIEWS_UPDATED_EVENT = 'readex-saved-views-updated';

export function loadSavedLibraryViews(): SavedLibraryView[] {
  try {
    const raw = window.localStorage.getItem(SAVED_VIEWS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SavedLibraryView =>
        Boolean(item && typeof item.id === 'string' && typeof item.name === 'string' && item.filters),
    );
  } catch {
    return [];
  }
}

export function saveSavedLibraryViews(views: SavedLibraryView[]): void {
  try {
    window.localStorage.setItem(SAVED_VIEWS_STORAGE_KEY, JSON.stringify(views));
    window.dispatchEvent(new CustomEvent(SAVED_VIEWS_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors.
  }
}

export function addSavedLibraryView(
  name: string,
  filters: LibraryFilterSnapshot,
): SavedLibraryView[] {
  const trimmed = name.trim();
  if (!trimmed) return loadSavedLibraryViews();
  const current = loadSavedLibraryViews();
  const next: SavedLibraryView[] = [
    ...current,
    {
      id: `view-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      name: trimmed,
      filters,
      createdAt: Date.now(),
    },
  ];
  saveSavedLibraryViews(next);
  return next;
}

export function removeSavedLibraryView(viewId: string): SavedLibraryView[] {
  const next = loadSavedLibraryViews().filter((item) => item.id !== viewId);
  saveSavedLibraryViews(next);
  return next;
}
