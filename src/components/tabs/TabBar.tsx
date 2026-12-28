import { ArrowRightToLine, Columns2, MousePointer2, Undo2, X, XCircle } from 'lucide-react';
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { ContextMenu, type ContextMenuEntry } from '../ContextMenu';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useTabsStore, type AppTab } from '../../stores/useTabsStore';
import TabItem, { type TabDropPosition } from './TabItem';

const TAB_DRAG_MIME = 'application/x-paperquay-tab-id';

interface TabBarProps {
  tabs: AppTab[];
  activeTabId: string;
  splitTabId?: string | null;
  onSelect: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onSplitTab?: (tabId: string | null) => void;
  onReorder: (sourceTabId: string, targetTabId: string, position: TabDropPosition) => void;
}

function getDropPosition(event: ReactDragEvent<HTMLDivElement>): TabDropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  return event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
}

function TabBar({ tabs, activeTabId, splitTabId = null, onSelect, onClose, onSplitTab, onReorder }: TabBarProps) {
  const l = useLocaleText();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const hasClosedPaper = useTabsStore(state => state.closedPapers.length > 0);
  const [draggingTabId, setDraggingTabId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ tabId: string; position: TabDropPosition } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ tab: AppTab; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    function reveal() {
      const current = track?.querySelector<HTMLElement>('[data-active-tab="true"]');
      if (!current || !track || !track.clientWidth) return;
      const { left, right } = current.getBoundingClientRect();
      const bounds = track.getBoundingClientRect();
      if (right > bounds.right) track.scrollLeft += right - bounds.right;
      else if (left < bounds.left) track.scrollLeft -= bounds.left - left;
    }
    reveal();
    const resize = new ResizeObserver(reveal);
    resize.observe(track);
    return () => resize.disconnect();
  }, [activeTabId, tabs]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const scroll = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.deltaX || track.scrollWidth <= track.clientWidth) return;
      const unit = event.deltaMode === 1 ? 24 : event.deltaMode === 2 ? track.clientWidth : 1;
      track.scrollLeft += event.deltaY * unit;
      event.preventDefault();
    };
    track.addEventListener('wheel', scroll, { passive: false });
    return () => track.removeEventListener('wheel', scroll);
  }, []);

  useEffect(() => {
    if (!draggingTabId) {
      return undefined;
    }

    const handleWindowTabDrag = (event: DragEvent) => {
      const target = event.target;
      const insideTabBar = target instanceof Node && Boolean(rootRef.current?.contains(target));

      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
      }

      if (!insideTabBar) {
        event.stopPropagation();
      }
    };

    const handleWindowDrop = (event: DragEvent) => {
      const target = event.target;
      const insideTabBar = target instanceof Node && Boolean(rootRef.current?.contains(target));

      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
      }

      if (!insideTabBar) {
        event.stopPropagation();
      }

      setDraggingTabId(null);
      setDropTarget(null);
    };

    const handleWindowDragEnd = () => {
      setDraggingTabId(null);
      setDropTarget(null);
    };

    window.addEventListener('dragenter', handleWindowTabDrag, true);
    window.addEventListener('dragover', handleWindowTabDrag, true);
    window.addEventListener('drop', handleWindowDrop, true);
    window.addEventListener('dragend', handleWindowDragEnd, true);

    return () => {
      window.removeEventListener('dragenter', handleWindowTabDrag, true);
      window.removeEventListener('dragover', handleWindowTabDrag, true);
      window.removeEventListener('drop', handleWindowDrop, true);
      window.removeEventListener('dragend', handleWindowDragEnd, true);
    };
  }, [draggingTabId]);

  const handleDragStart = (event: ReactDragEvent<HTMLDivElement>, tabId: string) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(TAB_DRAG_MIME, tabId);
    setDraggingTabId(tabId);
  };

  const handleDragOver = (event: ReactDragEvent<HTMLDivElement>, tabId: string) => {
    const sourceTabId = draggingTabId || event.dataTransfer.getData(TAB_DRAG_MIME);
    if (!sourceTabId) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';

    if (sourceTabId === tabId) {
      setDropTarget((current) => (current?.tabId === tabId ? null : current));
      return;
    }

    const position = getDropPosition(event);
    setDropTarget((current) =>
      current?.tabId === tabId && current.position === position
        ? current
        : { tabId, position },
    );
  };

  const handleDragLeave = (event: ReactDragEvent<HTMLDivElement>, tabId: string) => {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) {
      return;
    }

    setDropTarget((current) => (current?.tabId === tabId ? null : current));
  };

  const handleDrop = (event: ReactDragEvent<HTMLDivElement>, tabId: string) => {
    event.preventDefault();
    const sourceTabId = event.dataTransfer.getData(TAB_DRAG_MIME) || draggingTabId;
    const position = dropTarget?.tabId === tabId ? dropTarget.position : getDropPosition(event);

    setDraggingTabId(null);
    setDropTarget(null);

    if (!sourceTabId || sourceTabId === tabId) {
      return;
    }

    onReorder(sourceTabId, tabId, position);
  };

  const handleDragEnd = () => {
    setDraggingTabId(null);
    setDropTarget(null);
  };

  const handleBarDragOver = (event: ReactDragEvent<HTMLDivElement>) => {
    if (!draggingTabId && !event.dataTransfer.types.includes(TAB_DRAG_MIME)) {
      return;
    }

    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };

  const handleContextMenu = (event: ReactMouseEvent<HTMLDivElement>, tab: AppTab) => {
    event.preventDefault();
    event.stopPropagation();
    setDraggingTabId(null);
    setDropTarget(null);
    setContextMenu({ tab, x: event.clientX, y: event.clientY });
  };

  const contextMenuEntries = useMemo<ContextMenuEntry[]>(() => {
    if (!contextMenu) return [];

    const targetTab = contextMenu.tab;
    const targetIndex = tabs.findIndex((tab) => tab.id === targetTab.id);
    const closable = targetTab.type !== 'library';
    const closableTabs = tabs.filter((tab) => tab.type !== 'library');
    const readerTabsCount = tabs.filter((tab) => tab.type === 'reader').length;
    const otherClosableTabs = closableTabs.filter((tab) => tab.id !== targetTab.id);
    const rightClosableTabs = targetIndex >= 0
      ? tabs.slice(targetIndex + 1).filter((tab) => tab.type !== 'library')
      : [];
    const isSplitTarget = splitTabId === targetTab.id;
    const otherReaderTab = tabs.find(
      (tab) => tab.type === 'reader' && tab.id !== targetTab.id,
    );

    const splitEntry: ContextMenuEntry[] =
      onSplitTab && targetTab.type === 'reader' && readerTabsCount >= 2
        ? [
            {
              id: 'split-tab',
              label: isSplitTarget
                ? l('取消分屏对照', 'Close split comparison')
                : targetTab.id === activeTabId && otherReaderTab
                  ? l(`与「${otherReaderTab.title}」分屏对照`, `Split with "${otherReaderTab.title}"`)
                  : l('在右侧分屏对照', 'Compare in split view'),
              disabled: !isSplitTarget && targetTab.id === activeTabId && !otherReaderTab,
              icon: <Columns2 className="h-4 w-4" strokeWidth={1.8} />,
              onSelect: () => {
                if (isSplitTarget) {
                  onSplitTab(null);
                  return;
                }
                if (targetTab.id === activeTabId && otherReaderTab) {
                  onSplitTab(otherReaderTab.id);
                  return;
                }
                onSplitTab(targetTab.id);
              },
            },
          ]
        : [];

    return [
      {
        id: 'activate-tab',
        label: l('切换到此标签', 'Switch to this tab'),
        tone: 'accent',
        icon: <MousePointer2 className="h-4 w-4" strokeWidth={1.8} />,
        onSelect: () => onSelect(targetTab.id),
      },
      ...splitEntry,
      { type: 'separator', id: 'tab-close-separator' },
      {
        id: 'reopen-reader',
        label: l('恢复刚关闭的论文', 'Reopen closed paper'),
        disabled: !hasClosedPaper,
        icon: <Undo2 className="h-4 w-4" strokeWidth={1.9} />,
        onSelect: () => useTabsStore.getState().reopenPaper(),
      },
      {
        id: 'close-tab',
        label: l('关闭标签', 'Close tab'),
        disabled: !closable,
        tone: 'danger',
        icon: <X className="h-4 w-4" strokeWidth={1.9} />,
        onSelect: () => onClose(targetTab.id),
      },
      {
        id: 'close-other-tabs',
        label: l('关闭其他标签', 'Close other tabs'),
        disabled: otherClosableTabs.length === 0,
        icon: <XCircle className="h-4 w-4" strokeWidth={1.8} />,
        onSelect: () => {
          for (const tab of otherClosableTabs) {
            onClose(tab.id);
          }
          onSelect(targetTab.id);
        },
      },
      {
        id: 'close-tabs-to-right',
        label: l('关闭右侧标签', 'Close tabs to the right'),
        disabled: rightClosableTabs.length === 0,
        icon: <ArrowRightToLine className="h-4 w-4" strokeWidth={1.8} />,
        onSelect: () => {
          for (const tab of rightClosableTabs) {
            onClose(tab.id);
          }
          onSelect(targetTab.id);
        },
      },
    ];
  }, [activeTabId, contextMenu, hasClosedPaper, l, onClose, onSelect, onSplitTab, splitTabId, tabs]);

  return (
    <div
      ref={rootRef}
      className="flex h-full min-w-0 flex-1 items-center px-1.5"
    >
      <div
        ref={trackRef}
        data-tab-track
        className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onDragOver={handleBarDragOver}
      >
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeTabId;
          const nextTab = tabs[index + 1];
          const nextIsActive = nextTab ? nextTab.id === activeTabId : false;
          const showDividerAfter = Boolean(nextTab) && !isActive && !nextIsActive;

          return (
            <TabItem
              key={tab.id}
              tab={tab}
              active={isActive}
              isSplit={tab.id === splitTabId}
              showDividerAfter={showDividerAfter}
              dragging={draggingTabId === tab.id}
              dropPosition={dropTarget?.tabId === tab.id ? dropTarget.position : null}
              onSelect={onSelect}
              onClose={onClose}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onDragEnd={handleDragEnd}
              onContextMenu={handleContextMenu}
            />
          );
        })}
      </div>
      {contextMenu ? (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          title={contextMenu.tab.title}
          entries={contextMenuEntries}
          onClose={() => setContextMenu(null)}
        />
      ) : null}
    </div>
  );
}

export default TabBar;
