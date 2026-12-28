import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpenText, LocateFixed, Sparkles, X } from 'lucide-react';
import { emitOpenPreferences } from '../../../app/appEvents';
import { ModelPresetPicker } from '../../../components/ModelPresetPicker';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { loadPdfBinary, prewarmReaderCli } from '../../../services/desktop';
import { matchesPublication, publicationSearch } from '../../../../electron/backend/publicationSearch.mjs';
import { listLibraryPapers, searchLibraryFulltext } from '../../../services/library';
import { createHeyCatalog, heyPdfExcerpt } from '../heyCatalog';
import { tokenPrefix } from '../../reader/buddyIndex';
import { askDocumentOpenAICompatible } from '../../../services/qa';
import { readReaderConfigFile, writeReaderConfigFile } from '../../../services/readerConfig';
import { extractPdfTextByPdfJs } from '../../../services/summarySource';
import type { LiteraturePaper } from '../../../types/library';
import type { QaModelPreset, ReaderConfigFile, ReaderSecrets, ReaderSettings } from '../../../types/reader';
import { displayVenueName, lookupVenueRankings } from '../../../utils/venueRankings';
import { lookupJournalRank } from '../../../utils/journalRank';
import { useJournalRanks } from '../useJournalRanks';
import { VenueBadges } from './VenueBadges';
import { loadCustomFieldValues } from '../../../utils/customColumns';
import {
  DEFAULT_HEY_SPOTLIGHT_PROMPT_EN,
  DEFAULT_HEY_SPOTLIGHT_PROMPT_ZH,
  DEFAULT_QA_PRESET_ID,
  DEFAULT_SETTINGS,
  isModelPresetConfigured,
  loadSettings,
  MODEL_PRESETS_UPDATED_EVENT,
  normalizeReaderSettings,
  resolveModelPreset,
  resolveSecretsModelProvidersAndPresets,
  SECRETS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  SETTINGS_UPDATED_EVENT,
} from '../../reader/readerShared';
import { paperPdfPath } from '../literatureUi';
import { HeySearchComposer } from './HeySearchComposer';

interface HeyBuddyModalProps {
  open: boolean;
  initialQuery: string;
  libraryStorageDir?: string;
  onClose: () => void;
  onLocatePaper: (paper: LiteraturePaper) => void;
  onOpenPaper: (paper: LiteraturePaper) => void;
}

interface HeyDecision {
  status: 'found' | 'need_more_info' | 'not_found';
  answer: string;
  matchedPaperIds: string[];
  reasons: Record<string, string>;
  needFullTextPaperIds: string[];
  followUpQuestion?: string;
}

interface HeyTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  matchedPaperIds?: string[];
  candidateCount?: number;
  checkedCount?: number;
  libraryCount?: number;
  reasons?: Record<string, string>;
  followUpQuestion?: string;
}

function readStorageJson<T>(key: string): Partial<T> {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Partial<T>) : {};
  } catch {
    return {};
  }
}

async function resolveHeyModelPreset(preferredPresetId?: string): Promise<{
  preset: QaModelPreset | null;
  presets: QaModelPreset[];
  settings: ReaderSettings;
}> {
  let persisted: Partial<ReaderConfigFile> | null = null;
  try {
    persisted = await readReaderConfigFile();
  } catch {
    persisted = null;
  }

  const storedSettings = readStorageJson<ReaderSettings>(SETTINGS_STORAGE_KEY);
  const storedSecrets = readStorageJson<ReaderSecrets>(SECRETS_STORAGE_KEY);
  const settings = normalizeReaderSettings({
    ...DEFAULT_SETTINGS,
    ...(persisted?.settings ?? {}),
    ...storedSettings,
  });
  const secrets = {
    ...(persisted?.secrets ?? {}),
    ...storedSecrets,
  };
  const presets = resolveSecretsModelProvidersAndPresets(secrets).qaModelPresets;
  const preset =
    (preferredPresetId ? resolveModelPreset(presets, preferredPresetId) : null) ??
    (settings.heyModelPresetId ? resolveModelPreset(presets, settings.heyModelPresetId) : null) ??
    resolveModelPreset(presets, settings.agentModelPresetId) ??
    resolveModelPreset(presets, settings.qaActivePresetId) ??
    resolveModelPreset(presets, settings.summaryModelPresetId) ??
    resolveModelPreset(presets, DEFAULT_QA_PRESET_ID) ??
    presets.find((p) => isModelPresetConfigured(p)) ??
    null;

  return { preset, presets, settings };
}

