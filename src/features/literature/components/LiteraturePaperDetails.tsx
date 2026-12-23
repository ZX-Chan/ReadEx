import clsx from 'clsx';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BookOpenText,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  Languages,
  Loader2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../../i18n/uiLanguage';
import { useWheelScrollDelegate } from '../../../hooks/useWheelScrollDelegate';
import type {
  LiteraturePaper,
  LiteraturePaperTaskKind,
  LiteraturePaperTaskState,
  LiteratureTag,
  UpdatePaperRequest,
} from '../../../types/library';
import type { PdfReadingHeatmap } from '../../../types/reader';
import {
  loadPaperHistory,
  PAPER_READING_HEATMAP_UPDATED_EVENT,
} from '../../../utils/paperHistory';
import {
  isPaperPipelineActionDisabled,
  isPaperPipelineBusy,
} from '../../reader/paperTaskState';
import {
  paperAuthors,
  paperPdfPath,
} from '../literatureUi';
import { openExternalUrl } from '../../../services/desktop';
import { ccfBadgeClassName, formatCcfTooltip, formatVenueShortName, lookupCcfRank } from '../../../utils/ccfRank';
import { buildTagHueMap, tagBadgeStyle } from '../../../utils/tagColors';
import { CustomFieldsSection } from './CustomFieldsSection';
import type { CustomLibraryColumn } from '../../../types/reader';
import type { LiteraturePaperListStatus, TitleDisplayMode } from './LiteraturePaperList';

interface LiteraturePaperDetailsProps {
  selectedPaper: LiteraturePaper | null;
  allTags?: LiteratureTag[];
  customColumns?: CustomLibraryColumn[];
  paperStatus?: LiteraturePaperListStatus | null;
  saving: boolean;
  titleDisplayMode?: TitleDisplayMode;
  showTranslatedTitles?: boolean;
  onTranslateTitle?: (title: string) => Promise<string>;
  onOpenPaper: (paper: LiteraturePaper) => void;
  onSavePaper: (request: UpdatePaperRequest) => void;
  actionState?: LiteraturePaperTaskState | null;
  onRunMineruParse?: (paper: LiteraturePaper) => void;
  onTranslatePaper?: (paper: LiteraturePaper) => void;
  onGenerateSummary?: (paper: LiteraturePaper) => void;
  onClose?: () => void;
}

interface PaperEditDraft {
  title: string;
  translatedTitle: string;
  authors: string;
  year: string;
  publication: string;
  doi: string;
  url: string;
  abstractText: string;
  keywords: string;
  tags: string;
  userNote: string;
  citation: string;
}

type OverviewSectionKey =
  | 'overview'
  | 'background'
  | 'problem'
  | 'approach'
  | 'experiment'
  | 'findings'
  | 'conclusion'
  | 'limitations'
  | 'takeaways'
  | 'keywords';

interface ParsedOverviewSection {
  key: OverviewSectionKey;
  title: string;
  content: string;
}

function resolveOverviewSectionKey(title: string): OverviewSectionKey {
  const normalized = title
    .trim()
    .toLocaleLowerCase()
    .replace(/[：:]/g, '');

  if (/keyword|keywords/.test(normalized)) return 'keywords';
  if (/finding|result/.test(normalized)) return 'findings';
  if (/takeaway|insight|contribution/.test(normalized)) return 'takeaways';
  if (/limitation|weakness|constraint/.test(normalized)) return 'limitations';
  if (/conclusion|summary/.test(normalized)) return 'conclusion';
  if (/experiment|validation|evaluation|setup/.test(normalized)) return 'experiment';
  if (/approach|method|model|framework/.test(normalized)) return 'approach';
  if (/problem|question/.test(normalized)) return 'problem';
  if (/background|motivation/.test(normalized)) return 'background';
  return 'overview';
}

function parseOverviewSections(value: string): ParsedOverviewSection[] {
  const normalized = value.replace(/\r\n?/g, '\n').trim();

  if (!normalized) {
    return [];
  }

  const sections: ParsedOverviewSection[] = [];
  let currentTitle = 'Overview';
  let currentKey: OverviewSectionKey = 'overview';
  let currentLines: string[] = [];

  const flush = () => {
    const content = currentLines.join('\n').trim();

    if (!content) {
      currentLines = [];
      return;
    }

    const existingSection = sections.find((section) => section.key === currentKey);

    if (existingSection) {
      existingSection.content = `${existingSection.content}\n${content}`.trim();
    } else {
      sections.push({
        key: currentKey,
        title: currentTitle,
        content,
      });
    }

    currentLines = [];
  };

  for (const line of normalized.split('\n')) {
    const heading = line.match(/^#{1,4}\s+(.+?)\s*$/);

    if (heading) {
      flush();
      currentTitle = heading[1].trim();
      currentKey = resolveOverviewSectionKey(currentTitle);
      continue;
    }

    currentLines.push(line);
  }

  flush();

  return sections.length > 0
    ? sections
    : [
        {
          key: 'overview',
          title: 'Overview',
          content: normalized,
        },
      ];
}

function overviewSectionLabel(
  key: OverviewSectionKey,
  fallbackTitle: string,
  l: <T>(zh: T, en: T) => T,
): string {
  const labels: Record<OverviewSectionKey, string> = {
    overview: l('概览', 'Overview'),
    background: l('背景', 'Background'),
    problem: l('问题', 'Problem'),
    approach: l('方法', 'Approach'),
    experiment: l('实验', 'Experiments'),
    findings: l('发现', 'Findings'),
    conclusion: l('结论', 'Conclusion'),
    limitations: l('局限', 'Limitations'),
    takeaways: l('要点', 'Takeaways'),
    keywords: l('关键词', 'Keywords'),
  };

  return labels[key] || fallbackTitle;
}

function splitOverviewListItems(content: string, key: OverviewSectionKey): string[] {
  const normalized = content.replace(/\r\n?/g, '\n').trim();

  if (!normalized) {
    return [];
  }

  if (key === 'keywords') {
    return normalized
      .split(/[,;\n]/)
      .map((item) => item.replace(/^[-*\s]*/, '').trim())
      .filter(Boolean);
  }

  return normalized
    .split(/\n+/)
    .map((item) => item.replace(/^(\d+[.)]\s*|[-*\s]*)/, '').trim())
    .filter(Boolean);
}

