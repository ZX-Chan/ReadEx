import { useMemo, useState } from 'react';
import {
  BookOpen,
  Columns2,
  GitBranch,
  Link2,
  Network,
  Search,
  Sparkles,
  Table2,
  X,
} from 'lucide-react';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import type { KnowledgeGraphEdge } from '../../types/knowledgeGraph';
import type { LiteratureCategory, LiteraturePaper } from '../../types/library';
import { ccfBadgeClassName } from '../../utils/ccfRank';
import { cn } from '../../utils/cn';
import {
  buildTimelineData,
  describeEdgeReason,
  shortenText,
  type TimelineGrouping,
  type TimelinePaperItem,
} from './graphUtils';

interface TimelineViewProps {
  papers: LiteraturePaper[];
  categories: LiteratureCategory[];
  edges: KnowledgeGraphEdge[];
  isDark: boolean;
  onOpenPaper: (paperId: string) => void;
  onSplitPaper: (paperId: string) => void;
  onLocateInGraph: (paperId: string) => void;
  onAddToMatrix: (paperId: string) => void;
}

export function TimelineView({
  papers,
  categories,
  edges,
  isDark,
  onOpenPaper,
  onSplitPaper,
  onLocateInGraph,
  onAddToMatrix,
}: TimelineViewProps) {
  const locale = useAppLocale();
  const l = useLocaleText();
  const [grouping, setGrouping] = useState<TimelineGrouping>('category');
  const [search, setSearch] = useState('');
  const [compact, setCompact] = useState(false);
  const [selectedPaperId, setSelectedPaperId] = useState<string | null>(null);
  const [hoveredPaperId, setHoveredPaperId] = useState<string | null>(null);

  const timeline = useMemo(
    () => buildTimelineData(papers, categories, edges, grouping, isDark, search, locale),
    [categories, edges, grouping, isDark, locale, papers, search],
  );

  const activeFocusId = selectedPaperId ?? hoveredPaperId;

  const connectedPaperInfo = useMemo(() => {
    const map = new Map<string, { role: 'predecessor' | 'successor' | 'related'; reasons: string[] }>();
    if (!activeFocusId) return map;
    const focusItem = timeline.itemsById.get(activeFocusId);
    const focusYear = focusItem?.year ?? null;

    for (const link of timeline.links) {
      let otherId = '';
      if (link.sourcePaperId === activeFocusId) otherId = link.targetPaperId;
      else if (link.targetPaperId === activeFocusId) otherId = link.sourcePaperId;
      if (!otherId) continue;

      const otherItem = timeline.itemsById.get(otherId);
      const otherYear = otherItem?.year ?? null;
      let role: 'predecessor' | 'successor' | 'related' = 'related';
      if (focusYear && otherYear && otherYear < focusYear) role = 'predecessor';
      else if (focusYear && otherYear && otherYear > focusYear) role = 'successor';
      else if (link.type === 'paper_cites_paper') {
        role = link.sourcePaperId === activeFocusId ? 'predecessor' : 'successor';
      }

      const reason = describeEdgeReason(
        {
          id: link.id,
          source: `paper:${link.sourcePaperId}`,
          target: `paper:${link.targetPaperId}`,
          type: link.type,
          label: link.label,
          description: link.description,
        },
        locale,
      );

      const existing = map.get(otherId);
      if (existing) {
        if (!existing.reasons.includes(reason)) existing.reasons.push(reason);
      } else {
        map.set(otherId, { role, reasons: [reason] });
      }
    }
    return map;
  }, [activeFocusId, locale, timeline.itemsById, timeline.links]);

  const selectedItem: TimelinePaperItem | null = selectedPaperId
    ? timeline.itemsById.get(selectedPaperId) ?? null
    : null;

  const selectedRelatedItems = useMemo(() => {
    if (!selectedPaperId) return [];
    const results: Array<{
      item: TimelinePaperItem;
      role: 'predecessor' | 'successor' | 'related';
      reasons: string[];
    }> = [];
    for (const [otherId, info] of connectedPaperInfo.entries()) {
      const item = timeline.itemsById.get(otherId);
      if (!item) continue;
      results.push({ item, role: info.role, reasons: info.reasons });
    }
    results.sort((a, b) => (a.item.year ?? 9999) - (b.item.year ?? 9999));
    return results;
  }, [connectedPaperInfo, selectedPaperId, timeline.itemsById]);

  const colWidth = compact ? 196 : 232;

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-[var(--pq-bg-primary)]">
      {/* Sub-toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)] px-4 py-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-0.5">
            {(
              [
                { id: 'category' as TimelineGrouping, zh: '主题文件夹泳道', en: 'Topic Lanes' },
                { id: 'tag' as TimelineGrouping, zh: '标签方法路线', en: 'Tag Tracks' },
                { id: 'venue' as TimelineGrouping, zh: '会议 / 期刊', en: 'Venues' },
              ]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setGrouping(opt.id)}
                className={cn(
                  'h-6 rounded-[var(--pq-radius-sm)] px-2.5 text-pq-sm font-medium transition-colors',
                  grouping === opt.id
                    ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-sm)]'
                    : 'bg-transparent text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                )}
              >
                {locale === 'en-US' ? opt.en : opt.zh}
              </button>
            ))}
          </div>

          <label className="pq-input flex h-7 w-52 items-center gap-1.5 px-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={l('筛选标题、作者、标签…', 'Filter title, author, tag…')}
              className="min-w-0 flex-1 bg-transparent text-pq-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-[var(--pq-text-faint)] hover:text-[var(--pq-text)]"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </label>
        </div>

        <div className="flex items-center gap-2.5 text-pq-sm text-[var(--pq-text-faint)]">
          <span className="tabular-nums">
            {l(
              `${timeline.totalPapers} 篇文献 · ${timeline.lanes.length} 条泳道 · ${timeline.years.length} 个年份`,
              `${timeline.totalPapers} papers · ${timeline.lanes.length} lanes · ${timeline.years.length} years`,
            )}
          </span>
          <button
            type="button"
            onClick={() => setCompact((v) => !v)}
            className="pq-button h-7 px-2.5 text-pq-sm"
          >
            {compact ? l('标准视图', 'Standard') : l('紧凑视图', 'Compact')}
          </button>
        </div>
      </div>

      {/* Main content area + optional right drawer */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {timeline.totalPapers === 0 ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="rounded-[var(--pq-radius-lg)] border border-dashed border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-6 py-8 text-center text-pq-base text-[var(--pq-text-muted)]">
              {search
                ? l('没有匹配当前筛选条件的文献。', 'No papers match the current filter.')
                : l('文库暂无文献，导入 PDF 后即可自动生成研究脉络时间轴。', 'No papers yet. Import PDFs to build your research timeline.')}
            </div>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto">
            <div
              className="inline-block min-w-full align-top"
              style={{
                minWidth: 200 + timeline.years.length * colWidth,
              }}
            >
              {/* Sticky Year Header */}
              <div className="sticky top-0 z-20 flex border-b border-[var(--pq-border)] bg-[var(--pq-surface-1-translucent)]">
                <div className="sticky left-0 z-30 flex w-[192px] shrink-0 items-center gap-1.5 border-r border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3.5 py-2.5 text-pq-sm font-semibold text-[var(--pq-text-muted)]">
                  <GitBranch className="h-3.5 w-3.5 text-[var(--pq-accent)]" />
                  <span>{l('主题 / 方法泳道', 'Research Tracks')}</span>
                </div>
                {timeline.years.map((yearKey, idx) => (
                  <div
                    key={yearKey}
                    style={{ width: colWidth }}
                    className="flex shrink-0 items-center justify-between border-r border-[var(--pq-border-subtle)] px-3 py-2.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="text-pq-base font-semibold tabular-nums text-[var(--pq-text)]">
                        {yearKey}
                      </span>
                      {idx < timeline.years.length - 1 ? (
                        <span className="text-pq-xs text-[var(--pq-text-quaternary)]">→</span>
                      ) : null}
                    </div>
                    <span className="rounded-full bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-medium tabular-nums text-[var(--pq-text-faint)]">
                      {timeline.yearCounts[yearKey] ?? 0}
                    </span>
                  </div>
                ))}
              </div>

              {/* Swimlane Rows */}
              <div className="divide-y divide-[var(--pq-border-subtle)]">
                {timeline.lanes.map((lane) => (
                  <div key={lane.id} className="flex min-h-[112px]">
                    {/* Sticky Lane Header */}
                    <div className="sticky left-0 z-10 flex w-[192px] shrink-0 flex-col justify-between border-r border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3.5 py-3">
                      <div className="flex items-start gap-2">
                        <span
                          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: lane.color }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="line-clamp-2 text-pq-base font-semibold leading-[1.35] text-[var(--pq-text)]">
                            {lane.name}
                          </div>
                          <div className="mt-1 text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
                            {l(`${lane.totalCount} 篇文献`, `${lane.totalCount} papers`)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Year Cells */}
                    {timeline.years.map((yearKey) => {
                      const items = lane.itemsByYear[yearKey] ?? [];
                      return (
                        <div
                          key={`${lane.id}:${yearKey}`}
                          style={{ width: colWidth }}
                          className={cn(
                            'flex shrink-0 flex-col gap-2 border-r border-[var(--pq-border-subtle)] p-2.5 transition-colors',
                            items.length === 0 && (isDark ? 'bg-white/[0.01]' : 'bg-black/[0.01]'),
                          )}
                        >
                          {items.map((item) => {
                            const isSelected = selectedPaperId === item.paper.id;
                            const connInfo = connectedPaperInfo.get(item.paper.id);
                            const isDimmed =
                              Boolean(activeFocusId) &&
                              activeFocusId !== item.paper.id &&
                              !connInfo;
                            const firstAuthor = item.paper.authors?.[0]?.name ?? '';

                            return (
                              <button
                                key={item.paper.id}
                                type="button"
                                onClick={() =>
                                  setSelectedPaperId((cur) =>
                                    cur === item.paper.id ? null : item.paper.id,
                                  )
                                }
                                onDoubleClick={() => onOpenPaper(item.paper.id)}
                                onMouseEnter={() => setHoveredPaperId(item.paper.id)}
                                onMouseLeave={() => setHoveredPaperId((cur) => (cur === item.paper.id ? null : cur))}
                                className={cn(
                                  'group relative flex w-full flex-col rounded-[var(--pq-radius-md)] border bg-[var(--pq-surface-1)] text-left transition-colors duration-150',
                                  compact ? 'px-2.5 py-2' : 'px-3 py-2.5',
                                  isSelected
                                    ? 'border-[var(--pq-accent)] ring-2 ring-[var(--pq-accent-ring)] shadow-[var(--pq-shadow-float)]'
                                    : connInfo
                                      ? connInfo.role === 'predecessor'
                                        ? 'border-sky-500/70 bg-sky-500/[0.04]'
                                        : connInfo.role === 'successor'
                                          ? 'border-amber-500/70 bg-amber-500/[0.04]'
                                          : 'border-[var(--pq-accent-border-strong)] bg-[var(--pq-accent-soft)]'
                                      : 'border-[var(--pq-border)] hover:border-[var(--pq-border-strong)] hover:shadow-[var(--pq-shadow-float)]',
                                  isDimmed && 'opacity-30',
                                )}
                                style={{
                                  borderLeftWidth: 3,
                                  borderLeftColor: isSelected ? 'var(--pq-accent)' : lane.color,
                                }}
                              >
                                {/* Top badges row */}
                                <div className="flex flex-wrap items-center gap-1">
                                  {item.venueBadge.venue ? (
                                    <span className="max-w-[116px] truncate rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)]">
                                      {item.venueBadge.venue}
                                    </span>
                                  ) : null}
                                  {item.venueBadge.ccfTier ? (
                                    <span
                                      className={cn(
                                        'inline-flex items-center rounded-[var(--pq-radius-sm)] border px-1 py-0.5 text-pq-xs font-semibold leading-none',
                                        ccfBadgeClassName(item.venueBadge.ccfTier),
                                      )}
                                    >
                                      CCF {item.venueBadge.ccfTier}
                                    </span>
                                  ) : null}
                                  {connInfo ? (
                                    <span
                                      className={cn(
                                        'ml-auto rounded-[var(--pq-radius-sm)] px-1 py-0.5 text-pq-xs font-medium',
                                        connInfo.role === 'predecessor'
                                          ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                          : connInfo.role === 'successor'
                                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                            : 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
                                      )}
                                    >
                                      {connInfo.role === 'predecessor'
                                        ? l('先驱', 'Prior')
                                        : connInfo.role === 'successor'
                                          ? l('后续', 'Follow-up')
                                          : l('关联', 'Linked')}
                                    </span>
                                  ) : null}
                                </div>

                                {/* Title */}
                                <div
                                  className={cn(
                                    'mt-1.5 font-medium leading-[1.38] text-[var(--pq-text)]',
                                    compact ? 'line-clamp-2 text-pq-sm' : 'line-clamp-2 text-pq-sm',
                                  )}
                                >
                                  {item.paper.title}
                                </div>

                                {/* Footer metadata */}
                                <div className="mt-1.5 flex items-center justify-between gap-2 text-pq-xs text-[var(--pq-text-faint)]">
                                  <span className="min-w-0 flex-1 truncate">
                                    {firstAuthor || l('未知作者', 'Unknown author')}
                                  </span>
                                  {item.relationCount > 0 ? (
                                    <span className="inline-flex shrink-0 items-center gap-0.5 tabular-nums">
                                      <Link2 className="h-2.5 w-2.5" />
                                      {item.relationCount}
                                    </span>
                                  ) : null}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Right Detail Drawer */}
        {selectedItem ? (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
            <div className="flex items-start justify-between gap-2 border-b border-[var(--pq-border-subtle)] px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: selectedItem.laneColor }}
                  />
                  <span className="text-pq-xs font-medium text-[var(--pq-text-muted)]">
                    {selectedItem.laneName}
                  </span>
                  {selectedItem.venueBadge.year ? (
                    <span className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-semibold tabular-nums text-[var(--pq-text)]">
                      {selectedItem.venueBadge.year}
                    </span>
                  ) : null}
                  {selectedItem.venueBadge.ccfTier ? (
                    <span
                      className={cn(
                        'rounded-[var(--pq-radius-sm)] border px-1.5 py-0.5 text-pq-xs font-semibold',
                        ccfBadgeClassName(selectedItem.venueBadge.ccfTier),
                      )}
                    >
                      CCF {selectedItem.venueBadge.ccfTier}
                    </span>
                  ) : null}
                </div>
                <h3 className="mt-1.5 text-pq-base font-semibold leading-[1.4] text-[var(--pq-text)]">
                  {selectedItem.paper.title}
                </h3>
                {selectedItem.paper.publication ? (
                  <div className="mt-1 text-pq-sm text-[var(--pq-text-muted)]">
                    {selectedItem.paper.publication}
                  </div>
                ) : null}
              </div>
              <button
                type="button"
                onClick={() => setSelectedPaperId(null)}
                className="pq-icon-button h-6 w-6 shrink-0"
                aria-label={l('关闭', 'Close')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick actions */}
            <div className="grid grid-cols-2 gap-1.5 border-b border-[var(--pq-border-subtle)] px-4 py-2.5">
              <button
                type="button"
                onClick={() => onOpenPaper(selectedItem.paper.id)}
                className="pq-button-primary h-7 justify-center gap-1.5 px-2 text-pq-sm"
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>{l('阅读器打开', 'Open Reader')}</span>
              </button>
              <button
                type="button"
                onClick={() => onSplitPaper(selectedItem.paper.id)}
                className="pq-button h-7 justify-center gap-1.5 px-2 text-pq-sm"
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>{l('双论文分屏', 'Split Compare')}</span>
              </button>
              <button
                type="button"
                onClick={() => onLocateInGraph(selectedItem.paper.id)}
                className="pq-button h-7 justify-center gap-1.5 px-2 text-pq-sm"
              >
                <Network className="h-3.5 w-3.5" />
                <span>{l('图谱定位', 'Locate in Graph')}</span>
              </button>
              <button
                type="button"
                onClick={() => onAddToMatrix(selectedItem.paper.id)}
                className="pq-button h-7 justify-center gap-1.5 px-2 text-pq-sm"
              >
                <Table2 className="h-3.5 w-3.5" />
                <span>{l('加入对比矩阵', 'Add to Matrix')}</span>
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
              {/* Authors */}
              {selectedItem.paper.authors?.length ? (
                <div>
                  <div className="text-pq-xs font-medium text-[var(--pq-text-faint)]">
                    {l('作者', 'Authors')}
                  </div>
                  <div className="mt-1 text-pq-sm leading-[1.45] text-[var(--pq-text-muted)]">
                    {selectedItem.paper.authors.map((a) => a.name).join(', ')}
                  </div>
                </div>
              ) : null}

              {/* Summary / Abstract */}
              {selectedItem.paper.aiSummary || selectedItem.paper.abstractText ? (
                <div>
                  <div className="flex items-center gap-1 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                    <Sparkles className="h-3 w-3 text-[var(--pq-accent)]" />
                    <span>
                      {selectedItem.paper.aiSummary
                        ? l('AI 摘要', 'AI Summary')
                        : l('摘要', 'Abstract')}
                    </span>
                  </div>
                  <p className="mt-1 text-pq-sm leading-[1.55] text-[var(--pq-text-muted)]">
                    {shortenText(
                      selectedItem.paper.aiSummary || selectedItem.paper.abstractText || '',
                      340,
                    )}
                  </p>
                </div>
              ) : null}

              {/* Evolution links */}
              <div>
                <div className="flex items-center justify-between text-pq-xs font-medium text-[var(--pq-text-faint)]">
                  <span>{l('演进关联文献', 'Evolutionary Links')}</span>
                  <span className="tabular-nums">{selectedRelatedItems.length}</span>
                </div>
                {selectedRelatedItems.length === 0 ? (
                  <div className="mt-1.5 rounded-[var(--pq-radius-md)] border border-dashed border-[var(--pq-border)] px-3 py-2.5 text-pq-sm text-[var(--pq-text-faint)]">
                    {l('暂未发现与其他库内文献的直接引用或主题连线。', 'No direct citation or topic links detected yet.')}
                  </div>
                ) : (
                  <div className="mt-1.5 space-y-1.5">
                    {selectedRelatedItems.map(({ item, role, reasons }) => (
                      <button
                        key={item.paper.id}
                        type="button"
                        onClick={() => setSelectedPaperId(item.paper.id)}
                        className="flex w-full flex-col rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2.5 py-2 text-left transition-colors hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)]"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              'rounded-[var(--pq-radius-sm)] px-1.5 py-0.5 text-pq-xs font-semibold',
                              role === 'predecessor'
                                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300'
                                : role === 'successor'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
                            )}
                          >
                            {role === 'predecessor'
                              ? l('先驱工作', 'Prior')
                              : role === 'successor'
                                ? l('后续演进', 'Follow-up')
                                : l('同脉络', 'Related')}
                          </span>
                          {item.venueBadge.year ? (
                            <span className="text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
                              {item.venueBadge.year}
                            </span>
                          ) : null}
                          {item.venueBadge.venue ? (
                            <span className="truncate text-pq-xs text-[var(--pq-text-faint)]">
                              {item.venueBadge.venue}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-1 line-clamp-2 text-pq-sm font-medium text-[var(--pq-text)]">
                          {item.paper.title}
                        </div>
                        <div className="mt-0.5 line-clamp-1 text-pq-xs text-[var(--pq-text-muted)]">
                          {reasons.join(' · ')}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
