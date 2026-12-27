import type {
  KnowledgeGraphEdge,
  KnowledgeGraphEdgeType,
  KnowledgeGraphNode,
  KnowledgeGraphSnapshot,
} from '../../types/knowledgeGraph';
import type { LiteratureCategory, LiteraturePaper } from '../../types/library';
import type { CcfTier } from '../../utils/ccfRank.ts';
import { lookupVenueRankings } from '../../utils/venueRankings.ts';

export type WorkspaceViewMode = 'graph' | 'timeline' | 'matrix';
export type TimelineGrouping = 'category' | 'tag' | 'venue';

export interface PaperVenueBadge {
  year: string;
  venue: string;
  ccfTier: CcfTier | null;
  compactBadge: string;
}

export interface EgoNeighborItem {
  node: KnowledgeGraphNode;
  hop: 1 | 2;
  viaNodeLabel?: string;
  edges: Array<{
    edge: KnowledgeGraphEdge;
    direction: 'outgoing' | 'incoming' | 'undirected';
    reason: string;
  }>;
}

export interface EgoNeighborhood {
  centerNodeId: string;
  maxHops: 1 | 2;
  hop1NodeIds: Set<string>;
  hop2NodeIds: Set<string>;
  egoNodeIds: Set<string>;
  hop1EdgeIds: Set<string>;
  hop2EdgeIds: Set<string>;
  neighbors: EgoNeighborItem[];
}

export interface TimelinePaperItem {
  paper: LiteraturePaper;
  year: number | null;
  yearKey: string;
  venueBadge: PaperVenueBadge;
  laneId: string;
  laneName: string;
  laneColor: string;
  relationCount: number;
}

export interface TimelineLane {
  id: string;
  name: string;
  color: string;
  itemsByYear: Record<string, TimelinePaperItem[]>;
  totalCount: number;
}

export interface TimelineEvolutionLink {
  id: string;
  sourcePaperId: string;
  targetPaperId: string;
  type: KnowledgeGraphEdgeType;
  label: string;
  description?: string;
}

export interface TimelineData {
  years: string[];
  yearCounts: Record<string, number>;
  lanes: TimelineLane[];
  itemsById: Map<string, TimelinePaperItem>;
  links: TimelineEvolutionLink[];
  totalPapers: number;
}

export interface MatrixRowData {
  paperId: string;
  title: string;
  year: string;
  venue: string;
  ccfTier: CcfTier | null;
  authors: string;
  problem: string;
  method: string;
  benchmark: string;
  limitations: string;
  aiEnhanced: boolean;
}

export interface MatrixAiCellUpdate {
  paperId: string;
  problem?: string;
  method?: string;
  benchmark?: string;
  limitations?: string;
}

export interface MatrixAiParsedResult {
  rows: Record<string, MatrixAiCellUpdate>;
  synthesis: string;
}

export const LANE_COLORS_LIGHT = [
  '#275780',
  '#2f7d57',
  '#b4533c',
  '#9e7228',
  '#6c528c',
  '#2c7880',
  '#a64d6d',
  '#637538',
];

export const LANE_COLORS_DARK = [
  '#6ea1ce',
  '#5cb88a',
  '#dc866e',
  '#d8ae5e',
  '#a788c9',
  '#5ab0b8',
  '#d684a0',
  '#9ab063',
];