function latestReadingHeatmapForPaper(paperId: string | null | undefined): PdfReadingHeatmap | null {
  if (!paperId) {
    return null;
  }

  const history = loadPaperHistory(`native-library:${paperId}`);

  return Object.values(history?.pdfReadingHeatmaps ?? {})
    .filter((heatmap) => heatmap.totalMs > 0)
    .sort((left, right) => right.updatedAt - left.updatedAt)[0] ?? null;
}

function buildBibtexCitation(paper: LiteraturePaper): string {
  if (paper.citation?.trim()) {
    return paper.citation.trim();
  }
  const firstAuthor = paper.authors[0]?.name?.split(/\s+/).pop()?.replace(/[^a-zA-Z0-9]/g, '') || 'paper';
  const year = paper.year?.trim() || 'nd';
  const key = `${firstAuthor.toLowerCase()}${year}`;
  const authors = paper.authors.map((a) => a.name).join(' and ') || 'Unknown';
  const lines = [
    `@article{${key},`,
    `  title = {${paper.title}},`,
    `  author = {${authors}},`,
  ];
  if (paper.publication?.trim()) {
    lines.push(`  journal = {${paper.publication.trim()}},`);
  }
  if (paper.year?.trim()) {
    lines.push(`  year = {${paper.year.trim()}},`);
  }
  if (paper.doi?.trim()) {
    lines.push(`  doi = {${paper.doi.trim()}},`);
  }
  lines.push('}');
  return lines.join('\n');
}

function draftFromPaper(paper: LiteraturePaper | null): PaperEditDraft {
  return {
    title: paper?.title ?? '',
    translatedTitle: paper?.translatedTitle ?? '',
    authors: paper?.authors.map((author) => author.name).join(', ') ?? '',
    year: paper?.year ?? '',
    publication: paper?.publication ?? '',
    doi: paper?.doi ?? '',
    url: paper?.url ?? '',
    abstractText: paper?.abstractText ?? '',
    keywords: paper?.keywords.join(', ') ?? '',
    tags: paper?.tags.map((tag) => tag.name).join(', ') ?? '',
    userNote: paper?.userNote ?? '',
    citation: paper?.citation ?? '',
  };
}

