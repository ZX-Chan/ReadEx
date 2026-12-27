import { Component, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';
import rehypeKatex from 'rehype-katex';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import 'katex/dist/katex.min.css';
import { Bot, Languages, PanelRightClose, Quote, Sparkles } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { PaperSummary, SelectedExcerpt } from '../../types/reader';
import { cn } from '../../utils/cn';
import { normalizeMarkdownMath } from '../../utils/markdown';

function SectionCard({
  title,
  description,
  icon,
  children,
  actions,
  className,
  contentClassName,
}: {
  title: string;
  description?: string;
  icon?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  return (
    <section
      className={cn(
        'pq-card overflow-hidden',
        className,
      )}
    >
      <div className="pq-reader-sidebar-card-header flex flex-col gap-3 border-b border-[var(--pq-border)] px-4 py-3.5 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-2.5">
            {icon ? (
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--pq-radius-md)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]">
                {icon}
              </span>
            ) : null}
            <div className="min-w-0 flex-1">
              <div className="break-words text-sm font-semibold leading-5 text-[var(--pq-text)]">{title}</div>
              {description ? (
                <div className="mt-0.5 text-xs leading-5 text-[var(--pq-text-muted)]">{description}</div>
              ) : null}
            </div>
          </div>
        </div>
        {actions ? <div className="pq-reader-sidebar-card-actions min-w-0 shrink-0 xl:max-w-[58%]">{actions}</div> : null}
      </div>
      <div className={cn('px-4 py-3.5', contentClassName)}>{children}</div>
    </section>
  );
}

function StatusBadge({
  children,
  tone = 'neutral',
}: {
  children: ReactNode;
  tone?: 'neutral' | 'accent' | 'success';
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-pq-xs font-medium',
        tone === 'neutral' && 'border-[var(--pq-border)] bg-[var(--pq-surface-2)] text-[var(--pq-text-muted)]',
        tone === 'accent' && 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
        tone === 'success' && 'border-emerald-500/25 bg-[var(--pq-success-bg)] text-[var(--pq-success)]',
      )}
    >
      {children}
    </span>
  );
}

function HintPanel({
  icon,
  children,
  className,
}: {
  icon: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'rounded-[var(--pq-radius-md)] border border-dashed border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-4 py-3.5 text-sm leading-6 text-[var(--pq-text-muted)]',
        className,
      )}
    >
      <div className="mb-1.5 flex items-center gap-2 text-[var(--pq-text)]">{icon}</div>
      {children}
    </div>
  );
}

function formatMarkdownError(error: unknown) {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  return String(error || 'Unknown markdown render error');
}

class MarkdownRenderBoundary extends Component<
  {
    children: ReactNode;
    fallback: ReactNode;
    resetKey: string;
  },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidUpdate(previousProps: { resetKey: string }) {
    if (previousProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false });
    }
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function MarkdownFallback({
  content,
  error,
}: {
  content: string;
  error?: string;
}) {
  const l = useLocaleText();

  return (
    <div className="space-y-3">
      {error ? (
        <div className="rounded-[var(--pq-radius-md)] border border-amber-500/30 bg-[var(--pq-warning-bg)] px-3 py-2 text-xs leading-5 text-[var(--pq-warning)]">
          {l('Markdown 预览暂时无法渲染，已切换为纯文本预览。', 'Markdown preview failed and fell back to plain text.')}
          <div className="mt-1 break-all opacity-80">{error}</div>
        </div>
      ) : null}
      <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-4 py-3 text-sm leading-7 text-[var(--pq-text-secondary)]">
        {content}
      </pre>
    </div>
  );
}

// Keep words and decimal numbers intact. Only the table should scroll in a narrow sidebar.
const MarkdownTable: NonNullable<Components['table']> = ({ node: _node, ...props }) => (
  <div className="pq-markdown-table my-3 max-w-full overflow-x-auto rounded-[var(--pq-radius-md)]">
    <table {...props} />
  </div>
);

