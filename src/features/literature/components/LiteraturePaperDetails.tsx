import clsx from 'clsx';
import { LibrarySlip } from '../../desk/ReadingSlip';
import { QueueButton } from '../../desk/ReadingDeskPanel';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  AlertCircle,
  Paperclip,
  MessageSquareText,
  BookOpenText,
  Check,
  FileSearch,
  CheckCircle2,
  ChevronDown,
  Copy,
  ExternalLink,
  Keyboard,
  Languages,
  Loader2,
  Pencil,
  Plus,
  Save,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { FloatingMenuSurface } from '../../../components/FloatingMenuSurface';
import { useAppLocale, useLocaleText } from '../../../i18n/uiLanguage';
import { formatBibtexCitation } from '../../../utils/bibtex';
import { useWheelScrollDelegate } from '../../../hooks/useWheelScrollDelegate';
import type {
  LiteratureCategory,
  LiteraturePaper,
  LiteraturePaperTaskKind,
  LiteraturePaperTaskState,
  LiteratureTag,
  UpdatePaperRequest,
} from '../../../types/library';
import {
  isPaperPipelineActionDisabled,
  isPaperPipelineBusy,
} from '../../reader/paperTaskState';
import {
  paperAuthors,
  paperPdfPath,
} from '../literatureUi';
import { openExternalUrl } from '../../../services/desktop';
import { displayVenueName, lookupVenueRankings } from '../../../utils/venueRankings';
import { canHaveJournalRank, lookupJournalRank } from '../../../utils/journalRank';
import { useJournalRanks } from '../useJournalRanks';
import { VenueBadges } from './VenueBadges';
import { metadataSourceName, preprintDoi } from '../metadataReview';
import { verifiedVenues } from '../../../utils/venueVerification';
import { buildTagHueMap, tagBadgeStyle } from '../../../utils/tagColors';
import type { QuickNotes } from '../quickNotes';
import type { DiscussionLink, PaperResume } from '../readingResume';
import { CustomFieldsSection } from './CustomFieldsSection';
import type { CustomLibraryColumn } from '../../../types/reader';
import type { LiteraturePaperListStatus, TitleDisplayMode } from './LiteraturePaperList';

interface LiteraturePaperDetailsProps {
  quickNotes: QuickNotes | null;
  resume?: PaperResume;
  hasLocalPdf?: boolean;
  onAttachPdf?: (paper: LiteraturePaper) => void;
  onOpenDiscussion?: (paper: LiteraturePaper, link: DiscussionLink) => void;
  selectedPaper: LiteraturePaper | null;
  allTags?: LiteratureTag[];
  categories?: LiteratureCategory[];
  customColumns?: CustomLibraryColumn[];
  paperStatus?: LiteraturePaperListStatus | null;
  saving: boolean;
  titleDisplayMode?: TitleDisplayMode;
  showTranslatedTitles?: boolean;
  onTranslateTitle?: (title: string) => Promise<string>;
  onOpenPaper: (paper: LiteraturePaper, page?: number) => void;
  onSavePaper: (request: UpdatePaperRequest) => void;
  onReviewMetadata?: (paper: LiteraturePaper) => void;
  needsMetadataReview?: boolean;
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
    <div className="mb-1 text-pq-xs font-medium text-[var(--pq-text-faint)]">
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
      className="h-9 w-full rounded-[var(--pq-radius-lg)] bg-[var(--pq-surface-1)] px-3 text-pq-base text-[var(--pq-text)] outline-none ring-1 ring-[var(--pq-border)] transition-colors duration-[180ms] placeholder:text-[var(--pq-text-faint)] focus:ring-[var(--pq-accent)]"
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
      className="w-full resize-none rounded-[var(--pq-radius-lg)] bg-[var(--pq-surface-1)] px-3 py-2 text-pq-base leading-5 text-[var(--pq-text)] outline-none ring-1 ring-[var(--pq-border)] transition-colors duration-[180ms] placeholder:text-[var(--pq-text-faint)] focus:ring-[var(--pq-accent)]"
    />
  );
}

