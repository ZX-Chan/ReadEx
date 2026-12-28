import { create } from 'zustand';
import { resolveFallbackTabIdAfterClose } from './tabStateHelpers.ts';

export type AppTabType = 'library' | 'reader' | 'agent' | 'notes' | 'note' | 'review' | 'graph';

export interface BaseAppTab {
  id: string;
  type: AppTabType;
  title: string;
}

export interface LibraryTab extends BaseAppTab {
  id: 'home';
  type: 'library';
}

export interface ReaderTab extends BaseAppTab {
  type: 'reader';
  documentId: string;
  removed?: boolean;
}

export interface AgentTab extends BaseAppTab {
  id: 'agent';
  type: 'agent';
}

export interface NotesTab extends BaseAppTab {
  id: 'notes';
  type: 'notes';
}

export interface ReviewTab extends BaseAppTab {
  id: 'review';
  type: 'review';
}

export interface GraphTab extends BaseAppTab {
  id: 'graph';
  type: 'graph';
}

export interface NoteTab extends BaseAppTab {
  type: 'note';
  noteId: string;
  externalUpdate?: boolean;
}

export type AppTab = LibraryTab | ReaderTab | AgentTab | NotesTab | NoteTab | ReviewTab | GraphTab;

interface TabsState {
  tabs: AppTab[];
  // Kept only in this renderer, never store paths or PDF data for tab undo.
  closedPapers: { tab: ReaderTab; position: number }[];
  reopenPaper: () => void;
  forgetPapers: (documentIds: string[]) => void;
  activeTabId: string;
  splitTabId: string | null;
  openTab: (documentId: string, title: string) => string;
  openAgentTab: () => string;
  openNotesTab: () => string;
  openReviewTab: () => string;
  openGraphTab: () => string;
  openNoteTab: (noteId: string, title: string) => string;
  updateNoteTabTitle: (noteId: string, title: string) => void;
  setNoteTabExternalUpdate: (noteId: string, externalUpdate: boolean) => void;
  reorderTab: (sourceTabId: string, targetTabId: string, position: 'before' | 'after') => void;
  closeTab: (tabId: string) => void;
  setActiveTab: (tabId: string) => void;
  setSplitTab: (tabId: string | null) => void;
  clearSplitTab: () => void;
  swapSplitTabs: () => void;
  setHomeTabTitle: (title: string) => void;
}

export const HOME_TAB_ID = 'home';
export const AGENT_TAB_ID = 'agent';
export const NOTES_TAB_ID = 'notes';
export const REVIEW_TAB_ID = 'review';
export const GRAPH_TAB_ID = 'graph';

export function getHomeTabTitle(locale: 'zh-CN' | 'en-US') {
  return locale === 'en-US' ? 'Library' : '文库';
}

function createHomeTab(title = getHomeTabTitle('zh-CN')): LibraryTab {
  return {
    id: HOME_TAB_ID,
    type: 'library',
    title,
  };
}

function createReaderTabId(documentId: string): string {
  return `reader:${documentId}`;
}

function createNoteTabId(noteId: string): string {
  return `note:${noteId}`;
}

function createAgentTab(): AgentTab {
  return {
    id: AGENT_TAB_ID,
    type: 'agent',
    title: 'Buddy',
  };
}

function createNotesTab(): NotesTab {
  return {
    id: NOTES_TAB_ID,
    type: 'notes',
    title: '笔记',
  };
}

function createReviewTab(): ReviewTab {
  return {
    id: REVIEW_TAB_ID,
    type: 'review',
    title: '论文综述',
  };
}

function createGraphTab(): GraphTab {
  return {
    id: GRAPH_TAB_ID,
    type: 'graph',
    title: '知识图谱',
  };
}