function MarkdownPreview({
  content,
  className,
  normalizeMath = true,
  components,
}: {
  content: string;
  className?: string;
  normalizeMath?: boolean;
  components?: Components;
}) {
  const normalized = useMemo(() => {
    try {
      return {
        content: normalizeMath ? normalizeMarkdownMath(content) : content,
        error: '',
      };
    } catch (error) {
      return {
        content,
        error: formatMarkdownError(error),
      };
    }
  }, [content, normalizeMath]);

  if (normalized.error) {
    return <MarkdownFallback content={content} error={normalized.error} />;
  }

  const fallback = <MarkdownFallback content={content} />;

  return (
    <MarkdownRenderBoundary resetKey={normalized.content} fallback={fallback}>
      <ReactMarkdown
        className={cn(
          'max-w-none space-y-3 text-sm leading-7 text-[var(--pq-text-secondary)]',
          '[&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:border-b [&_h1]:border-[var(--pq-border)] [&_h1]:pb-2 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:leading-tight [&_h1]:text-[var(--pq-text)]',
          '[&_h2]:mb-2.5 [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:leading-tight [&_h2]:text-[var(--pq-text)]',
          '[&_h3]:mb-2 [&_h3]:mt-3.5 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-[var(--pq-text)]',
          '[&_h4]:mb-1.5 [&_h4]:mt-3 [&_h4]:text-sm [&_h4]:font-semibold [&_h4]:text-[var(--pq-text)]',
          '[&_p]:my-2 [&_p]:leading-7 [&_strong]:font-semibold [&_strong]:text-[var(--pq-text)] [&_em]:text-[var(--pq-text-secondary)]',
          '[&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_li]:pl-1',
          '[&_blockquote]:my-3 [&_blockquote]:rounded-r-lg [&_blockquote]:border-l-4 [&_blockquote]:border-[var(--pq-accent-border)] [&_blockquote]:bg-[var(--pq-accent-soft)] [&_blockquote]:py-2 [&_blockquote]:pl-4 [&_blockquote]:pr-3 [&_blockquote]:text-[var(--pq-text-secondary)]',
          '[&_code]:rounded [&_code]:bg-[var(--pq-surface-2)] [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.88em] [&_code]:text-[var(--pq-accent)]',
          '[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-[var(--pq-radius-md)] [&_pre]:border [&_pre]:border-[var(--pq-border)] [&_pre]:bg-[var(--pq-bg-secondary)] [&_pre]:p-3.5 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-[var(--pq-text)]',
          '[&_a]:font-medium [&_a]:text-[var(--pq-accent)] [&_a]:underline [&_a]:underline-offset-2',
          '[&_table]:break-normal [&_table]:tabular-nums [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[var(--pq-border)] [&_th]:bg-[var(--pq-surface-2)] [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-semibold [&_th]:text-[var(--pq-text)] [&_td]:border [&_td]:border-[var(--pq-border)] [&_td]:px-2 [&_td]:py-1.5',
          '[&_hr]:my-4 [&_hr]:border-[var(--pq-border)] [&_.katex]:text-[var(--pq-text)] [&_.katex-display]:my-4 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-2',
          className,
        )}
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { strict: 'ignore', throwOnError: false }]]}
        components={{ table: MarkdownTable, ...components }}
      >
        {normalized.content}
      </ReactMarkdown>
    </MarkdownRenderBoundary>
  );
}

type SummaryTabKey =
  | 'overview'
  | 'background'
  | 'problem'
  | 'approach'
  | 'experiment'
  | 'findings'
  | 'conclusion'
  | 'limitations';