function buildCompactCatalog(
  papers: LiteraturePaper[],
  customColumns: ReaderSettings['libraryCustomColumns'],
) {
  const customMap = loadCustomFieldValues();
  return papers
    .map((p) => {
      const parts: string[] = [p.title];
      if (p.translatedTitle) parts.push(`zh:${p.translatedTitle}`);
      const authorStr = (p.authors ?? [])
        .slice(0, 2)
        .map((a) => a.name)
        .join(', ');
      if (authorStr) parts.push(`by:${authorStr}`);
      if (p.year) parts.push(String(p.year));
      if (p.publication) {
        const venue = lookupVenueRankings(p.publication, p);
        const name = displayVenueName(venue.shortName, 'zh-CN');
        parts.push((name === venue.shortName ? name : name + ' ' + venue.shortName).slice(0, 40));
      }
      const tagStr = (p.tags ?? []).map((t) => t.name).join('/');
      if (tagStr) parts.push(`tags:${tagStr}`);
      const pFields = customMap[p.id];
      if (pFields && customColumns.length > 0) {
        for (const col of customColumns) {
          const val = pFields[col.id];
          if (val !== undefined && val !== null && val !== '' && val !== false) {
            parts.push(`${col.name}:${Array.isArray(val) ? val.join('/') : String(val)}`);
          }
        }
      }
      if (p.abstractText) {
        parts.push(`abs:${p.abstractText.replace(/\s+/g, ' ').slice(0, 100)}`);
      } else if (p.aiSummary) {
        parts.push(`sum:${p.aiSummary.replace(/\s+/g, ' ').slice(0, 100)}`);
      }
      return { id: p.id, text: parts.join(' | ').replace(/\s+/g, ' ').trim() };
    });
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch?.[1]?.trim() || trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // Try scanning outermost braces
  }
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const parsed = JSON.parse(candidate.slice(start, end + 1));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function parseHeyDecision(raw: string, validIds: Set<string>): HeyDecision {
  const obj = extractJsonObject(raw);
  if (!obj) {
    return {
      status: 'need_more_info',
      answer: raw.trim(),
      matchedPaperIds: [],
      reasons: {},
      needFullTextPaperIds: [],
    };
  }
  const statusRaw = String(obj.status ?? 'need_more_info');
  const status: HeyDecision['status'] =
    statusRaw === 'found' || statusRaw === 'not_found' ? statusRaw : 'need_more_info';
  const matchedPaperIds = Array.isArray(obj.matchedPaperIds)
    ? obj.matchedPaperIds
        .map((id) => String(id ?? '').trim())
        .filter((id) => validIds.has(id))
    : [];
  const needFullTextPaperIds = Array.isArray(obj.needFullTextPaperIds)
    ? obj.needFullTextPaperIds
        .map((id) => String(id ?? '').trim())
        .filter((id) => validIds.has(id))
        .slice(0, 4)
    : [];
  const reasons: Record<string, string> = {};
  if (obj.reasons && typeof obj.reasons === 'object' && !Array.isArray(obj.reasons)) {
    for (const [key, val] of Object.entries(obj.reasons as Record<string, unknown>)) {
      if (validIds.has(key) && typeof val === 'string' && val.trim()) {
        reasons[key] = val.trim();
      }
    }
  }
  const answer = typeof obj.answer === 'string' ? obj.answer.trim() : '';
  const followUpQuestion =
    typeof obj.followUpQuestion === 'string' && obj.followUpQuestion.trim()
      ? obj.followUpQuestion.trim()
      : undefined;

  return { status, answer, matchedPaperIds, reasons, needFullTextPaperIds, followUpQuestion };
}

