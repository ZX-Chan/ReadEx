import { useEffect, useMemo, useRef, useState } from 'react';
import { useWheelScrollDelegate } from '../../hooks/useWheelScrollDelegate';
import {
  applyLibraryAgentPlan,
  buildToolUseLibraryAgentPlan,
  loadLibraryAgentAvailableModelPresets,
  loadLibraryAgentModelPresetById,
  runConversationalLibraryAgent,
  type LibraryAgentConversationMessage,
  type LibraryAgentPlan,
  type LibraryAgentRagCitation,
  type LibraryAgentStreamHandlers,
} from '../../services/libraryAgent';
import { listLibraryCategories, listLibraryPapers } from '../../services/library';
import { emitLibraryDataUpdated, LIBRARY_DATA_UPDATED_EVENT } from '../literature/libraryEvents';
import { BuddyOrganizeDialog, type OrganizeTarget } from './BuddyOrganizeDialog';
import { organizeSuggestions, parseBuddyAction, scopedPlan } from './buddyActions';
import { saveWithFeedback } from '../desk/DeskFeedback';
import { useReadingDesk } from '../desk/useReadingDesk';
import type { LiteratureCategory, LiteraturePaper } from '../../types/library';
import type {
  AgentReasoningDisplayMode,
  DocumentChatAttachment,
  ModelReasoningEffort,
  QaModelPreset,
  ReaderSettings,
} from '../../types/reader';
import {
  loadSettings,
  MODEL_PRESETS_UPDATED_EVENT,
  SETTINGS_STORAGE_KEY,
  SETTINGS_UPDATED_EVENT,
} from '../reader/readerShared';
import {
  patchAgentHistorySessionMessage,
  upsertAgentHistorySession,
} from './agentSessionState';
import {
  isAgentSessionRunning,
  updateAgentRunningSessions,
} from './agentRunningSessions';
import {
  buildErrorTrace,
  buildAgentHistorySession,
  buildSuccessTrace,
  buildToolCallView,
  durationLabel,
  formatPaperMeta,
  hasAgentConversationHistory,
  loadAgentHistorySessions,
  newAgentSessionId,
  newMessageId,
  paperMatchesQuery,
  organizeShortcut,
  promptSuggestions,
  promptSuggestionsEn,
  saveAgentHistorySessions,
  toolFunctionName,
  toolLabel,
  uniqueTagNames,
} from './AgentWorkspace.model';
import type { AgentChatMessage, AgentHistorySession, AgentToolCallView } from './AgentWorkspace.types';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import {
  emitJumpToNoteAnchor,
  consumePendingSendToAgent,
  SEND_TO_AGENT_EVENT,
  type SendToAgentEventDetail,
} from '../../app/appEvents';
import AgentWorkspaceView from './AgentWorkspaceView';
import LibraryConfirmDialog from '../literature/components/LibraryConfirmDialog';
import { buildAttachmentFromPath, buildScreenshotAttachmentFromPath } from '../reader/documentReaderShared';
import { captureSystemScreenshot, selectChatAttachmentPaths } from '../../services/desktop';
import { mergeUniqueAgentAttachments } from './agentAttachmentUtils';
import {
  buildConversationPaperScopes,
  collectPaperScopeCandidateIds,
  containsLegacyMojibake,
  hasSameAgentHistoryMessages,
  latestConversationPaperScopeIds,
  uniquePaperScopeIds,
} from './agentPaperScopes';
import {
  findMentionedCategoryScope,
  hasExplicitFullLibraryScope,
} from './agentCategoryScopes';

const AGENT_CHAT_AUTO_SCROLL_BOTTOM_THRESHOLD = 96;

function isNearScrollBottom(element: HTMLElement, threshold = AGENT_CHAT_AUTO_SCROLL_BOTTOM_THRESHOLD) {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= threshold;
}

