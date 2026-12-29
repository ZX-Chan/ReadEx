import { ChevronDown, ChevronUp, BookOpen, Maximize2, Sparkles } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { ReaderViewMode, WorkspaceStage } from '../../types/reader';
import { cn } from '../../utils/cn';
import { SlipButton } from '../desk/ReadingSlip';

interface PdfOption {
  path: string;
  label: string;
}

export interface ReaderWorkspaceHeaderProps {
  sourceLabel: string;
  workspaceId: string;
  readingPage?: number;
  onJumpToPage?: (page: number) => void;
  documentTitle: string;
  documentCreators: string;
  documentYear: string;
  currentPdfName: string;
  currentPdfVariantLabel: string;
  currentPdfPath: string;
  availablePdfOptions: PdfOption[];
  workspaceStage: WorkspaceStage;
  readingViewMode: ReaderViewMode;
  loading: boolean;
  translating: boolean;
  translationCancelling: boolean;
  onStageChange: (stage: WorkspaceStage) => void;
  onReadingViewModeChange: (mode: ReaderViewMode) => void;
  onCurrentPdfPathChange: (path: string) => void;
  onOpenMineruJson: () => void;
  onCloudParse: () => void;
  onTranslateDocument: () => void;
  onCancelTranslateDocument: () => void;
  onOpenPreferences: () => void;
  onEnterImmersive: () => void;
  headerCollapsed: boolean;
  onToggleHeaderCollapsed: () => void;
}

function HeaderStageTabs({
  workspaceStage,
  onStageChange,
}: Pick<ReaderWorkspaceHeaderProps, 'workspaceStage' | 'onStageChange'>) {
  const l = useLocaleText();

  return (
    <div className="inline-flex shrink-0 whitespace-nowrap rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-0.5">
      {[
        {
          key: 'overview' as const,
          label: l('概览', 'Overview'),
          icon: <Sparkles className="h-3.5 w-3.5" strokeWidth={1.8} />,
        },
        {
          key: 'reading' as const,
          label: l('阅读', 'Reading'),
          icon: <BookOpen className="h-3.5 w-3.5" strokeWidth={1.8} />,
        },
      ].map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onStageChange(tab.key)}
          title={tab.label}
          aria-pressed={workspaceStage === tab.key}
          aria-label={tab.label}
          className={cn(
            'inline-flex h-6 min-w-7 items-center justify-center gap-1 rounded-[var(--pq-radius-sm)] px-2 text-pq-sm font-medium transition-colors',
            workspaceStage === tab.key
              ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-sm)]'
              : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
          )}
        >
          {tab.icon}
          <span className="hidden xl:inline">{tab.label}</span>
        </button>
      ))}
    </div>
  );
}

