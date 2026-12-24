export interface FolderColorOption {
  id: string;
  labelZh: string;
  labelEn: string;
  color: string;
}

// Restrained, low-saturation academic palette (6 colors + default neutral)
export const FOLDER_COLOR_OPTIONS: ReadonlyArray<FolderColorOption> = [
  { id: 'slate', labelZh: '钢蓝', labelEn: 'Slate Blue', color: '#3b6ea5' },
  { id: 'pine', labelZh: '松绿', labelEn: 'Pine', color: '#2f7a62' },
  { id: 'amber', labelZh: '琥珀', labelEn: 'Amber', color: '#b4742a' },
  { id: 'terra', labelZh: '陶红', labelEn: 'Terracotta', color: '#a84b3c' },
  { id: 'plum', labelZh: '雾紫', labelEn: 'Muted Plum', color: '#6f5a96' },
  { id: 'stone', labelZh: '青灰', labelEn: 'Cool Gray', color: '#6b7280' },
];

export const CATEGORY_COLORS_STORAGE_KEY = 'readex-category-colors-v1';
export const CATEGORY_COLORS_UPDATED_EVENT = 'readex-category-colors-updated';

export type CategoryColorMap = Record<string, string>;

export function loadCategoryColors(): CategoryColorMap {
  try {
    const raw = window.localStorage.getItem(CATEGORY_COLORS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as CategoryColorMap)
      : {};
  } catch {
    return {};
  }
}

export function setCategoryColor(categoryId: string, colorId: string | null): CategoryColorMap {
  const next = { ...loadCategoryColors() };
  if (!colorId) {
    delete next[categoryId];
  } else {
    next[categoryId] = colorId;
  }
  try {
    window.localStorage.setItem(CATEGORY_COLORS_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(CATEGORY_COLORS_UPDATED_EVENT));
  } catch {
    // Ignore quota errors.
  }
  return next;
}

export function resolveEffectiveCategoryHex(
  categoryId: string,
  colorMap: CategoryColorMap,
  parentById: Map<string, string | null>,
): string | null {
  let cursor: string | null = categoryId;
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const colorId = colorMap[cursor];
    if (colorId) {
      const option = FOLDER_COLOR_OPTIONS.find((item) => item.id === colorId);
      if (option) return option.color;
    }
    cursor = parentById.get(cursor) ?? null;
  }
  return null;
}
