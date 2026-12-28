import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ArrowLeftRight, BookOpen, X } from 'lucide-react';
import './buddyReading.css';
import { getCurrentWindow } from '../../platform/electron/window';
import { useContainerWidth } from '../../hooks/useContainerWidth';

import {
  JUMP_TO_NOTE_ANCHOR_EVENT,
  OPEN_LIBRARY_PAPER_EVENT,
  OPEN_PREFERENCES_EVENT,
  OPEN_STANDALONE_PDF_EVENT,
  type JumpToNoteAnchorEventDetail,
  type OpenLibraryPaperEventDetail,
  type OpenPreferencesEventDetail,
} from '../../app/appEvents';
import { selectDirectory } from '../../services/desktop';
import { listLibraryPapers, recordLibraryPaperRead } from '../../services/library';
import {
  translateBlocksMicrosoftFree,
  translateTextMicrosoftFree,
  translateTextOpenAICompatible,
} from '../../services/translation';
import { AppLocaleProvider } from '../../i18n/uiLanguage';
import { getHomeTabTitle, HOME_TAB_ID, type ReaderTab, useTabsStore } from '../../stores/useTabsStore';
import type { ReaderTabBridgeState } from './documentReaderShared';
import type {
  LiteraturePaper,
  LiteraturePaperTaskKind,
  LiteraturePaperTaskState,
} from '../../types/library';
import type { Note } from '../../types/notes';
import type {
  TranslationDisplayMode,
  WorkspaceItem,
} from '../../types/reader';
import { OnFirstUse } from '../../components/OnFirstUse';
import { useReaderPanels } from './useReaderPanels';
import LiteratureLibraryView from '../literature/LiteratureLibraryView';
import type { DiscussionLink } from '../literature/readingResume';
import { DeskHost } from '../desk/ReadingDeskPanel';
import { useReaderLibraryActions } from './useReaderLibraryActions';
import { useReaderLibraryPreview } from './useReaderLibraryPreview';
import { useReaderSettings } from './useReaderSettings';
import { useReaderZoteroSync } from './useReaderZoteroSync';
import {
  buildPaperTaskState as buildLocalizedPaperTaskState,
} from './paperTaskState';
import {
  ASSISTANT_PANEL_WIDTH_STORAGE_KEY,
  MAX_ASSISTANT_PANEL_WIDTH,
  MIN_ASSISTANT_PANEL_WIDTH,
  loadStoredNumber,
} from './readerWorkspaceShared';
import {
  mergeLocalPdfPath,
  createNativeLibraryWorkspaceItem,
  getModelRuntimeConfig,
  resolveLanguageLabel,
  type PreferencesSectionKey,
} from './readerShared';

const DocumentReaderTab = lazy(() => import('./DocumentReaderTab'));
const AssistantSidebar = lazy(() => import('./AssistantSidebar').then(m => ({ default: m.AssistantSidebar })));
const ReaderPreferencesWindow = lazy(() => import('./ReaderPreferencesWindow'));

interface ReaderProps {
  workspaceActive?: boolean;
}

function resolveNoteAnchorWorkspaceId(detail: JumpToNoteAnchorEventDetail) {
  const rawTarget = (
    detail.targetPaperId ||
    detail.anchorPaperId ||
    detail.notePaperId ||
    ''
  ).trim();

  if (!rawTarget) {
    return '';
  }

  if (
    rawTarget.startsWith('native-library:') ||
    rawTarget.startsWith('standalone:') ||
    rawTarget.startsWith('onboarding:')
  ) {
    return rawTarget;
  }

  return `native-library:${rawTarget}`;
}

function isNoteAnchorJumpForWorkspace(
  detail: JumpToNoteAnchorEventDetail | null,
  workspaceId: string,
) {
  return Boolean(detail && resolveNoteAnchorWorkspaceId(detail) === workspaceId);
}

function areReaderTabBridgeStatesEqual(
  left: ReaderTabBridgeState | null | undefined,
  right: ReaderTabBridgeState | null | undefined,
) {
  if (left === right) {
    return true;
  }

  if (!left || !right) {
    return false;
  }

  return (
    left.translating === right.translating &&
    left.translatedCount === right.translatedCount &&
    left.assistantSidebarProps === right.assistantSidebarProps &&
    left.onDetachAssistant === right.onDetachAssistant &&
    left.onAttachAssistant === right.onAttachAssistant &&
    left.onTranslate === right.onTranslate &&
    left.onCancelTranslate === right.onCancelTranslate &&
    left.onClearTranslations === right.onClearTranslations &&
    left.onCloudParse === right.onCloudParse &&
    left.onGenerateSummary === right.onGenerateSummary
  );
}

