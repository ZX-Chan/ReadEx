import { useEffect, useRef, useState } from 'react';
import { BookOpen, ExternalLink, Eye, GitCompare, Loader2, MessageCircleQuestion, Search, Tags, X } from 'lucide-react';
import { BuddyComparisonPicker } from './BuddyComparisonPicker';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import { useLocaleText } from '../../i18n/uiLanguage';
import { lookupLiteratureMetadata } from '../../services/metadata';
import type { LiteraturePaper } from '../../types/library';
import type { DocumentChatAttachment } from '../../types/reader';
import { normalizeDoi } from '../../../electron/backend/publicationIdentifiers.mjs';
import { cn } from '../../utils/cn';
import { displayVenueName, lookupVenueRankings } from '../../utils/venueRankings';
import { VenueBadges } from '../literature/components/VenueBadges';
import {
  extractPdfReferenceEntry,
  resolveLocalReference,
  READER_LENSES,
  type ParsedPdfReference,
} from './readerBuddyTools';

interface ReaderBuddyToolsBarProps {
  onOrganize?: () => void;
  questions?: import('./useReadingQuestions').QuestionControls;
  documentWorkspaceId: string;
  documentTitle: string;
  libraryPapers: LiteraturePaper[];
  readerLens: string;
  onReaderLensChange?: (lens: string) => void;
  onAddAttachment?: (attachment: DocumentChatAttachment) => void;
  onComposePrompt: (prompt: import('./buddyDrafts').DraftPrompt) => void;
  clips?: import('./highlightClips').HighlightClip[];
  currentPage?: number;
  onLoadPdfText?: () => Promise<string>;
  onOpenLibraryPaper?: (paperId: string) => void;
  hasPdf: boolean;
}

type ToolPanel = 'lens' | 'diff' | 'ref' | null;

