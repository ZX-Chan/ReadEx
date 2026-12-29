// Build branches from a preordered list. Use the actual depth sequence so
// imports with missing ancestors remain reachable, in the original order.
export interface OutlineNode<T> {
  item: T;
  index: number;
  children: OutlineNode<T>[];
}

export function groupOutline<T extends { depth: number }>(items: readonly T[]) {
  const roots: OutlineNode<T>[] = [];
  const stack: OutlineNode<T>[] = [];
  items.forEach((item, index) => {
    while (stack.length && stack[stack.length - 1].item.depth >= item.depth) stack.pop();
    const node: OutlineNode<T> = { item, index, children: [] };
    const siblings = stack.length ? stack[stack.length - 1].children : roots;
    siblings.push(node);
    stack.push(node);
  });
  return roots;
}

// Roll each already-grouped count up once per ancestor, not once per note.
// An invalid parent chain from an import must not trap a render in a loop.
export function countFolderItems(
  folders: readonly { id: string; parentId: string | null }[],
  groups: ReadonlyMap<string | null, readonly unknown[]>,
) {
  const parents = new Map(folders.map(folder => [folder.id, folder.parentId]));
  const counts = new Map<string, number>();
  for (const [id, items] of groups) {
    if (!id || !items.length) continue;
    const seen = new Set<string>();
    let current: string | null = id;
    while (current && parents.has(current) && !seen.has(current)) {
      seen.add(current);
      counts.set(current, (counts.get(current) ?? 0) + items.length);
      current = parents.get(current) ?? null;
    }
  }
  return counts;
}
