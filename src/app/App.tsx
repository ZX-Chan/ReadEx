import { Component, Suspense, lazy, useEffect, useMemo, useState, type CSSProperties, type ErrorInfo, type ReactNode } from 'react';
import { startSqliteUiMetaSync } from '../utils/sqliteUiMetaSync';
import {
  Bot,
  FilePlus2,
  GitBranch,
  Library,
  Minus,
  NotebookText,
  Search,
  Settings2,
  Square,
  X,
  type LucideIcon,
} from 'lucide-react';
import Reader from '../features/reader/Reader';
import TabBar from '../components/tabs/TabBar';
import { CommandPaletteModal } from '../components/CommandPaletteModal';
import {
  emitOpenLibraryPaper,
  emitOpenNote,
  emitOpenPreferences,
  emitOpenStandalonePdf,
  emitToggleLibraryInspector,
  emitToggleLibrarySidebar,
  JUMP_TO_NOTE_ANCHOR_EVENT,
  LIBRARY_LAYOUT_STATE_EVENT,
  OPEN_LIBRARY_PAPER_EVENT,
  OPEN_NOTE_EVENT,
  SEND_TO_AGENT_EVENT,
  UI_LANGUAGE_CHANGED_EVENT,
  type LibraryLayoutStateDetail,
} from './appEvents';

const AgentWorkspace = lazy(() => import('../features/agent/AgentWorkspace'));
const NotesWorkspace = lazy(() => import('../features/notes/NotesWorkspace'));
const SceneryWindow = lazy(() => import('../features/appearance/SceneryWindow'));
const JacketStudio = lazy(() => import('../features/literature/components/JacketStudio'));
const KnowledgeGraphWorkspace = lazy(() => import('../features/graph/KnowledgeGraphWorkspace'));
import { PAPERQUAY_ICON_URL } from './appIcon';
import { AppLocaleProvider } from '../i18n/uiLanguage';
import { getCurrentWindow } from '../platform/electron/window';
import { useThemeStore } from '../stores/useThemeStore';
import { AppearanceButton, AppearanceDialog } from '../features/appearance/AppearancePanel';
import { useJacketEditor } from '../features/literature/useBookJacket';
import { FocusClockButton } from '../features/desk/FocusClock';
import { HOME_TAB_ID, useTabsStore } from '../stores/useTabsStore';
import { loadSettings, SETTINGS_UPDATED_EVENT } from '../features/reader/readerShared';
import {
  GITHUB_SYNC_SETTINGS_CHANGED_EVENT,
  getGithubSyncSettings,
  runGithubSync,
  subscribeGithubSyncState,
  type GithubSyncLiveState,
} from '../services/githubSync';
import {
  APP_UPDATE_STATUS_CHANGED_EVENT,
  checkAppUpdate,
  markStartupUpdateChecked,
  shouldRunStartupUpdateCheck,
  type AppUpdateStatus,
} from '../services/appUpdate';
import type { NavLayout } from '../types/reader';

type AppWorkspaceKey = 'library' | 'agent' | 'notes' | 'review' | 'graph';
type UiLanguage = 'zh-CN' | 'en-US';

interface AppWorkspaceItem {
  key: AppWorkspaceKey;
  icon: LucideIcon;
  labelZh: string;
  labelEn: string;
}

const ACTIVE_WORKSPACE_STORAGE_KEY = 'paperquay-active-workspace-v1';
const SETTINGS_STORAGE_KEY = 'paper-reader-settings-v3';

const workspaces: AppWorkspaceItem[] = [
  { key: 'library', icon: Library, labelZh: '文库', labelEn: 'Library' },
  { key: 'agent', icon: Bot, labelZh: 'Buddy', labelEn: 'Buddy' },
  { key: 'graph', icon: GitBranch, labelZh: '图谱', labelEn: 'Graph' },
  { key: 'notes', icon: NotebookText, labelZh: '笔记', labelEn: 'Notes' },
];

interface WorkspaceErrorBoundaryProps {
  children: ReactNode;
  name: string;
  resetKey: string;
}

interface WorkspaceErrorBoundaryState {
  error: Error | null;
}