export function ReaderBuddyToolsBar({
  onOrganize,
  documentWorkspaceId,
  documentTitle,
  libraryPapers,
  readerLens,
  onReaderLensChange,
  onAddAttachment,
  onComposePrompt,
  clips,
  currentPage,
  questions,
  onLoadPdfText,
  onOpenLibraryPaper,
  hasPdf,
}: ReaderBuddyToolsBarProps) {
  const l = useLocaleText();
  const locale = l('zh-CN', 'en-US') as 'zh-CN' | 'en-US';
  const [openPanel, setOpenPanel] = useState<ToolPanel>(null);
  const [refQuery, setRefQuery] = useState('');
  const [refBusy, setRefBusy] = useState(false);
  const [refError, setRefError] = useState('');
  const [refResult, setRefResult] = useState<{
    parsed: ParsedPdfReference;
    localPaper: LiteraturePaper | null;
    candidates?: LiteraturePaper[];
    venue?: string;
    year?: string;
    doi?: string;
    url?: string;
  } | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const lookupVersion = useRef(0);
  useEffect(() => () => { lookupVersion.current++; }, []);
  const [panelAnchor, setPanelAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    if (openPanel === 'ref') {
      window.requestAnimationFrame(() => refInputRef.current?.focus());
    }
  }, [openPanel]);

  const activeLens = READER_LENSES.find((item) => item.key === readerLens) ?? READER_LENSES[0];
  const lensLabel = locale === 'en-US' ? activeLens.labelEn : activeLens.labelZh;

  const handleLookupReference = async () => {
    const query = refQuery.trim();
    if (!query || !onLoadPdfText) {
      return;
    }

    const version = ++lookupVersion.current;
    setRefBusy(true);
    setRefError('');
    setRefResult(null);

    try {
      const pdfText = await onLoadPdfText();
      if (version !== lookupVersion.current) return;
      const parsed = extractPdfReferenceEntry(pdfText, query);
      if (!parsed) {
        setRefError(
          l(
            `未在参考文献中找到「${query}」`,
            `Reference "${query}" not found`,
          ),
        );
        return;
      }

      const { paper: localPaper, doi, candidates, conflictingIds } = resolveLocalReference(parsed, libraryPapers);
      if (localPaper) {
        setRefResult({
          parsed,
          localPaper,
          venue: localPaper.publication || undefined,
          year: localPaper.year ? String(localPaper.year) : parsed.year,
          doi: doi || localPaper.doi || undefined,
          url: localPaper.url || undefined,
        });
        return;
      }

      if (candidates.length || conflictingIds) {
        setRefResult({ parsed, localPaper: null, candidates, doi, year: parsed.year });
        if (conflictingIds) setRefError(l('这条引用含多个 DOI', 'Multiple DOIs in this reference'));
        return;
      }
      try {
        const candidate = await lookupLiteratureMetadata({
          doi,
          title: parsed.searchTitle, year: parsed.year,
        });
        if (version !== lookupVersion.current) return;
        const meta = candidate?.reviewReason || (doi && normalizeDoi(candidate?.doi) !== doi) ? null : candidate;
        setRefResult({
          parsed,
          localPaper: null,
          venue: meta?.publication || undefined,
          year: meta?.year ? String(meta.year) : parsed.year,
          doi: doi || meta?.doi || undefined,
          url: meta?.url || undefined,
        });
      } catch {
        if (version === lookupVersion.current) setRefResult({ parsed, localPaper: null, doi, year: parsed.year });
      }
    } catch (error) {
      if (version === lookupVersion.current) setRefError(error instanceof Error ? error.message : l('解析参考文献失败', 'Failed to parse reference'));
    } finally {
      if (version === lookupVersion.current) setRefBusy(false);
    }
  };

  const refRanks = lookupVenueRankings(refResult?.venue, refResult ?? undefined);
  const refExternalUrl = refResult?.doi
    ? `https://doi.org/${refResult.doi.replace(/^https?:\/\/doi\.org\//i, '')}`
    : refResult?.url && !/openalex\.org\/W/i.test(refResult.url)
      ? refResult.url
      : '';

  return (
    <div ref={barRef} className="relative mb-1.5 flex flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setPanelAnchor({ x: rect.left, y: rect.top - 6 });
          setOpenPanel((current) => (current === 'lens' ? null : 'lens'));
        }}
        className={cn(
          'inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-transparent px-1.5 text-pq-xs font-medium transition-colors hover:bg-[var(--pq-hover)]',
          readerLens !== 'default'
            ? 'text-[var(--pq-accent)]'
            : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
        )}
        title={l('切换阅读视角', 'Switch reading lens')}
      >
        <Eye className="h-3 w-3" strokeWidth={1.8} />
        <span>{readerLens !== 'default' ? lensLabel : l('视角', 'Lens')}</span>
      </button>

      <button
        type="button"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setPanelAnchor({ x: rect.left, y: rect.top - 6 });
          setOpenPanel((current) => (current === 'diff' ? null : 'diff'));
        }}
        disabled={!hasPdf}
        className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-transparent px-1.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-40"
        title={l('从本地文库找相关论文对比', 'Compare with related library papers')}
      >
        <GitCompare className="h-3 w-3" strokeWidth={1.8} />
        <span>{l('对比文库', 'Compare')}</span>
      </button>

      <button
        type="button"
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setPanelAnchor({ x: rect.left, y: rect.top - 6 });
          setOpenPanel((current) => (current === 'ref' ? null : 'ref'));
        }}
        disabled={!hasPdf || !onLoadPdfText}
        className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-transparent px-1.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)] disabled:opacity-40"
        title={l('按编号或关键词检索本文参考文献', 'Scout a reference by number or title')}
      >
        <Search className="h-3 w-3" strokeWidth={1.8} />
        <span>{l('查引用', 'Ref')}</span>
      </button>

      {onOrganize && <button type="button" data-organize-paper onClick={() => { setOpenPanel(null); onOrganize(); }}
        className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] px-1.5 text-pq-xs font-medium text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
        title={l('给本文加标签、归类或收藏，不调用模型', 'Tag, file or favorite this paper locally')}>
        <Tags size={13} />{l('整理', 'Organize')}
      </button>}

      {!!questions?.total && (
        <button type="button" onClick={() => questions.open()} className="rx-question-trigger" data-questions
          title={l('本文的问题', 'Reading questions')} aria-label={l('本文的问题', 'Reading questions')}>
          <MessageCircleQuestion size={13} />{l('问题', 'Later')} {questions.pending || ''}
        </button>
      )}
      {questions?.suggestion && (
        <div className="rx-question-cue">
          <button type="button" data-question-clue onClick={questions.showClue} title={questions.suggestion}>
            <span>{l('这里可能有线索', 'Possible clue')}</span><b>{questions.suggestion}</b>
          </button>
          <button type="button" onClick={questions.dismiss} aria-label={l('忽略本页提示', 'Dismiss on this page')}><X size={13} /></button>
        </div>
      )}

      {openPanel === 'lens' ? (
        <FloatingMenuSurface
          x={panelAnchor.x}
          y={panelAnchor.y}
          placement="up"
          onClose={() => setOpenPanel(null)}
          className="pq-popover-in w-[164px] rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-1 shadow-[var(--pq-shadow-dialog)]"
        >
          {READER_LENSES.map((option) => (
            <button
              key={option.key}
              type="button"
              title={option.key === 'brief' ? l(
                '最多三句话。思考强度为自动时，支持低档的模型将使用低档。',
                'Up to three sentences. Auto uses low reasoning effort when supported.',
              ) : undefined}
              onClick={() => {
                onReaderLensChange?.(option.key);
                setOpenPanel(null);
              }}
              className={cn(
                'flex h-7 w-full items-center rounded-[var(--pq-radius-sm)] bg-transparent px-2 text-left text-pq-sm transition-colors hover:bg-[var(--pq-hover)]',
                option.key === readerLens
                  ? 'font-medium text-[var(--pq-accent)]'
                  : 'text-[var(--pq-text)]',
              )}
            >
              {locale === 'en-US' ? option.labelEn : option.labelZh}
            </button>
          ))}
        </FloatingMenuSurface>
      ) : null}

      {openPanel === 'diff' ? (
        <FloatingMenuSurface x={panelAnchor.x} y={panelAnchor.y} placement="up" onClose={() => setOpenPanel(null)}
          className="pq-popover-in w-[min(350px,calc(100vw-24px))] rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] shadow-lg">
          <BuddyComparisonPicker key={documentWorkspaceId} workspaceId={documentWorkspaceId} title={documentTitle}
            currentPage={currentPage} clips={clips}
            onClose={() => setOpenPanel(null)} onAttach={onAddAttachment} onCompose={onComposePrompt} />
        </FloatingMenuSurface>
      ) : null}

      {openPanel === 'ref' ? (
        <FloatingMenuSurface
          x={panelAnchor.x}
          y={panelAnchor.y}
          placement="up"
          onClose={() => setOpenPanel(null)}
          className="pq-popover-in w-[min(320px,calc(100vw-24px))] rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-2 shadow-[var(--pq-shadow-dialog)]"
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void handleLookupReference();
            }}
            className="flex items-center gap-1.5"
          >
            <input
              ref={refInputRef}
              value={refQuery}
              onChange={(event) => {
                lookupVersion.current++;
                setRefQuery(event.target.value);
                setRefBusy(false);
                setRefError('');
                setRefResult(null);
              }}
              placeholder={l('搜索引用', 'Search references')}
              className="h-7 min-w-0 flex-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 text-pq-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
            />
            <button
              type="submit"
              disabled={refBusy || !refQuery.trim()}
              className="inline-flex h-7 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2.5 text-pq-sm font-medium text-[var(--pq-accent-text)] disabled:opacity-45"
            >
              {refBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : l('查', 'Go')}
            </button>
          </form>

          {refError ? (
            <div className="mt-2 px-0.5 text-pq-sm text-[var(--pq-danger)]">{refError}</div>
          ) : null}

          {refResult ? (
            <div className="mt-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] p-2">
              <div className="text-pq-sm font-medium leading-[1.4] text-[var(--pq-text)]">
                {refResult.parsed.index ? `[${refResult.parsed.index}] ` : ''}
                {refResult.localPaper?.title || refResult.parsed.searchTitle}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-pq-xs text-[var(--pq-text-muted)]">
                <VenueBadges compact ranks={refRanks} />
                {refResult.venue && <span className="truncate">{displayVenueName(refRanks.shortName, locale)}</span>}
                {refResult.year ? <span>{refResult.year}</span> : null}
                {refResult.localPaper ? (
                  <span className="font-medium text-emerald-600 dark:text-emerald-400">
                    {l('已在文库', 'In Library')}
                  </span>
                ) : null}
              </div>
              {!!refResult.candidates?.length && onOpenLibraryPaper && (
                <div className="mt-2 max-h-36 overflow-auto text-pq-sm">
                  <span className="text-[var(--pq-text-muted)]">{l('文库候选', 'Possible matches')}</span>
                  {refResult.candidates.map(item => (
                    <button key={item.id} type="button" className="block w-full rounded px-1 py-1 text-left hover:bg-[var(--pq-hover)]"
                      onClick={() => { onOpenLibraryPaper(item.id); setOpenPanel(null); }}>
                      <span className="block truncate" title={item.title}>{item.title}</span>
                      <small className="block truncate text-[var(--pq-text-muted)]">{[item.authors?.[0]?.name, item.year, item.doi || item.publication].filter(Boolean).join(' · ')}</small>
                    </button>
                  ))}
                </div>
              )}
              <div className="mt-2 flex items-center gap-1.5">
                {refResult.localPaper && onOpenLibraryPaper ? (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenLibraryPaper(refResult.localPaper!.id);
                      setOpenPanel(null);
                    }}
                    className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2 text-pq-xs font-medium text-[var(--pq-accent-text)]"
                  >
                    <BookOpen className="h-3 w-3" />
                    {l('打开论文', 'Open')}
                  </button>
                ) : null}
                {refExternalUrl ? (
                  <a
                    href={refExternalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-xs font-medium text-[var(--pq-text)] hover:bg-[var(--pq-hover)]"
                  >
                    <ExternalLink className="h-3 w-3" />
                    DOI
                  </a>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const label = refResult.parsed.index
                      ? `[${refResult.parsed.index}]`
                      : refResult.parsed.searchTitle;
                    setOpenPanel(null);
                    onComposePrompt({
                      attachments: [], scope: 'auto', input: l(
                        `解释本文是如何引用和使用参考文献 ${label}（${refResult.parsed.searchTitle}）的，指出它在文中的位置与作用（附页码）。`,
                        `Explain how this paper cites and uses reference ${label} (${refResult.parsed.searchTitle}), noting the page and role.`,
                      ),
                    });
                  }}
                  className="inline-flex h-6 items-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-xs font-medium text-[var(--pq-text)] hover:bg-[var(--pq-hover)]"
                >
                  {l('起草提问', 'Draft question')}
                </button>
              </div>
            </div>
          ) : null}
        </FloatingMenuSurface>
      ) : null}
    </div>
  );
}
