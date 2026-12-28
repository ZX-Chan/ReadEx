import type { LibraryAgentPlan, LibraryAgentPlanItem } from '../../services/libraryAgent';
import type { LiteratureCategory, LiteraturePaper } from '../../types/library';

export type OrganizeAction = { kind: 'organize'; tags: string[]; folder: string; favorite?: boolean };
export type BuddyAction = OrganizeAction | { kind: 'jump'; page: number } | { kind: 'slip'; thought: string } | { kind: 'enqueue' };
export const blankAction: OrganizeAction = { kind: 'organize', tags: [], folder: '' };

const key = (name: string) => name.trim().toLowerCase();
const literal = (text: string) => text.trim().replace(/^[「“"『](.+)[」”"』]$/u, '$1').trim();

export function splitTags(text: string) {
  const seen = new Set<string>();
  return text.split(/[,，、;；\n]+/).map(tag => literal(tag).replace(/^#\s*/, '').trim()).filter(tag => {
    if (!tag || seen.has(key(tag))) return false;
    seen.add(key(tag));
    return true;
  });
}

// Only whole, explicit commands. Questions and free-form requests still go to chat.
export function parseBuddyAction(input: string): BuddyAction | null {
  const text = input.trim().replace(/^\/?(?:请|麻烦)?(?:帮我)?\s*/, '');
  const slip = text.match(/^(?:记(?:个|下|一条)?便签|续读便签|reminder)\s*[:：]\s*(.+)$/iu);
  if (slip) return { kind: 'slip', thought: slip[1].trim() };
  // Match requests for help, not individual words in labels like 可解释性 or 自动驾驶.
  if (/[?？\n]|吗|呢|么|如何|哪些|适合|建议|理由|原因|根据|按主题/u.test(text)) return null;
  if (/解释(?:一下|这|该|下|它|为何|$)|自动(?:生成|选|打|加|推荐|归|分类|总结|整理|识别|分析|提取|判断|决定|处理|$)/u.test(text)) return null;
  const body = text.replace(/[。！!]$/, '').replace(/^(?:给|把|将)?(?:选中的?|这些|这几篇|这篇|当前|本文)(?:的)?(?:论文|文献|文章)?\s*/, '');
  const jump = body.match(/^(?:跳到|转到|翻到|打开)\s*第?\s*(\d{1,5})\s*页$/u) ?? body.match(/^go to page\s+(\d{1,5})$/i);
  if (jump) return { kind: 'jump', page: Number(jump[1]) };
  if (/^(?:(?:加入|加到|添加到)?稍后读|read later)$/i.test(body)) return { kind: 'enqueue' };
  if (/^(?:取消|加入)?收藏(?:(?:这篇|本文)(?:论文|文献)?)?$|^(?:un)?favou?rite$/i.test(body)) {
    return { ...blankAction, favorite: !/^(?:取消|un)/i.test(body) };
  }
  const destination = body.match(/(?:^|[,，;；]\s*|\s+|并且?)(?:归到|归入|归类到|放入|放进|放到|分类到|添加到|加入(?=分类|文件夹))(?:文件夹|分类)?\s*[:：]?\s*(.+)$/u)
    ?? body.match(/^file under\s*[:：]\s*(.+)$/i);
  const folder = destination ? literal(destination[1]) : '';
  const head = destination ? body.slice(0, destination.index).trim() : body;
  const tag = head.match(/^(?:(?:打上?|添加|加上?)标签(?:为)?|标签\s*[:：]|tags?\s*[:：])\s*[:：]?\s*(.+)$/iu)
    ?? head.match(/^(?:打上|加上|添加)\s*(.+?)\s*标签$/u);
  if (head && !tag) return null;
  const compound = /并(?!行|发|联|集)|然后|同时/u;
  if (compound.test(folder) || compound.test(tag?.[1] ?? '')) return null;
  if (/[，,；;]|稍后读/u.test(folder) || /归到|归入|放进|收藏/u.test(tag?.[1] ?? '')) return null;
  if (/^(?:文件夹|分类|[:：])$/.test(folder) || /^[:：]$/.test(tag?.[1] ?? '')) return null;
  const tags = splitTags(tag?.[1] ?? '');
  return (tags.length || folder) ? { kind: 'organize', tags, folder } : null;
}

export type FolderPath = { name: string; id: string | null }[];
export interface FolderChoice { id: string; label: string; path: FolderPath }