export const useTabsStore = create<TabsState>()((set, get) => ({
  tabs: [createHomeTab()],
  closedPapers: [],
  reopenPaper: () => {
    const [last, ...rest] = get().closedPapers;
    if (!last) return;
    const tabs = get().tabs.slice();
    tabs.splice(Math.min(last.position, tabs.length), 0, last.tab);
    set({ tabs, activeTabId: last.tab.id, closedPapers: rest });
  },
  forgetPapers: documentIds => {
    const removed = new Set(documentIds);
    set(state => ({
      closedPapers: state.closedPapers.filter(({ tab }) => !removed.has(tab.documentId)),
      // Do not interrupt a reading session when a library record is removed.
      tabs: state.tabs.map(tab => tab.type === 'reader' && removed.has(tab.documentId)
        ? { ...tab, removed: true } : tab),
    }));
  },
  activeTabId: HOME_TAB_ID,
  splitTabId: null,
  openTab: (documentId, title) => {
    const nextTabId = createReaderTabId(documentId);
    const existingTab = get().tabs.find((tab) => tab.id === nextTabId);

    if (existingTab) {
      set({ activeTabId: existingTab.id });
      return existingTab.id;
    }

    const nextTab: ReaderTab = {
      id: nextTabId,
      type: 'reader',
      title,
      documentId,
    };

    set((state) => ({
      tabs: [...state.tabs, nextTab],
      closedPapers: state.closedPapers.filter(({ tab }) => tab.id !== nextTabId),
      activeTabId: nextTab.id,
    }));

    return nextTab.id;
  },
  openAgentTab: () => {
    const existingTab = get().tabs.find((tab) => tab.id === AGENT_TAB_ID);

    if (existingTab) {
      set({ activeTabId: existingTab.id });
      return existingTab.id;
    }

    const nextTab = createAgentTab();

    set((state) => ({
      tabs: [...state.tabs, nextTab],
      activeTabId: nextTab.id,
    }));

    return nextTab.id;
  },
  openNotesTab: () => {
    const existingTab = get().tabs.find((tab) => tab.id === NOTES_TAB_ID);

    if (existingTab) {
      set({ activeTabId: existingTab.id });
      return existingTab.id;
    }

    const nextTab = createNotesTab();

    set((state) => ({
      tabs: [...state.tabs, nextTab],
      activeTabId: nextTab.id,
    }));

    return nextTab.id;
  },
  openReviewTab: () => {
    const existingTab = get().tabs.find((tab) => tab.id === REVIEW_TAB_ID);

    if (existingTab) {
      set({ activeTabId: existingTab.id });
      return existingTab.id;
    }

    const nextTab = createReviewTab();

    set((state) => ({
      tabs: [...state.tabs, nextTab],
      activeTabId: nextTab.id,
    }));

    return nextTab.id;
  },
  openGraphTab: () => {
    const existingTab = get().tabs.find((tab) => tab.id === GRAPH_TAB_ID);

    if (existingTab) {
      set({ activeTabId: existingTab.id });
      return existingTab.id;
    }

    const nextTab = createGraphTab();

    set((state) => ({
      tabs: [...state.tabs, nextTab],
      activeTabId: nextTab.id,
    }));

    return nextTab.id;
  },
  openNoteTab: (noteId, title) => {
    const nextTabId = createNoteTabId(noteId);
    const normalizedTitle = title.trim() || '未命名笔记';
    const existingTab = get().tabs.find((tab) => tab.id === nextTabId);

    if (existingTab) {
      set((state) => ({
        tabs: state.tabs.map((tab) =>
          tab.id === nextTabId ? { ...tab, title: normalizedTitle } : tab,
        ),
        activeTabId: existingTab.id,
      }));
      return existingTab.id;
    }

    const nextTab: NoteTab = {
      id: nextTabId,
      type: 'note',
      title: normalizedTitle,
      noteId,
    };

    set((state) => ({
      tabs: [...state.tabs, nextTab],
      activeTabId: nextTab.id,
    }));

    return nextTab.id;
  },
  updateNoteTabTitle: (noteId, title) => {
    const tabId = createNoteTabId(noteId);
    const normalizedTitle = title.trim() || '未命名笔记';

    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.id === tabId && tab.type === 'note' && tab.title !== normalizedTitle
          ? { ...tab, title: normalizedTitle }
          : tab,
      ),
    }));
  },
  setNoteTabExternalUpdate: (noteId, externalUpdate) => {
    const tabId = createNoteTabId(noteId);

    set((state) => ({
      tabs: state.tabs.map((tab) =>
        tab.id === tabId && tab.type === 'note' && Boolean(tab.externalUpdate) !== externalUpdate
          ? { ...tab, externalUpdate }
          : tab,
      ),
    }));
  },
  reorderTab: (sourceTabId, targetTabId, position) => {
    if (sourceTabId === targetTabId) {
      return;
    }

    set((state) => {
      const sourceIndex = state.tabs.findIndex((tab) => tab.id === sourceTabId);
      const targetIndex = state.tabs.findIndex((tab) => tab.id === targetTabId);

      if (sourceIndex === -1 || targetIndex === -1) {
        return state;
      }

      const sourceTab = state.tabs[sourceIndex];
      const nextTabs = state.tabs.filter((tab) => tab.id !== sourceTabId);
      const nextTargetIndex = nextTabs.findIndex((tab) => tab.id === targetTabId);

      if (nextTargetIndex === -1) {
        return state;
      }

      const insertIndex = position === 'after' ? nextTargetIndex + 1 : nextTargetIndex;
      nextTabs.splice(insertIndex, 0, sourceTab);

      return {
        tabs: nextTabs,
      };
    });
  },
  closeTab: (tabId) => {
    if (tabId === HOME_TAB_ID) {
      return;
    }

    const { tabs, activeTabId } = get();
    const closingIndex = tabs.findIndex((tab) => tab.id === tabId);

    if (closingIndex === -1) {
      return;
    }

    const nextTabs = tabs.filter((tab) => tab.id !== tabId);
    const nextActiveTabId =
      activeTabId === tabId
        ? resolveFallbackTabIdAfterClose(tabs, tabId, HOME_TAB_ID)
        : activeTabId;
    const currentSplitTabId = get().splitTabId;
    const nextSplitTabId =
      currentSplitTabId === tabId || currentSplitTabId === nextActiveTabId
        ? null
        : currentSplitTabId;

    const closing = tabs[closingIndex];
    const previous = get().closedPapers;
    set({
      closedPapers: closing.type === 'reader' && !closing.removed
        ? [{ tab: closing, position: closingIndex }, ...previous].slice(0, 12) : previous,
      tabs: nextTabs.length > 0 ? nextTabs : [createHomeTab()],
      activeTabId: nextActiveTabId,
      splitTabId: nextSplitTabId,
    });
  },
  setActiveTab: (tabId) => {
    if (!get().tabs.some((tab) => tab.id === tabId)) {
      return;
    }

    set((state) => ({
      activeTabId: tabId,
      splitTabId: state.splitTabId === tabId ? null : state.splitTabId,
    }));
  },
  setSplitTab: (tabId) => {
    if (!tabId) {
      set({ splitTabId: null });
      return;
    }
    const state = get();
    const target = state.tabs.find((tab) => tab.id === tabId && tab.type === 'reader');
    if (!target) return;
    if (state.activeTabId === tabId) {
      const otherReader = state.tabs.find((tab) => tab.type === 'reader' && tab.id !== tabId);
      if (!otherReader) return;
      set({ activeTabId: otherReader.id, splitTabId: tabId });
      return;
    }
    const activeTab = state.tabs.find((tab) => tab.id === state.activeTabId);
    if (!activeTab || activeTab.type !== 'reader') {
      const firstOtherReader = state.tabs.find((tab) => tab.type === 'reader' && tab.id !== tabId);
      if (firstOtherReader) {
        set({ activeTabId: firstOtherReader.id, splitTabId: tabId });
      }
      return;
    }
    set({ splitTabId: tabId });
  },
  clearSplitTab: () => {
    set({ splitTabId: null });
  },
  swapSplitTabs: () => {
    const { activeTabId, splitTabId } = get();
    if (!splitTabId || splitTabId === activeTabId) return;
    set({ activeTabId: splitTabId, splitTabId: activeTabId });
  },
  setHomeTabTitle: (title) => {
    set((state) => {
      const homeTab = state.tabs.find((tab) => tab.id === HOME_TAB_ID && tab.type === 'library');

      if (homeTab?.title === title) {
        return state;
      }

      return {
        tabs: state.tabs.map((tab) =>
          tab.id === HOME_TAB_ID && tab.type === 'library' ? { ...tab, title } : tab,
        ),
      };
    });
  },
}));
