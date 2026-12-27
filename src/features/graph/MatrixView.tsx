import { useEffect, useMemo, useState } from 'react';
import { MarkdownPreview } from '../reader/assistantSidebarPrimitives';
import {
  BookOpen,
  Check,
  Columns2,
  Copy,
  Download,
  Loader2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { emitOpenPreferences } from '../../app/appEvents';
import { MODEL_PRESETS_UPDATED_EVENT } from '../reader/readerShared';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import type { LiteratureCategory, LiteraturePaper } from '../../types/library';
import { ccfBadgeClassName } from '../../utils/ccfRank';
import { cn } from '../../utils/cn';
import { isModelPresetConfigured } from '../reader/readerShared';
import { resolveGraphAiPreset, runMatrixAiComparison } from './graphAi';
import {
  buildMatrixMarkdown,
  matrixEvidence,
  type MatrixAiParsedResult,
  extractMatrixRow,
  formatVenueBadge,
  type MatrixRowData,
} from './graphUtils';

interface MatrixViewProps {
  papers: LiteraturePaper[];
  categories: LiteratureCategory[];
  selectedPaperIds: string[];
  onChangeSelectedPaperIds: (next: string[]) => void;
  egoPaperIds: string[];
  onOpenPaper: (paperId: string) => void;
  onSplitPaper: (paperId: string) => void;
}

type EditableColumnKey = 'problem' | 'method' | 'benchmark' | 'limitations';

type RowOverrideMap = Record<string, Partial<Pick<MatrixRowData, EditableColumnKey>>>;

export function MatrixView({
  papers,
  categories,
  selectedPaperIds,
  onChangeSelectedPaperIds,
  egoPaperIds,
  onOpenPaper,
  onSplitPaper,
}: MatrixViewProps) {
  const locale = useAppLocale();
  const l = useLocaleText();
  const [pickerOpen, setPickerOpen] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [rowOverrides, setRowOverrides] = useState<RowOverrideMap>({});
  const [comparison, setComparison] = useState<{ key: string; result: MatrixAiParsedResult } | null>(null);
  const [aiWorking, setAiWorking] = useState(false);
  const [aiError, setAiError] = useState('');
  const [missingModel, setMissingModel] = useState(false);

  useEffect(() => {
    const clearMissing = () => setMissingModel(false);
    window.addEventListener(MODEL_PRESETS_UPDATED_EVENT, clearMissing);
    return () => window.removeEventListener(MODEL_PRESETS_UPDATED_EVENT, clearMissing);
  }, []);
  const [copied, setCopied] = useState(false);
  const [editingCell, setEditingCell] = useState<{ paperId: string; col: EditableColumnKey } | null>(null);
  const [editingValue, setEditingValue] = useState('');

  const paperById = useMemo(() => new Map(papers.map((p) => [p.id, p])), [papers]);
  const selectedSet = useMemo(() => new Set(selectedPaperIds), [selectedPaperIds]);

  const userCategories = useMemo(
    () => categories.filter((c) => !c.isSystem),
    [categories],
  );

  const filteredPickerPapers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return papers.filter((p) => {
      if (categoryFilter !== 'all' && !(p.categoryIds ?? []).includes(categoryFilter)) {
        return false;
      }
      if (!q) return true;
      const hay = [
        p.title,
        p.translatedTitle ?? '',
        p.publication ?? '',
        p.year ?? '',
        ...(p.authors ?? []).map((a) => a.name),
        ...(p.tags ?? []).map((t) => t.name),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [categoryFilter, papers, search]);

  const selectedPapers = useMemo(
    () =>
      selectedPaperIds
        .map((id) => paperById.get(id))
        .filter((p): p is LiteraturePaper => Boolean(p)),
    [paperById, selectedPaperIds],
  );

  const evidence = useMemo(() => matrixEvidence(selectedPapers, locale), [selectedPapers, locale]);
  const currentResult = comparison?.key === evidence.key ? comparison.result : undefined;
  const coverage = l(
    'AI 读取前 ' + evidence.count + ' 篇的题录、摘要、概览和笔记摘录' +
      (evidence.metadataOnly ? '，其中 ' + evidence.metadataOnly + ' 篇只有题录' : ''),
    'AI uses metadata, abstract, summary and note excerpts for the first ' + evidence.count +
      (evidence.metadataOnly ? ' (' + evidence.metadataOnly + ' metadata only)' : ''),
  );
  const aiSynthesis = currentResult?.synthesis ?? '';
  const exportSynthesis = aiSynthesis ? '> ' + coverage + '\n\n' + aiSynthesis : '';
  const rows = useMemo<MatrixRowData[]>(() => selectedPapers.map(paper => {
    const ai = currentResult?.rows[paper.id];
    return extractMatrixRow(paper, { ...ai, ...rowOverrides[paper.id], aiEnhanced: Boolean(ai) }, locale);
  }), [locale, currentResult, rowOverrides, selectedPapers]);

  const togglePaper = (paperId: string) => {
    if (selectedSet.has(paperId)) {
      onChangeSelectedPaperIds(selectedPaperIds.filter((id) => id !== paperId));
    } else {
      onChangeSelectedPaperIds([...selectedPaperIds, paperId]);
    }
  };

  const selectRecentPapers = () => {
    onChangeSelectedPaperIds(papers.slice(0, 4).map((p) => p.id));
  };

  const importFromEgo = () => {
    if (egoPaperIds.length === 0) return;
    const merged = Array.from(new Set([...selectedPaperIds, ...egoPaperIds])).slice(0, 12);
    onChangeSelectedPaperIds(merged);
  };

  const handleRunAiComparison = async () => {
    if (selectedPapers.length < 2) {
      setAiError(l('请至少勾选 2 篇文献后再执行 AI 对比。', 'Select at least 2 papers to run AI comparison.'));
      return;
    }
    setAiWorking(true);
    setAiError('');
    setMissingModel(false);
    try {
      const { preset } = await resolveGraphAiPreset();
      if (!preset || !isModelPresetConfigured(preset)) {
        setMissingModel(true);
        setAiWorking(false);
        return;
      }
      const result = await runMatrixAiComparison({
        preset,
        papers: selectedPapers.slice(0, 12),
        locale,
      });
      // An answer settling after a selection change cannot leak into a different matrix.
      setComparison({ key: evidence.key, result });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiWorking(false);
    }
  };

  const handleCopyMarkdown = async () => {
    const md = buildMatrixMarkdown(rows, exportSynthesis, locale);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setAiError(l('复制到剪贴板失败', 'Failed to copy Markdown'));
    }
  };

  const handleDownloadMarkdown = () => {
    const md = buildMatrixMarkdown(rows, exportSynthesis, locale);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const stamp = new Date().toISOString().slice(0, 10);
    a.download = `readex-comparison-matrix-${stamp}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const startCellEdit = (paperId: string, col: EditableColumnKey, currentVal: string) => {
    setEditingCell({ paperId, col });
    setEditingValue(currentVal);
  };

  const commitCellEdit = () => {
    if (!editingCell) return;
    const { paperId, col } = editingCell;
    setRowOverrides((prev) => ({
      ...prev,
      [paperId]: {
        ...prev[paperId],
        [col]: editingValue.trim(),
      },
    }));
    setEditingCell(null);
  };

  const columns: Array<{ key: EditableColumnKey; zh: string; en: string }> = [
    { key: 'problem', zh: '核心问题', en: 'Core Problem' },
    { key: 'method', zh: '核心方法', en: 'Methodology' },
    { key: 'benchmark', zh: '实验基准', en: 'Benchmarks & Eval' },
    { key: 'limitations', zh: '局限性', en: 'Limitations' },
  ];

  return (
    <div className="flex h-full min-h-0 bg-[var(--pq-bg-primary)]">
      {/* Left Paper Picker Rail */}
      {pickerOpen ? (
        <aside className="flex w-[276px] shrink-0 flex-col border-r border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
          <div className="border-b border-[var(--pq-border-subtle)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-pq-base font-semibold text-[var(--pq-text)]">
                {l('勾选待对比文献', 'Select Papers')}
                <span className="ml-1.5 text-pq-xs font-normal tabular-nums text-[var(--pq-text-faint)]">
                  ({selectedPaperIds.length})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="pq-icon-button h-6 w-6"
                aria-label={l('收起列表', 'Collapse picker')}
              >
                <PanelLeftClose className="h-3.5 w-3.5" />
              </button>
            </div>

            <label className="pq-input mt-2 flex h-7 items-center gap-1.5 px-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={l('搜索文库文献…', 'Search library…')}
                className="min-w-0 flex-1 bg-transparent text-pq-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
              />
            </label>

            {userCategories.length > 0 ? (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="pq-input mt-1.5 h-7 w-full px-2 text-pq-sm text-[var(--pq-text)]"
              >
                <option value="all">{l('全部文件夹', 'All folders')}</option>
                {userCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            ) : null}

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {egoPaperIds.length > 0 ? (
                <button
                  type="button"
                  onClick={importFromEgo}
                  className="pq-button h-6 px-2 text-pq-xs"
                >
                  {l(`导入图谱子图 (${egoPaperIds.length})`, `Import Ego (${egoPaperIds.length})`)}
                </button>
              ) : null}
              <button
                type="button"
                onClick={selectRecentPapers}
                className="pq-button h-6 px-2 text-pq-xs"
              >
                {l('最近 4 篇', 'Recent 4')}
              </button>
              {selectedPaperIds.length > 0 ? (
                <button
                  type="button"
                  onClick={() => onChangeSelectedPaperIds([])}
                  className="pq-button h-6 px-2 text-pq-xs text-[var(--pq-text-muted)]"
                >
                  {l('清空', 'Clear')}
                </button>
              ) : null}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {filteredPickerPapers.length === 0 ? (
              <div className="px-2 py-6 text-center text-pq-sm text-[var(--pq-text-faint)]">
                {l('无匹配文献', 'No matching papers')}
              </div>
            ) : (
              <div className="space-y-1">
                {filteredPickerPapers.map((paper) => {
                  const checked = selectedSet.has(paper.id);
                  const badge = formatVenueBadge(paper);
                  return (
                    <label
                      key={paper.id}
                      className={cn(
                        'flex cursor-pointer items-start gap-2 rounded-[var(--pq-radius-md)] border px-2.5 py-2 transition-colors',
                        checked
                          ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)]'
                          : 'border-transparent hover:bg-[var(--pq-hover)]',
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePaper(paper.id)}
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--pq-accent)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 text-pq-sm font-medium leading-[1.35] text-[var(--pq-text)]">
                          {paper.title}
                        </div>
                        {badge.compactBadge ? (
                          <div className="mt-0.5 truncate text-pq-xs text-[var(--pq-text-faint)]">
                            {badge.compactBadge}
                          </div>
                        ) : null}
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </aside>
      ) : null}

      {/* Main Matrix Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Matrix Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-4 py-2">
          <div className="flex items-center gap-2">
            {!pickerOpen ? (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="pq-button h-7 gap-1.5 px-2.5 text-pq-sm"
              >
                <PanelLeftOpen className="h-3.5 w-3.5" />
                <span>{l('选择文献', 'Pick Papers')}</span>
              </button>
            ) : null}
            <span className="text-pq-sm font-medium text-[var(--pq-text)]">
              {l(`已选 ${rows.length} 篇文献`, `${rows.length} papers selected`)}
            </span>
            <span className="hidden text-pq-xs text-[var(--pq-text-faint)] sm:inline">
              {l('· 双击任意单元格可手动微调', '· Double-click any cell to edit')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={aiWorking || rows.length < 2}
              onClick={() => void handleRunAiComparison()}
              className="pq-button-primary h-7 gap-1.5 px-3 text-pq-sm disabled:opacity-45"
            >
              {aiWorking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>
                {aiWorking
                  ? l('AI 分析中…', 'Analyzing…')
                  : l('一键 AI 综合对比', 'AI Deep Compare')}
              </span>
            </button>

            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => void handleCopyMarkdown()}
              className="pq-button h-7 gap-1.5 px-2.5 text-pq-sm disabled:opacity-40"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--pq-success)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? l('已复制', 'Copied') : l('复制 Markdown', 'Copy MD')}</span>
            </button>

            <button
              type="button"
              disabled={rows.length === 0}
              onClick={handleDownloadMarkdown}
              className="pq-button h-7 gap-1.5 px-2.5 text-pq-sm disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{l('导出 .md', 'Export .md')}</span>
            </button>
          </div>
        </div>

        {/* Status banners */}
        {selectedPapers.length >= 2 && (
          <div className="shrink-0 px-4 pb-2 text-pq-xs text-[var(--pq-text-muted)]">{coverage}</div>
        )}
        {selectedPapers.length > 12 ? (
          <div className="border-b border-[var(--pq-border)] bg-[var(--pq-warning-bg)] px-4 py-2 text-pq-sm text-[var(--pq-warning)]">
            {l(
              `已选 ${selectedPapers.length} 篇文献，一键 AI 综合对比最多仅分析前 12 篇（已手动编辑的单元格不会被覆盖）。`,
              `${selectedPapers.length} papers selected. AI Deep Compare analyzes only the first 12 papers (manually edited cells are preserved).`,
            )}
          </div>
        ) : null}

        {missingModel ? (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--pq-border)] bg-[var(--pq-warning-bg)] px-4 py-2 text-pq-sm text-[var(--pq-warning)]">
            <span>{l('尚未配置可用的 AI 模型，请先在设置中配置模型后再使用一键 AI 对比。', 'No AI model configured yet. Configure a model in Settings to run AI comparison.')}</span>
            <button
              type="button"
              onClick={() => emitOpenPreferences('models')}
              className="pq-button h-6 px-2 text-pq-xs"
            >
              {l('打开模型设置', 'Model Settings')}
            </button>
          </div>
        ) : null}

        {aiError ? (
          <div className="flex items-center justify-between gap-2 border-b border-rose-500/30 bg-[var(--pq-error-bg)] px-4 py-2 text-pq-sm text-[var(--pq-error)]">
            <span className="truncate">{aiError}</span>
            <button type="button" onClick={() => setAiError('')} className="shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {/* Content scroll container */}
        <div className="min-h-0 flex-1 overflow-auto p-4">
          {rows.length === 0 ? (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center rounded-[var(--pq-radius-lg)] border border-dashed border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-8 text-center">
              <Sparkles className="h-7 w-7 text-[var(--pq-accent)]" strokeWidth={1.75} />
              <div className="mt-3 text-pq-base font-semibold text-[var(--pq-text)]">
                {l('从左侧勾选多篇文献开始横向对比', 'Select multiple papers to compare side-by-side')}
              </div>
              <p className="mt-1 max-w-md text-pq-sm text-[var(--pq-text-muted)]">
                {l(
                  '系统会自动提炼核心问题、核心方法、实验基准与局限性，支持一键调用 AI 生成综合对比并导出为 Markdown 表格。',
                  'Automatically structure core problems, methods, benchmarks, and limitations, then run one-click AI synthesis and export to Markdown.',
                )}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {papers.length > 0 ? (
                  <button
                    type="button"
                    onClick={selectRecentPapers}
                    className="pq-button-primary h-8 px-3.5 text-pq-sm"
                  >
                    {l('快速选取最近 4 篇文献', 'Quick-pick 4 recent papers')}
                  </button>
                ) : null}
                {egoPaperIds.length > 0 ? (
                  <button
                    type="button"
                    onClick={importFromEgo}
                    className="pq-button h-8 px-3.5 text-pq-sm"
                  >
                    {l(`导入图谱聚焦子图 (${egoPaperIds.length})`, `Import focused Ego subgraph (${egoPaperIds.length})`)}
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Structured Comparison Table */}
              <div className="overflow-x-auto rounded-[var(--pq-radius-lg)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
                <table className="w-full min-w-[920px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[var(--pq-border)] bg-[var(--pq-surface-2)] text-pq-sm font-semibold text-[var(--pq-text-muted)]">
                      <th className="sticky left-0 z-10 w-[240px] border-r border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-3.5 py-2.5">
                        {l('论文 / 年份 / 会议期刊', 'Paper / Year / Venue')}
                      </th>
                      {columns.map((col) => (
                        <th
                          key={col.key}
                          className="w-[180px] border-r border-[var(--pq-border-subtle)] px-3.5 py-2.5 last:border-r-0"
                        >
                          {locale === 'en-US' ? col.en : col.zh}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--pq-border-subtle)] text-pq-sm">
                    {rows.map((row) => (
                      <tr
                        key={row.paperId}
                        className="group transition-colors hover:bg-[var(--pq-hover)]"
                      >
                        {/* Sticky Paper Info Column */}
                        <td className="sticky left-0 z-10 border-r border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-3.5 py-3 align-top group-hover:bg-[var(--pq-surface-2)]">
                          <div className="flex items-start justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenPaper(row.paperId)}
                              className="line-clamp-2 text-left text-pq-base font-semibold leading-[1.38] text-[var(--pq-text)] hover:text-[var(--pq-accent)]"
                            >
                              {row.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => togglePaper(row.paperId)}
                              title={l('移除', 'Remove')}
                              className="shrink-0 rounded p-0.5 text-[var(--pq-text-faint)] opacity-0 transition-opacity hover:bg-[var(--pq-hover)] hover:text-[var(--pq-danger)] group-hover:opacity-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="mt-1.5 flex flex-wrap items-center gap-1">
                            {row.year !== '—' ? (
                              <span className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-semibold tabular-nums text-[var(--pq-text-muted)]">
                                {row.year}
                              </span>
                            ) : null}
                            {row.venue !== '—' ? (
                              <span className="max-w-[110px] truncate rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs text-[var(--pq-text-muted)]">
                                {row.venue}
                              </span>
                            ) : null}
                            {row.ccfTier ? (
                              <span
                                className={cn(
                                  'rounded-[var(--pq-radius-sm)] border px-1 py-0.5 text-pq-xs font-semibold leading-none',
                                  ccfBadgeClassName(row.ccfTier),
                                )}
                              >
                                CCF {row.ccfTier}
                              </span>
                            ) : null}
                            {row.aiEnhanced ? (
                              <span className="inline-flex items-center gap-0.5 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-1 py-0.5 text-pq-xs font-semibold text-[var(--pq-accent)]">
                                <Sparkles className="h-2.5 w-2.5" />
                                AI
                              </span>
                            ) : null}
                          </div>

                          <div className="mt-1 truncate text-pq-xs text-[var(--pq-text-faint)]">
                            {row.authors}
                          </div>

                          <div className="mt-2 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenPaper(row.paperId)}
                              className="inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] px-1.5 py-0.5 text-pq-xs text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
                            >
                              <BookOpen className="h-2.5 w-2.5" />
                              {l('阅读', 'Read')}
                            </button>
                            <button
                              type="button"
                              onClick={() => onSplitPaper(row.paperId)}
                              className="inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] px-1.5 py-0.5 text-pq-xs text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
                            >
                              <Columns2 className="h-2.5 w-2.5" />
                              {l('分屏', 'Split')}
                            </button>
                          </div>
                        </td>

                        {/* 4 Structured Comparison Columns */}
                        {columns.map((col) => {
                          const isEditing =
                            editingCell?.paperId === row.paperId && editingCell.col === col.key;
                          const cellVal = row[col.key];
                          return (
                            <td
                              key={col.key}
                              onDoubleClick={() => startCellEdit(row.paperId, col.key, cellVal)}
                              className="border-r border-[var(--pq-border-subtle)] px-3.5 py-3 align-top leading-[1.55] text-[var(--pq-text-muted)] last:border-r-0"
                            >
                              {isEditing ? (
                                <textarea
                                  autoFocus
                                  rows={3}
                                  value={editingValue}
                                  onChange={(e) => setEditingValue(e.target.value)}
                                  onBlur={commitCellEdit}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape') setEditingCell(null);
                                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                                      commitCellEdit();
                                    }
                                  }}
                                  className="pq-input w-full resize-y p-1.5 text-pq-sm text-[var(--pq-text)]"
                                />
                              ) : (
                                <div className="whitespace-pre-wrap break-words">{cellVal}</div>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* AI Comprehensive Synthesis Card */}
              {aiSynthesis ? (
                <section className="rounded-[var(--pq-radius-lg)] border border-[var(--pq-accent-border)] bg-[var(--pq-surface-1)] p-4">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-pq-base font-semibold text-[var(--pq-text)]">
                      <Sparkles className="h-4 w-4 text-[var(--pq-accent)]" />
                      <span>{l('AI 综合对比与研究空白总结', 'AI Synthesis & Research Gaps')}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyMarkdown()}
                      className="pq-button h-7 gap-1 px-2 text-pq-xs"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{l('复制完整 Markdown', 'Copy Full MD')}</span>
                    </button>
                  </div>
                  <div className="text-pq-base text-[var(--pq-text)]">
                    <MarkdownPreview content={aiSynthesis} />
                  </div>
                </section>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