export function HeyBuddyModal({
  open,
  initialQuery,
  libraryStorageDir,
  onClose,
  onLocatePaper,
  onOpenPaper,
}: HeyBuddyModalProps) {
  const l = useLocaleText();
  const locale = l('zh-CN', 'en-US') as 'zh-CN' | 'en-US';
  const [turns, setTurns] = useState<HeyTurn[]>([]);
  const journalIndex = useJournalRanks(open && turns.some(turn => turn.matchedPaperIds?.length));
  const [input, setInput] = useState('');
  const [busyPhase, setBusyPhase] = useState<'idle' | 'scanning' | 'reading-pdf'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [availablePresets, setAvailablePresets] = useState<QaModelPreset[]>([]);
  const [selectedPresetId, setSelectedPresetId] = useState('');
  const [readingCount, setReadingCount] = useState(0);
  const [error, setError] = useState('');
  const [missingConfig, setMissingConfig] = useState(false);
  const [paperMap, setPaperMap] = useState<Map<string, LiteraturePaper>>(() => new Map());
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const inspectedFullTextRef = useRef<Map<string, string>>(new Map());
  // Share a single in-flight library read when Enter follows a local lookup.
  // Closing the dialog releases the local index. Never keep it in settings.
  const catalogRef = useRef<Promise<{
    papers: Map<string, LiteraturePaper>;
    select: ReturnType<typeof createHeyCatalog>;
  }> | null>(null);
  const loadCatalog = useCallback(() => {
    if (catalogRef.current) return catalogRef.current;
    const result = listLibraryPapers({ allMatches: true, sortBy: 'updatedAt', sortDirection: 'desc' })
      .then(rows => ({
        papers: new Map(rows.map(p => [p.id, p])),
        select: createHeyCatalog(buildCompactCatalog(rows, loadSettings().libraryCustomColumns)),
      }));
    catalogRef.current = result;
    result.catch(() => { if (catalogRef.current === result) catalogRef.current = null; });
    return result;
  }, []);
  const matchLocal = useCallback(async (query: string) => {
    const { select, papers } = await loadCatalog();
    const lookup = publicationSearch(query);
    if (lookup) return [...papers.values()].filter(paper => matchesPublication(paper, lookup)).slice(0, 3);
    return select.quickMatch(query).map(id => papers.get(id)).filter((p): p is LiteraturePaper => !!p);
  }, [loadCatalog]);
  const sessionNonceRef = useRef(0);
  const pending = useRef<AbortController>();
  const resetPending = useCallback(() => {
    sessionNonceRef.current += 1;
    pending.current?.abort();
    pending.current = undefined;
  }, []);
  const selectedPresetIdRef = useRef('');
  const lastAutoQueryRef = useRef('');
  useEffect(() => resetPending, [resetPending]);

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      const drag = dragRef.current;
      const card = cardRef.current;
      if (!drag || !card) return;
      const rect = card.getBoundingClientRect();
      const maxX = Math.max(8, window.innerWidth - rect.width - 8);
      const maxY = Math.max(8, window.innerHeight - rect.height - 8);
      const nextX = Math.min(maxX, Math.max(8, drag.originX + (event.clientX - drag.startX)));
      const nextY = Math.min(maxY, Math.max(8, drag.originY + (event.clientY - drag.startY)));
      card.style.left = `${nextX}px`;
      card.style.top = `${nextY}px`;
      card.style.transform = 'none';
    };
    const handleUp = () => {
      const drag = dragRef.current;
      const card = cardRef.current;
      dragRef.current = null;
      if (!drag || !card) return;
      const rect = card.getBoundingClientRect();
      setPos({ x: rect.left, y: rect.top });
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, []);

  // A reply can grow the floating window after the user dragged it to an edge.
  useEffect(() => {
    const card = cardRef.current;
    if (!open || !card || !pos) return;
    const contain = () => {
      if (dragRef.current) return;
      const x = Math.min(pos.x, Math.max(8, window.innerWidth - card.offsetWidth - 8));
      const y = Math.min(pos.y, Math.max(8, window.innerHeight - card.offsetHeight - 8));
      if (x !== pos.x || y !== pos.y) setPos({ x, y });
    };
    const observer = new ResizeObserver(contain);
    observer.observe(card);
    window.addEventListener('resize', contain);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', contain);
    };
  }, [open, pos]);

  const handleCardPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (
      event.button !== 0 ||
      (event.target as HTMLElement | null)?.closest('button, input, textarea, a, [data-hey-scroll="true"]')
    ) {
      return;
    }
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
    };
    event.preventDefault();
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing && event.keyCode !== 229) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (busyPhase === 'idle') {
      setElapsedSec(0);
      return undefined;
    }
    setElapsedSec(0);
    const timer = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [busyPhase]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [busyPhase, turns]);

  const runHeyQuery = useCallback(
    async (userText: string, priorTurns: HeyTurn[]) => {
      const trimmed = userText.trim();
      if (!trimmed || pending.current) return;

      const nonce = sessionNonceRef.current;
      const controller = new AbortController();
      pending.current = controller;
      const userTurn: HeyTurn = {
        id: `u-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        role: 'user',
        content: trimmed,
      };
      const nextTurns = [...priorTurns, userTurn];
      setTurns(nextTurns);
      setInput('');
      setError('');
      setMissingConfig(false);
      setBusyPhase('scanning');

      try {
        // A standalone DOI or paper link is a deterministic catalog lookup.
        // It also works offline, with no model preset configured.
        const lookup = publicationSearch(trimmed);
        if (lookup) {
          const { papers } = await loadCatalog();
          if (sessionNonceRef.current !== nonce || controller.signal.aborted) return;
          setPaperMap(papers);
          const ids = [...papers.values()].filter(p => matchesPublication(p, lookup)).map(p => p.id);
          const content = ids.length
            ? l('按 ' + lookup.kind + ' 在本机找到 ' + ids.length + ' 篇。', ids.length === 1
              ? 'One local match for this ' + lookup.kind + '.'
              : ids.length + ' local matches for this ' + lookup.kind + '.')
            : l('本机题录中没有这个编号。可以在文库搜索框粘贴它，查找正文提及或添加论文。',
              'No local record matches. Paste the identifier into library search to find PDF mentions or add the paper.');
          setTurns(current => [...current, {
            id: 'local-' + userTurn.id, role: 'assistant', content, matchedPaperIds: ids,
            candidateCount: 0, libraryCount: papers.size,
          }]);
          return;
        }
        const { preset, presets, settings } = await resolveHeyModelPreset(selectedPresetIdRef.current || undefined);
        if (sessionNonceRef.current !== nonce) return;
        setAvailablePresets(presets);
        if (!preset || !isModelPresetConfigured(preset)) {
          setMissingConfig(true);
          setBusyPhase('idle');
          return;
        }
        selectedPresetIdRef.current = preset.id;
        setSelectedPresetId(preset.id);

        const catalog = await loadCatalog();
        if (sessionNonceRef.current !== nonce) return;
        setPaperMap(catalog.papers);
        const previous = priorTurns[priorTurns.length - 1]?.matchedPaperIds ?? [];
        const clues = priorTurns.filter(t => t.role === 'user').slice(-2).map(t => t.content);
        const query = [trimmed, ...clues.reverse()].join(' ');
        const bodyHits = trimmed.length >= 2 ? await searchLibraryFulltext(trimmed, 10) : [];
        if (sessionNonceRef.current !== nonce) return;
        const { validIds, text, total } = catalog.select(query, bodyHits, previous);
        if (!validIds.size) {
          setError(l('文库里还没有文献，请先导入 PDF。', 'Import a paper before searching the library.'));
          return;
        }
        const conversationText = nextTurns.slice(-5)
          .map(t => (t.role === 'user' ? 'User: ' : 'Buddy: ') + (t === userTurn ? t.content :
            tokenPrefix([t.content, t.followUpQuestion].filter(Boolean).join(' '), 180)))
          .join('\n');

        const callModel = async (extraFullText: string, checked?: Set<string>) => {
          // A PDF check needs only the candidates actually read, not another
          // copy of the original catalog, abstracts and full-text matches.
          const allowed = checked ?? validIds;
          const lines = checked ? [...checked].map(id =>
            id + ' | ' + tokenPrefix(catalog.papers.get(id)?.title ?? '', 70)).join('\n') : text;
          const contextDoc = [
            'LIBRARY_CATALOG (' + allowed.size + ' candidates out of ' + total + ', id | title | ...):\n' + lines,
            extraFullText ? '\nFULL_TEXT_CONTEXT (selected excerpts only):\n' + extraFullText : '',
            checked ? 'Verification complete. Answer now. Return needFullTextPaperIds as [].' : '',
          ].filter(Boolean).join('\n');
          let timeoutId = 0;
          const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutId = window.setTimeout(() => {
              controller.abort();
              reject(
                new Error(
                  l(
                    `模型响应超时（45s），可在「设置 → 模型与连接 → 功能绑定 → hey 检索」换更快的非思考模型。`,
                    'Timed out after 45s. Try a faster model in Settings → Models & connections → Role Bindings → hey Search.',
                  ),
                ),
              );
            }, 45_000);
          });

          try {
            const raw = await Promise.race([
              askDocumentOpenAICompatible({
                purpose: 'library-search',
                customSystemPrompt: settings.buddyPrompts?.heySpotlight?.trim() ||
                  (locale === 'en-US' ? DEFAULT_HEY_SPOTLIGHT_PROMPT_EN : DEFAULT_HEY_SPOTLIGHT_PROMPT_ZH),
                prewarmCli: settings.prewarmReaderCli,
                baseUrl: preset.baseUrl,
                apiKey: preset.apiKey.trim(),
                model: preset.model,
                apiMode: preset.apiMode,
                cliKind: preset.cliKind,
                cliPath: preset.cliPath,
                answerRenderMode: 'markdown',
                temperature: 0.1,
                reasoningEffort: 'low',
                responseLanguage: locale === 'en-US' ? 'English' : 'Simplified Chinese',
                title: 'ReadEx Library Spotlight',
                documentText: contextDoc,
                blocks: [],
                messages: [
                  {
                    id: `hey-msg-${Date.now()}`,
                    role: 'user',
                    content: conversationText,
                    createdAt: Date.now(),
                  },
                ],
              }, controller.signal),
              timeoutPromise,
            ]);
            return parseHeyDecision(raw, allowed);
          } finally {
            window.clearTimeout(timeoutId);
          }
        };

        const buildFullTextBundle = (included = validIds) => {
          const chunks: string[] = [];
          for (const [paperId, text] of Array.from(inspectedFullTextRef.current.entries()).reverse()) {
            if (!included.has(paperId) || chunks.length >= 4) continue;
            const paper = catalog.papers.get(paperId);
            if (!paper) continue;
            chunks.push(`[PAPER ${paperId}] ${tokenPrefix(paper.title, 90)}\n${text}`);
          }
          return chunks.join('\n\n---\n\n');
        };

        let decision = await callModel(buildFullTextBundle());
        if (sessionNonceRef.current !== nonce) return;

        // Autonomous second turn: Buddy requested PDF full-text of specific candidates.
        const toFetch = [...new Set(decision.needFullTextPaperIds)].filter(
          (id) => !inspectedFullTextRef.current.has(id),
        );
        const checked = new Set<string>();
        if (decision.matchedPaperIds.length === 0 && toFetch.length > 0) {
          setBusyPhase('reading-pdf');
          setReadingCount(toFetch.length);
          for (const paperId of toFetch) {
            if (sessionNonceRef.current !== nonce) return;
            const paper = catalog.papers.get(paperId);
            const path = paper ? paperPdfPath(paper, libraryStorageDir) : null;
            if (!path) continue;
            try {
              const bytes = await loadPdfBinary({ kind: 'local-path', path });
              if (bytes) {
                if (sessionNonceRef.current !== nonce) return;
                const text = await extractPdfTextByPdfJs(bytes, { preserveLines: true });
                if (sessionNonceRef.current !== nonce) return;
                if (text.trim()) {
                  const excerpt = heyPdfExcerpt(text, query);
                  if (!excerpt.trim()) continue;
                  const cache = inspectedFullTextRef.current;
                  if (cache.size >= 8) cache.delete(cache.keys().next().value!);
                  cache.set(paperId, excerpt);
                  checked.add(paperId);
                }
              }
            } catch {
              // Skip unreadable PDF silently
            }
          }
          if (checked.size && sessionNonceRef.current === nonce) {
            setBusyPhase('scanning');
            decision = await callModel(buildFullTextBundle(checked), checked);
          }
        }

        if (sessionNonceRef.current !== nonce) return;
        const assistantTurn: HeyTurn = {
          id: `a-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
          role: 'assistant',
          content:
            decision.answer ||
            (decision.matchedPaperIds.length > 0
              ? l('找到了以下匹配文献：', 'Found matching papers:')
              : l('暂未定位到明确结果。', 'No confident match yet.')),
          matchedPaperIds: decision.matchedPaperIds,
          candidateCount: validIds.size,
          checkedCount: checked.size,
          libraryCount: total,
          reasons: decision.reasons,
          followUpQuestion: decision.followUpQuestion,
        };
        setTurns((current) => [...current, assistantTurn]);
      } catch (err) {
        if (sessionNonceRef.current === nonce) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (sessionNonceRef.current === nonce) {
          pending.current = undefined;
          setBusyPhase('idle');
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }
      }
    },
    [l, libraryStorageDir, loadCatalog, locale],
  );

  const syncPresetsFromConfig = useCallback(async () => {
    const { preset, presets } = await resolveHeyModelPreset();
    setAvailablePresets(presets);
    if (preset) {
      selectedPresetIdRef.current = preset.id;
      setSelectedPresetId(preset.id);
    }
  }, []);

  const handleSelectModelPreset = useCallback((nextPresetId: string) => {
    selectedPresetIdRef.current = nextPresetId;
    setSelectedPresetId(nextPresetId);
    setMissingConfig(false);
    try {
      const currentSettings = loadSettings();
      const updatedSettings = normalizeReaderSettings({
        ...currentSettings,
        heyModelPresetId: nextPresetId,
      });
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updatedSettings));
      window.dispatchEvent(new CustomEvent(SETTINGS_UPDATED_EVENT, { detail: updatedSettings }));
      void readReaderConfigFile()
        .then((persisted) => {
          if (!persisted) return;
          return writeReaderConfigFile({
            ...persisted,
            settings: { ...(persisted.settings ?? updatedSettings), heyModelPresetId: nextPresetId },
          });
        })
        .catch(() => {});
    } catch {
      // Ignore storage write errors
    }
  }, []);

  useEffect(() => {
    void syncPresetsFromConfig();
    const handleSettingsRefresh = () => {
      void syncPresetsFromConfig();
    };
    const handlePresetsRefresh = (event: Event) => {
      const detail = (event as CustomEvent<QaModelPreset[]>).detail;
      if (Array.isArray(detail) && detail.length > 0) {
        setAvailablePresets(detail);
        const currentId = selectedPresetIdRef.current || loadSettings().heyModelPresetId;
        const matched = resolveModelPreset(detail, currentId) ?? detail[0];
        if (matched) {
          selectedPresetIdRef.current = matched.id;
          setSelectedPresetId(matched.id);
        }
      } else {
        void syncPresetsFromConfig();
      }
    };
    window.addEventListener(SETTINGS_UPDATED_EVENT, handleSettingsRefresh);
    window.addEventListener(MODEL_PRESETS_UPDATED_EVENT, handlePresetsRefresh);
    return () => {
      window.removeEventListener(SETTINGS_UPDATED_EVENT, handleSettingsRefresh);
      window.removeEventListener(MODEL_PRESETS_UPDATED_EVENT, handlePresetsRefresh);
    };
  }, [syncPresetsFromConfig]);

  useEffect(() => {
    if (!open) {
      resetPending();
      lastAutoQueryRef.current = '';
      dragRef.current = null;
      setPaperMap(new Map());
      setTurns([]);
      inspectedFullTextRef.current.clear();
      catalogRef.current = null;
      setBusyPhase('idle');
      return;
    }
    void syncPresetsFromConfig();
    window.requestAnimationFrame(() => inputRef.current?.focus());
    const clean = initialQuery.trim();
    if (!clean) {
      resetPending();
      inspectedFullTextRef.current.clear();
      catalogRef.current = null;
      setTurns([]);
      setError('');
      setMissingConfig(false);
      setPos(null);
      return;
    }
    if (lastAutoQueryRef.current === clean) {
      return;
    }
    lastAutoQueryRef.current = clean;
    resetPending();
    inspectedFullTextRef.current.clear();
    catalogRef.current = null;
    setTurns([]);
    setPos(null);
    void runHeyQuery(clean, []);
  }, [initialQuery, open, resetPending, runHeyQuery, syncPresetsFromConfig]);

  useEffect(() => {
    if (!open || busyPhase !== 'idle') return;
    const preset = availablePresets.find(item => item.id === selectedPresetId);
    if (!preset || preset.apiMode !== 'local_cli' || !loadSettings().prewarmReaderCli) return;
    const timer = window.setTimeout(() => void prewarmReaderCli(preset, 'low'), 400);
    return () => window.clearTimeout(timer);
  }, [availablePresets, busyPhase, open, selectedPresetId]);

  if (!open) {
    return null;
  }

  const modalNode = (
    <div
      ref={cardRef}
      data-library-hey
      role="dialog"
      aria-label={l('Buddy 找文', 'Find papers with Buddy')}
      onPointerDown={handleCardPointerDown}
      style={
        pos
          ? { left: pos.x, top: pos.y }
          : { left: 'max(16px, calc(50vw - 270px))', top: 76 }
      }
      className="pq-popover-in fixed z-[10000] flex max-h-[min(560px,calc(100vh-110px))] w-[min(540px,calc(100vw-32px))] flex-col overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[var(--pq-border-subtle)] bg-[var(--pq-sidebar)] px-3 select-none">
        <div className="flex min-w-0 items-center gap-2 text-pq-base font-medium text-[var(--pq-text)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.9} />
          <span>{l('Buddy 找文', 'Find papers with Buddy')}</span>
          <ModelPresetPicker
            l={l}
            presets={availablePresets}
            selectedPresetId={selectedPresetId}
            onChange={handleSelectModelPreset}
            title={l('选择 hey 模型', 'Select hey Model')}
            ghost
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
          aria-label={l('关闭', 'Close')}
        >
          <X className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </div>

      <div
        ref={scrollRef}
        data-hey-scroll="true"
        className="min-h-[64px] flex-1 space-y-3 overflow-y-auto px-3.5 py-3 select-text"
      >
        {!turns.length && !error && (
          <div className="space-y-2">
            <p className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('输入主题、作者或实验线索，先在本机查找。按 Enter 请 Buddy 筛选候选论文。',
                'Try a topic, author or experiment. Type to search locally, or press Enter to ask Buddy.')}
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                l('找比较不同检索方法的论文', 'Compare retrieval methods'),
                l('哪篇做了消融实验？', 'Which paper ran an ablation?'),
              ].map(example => (
                <button type="button" key={example} data-hey-example
                  onClick={() => { setInput(example); inputRef.current?.focus(); }}
                  className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-2 py-1 text-pq-sm text-[var(--pq-text)] hover:bg-[var(--pq-accent-bg)] hover:text-[var(--pq-accent)]">
                  {example}
                </button>
              ))}
            </div>
          </div>
        )}
        {turns.map((turn) => {
          if (turn.role === 'user') {
            return (
              <div key={turn.id} className="flex justify-end">
                <div className="max-w-[85%] rounded-[var(--pq-radius-md)] bg-[var(--pq-surface-2)] px-2.5 py-1.5 text-pq-base leading-[1.45] text-[var(--pq-text)]">
                  {turn.content}
                </div>
              </div>
            );
          }

          const matches = (turn.matchedPaperIds ?? [])
            .map((id) => paperMap.get(id))
            .filter((p): p is LiteraturePaper => Boolean(p));

          return (
            <div key={turn.id} className="space-y-2 text-pq-base leading-[1.55] text-[var(--pq-text)]">
              {turn.candidateCount != null && turn.libraryCount != null && (
                <div className="text-pq-xs text-[var(--pq-text-muted)]">
                  {turn.candidateCount === 0 ? l('仅本机查找 · 未调用模型', 'Local lookup · no model request')
                    : l('本机筛选 ' + turn.libraryCount + ' 篇 · 提交 ' + turn.candidateCount + ' 篇候选',
                    turn.libraryCount + ' screened locally · ' + turn.candidateCount + ' sent for review')}
                  {!!turn.checkedCount && l(' · 核查 ' + turn.checkedCount + ' 篇 PDF（共 2 次请求）',
                    ' · ' + turn.checkedCount + ' PDF(s) checked (2 requests)')}
                </div>
              )}
              <div>{turn.content}</div>
              {turn.followUpQuestion ? (
                <div className="border-l-2 border-[var(--pq-accent-border)] pl-2.5 text-pq-base text-[var(--pq-text-muted)]">
                  {turn.followUpQuestion}
                </div>
              ) : null}
              {matches.length > 0 ? (
                <div className="space-y-1.5 pt-0.5">
                  {matches.map((paper) => {
                    const ranks = lookupVenueRankings(paper.publication, paper);
                    const reason = turn.reasons?.[paper.id];
                    return (
                      <div
                        key={paper.id}
                        className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-2.5"
                      >
                        <div className="text-pq-base font-semibold leading-[1.38] text-[var(--pq-text)]">
                          {paper.title}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-pq-xs text-[var(--pq-text-muted)]">
                          <VenueBadges compact ranks={ranks} journal={lookupJournalRank(journalIndex, paper.publication, ranks)} />
                          {paper.publication && <span>{displayVenueName(ranks.shortName, locale)}</span>}
                          {paper.year ? <span className="tabular-nums">{paper.year}</span> : null}
                        </div>
                        {reason ? (
                          <div className="mt-1 text-pq-sm text-[var(--pq-text-muted)]">
                            {reason}
                          </div>
                        ) : null}
                        <div className="mt-2 flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              onLocatePaper(paper);
                            }}
                            className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-xs font-medium text-[var(--pq-text)] hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)]"
                          >
                            <LocateFixed className="h-3 w-3" />
                            {l('定位', 'Locate')}
                          </button>
                          {paperPdfPath(paper, libraryStorageDir) && <button
                            type="button"
                            onClick={() => {
                              onOpenPaper(paper);
                              onClose();
                            }}
                            className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2 text-pq-xs font-medium text-[var(--pq-accent-text)] hover:opacity-90"
                          >
                            <BookOpenText className="h-3 w-3" />
                            {l('打开阅读', 'Open')}
                          </button>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          );
        })}

        {busyPhase !== 'idle' ? (
          <div className="flex items-center gap-2 py-1 text-pq-base" role="status">
            <span className="pq-status-dot shrink-0" />
            <span className="pq-shimmer-text">
              {busyPhase === 'reading-pdf'
                ? l(`正在核查 ${readingCount} 篇候选 PDF… ${elapsedSec}s`, `Checking ${readingCount} candidate PDF(s)… ${elapsedSec}s`)
                : l(`正在检索文库… ${elapsedSec}s`, `Searching library… ${elapsedSec}s`)}
            </span>
            <button type="button" data-hey-stop onClick={() => {
              resetPending();
              setBusyPhase('idle');
              const last = turns[turns.length - 1];
              if (last?.role === 'user') { setInput(last.content); setTurns(turns.slice(0, -1)); }
              window.requestAnimationFrame(() => inputRef.current?.focus());
            }} className="ml-auto text-pq-sm text-[var(--pq-accent)] hover:underline">
              {l('停止', 'Stop')}
            </button>
          </div>
        ) : null}

        {missingConfig ? (
          <div className="flex items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-3 py-2 text-pq-sm text-[var(--pq-text-muted)]">
            <span>{l('请先配置 AI 模型。', 'Configure an AI model first.')}</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                emitOpenPreferences('models');
              }}
              className="text-[var(--pq-accent)] hover:underline"
            >
              {l('去设置', 'Settings')}
            </button>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] px-2.5 py-2 text-pq-sm text-[var(--pq-error)]">
            {error}
          </div>
        ) : null}
      </div>

      <HeySearchComposer inputRef={inputRef} value={input} onChange={setInput}
        busy={busyPhase !== 'idle'} followUp={turns.length > 0}
        match={matchLocal}
        onChoose={paper => {
          setInput('');
          if (paperPdfPath(paper, libraryStorageDir)) onOpenPaper(paper);
          else onLocatePaper(paper);
          onClose();
        }}
        onSend={() => { if (busyPhase === 'idle') void runHeyQuery(input, turns); }} />
    </div>
  );

  return typeof document === 'undefined' ? null : createPortal(modalNode, document.body);
}