function createAgentRagCitationJumpRequestId(): string {
  return `agent-rag-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function AgentWorkspace({ workspaceActive }: { workspaceActive: boolean }) {
  const locale = useAppLocale();
  const l = useLocaleText();
  const [papers, setPapers] = useState<LiteraturePaper[]>([]);
  const [categories, setCategories] = useState<LiteratureCategory[]>([]);
  const [selectedPaperIds, setSelectedPaperIds] = useState<Set<string>>(() => new Set());
  const [paperSearchQuery, setPaperSearchQuery] = useState('');
  const [composerValue, setComposerValue] = useState('');
  const [lastInstruction, setLastInstruction] = useState('');
  const [agentModelPresets, setAgentModelPresets] = useState<QaModelPreset[]>([]);
  const [organizing, setOrganizing] = useState<OrganizeTarget>();
  const [plan, setPlan] = useState<LibraryAgentPlan | null>(null);
  const [approvedItemIds, setApprovedItemIds] = useState<Set<string>>(() => new Set());
  const [expandedStepKeys, setExpandedStepKeys] = useState<Set<string>>(() => new Set());
  const [expandedToolIds, setExpandedToolIds] = useState<Set<string>>(() => new Set());
  const [activeSessionId, setActiveSessionId] = useState(() => newAgentSessionId());
  const [historySessions, setHistorySessions] = useState<AgentHistorySession[]>(() => loadAgentHistorySessions());
  const [historySidebarCollapsed, setHistorySidebarCollapsed] = useState(false);
  const [agentAttachments, setAgentAttachments] = useState<DocumentChatAttachment[]>([]);
  const [agentRagEnabled, setAgentRagEnabled] = useState(false);
  const [selectedAgentPresetId, setSelectedAgentPresetId] = useState<string | null>(null);
  const [selectedAgentReasoningEffort, setSelectedAgentReasoningEffort] =
    useState<ModelReasoningEffort>('auto');
  const [reasoningDisplay, setReasoningDisplay] = useState<AgentReasoningDisplayMode>(
    () => loadSettings().agentReasoningDisplay,
  );
  const [capturingScreenshot, setCapturingScreenshot] = useState(false);

  useEffect(() => {
    const syncReasoningDisplay = (event: Event) => {
      const detail = (event as CustomEvent<ReaderSettings | undefined>).detail;
      if (detail?.agentReasoningDisplay) {
        setReasoningDisplay(detail.agentReasoningDisplay);
      } else {
        setReasoningDisplay(loadSettings().agentReasoningDisplay);
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === SETTINGS_STORAGE_KEY) {
        setReasoningDisplay(loadSettings().agentReasoningDisplay);
      }
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, syncReasoningDisplay);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, syncReasoningDisplay);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  useEffect(() => {
    const applySendToAgent = (detail: SendToAgentEventDetail | null | undefined) => {
      if (!detail?.paperIds?.length) return;
      setActiveSessionId(newAgentSessionId());
      setMessages([createLocalizedWelcomeMessage()]);
      setPlan(null);
      setApprovedItemIds(new Set());
      setLastInstruction('');
      setSelectedPaperIds(new Set(detail.paperIds));
      setComposerValue(detail.instruction ?? '');
      setAgentAttachments([]);
      setError('');
      setStatusMessage(
        l(
          `已载入 ${detail.paperIds.length} 篇文献`,
          `Loaded ${detail.paperIds.length} paper(s)`,
        ),
      );
    };
    const handleSendToAgent = (event: Event) => {
      consumePendingSendToAgent();
      applySendToAgent((event as CustomEvent<SendToAgentEventDetail>).detail);
    };
    window.addEventListener(SEND_TO_AGENT_EVENT, handleSendToAgent);
    applySendToAgent(consumePendingSendToAgent());
    return () => window.removeEventListener(SEND_TO_AGENT_EVENT, handleSendToAgent);
  }, []);
  const [messages, setMessages] = useState<AgentChatMessage[]>(() => [
    {
      id: newMessageId(),
      role: 'assistant',
      content:
        l(
          '直接输入你的研究主题或整理需求，例如“我最近在研究数据库安全，帮我把相关论文分到 DB Security 并打上标签”。所有分类与标签修改在应用前都会先给你预览勾选。',
          'Describe your research topic or task, e.g. "Classify papers related to database security into DB Security and suggest tags." Nothing changes until you approve.',
        ),
      meta: l(
        '智能分类 · 标签建议 · 确认后写入本地文库',
        'Auto classification · tag suggestions · confirm before writing locally',
      ),
      createdAt: Date.now(),
      trace: [
        {
          id: 'welcome-intent',
          type: 'intent',
          title: l('等待用户指令', 'Waiting for user instruction'),
          summary: l('选中文献后点「整理」，可在本机打标签或加入分类。', 'Select papers and choose Organize to tag or file them locally.'),
          status: 'waiting',
        },
      ],
    },
  ]);
  const [loading, setLoading] = useState(true);
  const [libraryError, setLibraryError] = useState('');
  const libraryRequest = useRef(0);
  const [applyingPlan, setApplyingPlan] = useState(false);
  const [runningSessionIds, setRunningSessionIds] = useState<Set<string>>(() => new Set());
  const runningSessionIdsRef = useRef(runningSessionIds);
  const activeSessionIdRef = useRef(activeSessionId);
  const activeRunTokenBySessionRef = useRef<Map<string, { token: string; messageId: string }>>(new Map());
  const cancelledRunTokensRef = useRef<Set<string>>(new Set());
  const [statusMessage, setStatusMessage] = useState('');
  const [error, setError] = useState('');
  const [confirmClearHistoryOpen, setConfirmClearHistoryOpen] = useState(false);
  const [pendingDeleteApply, setPendingDeleteApply] = useState<{
    options?: { applyCategories?: boolean; applyTags?: boolean };
    deleteCount: number;
  } | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const historySidebarRef = useRef<HTMLElement | null>(null);
  const conversationPanelRef = useRef<HTMLElement | null>(null);
  const shouldStickToBottomRef = useRef(true);
  const previousLastMessageIdRef = useRef<string | null>(null);
  const handleHistoryWheelCapture = useWheelScrollDelegate({ rootRef: historySidebarRef });
  const handleConversationWheelCapture = useWheelScrollDelegate({ rootRef: conversationPanelRef });

  const createLocalizedWelcomeMessage = (): AgentChatMessage => ({
    id: newMessageId(),
    role: 'assistant',
    content: l(
      '直接输入你的研究主题或整理需求，例如“按主题整理文件夹并删掉空分类”。所有分类与标签修改在应用前都会先给你预览勾选。',
      'Describe your topic or task, e.g. "Organize papers into topic folders and remove empty ones." Nothing changes until you approve.',
    ),
    meta: l(
      '智能分类 · 标签建议 · 确认后写入本地文库',
      'Auto classification · tag suggestions · confirm before local writes',
    ),
    createdAt: Date.now(),
    trace: [
      {
        id: 'welcome-intent',
        type: 'intent',
        title: l('等待用户指令', 'Waiting for user instruction'),
        summary: l('选中文献后点「整理」，可在本机打标签或加入分类。', 'Select papers and choose Organize to tag or file them locally.'),
        status: 'waiting',
      },
    ],
  });

  const filteredPapers = useMemo(
    () => papers.filter((paper) => paperMatchesQuery(paper, paperSearchQuery)),
    [papers, paperSearchQuery],
  );
  const selectedPapers = useMemo(
    () => papers.filter((paper) => selectedPaperIds.has(paper.id)),
    [papers, selectedPaperIds],
  );
  const selectedTags = useMemo(() => uniqueTagNames(selectedPapers), [selectedPapers]);
  const activeSessionRunning = useMemo(
    () => isAgentSessionRunning(runningSessionIds, activeSessionId),
    [activeSessionId, runningSessionIds],
  );
  const sortedHistorySessions = useMemo(
    () => historySessions.slice().sort((left, right) => right.updatedAt - left.updatedAt),
    [historySessions],
  );
  const localizedCapabilityTitles: Record<string, string> = {
    rename: l('批量重命名', 'Batch Rename'),
    metadata: l('元数据补全', 'Metadata Completion'),
    'smart-tags': l('智能标签', 'Smart Tags'),
    'clean-tags': l('标签清洗', 'Tag Cleanup'),
    classify: l('自动归类', 'Auto Classification'),
    'delete-category': l('删除分类', 'Delete Category'),
  };
  const localizedToolLabel = (tool: LibraryAgentPlan['tool']) =>
    localizedCapabilityTitles[tool] ?? (locale === 'en-US' ? toolFunctionName(tool) : toolLabel(tool));

  const refreshPapers = async (manual = false) => {
    const request = ++libraryRequest.current;
    setLoading(true);

    try {
      const [nextCategories, nextPapers] = await Promise.all([
        listLibraryCategories(),
        listLibraryPapers({
          sortBy: 'manual',
          sortDirection: 'asc',
          allMatches: true,
        }),
      ]);

      if (request !== libraryRequest.current) return;
      setLibraryError('');
      setCategories(nextCategories);
      setPapers(nextPapers);
      // Keep the explicit scope until the user edits it. Removing its last
      // missing ID would silently turn a targeted task into a library-wide one.
      if (manual) setStatusMessage(l(`已加载 ${nextPapers.length} 篇文献。`, `Loaded ${nextPapers.length} papers.`));
    } catch (nextError) {
      if (request !== libraryRequest.current) return;
      setLibraryError(nextError instanceof Error && nextError.message ? nextError.message : l('加载文库失败', 'Failed to load library'));
    } finally {
      if (request === libraryRequest.current) setLoading(false);
    }
  };

  useEffect(() => {
    // Workspaces stay mounted. Refresh local metadata on return, without resetting the draft or selection.
    if (!workspaceActive) return;
    void refreshPapers();
    const onLibraryChange = (event: Event) => {
      // Applying an agent plan already awaits its own refresh.
      if ((event as CustomEvent).detail?.source !== 'agent-plan') void refreshPapers();
    };
    window.addEventListener(LIBRARY_DATA_UPDATED_EVENT, onLibraryChange);
    return () => {
      libraryRequest.current += 1;
      window.removeEventListener(LIBRARY_DATA_UPDATED_EVENT, onLibraryChange);
    };
  }, [workspaceActive]);

  useEffect(() => {
    let cancelled = false;

    const applyPresets = (presets: QaModelPreset[]) => {
      setAgentModelPresets(presets);
      setSelectedAgentPresetId((current) => {
        if (current && presets.some((preset) => preset.id === current)) {
          return current;
        }
        return presets[0]?.id ?? null;
      });
    };

    const loadModelPresets = async () => {
      try {
        const presets = await loadLibraryAgentAvailableModelPresets();
        if (cancelled) {
          return;
        }
        applyPresets(presets);
      } catch {
        if (!cancelled) {
          setAgentModelPresets([]);
        }
      }
    };

    const handleModelPresetsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<QaModelPreset[]>).detail;
      if (Array.isArray(detail)) {
        applyPresets(detail);
      } else {
        void loadModelPresets();
      }
    };

    void loadModelPresets();
    window.addEventListener(MODEL_PRESETS_UPDATED_EVENT, handleModelPresetsUpdated);

    return () => {
      cancelled = true;
      window.removeEventListener(MODEL_PRESETS_UPDATED_EVENT, handleModelPresetsUpdated);
    };
  }, []);

  useEffect(() => {
    setComposerValue((current) =>
      containsLegacyMojibake(current)
        || current === 'Append 123 to the selected paper titles'
        || current === 'Add "Read" to the beginning of the selected paper titles'
        ? ''
        : current,
    );
  }, []);

  useEffect(() => {
    setComposerValue((current) =>
      containsLegacyMojibake(current) ? '' : current,
    );
    setMessages((current) => {
      if (
        current.length !== 1 ||
        !current[0]?.trace?.some((step) => step.id === 'welcome-intent') ||
        !containsLegacyMojibake(current[0].content)
      ) {
        return current;
      }

      const localized = createLocalizedWelcomeMessage();
      return [
        {
          ...localized,
          id: current[0].id,
          createdAt: current[0].createdAt,
        },
      ];
    });
  }, [locale]);

  useEffect(() => {
    const scrollElement = chatScrollRef.current;

    if (!scrollElement) {
      return undefined;
    }

    const handleScroll = () => {
      shouldStickToBottomRef.current = isNearScrollBottom(scrollElement);
    };

    handleScroll();
    scrollElement.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      scrollElement.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useEffect(() => {
    const scrollElement = chatScrollRef.current;

    if (!scrollElement) {
      return;
    }

    const lastMessageId = messages[messages.length - 1]?.id ?? null;
    const lastMessageChanged = previousLastMessageIdRef.current !== lastMessageId;

    previousLastMessageIdRef.current = lastMessageId;

    if (lastMessageChanged) {
      shouldStickToBottomRef.current = true;
    }

    if (!shouldStickToBottomRef.current && !isNearScrollBottom(scrollElement)) {
      return;
    }

    shouldStickToBottomRef.current = true;
    window.requestAnimationFrame(() => {
      const nextScrollElement = chatScrollRef.current;

      if (!nextScrollElement || (!shouldStickToBottomRef.current && !isNearScrollBottom(nextScrollElement))) {
        return;
      }

      nextScrollElement.scrollTop = nextScrollElement.scrollHeight;
    });
  }, [activeSessionId, activeSessionRunning, applyingPlan, messages]);

  useEffect(() => {
    const nextSession = buildAgentHistorySession({
      id: activeSessionId,
      messages,
      selectedPaperIds: [...selectedPaperIds],
      lastInstruction,
      ragEnabled: agentRagEnabled,
      selectedModelPresetId: selectedAgentPresetId ?? undefined,
      attachments: agentAttachments,
      locale,
    });

    setHistorySessions((current) => {
      if (!hasAgentConversationHistory(messages)) {
        return current.filter((session) => session.id !== activeSessionId);
      }

      const existingSession = current.find((session) => session.id === activeSessionId);

      if (hasSameAgentHistoryMessages(existingSession, nextSession)) {
        return current;
      }

      const otherSessions = current.filter((session) => session.id !== activeSessionId);
      return [nextSession, ...otherSessions].slice(0, 30);
    });
  }, [
    activeSessionId,
    agentAttachments,
    agentRagEnabled,
    lastInstruction,
    locale,
    messages,
    selectedAgentPresetId,
    selectedPaperIds,
  ]);

  useEffect(() => {
    saveAgentHistorySessions(historySessions);
  }, [historySessions]);

  useEffect(() => {
    runningSessionIdsRef.current = runningSessionIds;
  }, [runningSessionIds]);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  const updateMessage = (messageId: string, updater: (message: AgentChatMessage) => AgentChatMessage) => {
    setMessages((current) => current.map((message) => (message.id === messageId ? updater(message) : message)));
  };

  const upsertSessionSnapshot = (
    sessionId: string,
    nextMessages: AgentChatMessage[],
    nextSelectedPaperIds: string[],
    nextInstruction: string,
  ) => {
    setHistorySessions((current) =>
      upsertAgentHistorySession(current, {
        sessionId,
        messages: nextMessages,
        selectedPaperIds: nextSelectedPaperIds,
        lastInstruction: nextInstruction,
        ragEnabled: agentRagEnabled,
        selectedModelPresetId: selectedAgentPresetId ?? undefined,
        attachments: agentAttachments,
        locale,
      }),
    );
  };

  const updateSessionMessage = (
    sessionId: string,
    messageId: string,
    updater: (message: AgentChatMessage) => AgentChatMessage,
  ) => {
    setHistorySessions((current) =>
      patchAgentHistorySessionMessage(current, {
        sessionId,
        messageId,
        updater,
        locale,
      }),
    );

    if (activeSessionIdRef.current === sessionId) {
      updateMessage(messageId, updater);
    }
  };

  const restoreDraftStateFromMessages = (sessionMessages: AgentChatMessage[]) => {
    const latest = sessionMessages[sessionMessages.length - 1]?.plan;
    const nextPlan = latest?.pending ? latest : null;
    setPlan(nextPlan);
    setApprovedItemIds(new Set(nextPlan?.items.filter(item => !isPlanDeleteItem(item)).map(item => item.id) ?? []));
  };

  const setAgentSessionRunning = (sessionId: string, running: boolean) => {
    setRunningSessionIds((current) => updateAgentRunningSessions(current, sessionId, running));
  };

  const togglePaper = (paperId: string) => {
    const paper = papers.find((item) => item.id === paperId);

    setSelectedPaperIds((current) => {
      // Keep missing IDs until the user deliberately chooses replacements.
      const next = new Set(selectedPapers.length ? current : []);
      const selected = next.has(paperId);

      if (selected) {
        next.delete(paperId);
      } else {
        next.add(paperId);
      }

      setStatusMessage(
        l(
          `${selected ? '已取消选择' : '已选择'}：${paper?.title ?? '论文'}`,
          `${selected ? 'Unselected' : 'Selected'}: ${paper?.title ?? 'paper'}`,
        ),
      );
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelectedPaperIds(new Set(filteredPapers.map((paper) => paper.id)));
    setStatusMessage(l(`已选择当前结果中的 ${filteredPapers.length} 篇文献。`, `Selected ${filteredPapers.length} papers from the current results.`));
  };

  const clearSelection = () => {
    setSelectedPaperIds(new Set());
    setStatusMessage(
      l(
        '已清空选择。',
        'Cleared selection.',
      ),
    );
  };

  const handleFindPapers = () => {
    setComposerValue(
      l(
        '从我的文库里找出和这个研究问题最相关的论文，并说明为什么相关：',
        'Find the papers in my library that are most relevant to this research question, and explain why they are relevant:',
      ),
    );
    setStatusMessage(l('已插入文献检索指令，可补充研究问题后发送。', 'Inserted a paper-finding prompt. Add the research question and send.'));
  };

  const handleRecommendPapers = () => {
    setAgentRagEnabled(true);
    setSelectedPaperIds(new Set());
    setComposerValue(
      l(
        '基于整个文库，推荐最值得优先阅读的论文。请按主题聚类，说明推荐理由、适合解决的问题，以及下一步阅读顺序。',
        'Based on the full library, recommend the papers worth reading first. Cluster them by topic, explain why they matter, what questions they help answer, and the suggested reading order.',
      ),
    );
    setStatusMessage(
      l(
        `将从全库 ${papers.length} 篇文献中推荐。`,
        `Recommendations will use all ${papers.length} library papers.`,
      ),
    );
  };

  const handleUseFullLibraryRag = () => {
    setSelectedPaperIds(new Set(papers.map((paper) => paper.id)));
    setStatusMessage(
      l(
        `已选中全库 ${papers.length} 篇文献`,
        `Selected all ${papers.length} papers`,
      ),
    );
  };

  const isPlanDeleteItem = (item: LibraryAgentPlan['items'][number]) =>
    item.tool === 'delete-category' || Boolean(item.deleteCategoryId || item.deleteCategoryName);

  function finishPlan(session: string, completed: LibraryAgentPlan) {
    const message = messages.find(msg => msg.plan?.id === completed.id);
    if (message) updateSessionMessage(session, message.id, msg => ({
      ...msg, plan: { ...completed, pending: false },
    }));
    if (activeSessionIdRef.current === session) {
      setPlan(null);
      setApprovedItemIds(new Set());
    }
  }

  const setNextPlan = (nextPlan: LibraryAgentPlan) => {
    setPlan(nextPlan);
    setApprovedItemIds(
      new Set(nextPlan.items.filter((item) => !isPlanDeleteItem(item)).map((item) => item.id)),
    );
    setStatusMessage(nextPlan.description);
  };

  const appendAssistantMessageToSession = (
    sessionId: string,
    content: string,
    meta?: string,
  ) => {
    const nextMessage: AgentChatMessage = {
      id: newMessageId(),
      role: 'assistant',
      content,
      meta,
      createdAt: Date.now(),
    };

    setHistorySessions((current) => {
      const targetSession = current.find((session) => session.id === sessionId);

      if (!targetSession) {
        return current;
      }

      return upsertAgentHistorySession(current, {
        sessionId,
        messages: [...targetSession.messages, nextMessage],
        selectedPaperIds: targetSession.selectedPaperIds,
        lastInstruction: targetSession.lastInstruction,
        ragEnabled: targetSession.ragEnabled,
        selectedModelPresetId: targetSession.selectedModelPresetId,
        attachments: targetSession.attachments,
        locale,
      });
    });

    if (activeSessionIdRef.current === sessionId) {
      setMessages((existingMessages) => [...existingMessages, nextMessage]);
    }
  };

  const copyToolParameters = async (toolCall: AgentToolCallView) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(toolCall.rawParameters, null, 2));
      setStatusMessage(l(`已复制 ${toolCall.functionName} 的工具参数。`, `Copied parameters for ${toolCall.functionName}.`));
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : l('复制工具参数失败', 'Failed to copy tool parameters');
      setError(message);
      setStatusMessage(message);
    }
  };

  const handleOpenRagCitation = (citation: LibraryAgentRagCitation) => {
    const targetPaperId = `native-library:${citation.paperId}`;
    emitJumpToNoteAnchor({
      requestId: createAgentRagCitationJumpRequestId(),
      jumpSource: 'agent-rag',
      targetPaperId,
      noteId: `agent-rag:${citation.paperId}`,
      noteTitle: citation.paperTitle,
      notePaperId: targetPaperId,
      anchorId: citation.id,
      anchorPaperId: targetPaperId,
      anchorLabel: `[${citation.label}] ${citation.paperTitle}`,
      blockId: citation.blockId ?? null,
      pageIndex: citation.pageIndex,
      previewText: citation.previewText ?? null,
      sourceType: citation.sourceType,
      pdfLocation:
        citation.pageIndex !== null && citation.pageIndex !== undefined
          ? {
              pageNumber: citation.pageIndex + 1,
              bbox: [0, 0, 1000, 1000],
              bboxCoordinateSystem: 'normalized-1000',
              bboxPageSize: [1000, 1000],
            }
          : null,
    });
    setStatusMessage(
      l(
        `正在打开引用来源：${citation.paperTitle}`,
        `Opening citation source: ${citation.paperTitle}`,
      ),
    );
  };

  const buildConversationHistory = (): LibraryAgentConversationMessage[] =>
    messages
      .filter((message) => message.role === 'user' || (message.role === 'assistant' && !message.plan))
      .filter((message) => !message.trace?.some((step) => step.id === 'welcome-intent'))
      .filter((message) => (message.content.trim() || message.attachments?.length) && !message.error)
      .slice(-12)
      .map((message) => ({
        role: message.role,
        content: message.content.trim(),
        paperScopeIds: message.paperScopeIds,
        attachments: message.attachments,
      }));

  const runAgent = async (rawInstruction: string, inlinePaperIds?: string[]) => {
    if (loading || libraryError) return;
    const instruction = rawInstruction.trim();

    if (!instruction) {
      setError(l('请输入 Agent 指令。', 'Enter an Agent instruction.'));
      return;
    }

    const sessionId = activeSessionId;

    if (isAgentSessionRunning(runningSessionIdsRef.current, sessionId)) {
      setStatusMessage(
        l(
          '当前对话仍在处理中，请等待这一轮回复完成后再继续发送。',
          'This chat is still processing. Wait for the current reply to finish before sending another message.',
        ),
      );
      return;
    }

    const shortcut = !agentAttachments.length && organizeShortcut(instruction);
    const explicitPaperScopeIds = uniquePaperScopeIds(inlinePaperIds ?? []);
    const fallbackPaperScopeIds =
      explicitPaperScopeIds.length === 0 && selectedPaperIds.size === 0
        ? latestConversationPaperScopeIds(messages)
        : [];
    const currentTurnPaperScopeIds =
      explicitPaperScopeIds.length > 0 ? explicitPaperScopeIds : fallbackPaperScopeIds;
    const inlinePaperIdSet = new Set(currentTurnPaperScopeIds);
    const inlinePapers = inlinePaperIdSet.size > 0
      ? papers.filter((paper) => inlinePaperIdSet.has(paper.id))
      : [];
    const useInlinePaperScope = inlinePapers.length > 0;
    if ((inlinePaperIdSet.size && inlinePapers.length !== inlinePaperIdSet.size) ||
      (!inlinePaperIdSet.size && selectedPaperIds.size !== selectedPapers.length)) {
      setError(l('部分文献已不在文库，请重新选择。', 'Some papers are missing. Select papers again.'));
      return;
    }
    const categoryScope = useInlinePaperScope || selectedPaperIds.size ? null : findMentionedCategoryScope(instruction, categories, papers);
    if (categoryScope && !categoryScope.papers.length) {
      setError(l('这个分类中没有文献，请核对范围。', 'This folder is empty. Check the selection.'));
      return;
    }
    const useCategoryScope = !useInlinePaperScope && Boolean(categoryScope && categoryScope.papers.length > 0);
    const useFullLibraryCandidates =
      !useInlinePaperScope &&
      !useCategoryScope &&
      papers.length > 0 &&
      selectedPapers.length === 0;
    if (useFullLibraryCandidates && (shortcut || (papers.length > 1000 && !hasExplicitFullLibraryScope(instruction)))) {
      setError(l('请先选择文献，或明确指定使用全库。', 'Select papers or explicitly request the full library.'));
      return;
    }
    const selectedPapersSnapshot = useInlinePaperScope
      ? inlinePapers
      : useCategoryScope
      ? categoryScope?.papers ?? []
      : useFullLibraryCandidates
        ? papers
        : selectedPapers;
    const selectedPaperIdsSnapshot = useInlinePaperScope
      ? inlinePapers.map((paper) => paper.id)
      : useCategoryScope
      ? selectedPapersSnapshot.map((paper) => paper.id)
      : useFullLibraryCandidates
        ? papers.map((paper) => paper.id)
        : [...selectedPaperIds];
    const paperScopesSnapshot = buildConversationPaperScopes(shortcut ? [] : messages, selectedPaperIdsSnapshot);
    const paperScopeCandidateIds = new Set(collectPaperScopeCandidateIds(paperScopesSnapshot));
    const selectedPaperCandidateSet = new Set(selectedPapersSnapshot.map((paper) => paper.id));
    const modelPapersSnapshot = paperScopeCandidateIds.size > 0
      ? papers.filter((paper) => selectedPaperCandidateSet.has(paper.id) || paperScopeCandidateIds.has(paper.id))
      : selectedPapersSnapshot;
    const startedAt = performance.now();
    const assistantMessageId = newMessageId();
    const runToken = `${sessionId}:${Date.now()}:${Math.random().toString(16).slice(2, 6)}`;
    activeRunTokenBySessionRef.current.set(sessionId, { token: runToken, messageId: assistantMessageId });
    const isCancelled = () => cancelledRunTokensRef.current.has(runToken);
    const paperCount = selectedPapersSnapshot.length;
    const historyMessages = buildConversationHistory();
    const attachmentsSnapshot = [...agentAttachments];
    const userMessage: AgentChatMessage = {
      id: newMessageId(),
      role: 'user',
      content: instruction,
      attachments: attachmentsSnapshot,
      paperScopeIds: selectedPaperIdsSnapshot.length > 0 ? selectedPaperIdsSnapshot : undefined,
      meta: useInlinePaperScope
        ? l(`本轮已选择 ${paperCount} 篇论文`, `This turn selected ${paperCount} papers`)
        : useCategoryScope && categoryScope
        ? l(
          `文献范围：分类「${categoryScope.path}」中的 ${paperCount} 篇`,
          `Paper scope: ${paperCount} papers in category "${categoryScope.path}"`,
        )
        : useFullLibraryCandidates
          ? l(`全库范围：${paperCount} 篇`, `Full library: ${paperCount} papers`)
          : paperCount > 0
            ? l(`已选择 ${paperCount} 篇论文`, `${paperCount} papers selected`)
            : undefined,
      createdAt: Date.now(),
    };
    const pendingAssistantMessage: AgentChatMessage = {
      id: assistantMessageId,
      role: 'assistant',
      paperScopeIds: selectedPaperIdsSnapshot.length > 0 ? selectedPaperIdsSnapshot : undefined,
      content: l('Agent 正在回复...', 'Agent is replying...'),
      meta: l('执行中', 'Running'),
      createdAt: Date.now(),
    };
    const nextMessages = [...messages, userMessage, pendingAssistantMessage];
    const isTargetSessionActive = () => activeSessionIdRef.current === sessionId;
    let streamedAgentAnswer = '';
    let streamedAgentThinking = '';
    let streamCommitTimer: ReturnType<typeof window.setTimeout> | null = null;
    let lastStreamCommitAt = 0;
    const commitStreamedAgentMessage = () => {
      streamCommitTimer = null;

      if ((!streamedAgentAnswer.trim() && !streamedAgentThinking.trim()) || !isTargetSessionActive()) {
        return;
      }

      lastStreamCommitAt = Date.now();
      updateMessage(assistantMessageId, (message) => ({
        ...message,
        content: streamedAgentAnswer.trim() ? streamedAgentAnswer : message.content,
        thinking: streamedAgentThinking.trim() ? streamedAgentThinking : message.thinking,
        meta: 'streaming / Running',
        error: undefined,
      }));
    };
    const scheduleStreamedAgentMessageCommit = () => {
      if (!isTargetSessionActive()) {
        return;
      }

      const elapsedMs = Date.now() - lastStreamCommitAt;

      if (elapsedMs >= 120) {
        commitStreamedAgentMessage();
        return;
      }

      if (streamCommitTimer === null) {
        streamCommitTimer = window.setTimeout(commitStreamedAgentMessage, 120 - elapsedMs);
      }
    };
    const agentStreamHandlers: LibraryAgentStreamHandlers = {
      onDelta: (_delta, fullText) => {
        if (isCancelled()) return;
        streamedAgentAnswer = fullText;
        scheduleStreamedAgentMessageCommit();
      },
      onThinkingDelta: (_delta, fullText) => {
        if (isCancelled()) return;
        streamedAgentThinking = fullText;
        scheduleStreamedAgentMessageCommit();
      },
      onError: (message) => {
        if (isCancelled()) return;
        if (isTargetSessionActive()) {
          setStatusMessage(message);
        }
      },
    };

    setLastInstruction(instruction);
    setMessages(nextMessages);
    upsertSessionSnapshot(sessionId, nextMessages, selectedPaperIdsSnapshot, instruction);
    setComposerValue('');
    setAgentAttachments([]);
    setAgentSessionRunning(sessionId, true);
    setError('');
    setPlan(null);
    setApprovedItemIds(new Set());

    try {
      const preset = await loadLibraryAgentModelPresetById(selectedAgentPresetId);

      if (!preset) {
        throw new Error(l('请先在设置里配置 Agent 工具调用模型。', 'Configure the Agent tool-calling model in Settings first.'));
      }

      const runtimePreset =
        selectedAgentReasoningEffort === 'auto'
          ? preset
          : { ...preset, reasoningEffort: selectedAgentReasoningEffort };

      if (isTargetSessionActive()) {
        setStatusMessage(
          useCategoryScope && categoryScope
            ? l(
              `正在调用大模型 Agent：${preset.label || preset.model}。本轮使用分类「${categoryScope.path}」中的 ${paperCount} 篇文献。`,
              `Calling Agent model: ${preset.label || preset.model}. This turn uses ${paperCount} papers in "${categoryScope.path}".`,
            )
            : useInlinePaperScope
              ? l(
                `正在调用大模型 Agent：${preset.label || preset.model}。本轮使用对话内选择的 ${paperCount} 篇论文。`,
                `Calling Agent model: ${preset.label || preset.model}. This turn uses ${paperCount} papers selected in chat.`,
              )
              : useFullLibraryCandidates
              ? l(
                `正在调用 ${preset.label || preset.model}（全库 ${paperCount} 篇）...`,
                `Calling ${preset.label || preset.model} (${paperCount} papers)...`,
              )
              : l(
                `正在调用大模型 Agent：${preset.label || preset.model}...`,
                `Calling Agent model: ${preset.label || preset.model}...`,
              ),
        );
      }

      const result = shortcut ? {
        kind: 'plan' as const,
        plan: await buildToolUseLibraryAgentPlan({
          tool: shortcut, papers: selectedPapersSnapshot, categories, instruction,
          preset: runtimePreset, streamHandlers: agentStreamHandlers,
          responseLanguage: locale === 'en-US' ? 'English' : 'Simplified Chinese',
        }),
        thinking: undefined, citations: undefined,
      } : await runConversationalLibraryAgent({
        papers: modelPapersSnapshot,
        categories,
        instruction,
        preset: runtimePreset,
        streamHandlers: agentStreamHandlers,
        historyMessages,
        currentPaperScopeIds: selectedPaperIdsSnapshot,
        paperScopes: paperScopesSnapshot,
        responseLanguage: locale === 'en-US' ? 'English' : 'Simplified Chinese',
        ragEnabled: agentRagEnabled,
      });
      const durationMs = Math.round(performance.now() - startedAt);
      if (isCancelled()) return;

      if (result.kind === 'answer') {
        updateSessionMessage(sessionId, assistantMessageId, (message) => ({
          ...message,
          content: result.answer,
          meta: `${result.contextLabel} · ${durationLabel(durationMs, locale)}`,
          thinking: result.thinking,
          ragCitations: result.citations,
          trace: undefined,
          toolCall: undefined,
          plan: undefined,
          choices: undefined,
          paperSelectionRequest: undefined,
          error: undefined,
        }));
        if (isTargetSessionActive()) {
          setStatusMessage(
            l(
              `已直接回答，无需工具调用。${durationLabel(durationMs, locale)}`,
              `Answered directly without tool calls. ${durationLabel(durationMs, locale)}`,
            ),
          );
        }
        return;
      }

      if (result.kind === 'choice') {
        updateSessionMessage(sessionId, assistantMessageId, (message) => ({
          ...message,
          content: result.answer,
          meta: `waiting for choice · ${durationLabel(durationMs, locale)}`,
          thinking: result.thinking,
          ragCitations: result.citations,
          trace: undefined,
          toolCall: undefined,
          plan: undefined,
          choices: result.choices,
          paperSelectionRequest: undefined,
          error: undefined,
        }));
        if (isTargetSessionActive()) {
          setStatusMessage(
            l(
              `Agent 需要你选择下一步，共 ${result.choices.length} 个选项。`,
              `The Agent needs your next-step choice. ${result.choices.length} options available.`,
            ),
          );
        }
        return;
      }

      if (result.kind === 'paper-selection') {
        updateSessionMessage(sessionId, assistantMessageId, (message) => ({
          ...message,
          content: result.answer,
          meta: `paper selection · ${durationLabel(durationMs, locale)}`,
          thinking: result.thinking,
          ragCitations: undefined,
          trace: undefined,
          toolCall: undefined,
          plan: undefined,
          choices: undefined,
          paperSelectionRequest: result.request,
          error: undefined,
        }));
        if (isTargetSessionActive()) {
          setStatusMessage(
            l(
              'Agent 需要文献上下文。请在对话里的论文选择框中勾选目标论文后继续。',
              'The Agent needs paper context. Select target papers in the chat picker and continue.',
            ),
          );
        }
        return;
      }

      const nextPlan = scopedPlan(result.plan, selectedPaperCandidateSet, categories);
      const omitted = result.plan.items.length - nextPlan.items.length;
      if (omitted > 0 && !nextPlan.items.length) {
        throw new Error(l('没有可安全定位的变更，请检查所选论文或分类的完整路径。', 'Check the selection and full folder paths. No changes could be matched.'));
      }
      const nextToolCall = buildToolCallView(nextPlan, instruction, paperCount, durationMs, locale);

      updateSessionMessage(sessionId, assistantMessageId, (message) => ({
        ...message,
        content:
          nextPlan.items.length > 0
            ? l(
              `模型建议使用「${localizedToolLabel(nextPlan.tool)}」。已生成 ${nextPlan.items.length} 个待确认计划项，点击同意后才会执行。`,
              `The model suggested "${localizedToolLabel(nextPlan.tool)}". ${nextPlan.items.length} pending plan items were generated and will run only after approval.`,
            )
            : l(
              `模型建议使用「${localizedToolLabel(nextPlan.tool)}」，但当前没有需要变更的计划项。`,
              `The model suggested "${localizedToolLabel(nextPlan.tool)}", but there are no changes to apply.`,
            ),
        meta: `${toolFunctionName(nextPlan.tool)} · ${durationLabel(durationMs, locale)}` +
          (omitted ? l(' · 已忽略 ' + omitted + ' 项范围外或不匹配的操作', ' · Skipped ' + omitted + ' unmatched actions') : ''),
        thinking: result.thinking,
        ragCitations: result.citations,
        trace: buildSuccessTrace(instruction, paperCount, nextPlan, durationMs, locale),
        toolCall: nextToolCall,
        plan: nextPlan,
        choices: undefined,
        paperSelectionRequest: undefined,
        error: undefined,
      }));
      if (isTargetSessionActive()) {
        setNextPlan(nextPlan);
        setExpandedStepKeys((current) => new Set([
          ...current,
          `${assistantMessageId}:intent`,
          `${assistantMessageId}:tool-call`,
          `${assistantMessageId}:tool-result`,
        ]));
        setStatusMessage(nextPlan.description);
      }
    } catch (nextError) {
      if (isCancelled()) return;
      const message = nextError instanceof Error ? nextError.message : l('生成 Agent 计划失败', 'Failed to generate Agent plan');
      const durationMs = Math.round(performance.now() - startedAt);
      if (isCancelled()) return;

      updateSessionMessage(sessionId, assistantMessageId, (chatMessage) => ({
        ...chatMessage,
        content: message.includes('tool call')
          ? l(
            '当前模型没有返回 tool call。请换用支持 OpenAI-compatible tools/function calling 的模型。',
            'The current model did not return a tool call. Use a model that supports OpenAI-compatible tools/function calling.',
          )
          : l(`生成计划失败：${message}`, `Plan generation failed: ${message}`),
        meta: `error · ${durationLabel(durationMs, locale)}`,
        trace: buildErrorTrace(instruction, paperCount, message, durationMs, locale),
        ragCitations: undefined,
        toolCall: undefined,
        plan: undefined,
        choices: undefined,
        paperSelectionRequest: undefined,
        error: message,
      }));
      if (isTargetSessionActive()) {
        setError(message);
        setStatusMessage(message);
      }
    } finally {
      if (streamCommitTimer !== null) {
        window.clearTimeout(streamCommitTimer);
      }

      if (activeRunTokenBySessionRef.current.get(sessionId)?.token === runToken) {
        activeRunTokenBySessionRef.current.delete(sessionId);
      }
      if (!isCancelled()) {
        commitStreamedAgentMessage();
        setAgentSessionRunning(sessionId, false);
      }
    }
  };

  const handleStopAgent = () => {
    const activeRun = activeRunTokenBySessionRef.current.get(activeSessionId);
    if (!activeRun) return;
    cancelledRunTokensRef.current.add(activeRun.token);
    activeRunTokenBySessionRef.current.delete(activeSessionId);
    setAgentSessionRunning(activeSessionId, false);
    updateSessionMessage(activeSessionId, activeRun.messageId, (message) => ({
      ...message,
      content:
        message.content === l('Agent 正在回复...', 'Agent is replying...')
          ? l('已停止生成。', 'Generation stopped.')
          : message.content,
      meta: l('已停止生成', 'Stopped'),
    }));
    setStatusMessage(l('已停止 Buddy 生成。', 'Stopped Buddy generation.'));
  };

  const submitPrompt = (value: string) => {
    if (loading || libraryError) return;
    const action = parseBuddyAction(value);
    if (!action || (action.kind !== 'organize' && action.kind !== 'enqueue')) {
      void runAgent(value);
      return;
    }
    if (!selectedPaperIds.size || selectedPaperIds.size !== selectedPapers.length) {
      setError(l('请重新选择要整理的文献。', 'Choose the papers to organize.'));
      return;
    }
    setError('');
    const ids = [...selectedPaperIds];
    if (action.kind === 'organize') {
      setOrganizing({ ids, action, command: value });
      return;
    }
    const queued = new Set(useReadingDesk.getState().queue);
    if (ids.every(id => queued.has(id))) {
      setStatusMessage(l('选中的文献已在稍后读中', 'Already in your reading list'));
      return;
    }
    if (saveWithFeedback({ kind: 'enqueue', ids })) setComposerValue('');
    else setError(l('保存失败，请检查本机存储。', 'Could not save. Check local storage.'));
  };

  const executeApplyPlan = async (options?: { applyCategories?: boolean; applyTags?: boolean }) => {
    if (applyingPlan) {
      return;
    }
    if (!plan || approvedItemIds.size === 0) {
      setError(l('没有可执行的计划项。', 'There are no executable plan items.'));
      return;
    }

    const sessionId = activeSessionId;
    const planToApply = plan;
    const approvedIdsSnapshot = new Set(approvedItemIds);
    const isTargetSessionActive = () => activeSessionIdRef.current === sessionId;

    setApplyingPlan(true);
    setError('');
    if (isTargetSessionActive()) {
      setStatusMessage(
        l(
          `正在执行 ${approvedIdsSnapshot.size} 个计划项...`,
          `Running ${approvedIdsSnapshot.size} plan items...`,
        ),
      );
    }

    try {
      const result = await applyLibraryAgentPlan(planToApply, approvedIdsSnapshot, options);

      finishPlan(sessionId, planToApply);
      await refreshPapers();
      emitLibraryDataUpdated('agent-plan');
      if (isTargetSessionActive()) {
        setStatusMessage(
          l(
            `执行完成：成功 ${result.applied}，失败 ${result.failed}。`,
            `Execution finished: ${result.applied} succeeded, ${result.failed} failed.`,
          ),
        );
      }
      appendAssistantMessageToSession(
        sessionId,
        l(`已执行计划：成功 ${result.applied} 项，失败 ${result.failed} 项。`, `Plan executed: ${result.applied} succeeded, ${result.failed} failed.`),
        result.failed > 0 ? result.errors.join('\n') : l('本地写入已完成', 'Local write completed'),
      );

      if (result.failed > 0) {
        if (isTargetSessionActive()) {
          setError(result.errors.join('\n') || l('部分计划项执行失败。', 'Some plan items failed.'));
        }
      }
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : l('执行 Agent 计划失败', 'Failed to execute Agent plan');
      if (isTargetSessionActive()) {
        setError(message);
        setStatusMessage(message);
      }
      appendAssistantMessageToSession(
        sessionId,
        l(`执行计划失败：${message}`, `Plan execution failed: ${message}`),
      );
    } finally {
      setApplyingPlan(false);
    }
  };

  const cancelPlan = () => {
    if (plan) finishPlan(activeSessionId, plan);
    setStatusMessage(l('已取消当前计划。', 'Canceled the current plan.'));
  };

  const togglePlanItem = (itemId: string) => {
    const item = plan?.items.find((planItem) => planItem.id === itemId);

    setApprovedItemIds((current) => {
      const next = new Set(current);
      const wasApproved = next.has(itemId);

      if (wasApproved) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }

      setStatusMessage(
        l(
          `${wasApproved ? '已取消勾选' : '已勾选'}：${item?.paperTitle ?? '计划项'}`,
          `${wasApproved ? 'Unchecked' : 'Checked'}: ${item?.paperTitle ?? 'plan item'}`,
        ),
      );
      return next;
    });
  };

  const toggleTool = (toolCallId: string) => {
    setExpandedToolIds((current) => {
      const next = new Set(current);
      const expanded = next.has(toolCallId);

      if (expanded) {
        next.delete(toolCallId);
      } else {
        next.add(toolCallId);
      }

      setStatusMessage(expanded ? l('已收起工具调用详情。', 'Collapsed tool-call details.') : l('已展开工具调用详情。', 'Expanded tool-call details.'));
      return next;
    });
  };

  const toggleStep = (stepKey: string) => {
    setExpandedStepKeys((current) => {
      const next = new Set(current);

      if (next.has(stepKey)) {
        next.delete(stepKey);
      } else {
        next.add(stepKey);
      }

      return next;
    });
  };

  const handleModifyPreviousParameters = () => {
    const nextInstruction = l(`修改上一版参数：${lastInstruction || composerValue}`, `Modify the previous parameters: ${lastInstruction || composerValue}`);
    setComposerValue(nextInstruction);
    setStatusMessage(l('已把修改参数指令放入输入框，请编辑后重新发送。', 'The parameter-edit instruction was placed into the input. Edit it and send again.'));
  };

  const handleRetryAgent = (instruction: string) => {
    const nextInstruction = instruction.trim();

    if (!nextInstruction) {
      setStatusMessage(l('没有可重试的上一条指令。', 'There is no previous instruction to retry.'));
      return;
    }

    setStatusMessage(l('正在重新生成 Agent 计划。', 'Regenerating the Agent plan.'));
    void runAgent(nextInstruction);
  };

  const handleAgentChoice = (instruction: string, paperScopeIds?: string[]) => {
    const nextInstruction = instruction.trim();

    if (!nextInstruction) {
      setStatusMessage(l('这个选项没有可执行指令。', 'This option has no executable instruction.'));
      return;
    }

    setComposerValue(nextInstruction);
    setStatusMessage(l('已选择 Agent 建议，正在继续执行。', 'Selected the Agent suggestion. Continuing execution.'));
    void runAgent(nextInstruction, paperScopeIds);
  };

  const handleInlinePaperSelectionContinue = (instruction: string, paperIds: string[]) => {
    const nextInstruction = instruction.trim();

    if (!nextInstruction) {
      setStatusMessage(l('这个请求没有可继续执行的指令。', 'This request has no instruction to continue.'));
      return;
    }

    if (paperIds.length === 0) {
      setStatusMessage(l('请先在这条消息里选择至少一篇论文。', 'Select at least one paper in this message first.'));
      return;
    }

    setStatusMessage(
      l(
        `已选择 ${paperIds.length} 篇论文，正在继续执行当前任务。`,
        `Selected ${paperIds.length} papers. Continuing the current task.`,
      ),
    );
    void runAgent(nextInstruction, paperIds);
  };

  const handleSelectAgentAttachments = async (kind: 'image' | 'file') => {
    try {
      const paths = await selectChatAttachmentPaths(kind);

      if (paths.length === 0) {
        setStatusMessage(
          kind === 'image'
            ? l('已取消选择图片附件。', 'Cancelled image attachment selection.')
            : l('已取消选择文件附件。', 'Cancelled file attachment selection.'),
        );
        return;
      }

      const attachments = await Promise.all(
        paths.map((path) => buildAttachmentFromPath(path, kind, locale)),
      );

      setAgentAttachments((current) => mergeUniqueAgentAttachments(current, attachments));
      setStatusMessage(
        l(`已添加 ${attachments.length} 个附件。`, `Added ${attachments.length} attachment(s).`),
      );
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : l('加载 Agent 附件失败', 'Failed to load Agent attachments');
      setError(message);
      setStatusMessage(message);
    }
  };

  const handleCaptureAgentScreenshot = async () => {
    if (capturingScreenshot) {
      return;
    }

    try {
      setCapturingScreenshot(true);
      setError('');
      setStatusMessage(l('正在启动系统截图...', 'Starting system screenshot...'));
      const screenshot = await captureSystemScreenshot();

      if (!screenshot) {
        setStatusMessage(l('已取消系统截图。', 'System screenshot cancelled.'));
        return;
      }

      const attachment = await buildScreenshotAttachmentFromPath(screenshot.path, locale);
      setAgentAttachments((current) => mergeUniqueAgentAttachments(current, [attachment]));
      setStatusMessage(
        l(`已添加系统截图：${attachment.name}`, `Screenshot attached: ${attachment.name}`),
      );
    } catch (nextError) {
      const message = nextError instanceof Error ? nextError.message : l('系统截图失败', 'System screenshot failed');
      setError(message);
      setStatusMessage(message);
    } finally {
      setCapturingScreenshot(false);
    }
  };

  const handleRemoveAgentAttachment = (attachmentId: string) => {
    setAgentAttachments((current) => current.filter((attachment) => attachment.id !== attachmentId));
  };

  const handleToggleAgentRag = () => {
    setAgentRagEnabled((current) => {
      const next = !current;

      setStatusMessage(
        next
          ? l('已开启 Agent RAG，上下文请求会优先尝试本地检索。', 'Agent RAG enabled. Context requests will try local retrieval first.')
          : l('已关闭 Agent RAG，上下文请求将直接使用 PDF 全文。', 'Agent RAG disabled. Context requests will use raw PDF text directly.'),
      );

      return next;
    });
  };

  const handleAgentPresetChange = (presetId: string) => {
    const nextPreset = agentModelPresets.find((preset) => preset.id === presetId) ?? agentModelPresets[0] ?? null;

    if (!nextPreset) {
      return;
    }

    setSelectedAgentPresetId(nextPreset.id);
    setStatusMessage(
      l(`已切换 Agent 模型：${nextPreset.label || nextPreset.model}`, `Switched Agent model: ${nextPreset.label || nextPreset.model}`),
    );
  };

  const handleNewAgentSession = () => {
    if (!hasAgentConversationHistory(messages)) {
      setPlan(null);
      setApprovedItemIds(new Set());
      setLastInstruction('');
      setComposerValue('');
      setAgentAttachments([]);
      setAgentRagEnabled(true);
      setSelectedAgentPresetId((current) => current ?? agentModelPresets[0]?.id ?? null);
      setError('');
      setStatusMessage(l('当前已经是新的空白对话。', 'You are already in a blank new chat.'));
      return;
    }

    setActiveSessionId(newAgentSessionId());
    setMessages([createLocalizedWelcomeMessage()]);
    setPlan(null);
    setApprovedItemIds(new Set());
    setLastInstruction('');
    setComposerValue('');
    setAgentAttachments([]);
    setAgentRagEnabled(true);
    setSelectedAgentPresetId((current) => current ?? agentModelPresets[0]?.id ?? null);
    setError('');
    setStatusMessage(l('已创建新的 Agent 对话。', 'Created a new Agent chat.'));
  };

  const handleOpenHistorySession = (session: AgentHistorySession) => {
    setActiveSessionId(session.id);
    setMessages(session.messages);
    setSelectedPaperIds(new Set(session.selectedPaperIds));
    setLastInstruction(session.lastInstruction);
    setAgentRagEnabled(session.ragEnabled !== false);
    setSelectedAgentPresetId(session.selectedModelPresetId ?? agentModelPresets[0]?.id ?? null);
    const restoredPreset =
      agentModelPresets.find((preset) => preset.id === session.selectedModelPresetId) ??
      agentModelPresets[0] ??
      null;
    setAgentAttachments(session.attachments ?? []);
    restoreDraftStateFromMessages(session.messages);
    setComposerValue('');
    setError('');
    setStatusMessage(l(`已打开历史对话：${session.title}`, `Opened history chat: ${session.title}`));
  };

  const handleDeleteHistorySession = (sessionId: string) => {
    setHistorySessions((current) => current.filter((session) => session.id !== sessionId));

    if (sessionId === activeSessionId) {
      setActiveSessionId(newAgentSessionId());
      setMessages([createLocalizedWelcomeMessage()]);
      setPlan(null);
      setApprovedItemIds(new Set());
      setLastInstruction('');
      setComposerValue('');
      setAgentAttachments([]);
      setAgentRagEnabled(true);
      setSelectedAgentPresetId((current) => current ?? agentModelPresets[0]?.id ?? null);
      setError('');
    }

    setStatusMessage(l('已删除 Agent 历史对话。', 'Deleted the Agent chat history item.'));
  };

  const applyPlan = async (options?: { applyCategories?: boolean; applyTags?: boolean }) => {
    if (applyingPlan) {
      return;
    }
    if (!plan || approvedItemIds.size === 0) {
      setError(l('没有可执行的计划项。', 'There are no executable plan items.'));
      return;
    }
    if (plan.tool === 'smart-tags' || plan.tool === 'classify') {
      const suggestions = organizeSuggestions(plan.items.filter(item => approvedItemIds.has(item.id)), options);
      if (!suggestions) {
        setError(l('同一篇文献有多个目标分类，请分次勾选。', 'Review one destination per paper at a time.'));
      } else if (!suggestions.size) {
        setError(l('勾选的项目没有要应用的标签或分类。', 'No tags or folders selected.'));
      } else {
        setError('');
        setOrganizing({ ids: [...suggestions.keys()], suggestions });
      }
      return;
    }
    const deleteCount = plan.items.filter(
      (item) => approvedItemIds.has(item.id) && isPlanDeleteItem(item),
    ).length;
    if (deleteCount > 0) {
      setPendingDeleteApply({ options, deleteCount });
      return;
    }
    await executeApplyPlan(options);
  };

  const handleClearAgentHistory = () => {
    setConfirmClearHistoryOpen(true);
  };

  const clearAgentHistoryAfterConfirm = () => {
    const nextSessionId = newAgentSessionId();
    const nextMessages = [createLocalizedWelcomeMessage()];

    setActiveSessionId(nextSessionId);
    setMessages(nextMessages);
    setPlan(null);
    setApprovedItemIds(new Set());
    setLastInstruction('');
    setComposerValue('');
    setAgentAttachments([]);
    setAgentRagEnabled(true);
    setSelectedAgentPresetId((current) => current ?? agentModelPresets[0]?.id ?? null);
    setHistorySessions([]);
    setConfirmClearHistoryOpen(false);
    setStatusMessage(l('已清空 Agent 历史记录。', 'Cleared Agent history.'));
  };

  const formatHistoryTime = (timestamp: number) =>
    new Intl.DateTimeFormat(locale, {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(timestamp);

  return (
    <>
    {organizing && <BuddyOrganizeDialog target={organizing} onClose={() => setOrganizing(undefined)}
      onApplied={result => {
        if (organizing.command === composerValue) setComposerValue('');
        if (organizing.suggestions && plan) {
          finishPlan(activeSessionId, plan);
          appendAssistantMessageToSession(activeSessionId, l('已整理 ' + result.count + ' 篇文献。', 'Organized ' + result.count + ' papers.'));
        }
      }}
      onUndone={() => {
        if (organizing.suggestions) appendAssistantMessageToSession(activeSessionId, l('已撤销整理。', 'Organization undone.'));
      }} />}
    <AgentWorkspaceView
      onOrganizeSelected={() => setOrganizing({ ids: [...selectedPaperIds] })}
      activeSessionId={activeSessionId}
      activeSessionRunning={activeSessionRunning}
      agentAttachments={agentAttachments}
      agentModelPresets={agentModelPresets}
      agentRagEnabled={agentRagEnabled}
      applyingPlan={applyingPlan}
      approvedItemIds={approvedItemIds}
      categories={categories}
      chatScrollRef={chatScrollRef}
      composerValue={composerValue}
      conversationPanelRef={conversationPanelRef}
      error={error}
      libraryError={libraryError}
      expandedStepKeys={expandedStepKeys}
      expandedToolIds={expandedToolIds}
      filteredPapers={filteredPapers}
      formatHistoryTime={formatHistoryTime}
      formatPaperMeta={formatPaperMeta}
      handleAgentChoice={handleAgentChoice}
      handleClearAgentHistory={handleClearAgentHistory}
      handleConversationWheelCapture={handleConversationWheelCapture}
      handleDeleteHistorySession={handleDeleteHistorySession}
      handleHistoryWheelCapture={handleHistoryWheelCapture}
      handleModifyPreviousParameters={handleModifyPreviousParameters}
      handleNewAgentSession={handleNewAgentSession}
      handleOpenHistorySession={handleOpenHistorySession}
      handleRetryAgent={handleRetryAgent}
      historySidebarCollapsed={historySidebarCollapsed}
      historySidebarRef={historySidebarRef}
      l={l}
      lastInstruction={lastInstruction}
      loading={loading}
      locale={locale}
      localizedToolLabel={localizedToolLabel}
      messages={messages}
      onApplyPlan={(options) => {
        void applyPlan(options);
      }}
      onCancelPlan={cancelPlan}
      onClearSelection={clearSelection}
      onComposerChange={setComposerValue}
      onCopyToolParameters={(toolCall) => {
        void copyToolParameters(toolCall);
      }}
      onOpenRagCitation={handleOpenRagCitation}
      onAgentPresetChange={handleAgentPresetChange}
      onAgentReasoningEffortChange={setSelectedAgentReasoningEffort}
      onCaptureScreenshot={() => {
        void handleCaptureAgentScreenshot();
      }}
      onHistorySidebarCollapsedChange={setHistorySidebarCollapsed}
      onInlinePaperSelectionContinue={handleInlinePaperSelectionContinue}
      onInspectPlanItem={(_itemId, paperTitle) => {
        setStatusMessage(l(`正在查看计划项：${paperTitle}`, `Inspecting plan item: ${paperTitle}`));
      }}
      onPaperSearchQueryChange={setPaperSearchQuery}
      onRefreshPapers={() => {
        void refreshPapers(true);
      }}
      onRemoveAttachment={handleRemoveAgentAttachment}
      onFindPapers={handleFindPapers}
      onRecommendPapers={handleRecommendPapers}
      onSelectAllVisible={selectAllVisible}
      onSelectPaperIds={(ids) => setSelectedPaperIds(new Set(ids))}
      onSelectFileAttachments={() => {
        void handleSelectAgentAttachments('file');
      }}
      onSelectImageAttachments={() => {
        void handleSelectAgentAttachments('image');
      }}
      onSubmitPrompt={submitPrompt}
      onStopAgent={handleStopAgent}
      onToggleAgentRag={handleToggleAgentRag}
      onTogglePaper={togglePaper}
      onUseFullLibraryRag={handleUseFullLibraryRag}
      onTogglePlanItem={togglePlanItem}
      onToggleStep={toggleStep}
      onToggleTool={toggleTool}
      paperSearchQuery={paperSearchQuery}
      papers={papers}
      plan={plan}
      promptSuggestions={locale === 'en-US' ? promptSuggestionsEn : promptSuggestions}
      reasoningDisplay={reasoningDisplay}
      selectedAgentPresetId={selectedAgentPresetId ?? ''}
      selectedAgentReasoningEffort={selectedAgentReasoningEffort}
      selectedPaperIds={selectedPaperIds}
      selectedPapers={selectedPapers}
      selectedTags={selectedTags}
      screenshotLoading={capturingScreenshot}
      statusMessage={statusMessage}
      onDismissStatusMessage={() => setStatusMessage('')}
      setStatusMessage={setStatusMessage}
      sortedHistorySessions={sortedHistorySessions}
    />
    <LibraryConfirmDialog
      open={confirmClearHistoryOpen}
      title={l('清空全部 Buddy 对话历史？', 'Clear all Buddy chat history?')}
      description={l('此操作只清空对话历史，不会删除文库文献。', 'This clears chat history only and keeps your library papers.')}
      confirmLabel={l('清空', 'Clear')}
      cancelLabel={l('取消', 'Cancel')}
      danger
      allowDontAskAgain={false}
      onClose={() => setConfirmClearHistoryOpen(false)}
      onConfirm={() => clearAgentHistoryAfterConfirm()}
    />
    <LibraryConfirmDialog
      open={pendingDeleteApply !== null}
      title={l(
        `确认执行包含 ${pendingDeleteApply?.deleteCount ?? 0} 项删除分类的计划？`,
        `Apply plan with ${pendingDeleteApply?.deleteCount ?? 0} category deletion(s)?`,
      )}
      description={l('将移除以下分类及子分类，保留本地 PDF。', 'These folders and their subfolders will be removed. Local PDFs are kept.') + ' ' +
        (plan?.items.filter(item => approvedItemIds.has(item.id) && isPlanDeleteItem(item)).map(item => item.paperTitle).join(' · ') ?? '')}
      confirmLabel={l('确认应用', 'Apply Plan')}
      cancelLabel={l('取消', 'Cancel')}
      danger
      allowDontAskAgain={false}
      onClose={() => setPendingDeleteApply(null)}
      onConfirm={() => {
        const pending = pendingDeleteApply;
        setPendingDeleteApply(null);
        void executeApplyPlan(pending?.options);
      }}
    />
    </>
  );
}

export default AgentWorkspace;