export function folderChoices(categories: LiteratureCategory[]): FolderChoice[] {
  const byId = new Map(categories.filter(c => !c.isSystem).map(c => [c.id, c]));
  const choices: FolderChoice[] = [];
  for (const category of byId.values()) {
    const path: FolderPath = [];
    const seen = new Set<string>();
    let node: LiteratureCategory | undefined = category;
    while (node && !seen.has(node.id)) {
      seen.add(node.id);
      path.unshift({ name: node.name, id: node.id });
      if (!node.parentId) {
        choices.push({ id: category.id, label: path.map(p => p.name).join(' / '), path });
        break;
      }
      node = byId.get(node.parentId);
    }
  }
  return choices;
}

export function resolveFolder(text: string, choices: FolderChoice[], selectedId?: string): {
  path: FolderPath; error?: 'invalid' | 'ambiguous' | 'missing';
} {
  if (selectedId) {
    const match = choices.find(c => c.id === selectedId);
    return match ? { path: match.path } : { path: [], error: 'missing' };
  }
  if (!text.trim()) return { path: [] };
  const names = text.split('/').map(s => s.trim());
  if (names.length > 12 || names.some(n => !n || n.length > 100 || n === '.' || n === '..')) return { path: [], error: 'invalid' };
  if (names.length === 1) {
    const hits = choices.filter(c => key(c.path[c.path.length - 1].name) === key(names[0]));
    if (hits.length > 1) return { path: [], error: 'ambiguous' };
    if (hits.length === 1) return { path: hits[0].path };
  }
  const path: FolderPath = [];
  for (const name of names) {
    const matches = choices.filter(c => c.path.length === path.length + 1 &&
      path.every((part, i) => part.id === c.path[i].id) && key(c.path[path.length].name) === key(name));
    if (matches.length > 1) return { path: [], error: 'ambiguous' };
    path.push(matches[0]?.path[path.length] ?? { id: null, name });
  }
  return { path };
}

export function prepareEdit(paper: LiteraturePaper, tags: string[], path: FolderPath, favorite?: boolean) {
  const existing = paper.tags.map(tag => tag.name);
  const seen = new Set(existing.map(key));
  const add = tags.filter(name => {
    if (seen.has(key(name))) return false;
    seen.add(key(name));
    return true;
  });
  const destination = path.length && !paper.categoryIds.includes(path[path.length - 1].id ?? '') ? path : [];
  const isFavorite = favorite === paper.isFavorite ? undefined : favorite;
  if (!add.length && !destination.length && isFavorite === undefined) return null;
  return {
    paperId: paper.id, tags: add, destination, isFavorite,
    before: { title: paper.title, tags: existing, categoryIds: paper.categoryIds, isFavorite: paper.isFavorite },
  };
}

export type BuddyEdit = NonNullable<ReturnType<typeof prepareEdit>>;
export interface OrganizeReceipt { token: string; count: number; created: number }

export function organizeSuggestions(items: LibraryAgentPlanItem[], options?: { applyCategories?: boolean; applyTags?: boolean }) {
  const suggestions = new Map<string, OrganizeAction>();
  for (const item of items) {
    const previous = suggestions.get(item.paperId);
    const tags = options?.applyTags === false ? [] : item.updateRequest?.tags ?? [];
    const folder = options?.applyCategories !== false && item.targetCategoryName
      ? [item.targetCategoryParentName, item.targetCategoryName].filter(Boolean).join('/') : '';
    if (!tags.length && !folder) continue;
    if (previous?.folder && folder && previous.folder !== folder) return null;
    suggestions.set(item.paperId, {
      kind: 'organize', tags: splitTags([...(previous?.tags ?? []), ...tags].join(', ')),
      folder: folder || previous?.folder || '',
    });
  }
  return suggestions;
}

export function scopedPlan(plan: LibraryAgentPlan, allowed: Set<string>, categories: LiteratureCategory[] = []): LibraryAgentPlan {
  if (plan.tool === 'delete-category') {
    const choices = folderChoices(categories);
    const items = plan.items.flatMap(item => {
      if (item.tool !== 'delete-category') return [];
      const name = key(item.deleteCategoryName ?? '');
      const matches = choices.filter(c => {
        const leaf = c.path[c.path.length - 1];
        return (!item.deleteCategoryId || item.deleteCategoryId === c.id) &&
          ((!name && item.deleteCategoryId) || key(leaf.name) === name || key(c.label) === name);
      });
      if (matches.length !== 1) return [];
      const { id, path, label } = matches[0];
      return [{ ...item, deleteCategoryId: id, deleteCategoryName: path[path.length - 1].name,
        deleteCategoryPath: path, paperTitle: label, before: label, title: label }];
    });
    return { ...plan, items, pending: !!items.length };
  }
  const items = plan.items.filter(item => {
    return item.tool === plan.tool && allowed.has(item.paperId) &&
      (!item.updateRequest || item.updateRequest.paperId === item.paperId) &&
      !item.deleteCategoryId && !item.deleteCategoryName;
  });
  return { ...plan, items, pending: items.length > 0 };
}
