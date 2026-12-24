import { ArrowRight, FileText } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { PaperSummary, PositionedMineruBlock } from '../../types/reader';
import { SummaryPanel } from './AssistantSidebar';
import type { ReaderWorkspaceDocument } from './readerWorkspaceShared';

export interface ReaderWorkspaceOverviewProps {
  currentDocument: ReaderWorkspaceDocument;
  selectedSectionTitle: string;
  currentPdfName: string;
  currentJsonName: string;
  loading: boolean;
  translating: boolean;
  translationCancelling: boolean;
  blocks: PositionedMineruBlock[];
  translationProgressCompleted: number;
  translationProgressTotal: number;
  paperSummary: PaperSummary | null;
  paperSummaryLoading: boolean;
  paperSummaryError: string;
  onGenerateSummary: () => void;
  onEnterReading: () => void;
  onOpenMineruJson: () => void;
  onCloudParse: () => void;
  onTranslateDocument: () => void;
  onCancelTranslateDocument: () => void;
  aiConfigured: boolean;
}

export function ReaderWorkspaceOverview({
  currentDocument,
  selectedSectionTitle,
  currentPdfName,
  loading,
  blocks,
  paperSummary,
  paperSummaryLoading,
  paperSummaryError,
  onGenerateSummary,
  onEnterReading,
  aiConfigured,
}: ReaderWorkspaceOverviewProps) {
  const l = useLocaleText();
  const sourceLabel =
    currentDocument.source === 'standalone'
      ? l('独立文献', 'Standalone')
      : selectedSectionTitle || l('本地文库', 'Library');

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto max-w-[820px]">
        <header className="border-b border-[var(--pq-border)] pb-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h2 className="text-[21px] font-semibold leading-[1.35] tracking-tight text-[var(--pq-text)] sm:text-[24px]">
                {currentDocument.title}
              </h2>
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--pq-text-muted)]">
                <span>{currentDocument.creators || l('未知作者', 'Unknown Author')}</span>
                {currentDocument.year ? <span>· {currentDocument.year}</span> : null}
                <span>· {sourceLabel}</span>
                {currentPdfName ? (
                  <span className="inline-flex max-w-[280px] items-center gap-1 text-[var(--pq-text-faint)]" title={currentPdfName}>
                    <span>·</span>
                    <FileText className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                    <span className="truncate">{currentPdfName}</span>
                  </span>
                ) : loading ? (
                  <span className="text-[var(--pq-text-faint)]">· {l('加载中…', 'Loading…')}</span>
                ) : (
                  <span className="text-[var(--pq-text-faint)]">· {l('未加载 PDF', 'No PDF')}</span>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onEnterReading}
              className="pq-button-primary h-8 shrink-0 gap-1.5 px-3.5 text-[12.5px]"
            >
              <span>{l('进入阅读', 'Read PDF')}</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.9} />
            </button>
          </div>
        </header>

        <div data-tour="ai-summary" className="pt-6">
          <SummaryPanel
            paperSummary={paperSummary}
            loading={paperSummaryLoading}
            error={paperSummaryError}
            hasBlocks={Boolean(currentPdfName) || blocks.length > 0}
            aiConfigured={aiConfigured}
            onGenerateSummary={onGenerateSummary}
          />
        </div>
      </div>
    </div>
  );
}