function SummaryPanel({
  paperSummary,
  loading,
  error,
  hasBlocks,
  aiConfigured,
  compact = false,
  onGenerateSummary,
}: {
  paperSummary: PaperSummary | null;
  loading: boolean;
  error: string;
  hasBlocks: boolean;
  aiConfigured: boolean;
  compact?: boolean;
  onGenerateSummary: () => void;
}) {
  const l = useLocaleText();
  const [activeTab, setActiveTab] = useState<SummaryTabKey>('overview');
  const sections = useMemo(
    () =>
      paperSummary
        ? [
            { key: 'overview' as const, label: l('核心概览', 'Overview'), content: paperSummary.overview },
            { key: 'problem' as const, label: l('研究问题', 'Problem'), content: paperSummary.researchProblem },
            { key: 'approach' as const, label: l('核心方法', 'Approach'), content: paperSummary.approach },
            {
              key: 'findings' as const,
              label: l('关键发现', 'Key Findings'),
              content: (paperSummary.keyFindings ?? []).filter(Boolean).map((item) => `- ${item}`).join('\n'),
            },
            { key: 'experiment' as const, label: l('实验设置', 'Experiments'), content: paperSummary.experimentSetup },
            { key: 'background' as const, label: l('研究背景', 'Background'), content: paperSummary.background },
            { key: 'conclusion' as const, label: l('结论', 'Conclusions'), content: paperSummary.conclusions },
            { key: 'limitations' as const, label: l('局限性', 'Limitations'), content: paperSummary.limitations },
          ].filter((section) => section.content.trim().length > 0)
        : [],
    [paperSummary, l],
  );
  const activeCompactSection =
    sections.find((section) => section.key === activeTab) ?? sections[0] ?? null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-pq-md font-semibold text-[var(--pq-text)]">
          <Sparkles className="h-4 w-4 text-[var(--pq-accent)]" strokeWidth={1.8} />
          <span>{compact ? l('论文概览', 'Overview') : l('AI 概览', 'AI Overview')}</span>
        </div>
        <button
          type="button"
          data-tour="generate-summary"
          onClick={onGenerateSummary}
          disabled={loading}
          className="pq-button h-7 px-2.5 text-pq-sm disabled:opacity-60"
        >
          {loading
            ? l('生成中…', 'Generating…')
            : paperSummary
              ? l('重新生成', 'Regenerate')
              : l('生成概览', 'Generate')}
        </button>
      </div>

      {!paperSummary && !hasBlocks ? (
        <div className="rounded-[var(--pq-radius-md)] border border-dashed border-[var(--pq-border)] px-4 py-6 text-center text-pq-base text-[var(--pq-text-faint)]">
          {l('请先加载 PDF', 'Load a PDF first')}
        </div>
      ) : null}

      {!paperSummary && hasBlocks && !aiConfigured ? (
        <div className="rounded-[var(--pq-radius-md)] border border-dashed border-[var(--pq-border)] px-4 py-6 text-center text-pq-base text-[var(--pq-text-muted)]">
          {l('请先在设置中配置 AI 模型', 'Configure an AI model in Settings first')}
        </div>
      ) : null}

      {!paperSummary && hasBlocks && aiConfigured && !loading && !error ? (
        <div className="rounded-[var(--pq-radius-md)] border border-dashed border-[var(--pq-border)] px-4 py-8 text-center text-pq-base text-[var(--pq-text-faint)]">
          {l('暂无概览', 'No overview yet')}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-[var(--pq-radius-md)] bg-[var(--pq-error-bg)] px-3.5 py-2.5 text-pq-base text-[var(--pq-error)]">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2.5">
          <div className="h-4 w-1/3 animate-pulse rounded bg-[var(--pq-surface-2)]" />
          <div className="h-16 animate-pulse rounded-[var(--pq-radius-md)] bg-[var(--pq-surface-2)]" />
          <div className="h-16 animate-pulse rounded-[var(--pq-radius-md)] bg-[var(--pq-surface-2)]" />
        </div>
      ) : null}

      {!loading && paperSummary ? (
        compact ? (
          <div className="space-y-3">
            {paperSummary.keywords.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {paperSummary.keywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-2 py-0.5 text-pq-xs text-[var(--pq-text-muted)]"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-1 border-b border-[var(--pq-border-subtle)] pb-2">
              {sections.map((section) => (
                <button
                  key={section.key}
                  type="button"
                  onClick={() => setActiveTab(section.key)}
                  className={cn(
                    'rounded-[var(--pq-radius-sm)] px-2 py-1 text-pq-sm font-medium transition-colors',
                    activeCompactSection?.key === section.key
                      ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                      : 'bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                  )}
                >
                  {section.label}
                </button>
              ))}
            </div>
            {activeCompactSection ? (
              <MarkdownPreview
                content={activeCompactSection.content}
                className="text-pq-base leading-[1.7] text-[var(--pq-text)]"
              />
            ) : null}
          </div>
        ) : (
          <div className="space-y-6">
            {/* TL;DR + Abstract lead */}
            {paperSummary.overview || paperSummary.abstract ? (
              <section className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border-subtle)] border-l-[3px] border-l-[var(--pq-accent)] bg-[var(--pq-surface-2)] px-5 py-4">
                <div className="mb-1.5 text-pq-xs font-semibold tracking-wide text-[var(--pq-accent)]">
                  {l('一句话 / 核心概览', 'TL;DR')}
                </div>
                <MarkdownPreview
                  content={paperSummary.overview || paperSummary.abstract}
                  className="text-pq-md leading-[1.78] text-[var(--pq-text)]"
                />
                {paperSummary.overview && paperSummary.abstract ? (
                  <details className="mt-3 border-t border-[var(--pq-border-subtle)] pt-2.5">
                    <summary className="cursor-pointer select-none text-pq-sm font-medium text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]">
                      {l('展开原文摘要', 'Show abstract')}
                    </summary>
                    <MarkdownPreview
                      content={paperSummary.abstract}
                      className="mt-2 text-pq-base leading-[1.72] text-[var(--pq-text-muted)]"
                    />
                  </details>
                ) : null}
              </section>
            ) : null}

            {/* Keywords */}
            {paperSummary.keywords.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {paperSummary.keywords.map((kw) => (
                  <span
                    key={kw}
                    className="rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-2 py-0.5 text-pq-sm text-[var(--pq-text-muted)]"
                  >
                    {kw}
                  </span>
                ))}
              </div>
            ) : null}

            {/* Key Findings: numbered scannable takeaways */}
            {(paperSummary.keyFindings ?? []).filter(Boolean).length > 0 ? (
              <section>
                <h3 className="mb-3 text-pq-base font-semibold text-[var(--pq-text)]">
                  {l('关键发现', 'Key Findings')}
                </h3>
                <ol className="grid gap-2.5">
                  {(paperSummary.keyFindings ?? []).filter(Boolean).map((item, idx) => {
                    const colonMatch = item.match(/^([^：:]{2,18}[：:])\s*([\s\S]+)$/);
                    return (
                      <li
                        key={`${idx}-${item.slice(0, 16)}`}
                        className="flex items-start gap-3 rounded-[var(--pq-radius-md)] border border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-3.5 py-2.5"
                      >
                        <span className="mt-[2px] shrink-0 font-mono text-pq-xs font-semibold tabular-nums text-[var(--pq-accent)]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="min-w-0 flex-1 text-pq-base leading-[1.68] text-[var(--pq-text)]">
                          {colonMatch ? (
                            <>
                              <strong className="font-semibold text-[var(--pq-text)]">{colonMatch[1]}</strong>{' '}
                              {colonMatch[2]}
                            </>
                          ) : (
                            item
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ) : null}

            {/* Paired 2-column matrix: Problem vs Approach, Experiments vs Limitations */}
            {paperSummary.researchProblem?.trim() || paperSummary.approach?.trim() ? (
              <div className="grid gap-5 border-t border-[var(--pq-border-subtle)] pt-5 md:grid-cols-2">
                {paperSummary.researchProblem?.trim() ? (
                  <section className="min-w-0">
                    <h3 className="mb-2 text-pq-base font-semibold text-[var(--pq-accent)]">
                      {l('研究问题', 'Problem')}
                    </h3>
                    <MarkdownPreview
                      content={paperSummary.researchProblem}
                      className="text-pq-base leading-[1.72] text-[var(--pq-text)]"
                    />
                  </section>
                ) : null}
                {paperSummary.approach?.trim() ? (
                  <section className="min-w-0">
                    <h3 className="mb-2 text-pq-base font-semibold text-[var(--pq-accent)]">
                      {l('核心方法', 'Approach')}
                    </h3>
                    <MarkdownPreview
                      content={paperSummary.approach}
                      className="text-pq-base leading-[1.72] text-[var(--pq-text)]"
                    />
                  </section>
                ) : null}
              </div>
            ) : null}

            {paperSummary.experimentSetup?.trim() || paperSummary.limitations?.trim() ? (
              <div className="grid gap-5 border-t border-[var(--pq-border-subtle)] pt-5 md:grid-cols-2">
                {paperSummary.experimentSetup?.trim() ? (
                  <section className="min-w-0">
                    <h3 className="mb-2 text-pq-base font-semibold text-[var(--pq-text)]">
                      {l('实验设置', 'Experiments')}
                    </h3>
                    <MarkdownPreview
                      content={paperSummary.experimentSetup}
                      className="text-pq-base leading-[1.72] text-[var(--pq-text-muted)]"
                    />
                  </section>
                ) : null}
                {paperSummary.limitations?.trim() ? (
                  <section className="min-w-0">
                    <h3 className="mb-2 text-pq-base font-semibold text-[var(--pq-warning)]">
                      {l('局限性', 'Limitations')}
                    </h3>
                    <MarkdownPreview
                      content={paperSummary.limitations}
                      className="text-pq-base leading-[1.72] text-[var(--pq-text-muted)]"
                    />
                  </section>
                ) : null}
              </div>
            ) : null}

            {/* Conclusion & Background */}
            {paperSummary.conclusions?.trim() ? (
              <section className="border-t border-[var(--pq-border-subtle)] pt-5">
                <h3 className="mb-2 text-pq-base font-semibold text-[var(--pq-text)]">
                  {l('结论', 'Conclusions')}
                </h3>
                <MarkdownPreview
                  content={paperSummary.conclusions}
                  className="text-pq-base leading-[1.72] text-[var(--pq-text)]"
                />
              </section>
            ) : null}

            {paperSummary.background?.trim() ? (
              <details className="border-t border-[var(--pq-border-subtle)] pt-4">
                <summary className="cursor-pointer select-none text-pq-sm font-medium text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]">
                  {l('展开研究背景', 'Show background')}
                </summary>
                <MarkdownPreview
                  content={paperSummary.background}
                  className="mt-2.5 text-pq-base leading-[1.72] text-[var(--pq-text-muted)]"
                />
              </details>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  );
}

function SelectionPanel({
  selectedExcerpt,
  selectedExcerptTranslation,
  selectedExcerptTranslating,
  selectedExcerptError,
  aiConfigured,
  onAppendSelectedExcerptToQa,
  onTranslateSelectedExcerpt,
  onClearSelectedExcerpt,
  onCollapse,
}: {
  selectedExcerpt: SelectedExcerpt | null;
  selectedExcerptTranslation: string;
  selectedExcerptTranslating: boolean;
  selectedExcerptError: string;
  aiConfigured: boolean;
  onAppendSelectedExcerptToQa: () => void;
  onTranslateSelectedExcerpt: () => void;
  onClearSelectedExcerpt: () => void;
  onCollapse?: () => void;
}) {
  const l = useLocaleText();
  const isPdfBlockExcerpt = selectedExcerpt?.origin === 'pdf-block';

  return (
    <SectionCard
      title={isPdfBlockExcerpt ? l('段落译文', 'Paragraph Translation') : l('划词翻译', 'Selection Translation')}
      description={l(
        isPdfBlockExcerpt
          ? '点击 PDF 段落后可查看缓存译文，并加入问答上下文。'
          : '选中文本后可快速翻译，并加入问答上下文。',
        isPdfBlockExcerpt
          ? 'Click a PDF paragraph to view its cached translation and append it to the QA context.'
          : 'Translate selected text quickly and append it to the QA context.',
      )}
      icon={<Languages className="h-4 w-4" strokeWidth={1.8} />}
      contentClassName="space-y-4"
      actions={
        onCollapse ? (
          <button
            type="button"
            onClick={onCollapse}
            className="pq-icon-button h-8 w-8"
            title={l('收起侧边栏', 'Collapse sidebar')}
            aria-label={l('收起侧边栏', 'Collapse sidebar')}
          >
            <PanelRightClose className="h-4 w-4" strokeWidth={1.8} />
          </button>
        ) : null
      }
    >
      {!selectedExcerpt ? (
        <HintPanel icon={<Quote className="h-4 w-4" strokeWidth={1.8} />}>
          {l(
            '在 PDF 视图中选中文本后，这里会显示选中内容和译文。',
            'Once you select text in the PDF view, the selection and its translation will appear here.',
          )}
        </HintPanel>
      ) : (
        <>
          <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-4 py-3.5">
            <MarkdownPreview content={selectedExcerpt.text} />
          </div>

          {selectedExcerptError ? (
            <div className="rounded-[var(--pq-radius-md)] border border-rose-500/25 bg-[var(--pq-error-bg)] px-4 py-3 text-sm text-[var(--pq-error)]">
              {selectedExcerptError}
            </div>
          ) : null}

          {selectedExcerptTranslating ? (
            <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-4 py-3.5 text-sm text-[var(--pq-accent)]">
              {isPdfBlockExcerpt
                ? l('正在翻译当前段落...', 'Translating this paragraph...')
                : l('正在翻译选中文本...', 'Translating the selected text...')}
            </div>
          ) : selectedExcerptTranslation ? (
            <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-4 py-3.5">
              <MarkdownPreview content={selectedExcerptTranslation} />
            </div>
          ) : aiConfigured ? (
            <HintPanel icon={<Languages className="h-4 w-4" strokeWidth={1.8} />}>
              {isPdfBlockExcerpt
                ? l(
                    '当前段落还没有缓存译文。可以先运行全文翻译，或点击“立即翻译”单独翻译这段。',
                    'This paragraph has no cached translation yet. Run full translation first, or click "Translate Now" for this paragraph.',
                  )
                : l(
                    '当前还没有翻译结果，可以点击“立即翻译”。',
                    'There is no translation yet. Click "Translate Now" to generate one.',
                  )}
            </HintPanel>
          ) : (
            <HintPanel icon={<Bot className="h-4 w-4" strokeWidth={1.8} />}>
              {l('请先配置模型后再使用翻译能力。', 'Configure a model before using translation.')}
            </HintPanel>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onAppendSelectedExcerptToQa}
              className="pq-button-primary h-9 px-3.5 text-xs sm:text-sm"
            >
              {l('加入问答', 'Add to QA')}
            </button>
            <button
              type="button"
              onClick={onTranslateSelectedExcerpt}
              className="pq-button h-9 px-3.5 text-xs sm:text-sm"
            >
              {l('立即翻译', 'Translate Now')}
            </button>
            <button
              type="button"
              onClick={onClearSelectedExcerpt}
              className="pq-button h-9 px-3.5 text-xs sm:text-sm"
            >
              {l('清除', 'Clear')}
            </button>
          </div>
        </>
      )}
    </SectionCard>
  );
}

export { HintPanel, MarkdownPreview, SectionCard, SelectionPanel, StatusBadge, SummaryPanel };