function Reader({ workspaceActive = true }: ReaderProps) {
  const appWindow = getCurrentWindow();
  const tabs = useTabsStore((state) => state.tabs);
  const activeTabId = useTabsStore((state) => state.activeTabId);
  const splitTabId = useTabsStore((state) => state.splitTabId);
  const openTab = useTabsStore((state) => state.openTab);
  const setActiveTab = useTabsStore((state) => state.setActiveTab);
  const clearSplitTab = useTabsStore((state) => state.clearSplitTab);
  const swapSplitTabs = useTabsStore((state) => state.swapSplitTabs);
  const setHomeTabTitle = useTabsStore((state) => state.setHomeTabTitle);


  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const {
    configHydrated,
    l,
    librarySettings,
    modelProviders,
    qaModelPresets,
    readerSecrets,
    settings,
    setZoteroLocalDataDir,
    summaryConfigured,
    summaryModelPreset,
    syncNativeLibraryZoteroDir,
    translationModelPreset,
    updateNativeLibrarySettings,
    addModelProvider,
    updateModelProvider,
    removeModelProvider,
    addProviderModel,
    removeProviderModel,
    toggleProviderModel,
    updateProviderModel,
    updateQaModelPreset,
    updateReaderSecret,
    updateSetting,
    addQaModelPreset,
    removeQaModelPreset,
    zoteroLocalDataDir,
  } = useReaderSettings({
    setError,
    setStatusMessage,
  });

  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [preferredPreferencesSection, setPreferredPreferencesSection] = useState<PreferencesSectionKey | undefined>(undefined);
  const readerMainRef = useRef<HTMLDivElement | null>(null);
  const assistantAsideRef = useRef<HTMLElement | null>(null);
  const assistantDragWidthRef = useRef<number>(408);

  const [standaloneItems, setStandaloneItems] = useState<WorkspaceItem[]>([]);
  const [nativeLibraryItems, setNativeLibraryItems] = useState<WorkspaceItem[]>([]);
  const [selectedLibraryItemId, setSelectedLibraryItemId] = useState<string | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [readerBridges, setReaderBridges] = useState<Record<string, ReaderTabBridgeState>>({});

  const [readerAssistantPanelWidth, setReaderAssistantPanelWidth] = useState(() =>
    loadStoredNumber(ASSISTANT_PANEL_WIDTH_STORAGE_KEY, 408),
  );
  const [readerAssistantPanelResizing, setReaderAssistantPanelResizing] = useState(false);
  const [discussionLink, setDiscussionLink] = useState<DiscussionLink | null>(null);
  const clearDiscussionLink = useCallback(() => setDiscussionLink(null), []);
  const [pageLink, setPageLink] = useState<{ workspaceId: string; page: number } | null>(null);
  const clearPageLink = useCallback(() => setPageLink(null), []);
  const [focusedSplitPane, setFocusedSplitPane] = useState<'primary' | 'split'>('primary');
  const [splitPaneRatio, setSplitPaneRatio] = useState(0.5);
  const [splitResizing, setSplitResizing] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!splitResizing) return undefined;
    const handlePointerMove = (event: PointerEvent) => {
      const rect = splitContainerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const raw = (event.clientX - rect.left) / rect.width;
      setSplitPaneRatio(Math.min(0.72, Math.max(0.28, raw)));
    };
    const handlePointerUp = () => setSplitResizing(false);
    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [splitResizing]);
  const readerMainContainerWidth = useContainerWidth(readerMainRef, 1280);
  const isCompactReaderViewport = readerMainContainerWidth < 820;
  const effectiveAssistantPanelWidth = useMemo(() => {
    if (isCompactReaderViewport) {
      return Math.min(readerAssistantPanelWidth, Math.max(260, readerMainContainerWidth - 64));
    }
    const maxInlineWidth = Math.max(MIN_ASSISTANT_PANEL_WIDTH, readerMainContainerWidth - 360);
    return Math.max(MIN_ASSISTANT_PANEL_WIDTH, Math.min(readerAssistantPanelWidth, maxInlineWidth));
  }, [isCompactReaderViewport, readerAssistantPanelWidth, readerMainContainerWidth]);
  useEffect(() => setFocusedSplitPane('primary'), [activeTabId, splitTabId]);
  const [readerNotes, setReaderNotes] = useState<Note[]>([]);
  const [readerActiveNoteId, setReaderActiveNoteId] = useState<string | null>(null);
  const [readerNotesLoading, setReaderNotesLoading] = useState(false);
  const [readerNotesSaving, setReaderNotesSaving] = useState(false);
  const [readerNotesError, setReaderNotesError] = useState('');
  const [revealPaper, setRevealPaper] = useState<LiteraturePaper | null>(null);
  const [notePaperCandidates, setNotePaperCandidates] = useState<LiteraturePaper[]>([]);
  const [pendingNoteAnchorJump, setPendingNoteAnchorJump] =
    useState<JumpToNoteAnchorEventDetail | null>(null);

  const {
    mineruApiToken,
    translationApiKey,
    summaryApiKey,
    embeddingApiKey,
    zoteroApiKey,
    zoteroUserId,
  } = readerSecrets;

  const createPaperTaskState = useCallback(
    (
      kind: LiteraturePaperTaskKind,
      status: LiteraturePaperTaskState['status'],
      message: string,
      completed?: number | null,
      total?: number | null,
    ) =>
      buildLocalizedPaperTaskState({
        locale: settings.uiLanguage,
        kind,
        status,
        message,
        completed,
        total,
      }),
    [settings.uiLanguage],
  );

  useEffect(() => {
    setHomeTabTitle(getHomeTabTitle(settings.uiLanguage));
  }, [setHomeTabTitle, settings.uiLanguage]);



  const handleOpenPreferences = useCallback(() => {
    setPreferredPreferencesSection(undefined);
    setPreferencesOpen(true);
  }, []);

  useEffect(() => {
    const handleOpenPreferencesEvent = (event: Event) => {
      const detail = (event as CustomEvent<OpenPreferencesEventDetail>).detail;

      setPreferredPreferencesSection(detail?.section);
      setPreferencesOpen(true);
    };

    window.addEventListener(OPEN_PREFERENCES_EVENT, handleOpenPreferencesEvent);

    return () => {
      window.removeEventListener(OPEN_PREFERENCES_EVENT, handleOpenPreferencesEvent);
    };
  }, []);

  const activeTab = useMemo(
    () => tabs.find((tab) => tab.id === activeTabId) ?? tabs[0],
    [activeTabId, tabs],
  );
  const activeDocumentId = activeTab?.type === 'reader' ? activeTab.documentId : null;

  useEffect(() => {
    const prefix = 'native-library:';
    if (!workspaceActive || !activeDocumentId?.startsWith(prefix)) return;

    void recordLibraryPaperRead(activeDocumentId.slice(prefix.length)).catch((error) => {
      console.warn('Failed to record the last reading time', error);
    });
  }, [activeDocumentId, workspaceActive]);

  const handleTranslateTitle = async (title: string) => {
    if (settings.translationProvider === 'microsoft-free') {
      const translation = await translateTextMicrosoftFree({
        sourceLanguage: 'auto',
        targetLanguage: settings.translationTargetLanguage,
        text: title,
      });
      if (!translation.trim()) {
        throw new Error(l('微软免费翻译未返回译名。', 'Microsoft Translate returned an empty translation.'));
      }
      return translation.trim();
    }

    if (!translationModelPreset?.apiKey.trim()) {
      throw new Error(l('请先在设置中配置翻译模型。', 'Configure a translation model in Settings.'));
    }
    const translation = await translateTextOpenAICompatible({
      baseUrl: translationModelPreset.baseUrl,
      apiKey: translationModelPreset.apiKey.trim(),
      model: translationModelPreset.model,
      apiMode: translationModelPreset.apiMode,
      ...getModelRuntimeConfig(settings, 'translation'),
      sourceLanguage: 'auto',
      targetLanguage: settings.translationTargetLanguage,
      text: title,
    });
    if (!translation.trim()) throw new Error(l('翻译模型未返回译名。', 'The model returned an empty translation.'));
    return translation.trim();
  };

  const handleTranslateTitlesBatch = async (
    items: Array<{ paperId: string; title: string }>,
  ): Promise<Record<string, string>> => {
    const targetLanguage = settings.translationTargetLanguage;
    const isTargetChinese = /chinese|zh/i.test(targetLanguage);
    const pending = items.filter(({ title }) => {
      const trimmed = title.trim();
      if (!trimmed) return false;
      if (isTargetChinese) {
        // Skip titles that are already predominantly Chinese with no substantial Latin words
        const cjkCount = (trimmed.match(/[\u4e00-\u9fff]/g) ?? []).length;
        const latinCount = (trimmed.match(/[a-zA-Z]/g) ?? []).length;
        if (cjkCount >= 4 && cjkCount > latinCount) return false;
      }
      return true;
    });

    if (pending.length === 0) {
      return {};
    }

    if (settings.translationProvider === 'microsoft-free') {
      const outputs = await translateBlocksMicrosoftFree({
        sourceLanguage: 'auto',
        targetLanguage,
        blocks: pending.map((item) => ({ blockId: item.paperId, text: item.title })),
      });
      const result: Record<string, string> = {};
      for (const out of outputs) {
        const translated = out.translatedText.trim();
        if (translated) {
          result[out.blockId] = translated;
        }
      }
      return result;
    }

    if (!translationModelPreset?.apiKey.trim()) {
      return {};
    }

    const result: Record<string, string> = {};
    for (const item of pending) {
      try {
        const translated = await translateTextOpenAICompatible({
          baseUrl: translationModelPreset.baseUrl,
          apiKey: translationModelPreset.apiKey.trim(),
          model: translationModelPreset.model,
          apiMode: translationModelPreset.apiMode,
          ...getModelRuntimeConfig(settings, 'translation'),
          sourceLanguage: 'auto',
          targetLanguage,
          text: item.title,
        });
        if (translated.trim()) {
          result[item.paperId] = translated.trim();
        }
      } catch {
      }
    }
    return result;
  };

  const workspaceItemMap = useMemo(() => {
    const itemMap = new Map<string, WorkspaceItem>();

    const applyItems = (items: WorkspaceItem[]) => {
      for (const item of items) {
        const existingItem = itemMap.get(item.workspaceId);

        if (!existingItem) {
          itemMap.set(item.workspaceId, item);
          continue;
        }

        itemMap.set(item.workspaceId, {
          ...existingItem,
          ...item,
          localPdfPath: mergeLocalPdfPath(existingItem, item),
        });
      }
    };

    applyItems(standaloneItems);
    applyItems(nativeLibraryItems);

    return itemMap;
  }, [nativeLibraryItems, standaloneItems]);

  const allKnownItems = useMemo(
    () => Array.from(workspaceItemMap.values()),
    [workspaceItemMap],
  );

  const readerTabs = useMemo(
    () => tabs.filter((tab): tab is ReaderTab => tab.type === 'reader'),
    [tabs],
  );

  const selectedLibraryItem = useMemo(() => {
    if (!selectedLibraryItemId) {
      return null;
    }

    return workspaceItemMap.get(selectedLibraryItemId) ?? null;
  }, [selectedLibraryItemId, workspaceItemMap]);

  const focusedReaderId = focusedSplitPane === 'split' && splitTabId && splitTabId !== activeTabId &&
    readerTabs.some(tab => tab.id === splitTabId) ? splitTabId : activeTabId;
  const {
    panel: readerAssistantActivePanel, setPanel: setReaderAssistantActivePanel,
    detached: readerAssistantDetached, setDetached: setReaderAssistantDetached, room, enter,
  } = useReaderPanels(focusedReaderId);
  const activeReaderBridge =
    activeTab?.type === 'reader' ? readerBridges[focusedReaderId] ?? null : null;
  const activeAssistantSidebarProps =
    workspaceActive && activeReaderBridge ? activeReaderBridge.assistantSidebarProps : null;
  const showReaderAssistantSidebar = Boolean(
    activeAssistantSidebarProps && !readerAssistantDetached && (!room || room.panelOpen),
  );

  useEffect(() => {
    localStorage.setItem(
      ASSISTANT_PANEL_WIDTH_STORAGE_KEY,
      String(Math.round(readerAssistantPanelWidth)),
    );
  }, [readerAssistantPanelWidth]);

  useEffect(() => {
    assistantDragWidthRef.current = readerAssistantPanelWidth;
  }, [readerAssistantPanelWidth]);

  useEffect(() => {
    if (!readerAssistantPanelResizing) {
      return undefined;
    }

    let rafId = 0;
    let pendingWidth = assistantDragWidthRef.current;

    const applyWidthToDom = (width: number) => {
      const aside = assistantAsideRef.current;
      if (!aside) {
        return;
      }

      const panel = aside.querySelector<HTMLElement>('[data-pq-assistant-panel="true"]');
      const zoomed = aside.querySelector<HTMLElement>('[data-pq-assistant-zoomed="true"]');

      if (panel) {
        panel.style.width = `${width}px`;
      }

      if (zoomed) {
        const zoom = Number(zoomed.dataset.pqSidebarZoom || 1) || 1;
        const innerWidth = width / zoom;
        zoomed.style.width = `${innerWidth}px`;
        zoomed.style.minWidth = `${innerWidth}px`;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      const mainRect = readerMainRef.current?.getBoundingClientRect();

      if (!mainRect) {
        return;
      }

      const boundedMaxWidth = Math.min(
        MAX_ASSISTANT_PANEL_WIDTH,
        Math.max(MIN_ASSISTANT_PANEL_WIDTH, mainRect.width - 120),
      );
      pendingWidth = Math.round(
        Math.min(
          boundedMaxWidth,
          Math.max(MIN_ASSISTANT_PANEL_WIDTH, mainRect.right - event.clientX),
        ),
      );
      assistantDragWidthRef.current = pendingWidth;

      if (rafId === 0) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          applyWidthToDom(pendingWidth);
        });
      }
    };

    const handlePointerUp = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }

      setReaderAssistantPanelWidth(assistantDragWidthRef.current);
      setReaderAssistantPanelResizing(false);
    };

    const previousUserSelect = globalThis.document.body.style.userSelect;
    const previousCursor = globalThis.document.body.style.cursor;

    globalThis.document.body.style.userSelect = 'none';
    globalThis.document.body.style.cursor = 'col-resize';

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);

    return () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }

      globalThis.document.body.style.userSelect = previousUserSelect;
      globalThis.document.body.style.cursor = previousCursor;
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [readerAssistantPanelResizing]);

  const {
    findExistingMineruJson,
    generateLibraryPreview,
    handleLibraryPreviewSync,
    persistNativeLibraryOverview,
    itemParseStatusMap,
    libraryPreviewStates,
    libraryTranslationSnapshots,
    loadLibraryPreviewBlocks,
    saveLibraryMineruParseCache,
    setLibraryPreviewStates,
    setLibraryTranslationSnapshots,
    syncLibraryParsedState,
    updateLibraryPreviewOperation,
  } = useReaderLibraryPreview({
    activeTabId: workspaceActive ? activeTabId : null,
    allKnownItems,
    createPaperTaskState,
    l,
    selectedLibraryItem,
    setError,
    setPreferencesOpen,
    setPreferredPreferencesSection,
    setStatusMessage,
    settings,
    summaryModelPreset,
  });

  const {
    batchMineruPaused,
    batchMineruProgress,
    batchMineruRunning,
    batchSummaryProgress,
    batchSummaryRunning,
    handleBatchGenerateSummaries,
    handleBatchMineruParse,
    handleCancelBatchMineru,
    handleCancelBatchSummary,
    handleNativeLibraryGenerateSummary,
    handleNativeLibraryMineruParse,
    handleNativeLibraryTranslate,
    handleOpenNativeLibraryPaper,
    handleOpenStandalonePdf,
    handleSelectMineruCacheDir,
    handleSelectRemotePdfDownloadDir,
    handleListLlmModels,
    handleTestLlmConnection,
    handleToggleBatchMineruPause,
    handleToggleBatchSummaryPause,
    handleWindowClose,
    handleWindowMinimize,
    handleWindowToggleMaximize,
    handleWorkspaceItemResolved,
    nativePaperActionStates,
  } = useReaderLibraryActions({
    allKnownItems,
    appWindow,
    configHydrated,
    createPaperTaskState,
    findExistingMineruJson,
    generateLibraryPreview,
    itemParseStatusMap,
    l,
    libraryPreviewStates,
    librarySettings,
    loadLibraryPreviewBlocks,
    libraryTranslationSnapshots,
    mineruApiToken,
    settings,
    setError,
    setLibraryPreviewStates,
    setLibraryTranslationSnapshots,
    setNativeLibraryItems,
    setPreferencesOpen,
    setPreferredPreferencesSection,
    setSelectedLibraryItemId,
    setStandaloneItems,
    setStatusMessage,
    summaryConfigured,
    syncLibraryParsedState,
    translationModelPreset,
    updateLibraryPreviewOperation,
    updateSetting,
    saveLibraryMineruParseCache,
    openTab,
  });

  const handleReaderZoteroUserIdChange = useCallback(
    (value: string) => updateReaderSecret('zoteroUserId', value),
    [updateReaderSecret],
  );

  const handleReaderQaActivePresetChange = useCallback(
    (presetId: string) => updateSetting('qaActivePresetId', presetId),
    [updateSetting],
  );

  const handleReaderOpenStandalonePdf = useCallback(() => {
    void handleOpenStandalonePdf();
  }, [handleOpenStandalonePdf]);

  const handleReaderTranslationDisplayModeChange = useCallback(
    (mode: TranslationDisplayMode) => updateSetting('translationDisplayMode', mode),
    [updateSetting],
  );

  const translationTargetLanguageLabel = useMemo(
    () => resolveLanguageLabel(settings.uiLanguage, settings.translationTargetLanguage),
    [settings.translationTargetLanguage, settings.uiLanguage],
  );

  const handlePendingNoteAnchorJumpHandled = useCallback((requestId?: string) => {
    setPendingNoteAnchorJump((current) =>
      !requestId || current?.requestId === requestId ? null : current,
    );
  }, []);

  useEffect(() => {
    if (!configHydrated || !workspaceActive) {
      return undefined;
    }

    let cancelled = false;

    void listLibraryPapers({ allMatches: true, sortBy: 'updatedAt', sortDirection: 'desc' })
      .then((papers) => {
        if (!cancelled) {
          setNotePaperCandidates(papers);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotePaperCandidates([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [configHydrated, workspaceActive]);

  const {
    handleDetectLocalZotero,
    handleImportLocalZoteroToNativeLibrary,
    handleReloadLocalZotero,
    handleSelectLocalZoteroDir,
  } = useReaderZoteroSync({
    l,
    zoteroLocalDataDir,
    setZoteroLocalDataDir,
    setLibraryLoading,
    setError,
    setStatusMessage,
    syncNativeLibraryZoteroDir,
  });

  const handleSelectLibraryStorageDir = useCallback(async () => {
    const directory = await selectDirectory(
      l('选择默认文献存储文件夹', 'Select the default paper storage folder'),
    );

    if (!directory) {
      return;
    }

    await updateNativeLibrarySettings(
      { storageDir: directory },
      'reader-library-storage-dir',
    );
  }, [l, updateNativeLibrarySettings]);

  const handleBridgeStateChange = useCallback((tabId: string, bridge: ReaderTabBridgeState | null) => {
    setReaderBridges((current) => {
      if (!bridge) {
        if (!(tabId in current)) {
          return current;
        }

        const next = { ...current };
        delete next[tabId];
        return next;
      }

      if (areReaderTabBridgeStatesEqual(current[tabId], bridge)) {
        return current;
      }

      return {
        ...current,
        [tabId]: bridge,
      };
    });
  }, []);

  const openNoteAnchorJump = useCallback(
    async (detail: JumpToNoteAnchorEventDetail) => {
      const workspaceId = resolveNoteAnchorWorkspaceId(detail);

      if (!workspaceId) {
        const message = l('该引用没有关联文献，无法定位', 'This reference is not linked to a paper.');
        setError(message);
        setStatusMessage(message);
        return;
      }

      const pendingDetail: JumpToNoteAnchorEventDetail = {
        ...detail,
        targetPaperId: workspaceId,
      };

      const existingItem = workspaceItemMap.get(workspaceId);
      if (existingItem) {
        setSelectedLibraryItemId(existingItem.workspaceId);
        openTab(existingItem.workspaceId, existingItem.title);
        setPendingNoteAnchorJump(pendingDetail);
        return;
      }

      if (!workspaceId.startsWith('native-library:')) {
        const message = l('暂不支持自动打开该引用来源', 'This reference source cannot be opened automatically yet.');
        setError(message);
        setStatusMessage(message);
        return;
      }

      const paperId = workspaceId.slice('native-library:'.length);

      try {
        const [paper] = await listLibraryPapers({ paperIds: [paperId], limit: 1 });
        const workspaceItem = paper
          ? createNativeLibraryWorkspaceItem(paper, librarySettings?.storageDir)
          : null;

        if (!workspaceItem) {
          const message = l('没有找到该引用对应的可打开 PDF', 'No openable PDF was found for this reference.');
          setError(message);
          setStatusMessage(message);
          return;
        }

        setNativeLibraryItems((current) => [
          workspaceItem,
          ...current.filter((item) => item.workspaceId !== workspaceItem.workspaceId),
        ]);
        setSelectedLibraryItemId(workspaceItem.workspaceId);
        openTab(workspaceItem.workspaceId, workspaceItem.title);
        setPendingNoteAnchorJump(pendingDetail);
      } catch (nextError) {
        const message =
          nextError instanceof Error
            ? nextError.message
            : l('打开引用来源失败', 'Failed to open the reference source.');
        setError(message);
        setStatusMessage(message);
      }
    },
    [l, librarySettings?.storageDir, openTab, setError, setNativeLibraryItems, setSelectedLibraryItemId, setStatusMessage, workspaceItemMap],
  );

  const handleNotePaperClick = useCallback(
    async (paperId: string, options?: { splitMode?: boolean; locate?: boolean }) => {
      const normalizedPaperId = paperId.trim();
      if (!normalizedPaperId) return;
      try {
        // The note picker can predate an attachment, edit or deletion. Get
        // just this record before jumping from the palette, notes or graph.
        const [paper] = await listLibraryPapers({ paperIds: [normalizedPaperId], limit: 1 });
        if (!paper) {
          const message = l('没有找到该引用对应的文献', 'No paper was found for this reference.');
          setError(message);
          setStatusMessage(message);
          return;
        }
        const workspaceItem = createNativeLibraryWorkspaceItem(paper, librarySettings?.storageDir);
        if (options?.locate || !workspaceItem) {
          setRevealPaper(paper);
          setActiveTab(HOME_TAB_ID);
          return;
        }
        setNativeLibraryItems((current) => [
          workspaceItem,
          ...current.filter((item) => item.workspaceId !== workspaceItem.workspaceId),
        ]);
        setSelectedLibraryItemId(workspaceItem.workspaceId);
        const openedTabId = openTab(workspaceItem.workspaceId, workspaceItem.title);
        if (options?.splitMode) useTabsStore.getState().setSplitTab(openedTabId);
      } catch (nextError) {
        const message = nextError instanceof Error
          ? nextError.message : l('打开引用文献失败', 'Failed to open the referenced paper.');
        setError(message);
        setStatusMessage(message);
      }
    },
    [l, librarySettings?.storageDir, openTab, setActiveTab, setError, setNativeLibraryItems,
      setSelectedLibraryItemId, setStatusMessage],
  );

  useEffect(() => {
    if (!configHydrated) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      void syncNativeLibraryZoteroDir(zoteroLocalDataDir, 'reader-zotero-input');
    }, 500);

    return () => {
      window.clearTimeout(timer);
    };
  }, [configHydrated, syncNativeLibraryZoteroDir, zoteroLocalDataDir]);

  useEffect(() => {
    const handleOpenStandalonePdfEvent = () => {
      void handleOpenStandalonePdf();
    };
    const handleOpenLibraryPaperEvent = (event: Event) => {
      const detail = (event as CustomEvent<OpenLibraryPaperEventDetail>).detail;
      if (!detail?.paperId) {
        return;
      }

      void handleNotePaperClick(detail.paperId, detail);
    };
    const handleJumpToNoteAnchorEvent = (event: Event) => {
      const detail = (event as CustomEvent<JumpToNoteAnchorEventDetail>).detail;
      if (!detail?.noteId || !detail.anchorId) {
        return;
      }

      void openNoteAnchorJump(detail);
    };

    window.addEventListener(OPEN_STANDALONE_PDF_EVENT, handleOpenStandalonePdfEvent);
    window.addEventListener(OPEN_LIBRARY_PAPER_EVENT, handleOpenLibraryPaperEvent);
    window.addEventListener(JUMP_TO_NOTE_ANCHOR_EVENT, handleJumpToNoteAnchorEvent);

    return () => {
      window.removeEventListener(OPEN_STANDALONE_PDF_EVENT, handleOpenStandalonePdfEvent);
      window.removeEventListener(OPEN_LIBRARY_PAPER_EVENT, handleOpenLibraryPaperEvent);
      window.removeEventListener(JUMP_TO_NOTE_ANCHOR_EVENT, handleJumpToNoteAnchorEvent);
    };
  }, [handleNotePaperClick, handleOpenStandalonePdf, openNoteAnchorJump]);

  const openFromLibrary = (paper: LiteraturePaper, page?: number, discussion?: DiscussionLink) => {
    setFocusedSplitPane('primary');
    setDiscussionLink(discussion ?? null);
    if (discussion) setReaderAssistantActivePanel('chat');
    setPageLink(page ? { workspaceId: 'native-library:' + paper.id, page } : null);
    handleOpenNativeLibraryPaper(paper);
  };

  return (
    <AppLocaleProvider value={settings.uiLanguage}>
      <DeskHost storageDir={librarySettings?.storageDir} onOpenPaper={openFromLibrary}
        canOpenLocal={id => workspaceItemMap.has(id)}
        onOpenLocal={(workspaceId, page, discussion) => {
          const item = workspaceItemMap.get(workspaceId);
          if (!item) return;
          setDiscussionLink(discussion ?? null);
          if (discussion) setReaderAssistantActivePanel('chat');
          setPageLink(page ? { workspaceId, page } : null);
          setFocusedSplitPane('primary');
          setSelectedLibraryItemId(workspaceId);
          openTab(workspaceId, item.title);
        }}
      />
      <div className="relative h-full min-h-0 overflow-hidden bg-[var(--pq-bg-primary)] text-[var(--pq-text)]">
        <div className="flex h-full min-h-0 flex-col bg-[var(--pq-bg-primary)]">
          <main ref={readerMainRef} className="relative flex min-h-0 flex-1 overflow-hidden">
            <div
              className={
                activeTabId !== HOME_TAB_ID &&
                splitTabId &&
                splitTabId !== activeTabId &&
                readerTabs.some((t) => t.id === splitTabId)
                  ? 'relative flex h-full min-h-0 min-w-0 flex-1 overflow-hidden'
                  : 'relative h-full min-h-0 min-w-0 flex-1 overflow-hidden'
              }
              ref={splitContainerRef}
              style={readerAssistantPanelResizing || splitResizing ? { pointerEvents: 'none' } : undefined}
            >
              <div
                className="h-full min-h-0 w-full overflow-hidden"
                hidden={!workspaceActive || activeTabId !== HOME_TAB_ID}
              >
                <LiteratureLibraryView
                  revealPaper={revealPaper}
                  onRevealHandled={() => setRevealPaper(null)}
                  onOpenPaper={openFromLibrary}
                  onOpenDiscussion={(paper, link) => openFromLibrary(paper, link.page, link)}
                  active={workspaceActive && activeTabId === HOME_TAB_ID}
                  autoTranslateImportedTitles={settings.autoTranslateImportedTitles}
                  onTranslateTitle={handleTranslateTitle}
                  onTranslateTitlesBatch={handleTranslateTitlesBatch}
                  mineruCacheDir={settings.mineruCacheDir}
                  autoLoadSiblingJson={settings.autoLoadSiblingJson}
                  showReadingHeatmap={settings.showLibraryReadingHeatmap}
                  visibleColumns={settings.libraryVisibleColumns}
                  customColumns={settings.libraryCustomColumns}
                  allowHorizontalScroll={settings.libraryAllowHorizontalScroll}
                  onRunMineruParse={handleNativeLibraryMineruParse}
                  onTranslatePaper={handleNativeLibraryTranslate}
                  onGenerateSummary={handleNativeLibraryGenerateSummary}
                  overviewBatch={{
                    configured: summaryConfigured,
                    model: summaryModelPreset?.model || summaryModelPreset?.label || '',
                    concurrency: settings.libraryBatchConcurrency,
                    progress: batchSummaryProgress,
                    start: paperIds => handleBatchGenerateSummaries({ paperIds }),
                    pause: handleToggleBatchSummaryPause,
                    cancel: handleCancelBatchSummary,
                    configure: () => { setPreferredPreferencesSection('models'); setPreferencesOpen(true); },
                  }}
                  paperActionStates={nativePaperActionStates}
                />
              </div>

              {readerTabs.map((tab) => {
              const item = workspaceItemMap.get(tab.documentId);

              if (!item) {
                return null;
              }

              const isSplitActive =
                activeTabId !== HOME_TAB_ID &&
                Boolean(splitTabId) &&
                splitTabId !== activeTabId &&
                readerTabs.some((candidate) => candidate.id === splitTabId);
              const isPrimaryPane = tab.id === activeTabId;
              const isSplitPane = isSplitActive && tab.id === splitTabId;
              const isVisiblePane = isPrimaryPane || isSplitPane;

              return (
                <div
                  key={tab.id}
                  onPointerDownCapture={() => setFocusedSplitPane(isSplitPane ? 'split' : 'primary')}
                  data-pane-focused={isSplitActive && tab.id === focusedReaderId ? 'true' : undefined}
                  className={
                    !isVisiblePane
                      ? 'hidden'
                      : isSplitActive
                        ? isSplitPane
                          ? 'flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-[var(--pq-border)]'
                          : 'flex h-full min-h-0 min-w-0 flex-col overflow-hidden'
                        : 'flex h-full min-h-0 w-full flex-col overflow-hidden'
                  }
                  style={
                    isSplitActive && isVisiblePane
                      ? {
                          order: isSplitPane ? 3 : 1,
                          flexBasis: `${(isSplitPane ? 1 - splitPaneRatio : splitPaneRatio) * 100}%`,
                          flexGrow: 0,
                          flexShrink: 0,
                        }
                      : undefined
                  }
                  hidden={!isVisiblePane}
                >
                  {isSplitActive && isVisiblePane ? (
                    <div className="pq-compare-header">
                      <button type="button" aria-pressed={tab.id === focusedReaderId}
                        className="pq-compare-focus" title={item.title}
                        onClick={() => setFocusedSplitPane(isSplitPane ? 'split' : 'primary')}>
                        <BookOpen size={14} />
                        <span>{isSplitPane ? l('右侧论文', 'Right paper') : l('左侧论文', 'Left paper')}</span>
                        <span className="truncate">{tab.id === focusedReaderId
                          ? l('Buddy 正在伴读', 'Reading with Buddy')
                          : l('切换到这篇', 'Switch to this paper')}</span>
                      </button>
                      {isSplitPane && <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={swapSplitTabs}
                          title={l('交换左右论文', 'Swap panes')}
                          className="inline-flex h-6 items-center gap-1 rounded px-1.5 text-pq-xs text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                        >
                          <ArrowLeftRight className="h-3 w-3" strokeWidth={1.8} />
                          <span>{l('交换', 'Swap')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={clearSplitTab}
                          title={l('关闭分屏对照', 'Close split view')}
                          className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.9} />
                        </button>
                      </div>}
                    </div>
                  ) : null}
                  <div className="h-full min-h-0 flex-1 overflow-hidden">
                  <Suspense fallback={
                    <div role="status" className="flex h-full items-center justify-center text-pq-sm text-[var(--pq-text-muted)]">
                      {l('正在打开论文…', 'Opening paper…')}
                    </div>
                  }>
                    <DocumentReaderTab
                      tabId={tab.id}
                      room={tab.id === focusedReaderId ? room : undefined}
                      onEnterImmersive={enter}
                      document={item}
                      isVisible={workspaceActive && isVisiblePane}
                      targetPage={pageLink?.workspaceId === item.workspaceId ? pageLink.page : undefined}
                      onTargetPageOpened={clearPageLink}
                      discussionLink={discussionLink?.workspaceId === item.workspaceId ? discussionLink : null}
                      onDiscussionOpened={clearDiscussionLink}
                      isActive={workspaceActive && isVisiblePane && tab.id === focusedReaderId}
                      settings={settings}
                      zoteroLocalDataDir={zoteroLocalDataDir}
                      mineruApiToken={mineruApiToken}
                      translationApiKey={translationApiKey}
                      summaryApiKey={summaryApiKey}
                      qaModelPresets={qaModelPresets}
                      zoteroApiKey={zoteroApiKey}
                      zoteroUserId={zoteroUserId}
                      onZoteroUserIdChange={handleReaderZoteroUserIdChange}
                      onQaActivePresetChange={handleReaderQaActivePresetChange}
                      onDocumentResolved={handleWorkspaceItemResolved}
                      onLibraryPreviewSync={handleLibraryPreviewSync}
                      onPersistOverview={persistNativeLibraryOverview}
                      librarySummary={libraryPreviewStates[item.workspaceId]?.summary}
                      librarySummaryKey={libraryPreviewStates[item.workspaceId]?.sourceKey}
                      onOpenPreferences={handleOpenPreferences}
                      onOpenStandalonePdf={handleReaderOpenStandalonePdf}
                      onBridgeStateChange={handleBridgeStateChange}
                      onTranslationDisplayModeChange={handleReaderTranslationDisplayModeChange}
                      translationTargetLanguageLabel={translationTargetLanguageLabel}
                      assistantActivePanel={readerAssistantActivePanel}
                      setAssistantActivePanel={setReaderAssistantActivePanel}
                      assistantDetached={readerAssistantDetached}
                      setAssistantDetached={setReaderAssistantDetached}
                      overlayAssistant={isCompactReaderViewport}
                      notes={readerNotes}
                      setNotes={setReaderNotes}
                      activeNoteId={readerActiveNoteId}
                      setActiveNoteId={setReaderActiveNoteId}
                      notesLoading={readerNotesLoading}
                      setNotesLoading={setReaderNotesLoading}
                      notesSaving={readerNotesSaving}
                      setNotesSaving={setReaderNotesSaving}
                      notesError={readerNotesError}
                      setNotesError={setReaderNotesError}
                      notePaperCandidates={notePaperCandidates}
                      onNotePaperClick={handleNotePaperClick}
                      pendingNoteAnchorJump={
                        isNoteAnchorJumpForWorkspace(pendingNoteAnchorJump, item.workspaceId)
                          ? pendingNoteAnchorJump
                          : null
                      }
                      onPendingNoteAnchorJumpHandled={handlePendingNoteAnchorJumpHandled}
                      translationSnapshot={libraryTranslationSnapshots[item.workspaceId] ?? null}
                    />
                  </Suspense>
                  </div>
                </div>
              );
              })}

              {activeTabId !== HOME_TAB_ID &&
              Boolean(splitTabId) &&
              splitTabId !== activeTabId &&
              readerTabs.some((candidate) => candidate.id === splitTabId) ? (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={l('调整分屏比例', 'Resize split panes')}
                  title={l('拖动调整分屏宽度（双击还原 50/50）', 'Drag to resize split view (double-click to reset)')}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    setSplitResizing(true);
                  }}
                  onDoubleClick={() => setSplitPaneRatio(0.5)}
                  style={{ order: 2 }}
                  className="group relative z-20 -mx-1 w-2 shrink-0 cursor-col-resize bg-transparent"
                >
                  <div
                    className={
                      splitResizing
                        ? 'absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-[var(--pq-accent)]'
                        : 'absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[var(--pq-border)] transition-colors group-hover:w-[2px] group-hover:bg-[var(--pq-accent)]'
                    }
                  />
                </div>
              ) : null}
            </div>

            {showReaderAssistantSidebar && activeAssistantSidebarProps ? (
              <>
                {!isCompactReaderViewport && activeAssistantSidebarProps.activePanel ? (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={l('调整问答侧栏宽度', 'Resize assistant sidebar')}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      assistantDragWidthRef.current = effectiveAssistantPanelWidth;
                      setReaderAssistantPanelResizing(true);
                    }}
                    className="group relative z-20 -mr-1 ml-auto w-2 shrink-0 cursor-col-resize bg-transparent"
                  >
                    <div
                      className={
                        readerAssistantPanelResizing
                          ? 'absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 bg-[var(--pq-accent)]'
                          : 'absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[var(--pq-border)] transition-colors group-hover:w-[2px] group-hover:bg-[var(--pq-accent)]'
                      }
                    />
                  </div>
                ) : null}

                {/* Keep the tool rail in the layout while the panel floats. This
                    prevents PDF.js from re-scaling pages during region selection. */}
                {isCompactReaderViewport && <div aria-hidden className="w-11 shrink-0" />}
                {isCompactReaderViewport && activeAssistantSidebarProps.activePanel ? (
                  <div
                    className="absolute inset-0 z-30 bg-black/25"
                    onClick={() => activeAssistantSidebarProps.onActivePanelChange(null)}
                  />
                ) : null}

                <aside
                  ref={assistantAsideRef}
                  className={[
                    'flex min-h-0 shrink-0 self-stretch',
                    readerAssistantPanelResizing ? 'transition-none' : '',
                    isCompactReaderViewport ? 'absolute bottom-0 right-0 top-0 z-40' : '',
                    isCompactReaderViewport && activeAssistantSidebarProps.activePanel ? 'shadow-[var(--pq-shadow-dialog)]' : '',
                  ].join(' ')}
                >
                  <Suspense fallback={null}>
                    <AssistantSidebar
                      {...activeAssistantSidebarProps}
                      panelWidth={effectiveAssistantPanelWidth}
                      isResizing={readerAssistantPanelResizing}
                      chatLayoutMode="compact"
                      onDetach={activeReaderBridge?.onDetachAssistant}
                    />
                  </Suspense>
                </aside>
              </>
            ) : null}
          </main>
        </div>

        <OnFirstUse active={preferencesOpen}>
          <ReaderPreferencesWindow
            open={preferencesOpen}
            onClose={() => setPreferencesOpen(false)}
            preferredSection={preferredPreferencesSection}
            settings={settings}
            librarySettings={librarySettings}
            zoteroLocalDataDir={zoteroLocalDataDir}
            mineruApiToken={mineruApiToken}
            translationApiKey={translationApiKey}
            summaryApiKey={summaryApiKey}
            embeddingApiKey={embeddingApiKey}
            modelProviders={modelProviders}
            qaModelPresets={qaModelPresets}
            zoteroApiKey={zoteroApiKey}
            zoteroUserId={zoteroUserId}
            libraryLoading={libraryLoading}
            translating={activeReaderBridge?.translating ?? false}
            translatedCount={activeReaderBridge?.translatedCount ?? 0}
            onSettingChange={updateSetting}
            onNativeLibrarySettingsChange={(patch) => void updateNativeLibrarySettings(patch)}
            onSelectLibraryStorageDir={() => void handleSelectLibraryStorageDir()}
            onZoteroLocalDataDirChange={setZoteroLocalDataDir}
            onMineruApiTokenChange={(value) => updateReaderSecret('mineruApiToken', value)}
            onTranslationApiKeyChange={(value) => updateReaderSecret('translationApiKey', value)}
            onSummaryApiKeyChange={(value) => updateReaderSecret('summaryApiKey', value)}
            onEmbeddingApiKeyChange={(value) => updateReaderSecret('embeddingApiKey', value)}
            onZoteroApiKeyChange={(value) => updateReaderSecret('zoteroApiKey', value)}
            onZoteroUserIdChange={(value) => updateReaderSecret('zoteroUserId', value)}
            onDetectLocalZotero={() => void handleDetectLocalZotero()}
            onSelectLocalZoteroDir={() => void handleSelectLocalZoteroDir()}
            onReloadLocalZotero={() => void handleReloadLocalZotero()}
            onImportLocalZotero={() => void handleImportLocalZoteroToNativeLibrary()}
            onSelectMineruCacheDir={() => void handleSelectMineruCacheDir()}
            onSelectRemotePdfDownloadDir={() => void handleSelectRemotePdfDownloadDir()}
            onListLlmModels={handleListLlmModels}
            onTestLlmConnection={handleTestLlmConnection}
            onModelProviderAdd={addModelProvider}
            onModelProviderRemove={removeModelProvider}
            onModelProviderChange={updateModelProvider}
            onProviderModelAdd={addProviderModel}
            onProviderModelRemove={removeProviderModel}
            onProviderModelToggle={toggleProviderModel}
            onProviderModelUpdate={updateProviderModel}
            onQaModelPresetAdd={addQaModelPreset}
            onQaModelPresetRemove={removeQaModelPreset}
            onQaModelPresetChange={updateQaModelPreset}
            onTranslate={activeReaderBridge?.onTranslate}
            onCancelTranslate={activeReaderBridge?.onCancelTranslate}
            onClearTranslations={activeReaderBridge?.onClearTranslations}
            onBatchMineruParse={() => void handleBatchMineruParse()}
            onToggleBatchMineruPause={handleToggleBatchMineruPause}
            onCancelBatchMineru={handleCancelBatchMineru}
            batchMineruRunning={batchMineruRunning}
            batchSummaryRunning={batchSummaryRunning}
            batchMineruPaused={batchMineruPaused}
            batchMineruProgress={batchMineruProgress}
          />
        </OnFirstUse>
      </div>
    </AppLocaleProvider>
  );
}

export default Reader;
