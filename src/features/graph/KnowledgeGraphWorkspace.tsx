import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { type Core, type ElementDefinition, type StylesheetJson } from 'cytoscape';
import {
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Crosshair,
  Download,
  FileText,
  Filter,
  GitBranch,
  Link2,
  Loader2,
  Maximize2,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Search,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import { emitOpenLibraryPaper, FOCUS_GRAPH_SEARCH_EVENT } from '../../app/appEvents';
import { useContainerWidth } from '../../hooks/useContainerWidth';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import {
  createKnowledgeGraphRelation,
  deleteKnowledgeGraphRelation,
  getKnowledgeGraph,
} from '../../services/knowledgeGraph';
import {
  fetchAllLibraryReferences,
  listLibraryCategories,
  listLibraryPapers,
  listenLibraryReferenceProgress,
} from '../../services/library';
import { useTabsStore } from '../../stores/useTabsStore';
import { useThemeStore } from '../../stores/useThemeStore';
import { ccfBadgeClassName, lookupCcfRank } from '../../utils/ccfRank';
import type {
  KnowledgeGraphEdge,
  KnowledgeGraphEdgeType,
  KnowledgeGraphNode,
  KnowledgeGraphNodeType,
  KnowledgeGraphSnapshot,
} from '../../types/knowledgeGraph';
import type { LiteratureCategory, LiteraturePaper, LibraryReferenceProgress } from '../../types/library';
import { cn } from '../../utils/cn';

type LayoutMode = 'global' | 'local';
type ColorMode = 'folder' | 'ccf' | 'year';
type GraphPerspective = 'mixed' | 'paper' | 'note' | 'reference';
type GraphContextMenuState = { x: number; y: number; node: KnowledgeGraphNode } | null;

const CLUSTER_COLORS_LIGHT = [
  '#4a78a8', // dusty steel blue
  '#4c8b6f', // sage green
  '#c46b53', // muted terracotta
  '#b5883b', // warm ochre
  '#7e6199', // muted plum
  '#3e858c', // slate teal
  '#b5657d', // dusty rose
  '#7b8a4b', // olive
];

const CLUSTER_COLORS_DARK = [
  '#6ea0d4',
  '#64b08e',
  '#dc866e',
  '#d6aa57',
  '#a687c2',
  '#5aaab2',
  '#d4859d',
  '#9eb068',
];

const EDGE_HIGHLIGHT_LIGHT: Record<KnowledgeGraphEdgeType, string> = {
  topic_similarity: '#3b6ea5',
  related_by_embedding: '#3e858c',
  note_paper: '#3d855c',
  note_link: '#2f9461',
  paper_tag: '#8a867e',
  note_tag: '#b5883b',
  paper_category: '#7b8085',
  paper_cites_paper: '#c2414b',
  paper_reference: '#8a867e',
  co_author: '#c27b27',
  custom_relation: '#7e6199',
  ai_suggested: '#b5657d',
};

const EDGE_HIGHLIGHT_DARK: Record<KnowledgeGraphEdgeType, string> = {
  topic_similarity: '#74a8df',
  related_by_embedding: '#5cb8c0',
  note_paper: '#64c295',
  note_link: '#5fd497',
  paper_tag: '#9a9890',
  note_tag: '#dfb05d',
  paper_category: '#94989e',
  paper_cites_paper: '#e06b74',
  paper_reference: '#8e8c85',
  co_author: '#e3a252',
  custom_relation: '#b294cf',
  ai_suggested: '#d989a2',
};

const CCF_COLORS_LIGHT = { A: '#c2414b', B: '#3b6ea5', C: '#3d855c', none: '#96938b' };
const CCF_COLORS_DARK = { A: '#e06b74', B: '#6ea0d4', C: '#64b08e', none: '#6d6b64' };
const YEAR_RAMP_LIGHT = ['#8592a2', '#5b8a9b', '#4e9183', '#b89448', '#c46b53'];
const YEAR_RAMP_DARK = ['#6c7b8d', '#619cb0', '#5eb39f', '#d4ae5c', '#dc866e'];

const VISIBLE_NODE_TYPES: Array<{ type: KnowledgeGraphNodeType; zh: string; en: string; icon: typeof FileText }> = [
  { type: 'paper', zh: '文献', en: 'Papers', icon: FileText },
  { type: 'note', zh: '笔记', en: 'Notes', icon: StickyNote },
  { type: 'tag', zh: '标签', en: 'Tags', icon: Filter },
  { type: 'category', zh: '文件夹', en: 'Folders', icon: GitBranch },
];

const VISIBLE_EDGE_TYPES: Array<{ type: KnowledgeGraphEdgeType; zh: string; en: string }> = [
  { type: 'topic_similarity', zh: '主题相似', en: 'Shared Topics' },
  { type: 'co_author', zh: '共同作者', en: 'Co-authors' },
  { type: 'paper_cites_paper', zh: '文献互引', en: 'Citations' },
  { type: 'note_paper', zh: '笔记关联', en: 'Note Links' },
  { type: 'note_link', zh: '笔记双链', en: 'Backlinks' },
  { type: 'custom_relation', zh: '自定义', en: 'Custom' },
  { type: 'paper_tag', zh: '标签边', en: 'Tag Edges' },
  { type: 'paper_category', zh: '分类边', en: 'Folder Edges' },
];

const PERSPECTIVES: Array<{ id: GraphPerspective; zh: string; en: string }> = [
  { id: 'mixed', zh: '全部', en: 'All' },
  { id: 'paper', zh: '仅论文', en: 'Papers' },
  { id: 'note', zh: '笔记网', en: 'Notes' },
  { id: 'reference', zh: '引用链', en: 'Citations' },
];

function areStringSetsEqual(left: Set<string>, right: Set<string>) {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

function perspectiveNodeTypes(perspective: GraphPerspective): Record<KnowledgeGraphNodeType, boolean> {
  const base = { paper: true, note: true, tag: false, category: false, reference: false };
  if (perspective === 'paper') return { ...base, note: false };
  if (perspective === 'note') return { ...base, tag: true };
  if (perspective === 'reference') return { ...base, note: false };
  return base;
}

function perspectiveEdgeTypes(perspective: GraphPerspective): Record<KnowledgeGraphEdgeType, boolean> {
  const base: Record<KnowledgeGraphEdgeType, boolean> = {
    topic_similarity: true,
    related_by_embedding: false,
    note_paper: true,
    note_link: true,
    paper_tag: false,
    note_tag: false,
    paper_category: false,
    paper_cites_paper: true,
    paper_reference: false,
    co_author: true,
    custom_relation: true,
    ai_suggested: false,
  };
  if (perspective === 'paper') {
    return { ...base, note_paper: false, note_link: false };
  }
  if (perspective === 'note') {
    return { ...base, topic_similarity: false, paper_cites_paper: false, co_author: false, paper_tag: true, note_tag: true };
  }
  if (perspective === 'reference') {
    return { ...base, topic_similarity: false, note_paper: false, note_link: false, co_author: false, custom_relation: false };
  }
  return base;
}

function shortenNodeLabel(label: string, maxLen = 22): string {
  const cleaned = label.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace >= maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[,:;.\s-]+$/, '')}…`;
}

function resolveTopLevelCategoryId(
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

function buildGraphStyles(isDark: boolean): StylesheetJson {
  const edgePalette = isDark ? EDGE_HIGHLIGHT_DARK : EDGE_HIGHLIGHT_LIGHT;
  const canvasBg = isDark ? '#141413' : '#f8f8f5';
  const labelColor = isDark ? '#dcdad2' : '#2a2926';
  const mutedLabel = isDark ? '#9c9a92' : '#6c6a63';
  const selectBorder = isDark ? '#f0efe9' : '#1b1a17';
  const edgeRest = isDark ? '#5d5c56' : '#a8a59d';

  return [
    {
      selector: 'node',
      style: {
        width: 'data(size)',
        height: 'data(size)',
        label: 'data(shortLabel)',
        'font-family': 'var(--pq-font-family), system-ui, "Microsoft YaHei", sans-serif',
        'font-size': 11,
        'font-weight': 500,
        color: labelColor,
        'text-outline-color': canvasBg,
        'text-outline-width': 3,
        'text-outline-opacity': 0.96,
        'text-valign': 'bottom',
        'text-halign': 'center',
        'text-margin-y': 4,
        'text-wrap': 'wrap',
        'text-max-width': 102,
        'background-color': 'data(nodeColor)',
        'border-color': canvasBg,
        'border-width': 1.5,
        'overlay-opacity': 0,
        'transition-property': 'opacity, border-color, border-width',
        'transition-duration': 120,
      },
    },
    { selector: 'node.label-hidden', style: { label: '' } },
    { selector: 'node.hub', style: { 'font-weight': 600, 'font-size': 12 } },
    {
      selector: 'node[type = "note"]',
      style: {
        shape: 'round-rectangle',
        'background-color': isDark ? '#5fb88f' : '#3d855c',
        'font-size': 10,
      },
    },
    {
      selector: 'node[type = "tag"]',
      style: {
        'background-color': isDark ? '#8c8880' : '#9c978d',
        color: mutedLabel,
        'font-size': 9.5,
      },
    },
    {
      selector: 'node[type = "category"]',
      style: {
        'background-color': canvasBg,
        'border-color': isDark ? '#706e67' : '#9b988e',
        'border-width': 1.5,
        'border-style': 'dashed',
      },
    },
    {
      selector: 'node:selected',
      style: {
        'border-width': 2.5,
        'border-color': selectBorder,
        'font-weight': 600,
        label: 'data(shortLabel)',
        'z-index': 25,
      },
    },
    {
      selector: 'edge',
      style: {
        width: 'mapData(weight, 0, 1, 0.9, 1.9)',
        'line-color': edgeRest,
        'target-arrow-color': edgeRest,
        'curve-style': 'bezier',
        'control-point-step-size': 22,
        opacity: isDark ? 0.24 : 0.28,
        'overlay-opacity': 0,
        'transition-property': 'opacity, line-color, width',
        'transition-duration': 120,
      },
    },
    {
      selector: 'edge[type = "paper_cites_paper"], edge[type = "note_link"], edge[type = "custom_relation"]',
      style: { 'target-arrow-shape': 'triangle', 'arrow-scale': 0.72 },
    },
    {
      selector: 'edge[type = "co_author"]',
      style: { 'line-style': 'dashed', 'line-dash-pattern': [5, 4] },
    },
    {
      selector: 'edge[type = "paper_tag"], edge[type = "note_tag"], edge[type = "paper_category"]',
      style: { 'line-style': 'dotted', opacity: isDark ? 0.16 : 0.2 },
    },
    { selector: '.faded', style: { opacity: 0.08 } },
    { selector: 'node.focused', style: { opacity: 1, label: 'data(shortLabel)', 'z-index': 20, 'border-width': 2.2, 'border-color': selectBorder } },
    {
      selector: 'edge.focused',
      style: {
        opacity: 0.92,
        width: 2.2,
        label: 'data(label)',
        'font-size': 9.5,
        color: labelColor,
        'text-background-color': canvasBg,
        'text-background-opacity': 0.92,
        'text-background-padding': 2,
        'text-rotation': 'autorotate',
        'z-index': 15,
      },
    },
    { selector: 'edge.focused[type = "topic_similarity"]', style: { 'line-color': edgePalette.topic_similarity, 'target-arrow-color': edgePalette.topic_similarity } },
    { selector: 'edge.focused[type = "co_author"]', style: { 'line-color': edgePalette.co_author, 'target-arrow-color': edgePalette.co_author } },
    { selector: 'edge.focused[type = "paper_cites_paper"]', style: { 'line-color': edgePalette.paper_cites_paper, 'target-arrow-color': edgePalette.paper_cites_paper } },
    { selector: 'edge.focused[type = "note_paper"], edge.focused[type = "note_link"]', style: { 'line-color': edgePalette.note_paper, 'target-arrow-color': edgePalette.note_paper } },
    { selector: 'edge.focused[type = "custom_relation"]', style: { 'line-color': edgePalette.custom_relation, 'target-arrow-color': edgePalette.custom_relation } },
    { selector: 'edge:selected', style: { opacity: 1, width: 2.6, 'line-color': selectBorder, 'target-arrow-color': selectBorder } },
  ] as unknown as StylesheetJson;
}

function runGraphLayout(cy: Core, mode: LayoutMode) {
  const layout = cy.layout(
    mode === 'local'
      ? {
          name: 'concentric',
          animate: true,
          animationDuration: 280,
          fit: true,
          padding: 48,
          concentric: (node) => node.degree(),
          levelWidth: () => 2,
          minNodeSpacing: 52,
        } as cytoscape.LayoutOptions
      : {
          name: 'cose',
          animate: true,
          animationDuration: 300,
          fit: true,
          padding: 34,
          nodeRepulsion: 1800,
          idealEdgeLength: (edge: cytoscape.EdgeSingular) => {
            const type = edge.data('type');
            if (type === 'co_author') return 56;
            if (type === 'topic_similarity') return 68;
            return 74;
          },
          componentSpacing: 18,
          edgeElasticity: 120,
          nodeDimensionsIncludeLabels: false,
          gravity: 2.8,
          numIter: 1000,
        } as cytoscape.LayoutOptions,
  );
  layout.run();
}

function CollapsiblePanel({
  title,
  summary,
  collapsed,
  onToggle,
  children,
}: {
  title: string;
  summary?: ReactNode;
  collapsed: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="mt-2.5 border-t border-[var(--pq-border-subtle)] pt-2">
      <button
        type="button"
        onClick={onToggle}
        className="flex h-7 w-full items-center gap-1.5 bg-transparent px-1 text-left text-[12px] font-medium text-[var(--pq-text)]"
      >
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
        )}
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {summary ? (
          <span className="shrink-0 text-[11px] tabular-nums text-[var(--pq-text-faint)]">{summary}</span>
        ) : null}
      </button>
      {collapsed ? null : <div className="pt-1.5">{children}</div>}
    </section>
  );
}

export default function KnowledgeGraphWorkspace() {
  const locale = useAppLocale();
  const l = useLocaleText();
  const isEnglish = locale === 'en-US';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const workspaceRootRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const cyRef = useRef<Core | null>(null);
  const layoutDirtyRef = useRef(false);
  const layoutModeRef = useRef<LayoutMode>('global');
  const quickRelationSourceRef = useRef<KnowledgeGraphNode | null>(null);
  const renderedNodeIdsRef = useRef<Set<string>>(new Set());
  const renderedEdgeIdsRef = useRef<Set<string>>(new Set());
  const renderedLayoutModeRef = useRef<LayoutMode>('global');
  const openNoteTab = useTabsStore((state) => state.openNoteTab);
  const resolvedTheme = useThemeStore((state) => state.resolved);
  const isDarkGraph = resolvedTheme === 'dark';

  const [snapshot, setSnapshot] = useState<KnowledgeGraphSnapshot | null>(null);
  const [libraryPapers, setLibraryPapers] = useState<LiteraturePaper[]>([]);
  const [libraryCategories, setLibraryCategories] = useState<LiteratureCategory[]>([]);
  const [selectedNode, setSelectedNode] = useState<KnowledgeGraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<KnowledgeGraphEdge | null>(null);
  const [hoveredNode, setHoveredNode] = useState<{ node: KnowledgeGraphNode; degree: number } | null>(null);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [hideIsolatedNodes, setHideIsolatedNodes] = useState(true);
  const [colorMode, setColorMode] = useState<ColorMode>('folder');
  const [relationSourceNode, setRelationSourceNode] = useState<KnowledgeGraphNode | null>(null);
  const [quickRelationSourceNode, setQuickRelationSourceNode] = useState<KnowledgeGraphNode | null>(null);
  const [contextMenu, setContextMenu] = useState<GraphContextMenuState>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [perspective, setPerspective] = useState<GraphPerspective>('mixed');
  const [layoutMode, setLayoutMode] = useState<LayoutMode>('global');
  const [localNodeId, setLocalNodeId] = useState('');
  const [localDepth, setLocalDepth] = useState(1);
  const [enabledNodeTypes, setEnabledNodeTypes] = useState<Record<KnowledgeGraphNodeType, boolean>>(
    perspectiveNodeTypes('mixed'),
  );
  const [enabledEdgeTypes, setEnabledEdgeTypes] = useState<Record<KnowledgeGraphEdgeType, boolean>>(
    perspectiveEdgeTypes('mixed'),
  );
  const [relationLabel, setRelationLabel] = useState('related');
  const [relationDescription, setRelationDescription] = useState('');
  const [relationTargetSearch, setRelationTargetSearch] = useState('');
  const [relationWorking, setRelationWorking] = useState(false);
  const [referenceSyncProgress, setReferenceSyncProgress] = useState<LibraryReferenceProgress | null>(null);
  const [referenceSyncWorking, setReferenceSyncWorking] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const containerWidth = useContainerWidth(workspaceRootRef, 1280);
  const isCompactGraph = containerWidth < 860;
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsedPanels, setCollapsedPanels] = useState<Record<string, boolean>>({
    nodeTypes: false,
    edgeTypes: false,
    customRelations: true,
    graphStats: true,
  });

  useEffect(() => {
    const onFocusGraphSearch = () => {
      setSidebarOpen(true);
      window.setTimeout(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      }, 60);
    };
    window.addEventListener(FOCUS_GRAPH_SEARCH_EVENT, onFocusGraphSearch);
    return () => window.removeEventListener(FOCUS_GRAPH_SEARCH_EVENT, onFocusGraphSearch);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => cyRef.current?.resize(), 220);
    return () => window.clearTimeout(timer);
  }, [containerWidth, isCompactGraph, sidebarOpen]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      listLibraryPapers({ limit: 2000, sortBy: 'updatedAt', sortDirection: 'desc' }),
      listLibraryCategories(),
    ])
      .then(([papers, categories]) => {
        if (!cancelled) {
          setLibraryPapers(papers);
          setLibraryCategories(categories);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [refreshToken]);

  const paperById = useMemo(
    () => new Map(libraryPapers.map((p) => [p.id, p])),
    [libraryPapers],
  );
  const categoryById = useMemo(
    () => new Map(libraryCategories.map((c) => [c.id, c])),
    [libraryCategories],
  );

  // Build dynamic semantic color mapping + legend items
  const colorMeta = useMemo(() => {
    const clusterPalette = isDarkGraph ? CLUSTER_COLORS_DARK : CLUSTER_COLORS_LIGHT;
    const ccfPalette = isDarkGraph ? CCF_COLORS_DARK : CCF_COLORS_LIGHT;
    const yearRamp = isDarkGraph ? YEAR_RAMP_DARK : YEAR_RAMP_LIGHT;
    const fallbackColor = isDarkGraph ? '#6d6b64' : '#96938b';

    if (colorMode === 'ccf') {
      return {
        getColor: (node: KnowledgeGraphNode) => {
          if (node.type !== 'paper') return isDarkGraph ? '#5fb88f' : '#3d855c';
          const paper = node.paperId ? paperById.get(node.paperId) : null;
          const rank = lookupCcfRank(paper?.publication || node.subtitle);
          return rank ? ccfPalette[rank.tier] : ccfPalette.none;
        },
        legend: [
          { label: 'CCF A', color: ccfPalette.A },
          { label: 'CCF B', color: ccfPalette.B },
          { label: 'CCF C', color: ccfPalette.C },
          { label: l('未分级', 'Unranked'), color: ccfPalette.none },
        ],
      };
    }

    if (colorMode === 'year') {
      const years = libraryPapers
        .map((p) => Number(p.year))
        .filter((y) => Number.isFinite(y) && y >= 1990 && y <= 2030);
      const minYear = years.length ? Math.min(...years) : 2018;
      const maxYear = years.length ? Math.max(...years) : new Date().getFullYear();
      const span = Math.max(1, maxYear - minYear);
      return {
        getColor: (node: KnowledgeGraphNode) => {
          if (node.type !== 'paper') return isDarkGraph ? '#5fb88f' : '#3d855c';
          const paper = node.paperId ? paperById.get(node.paperId) : null;
          const year = Number(paper?.year);
          if (!Number.isFinite(year)) return fallbackColor;
          const ratio = Math.min(1, Math.max(0, (year - minYear) / span));
          const bucket = Math.min(yearRamp.length - 1, Math.floor(ratio * yearRamp.length));
          return yearRamp[bucket];
        },
        legend: [
          { label: `${minYear}`, color: yearRamp[0] },
          { label: `${Math.round(minYear + span / 2)}`, color: yearRamp[2] },
          { label: `${maxYear}`, color: yearRamp[4] },
        ],
      };
    }

    // Default: folder cluster coloring
    const topFolderCounts = new Map<string, number>();
    for (const paper of libraryPapers) {
      const firstCat = paper.categoryIds.find((id) => {
        const cat = categoryById.get(id);
        return cat && !cat.isSystem;
      });
      if (!firstCat) continue;
      const topId = resolveTopLevelCategoryId(firstCat, categoryById);
      topFolderCounts.set(topId, (topFolderCounts.get(topId) ?? 0) + 1);
    }
    const orderedTopFolders = [...topFolderCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => id);
    const folderColorMap = new Map<string, string>();
    orderedTopFolders.forEach((id, idx) => {
      folderColorMap.set(id, clusterPalette[idx % clusterPalette.length]);
    });

    const legend = orderedTopFolders.slice(0, 6).map((id) => ({
      label: categoryById.get(id)?.name ?? id,
      color: folderColorMap.get(id) ?? fallbackColor,
    }));
    if (legend.length < orderedTopFolders.length) {
      legend.push({ label: l('其他', 'Other'), color: fallbackColor });
    }
    if (legend.length === 0) {
      legend.push({ label: l('文献', 'Papers'), color: clusterPalette[0] });
    }

    return {
      getColor: (node: KnowledgeGraphNode) => {
        if (node.type === 'note') return isDarkGraph ? '#5fb88f' : '#3d855c';
        if (node.type !== 'paper') return fallbackColor;
        const paper = node.paperId ? paperById.get(node.paperId) : null;
        const firstCat = paper?.categoryIds.find((id) => {
          const cat = categoryById.get(id);
          return cat && !cat.isSystem;
        });
        if (!firstCat) return fallbackColor;
        const topId = resolveTopLevelCategoryId(firstCat, categoryById);
        return folderColorMap.get(topId) ?? fallbackColor;
      },
      legend,
    };
  }, [categoryById, colorMode, isDarkGraph, l, libraryPapers, paperById]);

  const toElements = useCallback(
    (graph: KnowledgeGraphSnapshot): ElementDefinition[] => {
      const degreeById = new Map<string, number>();
      for (const edge of graph.edges) {
        degreeById.set(edge.source, (degreeById.get(edge.source) ?? 0) + 1);
        degreeById.set(edge.target, (degreeById.get(edge.target) ?? 0) + 1);
      }
      return [
        ...graph.nodes.map((node) => {
          const degree = degreeById.get(node.id) ?? 0;
          const base = node.type === 'paper' ? 14 : node.type === 'note' ? 13 : 9;
          const size = Math.min(30, base + Math.sqrt(degree) * 3.8);
          return {
            data: {
              ...node,
              shortLabel: shortenNodeLabel(node.label, node.type === 'paper' ? 18 : 14),
              size,
              nodeColor: colorMeta.getColor(node),
            },
          };
        }),
        ...graph.edges.map((edge) => ({ data: edge })),
      ];
    },
    [colorMeta],
  );

  const openGraphNode = useCallback(async (node: KnowledgeGraphNode) => {
    if (node.type === 'paper' && node.paperId) {
      emitOpenLibraryPaper(node.paperId);
      return;
    }
    if (node.type === 'note' && node.noteId) {
      openNoteTab(node.noteId, node.label);
    }
  }, [openNoteTab]);

  const filteredSnapshot = useMemo<KnowledgeGraphSnapshot | null>(() => {
    if (!snapshot) return null;
    const allowedNodeIds = new Set(
      snapshot.nodes.filter((node) => enabledNodeTypes[node.type]).map((node) => node.id),
    );
    const activeEdges = snapshot.edges.filter(
      (edge) =>
        enabledEdgeTypes[edge.type] &&
        allowedNodeIds.has(edge.source) &&
        allowedNodeIds.has(edge.target),
    );
    const connectedIds = new Set<string>();
    for (const edge of activeEdges) {
      connectedIds.add(edge.source);
      connectedIds.add(edge.target);
    }
    const baseNodes = snapshot.nodes.filter((node) => allowedNodeIds.has(node.id));
    const nodes = hideIsolatedNodes && connectedIds.size > 0
      ? baseNodes.filter((node) => connectedIds.has(node.id))
      : baseNodes;
    return { ...snapshot, nodes, edges: activeEdges };
  }, [enabledEdgeTypes, enabledNodeTypes, hideIsolatedNodes, snapshot]);

  const hiddenIsolatedCount = useMemo(() => {
    if (!snapshot || !hideIsolatedNodes) return 0;
    const allowed = new Set(snapshot.nodes.filter((n) => enabledNodeTypes[n.type]).map((n) => n.id));
    const edges = snapshot.edges.filter((e) => enabledEdgeTypes[e.type] && allowed.has(e.source) && allowed.has(e.target));
    if (edges.length === 0) return 0;
    const connected = new Set<string>();
    for (const edge of edges) {
      connected.add(edge.source);
      connected.add(edge.target);
    }
    return Array.from(allowed).filter((id) => !connected.has(id)).length;
  }, [enabledEdgeTypes, enabledNodeTypes, hideIsolatedNodes, snapshot]);

  const nodeById = useMemo(
    () => new Map((snapshot?.nodes ?? []).map((node) => [node.id, node])),
    [snapshot],
  );

  const graphStats = useMemo(() => {
    if (!filteredSnapshot) return [];
    const degreeByNode = new Map(filteredSnapshot.nodes.map((node) => [node.id, 0]));
    for (const edge of filteredSnapshot.edges) {
      degreeByNode.set(edge.source, (degreeByNode.get(edge.source) ?? 0) + 1);
      degreeByNode.set(edge.target, (degreeByNode.get(edge.target) ?? 0) + 1);
    }
    return filteredSnapshot.nodes
      .map((node) => ({ node, degree: degreeByNode.get(node.id) ?? 0 }))
      .filter((item) => item.degree > 0)
      .sort((a, b) => b.degree - a.degree)
      .slice(0, 8);
  }, [filteredSnapshot]);

  const selectedCustomEdges = useMemo(() => {
    if (!snapshot || !selectedNode) return [];
    return snapshot.edges.filter(
      (edge) =>
        (edge.type === 'custom_relation' || edge.type === 'ai_suggested') &&
        (edge.source === selectedNode.id || edge.target === selectedNode.id),
    );
  }, [selectedNode, snapshot]);

  useEffect(() => {
    quickRelationSourceRef.current = quickRelationSourceNode;
  }, [quickRelationSourceNode]);

  const selectGraphNode = useCallback((node: KnowledgeGraphNode, target?: cytoscape.NodeSingular) => {
    const cy = cyRef.current;
    setSelectedNode(node);
    setSelectedEdge(null);
    setContextMenu(null);
    if (!cy) return;
    cy.elements().removeClass('faded focused').unselect();
    const element = target ?? cy.$id(node.id);
    if (element.empty()) return;
    element.select();
    cy.elements().addClass('faded');
    element.removeClass('faded').addClass('focused');
    element.neighborhood().removeClass('faded').addClass('focused');
  }, []);

  const selectGraphEdge = useCallback((edge: KnowledgeGraphEdge, target?: cytoscape.EdgeSingular) => {
    const cy = cyRef.current;
    setSelectedEdge(edge);
    setSelectedNode(null);
    setContextMenu(null);
    if (!cy) return;
    cy.elements().removeClass('faded focused').unselect();
    const element = target ?? cy.$id(edge.id);
    if (element.empty()) return;
    element.select();
    cy.elements().addClass('faded');
    element.removeClass('faded').addClass('focused');
    element.connectedNodes().removeClass('faded').addClass('focused');
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedSearch(search.trim()), 200);
    return () => window.clearTimeout(handle);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    void listenLibraryReferenceProgress((progress) => {
      if (!cancelled) setReferenceSyncProgress(progress);
    })
      .then((unsub) => {
        if (cancelled) unsub();
        else unsubscribe = unsub;
      })
      .catch(console.error);
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadGraph() {
      setLoading(true);
      setError('');
      try {
        const graph = await getKnowledgeGraph({
          search: debouncedSearch,
          localNodeId: layoutMode === 'local' ? localNodeId : '',
          localDepth: layoutMode === 'local' ? localDepth : 0,
          includeTopicEdges: enabledEdgeTypes.topic_similarity,
          includeEmbeddingEdges: false,
          includeReferences: enabledEdgeTypes.paper_cites_paper,
          includeCoAuthors: enabledEdgeTypes.co_author,
          includeCustomRelations: enabledEdgeTypes.custom_relation,
        });
        if (cancelled) return;
        setSnapshot(graph);
        setSelectedNode((cur) => (cur ? graph.nodes.find((n) => n.id === cur.id) ?? null : null));
        setSelectedEdge((cur) => (cur ? graph.edges.find((e) => e.id === cur.id) ?? null : null));
      } catch (loadError) {
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : String(loadError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadGraph();
    return () => {
      cancelled = true;
    };
  }, [
    debouncedSearch,
    enabledEdgeTypes.co_author,
    enabledEdgeTypes.custom_relation,
    enabledEdgeTypes.paper_cites_paper,
    enabledEdgeTypes.topic_similarity,
    layoutMode,
    localDepth,
    localNodeId,
    refreshToken,
  ]);

  const createRelation = useCallback(async (
    source: KnowledgeGraphNode | null,
    target: KnowledgeGraphNode | null,
    label = relationLabel,
    description = relationDescription,
  ) => {
    if (!source || !target || source.id === target.id) {
      setError(l('请选择两个不同节点。', 'Select two different nodes.'));
      return;
    }
    setRelationWorking(true);
    setError('');
    try {
      const relation = await createKnowledgeGraphRelation({
        source: source.id,
        target: target.id,
        label,
        description,
        type: 'custom_relation',
      });
      const edge: KnowledgeGraphEdge = {
        id: relation.id,
        source: relation.source,
        target: relation.target,
        type: relation.type,
        label: relation.label,
        description: relation.description,
        weight: relation.weight ?? 0.6,
        createdAt: relation.createdAt,
        updatedAt: relation.updatedAt,
      };
      setSnapshot((cur) =>
        cur
          ? {
              ...cur,
              edges: cur.edges.some((e) => e.id === edge.id)
                ? cur.edges.map((e) => (e.id === edge.id ? edge : e))
                : [...cur.edges, edge],
            }
          : cur,
      );
      setSelectedEdge(edge);
      setSelectedNode(null);
      setRelationDescription('');
      setRelationLabel('related');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRelationWorking(false);
    }
  }, [l, relationDescription, relationLabel]);

  const createRelationRef = useRef(createRelation);
  createRelationRef.current = createRelation;

  const deleteRelation = async (relationId: string) => {
    setRelationWorking(true);
    setError('');
    try {
      await deleteKnowledgeGraphRelation(relationId);
      setSnapshot((cur) =>
        cur ? { ...cur, edges: cur.edges.filter((edge) => edge.id !== relationId) } : cur,
      );
      setSelectedEdge((cur) => (cur?.id === relationId ? null : cur));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRelationWorking(false);
    }
  };

  // Mount Cytoscape ONCE (never tear down on keystrokes!)
  useEffect(() => {
    if (!containerRef.current) return;

    const cy = cytoscape({
      container: containerRef.current,
      elements: [],
      style: buildGraphStyles(isDarkGraph),
      wheelSensitivity: 1.0,
      minZoom: 0.18,
      maxZoom: 3.5,
    });
    cyRef.current = cy;

    const applySemanticLabels = () => {
      const zoom = cy.zoom();
      setZoomPercent(Math.round(zoom * 100));
      const nodes = cy.nodes();
      if (nodes.length === 0) return;
      const degrees = nodes.map((n) => n.degree()).sort((a, b) => b - a);
      const hubThreshold = Math.max(2, degrees[Math.min(degrees.length - 1, 9)] ?? 2);
      nodes.forEach((node) => {
        const isHub = node.degree() >= hubThreshold;
        node.toggleClass('hub', isHub);
        const hideLabel =
          nodes.length > 45 &&
          zoom < 0.42 &&
          !isHub &&
          !node.selected() &&
          !node.hasClass('focused');
        node.toggleClass('label-hidden', hideLabel);
      });
    };

    cy.on('zoom', applySemanticLabels);
    cy.on('layoutstop', applySemanticLabels);

    cy.on('mouseover', 'node', (event) => {
      const target = event.target;
      const data = target.data() as KnowledgeGraphNode;
      setHoveredNode({ node: data, degree: target.degree() });
      containerRef.current?.style.setProperty('cursor', 'pointer');
      if (!cy.elements(':selected').length) {
        cy.elements().addClass('faded');
        target.removeClass('faded').addClass('focused');
        target.neighborhood().removeClass('faded').addClass('focused');
      }
    });

    cy.on('mouseout', 'node', () => {
      setHoveredNode(null);
      containerRef.current?.style.removeProperty('cursor');
      if (!cy.elements(':selected').length) {
        cy.elements().removeClass('faded focused');
        applySemanticLabels();
      }
    });

    cy.on('tap', 'node', (event) => {
      const data = event.target.data() as KnowledgeGraphNode;
      const quickSource = quickRelationSourceRef.current;
      if (quickSource && quickSource.id !== data.id) {
        void createRelationRef.current(quickSource, data).then(() => {
          setQuickRelationSourceNode(null);
        });
        return;
      }
      selectGraphNode(data, event.target);
    });

    cy.on('tap', 'edge', (event) => {
      selectGraphEdge(event.target.data() as KnowledgeGraphEdge, event.target);
    });

    cy.on('tap', (event) => {
      if (event.target === cy) {
        setSelectedNode(null);
        setSelectedEdge(null);
        setContextMenu(null);
        cy.elements().removeClass('faded focused').unselect();
        applySemanticLabels();
      }
    });

    cy.on('dbltap', 'node', (event) => {
      const data = event.target.data() as KnowledgeGraphNode;
      setLocalNodeId(data.id);
      setLayoutMode('local');
    });

    cy.on('cxttap', 'node', (event) => {
      const data = event.target.data() as KnowledgeGraphNode;
      selectGraphNode(data, event.target);
      const orig = event.originalEvent as MouseEvent | undefined;
      const rect = containerRef.current?.getBoundingClientRect();
      const x = orig?.clientX ?? (rect ? rect.left + event.renderedPosition.x : event.renderedPosition.x);
      const y = orig?.clientY ?? (rect ? rect.top + event.renderedPosition.y : event.renderedPosition.y);
      setContextMenu({ x, y, node: data });
    });

    // Keep Cytoscape synced when the hidden graph tab becomes visible or window/sidebar resizes.
    let hadSize = (containerRef.current.clientWidth > 0 && containerRef.current.clientHeight > 0);
    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      const w = entry?.contentRect.width ?? containerRef.current?.clientWidth ?? 0;
      const h = entry?.contentRect.height ?? containerRef.current?.clientHeight ?? 0;
      if (w <= 0 || h <= 0) {
        hadSize = false;
        return;
      }
      cy.resize();
      const currentZoom = cy.zoom();
      const zoomBroken = !Number.isFinite(currentZoom) || currentZoom <= 0.05;
      if (!hadSize || layoutDirtyRef.current || zoomBroken) {
        hadSize = true;
        if (cy.nodes().length > 0) {
          if (layoutDirtyRef.current || zoomBroken) {
            layoutDirtyRef.current = false;
            runGraphLayout(cy, layoutModeRef.current);
          } else {
            cy.fit(undefined, 48);
          }
        }
      }
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      cy.destroy();
      cyRef.current = null;
    };
  }, [selectGraphEdge, selectGraphNode]);

  useEffect(() => {
    layoutModeRef.current = layoutMode;
  }, [layoutMode]);

  useEffect(() => {
    cyRef.current?.style(buildGraphStyles(isDarkGraph));
  }, [isDarkGraph]);

  // Update elements / recolor smoothly without rerunning layout when only colors change
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || !filteredSnapshot) return;

    const nextNodeIds = new Set(filteredSnapshot.nodes.map((n) => n.id));
    const nextEdgeIds = new Set(filteredSnapshot.edges.map((e) => e.id));
    const nodesChanged = !areStringSetsEqual(renderedNodeIdsRef.current, nextNodeIds);
    const layoutModeChanged = renderedLayoutModeRef.current !== layoutMode;

    if (nodesChanged || layoutModeChanged) {
      cy.elements().remove();
      cy.add(toElements(filteredSnapshot));
      renderedNodeIdsRef.current = nextNodeIds;
      renderedEdgeIdsRef.current = nextEdgeIds;
      renderedLayoutModeRef.current = layoutMode;
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || rect.height <= 0) {
        // Tab is hidden (display: none). Defer layout until ResizeObserver sees real pixel bounds.
        layoutDirtyRef.current = true;
      } else {
        cy.resize();
        layoutDirtyRef.current = false;
        runGraphLayout(cy, layoutMode);
      }
      return;
    }

    for (const edgeId of renderedEdgeIdsRef.current) {
      if (!nextEdgeIds.has(edgeId)) cy.$id(edgeId).remove();
    }
    for (const edge of filteredSnapshot.edges) {
      if (!renderedEdgeIdsRef.current.has(edge.id)) cy.add({ data: edge });
      else cy.$id(edge.id).data(edge);
    }
    for (const node of filteredSnapshot.nodes) {
      const existing = cy.$id(node.id);
      if (!existing.empty()) {
        existing.data({
          nodeColor: colorMeta.getColor(node),
          shortLabel: shortenNodeLabel(node.label, node.type === 'paper' ? 18 : 14),
        });
      }
    }
    renderedEdgeIdsRef.current = nextEdgeIds;
  }, [colorMeta, filteredSnapshot, layoutMode, toElements]);

  const fitGraph = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.resize();
    if (cy.nodes().length > 0) {
      cy.fit(undefined, 48);
    }
  };
  const resetGraphView = () => {
    const cy = cyRef.current;
    setSelectedNode(null);
    setSelectedEdge(null);
    setHoveredNode(null);
    setQuickRelationSourceNode(null);
    setContextMenu(null);
    if (layoutMode !== 'global') {
      setLayoutMode('global');
    }
    if (!cy) return;
    cy.elements().removeClass('dimmed focused hover-dimmed hover-focused');
    cy.elements().unselect();
    cy.resize();
    if (cy.nodes().length > 0) {
      layoutDirtyRef.current = false;
      runGraphLayout(cy, 'global');
    }
  };
  const rerunLayout = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.resize();
    layoutDirtyRef.current = false;
    runGraphLayout(cy, layoutMode);
  };
  const focusSelectedAsLocal = () => {
    if (!selectedNode) return;
    setLocalNodeId(selectedNode.id);
    setLayoutMode('local');
  };
  const focusGraphNode = (node: KnowledgeGraphNode) => {
    const cy = cyRef.current;
    if (!cy) return;
    const target = cy.$id(node.id);
    if (target.empty()) return;
    selectGraphNode(node, target);
    cy.animate({ center: { eles: target }, zoom: Math.max(cy.zoom(), 1.05), duration: 240 });
  };
  const exportGraphPng = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const blob = cy.png({
      output: 'blob',
      full: true,
      scale: 2,
      bg: isDarkGraph ? '#141413' : '#f8f8f5',
    }) as Blob;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `readex-graph-${Date.now()}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };
  const syncReferences = async () => {
    setReferenceSyncWorking(true);
    setError('');
    try {
      await fetchAllLibraryReferences(false);
      setRefreshToken((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setReferenceSyncWorking(false);
    }
  };
  const applyPerspective = (next: GraphPerspective) => {
    setPerspective(next);
    setEnabledNodeTypes(perspectiveNodeTypes(next));
    setEnabledEdgeTypes(perspectiveEdgeTypes(next));
  };
  const startQuickRelation = (node: KnowledgeGraphNode) => {
    setQuickRelationSourceNode(node);
    setRelationSourceNode(node);
    setSelectedNode(node);
    setSelectedEdge(null);
    setContextMenu(null);
  };

  const nodeCount = filteredSnapshot?.nodes.length ?? 0;
  const edgeCount = filteredSnapshot?.edges.length ?? 0;
  const canOpenSelectedNode =
    (selectedNode?.type === 'paper' && Boolean(selectedNode.paperId)) ||
    (selectedNode?.type === 'note' && Boolean(selectedNode.noteId));
  const selectedEdgeSource = selectedEdge ? nodeById.get(selectedEdge.source) : null;
  const selectedEdgeTarget = selectedEdge ? nodeById.get(selectedEdge.target) : null;
  const canDeleteSelectedEdge =
    selectedEdge?.type === 'custom_relation' || selectedEdge?.type === 'ai_suggested';
  const normalizedTargetSearch = relationTargetSearch.trim().toLowerCase();
  const relationTargetOptions = (filteredSnapshot?.nodes ?? [])
    .filter((n) => n.id !== relationSourceNode?.id && (n.type === 'paper' || n.type === 'note'))
    .filter((n) => !normalizedTargetSearch || `${n.label} ${n.subtitle ?? ''}`.toLowerCase().includes(normalizedTargetSearch))
    .slice(0, 40);

  return (
    <div
      ref={workspaceRootRef}
      className={cn(
        'relative flex h-full min-h-0 overflow-hidden',
        isDarkGraph ? 'bg-[#141413]' : 'bg-[#f8f8f5]',
      )}
    >
      {sidebarOpen ? (
        <aside
          className={cn(
            'absolute bottom-3 left-3 top-3 z-30 flex flex-col overflow-hidden rounded-[10px] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)]',
            isCompactGraph ? 'w-[min(276px,calc(100%-24px))]' : 'w-[252px]',
          )}
        >
          <div className="border-b border-[var(--pq-border-subtle)] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[13px] font-semibold text-[var(--pq-text)]">
                  {l('知识图谱', 'Knowledge Graph')}
                </div>
                <div className="text-[11px] tabular-nums text-[var(--pq-text-faint)]">
                  {nodeCount} {l('节点', 'nodes')} · {edgeCount} {l('边', 'edges')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="pq-icon-button h-7 w-7 shrink-0"
                aria-label={l('收起', 'Collapse')}
              >
                <PanelLeftClose className="h-4 w-4" strokeWidth={1.8} />
              </button>
            </div>

            <label className="pq-input mt-2.5 flex h-8 items-center gap-2 px-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
              <input
                ref={searchInputRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={l('搜索节点…', 'Search nodes…')}
                className="min-w-0 flex-1 bg-transparent text-[12px] text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
              />
            </label>

            <label className="mt-2 flex cursor-pointer items-center justify-between text-[11.5px] text-[var(--pq-text-muted)]">
              <span className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={hideIsolatedNodes}
                  onChange={(e) => setHideIsolatedNodes(e.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--pq-accent)]"
                />
                <span>{l('隐藏孤立节点', 'Hide isolated')}</span>
              </span>
              {hiddenIsolatedCount > 0 ? (
                <span className="tabular-nums text-[10.5px] text-[var(--pq-text-faint)]">-{hiddenIsolatedCount}</span>
              ) : null}
            </label>

            <div className="mt-2.5 grid grid-cols-4 gap-0.5 rounded-[6px] bg-[var(--pq-surface-2)] p-0.5">
              {PERSPECTIVES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => applyPerspective(item.id)}
                  className={cn(
                    'h-6 rounded-[4px] bg-transparent text-[11px] font-medium transition-colors',
                    perspective === item.id
                      ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-sm)]'
                      : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                  )}
                >
                  {isEnglish ? item.en : item.zh}
                </button>
              ))}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-auto px-3 pb-3 pt-2">
            <div className="grid grid-cols-2 gap-0.5 rounded-[6px] bg-[var(--pq-surface-2)] p-0.5">
              {(['global', 'local'] as LayoutMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setLayoutMode(mode)}
                  className={cn(
                    'h-6 rounded-[4px] bg-transparent text-[11.5px] font-medium transition-colors',
                    layoutMode === mode
                      ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-sm)]'
                      : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                  )}
                >
                  {mode === 'global' ? l('全局', 'Global') : l('局部', 'Local')}
                </button>
              ))}
            </div>

            {layoutMode === 'local' ? (
              <div className="mt-2 px-1">
                <div className="flex items-center justify-between text-[11px] text-[var(--pq-text-muted)]">
                  <span>{l('跳数深度', 'Depth')}</span>
                  <span className="tabular-nums">{localDepth}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={1}
                  value={localDepth}
                  onChange={(e) => setLocalDepth(Number(e.target.value))}
                  className="mt-1 w-full accent-[var(--pq-accent)]"
                />
              </div>
            ) : null}

            <CollapsiblePanel
              title={l('节点类型', 'Nodes')}
              collapsed={collapsedPanels.nodeTypes}
              onToggle={() => setCollapsedPanels((c) => ({ ...c, nodeTypes: !c.nodeTypes }))}
            >
              <div className="grid grid-cols-2 gap-1">
                {VISIBLE_NODE_TYPES.map((item) => (
                  <label
                    key={item.type}
                    className="flex h-7 items-center gap-1.5 rounded-[5px] px-1.5 text-[11.5px] text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)]"
                  >
                    <input
                      type="checkbox"
                      checked={enabledNodeTypes[item.type]}
                      onChange={() => setEnabledNodeTypes((c) => ({ ...c, [item.type]: !c[item.type] }))}
                      className="h-3.5 w-3.5 accent-[var(--pq-accent)]"
                    />
                    <span>{isEnglish ? item.en : item.zh}</span>
                  </label>
                ))}
              </div>
            </CollapsiblePanel>

            <CollapsiblePanel
              title={l('关系筛选', 'Edges')}
              collapsed={collapsedPanels.edgeTypes}
              onToggle={() => setCollapsedPanels((c) => ({ ...c, edgeTypes: !c.edgeTypes }))}
            >
              <div className="grid grid-cols-2 gap-1">
                {VISIBLE_EDGE_TYPES.map((item) => (
                  <label
                    key={item.type}
                    className="flex h-7 items-center gap-1.5 rounded-[5px] px-1.5 text-[11.5px] text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)]"
                  >
                    <input
                      type="checkbox"
                      checked={enabledEdgeTypes[item.type]}
                      onChange={() => setEnabledEdgeTypes((c) => ({ ...c, [item.type]: !c[item.type] }))}
                      className="h-3.5 w-3.5 accent-[var(--pq-accent)]"
                    />
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: (isDarkGraph ? EDGE_HIGHLIGHT_DARK : EDGE_HIGHLIGHT_LIGHT)[item.type] }}
                    />
                    <span className="truncate">{isEnglish ? item.en : item.zh}</span>
                  </label>
                ))}
              </div>
            </CollapsiblePanel>

            <CollapsiblePanel
              title={l('添加关系', 'Add Relation')}
              collapsed={collapsedPanels.customRelations}
              onToggle={() => setCollapsedPanels((c) => ({ ...c, customRelations: !c.customRelations }))}
            >
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={!selectedNode}
                  onClick={() => selectedNode && setRelationSourceNode(selectedNode)}
                  className="pq-button h-7 w-full justify-center px-2 text-[11.5px] disabled:opacity-40"
                >
                  {relationSourceNode
                    ? shortenNodeLabel(relationSourceNode.label, 16)
                    : l('设选中节点为起点', 'Set source')}
                </button>
                <input
                  value={relationTargetSearch}
                  onChange={(e) => setRelationTargetSearch(e.target.value)}
                  placeholder={l('搜索终点节点', 'Target node')}
                  className="pq-input h-7 w-full px-2 text-[11.5px]"
                />
                <div className="max-h-28 overflow-auto rounded-[5px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
                  {relationTargetOptions.map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => {
                        selectGraphNode(node);
                        if (relationSourceNode && relationSourceNode.id !== node.id) {
                          void createRelation(relationSourceNode, node);
                        }
                      }}
                      className="flex h-7 w-full items-center bg-transparent px-2 text-left text-[11px] text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                    >
                      <span className="truncate">{node.label}</span>
                    </button>
                  ))}
                </div>
                <input
                  value={relationLabel}
                  onChange={(e) => setRelationLabel(e.target.value)}
                  placeholder={l('关系标签，如 extends', 'Label, e.g. extends')}
                  className="pq-input h-7 w-full px-2 text-[11.5px]"
                />
                <button
                  type="button"
                  disabled={relationWorking || !relationSourceNode || !selectedNode || relationSourceNode.id === selectedNode.id}
                  onClick={() => void createRelation(relationSourceNode, selectedNode)}
                  className="pq-button-primary h-7 w-full justify-center px-2 text-[11.5px] disabled:opacity-40"
                >
                  {relationWorking ? l('保存中…', 'Saving…') : l('连接', 'Connect')}
                </button>
              </div>
            </CollapsiblePanel>

            <CollapsiblePanel
              title={l('核心节点', 'Top Hubs')}
              collapsed={collapsedPanels.graphStats}
              onToggle={() => setCollapsedPanels((c) => ({ ...c, graphStats: !c.graphStats }))}
            >
              <div className="space-y-0.5">
                {graphStats.map((item, idx) => (
                  <button
                    key={item.node.id}
                    type="button"
                    onClick={() => focusGraphNode(item.node)}
                    className="flex h-7 w-full items-center gap-1.5 rounded-[4px] bg-transparent px-1.5 text-left text-[11px] text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                  >
                    <span className="w-3.5 shrink-0 tabular-nums text-[var(--pq-text-faint)]">{idx + 1}</span>
                    <span className="min-w-0 flex-1 truncate">{item.node.label}</span>
                    <span className="shrink-0 tabular-nums text-[10px] text-[var(--pq-text-faint)]">{item.degree}</span>
                  </button>
                ))}
              </div>
            </CollapsiblePanel>
          </div>

          <div className="border-t border-[var(--pq-border-subtle)] p-2.5">
            <div className="grid grid-cols-5 gap-1">
              <button type="button" onClick={rerunLayout} className="pq-button h-7 px-0" title={l('重新布局', 'Re-layout')}>
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={fitGraph} className="pq-button h-7 px-0" title={l('适配窗口', 'Fit view')}>
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={focusSelectedAsLocal}
                disabled={!selectedNode}
                className="pq-button h-7 px-0 disabled:opacity-40"
                title={l('局部中心', 'Local center')}
              >
                <Crosshair className="h-3.5 w-3.5" />
              </button>
              <button type="button" onClick={exportGraphPng} className="pq-button h-7 px-0" title={l('导出 PNG', 'Export PNG')}>
                <Download className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void syncReferences()}
                disabled={referenceSyncWorking}
                className="pq-button h-7 px-0 disabled:opacity-40"
                title={l('同步引用关系', 'Sync citations')}
              >
                {referenceSyncWorking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
              </button>
            </div>
            {referenceSyncProgress ? (
              <div className="mt-1.5 truncate text-[10.5px] tabular-nums text-[var(--pq-text-faint)]">
                {referenceSyncProgress.current}/{referenceSyncProgress.total} · +{referenceSyncProgress.fetched}
              </div>
            ) : null}
          </div>
        </aside>
      ) : null}

      {isCompactGraph && sidebarOpen ? (
        <div className="absolute inset-0 z-20 bg-black/30" onClick={() => setSidebarOpen(false)} />
      ) : null}

      <section
        className={cn(
          'relative min-w-0 flex-1 [background-size:22px_22px]',
          isDarkGraph
            ? 'bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,245,0.055)_1px,transparent_0)]'
            : 'bg-[radial-gradient(circle_at_1px_1px,rgba(24,24,22,0.08)_1px,transparent_0)]',
        )}
      >
        <div ref={containerRef} className="h-full w-full" />

        {/* Compact top-left floating controls: Toggle sidebar + Color-by switcher */}
        <div
          className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2 transition-[left] duration-200"
          style={{ left: !isCompactGraph && sidebarOpen ? 276 : undefined }}
        >
          {!sidebarOpen ? (
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="pq-button pointer-events-auto h-7 px-2.5 text-[11.5px] shadow-[var(--pq-shadow-soft)]"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>{l('面板', 'Controls')}</span>
            </button>
          ) : null}

          <div className="pointer-events-auto inline-flex h-7 items-center rounded-[6px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-0.5 shadow-[var(--pq-shadow-soft)]">
            {([
              { id: 'folder' as ColorMode, zh: '文件夹', en: 'Folder' },
              { id: 'ccf' as ColorMode, zh: 'CCF', en: 'CCF' },
              { id: 'year' as ColorMode, zh: '年份', en: 'Year' },
            ]).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setColorMode(item.id)}
                className={cn(
                  'h-6 rounded-[4px] bg-transparent px-2 text-[11px] font-medium transition-colors',
                  colorMode === item.id
                    ? 'bg-[var(--pq-surface-2)] text-[var(--pq-text)]'
                    : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                )}
              >
                {isEnglish ? item.en : item.zh}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={resetGraphView}
            title={l('重置视图与布局', 'Reset view & layout')}
            aria-label={l('重置视图', 'Reset view')}
            className="pq-button pointer-events-auto h-7 gap-1 px-2 text-[11.5px] shadow-[var(--pq-shadow-soft)]"
          >
            <RotateCcw className="h-3 w-3" strokeWidth={1.9} />
            <span>{l('重置视图', 'Reset')}</span>
          </button>

          {quickRelationSourceNode ? (
            <div className="pointer-events-auto flex max-w-[280px] items-center gap-1.5 rounded-[6px] border border-[var(--pq-accent-border)] bg-[var(--pq-surface-1)] px-2.5 py-1 text-[11.5px] text-[var(--pq-text)] shadow-[var(--pq-shadow-soft)]">
              <span className="truncate">{l(`选择要连接的节点：${quickRelationSourceNode.label}`, `Pick target for: ${quickRelationSourceNode.label}`)}</span>
              <button
                type="button"
                onClick={() => setQuickRelationSourceNode(null)}
                className="shrink-0 text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {error ? (
            <div className="pointer-events-auto flex max-w-sm items-center gap-1.5 rounded-[6px] border border-rose-500/30 bg-[var(--pq-error-bg)] px-2.5 py-1 text-[11.5px] text-[var(--pq-error)]">
              <CircleAlert className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{error}</span>
            </div>
          ) : null}
        </div>

        {/* Hover preview card */}
        {hoveredNode && !selectedNode ? (() => {
          const paper = hoveredNode.node.paperId ? paperById.get(hoveredNode.node.paperId) : null;
          const ccf = hoveredNode.node.type === 'paper' ? lookupCcfRank(paper?.publication || hoveredNode.node.subtitle) : null;
          return (
            <div className="pointer-events-none absolute right-3 top-3 z-10 max-w-[270px] rounded-[8px] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] px-3 py-2 shadow-[var(--pq-shadow-float)]">
              <div className="line-clamp-2 text-[12.5px] font-medium leading-[1.38] text-[var(--pq-text)]">
                {hoveredNode.node.label}
              </div>
              {paper?.publication || hoveredNode.node.subtitle ? (
                <div className="mt-1 line-clamp-1 text-[11px] text-[var(--pq-text-muted)]">
                  {paper?.publication || hoveredNode.node.subtitle}
                </div>
              ) : null}
              <div className="mt-1.5 flex items-center gap-2 text-[10.5px] tabular-nums text-[var(--pq-text-faint)]">
                {ccf ? (
                  <span className={cn('inline-flex items-center rounded-[3px] border px-1 text-[10px] font-semibold', ccfBadgeClassName(ccf.tier))}>
                    CCF {ccf.tier}
                  </span>
                ) : null}
                {paper?.year ? <span>{paper.year}</span> : null}
                <span>{l(`${hoveredNode.degree} 条关联`, `${hoveredNode.degree} links`)}</span>
              </div>
            </div>
          );
        })() : null}

        {/* Active color-mode legend */}
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-3 rounded-[6px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 py-1.5 text-[11px] text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-soft)] md:flex">
          {colorMeta.legend.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
              <span className="max-w-[96px] truncate">{item.label}</span>
            </span>
          ))}
        </div>

        {/* Zoom controls */}
        <div className="absolute bottom-3 right-3 z-10 flex items-center overflow-hidden rounded-[6px] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-[11.5px] shadow-[var(--pq-shadow-soft)]">
          <button
            type="button"
            onClick={() => {
              const cy = cyRef.current;
              if (!cy) return;
              cy.zoom({ level: Math.max(0.18, cy.zoom() / 1.25), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
            }}
            className="h-7 w-7 bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
            aria-label={l('缩小', 'Zoom out')}
          >
            −
          </button>
          <button
            type="button"
            onClick={fitGraph}
            className="h-7 border-x border-[var(--pq-border-subtle)] bg-transparent px-2 tabular-nums text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
            title={l('适应窗口', 'Fit view')}
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            onClick={() => {
              const cy = cyRef.current;
              if (!cy) return;
              cy.zoom({ level: Math.min(3.5, cy.zoom() * 1.25), renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 } });
            }}
            className="h-7 w-7 bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
            aria-label={l('放大', 'Zoom in')}
          >
            +
          </button>
        </div>

        {/* Context menu (viewport-clamped portal) */}
        {contextMenu ? (
          <FloatingMenuSurface
            x={contextMenu.x}
            y={contextMenu.y}
            onClose={() => setContextMenu(null)}
            className="pq-popover-in w-40 rounded-[8px] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] py-1 text-[12px] shadow-[var(--pq-shadow-dialog)]"
          >
            <button
              type="button"
              disabled={!(contextMenu.node.type === 'paper' || contextMenu.node.type === 'note')}
              onClick={() => {
                const node = contextMenu.node;
                setContextMenu(null);
                void openGraphNode(node).catch(console.error);
              }}
              className="flex h-7 w-full items-center gap-2 bg-transparent px-3 text-left text-[var(--pq-text)] hover:bg-[var(--pq-hover)] disabled:opacity-40"
            >
              <FileText className="h-3.5 w-3.5" strokeWidth={1.8} />
              {l('打开', 'Open')}
            </button>
            <button
              type="button"
              onClick={() => {
                setLocalNodeId(contextMenu.node.id);
                setLayoutMode('local');
                setContextMenu(null);
              }}
              className="flex h-7 w-full items-center gap-2 bg-transparent px-3 text-left text-[var(--pq-text)] hover:bg-[var(--pq-hover)]"
            >
              <Crosshair className="h-3.5 w-3.5" strokeWidth={1.8} />
              {l('设为局部中心', 'Local center')}
            </button>
            <button
              type="button"
              onClick={() => startQuickRelation(contextMenu.node)}
              className="flex h-7 w-full items-center gap-2 bg-transparent px-3 text-left text-[var(--pq-text)] hover:bg-[var(--pq-hover)]"
            >
              <Link2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              {l('添加关系', 'Connect')}
            </button>
          </FloatingMenuSurface>
        ) : null}

        {loading ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="flex items-center gap-2 rounded-[6px] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 py-1.5 text-[12px] text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-soft)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {l('构建中…', 'Loading…')}
            </div>
          </div>
        ) : null}

        {!loading && !error && nodeCount === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center p-4">
            <div className="rounded-[8px] border border-dashed border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-5 py-6 text-center text-[12px] text-[var(--pq-text-muted)]">
              {l('暂无可显示的节点，请先导入文献或创建笔记。', 'No graph nodes yet. Import papers or create notes first.')}
            </div>
          </div>
        ) : null}

        {selectedNode ? (
          <div className="absolute bottom-12 right-3 max-h-[min(380px,calc(100%-64px))] w-[min(300px,calc(100%-24px))] overflow-y-auto rounded-[8px] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-3 shadow-[var(--pq-shadow-dialog)] sm:bottom-12 sm:right-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1 text-[13px] font-semibold leading-[1.38] text-[var(--pq-text)]">
                {selectedNode.label}
              </div>
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="pq-icon-button h-6 w-6 shrink-0"
                aria-label={l('关闭', 'Close')}
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
            </div>
            {selectedNode.subtitle ? (
              <div className="mt-1 line-clamp-2 text-[11.5px] text-[var(--pq-text-muted)]">
                {selectedNode.subtitle}
              </div>
            ) : null}
            <div className="mt-2.5 flex items-center gap-1.5">
              {canOpenSelectedNode ? (
                <button
                  type="button"
                  onClick={() => void openGraphNode(selectedNode).catch(console.error)}
                  className="pq-button-primary h-7 px-2.5 text-[11.5px]"
                >
                  {l('打开', 'Open')}
                </button>
              ) : null}
              <button type="button" onClick={focusSelectedAsLocal} className="pq-button h-7 px-2.5 text-[11.5px]">
                {l('局部图谱', 'Local')}
              </button>
              <button type="button" onClick={() => startQuickRelation(selectedNode)} className="pq-button h-7 px-2.5 text-[11.5px]">
                {l('添加关系', 'Connect')}
              </button>
            </div>
            {selectedCustomEdges.length > 0 ? (
              <div className="mt-2.5 space-y-1 border-t border-[var(--pq-border-subtle)] pt-2">
                {selectedCustomEdges.map((edge) => {
                  const other = nodeById.get(edge.source === selectedNode.id ? edge.target : edge.source);
                  return (
                    <div key={edge.id} className="flex items-center gap-1.5 text-[11px] text-[var(--pq-text-muted)]">
                      <span className="min-w-0 flex-1 truncate">
                        {edge.label} → {other?.label ?? edge.target}
                      </span>
                      <button
                        type="button"
                        onClick={() => void deleteRelation(edge.id)}
                        className="pq-icon-button h-5 w-5 shrink-0"
                        aria-label={l('删除', 'Delete')}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}

        {selectedEdge ? (
          <div className="absolute bottom-12 right-3 w-[min(300px,calc(100%-24px))] rounded-[8px] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-3 shadow-[var(--pq-shadow-dialog)]">
            <div className="flex items-center gap-2">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: (isDarkGraph ? EDGE_HIGHLIGHT_DARK : EDGE_HIGHLIGHT_LIGHT)[selectedEdge.type] }}
              />
              <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-[var(--pq-text)]">
                {selectedEdge.label || selectedEdge.type}
              </span>
              <button
                type="button"
                onClick={() => setSelectedEdge(null)}
                className="pq-icon-button h-6 w-6 shrink-0"
                aria-label={l('关闭', 'Close')}
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.8} />
              </button>
            </div>
            <div className="mt-2 space-y-1 text-[11.5px] text-[var(--pq-text-muted)]">
              <div className="truncate">{selectedEdgeSource?.label ?? selectedEdge.source}</div>
              <div className="truncate">→ {selectedEdgeTarget?.label ?? selectedEdge.target}</div>
            </div>
            {selectedEdge.description ? (
              <div className="mt-2 rounded-[5px] bg-[var(--pq-surface-2)] px-2 py-1.5 text-[11px] leading-[1.45] text-[var(--pq-text-muted)]">
                {selectedEdge.description}
              </div>
            ) : null}
            <div className="mt-2.5 flex items-center gap-1.5">
              {selectedEdgeSource ? (
                <button type="button" onClick={() => focusGraphNode(selectedEdgeSource)} className="pq-button h-7 px-2.5 text-[11.5px]">
                  {l('起点', 'From')}
                </button>
              ) : null}
              {selectedEdgeTarget ? (
                <button type="button" onClick={() => focusGraphNode(selectedEdgeTarget)} className="pq-button h-7 px-2.5 text-[11.5px]">
                  {l('终点', 'To')}
                </button>
              ) : null}
              {canDeleteSelectedEdge ? (
                <button
                  type="button"
                  onClick={() => {
                    const edgeId = selectedEdge.id;
                    setSelectedEdge(null);
                    void deleteRelation(edgeId);
                  }}
                  className="pq-button ml-auto h-7 px-2.5 text-[11.5px] text-[var(--pq-error)]"
                >
                  {l('删除', 'Delete')}
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
