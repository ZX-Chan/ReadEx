import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpenText, LocateFixed, Sparkles, X } from 'lucide-react';
import { emitOpenPreferences } from '../../../app/appEvents';
import { ModelPresetPicker } from '../../../components/ModelPresetPicker';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { loadPdfBinary } from '../../../services/desktop';
import { listLibraryPapers } from '../../../services/library';
import { askDocumentOpenAICompatible } from '../../../services/qa';
import { readReaderConfigFile, writeReaderConfigFile } from '../../../services/readerConfig';
import { extractPdfTextByPdfJs } from '../../../services/summarySource';
import type { LiteraturePaper } from '../../../types/library';
import type { QaModelPreset, ReaderConfigFile, ReaderSecrets, ReaderSettings } from '../../../types/reader';
import { ccfBadgeClassName, formatVenueShortName, lookupCcfRank } from '../../../utils/ccfRank';
import { cn } from '../../../utils/cn';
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
): string {
  const customMap = loadCustomFieldValues();
  return papers
    .map((p) => {
      const parts: string[] = [p.id, p.title];
      if (p.translatedTitle) parts.push(`zh:${p.translatedTitle}`);
      const authorStr = (p.authors ?? [])
        .slice(0, 2)
        .map((a) => a.name)
        .join(', ');
      if (authorStr) parts.push(`by:${authorStr}`);
      if (p.year) parts.push(String(p.year));
      if (p.publication) parts.push(p.publication.slice(0, 32));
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
      return parts.join(' | ');
    })
    .join('\n');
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

function buildHeySystemPrompt(locale: 'zh-CN' | 'en-US', customPrompt?: string): string {
  const langRule = locale === 'en-US' ? 'Respond in English inside JSON fields.' : 'JSON 里的说明文字用简洁自然的简体中文。';
  const customBlock = customPrompt?.trim()
    ? `\n\nAdditional user instructions (keep the exact JSON schema above):\n${customPrompt.trim()}`
    : '';
  return [
    'You are ReadEx Buddy running inside the Library spotlight search (/hey).',
    'You autonomously decide what context to inspect from the user’s local paper library to find papers or answer their question.',
    langRule,
    'Return ONLY a single JSON object (no markdown commentary outside JSON) with this exact schema:',
    '{',
    '  "status": "found" | "need_more_info" | "not_found",',
    '  "answer": "1-2 concise sentences summarizing the result",',
    '  "matchedPaperIds": ["exact paper id from catalog"],',
    '  "reasons": { "paperId": "why it matches in <= 24 words" },',
    '  "needFullTextPaperIds": ["up to 4 candidate paper ids whose PDF body text you want to read next if metadata/abstract is insufficient"],',
    '  "followUpQuestion": "if not confident yet and full text was already checked (or no plausible candidates), ask 1 crisp clarifying question"',
    '}',
    'Rules:',
    '- Only use paper IDs that exist verbatim in the provided catalog. Never invent papers or IDs.',
    '- If the user asks about a detail likely buried inside a paper (datasets, equations, ablation, specific terms) and you have 1-4 plausible candidates not yet in FULL_TEXT_CONTEXT, put them in needFullTextPaperIds and leave matchedPaperIds empty so the host fetches their PDF text automatically.',
    '- If you can answer confidently from the catalog (or FULL_TEXT_CONTEXT), set status="found" and fill matchedPaperIds + reasons.',
    '- If truly unclear, ask one short targeted followUpQuestion so the user can narrow it down right here.',
  ].join('\n') + customBlock;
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
  const catalogRef = useRef<{ papers: LiteraturePaper[]; json: string; validIds: Set<string> } | null>(null);
  const selectedPresetIdRef = useRef('');
  const sessionNonceRef = useRef(0);
  const lastAutoQueryRef = useRef('');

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
      if (event.key === 'Escape') {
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
      if (!trimmed) return;

      const nonce = sessionNonceRef.current;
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

        if (!catalogRef.current) {
          const allPapers = await listLibraryPapers({ limit: 5000, sortBy: 'updatedAt', sortDirection: 'desc' });
          if (sessionNonceRef.current !== nonce) return;
          const map = new Map(allPapers.map((p) => [p.id, p]));
          setPaperMap(map);
          catalogRef.current = {
            papers: allPapers,
            json: buildCompactCatalog(allPapers, settings.libraryCustomColumns),
            validIds: new Set(allPapers.map((p) => p.id)),
          };
        }

        const catalog = catalogRef.current;
        const conversationText = nextTurns
          .map((t) => `${t.role === 'user' ? 'User' : 'Buddy'}: ${t.content}${t.followUpQuestion ? ` (${t.followUpQuestion})` : ''}`)
          .join('\n');

        const callModel = async (extraFullText: string) => {
          const contextDoc = [
            `LIBRARY_CATALOG (${catalog.papers.length} papers, format: id | title | ...):\n${catalog.json}`,
            extraFullText ? `\nFULL_TEXT_CONTEXT:\n${extraFullText}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          let timeoutId = 0;
          const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutId = window.setTimeout(() => {
              reject(
                new Error(
                  l(
                    `模型响应超时（45s），可在「设置 → AI 模型 → /hey 检索」换更快的非思考模型。`,
                    'Timed out after 45s. Try a faster model in Settings → AI Models → /hey Search.',
                  ),
                ),
              );
            }, 45_000);
          });

          try {
            const raw = await Promise.race([
              askDocumentOpenAICompatible({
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
                    content: `${buildHeySystemPrompt(locale, loadSettings().buddyPrompts?.heySpotlight?.trim() || (locale === 'en-US' ? DEFAULT_HEY_SPOTLIGHT_PROMPT_EN : DEFAULT_HEY_SPOTLIGHT_PROMPT_ZH))}\n\nConversation:\n${conversationText}\n\nRespond ONLY with the JSON object.`,
                    createdAt: Date.now(),
                  },
                ],
              }),
              timeoutPromise,
            ]);
            return parseHeyDecision(raw, catalog.validIds);
          } finally {
            window.clearTimeout(timeoutId);
          }
        };

        const buildFullTextBundle = () => {
          const chunks: string[] = [];
          for (const [paperId, text] of inspectedFullTextRef.current.entries()) {
            const paper = catalog.papers.find((p) => p.id === paperId);
            if (!paper) continue;
            chunks.push(`[PAPER ${paperId}] ${paper.title}\n${text}`);
          }
          return chunks.join('\n\n---\n\n');
        };

        let decision = await callModel(buildFullTextBundle());
        if (sessionNonceRef.current !== nonce) return;

        // Autonomous second turn: Buddy requested PDF full-text of specific candidates.
        const toFetch = decision.needFullTextPaperIds.filter(
          (id) => !inspectedFullTextRef.current.has(id),
        );
        if (decision.matchedPaperIds.length === 0 && toFetch.length > 0) {
          setBusyPhase('reading-pdf');
          setReadingCount(toFetch.length);
          let loadedAny = false;
          for (const paperId of toFetch) {
            if (sessionNonceRef.current !== nonce) return;
            const paper = catalog.papers.find((p) => p.id === paperId);
            const path = paper ? paperPdfPath(paper, libraryStorageDir) : null;
            if (!path) continue;
            try {
              const bytes = await loadPdfBinary({ kind: 'local-path', path });
              if (bytes) {
                const text = await extractPdfTextByPdfJs(bytes);
                if (text.trim()) {
                  inspectedFullTextRef.current.set(paperId, text.replace(/\s+/g, ' ').slice(0, 5500));
                  loadedAny = true;
                }
              }
            } catch {
              // Skip unreadable PDF silently
            }
          }
          if (loadedAny && sessionNonceRef.current === nonce) {
            setBusyPhase('scanning');
            decision = await callModel(buildFullTextBundle());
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
          setBusyPhase('idle');
          window.requestAnimationFrame(() => inputRef.current?.focus());
        }
      }
    },
    [l, libraryStorageDir, locale],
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
      lastAutoQueryRef.current = '';
      return;
    }
    void syncPresetsFromConfig();
    window.requestAnimationFrame(() => inputRef.current?.focus());
    const clean = initialQuery.trim();
    if (!clean) {
      sessionNonceRef.current += 1;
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
    sessionNonceRef.current += 1;
    inspectedFullTextRef.current.clear();
    catalogRef.current = null;
    setTurns([]);
    setPos(null);
    void runHeyQuery(clean, []);
  }, [initialQuery, open, runHeyQuery, syncPresetsFromConfig]);

  if (!open) {
    return null;
  }

  const modalNode = (
    <div
      ref={cardRef}
      onPointerDown={handleCardPointerDown}
      style={
        pos
          ? { left: pos.x, top: pos.y }
          : { left: '50%', top: 76, transform: 'translateX(-50%)' }
      }
      className="pq-popover-in fixed z-[10000] flex max-h-[min(560px,calc(100vh-110px))] w-[min(540px,calc(100vw-32px))] flex-col overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-dialog)]"
    >
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-[var(--pq-border-subtle)] bg-[var(--pq-sidebar)] px-3 select-none">
        <div className="flex min-w-0 items-center gap-2 text-pq-base font-medium text-[var(--pq-text)]">
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.9} />
          <span>Buddy</span>
          <ModelPresetPicker
            l={l}
            presets={availablePresets}
            selectedPresetId={selectedPresetId}
            onChange={handleSelectModelPreset}
            title={l('选择 /hey 模型', 'Select /hey Model')}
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
        className="min-h-[84px] flex-1 space-y-3 overflow-y-auto px-3.5 py-3 select-text"
      >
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
              <div>{turn.content}</div>
              {turn.followUpQuestion ? (
                <div className="border-l-2 border-[var(--pq-accent-border)] pl-2.5 text-pq-base text-[var(--pq-text-muted)]">
                  {turn.followUpQuestion}
                </div>
              ) : null}
              {matches.length > 0 ? (
                <div className="space-y-1.5 pt-0.5">
                  {matches.map((paper) => {
                    const ccf = lookupCcfRank(paper.publication);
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
                          {ccf ? (
                            <span
                              className={cn(
                                'inline-flex h-4 items-center rounded-[var(--pq-radius-sm)] border px-1 text-pq-xs font-semibold',
                                ccfBadgeClassName(ccf.tier),
                              )}
                            >
                              {ccf.tier}
                              {ccf.coreRank === 'A*' ? '*' : ''}
                            </span>
                          ) : null}
                          {paper.publication ? (
                            <span>{formatVenueShortName(paper.publication, ccf)}</span>
                          ) : null}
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
                          <button
                            type="button"
                            onClick={() => {
                              onOpenPaper(paper);
                              onClose();
                            }}
                            className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2 text-pq-xs font-medium text-[var(--pq-accent-text)] hover:opacity-90"
                          >
                            <BookOpenText className="h-3 w-3" />
                            {l('打开阅读', 'Open')}
                          </button>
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
          <div className="inline-flex items-center gap-2 py-1 text-pq-base">
            <span className="pq-status-dot shrink-0" />
            <span className="pq-shimmer-text">
              {busyPhase === 'reading-pdf'
                ? l(`正在核查 ${readingCount} 篇候选 PDF… ${elapsedSec}s`, `Checking ${readingCount} candidate PDF(s)… ${elapsedSec}s`)
                : l(`正在检索文库… ${elapsedSec}s`, `Searching library… ${elapsedSec}s`)}
            </span>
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

      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (busyPhase === 'idle' && input.trim()) {
            void runHeyQuery(input, turns);
          }
        }}
        className="shrink-0 border-t border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-3 py-2"
      >
        <input
          ref={inputRef}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          disabled={busyPhase !== 'idle'}
          placeholder={
            turns.length === 0
              ? l('问 Buddy 找哪篇论文，Enter 发送…', 'Ask Buddy to find a paper…')
              : l('继续补充线索，Enter 发送…', 'Add a clue, press Enter…')
          }
          className="h-8 w-full rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2.5 text-pq-base text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)] focus:border-[var(--pq-accent)] disabled:opacity-60"
        />
      </form>
    </div>
  );

  return typeof document === 'undefined' ? null : createPortal(modalNode, document.body);
}