function QuickNoteField({ paper, notes }: { paper: LiteraturePaper; notes: QuickNotes }) {
  const l = useLocaleText();
  const id = paper.id;
  const draft = useSyncExternalStore(notes.subscribe, () => notes.get(id));
  const [editingText, setEditingText] = useState<string | null>(null);
  useEffect(() => () => notes.flush(id), [notes, id]);
  const label = l('随手笔记', 'Quick Note');
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-pq-sm font-medium text-[var(--pq-text-muted)]">{label}</span>
        <span role="status" className="text-pq-xs text-[var(--pq-text-muted)]">
          {draft?.failed ? (
            <button type="button" className="text-[var(--pq-danger)] underline underline-offset-2"
              onClick={() => notes.retry(id)}>
              {l('未保存，点击重试', 'Save failed. Retry')}
            </button>
          ) : draft ? l('保存中…', 'Saving…') : paper.userNote ? l('已自动保存', 'Auto-saved') : null}
        </span>
      </div>
      <textarea
        aria-label={label}
        value={editingText ?? draft?.value ?? paper.userNote ?? ''}
        onChange={event => {
          setEditingText(event.target.value);
          notes.edit(id, event.target.value);
        }}
        onBlur={() => {
          setEditingText(null);
          notes.flush(id);
        }}
        rows={3}
        placeholder={l('记下阅读重点、公式推导或对比基线…', 'Jot down reading highlights or takeaways…')}
        className="pq-soft-block w-full resize-y px-3.5 py-2.5 text-pq-base leading-[1.6] text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)] focus:bg-[var(--pq-surface-1)] focus:shadow-[0_0_0_3px_var(--pq-focus-ring)]"
      />
    </section>
  );
}