class WorkspaceErrorBoundary extends Component<WorkspaceErrorBoundaryProps, WorkspaceErrorBoundaryState> {
  state: WorkspaceErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): WorkspaceErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[paperquay] ${this.props.name} workspace crashed`, error, info);
  }

  componentDidUpdate(previousProps: WorkspaceErrorBoundaryProps) {
    if (previousProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="pq-floating-canvas flex h-full min-h-0 items-center justify-center p-6">
          <div className="max-w-xl rounded-[var(--pq-radius-lg)] bg-[var(--pq-surface-2)] p-5">
            <div className="text-sm font-semibold text-[var(--pq-text)]">
              {this.props.name} workspace failed to load
            </div>
            <pre className="mt-3 max-h-44 overflow-auto whitespace-pre-wrap rounded-[var(--pq-radius-lg)] bg-[var(--pq-surface-1)] p-3 text-xs leading-5 text-[var(--pq-text-muted)]">
              {this.state.error.message}
            </pre>
            <button
              type="button"
              className="pq-button mt-3 h-8 rounded-full px-3.5 text-xs"
              onClick={() => this.setState({ error: null })}
            >
              Reload workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

function loadUiLanguage(): UiLanguage {
  try {
    const rawValue = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    const parsed = rawValue ? JSON.parse(rawValue) : null;
    return parsed?.uiLanguage === 'en-US' ? 'en-US' : 'zh-CN';
  } catch {
    return 'zh-CN';
  }
}

function loadInitialWorkspace(): AppWorkspaceKey {
  const stored = window.localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  return stored === 'agent' || stored === 'notes' || stored === 'graph' ? stored : 'library';
}

function isMacPlatform() {
  const bridgePlatform = window.paperquay?.platform;

  if (bridgePlatform) {
    return bridgePlatform === 'darwin';
  }

  return /Mac|Macintosh/i.test(`${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`);
}

function App() {
  const appWindow = getCurrentWindow();
  const isMac = isMacPlatform();
  const tabs = useTabsStore((state) => state.tabs);
  const activeTabId = useTabsStore((state) => state.activeTabId);
  const splitTabId = useTabsStore((state) => state.splitTabId);
  const closeTab = useTabsStore((state) => state.closeTab);
  const reorderTab = useTabsStore((state) => state.reorderTab);
  const setActiveTab = useTabsStore((state) => state.setActiveTab);
  const setSplitTab = useTabsStore((state) => state.setSplitTab);
  const openAgentTab = useTabsStore((state) => state.openAgentTab);
  const openNotesTab = useTabsStore((state) => state.openNotesTab);
  const openReviewTab = useTabsStore((state) => state.openReviewTab);
  const openGraphTab = useTabsStore((state) => state.openGraphTab);
  const [uiLanguage, setUiLanguage] = useState<UiLanguage>(loadUiLanguage);
  const [navLayout, setNavLayout] = useState<NavLayout>(() => loadSettings().navLayout);
  const [libraryLayout, setLibraryLayout] = useState<LibraryLayoutStateDetail>({
    sidebarOpen: true,
    inspectorOpen: true,
  });
  const [palette, setPalette] = useState<'all' | 'actions' | null>(null);
  const [availableUpdateVersion, setAvailableUpdateVersion] = useState('');
  const [syncLiveState, setSyncLiveState] = useState<GithubSyncLiveState | null>(null);
  const setThemeMode = useThemeStore(state => state.setMode);
  const sceneryOpen = useThemeStore(state => state.sceneryOpen);
  const jacket = useJacketEditor(state => state.request);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const isEnglish = uiLanguage === 'en-US';
  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeTabId) ?? tabs[0],
    [activeTabId, tabs],
  );
  const activeWorkspace: AppWorkspaceKey =
    activeTab?.type === 'agent'
      ? 'agent'
      : activeTab?.type === 'review'
        ? 'review'
        : activeTab?.type === 'graph'
          ? 'graph'
          : activeTab?.type === 'notes' || activeTab?.type === 'note'
            ? 'notes'
            : 'library';
  const [visitedWorkspaces, setVisitedWorkspaces] = useState<Set<AppWorkspaceKey>>(
    () => new Set<AppWorkspaceKey>(['library', activeWorkspace]),
  );
  const visibleTopTabs = useMemo(
    () => tabs.filter((tab) => tab.type !== 'agent' && tab.type !== 'graph' && tab.type !== 'notes'),
    [tabs],
  );
  const isLibraryHome = activeWorkspace === 'library' && activeTab?.id === HOME_TAB_ID;

  useEffect(() => {
    window.localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, activeWorkspace);
    setVisitedWorkspaces((prev) => {
      if (prev.has(activeWorkspace)) return prev;
      const next = new Set(prev);
      next.add(activeWorkspace);
      return next;
    });
  }, [activeWorkspace]);

  useEffect(() => {
    let disposed = false;
    let intervalId: number | null = null;
    let startupTimerId: number | null = null;
    let running = false;

    const unsubscribeSync = subscribeGithubSyncState((live) => {
      if (!disposed) setSyncLiveState(live);
    });

    const triggerBackgroundSync = async () => {
      if (disposed || running) return;
      running = true;
      try {
        await runGithubSync('sync');
      } catch (error) {
        console.warn('[readex] Background GitHub sync failed:', error);
      } finally {
        running = false;
      }
    };

    const applyAutoSyncSchedule = (allowStartupSync: boolean) => {
      if (intervalId !== null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
      if (startupTimerId !== null) {
        window.clearTimeout(startupTimerId);
        startupTimerId = null;
      }
      void getGithubSyncSettings()
        .then((cfg) => {
          if (disposed || !cfg.enabled || !cfg.owner || !cfg.repo || !cfg.tokenConfigured) {
            return;
          }
          if (allowStartupSync && cfg.autoSyncOnStartup) {
            startupTimerId = window.setTimeout(() => {
              void triggerBackgroundSync();
            }, 2500);
          }
          if (cfg.autoSyncIntervalMinutes > 0) {
            intervalId = window.setInterval(() => {
              void triggerBackgroundSync();
            }, cfg.autoSyncIntervalMinutes * 60 * 1000);
          }
        })
        .catch(() => {});
    };

    applyAutoSyncSchedule(true);
    const handleSyncSettingsChanged = () => applyAutoSyncSchedule(false);
    window.addEventListener(GITHUB_SYNC_SETTINGS_CHANGED_EVENT, handleSyncSettingsChanged);

    return () => {
      disposed = true;
      unsubscribeSync();
      window.removeEventListener(GITHUB_SYNC_SETTINGS_CHANGED_EVENT, handleSyncSettingsChanged);
      if (intervalId !== null) window.clearInterval(intervalId);
      if (startupTimerId !== null) window.clearTimeout(startupTimerId);
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    const handleUpdateEvent = (event: Event) => {
      const detail = (event as CustomEvent<AppUpdateStatus>).detail;
      if (!disposed && detail) {
        setAvailableUpdateVersion(detail.hasUpdate ? detail.latestVersion : '');
      }
    };
    window.addEventListener(APP_UPDATE_STATUS_CHANGED_EVENT, handleUpdateEvent);

    let timer: number | null = null;
    if (shouldRunStartupUpdateCheck()) {
      timer = window.setTimeout(() => {
        markStartupUpdateChecked();
        void checkAppUpdate()
          .then((status) => {
            if (!disposed && status.hasUpdate && status.latestVersion) {
              setAvailableUpdateVersion(status.latestVersion);
            }
          })
          .catch(() => {});
      }, 4000);
    }

    return () => {
      disposed = true;
      if (timer !== null) window.clearTimeout(timer);
      window.removeEventListener(APP_UPDATE_STATUS_CHANGED_EVENT, handleUpdateEvent);
    };
  }, []);

  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      const mod = event.ctrlKey || event.metaKey;
      if (event.altKey || event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]')) return;
      if (!mod && event.key === 'F1' && !event.shiftKey) {
        event.preventDefault();
        if (!event.repeat) setPalette('actions');
        return;
      }
      if (!mod) return;

      const key = event.key.toLowerCase();

      if (key === 'k' && !event.shiftKey) {
        event.preventDefault();
        if (!event.repeat) setPalette('all');
        return;
      }

      if (event.key === ',' && !event.shiftKey) {
        event.preventDefault();
        emitOpenPreferences();
        return;
      }

      if (key === 't' && event.shiftKey) {
        if (palette || (event.target as HTMLElement | null)?.closest?.('[role="dialog"]')) return;
        event.preventDefault();
        if (!event.repeat) useTabsStore.getState().reopenPaper();
        return;
      }

      if (key === 'w' && !event.shiftKey) {
        if (activeTab && (activeTab.type === 'reader' || activeTab.type === 'note')) {
          event.preventDefault();
          closeTab(activeTab.id);
        }
        return;
      }

      if (event.key === 'Tab' && visibleTopTabs.length > 1) {
        event.preventDefault();
        const currentIdx = visibleTopTabs.findIndex((tab) => tab.id === activeTabId);
        const delta = event.shiftKey ? -1 : 1;
        const nextIdx = currentIdx < 0
          ? 0
          : (currentIdx + delta + visibleTopTabs.length) % visibleTopTabs.length;
        setActiveTab(visibleTopTabs[nextIdx].id);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [activeTab, activeTabId, closeTab, palette, setActiveTab, visibleTopTabs]);

  useEffect(() => startSqliteUiMetaSync(), []);

  useEffect(() => {
    const initialWorkspace = loadInitialWorkspace();

    if (initialWorkspace === 'agent') {
      openAgentTab();
      return;
    }

    if (initialWorkspace === 'notes') {
      openNotesTab();
      return;
    }

    if (initialWorkspace === 'review') {
      openReviewTab();
      return;
    }

    if (initialWorkspace === 'graph') {
      openGraphTab();
    }
  }, [openAgentTab, openGraphTab, openNotesTab, openReviewTab]);

  useEffect(() => {
    const handleLanguageChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ language?: UiLanguage }>).detail;
      setUiLanguage(detail?.language === 'en-US' ? 'en-US' : 'zh-CN');
    };

    window.addEventListener(UI_LANGUAGE_CHANGED_EVENT, handleLanguageChanged);
    return () => {
      window.removeEventListener(UI_LANGUAGE_CHANGED_EVENT, handleLanguageChanged);
    };
  }, []);

  useEffect(() => {
    const handleLibraryLayoutState = (event: Event) => {
      const detail = (event as CustomEvent<LibraryLayoutStateDetail>).detail;
      if (detail) {
        setLibraryLayout(detail);
      }
    };

    window.addEventListener(LIBRARY_LAYOUT_STATE_EVENT, handleLibraryLayoutState);
    return () => {
      window.removeEventListener(LIBRARY_LAYOUT_STATE_EVENT, handleLibraryLayoutState);
    };
  }, []);

  const dispatchReaderAction = (action: () => void) => {
    setActiveTab(HOME_TAB_ID);
    window.setTimeout(action, 0);
  };

  const handleOpenStandalonePdf = () => {
    dispatchReaderAction(emitOpenStandalonePdf);
  };

  const handleToggleSidebar = () => {
    if (!isLibraryHome) {
      setActiveTab(HOME_TAB_ID);
      return;
    }
    emitToggleLibrarySidebar();
  };

  const handleToggleInspector = () => {
    if (!isLibraryHome) {
      setActiveTab(HOME_TAB_ID);
      return;
    }
    emitToggleLibraryInspector();
  };

  const handleOpenWorkspace = (key: AppWorkspaceKey) => {
    if (key === 'library') {
      setActiveTab(HOME_TAB_ID);
      return;
    }
    if (key === 'agent') {
      openAgentTab();
      return;
    }
    if (key === 'review') {
      openReviewTab();
      return;
    }
    if (key === 'graph') {
      openGraphTab();
      return;
    }
    openNotesTab();
  };

  useEffect(() => {
    const syncNavLayout = () => {
      setNavLayout(loadSettings().navLayout);
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncNavLayout);
    return () => window.removeEventListener(SETTINGS_UPDATED_EVENT, syncNavLayout);
  }, []);

  useEffect(() => {
    const handleJumpToReader = () => {
      window.setTimeout(() => {
        const { activeTabId: nextActiveTabId, tabs: nextTabs } = useTabsStore.getState();
        const nextActiveTab = nextTabs.find((tab) => tab.id === nextActiveTabId);

        if (!nextActiveTab || nextActiveTab.type === 'agent' || nextActiveTab.type === 'notes' || nextActiveTab.type === 'note' || nextActiveTab.type === 'review' || nextActiveTab.type === 'graph') {
          setActiveTab(HOME_TAB_ID);
        }
      }, 0);
    };

    const handleSendToAgent = () => {
      openAgentTab();
    };
    const handleOpenNote = () => {
      openNotesTab();
    };
    window.addEventListener(JUMP_TO_NOTE_ANCHOR_EVENT, handleJumpToReader);
    window.addEventListener(OPEN_LIBRARY_PAPER_EVENT, handleJumpToReader);
    window.addEventListener(SEND_TO_AGENT_EVENT, handleSendToAgent);
    window.addEventListener(OPEN_NOTE_EVENT, handleOpenNote);
    return () => {
      window.removeEventListener(JUMP_TO_NOTE_ANCHOR_EVENT, handleJumpToReader);
      window.removeEventListener(OPEN_LIBRARY_PAPER_EVENT, handleJumpToReader);
      window.removeEventListener(SEND_TO_AGENT_EVENT, handleSendToAgent);
      window.removeEventListener(OPEN_NOTE_EVENT, handleOpenNote);
    };
  }, [openAgentTab, openNotesTab, setActiveTab]);

  const handleOpenPreferences = () => {
    emitOpenPreferences();
  };

  const handleCycleThemeMode = () => {
    setThemeMode(useThemeStore.getState().resolved === 'light' ? 'dark' : 'light');
  };

  const handleWindowMinimize = () => {
    void appWindow.minimize().catch(console.error);
  };

  const handleWindowToggleMaximize = () => {
    void appWindow.toggleMaximize().catch(console.error);
  };

  const handleWindowClose = () => {
    void appWindow.close().catch(console.error);
  };

  const openPdfLabel = isEnglish ? 'Open PDF' : '打开 PDF';
  const settingsLabel = isEnglish ? 'Settings' : '设置';
  const sidebarLabel = isEnglish ? 'Toggle sidebar ([)' : '切换侧栏 ([)';
  const inspectorLabel = isEnglish ? 'Toggle inspector (])' : '切换检查器 (])';
  const minimizeWindowLabel = isEnglish ? 'Minimize window' : '最小化窗口';
  const minimizeLabel = isEnglish ? 'Minimize' : '最小化';
  const maximizeWindowLabel = isEnglish ? 'Maximize or restore window' : '最大化或还原窗口';
  const maximizeLabel = isEnglish ? 'Maximize / Restore' : '最大化 / 还原';
  const closeWindowLabel = isEnglish ? 'Close window' : '关闭窗口';
  const closeLabel = isEnglish ? 'Close' : '关闭';

  return (
    <AppLocaleProvider value={uiLanguage}>
      <div className="pq-app-shell flex h-screen w-screen flex-col overflow-hidden bg-[var(--pq-bg-primary)] text-[var(--pq-text)] antialiased">
        <header
          className={[
            'pq-titlebar flex h-[40px] shrink-0 items-center border-b border-[var(--pq-border)] bg-[var(--pq-sidebar)] pr-0 select-none',
            isMac ? 'gap-2 pl-[78px]' : navLayout === 'left' ? 'gap-0 pl-0' : 'gap-0 pl-2.5',
          ].join(' ')}
        >
          {!isMac ? (
            <div
              className={[
                'flex h-full shrink-0 items-center justify-center',
                navLayout === 'left' ? 'w-[60px] border-r border-[var(--pq-border-subtle)]' : 'mr-2',
              ].join(' ')}
              data-window-drag-region
              onDoubleClick={handleWindowToggleMaximize}
              title="ReadEx"
            >
              <img
                src={PAPERQUAY_ICON_URL}
                alt="ReadEx"
                className="h-[22px] w-[22px] object-contain"
                draggable={false}
              />
            </div>
          ) : null}

          {navLayout === 'top' ? (
            <nav
              className="pq-top-workspaces flex h-full shrink-0 items-center gap-0.5"
              aria-label={isEnglish ? 'Workspaces' : '工作区'}
              style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            >
              {workspaces.map((workspace) => {
                const Icon = workspace.icon;
                const active = workspace.key === activeWorkspace;
                const label = isEnglish ? workspace.labelEn : workspace.labelZh;
                return (
                  <button
                    key={workspace.key}
                    type="button"
                    data-tour={`workspace-${workspace.key}`}
                    onClick={() => handleOpenWorkspace(workspace.key)}
                    title={label}
                    aria-label={label}
                    aria-current={active ? 'page' : undefined}
                    className={[
                      'pq-app-topnav-item relative inline-flex h-full items-center gap-1.5 px-2.5 font-medium transition-colors',
                      active
                        ? 'text-[var(--pq-accent)]'
                        : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                    ].join(' ')}
                  >
                    <Icon className="h-[13.5px] w-[13.5px]" strokeWidth={active ? 2 : 1.75} />
                    <span className="hidden sm:inline">{label}</span>
                  </button>
                );
              })}
            </nav>
          ) : null}

          {navLayout === 'top' && visibleTopTabs.filter((t) => t.id !== HOME_TAB_ID).length > 0 ? (
            <div className="mx-2 h-4 w-px shrink-0 bg-[var(--pq-border-strong)]" />
          ) : null}

          <div
            className="flex h-full min-w-0 flex-1 items-center"
            data-window-drag-region
            onDoubleClick={isMac ? undefined : handleWindowToggleMaximize}
          >
            <div
              className="flex h-full min-w-0 max-w-full items-center"
              style={{ WebkitAppRegion: 'no-drag' } as CSSProperties}
            >
              <TabBar
                tabs={visibleTopTabs.filter((t) => t.id !== HOME_TAB_ID)}
                activeTabId={activeTabId}
                splitTabId={splitTabId}
                onSelect={setActiveTab}
                onClose={closeTab}
                onReorder={reorderTab}
                onSplitTab={setSplitTab}
              />
            </div>
            <div className="min-w-4 flex-1 self-stretch" data-window-drag-region />
          </div>

          <div className="pq-titlebar-actions flex h-full shrink-0 items-center gap-1 pr-1 sm:pr-0">
            {isLibraryHome ? (
              <>
                <button
                  type="button"
                  onClick={handleToggleSidebar}
                  aria-pressed={libraryLayout.sidebarOpen}
                  className={[
                    'pq-icon-button h-7 w-7 cursor-default',
                    libraryLayout.sidebarOpen ? 'text-[var(--pq-text)]' : 'text-[var(--pq-text-faint)]',
                  ].join(' ')}
                  title={sidebarLabel}
                  aria-label={sidebarLabel}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="h-[15px] w-[15px]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    aria-hidden="true"
                  >
                    <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
                    {libraryLayout.sidebarOpen ? (
                      <path
                        d="M3.75 3.5H6V12.5H3.75C2.92 12.5 2.25 11.83 2.25 11V5C2.25 4.17 2.92 3.5 3.75 3.5Z"
                        fill="currentColor"
                        stroke="none"
                      />
                    ) : (
                      <line x1="5.75" y1="3" x2="5.75" y2="13" />
                    )}
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={handleToggleInspector}
                  aria-pressed={libraryLayout.inspectorOpen}
                  className={[
                    'pq-icon-button h-7 w-7 cursor-default',
                    libraryLayout.inspectorOpen ? 'text-[var(--pq-text)]' : 'text-[var(--pq-text-faint)]',
                  ].join(' ')}
                  title={inspectorLabel}
                  aria-label={inspectorLabel}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className="h-[15px] w-[15px]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    aria-hidden="true"
                  >
                    <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2" />
                    {libraryLayout.inspectorOpen ? (
                      <path
                        d="M10 3.5H12.25C13.08 3.5 13.75 4.17 13.75 5V11C13.75 11.83 13.08 12.5 12.25 12.5H10V3.5Z"
                        fill="currentColor"
                        stroke="none"
                      />
                    ) : (
                      <line x1="10.25" y1="3" x2="10.25" y2="13" />
                    )}
                  </svg>
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={() => setPalette('all')}
              className="pq-icon-button h-7 w-7 cursor-default"
              title={isEnglish ? 'Quick search (Ctrl+K) · Commands (F1)' : '快捷搜索 (Ctrl+K) · 快捷操作 (F1)'}
              aria-keyshortcuts="Control+K Meta+K F1"
              aria-label={isEnglish ? 'Command Palette' : '命令面板'}
            >
              <Search className="h-[15px] w-[15px]" strokeWidth={1.8} />
            </button>

            <FocusClockButton />
            <AppearanceButton onOpen={() => setGalleryOpen(true)} />

            <button
              type="button"
              onClick={handleOpenStandalonePdf}
              data-tour="open-pdf"
              className="pq-icon-button hidden h-7 w-7 cursor-default sm:inline-flex"
              title={openPdfLabel}
              aria-label={openPdfLabel}
            >
              <FilePlus2 className="h-[15px] w-[15px]" strokeWidth={1.8} />
            </button>

            {syncLiveState?.running ? (
              <button
                type="button"
                onClick={() => emitOpenPreferences('sync')}
                className="pq-background-status hidden h-6 items-center gap-1.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-accent)] hover:text-[var(--pq-text)] sm:inline-flex"
                title={syncLiveState.progress?.message || (isEnglish ? 'GitHub Sync in progress' : 'GitHub 云同步正在后台运行')}
              >
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[var(--pq-accent)]" />
                <span>
                  {syncLiveState.progress && syncLiveState.progress.total > 0
                    ? `${isEnglish ? 'Syncing' : '同步中'} ${syncLiveState.progress.completed}/${syncLiveState.progress.total}`
                    : isEnglish
                      ? 'Syncing…'
                      : '云同步中…'}
                </span>
              </button>
            ) : null}

            {availableUpdateVersion ? (
              <button
                type="button"
                onClick={() => emitOpenPreferences('updates')}
                className="pq-background-status hidden h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-2 text-pq-xs font-medium text-[var(--pq-accent)] transition-colors hover:bg-[var(--pq-accent-bg-hover)] sm:inline-flex"
                title={isEnglish ? `New version v${availableUpdateVersion} available` : `发现新版本 v${availableUpdateVersion}，点击查看更新`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--pq-accent)]" />
                <span>v{availableUpdateVersion}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleOpenPreferences}
              data-tour="settings"
              className="pq-icon-button relative h-7 w-7 cursor-default"
              title={availableUpdateVersion ? `${settingsLabel} (v${availableUpdateVersion})` : settingsLabel}
              aria-label={settingsLabel}
            >
              <Settings2 className="h-[15px] w-[15px]" strokeWidth={1.8} />
              {availableUpdateVersion ? (
                <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-[var(--pq-accent)]" />
              ) : null}
            </button>

            {!isMac ? (
              <div className="pq-window-actions ml-1 flex h-full items-center">
                <button
                  type="button"
                  onClick={handleWindowMinimize}
                  className="inline-flex h-full w-9 cursor-default items-center justify-center text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                  aria-label={minimizeWindowLabel}
                  title={minimizeLabel}
                >
                  <Minus className="h-3.5 w-3.5" strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  onClick={handleWindowToggleMaximize}
                  className="inline-flex h-full w-9 cursor-default items-center justify-center text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                  aria-label={maximizeWindowLabel}
                  title={maximizeLabel}
                >
                  <Square className="h-3 w-3" strokeWidth={1.9} />
                </button>
                <button
                  type="button"
                  onClick={handleWindowClose}
                  className="inline-flex h-full w-9 cursor-default items-center justify-center text-[var(--pq-text-muted)] transition hover:bg-[#e81123] hover:text-white"
                  aria-label={closeWindowLabel}
                  title={closeLabel}
                >
                  <X className="h-4 w-4" strokeWidth={1.9} />
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {navLayout === 'left' ? (
            <aside className="pq-app-rail z-10 flex w-[60px] shrink-0 flex-col items-center border-r border-[var(--pq-border)] bg-[var(--pq-sidebar)] px-1 py-2 select-none">
              <nav className="flex w-full flex-col gap-1">
                {workspaces.map((workspace) => {
                  const Icon = workspace.icon;
                  const active = workspace.key === activeWorkspace;
                  const label = isEnglish ? workspace.labelEn : workspace.labelZh;
                  return (
                    <button
                      key={workspace.key}
                      type="button"
                      data-tour={`workspace-${workspace.key}`}
                      onClick={() => handleOpenWorkspace(workspace.key)}
                      title={label}
                      aria-label={label}
                      aria-current={active ? 'page' : undefined}
                      className={[
                        'relative flex h-[46px] w-full cursor-default flex-col items-center justify-center gap-1 rounded-[var(--pq-radius-sm)] transition-colors',
                        active
                          ? 'bg-[var(--pq-active)] text-[var(--pq-text)]'
                          : 'bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                      ].join(' ')}
                    >
                      {active ? (
                        <span className="absolute left-0 top-2.5 bottom-2.5 w-[2px] rounded-r bg-[var(--pq-accent)]" />
                      ) : null}
                      <Icon className="h-[17px] w-[17px]" strokeWidth={active ? 2 : 1.75} />
                      <span className="pq-app-rail-label max-w-full truncate">{label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
          ) : null}
          <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
            <div className="pq-view-in h-full min-h-0 overflow-hidden" hidden={activeWorkspace !== 'library'}>
              <WorkspaceErrorBoundary name="Library" resetKey={activeWorkspace}>
                <Reader workspaceActive={activeWorkspace === 'library'} />
              </WorkspaceErrorBoundary>
            </div>

            <div className="pq-view-in h-full min-h-0 overflow-hidden" hidden={activeWorkspace !== 'agent'}>
              {visitedWorkspaces.has('agent') ? (
                <WorkspaceErrorBoundary name="Agent" resetKey={activeWorkspace}>
                  <Suspense
                    fallback={
                      <div className="flex h-full items-center justify-center text-xs text-[var(--pq-text-muted)]">
                        {isEnglish ? 'Loading Buddy…' : '正在加载 Buddy…'}
                      </div>
                    }
                  >
                    <AgentWorkspace />
                  </Suspense>
                </WorkspaceErrorBoundary>
              ) : null}
            </div>

            <div className="pq-view-in h-full min-h-0 overflow-hidden" hidden={activeWorkspace !== 'notes'}>
              {visitedWorkspaces.has('notes') ? (
                <WorkspaceErrorBoundary name="Notes" resetKey={activeWorkspace}>
                  <Suspense
                    fallback={
                      <div className="flex h-full items-center justify-center text-xs text-[var(--pq-text-muted)]">
                        {isEnglish ? 'Loading Notes…' : '正在加载笔记…'}
                      </div>
                    }
                  >
                    <NotesWorkspace />
                  </Suspense>
                </WorkspaceErrorBoundary>
              ) : null}
            </div>

            <div className="pq-view-in h-full min-h-0 overflow-hidden" hidden={activeWorkspace !== 'graph'}>
              {visitedWorkspaces.has('graph') ? (
                <WorkspaceErrorBoundary name="Graph" resetKey={activeWorkspace}>
                  <Suspense
                    fallback={
                      <div className="flex h-full items-center justify-center text-xs text-[var(--pq-text-muted)]">
                        {isEnglish ? 'Loading Knowledge Graph…' : '正在加载知识图谱…'}
                      </div>
                    }
                  >
                    <KnowledgeGraphWorkspace />
                  </Suspense>
                </WorkspaceErrorBoundary>
              ) : null}
            </div>
          </main>
        </div>

        {jacket && <Suspense fallback={null}><JacketStudio key={jacket.id} request={jacket} /></Suspense>}
        {galleryOpen && <AppearanceDialog onClose={() => setGalleryOpen(false)} />}
        {sceneryOpen && <Suspense fallback={null}><SceneryWindow /></Suspense>}
        {palette && <CommandPaletteModal
          initialScope={palette}
          isEnglish={isEnglish}
          tabs={tabs}
          onClose={() => setPalette(null)}
          onSelectTab={(tabId) => setActiveTab(tabId)}
          onOpenPaper={(paperId, locate) => emitOpenLibraryPaper(paperId, { locate })}
          onOpenNote={(noteId) => emitOpenNote(noteId)}
          onOpenWorkspace={(workspace) => handleOpenWorkspace(workspace)}
          onOpenPreferences={handleOpenPreferences}
          onOpenStandalonePdf={handleOpenStandalonePdf}
          onToggleTheme={handleCycleThemeMode}
          onOpenGallery={() => setGalleryOpen(true)}
        />}
      </div>
    </AppLocaleProvider>
  );
}

export default App;
