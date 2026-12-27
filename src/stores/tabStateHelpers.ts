export interface TabLike {
  id: string;
  type: string;
}

/**
 * Picks the tab to activate after closing `closingTabId`.
 * When closing a reader tab, prefers the nearest remaining reader tab
 * (previous first, then next) before falling back to `homeTabId`, so users
 * reading papers never get dropped unexpectedly into Graph, Buddy, or Notes.
 */
export function resolveFallbackTabIdAfterClose(
  tabs: TabLike[],
  closingTabId: string,
  homeTabId: string,
): string {
  const closingIndex = tabs.findIndex((tab) => tab.id === closingTabId);
  if (closingIndex === -1) {
    return tabs[0]?.id ?? homeTabId;
  }

  const closingTab = tabs[closingIndex];
  const remaining = tabs.filter((tab) => tab.id !== closingTabId);
  if (remaining.length === 0) {
    return homeTabId;
  }

  if (closingTab.type === 'reader') {
    for (let i = closingIndex - 1; i >= 0; i -= 1) {
      if (tabs[i].type === 'reader') {
        return tabs[i].id;
      }
    }
    for (let i = closingIndex + 1; i < tabs.length; i += 1) {
      if (tabs[i].type === 'reader') {
        return tabs[i].id;
      }
    }
    return homeTabId;
  }

  return remaining[Math.max(closingIndex - 1, 0)]?.id ?? homeTabId;
}