export default function LiteraturePaperDetails({
  quickNotes,
  resume,
  hasLocalPdf,
  onAttachPdf,
  onOpenDiscussion,
  selectedPaper,
  allTags = [],
  categories = [],
  customColumns = [],
  paperStatus = null,
  saving,
  titleDisplayMode,
  showTranslatedTitles = false,
  onTranslateTitle,
  onOpenPaper,
  onSavePaper,
  onReviewMetadata,
  needsMetadataReview = false,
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
  const [tagPopoverAnchor, setTagPopoverAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [newTagInput, setNewTagInput] = useState('');
  const tagPopoverRef = useRef<HTMLDivElement | null>(null);
  const [translatingTitle, setTranslatingTitle] = useState(false);
  const [abstractExpanded, setAbstractExpanded] = useState(false);
  const [copiedDoi, setCopiedDoi] = useState(false);

  const assignedCategories = useMemo(
    () =>
      categories.filter(
        (category) =>
          !category.isSystem && (selectedPaper?.categoryIds ?? []).includes(category.id),
      ),
    [categories, selectedPaper?.categoryIds],
  );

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
    setAbstractExpanded(false);
    setCopiedDoi(false);
  }, [selectedPaper?.id]);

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
  const titleRequest = useRef(0);
  const [draft, setDraft] = useState<PaperEditDraft>(() => draftFromPaper(selectedPaper));
  const [activeOverviewKey, setActiveOverviewKey] = useState<OverviewSectionKey>('overview');

  useEffect(() => {
    titleRequest.current += 1;
    setTranslatingTitle(false);
    setTitleError('');
    setEditing(false);
    setCopiedCitation(false);
    setDraft(draftFromPaper(selectedPaper));
  }, [selectedPaper?.id]);


  const patchDraft = (patch: Partial<PaperEditDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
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
      citation: inputValue(draft.citation),
    });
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
      await navigator.clipboard.writeText(formatBibtexCitation(selectedPaper));
      setCopiedCitation(true);
      window.setTimeout(() => setCopiedCitation(false), 1600);
    } catch {
    }
  };

  const hasPdf = hasLocalPdf ?? (selectedPaper ? Boolean(paperPdfPath(selectedPaper)) : false);
  const discussion = resume?.discussion;
  const activeTaskKind: LiteraturePaperTaskKind | null =
    actionState?.status === 'running' ? actionState.kind : null;
  const pipelineBusy = isPaperPipelineBusy(actionState);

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

  const ranks = lookupVenueRankings(selectedPaper?.publication, selectedPaper ?? undefined);
  const checkVenue = needsMetadataReview || ranks.reason === 'conflict';
  const volume = ranks.proceedings;
  const confirmation = ranks.basis === 'doi' && selectedPaper?.publication
    ? verifiedVenues.read(selectedPaper.publication.trim(), selectedPaper) : null;
  const journalIndex = useJournalRanks(canHaveJournalRank(selectedPaper?.publication, ranks));
  const journal = lookupJournalRank(journalIndex, selectedPaper?.publication, ranks);
  const venueParts = [
    ranks.shortName || selectedPaper?.publication?.trim() || null,
    selectedPaper?.year?.trim() || null,
  ].filter(Boolean);

  const overviewDone = Boolean(aiSummary) || Boolean(paperStatus?.overviewGenerated);

  return (
    <aside
      ref={rootRef}
      onWheelCapture={handleWheelCapture}
      className="pq-paper-inspector pq-floating-canvas flex h-full min-h-0 flex-col overflow-hidden"
    >
      <div
        data-wheel-scroll-target
        className="h-0 min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4 [scrollbar-gutter:stable]"
      >
        {selectedPaper ? (
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <VenueBadges ranks={ranks} journal={journal} />
                  {venueParts.length > 0 ? (
                    <span
                      title={ranks.ccf?.fullName || ranks.icore?.fullName || selectedPaper.publication || undefined}
                      className="inline-flex max-w-full items-center truncate rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 py-[2px] text-pq-sm font-medium text-[var(--pq-text)]"
                    >
                      <span className="truncate">
                        {[displayVenueName(ranks.shortName, locale), selectedPaper.year?.trim()].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-2 py-0.5 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                      {selectedPaper.year?.trim() || l('未填期刊/会议', 'No venue')}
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

              <h2 className="mt-2.5 break-words text-pq-md font-bold leading-[1.38] tracking-tight text-[var(--pq-text)]">
                {primaryTitle}
              </h2>

              {subtitleTitle && subtitleTitle !== primaryTitle ? (
                <p className="mt-1.5 break-words text-pq-base leading-[1.5] text-[var(--pq-text-muted)]">
                  {subtitleTitle}
                </p>
              ) : null}

              <p
                className="mt-1.5 text-pq-sm leading-5 text-[var(--pq-text-faint)]"
                title={paperAuthors(selectedPaper, locale)}
              >
                {paperAuthors(selectedPaper, locale)}
              </p>

              {onReviewMetadata && !editing && (
                <button type="button" data-review-metadata disabled={saving} className={clsx(
                  'mt-2 inline-flex max-w-full items-center gap-1.5 rounded px-1.5 py-1 text-pq-xs font-medium hover:bg-[var(--pq-hover)]',
                  checkVenue ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]' : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-accent)]',
                )} onClick={() => onReviewMetadata(selectedPaper)}
                  title={l('查询公开目录，比较 DOI、期刊、会议与作者', 'Compare the DOI, venue and authors with public catalogs')}>
                  <FileSearch size={14} />
                  {checkVenue ? l('有冲突，核对元数据', 'Review conflicting metadata') : l('核对元数据', 'Review metadata')}
                </button>
              )}

              {volume?.anthologyId && !editing && (
                <details key={volume.anthologyId} data-venue-proof className="group/venue mt-1 text-pq-xs">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded px-1.5 py-1 text-[var(--pq-accent)] hover:bg-[var(--pq-accent-soft)]">
                    <FileSearch size={14} />
                    {l('收录依据', 'Venue evidence')} · ACL Anthology
                    <ChevronDown size={13} className="group-open/venue:rotate-180" />
                  </summary>
                  <div className="ml-2 mt-1 space-y-1 border-l-2 border-[var(--pq-accent-border)] py-1 pl-3 leading-relaxed text-[var(--pq-text-muted)] [overflow-wrap:anywhere]">
                    <div className="font-medium text-[var(--pq-text)]">
                      {volume.code} {volume.year} · {volume.track === 'long' ? l('长文', 'Long papers')
                        : volume.track === 'main' ? l('主会论文集', 'Main proceedings')
                        : ranks.reason === 'conflict' ? l('标识符与收录信息不一致', 'Conflicting publication details')
                        : l('此分轨不沿用主会等级', 'Separate track without the main conference grade')}
                    </div>
                    <div>{l('按 ACL Anthology 标识符中的卷名识别。', 'Identified from the volume in the ACL Anthology ID.')}</div>
                    <button type="button" className="inline-flex items-center gap-1 text-[var(--pq-accent)] hover:underline"
                      onClick={() => void openExternalUrl(`https://aclanthology.org/${volume.anthologyId}/`)}>
                      {volume.anthologyId} <ExternalLink size={12} />
                    </button>
                  </div>
                </details>
              )}

              {confirmation && !editing && (
                <details key={selectedPaper.id} data-venue-proof className="group/venue mt-1 text-pq-xs">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded px-1.5 py-1 text-[var(--pq-accent)] hover:bg-[var(--pq-accent-soft)]">
                    <CheckCircle2 size={14} />
                    {l('收录依据', 'Venue evidence')} · {metadataSourceName(confirmation.source)}
                    <ChevronDown size={13} className="group-open/venue:rotate-180" />
                  </summary>
                  <div className="ml-2 mt-1 space-y-1 border-l-2 border-[var(--pq-accent-border)] py-1 pl-3 leading-relaxed text-[var(--pq-text-muted)] [overflow-wrap:anywhere]">
                    <div className="font-medium text-[var(--pq-text)]">{confirmation.name}</div>
                    {confirmation.registeredVenue && confirmation.registeredVenue.container !== confirmation.name && (
                      <div>{confirmation.registeredVenue.container}</div>
                    )}
                    {confirmation.registeredVenue?.issue && (
                      <div>{l('期号', 'Issue')} <strong className="text-[var(--pq-text)]">{confirmation.registeredVenue.issue}</strong></div>
                    )}
                    <div>{confirmation.authorMatched ? l('DOI、标题和作者匹配', 'DOI, title and authors matched')
                      : l('DOI 和标题匹配', 'DOI and title matched')}</div>
                  </div>
                </details>
              )}

              <div ref={tagPopoverRef} className="relative mt-2.5 flex flex-wrap items-center gap-1.5">
                {(selectedPaper.tags ?? []).map((tag) => (
                  <span
                    key={tag.id}
                    style={tagBadgeStyle(tagHueMap.get(tag.name.trim()) ?? 214)}
                    className="pq-tag-badge inline-flex max-w-full items-center gap-1 rounded-[var(--pq-radius-sm)] py-0.5 pl-2 pr-1 text-pq-sm font-medium"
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
                      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] opacity-65 transition-opacity hover:opacity-100 disabled:opacity-40"
                    >
                      <X className="h-2.5 w-2.5" strokeWidth={2.4} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  disabled={saving}
                  onClick={(event) => {
                    const rect = event.currentTarget.getBoundingClientRect();
                    setTagPopoverAnchor({ x: rect.left, y: rect.bottom + 4 });
                    setTagPopoverOpen((open) => !open);
                  }}
                  title={l('添加标签', 'Add tag')}
                  aria-label={l('添加标签', 'Add tag')}
                  aria-expanded={tagPopoverOpen}
                  className="inline-flex h-[22px] items-center gap-0.5 rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border-strong)] px-1.5 text-pq-xs text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-accent)] hover:text-[var(--pq-accent)] disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" strokeWidth={2} />
                  {(selectedPaper.tags ?? []).length === 0 ? (
                    <span>{l('标签', 'Tag')}</span>
                  ) : null}
                </button>

                {tagPopoverOpen ? (
                  <FloatingMenuSurface
                    x={tagPopoverAnchor.x}
                    y={tagPopoverAnchor.y}
                    onClose={() => setTagPopoverOpen(false)}
                    className="pq-popover-in w-60 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-2 shadow-[var(--pq-shadow-dialog)]"
                  >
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
                        className="pq-input h-7 min-w-0 flex-1 px-2 text-pq-sm"
                      />
                      <button
                        type="submit"
                        disabled={!newTagInput.trim() || saving}
                        className="inline-flex h-7 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2 text-pq-sm font-medium text-[var(--pq-accent-text)] transition-opacity hover:opacity-90 disabled:opacity-40"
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
                                className="inline-flex max-w-full items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs text-[var(--pq-text)] transition-colors hover:border-[var(--pq-accent-border)] hover:bg-[var(--pq-accent-soft)] hover:text-[var(--pq-accent)] disabled:opacity-40"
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
                  </FloatingMenuSurface>
                ) : null}
              </div>

              <CustomFieldsSection paperId={selectedPaper.id} customColumns={customColumns} />

              <div className="pq-inspector-actions">
                <button
                  type="button"
                  disabled={!hasPdf && (!onAttachPdf || saving)}
                  data-attach-pdf={!hasPdf && onAttachPdf ? true : undefined}
                  onClick={() => hasPdf ? onOpenPaper(selectedPaper) : onAttachPdf?.(selectedPaper)}
                  className="pq-hero-cta min-w-0 flex-1 whitespace-nowrap px-2 text-pq-base"
                  title={!hasPdf ? l('关联本地 PDF', 'Attach a local PDF') : resume?.page
                    ? l('上次读到第 ' + resume.page + ' 页', 'Last read on page ' + resume.page)
                    : l('打开阅读', 'Open Reader')}
                >
                  {hasPdf ? <BookOpenText className="h-4 w-4 shrink-0" strokeWidth={2} /> : <Paperclip size={15} />}
                  <span>{!hasPdf ? onAttachPdf ? l('关联 PDF', 'Attach PDF') : l('无 PDF', 'No PDF') : resume || selectedPaper.lastReadAt
                    ? l('继续阅读', 'Resume') : l('打开阅读', 'Open Reader')}</span>
                  {hasPdf && resume?.page ? <small>p.{resume.page}</small> : null}
                </button>

                <div className="pq-inspector-tools">
                  {quickNotes && <QueueButton id={selectedPaper.id} />}
                  <button
                    type="button"
                    onClick={handleToggleFavorite}
                    disabled={saving}
                    className={clsx(
                      'inline-flex h-8 flex-1 items-center justify-center rounded-[var(--pq-radius-sm)] border transition-colors disabled:opacity-50',
                      selectedPaper.isFavorite
                        ? 'border-[var(--pq-warning)] bg-[var(--pq-warning-bg)] text-[var(--pq-warning)]'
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
              {hasPdf && <LibrarySlip paperId={selectedPaper.id} onOpen={page => onOpenPaper(selectedPaper, page)} />}
              {discussion && onOpenDiscussion && hasPdf && (
                <button type="button" className="pq-resume-chat" onClick={() => onOpenDiscussion(selectedPaper, discussion)}
                  title={l('返回上次讨论', 'Resume discussion') + ' · ' + discussion.question}>
                  <span><MessageSquareText size={13} />{l('上次讨论', 'Last discussion')}
                    {discussion.page ? <small>p.{discussion.page}</small> : null}
                  </span>
                  <span>{discussion.question}</span>
                </button>
              )}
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
                      className="mt-2 inline-flex h-7 items-center gap-1.5 rounded-full bg-[var(--pq-surface-1)] px-3 text-pq-sm font-medium text-[var(--pq-accent)] shadow-[var(--pq-shadow-sm)] transition hover:bg-[var(--pq-accent-soft)] disabled:opacity-50"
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
                    className="pq-button-primary h-8 px-4 text-pq-sm"
                  >
                    <Save className="h-3.5 w-3.5" strokeWidth={2} />
                    {saving ? l('保存中...', 'Saving...') : l('保存修改', 'Save')}
                  </button>
                  <button
                    type="button"
                    onClick={toggleEditing}
                    disabled={saving}
                    className="inline-flex h-8 items-center rounded-full px-3 text-pq-sm font-medium text-[var(--pq-text-muted)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                  >
                    {l('取消', 'Cancel')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {assignedCategories.length > 0 || selectedPaper.doi?.trim() ? (
                  <div className="space-y-1.5 border-b border-[var(--pq-border-subtle)] pb-3 text-pq-xs">
                    {assignedCategories.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="mr-0.5 text-[var(--pq-text-faint)]">
                          {l('分类：', 'Folders:')}
                        </span>
                        {assignedCategories.map((cat) => (
                          <span
                            key={cat.id}
                            className="inline-flex max-w-full items-center truncate rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-[var(--pq-text-muted)]"
                          >
                            {cat.name}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {selectedPaper.doi?.trim() ? (
                      <div className="flex items-center gap-1.5 text-[var(--pq-text-muted)]">
                        <span className="shrink-0 text-[var(--pq-text-faint)]">
                          {preprintDoi(selectedPaper.doi) ? l('预印本 DOI', 'Preprint DOI') : 'DOI'}
                        </span>
                        <span className="min-w-0 truncate font-mono text-[var(--pq-text)]" title={selectedPaper.doi.trim()}>
                          {selectedPaper.doi.trim()}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(selectedPaper.doi!.trim()).then(() => {
                              setCopiedDoi(true);
                              window.setTimeout(() => setCopiedDoi(false), 1500);
                            }).catch(() => {});
                          }}
                          className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                          aria-label={l('复制 DOI', 'Copy DOI')}
                          title={copiedDoi ? l('已复制', 'Copied') : l('复制 DOI', 'Copy DOI')}
                        >
                          {copiedDoi ? (
                            <Check className="h-3 w-3 text-[var(--pq-success)]" strokeWidth={2} />
                          ) : (
                            <Copy className="h-3 w-3" strokeWidth={1.8} />
                          )}
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {selectedPaper.abstractText?.trim() ? (
                  <section className="border-b border-[var(--pq-border-subtle)] pb-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-pq-sm font-medium text-[var(--pq-text-muted)]">
                        {l('摘要', 'Abstract')}
                      </span>
                      {selectedPaper.abstractText.trim().length > 140 ? (
                        <button
                          type="button"
                          onClick={() => setAbstractExpanded((prev) => !prev)}
                          className="text-pq-xs text-[var(--pq-accent)] hover:underline"
                        >
                          {abstractExpanded ? l('收起', 'Collapse') : l('展开全部', 'Expand')}
                        </button>
                      ) : null}
                    </div>
                    <p
                      className={clsx(
                        'whitespace-pre-wrap break-words text-pq-base leading-[1.65] text-[var(--pq-text-muted)]',
                        !abstractExpanded && 'line-clamp-4',
                      )}
                    >
                      {selectedPaper.abstractText.trim()}
                    </p>
                  </section>
                ) : null}

                <section>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-pq-sm font-medium text-[var(--pq-text-muted)]">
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
                      className="pq-button h-7 shrink-0 gap-1 px-2.5 text-pq-sm disabled:opacity-50"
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
                        'mb-2 flex items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-pq-sm',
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
                                'rounded-[var(--pq-radius-sm)] px-2 py-0.5 text-pq-sm transition-colors',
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
                                className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-1)] px-2 py-0.5 text-pq-sm text-[var(--pq-text)]"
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
                          <ul className="space-y-2.5 text-pq-base leading-[1.72] text-[var(--pq-text)]">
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
                          <p className="whitespace-pre-wrap text-pq-base leading-[1.72] text-[var(--pq-text)]">
                            {activeOverviewSection.content}
                          </p>
                        )}
                      </div>
                    </div>
                  ) : null}
                </section>

                {quickNotes && <QuickNoteField key={selectedPaper.id} paper={selectedPaper} notes={quickNotes} />}
              </>
            )}
          </div>
        ) : (
          <div className="rx-inspector-keys">
            <h3><Keyboard size={18} />{l('文库快捷键', 'Library shortcuts')}</h3>
            <dl>
              {[
                ['/', l('搜索文献', 'Find a paper')],
                ['hey', l('在搜索框里问 Buddy', 'Ask Buddy in search')],
                ['↑ ↓', l('选择文献', 'Select a paper')],
                ['Enter', l('打开阅读', 'Open paper')],
                ['[ ]', l('开合左右侧栏', 'Toggle side panels')],
                [window.paperquay?.platform === 'darwin' ? '⌘ K' : 'Ctrl K', l('命令面板', 'Command palette')],
                [window.paperquay?.platform === 'darwin' ? '⌘ ⇧ T' : 'Ctrl ⇧ T', l('恢复误关的论文', 'Reopen paper')],
              ].map(([keys, action]) => (
                <div key={keys}><dt>{action}</dt><dd>{keys.split(' ').map(key => <kbd key={key}>{key}</kbd>)}</dd></div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </aside>
  );
}