export function shortenText(input: string, maxLen = 28): string {
  const cleaned = input.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= maxLen * 0.58 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,:;.\s-]+$/, '')}…`;
}

export function extractYearNumber(yearStr?: string | null): number | null {
  if (!yearStr) return null;
  const match = String(yearStr).match(/\b(19\d{2}|20\d{2})\b/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 1950 && parsed <= 2035 ? parsed : null;
}

export function formatVenueBadge(
  paper?: LiteraturePaper | null,
  fallbackSubtitle?: string,
): PaperVenueBadge {
  const yearNum = extractYearNumber(paper?.year ?? fallbackSubtitle);
  const year = yearNum ? String(yearNum) : '';
  const rawPub = (paper?.publication || '').trim();
  const { ccf, icore, shortName } = lookupVenueRankings(rawPub || fallbackSubtitle, paper ?? undefined);

  let venue = '';
  if (ccf || icore) {
    venue = shortName;
  } else if (rawPub) {
    // Prefer parenthesized acronym like "(POPL)" or "(ICSE '24)"
    const paren = rawPub.match(/\(([A-Za-z][A-Za-z0-9&/+ -]{1,14})\)/);
    if (paren && paren[1]) {
      venue = paren[1].trim();
    } else if (/arxiv/i.test(rawPub)) {
      venue = 'arXiv';
    } else {
      venue = shortenText(rawPub, 16);
    }
  }

  const badgeParts: string[] = [];
  if (year) badgeParts.push(year);
  if (venue) badgeParts.push(venue);
  if (ccf?.tier) badgeParts.push(`CCF-${ccf.tier}`);

  return {
    year,
    venue,
    ccfTier: ccf?.tier ?? null,
    compactBadge: badgeParts.join(' · '),
  };
}

export function buildCardNodeLabel(
  node: KnowledgeGraphNode,
  paper?: LiteraturePaper | null,
): string {
  if (node.type === 'paper') {
    const badge = formatVenueBadge(paper, node.subtitle);
    const titleLine = shortenText(node.label, 42);
    if (badge.compactBadge) {
      return `${badge.compactBadge}\n${titleLine}`;
    }
    return titleLine;
  }
  if (node.type === 'note') {
    return shortenText(node.label, 24);
  }
  return shortenText(node.label, 18);
}

export function describeEdgeReason(
  edge: KnowledgeGraphEdge,
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
): string {
  const isEn = locale === 'en-US';
  if (edge.description && edge.description.trim()) {
    return edge.description.trim();
  }
  const typeLabels: Record<KnowledgeGraphEdgeType, [string, string]> = {
    paper_cites_paper: ['文献引用关系', 'Citation link'],
    paper_reference: ['参考文献', 'Reference'],
    co_author: ['共同作者合作', 'Shared co-author'],
    topic_similarity: ['主题 / 关键词高度相似', 'Shared research topics'],
    related_by_embedding: ['语义向量高度相近', 'Semantic similarity'],
    note_paper: ['关联阅读笔记', 'Linked reading note'],
    note_link: ['笔记双向链接', 'Note backlink'],
    paper_tag: ['相同标签归类', 'Shared tag'],
    note_tag: ['笔记标签关联', 'Note tag'],
    paper_category: ['同属研究文件夹', 'Same folder'],
    custom_relation: ['自定义研究关系', 'Custom relation'],
    ai_suggested: ['AI 发现的潜在关联', 'AI-suggested relation'],
  };
  const [zh, en] = typeLabels[edge.type] ?? ['关联关系', 'Related'];
  const base = isEn ? en : zh;
  if (edge.label && edge.label.trim() && edge.label.trim().toLowerCase() !== 'related') {
    return `${base} · ${edge.label.trim()}`;
  }
  return base;
}

export function computeEgoNeighborhood(
  snapshot: KnowledgeGraphSnapshot | null,
  centerNodeId: string,
  maxHops: 1 | 2 = 1,
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
): EgoNeighborhood | null {
  if (!snapshot || !centerNodeId) return null;
  const nodeMap = new Map(snapshot.nodes.map((n) => [n.id, n]));
  if (!nodeMap.has(centerNodeId)) return null;

  const hop1NodeIds = new Set<string>();
  const hop2NodeIds = new Set<string>();
  const hop1EdgeIds = new Set<string>();
  const hop2EdgeIds = new Set<string>();

  const neighborEdgesMap = new Map<string, EgoNeighborItem['edges']>();
  const hop2ViaMap = new Map<string, string>();

  const pushEdge = (
    neighborId: string,
    edge: KnowledgeGraphEdge,
    fromId: string,
  ) => {
    const list = neighborEdgesMap.get(neighborId) ?? [];
    const directional =
      edge.type === 'paper_cites_paper' ||
      edge.type === 'note_link' ||
      edge.type === 'custom_relation';
    const direction: 'outgoing' | 'incoming' | 'undirected' = !directional
      ? 'undirected'
      : edge.source === fromId
        ? 'outgoing'
        : 'incoming';
    list.push({
      edge,
      direction,
      reason: describeEdgeReason(edge, locale),
    });
    neighborEdgesMap.set(neighborId, list);
  };

  // Pass 1: 1-hop neighbors
  for (const edge of snapshot.edges) {
    if (edge.source === centerNodeId && edge.target !== centerNodeId) {
      hop1NodeIds.add(edge.target);
      hop1EdgeIds.add(edge.id);
      pushEdge(edge.target, edge, centerNodeId);
    } else if (edge.target === centerNodeId && edge.source !== centerNodeId) {
      hop1NodeIds.add(edge.source);
      hop1EdgeIds.add(edge.id);
      pushEdge(edge.source, edge, centerNodeId);
    }
  }

  // Pass 2: 2-hop neighbors
  if (maxHops === 2) {
    for (const edge of snapshot.edges) {
      if (hop1EdgeIds.has(edge.id)) continue;
      const srcIn1 = hop1NodeIds.has(edge.source);
      const tgtIn1 = hop1NodeIds.has(edge.target);
      if (srcIn1 && !tgtIn1 && edge.target !== centerNodeId) {
        hop2NodeIds.add(edge.target);
        hop2EdgeIds.add(edge.id);
        pushEdge(edge.target, edge, edge.source);
        if (!hop2ViaMap.has(edge.target)) {
          hop2ViaMap.set(edge.target, nodeMap.get(edge.source)?.label ?? '');
        }
      } else if (tgtIn1 && !srcIn1 && edge.source !== centerNodeId) {
        hop2NodeIds.add(edge.source);
        hop2EdgeIds.add(edge.id);
        pushEdge(edge.source, edge, edge.target);
        if (!hop2ViaMap.has(edge.source)) {
          hop2ViaMap.set(edge.source, nodeMap.get(edge.target)?.label ?? '');
        }
      } else if (srcIn1 && tgtIn1) {
        // Inter-neighbor edge within 1-hop ring
        hop2EdgeIds.add(edge.id);
      }
    }
  }

  const egoNodeIds = new Set<string>([centerNodeId, ...hop1NodeIds, ...hop2NodeIds]);
  const neighbors: EgoNeighborItem[] = [];

  for (const id of hop1NodeIds) {
    const node = nodeMap.get(id);
    if (!node) continue;
    neighbors.push({
      node,
      hop: 1,
      edges: neighborEdgesMap.get(id) ?? [],
    });
  }
  for (const id of hop2NodeIds) {
    const node = nodeMap.get(id);
    if (!node) continue;
    neighbors.push({
      node,
      hop: 2,
      viaNodeLabel: hop2ViaMap.get(id),
      edges: neighborEdgesMap.get(id) ?? [],
    });
  }

  // Sort: 1-hop first, then by edge count descending, then paper nodes before others
  neighbors.sort((a, b) => {
    if (a.hop !== b.hop) return a.hop - b.hop;
    if (a.node.type === 'paper' && b.node.type !== 'paper') return -1;
    if (a.node.type !== 'paper' && b.node.type === 'paper') return 1;
    return b.edges.length - a.edges.length;
  });

  return {
    centerNodeId,
    maxHops,
    hop1NodeIds,
    hop2NodeIds,
    egoNodeIds,
    hop1EdgeIds,
    hop2EdgeIds,
    neighbors,
  };
}

export function resolveTopLevelCategoryId(
  categoryId: string,
  categoryById: Map<string, LiteratureCategory>,
): string {
  let current = categoryById.get(categoryId);
  const seen = new Set<string>();
  while (current?.parentId && !seen.has(current.parentId)) {
    seen.add(current.id);
    const parent = categoryById.get(current.parentId);
    if (!parent || parent.isSystem) break;
    current = parent;
  }
  return current?.id ?? categoryId;
}

export function buildTimelineData(
  papers: LiteraturePaper[],
  categories: LiteratureCategory[],
  edges: KnowledgeGraphEdge[],
  grouping: TimelineGrouping,
  isDark: boolean,
  search = '',
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
): TimelineData {
  const palette = isDark ? LANE_COLORS_DARK : LANE_COLORS_LIGHT;
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const query = search.trim().toLowerCase();

  const filteredPapers = query
    ? papers.filter((p) => {
        const hay = [
          p.title,
          p.translatedTitle ?? '',
          p.publication ?? '',
          p.year ?? '',
          ...(p.authors ?? []).map((a) => a.name),
          ...(p.tags ?? []).map((t) => t.name),
          ...(p.keywords ?? []),
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(query);
      })
    : papers;

  // Map paperId -> relation count & evolution links
  const paperIdSet = new Set(filteredPapers.map((p) => p.id));
  const relationCountByPaperId = new Map<string, number>();
  const links: TimelineEvolutionLink[] = [];
  const seenLink = new Set<string>();

  for (const edge of edges) {
    if (
      edge.type !== 'paper_cites_paper' &&
      edge.type !== 'topic_similarity' &&
      edge.type !== 'co_author' &&
      edge.type !== 'custom_relation' &&
      edge.type !== 'ai_suggested'
    ) {
      continue;
    }
    const srcPaperId = edge.source.startsWith('paper:') ? edge.source.slice(6) : '';
    const tgtPaperId = edge.target.startsWith('paper:') ? edge.target.slice(6) : '';
    if (!srcPaperId || !tgtPaperId || srcPaperId === tgtPaperId) continue;
    if (!paperIdSet.has(srcPaperId) || !paperIdSet.has(tgtPaperId)) continue;
    const key = `${srcPaperId}->${tgtPaperId}:${edge.type}`;
    if (seenLink.has(key)) continue;
    seenLink.add(key);
    relationCountByPaperId.set(srcPaperId, (relationCountByPaperId.get(srcPaperId) ?? 0) + 1);
    relationCountByPaperId.set(tgtPaperId, (relationCountByPaperId.get(tgtPaperId) ?? 0) + 1);
    links.push({
      id: edge.id,
      sourcePaperId: srcPaperId,
      targetPaperId: tgtPaperId,
      type: edge.type,
      label: edge.label,
      description: edge.description,
    });
  }

  const uncategorizedLabel = locale === 'en-US' ? 'General / Uncategorized' : '未分组 / 综合路线';
  const untaggedLabel = locale === 'en-US' ? 'Untagged' : '未打标签';
  const unknownVenueLabel = locale === 'en-US' ? 'Preprint / Other' : '预印本 / 其他';
  const unknownYearKey = locale === 'en-US' ? 'N/A' : '未知年份';

  const laneMeta = new Map<string, { id: string; name: string; count: number }>();
  const paperLaneAssignment = new Map<string, { laneId: string; laneName: string }>();

  for (const paper of filteredPapers) {
    let laneId = 'general';
    let laneName = uncategorizedLabel;

    if (grouping === 'category') {
      const firstCat = (paper.categoryIds ?? []).find((id) => {
        const cat = categoryById.get(id);
        return cat && !cat.isSystem;
      });
      if (firstCat) {
        const topId = resolveTopLevelCategoryId(firstCat, categoryById);
        laneId = `cat:${topId}`;
        laneName = categoryById.get(topId)?.name ?? uncategorizedLabel;
      } else if (paper.tags && paper.tags.length > 0) {
        laneId = `tag:${paper.tags[0].name.toLowerCase()}`;
        laneName = paper.tags[0].name;
      } else if (paper.keywords && paper.keywords.length > 0) {
        laneId = `kw:${paper.keywords[0].toLowerCase()}`;
        laneName = paper.keywords[0];
      }
    } else if (grouping === 'tag') {
      if (paper.tags && paper.tags.length > 0) {
        laneId = `tag:${paper.tags[0].name.toLowerCase()}`;
        laneName = paper.tags[0].name;
      } else if (paper.keywords && paper.keywords.length > 0) {
        laneId = `kw:${paper.keywords[0].toLowerCase()}`;
        laneName = paper.keywords[0];
      } else {
        laneId = 'untagged';
        laneName = untaggedLabel;
      }
    } else {
      const badge = formatVenueBadge(paper);
      if (badge.venue) {
        laneId = `venue:${badge.venue.toLowerCase()}`;
        laneName = badge.venue;
      } else {
        laneId = 'venue:other';
        laneName = unknownVenueLabel;
      }
    }

    paperLaneAssignment.set(paper.id, { laneId, laneName });
    const existing = laneMeta.get(laneId);
    if (existing) {
      existing.count += 1;
    } else {
      laneMeta.set(laneId, { id: laneId, name: laneName, count: 1 });
    }
  }

  // Sort lanes by count desc, keeping fallback lane last
  const sortedLaneEntries = [...laneMeta.values()].sort((a, b) => {
    const aFallback = a.id === 'general' || a.id === 'untagged' || a.id === 'venue:other';
    const bFallback = b.id === 'general' || b.id === 'untagged' || b.id === 'venue:other';
    if (aFallback !== bFallback) return aFallback ? 1 : -1;
    if (b.count !== a.count) return b.count - a.count;
    return a.name.localeCompare(b.name);
  });

  const laneColorMap = new Map<string, string>();
  const lanesMap = new Map<string, TimelineLane>();
  sortedLaneEntries.forEach((entry, idx) => {
    const color = palette[idx % palette.length];
    laneColorMap.set(entry.id, color);
    lanesMap.set(entry.id, {
      id: entry.id,
      name: entry.name,
      color,
      itemsByYear: {},
      totalCount: 0,
    });
  });

  const numericYears = new Set<number>();
  let hasUnknownYear = false;
  const yearCounts: Record<string, number> = {};
  const itemsById = new Map<string, TimelinePaperItem>();

  for (const paper of filteredPapers) {
    const yearNum = extractYearNumber(paper.year);
    const yearKey = yearNum ? String(yearNum) : unknownYearKey;
    if (yearNum) numericYears.add(yearNum);
    else hasUnknownYear = true;
    yearCounts[yearKey] = (yearCounts[yearKey] ?? 0) + 1;

    const assign = paperLaneAssignment.get(paper.id)!;
    const lane = lanesMap.get(assign.laneId)!;
    const item: TimelinePaperItem = {
      paper,
      year: yearNum,
      yearKey,
      venueBadge: formatVenueBadge(paper),
      laneId: lane.id,
      laneName: lane.name,
      laneColor: lane.color,
      relationCount: relationCountByPaperId.get(paper.id) ?? 0,
    };

    if (!lane.itemsByYear[yearKey]) {
      lane.itemsByYear[yearKey] = [];
    }
    lane.itemsByYear[yearKey].push(item);
    lane.totalCount += 1;
    itemsById.set(paper.id, item);
  }

  // Sort items within each (lane, year) cell by relationCount desc then title
  for (const lane of lanesMap.values()) {
    for (const key of Object.keys(lane.itemsByYear)) {
      lane.itemsByYear[key].sort((a, b) => {
        if (b.relationCount !== a.relationCount) return b.relationCount - a.relationCount;
        return a.paper.title.localeCompare(b.paper.title);
      });
    }
  }

  const years = [...numericYears].sort((a, b) => a - b).map(String);
  if (hasUnknownYear) {
    years.push(unknownYearKey);
  }

  return {
    years,
    yearCounts,
    lanes: sortedLaneEntries.map((entry) => lanesMap.get(entry.id)!),
    itemsById,
    links,
    totalPapers: filteredPapers.length,
  };
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?。！？])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 8);
}

function pickMatchingSentence(sentences: string[], pattern: RegExp): string {
  const hit = sentences.find((s) => pattern.test(s));
  return hit ? shortenText(hit, 140) : '';
}

export function extractMatrixRow(
  paper: LiteraturePaper,
  override?: Partial<Pick<MatrixRowData, 'problem' | 'method' | 'benchmark' | 'limitations'>> & {
    aiEnhanced?: boolean;
  },
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
): MatrixRowData {
  const isEn = locale === 'en-US';
  const badge = formatVenueBadge(paper);
  const authors = (paper.authors ?? [])
    .slice(0, 3)
    .map((a) => a.name)
    .join(', ') + ((paper.authors?.length ?? 0) > 3 ? ' et al.' : '');

  const combinedText = [paper.aiSummary, paper.abstractText, paper.userNote]
    .filter(Boolean)
    .join(' ');
  const sentences = splitSentences(combinedText);

  const fallbackProblem =
    pickMatchingSentence(
      sentences,
      /\b(problem|challenge|issue|gap|suffer|difficult|motivation|address|tackle|existing|however)|问题|挑战|痛点|不足|针对/i,
    ) || (sentences[0] ? shortenText(sentences[0], 130) : isEn ? '— (Click AI Compare to extract)' : '—（点击「AI 深度对比」自动提炼）');

  const fallbackMethod =
    pickMatchingSentence(
      sentences,
      /\b(propos|present|introduc|design|framework|approach|method|algorithm|architecture|system|we build|novel)|提出|方法|框架|设计|采用|基于/i,
    ) ||
    (paper.keywords?.length
      ? `${isEn ? 'Keywords: ' : '关键词：'}${paper.keywords.slice(0, 4).join(', ')}`
      : sentences[1]
        ? shortenText(sentences[1], 130)
        : isEn
          ? '—'
          : '—');

  const fallbackBenchmark =
    pickMatchingSentence(
      sentences,
      /\b(evaluat|experiment|benchmark|dataset|outperform|achiev|accuracy|speedup|sota|baseline|table|metric)|实验|基准|数据集|评估|对比|提升|达到/i,
    ) || (isEn ? '— (Run AI Compare)' : '—（待 AI 提炼）');

  const fallbackLimitations =
    pickMatchingSentence(
      sentences,
      /\b(limit|future work|drawback|overhead|assum|threat|bottleneck|struggl|fail|cost)|局限|不足|假设|开销|未来工作|限制/i,
    ) || (isEn ? '— (Run AI Compare)' : '—（待 AI 提炼）');

  return {
    paperId: paper.id,
    title: paper.title,
    year: badge.year || '—',
    venue: badge.venue || paper.publication || '—',
    ccfTier: badge.ccfTier,
    authors: authors || '—',
    problem: override?.problem?.trim() || fallbackProblem,
    method: override?.method?.trim() || fallbackMethod,
    benchmark: override?.benchmark?.trim() || fallbackBenchmark,
    limitations: override?.limitations?.trim() || fallbackLimitations,
    aiEnhanced: Boolean(override?.aiEnhanced),
  };
}

function escapeMarkdownCell(value: string): string {
  return value.replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim() || '—';
}

/** The same bounded input identifies both an AI result and the rows it may enhance. */
export function matrixEvidence(papers: LiteraturePaper[], locale: 'zh-CN' | 'en-US') {
  const included = papers.slice(0, 12);
  const paperDossier = included
    .map((paper, idx) => {
      const badge = formatVenueBadge(paper);
      const authors = (paper.authors ?? [])
        .slice(0, 4)
        .map((a) => a.name)
        .join(', ');
      const parts = [
        `[${idx + 1}] paperId: "${paper.id}"`,
        `Title: ${paper.title}`,
        badge.compactBadge ? `Venue/Year: ${badge.compactBadge}` : '',
        authors ? `Authors: ${authors}` : '',
        paper.keywords?.length ? `Keywords: ${paper.keywords.slice(0, 8).join(', ')}` : '',
        paper.aiSummary ? `AI Summary: ${shortenText(paper.aiSummary, 600)}` : '',
        paper.abstractText ? `Abstract: ${shortenText(paper.abstractText, 650)}` : '',
        paper.userNote ? `User Notes: ${shortenText(paper.userNote, 300)}` : '',
      ].filter(Boolean);
      return parts.join('\n');
    })
    .join('\n\n---\n\n');
  const metadataOnly = included.filter(p => ![p.aiSummary, p.abstractText, p.userNote].some(t => t?.trim())).length;
  return {
    key: JSON.stringify([locale, papers.map(paper => paper.id), paperDossier]),
    paperDossier, count: included.length, metadataOnly,
  };
}

export function buildMatrixMarkdown(
  rows: MatrixRowData[],
  aiSynthesis: string,
  locale: 'zh-CN' | 'en-US' = 'zh-CN',
): string {
  const isEn = locale === 'en-US';
  const headers = isEn
    ? ['Paper', 'Year / Venue', 'Core Problem', 'Methodology', 'Benchmarks & Eval', 'Limitations']
    : ['论文', '年份 / 会议期刊', '核心问题', '核心方法', '实验基准', '局限性'];

  const lines: string[] = [
    isEn ? '# Literature Comparison Matrix' : '# 文献对比矩阵',
    '',
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
  ];

  for (const row of rows) {
    const venueCell = [row.year, row.venue, row.ccfTier ? `CCF-${row.ccfTier}` : '']
      .filter((v) => v && v !== '—')
      .join(' · ') || '—';
    lines.push(
      `| ${escapeMarkdownCell(row.title)} | ${escapeMarkdownCell(venueCell)} | ${escapeMarkdownCell(row.problem)} | ${escapeMarkdownCell(row.method)} | ${escapeMarkdownCell(row.benchmark)} | ${escapeMarkdownCell(row.limitations)} |`,
    );
  }

  if (aiSynthesis.trim()) {
    lines.push('');
    lines.push(isEn ? '## AI Synthesis & Research Gaps' : '## AI 综合对比与研究空白');
    lines.push('');
    lines.push(aiSynthesis.trim());
  }

  return lines.join('\n');
}

export function parseMatrixAiResponse(
  rawText: string,
  validPaperIds: Set<string>,
): MatrixAiParsedResult {
  const rows: Record<string, MatrixAiCellUpdate> = {};
  let synthesis = '';

  const trimmed = rawText.trim();
  const fencedJson = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const jsonCandidate = fencedJson ? fencedJson[1].trim() : trimmed;

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Fallback: scan outermost braces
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
    }
    return null;
  };

  const obj = tryParse(jsonCandidate);
  if (obj) {
    const rawRows = Array.isArray(obj.rows) ? obj.rows : Array.isArray(obj.papers) ? obj.papers : [];
    for (const item of rawRows) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const paperId = String(rec.paperId ?? rec.id ?? '').trim();
      if (!paperId || !validPaperIds.has(paperId)) continue;
      rows[paperId] = {
        paperId,
        problem: typeof rec.problem === 'string' ? rec.problem.trim() : undefined,
        method: typeof rec.method === 'string' ? rec.method.trim() : undefined,
        benchmark: typeof rec.benchmark === 'string' ? rec.benchmark.trim() : undefined,
        limitations: typeof rec.limitations === 'string' ? rec.limitations.trim() : undefined,
      };
    }
    if (typeof obj.synthesis === 'string') {
      synthesis = obj.synthesis.trim();
    } else if (typeof obj.summary === 'string') {
      synthesis = obj.summary.trim();
    }
  } else {
    // If model responded in plain Markdown instead of JSON, treat full response as synthesis
    synthesis = trimmed;
  }

  return { rows, synthesis };
}

export function buildRelatedWorkPrompt(params: {
  centerNode: KnowledgeGraphNode;
  centerPaper?: LiteraturePaper | null;
  ego: EgoNeighborhood;
  paperById: Map<string, LiteraturePaper>;
  locale: 'zh-CN' | 'en-US';
}): { systemContext: string; userPrompt: string } {
  const { centerNode, centerPaper, ego, paperById, locale } = params;
  const isEn = locale === 'en-US';

  const formatPaperBrief = (node: KnowledgeGraphNode, paper?: LiteraturePaper | null, extra?: string) => {
    const badge = formatVenueBadge(paper, node.subtitle);
    const lines = [
      `- **${node.label}**${badge.compactBadge ? ` (${badge.compactBadge})` : ''}`,
    ];
    if (extra) lines.push(`  - Relation: ${extra}`);
    if (paper?.authors?.length) {
      lines.push(`  - Authors: ${paper.authors.slice(0, 4).map((a) => a.name).join(', ')}`);
    }
    const snippet = paper?.aiSummary || paper?.abstractText || paper?.userNote;
    if (snippet) {
      lines.push(`  - Summary: ${shortenText(snippet, 340)}`);
    }
    return lines.join('\n');
  };

  const hop1Papers = ego.neighbors.filter((n) => n.hop === 1 && n.node.type === 'paper');
  const hop2Papers = ego.neighbors.filter((n) => n.hop === 2 && n.node.type === 'paper');
  const notes = ego.neighbors.filter((n) => n.node.type === 'note');

  const systemContext = [
    '=== FOCAL PAPER ===',
    formatPaperBrief(centerNode, centerPaper),
    '',
    `=== 1-HOP RELATED PAPERS (${hop1Papers.length}) ===`,
    ...hop1Papers.slice(0, 14).map((item) =>
      formatPaperBrief(
        item.node,
        item.node.paperId ? paperById.get(item.node.paperId) : null,
        item.edges.map((e) => e.reason).join('; '),
      ),
    ),
    '',
    ...(hop2Papers.length > 0
      ? [
          `=== 2-HOP EXTENDED PAPERS (${hop2Papers.length}) ===`,
          ...hop2Papers.slice(0, 10).map((item) =>
            formatPaperBrief(
              item.node,
              item.node.paperId ? paperById.get(item.node.paperId) : null,
              `${item.viaNodeLabel ? `via ${item.viaNodeLabel} · ` : ''}${item.edges.map((e) => e.reason).join('; ')}`,
            ),
          ),
          '',
        ]
      : []),
    ...(notes.length > 0
      ? [
          `=== LINKED NOTES (${notes.length}) ===`,
          ...notes.slice(0, 6).map((item) => `- ${item.node.label}`),
        ]
      : []),
  ].join('\n');

  const userPrompt = isEn
    ? [
        `Generate a publication-ready **Related Work** outline centered on "${centerNode.label}" using the focused subgraph above.`,
        'Structure the output in crisp Markdown with:',
        '1. **Thematic Subsections** (2–4 logical research threads grouping the related papers, with clear narrative progression).',
        '2. **Key Comparisons & Positioning** (how the focal paper extends, contrasts with, or fills gaps left by the 1-hop and 2-hop works).',
        '3. **Open Gaps & Suggested Citations** (concrete takeaway sentences ready to adapt into a paper draft).',
      ].join('\n')
    : [
        `请基于上述以「${centerNode.label}」为中心的聚焦子图，生成一份可直接用于论文写作的 **Related Work（相关工作）提纲**。`,
        '请使用清晰的 Markdown 结构输出：',
        '1. **主题分段结构**（将相关文献归纳为 2~4 条清晰的研究脉络/技术路线，每段给出建议小标题与核心叙事主线）。',
        '2. **核心对比与定位**（明确指出中心论文与 1 跳/2 跳关联文献之间的继承、差异与改进点）。',
        '3. **现存研究空白与可复用过渡句**（总结该子图体现的共性局限，给出 2~3 句学术风格的衔接表达）。',
      ].join('\n');

  return { systemContext, userPrompt };
}

export function buildFallbackRelatedWorkOutline(params: {
  centerNode: KnowledgeGraphNode;
  centerPaper?: LiteraturePaper | null;
  ego: EgoNeighborhood;
  paperById: Map<string, LiteraturePaper>;
  locale: 'zh-CN' | 'en-US';
}): string {
  const { centerNode, centerPaper, ego, paperById, locale } = params;
  const isEn = locale === 'en-US';
  const centerBadge = formatVenueBadge(centerPaper, centerNode.subtitle);
  const hop1 = ego.neighbors.filter((n) => n.hop === 1 && n.node.type === 'paper');
  const hop2 = ego.neighbors.filter((n) => n.hop === 2 && n.node.type === 'paper');

  const lines: string[] = [
    isEn ? `# Related Work Outline: ${centerNode.label}` : `# Related Work 提纲：${centerNode.label}`,
    centerBadge.compactBadge ? `> ${centerBadge.compactBadge}` : '',
    '',
    isEn ? '## 1. Direct Foundations & Closely Related Work (1-Hop)' : '## 1. 直接相关工作（1 跳关联）',
    ...(hop1.length > 0
      ? hop1.map((item) => {
          const p = item.node.paperId ? paperById.get(item.node.paperId) : null;
          const b = formatVenueBadge(p, item.node.subtitle);
          const reasons = item.edges.map((e) => e.reason).join(' / ');
          return `- **${item.node.label}**${b.compactBadge ? ` (${b.compactBadge})` : ''} — ${reasons}`;
        })
      : [isEn ? '- No 1-hop paper neighbors found.' : '- 当前暂无 1 跳关联文献。']),
    '',
  ];

  if (hop2.length > 0) {
    lines.push(isEn ? '## 2. Broader Context & Adjacent Threads (2-Hop)' : '## 2. 延伸脉络与相邻方向（2 跳关联）');
    for (const item of hop2.slice(0, 10)) {
      const p = item.node.paperId ? paperById.get(item.node.paperId) : null;
      const b = formatVenueBadge(p, item.node.subtitle);
      lines.push(
        `- **${item.node.label}**${b.compactBadge ? ` (${b.compactBadge})` : ''}${item.viaNodeLabel ? ` (${isEn ? 'via' : '经由'} ${shortenText(item.viaNodeLabel, 24)})` : ''}`,
      );
    }
    lines.push('');
  }

  lines.push(
    isEn
      ? '> Tip: Configure an AI model in Settings to generate a full narrative Related Work synthesis.'
      : '> 提示：在「设置 → AI 模型」中配置模型后，可一键生成完整学术叙事版 Related Work 提纲。',
  );

  return lines.filter((line, idx, arr) => !(line === '' && arr[idx - 1] === '')).join('\n');
}