function HeaderPdfVersionControl({
  currentPdfPath,
  availablePdfOptions,
  onCurrentPdfPathChange,
}: Pick<
  ReaderWorkspaceHeaderProps,
  'currentPdfPath' | 'availablePdfOptions' | 'onCurrentPdfPathChange'
>) {
  const l = useLocaleText();
  const selectedPdfOption =
    availablePdfOptions.find((option) => option.path === currentPdfPath) ??
    availablePdfOptions[0] ??
    null;

  if (availablePdfOptions.length > 1) {
    return (
      <label className="pq-input flex h-9 min-w-[120px] max-w-[220px] items-center gap-2 px-2.5 text-xs text-[var(--pq-text-muted)] 2xl:min-w-[200px] 2xl:max-w-[340px]">
        <span className="hidden shrink-0 text-pq-xs font-medium text-[var(--pq-text-faint)] 2xl:inline">
          {l('PDF 版本', 'PDF Version')}
        </span>
        <div className="relative min-w-0 flex-1">
          <select
            value={currentPdfPath || availablePdfOptions[0]?.path || ''}
            onChange={(event) => onCurrentPdfPathChange(event.target.value)}
            title={selectedPdfOption?.label || ''}
            className="block w-full min-w-0 appearance-none truncate bg-transparent pr-6 text-xs leading-5 text-[var(--pq-text)] outline-none sm:text-pq-base"
          >
            {availablePdfOptions.map((option) => (
              <option key={option.path} value={option.path}>
                {option.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--pq-text-faint)]"
            strokeWidth={1.8}
          />
        </div>
      </label>
    );
  }

  return null;
}

export function ReaderWorkspaceHeader({
  workspaceId,
  readingPage,
  onJumpToPage,
  documentTitle,
  documentCreators,
  documentYear,
  currentPdfName,
  currentPdfPath,
  availablePdfOptions,
  workspaceStage,
  onStageChange,
  onCurrentPdfPathChange,
  onEnterImmersive,
  headerCollapsed,
  onToggleHeaderCollapsed,
}: ReaderWorkspaceHeaderProps) {
  const l = useLocaleText();
  const creators = /^unknown authors?$/i.test(documentCreators?.trim() || '') ? '' : documentCreators;
  const details = [creators, documentYear].filter(Boolean).join(' · ');

  return (
    <div
      className={cn(
        'pq-reader-header-container relative z-20 overflow-visible border-b border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] transition-[padding] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
        headerCollapsed ? 'px-3 py-1.5 sm:px-4' : 'px-3 py-2 sm:px-4',
      )}
    >
      <div className="pq-reader-header-grid grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 xl:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="min-w-0">
          <div
            className={cn(
              'rx-reader-title truncate font-semibold tracking-tight text-[var(--pq-text)] transition-[font-size] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
              headerCollapsed ? 'text-pq-base' : 'text-pq-md sm:text-pq-md',
            )}
            title={documentTitle}
          >
            {documentTitle}
          </div>
          <div
            className={cn(
              'grid transition-[grid-template-rows,opacity,margin] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
              headerCollapsed ? 'mt-0 grid-rows-[0fr] opacity-0' : 'mt-0.5 grid-rows-[1fr] opacity-100',
            )}
            aria-hidden={headerCollapsed}
          >
            <div className="flex min-h-0 min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-pq-sm text-[var(--pq-text-muted)]">
              {details && <span className="truncate" title={details}>{details}</span>}
              {currentPdfName && <span className={cn('pq-reader-header-file truncate text-[var(--pq-text-faint)]', details && 'hidden md:inline')} title={currentPdfName}>
                {details && '· '}{currentPdfName}
              </span>}
            </div>
          </div>
        </div>

        <div className="pq-reader-header-controls flex flex-wrap items-center justify-end gap-1.5 xl:contents">
          <div className="flex shrink-0 items-center gap-1.5">
            <HeaderStageTabs
              workspaceStage={workspaceStage}
              onStageChange={onStageChange}
            />
          </div>

          <div className="flex shrink-0 flex-nowrap items-center justify-end gap-1.5">
            {workspaceStage === 'reading' ? (
              <HeaderPdfVersionControl
                currentPdfPath={currentPdfPath}
                availablePdfOptions={availablePdfOptions}
                onCurrentPdfPathChange={onCurrentPdfPathChange}
              />
            ) : null}

            {workspaceStage === 'reading' && onJumpToPage && readingPage && (
              <SlipButton key={workspaceId} workspaceId={workspaceId} page={readingPage} title={documentTitle} onJump={onJumpToPage} />
            )}

            {workspaceStage === 'reading' ? (
              <button
                type="button"
                onClick={onEnterImmersive}
                className="pq-button h-7 min-w-7 px-2 text-pq-sm"
                title={l('沉浸阅读', 'Immersive Reading') + ' · Alt+I'}
                aria-keyshortcuts="Alt+I"
                aria-label={l('沉浸阅读', 'Immersive Reading')}
              >
                <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span className="hidden 2xl:inline">{l('沉浸', 'Immersive')}</span>
              </button>
            ) : null}

            <button
              type="button"
              onClick={onToggleHeaderCollapsed}
              aria-expanded={!headerCollapsed}
              className="pq-button h-7 min-w-7 px-2 text-pq-sm"
              title={headerCollapsed ? l('展开工具栏', 'Expand Toolbar') : l('收起工具栏', 'Collapse Toolbar')}
            >
              {headerCollapsed ? (
                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.8} />
              )}
              <span className="hidden 2xl:inline">
                {headerCollapsed ? l('展开', 'Expand') : l('收起', 'Collapse')}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