function splitList(value: string): string[] {
  return value
    .split(/[;,，；]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function inputValue(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function FieldLabel({ children }: { children: string }) {
  return (
    <div className="mb-1 text-[11px] font-medium text-[var(--pq-text-faint)]">
      {children}
    </div>
  );
}

function TextInput({
  value,
  placeholder,
  onChange,
}: {
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <input
      value={value}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="h-9 w-full rounded-[10px] bg-[var(--pq-surface-1)] px-3 text-[13px] text-[var(--pq-text)] outline-none ring-1 ring-[var(--pq-border)] transition-all duration-[180ms] placeholder:text-[var(--pq-text-faint)] focus:ring-[var(--pq-accent)]"
    />
  );
}

function TextArea({
  value,
  rows = 3,
  placeholder,
  onChange,
}: {
  value: string;
  rows?: number;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <textarea
      value={value}
      rows={rows}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      className="w-full resize-none rounded-[10px] bg-[var(--pq-surface-1)] px-3 py-2 text-[13px] leading-5 text-[var(--pq-text)] outline-none ring-1 ring-[var(--pq-border)] transition-all duration-[180ms] placeholder:text-[var(--pq-text-faint)] focus:ring-[var(--pq-accent)]"
    />
  );
}

function PipelineModuleTile({
  label,
  statusText,
  icon,
  completed,
  running,
  progressRatio,
  disabled,
  dataTour,
  onClick,
}: {
  label: string;
  statusText: string;
  icon: ReactNode;
  completed: boolean;
  running: boolean;
  progressRatio: number | null;
  disabled?: boolean;
  dataTour?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-tour={dataTour}
      onClick={onClick}
      disabled={disabled}
      className={clsx(
        'group relative flex min-w-0 flex-col items-start overflow-hidden rounded-[12px] p-2.5 text-left transition-all duration-[180ms] ease-[cubic-bezier(0.2,0.8,0.2,1)] disabled:cursor-default disabled:opacity-55',
        completed
          ? 'bg-[var(--pq-accent-soft)] hover:bg-[var(--pq-accent-bg-hover)]'
          : running
            ? 'bg-[var(--pq-accent-soft)] ring-1 ring-[var(--pq-accent-ring)]'
            : 'bg-[var(--pq-surface-2)] hover:bg-[var(--pq-hover)]',
      )}
    >
      <span
        className={clsx(
          'flex h-7 w-7 items-center justify-center rounded-[9px] transition-all duration-[180ms]',
          completed || running
            ? 'bg-[var(--pq-surface-1)] text-[var(--pq-accent)] shadow-[var(--pq-shadow-sm)]'
            : 'bg-[var(--pq-surface-1)]/85 text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-sm)] group-hover:text-[var(--pq-accent)]',
        )}
      >
        {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.1} /> : icon}
      </span>

      <span className="mt-2.5 block w-full truncate text-[12px] font-semibold text-[var(--pq-text)]">
        {label}
      </span>
      <span
        className={clsx(
          'mt-0.5 block w-full truncate text-[11px] font-medium',
          completed || running ? 'text-[var(--pq-accent)]' : 'text-[var(--pq-text-faint)]',
        )}
      >
        {statusText}
      </span>

      {running ? (
        <span className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-black/[0.06] dark:bg-white/[0.08]">
          <span
            className={clsx(
              'block h-full rounded-full bg-[var(--pq-accent)] transition-all duration-300',
              progressRatio === null && 'animate-pulse',
            )}
            style={{ width: `${progressRatio ?? 55}%` }}
          />
        </span>
      ) : null}
    </button>
  );
}

export default function LiteraturePaperDetails({
  selectedPaper,
  allTags = [],
  customColumns = [],
  paperStatus = null,
  saving,
  titleDisplayMode,
  showTranslatedTitles = false,
  onTranslateTitle,
  onOpenPaper,
  onSavePaper,
  actionState,
  onRunMineruParse,
  onTranslatePaper,
  onGenerateSummary,
  onClose,
}: LiteraturePaperDetailsProps) {
  const l = useLocaleText();
  const locale = useAppLocale();
  const rootRef = useRef<HTMLElement | null>(null);
  const handleWheelCapture = useWheelScrollDelegate({ rootRef });
  const [editing, setEditing] = useState(false);
  const [tagPopoverOpen, setTagPopoverOpen] = useState(false);
  const [newTagInput, setNewTagInput] = useState('');
  const tagPopoverRef = useRef<HTMLDivElement | null>(null);
  const [translatingTitle, setTranslatingTitle] = useState(false);

  const tagHueMap = useMemo(() => {
    const names = [
      ...allTags.map((tag) => tag.name),
      ...(selectedPaper?.tags ?? []).map((tag) => tag.name),
    ];
    return buildTagHueMap(names);
  }, [allTags, selectedPaper?.tags]);

  useEffect(() => {
    setTagPopoverOpen(false);
    setNewTagInput('');
  }, [selectedPaper?.id]);

  useEffect(() => {
    if (!tagPopoverOpen) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && tagPopoverRef.current?.contains(event.target)) return;
      setTagPopoverOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTagPopoverOpen(false);
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [tagPopoverOpen]);

  const handleAddTag = (rawName: string) => {
    if (!selectedPaper) return;
    const name = rawName.trim();
    if (!name) return;
    const currentNames = (selectedPaper.tags ?? []).map((tag) => tag.name);
    if (currentNames.some((item) => item.toLowerCase() === name.toLowerCase())) {
      setNewTagInput('');
      return;
    }
    onSavePaper({
      paperId: selectedPaper.id,
      tags: [...currentNames, name],
    });
    setNewTagInput('');
  };
  const [titleError, setTitleError] = useState('');
  const [copiedCitation, setCopiedCitation] = useState(false);
  const [quickNote, setQuickNote] = useState(selectedPaper?.userNote ?? '');
  const [noteSaveState, setNoteSaveState] = useState<'idle' | 'saving' | 'saved'>('saved');
  const titleRequest = useRef(0);
  const quickNoteTimerRef = useRef<number | null>(null);
  const [draft, setDraft] = useState<PaperEditDraft>(() => draftFromPaper(selectedPaper));
  const [activeOverviewKey, setActiveOverviewKey] = useState<OverviewSectionKey>('overview');
  const [readingHeatmap, setReadingHeatmap] = useState<PdfReadingHeatmap | null>(() =>
    latestReadingHeatmapForPaper(selectedPaper?.id),
  );

  useEffect(() => {
    titleRequest.current += 1;
    setTranslatingTitle(false);
    setTitleError('');
    setEditing(false);
    setCopiedCitation(false);
    setDraft(draftFromPaper(selectedPaper));
    setQuickNote(selectedPaper?.userNote ?? '');
    setNoteSaveState('saved');
    setReadingHeatmap(latestReadingHeatmapForPaper(selectedPaper?.id));
    if (quickNoteTimerRef.current !== null) {
      window.clearTimeout(quickNoteTimerRef.current);
      quickNoteTimerRef.current = null;
    }
  }, [selectedPaper?.id]);

  useEffect(() => {
    const handleHeatmapUpdated = () => {
      setReadingHeatmap(latestReadingHeatmapForPaper(selectedPaper?.id));
    };

    window.addEventListener(PAPER_READING_HEATMAP_UPDATED_EVENT, handleHeatmapUpdated);
    return () => {
      window.removeEventListener(PAPER_READING_HEATMAP_UPDATED_EVENT, handleHeatmapUpdated);
    };
  }, [selectedPaper?.id]);

  useEffect(() => {
    return () => {
      if (quickNoteTimerRef.current !== null) {
        window.clearTimeout(quickNoteTimerRef.current);
      }
    };
  }, []);

  const patchDraft = (patch: Partial<PaperEditDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const persistQuickNote = (paperId: string, value: string) => {
    setNoteSaveState('saving');
    onSavePaper({
      paperId,
      userNote: inputValue(value),
    });
    window.setTimeout(() => setNoteSaveState('saved'), 280);
  };

  const handleQuickNoteChange = (nextValue: string) => {
    setQuickNote(nextValue);
    if (!selectedPaper) return;
    setNoteSaveState('saving');
    if (quickNoteTimerRef.current !== null) {
      window.clearTimeout(quickNoteTimerRef.current);
    }
    const targetPaperId = selectedPaper.id;
    quickNoteTimerRef.current = window.setTimeout(() => {
      quickNoteTimerRef.current = null;
      persistQuickNote(targetPaperId, nextValue);
    }, 650);
  };

  const handleQuickNoteBlur = () => {
    if (!selectedPaper) return;
    if (quickNoteTimerRef.current !== null) {
      window.clearTimeout(quickNoteTimerRef.current);
      quickNoteTimerRef.current = null;
      persistQuickNote(selectedPaper.id, quickNote);
    }
  };

  const handleSave = () => {
    if (!selectedPaper) {
      return;
    }

    onSavePaper({
      paperId: selectedPaper.id,
      title: draft.title.trim() || selectedPaper.title,
      translatedTitle: inputValue(draft.translatedTitle),
      authors: splitList(draft.authors),
      year: inputValue(draft.year),
      publication: inputValue(draft.publication),
      doi: inputValue(draft.doi),
      url: inputValue(draft.url),
      abstractText: inputValue(draft.abstractText),
      keywords: splitList(draft.keywords),
      tags: splitList(draft.tags),
      userNote: inputValue(draft.userNote),
      citation: inputValue(draft.citation),
    });
    setQuickNote(draft.userNote);
    setEditing(false);
  };

  const handleTranslateTitle = async () => {
    const title = draft.title.trim();
    if (!onTranslateTitle || !title) return;

    const request = ++titleRequest.current;
    setTranslatingTitle(true);
    setTitleError('');

    try {
      const translation = await onTranslateTitle(title);
      if (request === titleRequest.current) {
        setDraft((current) => current.title.trim() === title
          ? { ...current, translatedTitle: translation }
          : current);
      }
    } catch (error) {
      if (request === titleRequest.current) {
        setTitleError(error instanceof Error ? error.message : String(error));
      }
    } finally {
      if (request === titleRequest.current) setTranslatingTitle(false);
    }
  };

  const toggleEditing = () => {
    titleRequest.current += 1;
    setTranslatingTitle(false);
    setTitleError('');
    setDraft(draftFromPaper(selectedPaper));
    setEditing(!editing);
  };

  const handleToggleFavorite = () => {
    if (!selectedPaper) {
      return;
    }

    onSavePaper({
      paperId: selectedPaper.id,
      isFavorite: !selectedPaper.isFavorite,
    });
  };

  const handleCopyCitation = async () => {
    if (!selectedPaper) return;
    try {
      await navigator.clipboard.writeText(buildBibtexCitation(selectedPaper));
      setCopiedCitation(true);
      window.setTimeout(() => setCopiedCitation(false), 1600);
    } catch {
    }
  };

  const hasPdf = selectedPaper ? Boolean(paperPdfPath(selectedPaper)) : false;
  const activeTaskKind: LiteraturePaperTaskKind | null =
    actionState?.status === 'running' ? actionState.kind : null;
  const pipelineBusy = isPaperPipelineBusy(actionState);
  const progressRatio = useMemo(() => {
    if (!actionState || actionState.status !== 'running') return null;
    if (typeof actionState.total === 'number' && actionState.total > 0) {
      const completed = typeof actionState.completed === 'number' ? actionState.completed : 0;
      return Math.min(100, Math.max(8, Math.round((completed / actionState.total) * 100)));
    }
    return null;
  }, [actionState]);

  const aiSummary = selectedPaper?.aiSummary?.trim() ?? '';
  const overviewSections = useMemo(() => parseOverviewSections(aiSummary), [aiSummary]);
  const activeOverviewSection =
    overviewSections.find((section) => section.key === activeOverviewKey) ?? overviewSections[0];

  useEffect(() => {
    if (overviewSections.length === 0) {
      setActiveOverviewKey('overview');
      return;
    }

    if (!overviewSections.some((section) => section.key === activeOverviewKey)) {
      setActiveOverviewKey(overviewSections[0].key);
    }
  }, [activeOverviewKey, overviewSections]);

  const effectiveMode: TitleDisplayMode =
    titleDisplayMode ?? (showTranslatedTitles ? 'bilingual' : 'original');
  const translatedTitle = selectedPaper?.translatedTitle?.trim() || '';
  const primaryTitle = selectedPaper ? selectedPaper.title : '';
  const subtitleTitle =
    selectedPaper && translatedTitle && effectiveMode === 'bilingual'
      ? translatedTitle
      : '';

  const externalUrl = useMemo(() => {
    const doi = selectedPaper?.doi?.trim();
    if (doi) {
      const normalized = doi.replace(/^doi:\s*/i, '');
      return normalized.startsWith('http') ? normalized : `https://doi.org/${normalized}`;
    }
    const url = selectedPaper?.url?.trim();
    if (!url || !/^https?:\/\//i.test(url)) return '';
    if (/^https?:\/\/(?:api\.)?openalex\.org\/W\d+/i.test(url)) return '';
    return url;
  }, [selectedPaper?.doi, selectedPaper?.url]);

  const ccfMatch = useMemo(
    () => lookupCcfRank(selectedPaper?.publication),
    [selectedPaper?.publication],
  );
  const venueParts = [
    selectedPaper?.publication?.trim() || null,
    selectedPaper?.year?.trim() || null,
  ].filter(Boolean);

  const mineruDone = Boolean(paperStatus?.mineruParsed);
  const translationDone = Boolean(translatedTitle) || (actionState?.kind === 'translation' && actionState.status === 'success');
  const overviewDone = Boolean(aiSummary) || Boolean(paperStatus?.overviewGenerated);

  return (
    <aside
      ref={rootRef}
      onWheelCapture={handleWheelCapture}
      className="pq-floating-canvas flex h-full min-h-0 flex-col overflow-hidden"
    >
      <div
        data-wheel-scroll-target
        className="h-0 min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4 [scrollbar-gutter:stable]"
      >
        {selectedPaper ? (
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {ccfMatch ? (
                    <span
                      title={formatCcfTooltip(ccfMatch)}
                      className={clsx(
                        'inline-flex h-[22px] shrink-0 items-center justify-center rounded-[4px] border px-2 text-[12.5px] font-bold tabular-nums leading-none',
                        ccfBadgeClassName(ccfMatch.tier),
                      )}
                    >
                      CCF {ccfMatch.tier}{ccfMatch.coreRank ? <sup className="ml-[1px] text-[10px]">*</sup> : null}
                    </span>
                  ) : null}
                  {venueParts.length > 0 ? (
                    <span
                      title={ccfMatch?.fullName || selectedPaper.publication || undefined}
                      className="inline-flex max-w-full items-center truncate rounded-[4px] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 py-[2px] text-[12px] font-medium text-[var(--pq-text)]"
                    >
                      <span className="truncate">
                        {[formatVenueShortName(selectedPaper.publication, ccfMatch), selectedPaper.year?.trim() || null].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-[4px] bg-[var(--pq-surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--pq-text-faint)]">
                      {l('本地文献', 'Local Paper')}
                    </span>
                  )}
                </div>
                {onClose ? (
                  <button
                    type="button"
                    onClick={onClose}
                    className="pq-icon-button h-7 w-7 shrink-0"
                    title={l('收起检查器', 'Close Inspector')}
                    aria-label={l('收起检查器', 'Close Inspector')}
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.9} />
                  </button>
                ) : null}
              </div>

              <h2 className="mt-2.5 break-words text-[15.5px] font-bold leading-[1.38] tracking-tight text-[var(--pq-text)]">
                {primaryTitle}
              </h2>

              {subtitleTitle && subtitleTitle !== primaryTitle ? (
                <p className="mt-1.5 break-words text-[12.5px] leading-[1.5] text-[var(--pq-text-muted)]">
                  {subtitleTitle}
                </p>
              ) : null}

              <p
                className="mt-1.5 text-[12px] leading-5 text-[var(--pq-text-faint)]"
                title={paperAuthors(selectedPaper, locale)}
              >
                {paperAuthors(selectedPaper, locale)}
              </p>

              <div ref={tagPopoverRef} className="relative mt-2.5 flex flex-wrap items-center gap-1.5">
                {(selectedPaper.tags ?? []).map((tag) => (
                  <span
                    key={tag.id}
                    style={tagBadgeStyle(tagHueMap.get(tag.name.trim()) ?? 214)}
                    className="pq-tag-badge inline-flex max-w-full items-center gap-1 rounded-[5px] py-0.5 pl-2 pr-1 text-[11.5px] font-medium"
                  >
                    <span className="truncate">{tag.name}</span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        const nextTags = selectedPaper.tags
                          .filter((item) => item.id !== tag.id)
                          .map((item) => item.name);
                        onSavePaper({
                          paperId: selectedPaper.id,
                          tags: nextTags,
                        });
                      }}
                      title={l(`移除标签「${tag.name}」`, `Remove tag "${tag.name}"`)}
                      aria-label={l(`移除标签「${tag.name}」`, `Remove tag "${tag.name}"`)}
                      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] opacity-65 transition-opacity hover:opacity-100 disabled:opacity-40"
                    >
                      <X className="h-2.5 w-2.5" strokeWidth={2.4} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setTagPopoverOpen((open) => !open)}
                  title={l('添加标签', 'Add tag')}
                  aria-label={l('添加标签', 'Add tag')}
                  aria-expanded={tagPopoverOpen}
                  className="inline-flex h-[22px] items-center gap-0.5 rounded-[5px] border border-dashed border-[var(--pq-border-strong)] px-1.5 text-[11px] text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-accent)] hover:text-[var(--pq-accent)] disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" strokeWidth={2} />
                  {(selectedPaper.tags ?? []).length === 0 ? (
                    <span>{l('标签', 'Tag')}</span>
                  ) : null}
                </button>

                {tagPopoverOpen ? (
                  <div className="pq-popover-in absolute left-0 top-[calc(100%+4px)] z-40 w-60 rounded-[8px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-2 shadow-[var(--pq-shadow-dialog)]">
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        handleAddTag(newTagInput);
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        autoFocus
                        value={newTagInput}
                        onChange={(event) => setNewTagInput(event.target.value)}
                        placeholder={l('输入新标签或筛选...', 'New or filter tags...')}
                        className="pq-input h-7 min-w-0 flex-1 px-2 text-[12px]"
                      />
                      <button
                        type="submit"
                        disabled={!newTagInput.trim() || saving}
                        className="inline-flex h-7 shrink-0 items-center justify-center rounded-[5px] bg-[var(--pq-accent)] px-2 text-[11.5px] font-medium text-[var(--pq-accent-text)] transition-opacity hover:opacity-90 disabled:opacity-40"
                      >
                        {l('添加', 'Add')}
                      </button>
                    </form>
                    {(() => {
                      const existingLower = new Set((selectedPaper.tags ?? []).map((t) => t.name.trim().toLowerCase()));
                      const query = newTagInput.trim().toLowerCase();
                      const candidates = allTags.filter(
                        (tag) =>
                          !existingLower.has(tag.name.trim().toLowerCase()) &&
                          (!query || tag.name.toLowerCase().includes(query)),
                      );
                      if (candidates.length === 0) return null;
                      return (
                        <div className="mt-2 flex max-h-36 flex-wrap gap-1 overflow-y-auto border-t border-[var(--pq-border-subtle)] pt-2">
                          {candidates.map((tag) => {
                            const hue = tagHueMap.get(tag.name.trim()) ?? 214;
                            return (
                              <button
                                key={tag.id}
                                type="button"
                                disabled={saving}
                                onClick={() => handleAddTag(tag.name)}
                                className="inline-flex max-w-full items-center gap-1 rounded-[4px] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-[11px] text-[var(--pq-text)] transition-colors hover:border-[var(--pq-accent-border)] hover:bg-[var(--pq-accent-soft)] hover:text-[var(--pq-accent)] disabled:opacity-40"
                              >
                                <span
                                  aria-hidden="true"
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                  style={{ backgroundColor: `hsl(${hue}, 62%, 48%)` }}
                                />
                                <span className="truncate">{tag.name}</span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                ) : null}
              </div>

              <CustomFieldsSection paperId={selectedPaper.id} customColumns={customColumns} />

              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  disabled={!hasPdf}
                  onClick={() => onOpenPaper(selectedPaper)}
                  className="pq-hero-cta group w-full whitespace-nowrap px-4 text-[13px]"
                >
                  <BookOpenText className="h-4 w-4 shrink-0" strokeWidth={2} />
                  <span className="whitespace-nowrap">{l('打开阅读', 'Open Reader')}</span>
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
                    strokeWidth={2.2}
                  />
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    disabled={saving}
                    className={clsx(
                      'inline-flex h-8 flex-1 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors disabled:opacity-50',
                      selectedPaper.isFavorite
                        ? 'border-[var(--pq-warning)]/35 bg-[var(--pq-warning-bg)] text-[var(--pq-warning)]'
                        : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                    )}
                    title={selectedPaper.isFavorite ? l('取消收藏', 'Remove Favorite') : l('收藏', 'Favorite')}
                    aria-label={selectedPaper.isFavorite ? l('取消收藏', 'Remove Favorite') : l('收藏', 'Favorite')}
                  >
                    <Star
                      className="h-3.5 w-3.5"
                      fill={selectedPaper.isFavorite ? 'currentColor' : 'none'}
                      strokeWidth={1.9}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyCitation()}
                    className={clsx(
                      'inline-flex h-8 flex-1 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors',
                      copiedCitation
                        ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                        : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                    )}
                    title={copiedCitation ? l('已复制引用', 'Copied BibTeX') : l('复制引用', 'Copy BibTeX')}
                    aria-label={l('复制引用', 'Copy BibTeX')}
                  >
                    {copiedCitation ? (
                      <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
                    ) : (
                      <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />
                    )}
                  </button>

                  {externalUrl ? (
                    <button
                      type="button"
                      onClick={() => void openExternalUrl(externalUrl)}
                      className="inline-flex h-8 flex-1 items-center justify-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
                      title={externalUrl}
                      aria-label={l('打开外部链接', 'Open external link')}
                    >
                      <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={toggleEditing}
                    disabled={saving}
                    className={clsx(
                      'inline-flex h-8 flex-1 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors disabled:opacity-50',
                      editing
                        ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                        : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                    )}
                    title={editing ? l('取消编辑', 'Cancel') : l('编辑', 'Edit')}
                    aria-label={editing ? l('取消编辑', 'Cancel') : l('编辑', 'Edit')}
                  >
                    {editing ? <X className="h-3.5 w-3.5" strokeWidth={2} /> : <Pencil className="h-3.5 w-3.5" strokeWidth={1.9} />}
                  </button>
                </div>
              </div>
            </div>

            {editing ? (
              <div className="pq-soft-block space-y-3 p-3.5">
                <label className="block">
                  <FieldLabel>{l('标题', 'Title')}</FieldLabel>
                  <TextInput value={draft.title} onChange={(value) => patchDraft({ title: value })} />
                </label>

                <div>
                  <label className="block">
                    <FieldLabel>{l('译名', 'Translated Title')}</FieldLabel>
                    <TextInput
                      value={draft.translatedTitle}
                      onChange={(value) => patchDraft({ translatedTitle: value })}
                    />
                  </label>
                  {onTranslateTitle ? (
                    <button
                      type="button"
                      className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-full bg-[var(--pq-surface-1)] px-3 text-[11.5px] font-medium text-[var(--pq-accent)] shadow-[var(--pq-shadow-sm)] transition hover:bg-[var(--pq-accent-soft)] disabled:opacity-50"
                      disabled={saving || translatingTitle || !draft.title.trim()}
                      onClick={() => void handleTranslateTitle()}
                    >
                      <Languages className="h-3.5 w-3.5" strokeWidth={1.9} />
                      {translatingTitle ? l('正在翻译…', 'Translating…') : l('AI 翻译标题', 'Translate Title')}
                    </button>
                  ) : null}
                  {titleError ? <p role="alert" className="mt-1.5 break-words text-xs text-[var(--pq-error)]">{titleError}</p> : null}
                </div>

                <label className="block">
                  <FieldLabel>{l('作者', 'Authors')}</FieldLabel>
                  <TextInput
                    value={draft.authors}
                    placeholder={l('多个作者用逗号分隔', 'Separate with commas')}
                    onChange={(value) => patchDraft({ authors: value })}
                  />
                </label>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <FieldLabel>{l('年份', 'Year')}</FieldLabel>
                    <TextInput value={draft.year} onChange={(value) => patchDraft({ year: value })} />
                  </label>
                  <label className="block">
                    <FieldLabel>DOI</FieldLabel>
                    <TextInput value={draft.doi} onChange={(value) => patchDraft({ doi: value })} />
                  </label>
                </div>

                <label className="block">
                  <FieldLabel>{l('期刊 / 会议', 'Journal / Conference')}</FieldLabel>
                  <TextInput value={draft.publication} onChange={(value) => patchDraft({ publication: value })} />
                </label>

                <label className="block">
                  <FieldLabel>{l('标签', 'Tags')}</FieldLabel>
                  <TextInput
                    value={draft.tags}
                    placeholder={l('逗号分隔，例如：综述, 待读', 'Comma separated')}
                    onChange={(value) => patchDraft({ tags: value })}
                  />
                </label>

                <label className="block">
                  <FieldLabel>{l('摘要', 'Abstract')}</FieldLabel>
                  <TextArea value={draft.abstractText} rows={3} onChange={(value) => patchDraft({ abstractText: value })} />
                </label>

                <label className="block">
                  <FieldLabel>{l('引用信息 (BibTeX)', 'Citation')}</FieldLabel>
                  <TextArea value={draft.citation} rows={3} onChange={(value) => patchDraft({ citation: value })} />
                </label>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || translatingTitle}
                    className="pq-button-primary h-8 px-4 text-[12px]"
                  >
                    <Save className="h-3.5 w-3.5" strokeWidth={2} />
                    {saving ? l('保存中...', 'Saving...') : l('保存修改', 'Save')}
                  </button>
                  <button
                    type="button"
                    onClick={toggleEditing}
                    disabled={saving}
                    className="inline-flex h-8 items-center rounded-full px-3 text-[12px] font-medium text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                  >
                    {l('取消', 'Cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <section>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--pq-text-muted)]">
                      {l('AI 概览', 'AI Overview')}
                    </span>
                    <button
                      type="button"
                      data-tour="generate-summary"
                      disabled={isPaperPipelineActionDisabled({
                        hasPdf,
                        hasHandler: Boolean(onGenerateSummary),
                        actionState,
                      })}
                      onClick={() => onGenerateSummary?.(selectedPaper)}
                      className="pq-button h-7 shrink-0 gap-1 px-2.5 text-[11.5px] disabled:opacity-50"
                    >
                      {pipelineBusy && activeTaskKind === 'overview' ? (
                        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
                      ) : (
                        <Sparkles className="h-3 w-3" strokeWidth={1.8} />
                      )}
                      <span>
                        {pipelineBusy && activeTaskKind === 'overview'
                          ? l('生成中', 'Running')
                          : overviewDone
                            ? l('重新生成', 'Regenerate')
                            : l('生成概览', 'Generate')}
                      </span>
                    </button>
                  </div>

                  {actionState && (actionState.status === 'running' || actionState.status === 'error' || actionState.status === 'success') ? (
                    <div
                      className={clsx(
                        'mb-2 flex items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[11.5px]',
                        actionState.status === 'error'
                          ? 'bg-[var(--pq-error-bg)] text-[var(--pq-error)]'
                          : 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
                      )}
                    >
                      {actionState.status === 'error' ? (
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      ) : actionState.status === 'success' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
                      ) : (
                        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" strokeWidth={2} />
                      )}
                      <span className="min-w-0 flex-1 truncate">{actionState.message || actionState.label}</span>
                      {actionState.status === 'running' && typeof actionState.total === 'number' && actionState.total > 0 ? (
                        <span className="shrink-0 font-semibold tabular-nums">
                          {actionState.completed ?? 0}/{actionState.total}
                        </span>
                      ) : null}
                    </div>
                  ) : null}

                  {activeOverviewSection ? (
                    <div className="pq-soft-block p-3.5">
                      <div className="mb-3 flex flex-wrap gap-1 border-b border-[var(--pq-border-subtle)] pb-2">
                        {overviewSections.map((section) => {
                          const label = overviewSectionLabel(section.key, section.title, l);
                          const isActive = activeOverviewSection.key === section.key;
                          return (
                            <button
                              key={section.key}
                              type="button"
                              onClick={() => setActiveOverviewKey(section.key)}
                              className={clsx(
                                'rounded-[5px] px-2 py-0.5 text-[11.5px] transition-colors',
                                isActive
                                  ? 'bg-[var(--pq-surface-1)] font-medium text-[var(--pq-accent)]'
                                  : 'font-normal text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                              )}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="max-h-[260px] overflow-y-auto pr-1 [scrollbar-gutter:stable]">
                        {activeOverviewSection.key === 'keywords' ? (
                          <div className="flex flex-wrap gap-1.5">
                            {splitOverviewListItems(
                              activeOverviewSection.content,
                              activeOverviewSection.key,
                            ).map((item) => (
                              <span
                                key={item}
                                className="rounded-[5px] bg-[var(--pq-surface-1)] px-2 py-0.5 text-[12px] text-[var(--pq-text)]/85"
                              >
                                {item}
                              </span>
                            ))}
                          </div>
                        ) : ['findings', 'takeaways'].includes(activeOverviewSection.key) ||
                          splitOverviewListItems(
                            activeOverviewSection.content,
                            activeOverviewSection.key,
                          ).length > 1 ? (
                          <ul className="space-y-2.5 text-[13px] leading-[1.72] text-[var(--pq-text)]/90">
                            {splitOverviewListItems(
                              activeOverviewSection.content,
                              activeOverviewSection.key,
                            ).map((item) => (
                              <li key={item} className="flex gap-2.5">
                                <span className="mt-[10px] h-1 w-1 shrink-0 rounded-full bg-[var(--pq-text-faint)]" />
                                <span className="min-w-0 flex-1">{item}</span>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="whitespace-pre-wrap text-[13px] leading-[1.72] text-[var(--pq-text)]/90">
                            {activeOverviewSection.content}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="pq-soft-block flex items-center justify-center px-4 py-6 text-center">
                      <span className="text-[12px] text-[var(--pq-text-faint)]">
                        {l('暂无概览', 'No overview')}
                      </span>
                    </div>
                  )}
                </section>

                <section>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[var(--pq-text-muted)]">
                      {l('随手笔记', 'Quick Note')}
                    </span>
                    <span className="text-[11px] text-[var(--pq-text-faint)]">
                      {noteSaveState === 'saving'
                        ? l('保存中...', 'Saving...')
                        : l('已自动保存', 'Auto-saved')}
                    </span>
                  </div>
                  <textarea
                    value={quickNote}
                    onChange={(event) => handleQuickNoteChange(event.target.value)}
                    onBlur={handleQuickNoteBlur}
                    rows={3}
                    placeholder={l('记下阅读重点、公式推导或对比基线...', 'Jot down reading highlights or takeaways...')}
                    className="pq-soft-block w-full resize-none px-3.5 py-2.5 text-[12.5px] leading-[1.6] text-[var(--pq-text)] outline-none transition-all duration-[180ms] placeholder:text-[var(--pq-text-faint)] focus:bg-[var(--pq-surface-1)] focus:shadow-[0_0_0_3px_var(--pq-focus-ring)]"
                  />
                </section>
              </>
            )}
          </div>
        ) : (
          <div className="flex h-full min-h-[260px] flex-col items-center justify-center px-6 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--pq-surface-2)] text-[var(--pq-text-faint)]">
              <FileText className="h-5 w-5" strokeWidth={1.7} />
            </div>
            <div className="mt-3 text-[13.5px] font-semibold text-[var(--pq-text)]">
              {l('未选择文献', 'No Paper Selected')}
            </div>
            <div className="mt-1 text-[12px] leading-5 text-[var(--pq-text-faint)]">
              {l('点击列表中的文献，即可查看 AI 流水线、阅读热力与概览。', 'Select a paper to inspect AI pipeline, reading heatmap, and overview.')}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
