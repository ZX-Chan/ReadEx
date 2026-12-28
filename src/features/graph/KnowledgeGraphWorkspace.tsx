import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import cytoscape, { type Core, type ElementDefinition, type StylesheetJson } from 'cytoscape';
import {
  BookOpen,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Columns2,
  Copy,
  Crosshair,
  Download,
  FileText,
  Filter,
  GitBranch,
  Link2,
  Loader2,
  Maximize2,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Square,
  StickyNote,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import { Modal } from '../../components/ui';
import { MarkdownPreview } from '../reader/assistantSidebarPrimitives';
import {
  emitOpenLibraryPaper,
  emitOpenPreferences,
  FOCUS_GRAPH_SEARCH_EVENT,
} from '../../app/appEvents';
import { MODEL_PRESETS_UPDATED_EVENT } from '../reader/readerShared';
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
import { ccfBadgeClassName } from '../../utils/ccfRank';
import { lookupVenueRankings } from '../../utils/venueRankings';
import type {
  KnowledgeGraphEdge,
  KnowledgeGraphEdgeType,
  KnowledgeGraphNode,
  KnowledgeGraphNodeType,
  KnowledgeGraphSnapshot,
} from '../../types/knowledgeGraph';
import type { LiteratureCategory, LiteraturePaper, LibraryReferenceProgress } from '../../types/library';
import { cn } from '../../utils/cn';
import { isModelPresetConfigured } from '../reader/readerShared';
import {
  cancelDocumentQaStream,
  resolveGraphAiPreset,
  streamRelatedWorkOutline,
} from './graphAi';
import {
  buildCardNodeLabel,
  buildFallbackRelatedWorkOutline,
  buildRelatedWorkPrompt,
  computeEgoNeighborhood,
  describeEdgeReason,
  formatVenueBadge,
  LANE_COLORS_DARK,
  LANE_COLORS_LIGHT,
  resolveTopLevelCategoryId,
  shortenText,
  type WorkspaceViewMode,
} from './graphUtils';
import { MatrixView } from './MatrixView';
import { measureGraphCard, spaceGraphCards } from './graphCards';
import { TimelineView } from './TimelineView';

type LayoutMode = 'global' | 'local';
type ColorMode = 'folder' | 'ccf' | 'year';
type GraphPerspective = 'mixed' | 'paper' | 'note' | 'reference';
type GraphContextMenuState = { x: number; y: number; node: KnowledgeGraphNode } | null;

const EDGE_HIGHLIGHT_LIGHT: Record<KnowledgeGraphEdgeType, string> = {
  topic_similarity: '#3b6ea5',
  related_by_embedding: '#2c7880',
  note_paper: '#2f7d57',
  note_link: '#2a8c5c',
  paper_tag: '#8a867e',
  note_tag: '#b5883b',
  paper_category: '#7b8085',
  paper_cites_paper: '#c2414b',
  paper_reference: '#8a867e',
  co_author: '#b9721e',
  custom_relation: '#6c528c',
  ai_suggested: '#a64d6d',
};

const EDGE_HIGHLIGHT_DARK: Record<KnowledgeGraphEdgeType, string> = {
  topic_similarity: '#74a8df',
  related_by_embedding: '#5cb8c0',
  note_paper: '#5cb88a',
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

const CCF_COLORS_LIGHT = { A: '#c2414b', B: '#275780', C: '#2f7d57', none: '#8c8980' };
const CCF_COLORS_DARK = { A: '#e06b74', B: '#6ea1ce', C: '#5cb88a', none: '#75736c' };
const YEAR_RAMP_LIGHT = ['#7d8a99', '#4d7e8f', '#3d8678', '#b08b3e', '#bd614a'];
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

function readThemeToken(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

// Custom properties can retain color-mix() and other CSS color functions.
// Cytoscape accepts only a subset. Resolve one pixel through Chromium to
// obtain concrete sRGB values without keeping a probe in the document.
function graphColor(name: string, fallback: string) {
  const value = readThemeToken(name, fallback);
  if (/^#[a-f\d]{6}$/i.test(value)) return value;
  if (!CSS.supports('color', value)) return fallback;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const context = canvas.getContext('2d');
  if (!context) return fallback;
  context.fillStyle = fallback;
  context.fillRect(0, 0, 1, 1);
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

function graphFontFamily() {
  return readThemeToken('--pq-font-family', 'system-ui, sans-serif')
    .split(',').map(name => name.trim().replace(/'/g, '"')).filter(name => /^[\w" -]+$/.test(name))
    .join(', ') || 'system-ui, sans-serif';
}

function buildGraphStyles(isDark: boolean): StylesheetJson {
  const edgePalette = isDark ? EDGE_HIGHLIGHT_DARK : EDGE_HIGHLIGHT_LIGHT;
  const canvasBg = graphColor('--pq-bg-primary', isDark ? '#141413' : '#f8f8f5');
  const cardBg = graphColor('--pq-surface-1', isDark ? '#20201e' : '#ffffff');
  // Cytoscape's canvas stylesheet does not resolve CSS variables or 8-digit hex colors.
  const noteToken = readThemeToken('--pq-success-bg', '');
  const noteBg = /^#[a-f\d]{6}$/i.test(noteToken) ? noteToken : isDark ? '#1a2a22' : '#eff7f2';
  const fontFamily = graphFontFamily();
  const pillBg = graphColor('--pq-surface-2', isDark ? '#262623' : '#f1f1ed');
  const labelColor = graphColor('--pq-text', isDark ? '#e6e4dc' : '#1f1e1b');
  const mutedLabel = graphColor('--pq-text-muted', isDark ? '#a6a39a' : '#636058');
  const selectBorder = graphColor('--pq-accent', isDark ? '#f0efe9' : '#1c1b18');
  const edgeRest = graphColor('--pq-text-faint', isDark ? '#66645d' : '#a8a59c');

  return [
    {
      selector: 'node',
      style: {
        shape: 'round-rectangle',
        width: 'data(cardWidth)',
        height: 'data(cardHeight)',
        padding: '9px',
        label: 'data(cardLabel)',
        'font-family': fontFamily,
        'font-size': 11.5,
        'font-weight': 500,
        'line-height': 1.35,
        color: labelColor,
        'text-valign': 'center',
        'text-halign': 'center',
        'text-wrap': 'wrap',
        'text-max-width': 194,
        'background-color': cardBg,
        'border-color': 'data(nodeColor)',
        'border-width': 1.6,
        'corner-radius': 10,
        'overlay-opacity': 0,
        'transition-property': 'opacity, border-color, border-width, background-color',
        'transition-duration': 150,
      },
    },
    {
      selector: 'node[type = "paper"]',
      style: {
        padding: '10px',
        'text-max-width': 194,
        'corner-radius': 10,
        'background-color': cardBg,
        'border-color': 'data(nodeColor)',
        'border-width': 1.75,
      },
    },
    {
      selector: 'node.hub',
      style: {
        'font-weight': 600,
        'font-size': 12,
        'border-width': 2.2,
      },
    },
    {
      selector: 'node.label-compact',
      style: {
        label: 'data(compactLabel)',
        width: 'data(compactWidth)',
        height: 14,
        padding: '6px',
        'font-size': 9.5,
        'text-max-width': 184,
      },
    },
    {
      selector: 'node[type = "note"]',
      style: {
        shape: 'round-rectangle',
        'corner-radius': 14,
        padding: '7px',
        'background-color': noteBg,
        'border-color': isDark ? '#5cb88a' : '#2f7d57',
        'border-width': 1.4,
        'font-size': 10,
        'text-max-width': 146,
      },
    },
    {
      selector: 'node[type = "tag"]',
      style: {
        shape: 'round-rectangle',
        'corner-radius': 14,
        padding: '5px',
        'background-color': pillBg,
        'border-color': isDark ? '#585650' : '#c8c5bc',
        'border-width': 1,
        color: mutedLabel,
        'font-size': 9.5,
      },
    },
    {
      selector: 'node[type = "category"]',
      style: {
        shape: 'round-rectangle',
        'corner-radius': 10,
        padding: '6px',
        'background-color': canvasBg,
        'border-color': isDark ? '#706e67' : '#9b988e',
        'border-width': 1.4,
        'border-style': 'dashed',
        color: mutedLabel,
        'font-size': 10,
      },
    },
    {
      selector: 'edge',
      style: {
        width: 'mapData(weight, 0, 1, 1.0, 2.0)',
        'line-color': edgeRest,
        'target-arrow-color': edgeRest,
        'curve-style': 'bezier',
        'control-point-step-size': 30,
        'line-cap': 'round',
        opacity: isDark ? 0.30 : 0.35,
        'overlay-opacity': 0,
        'transition-property': 'opacity, line-color, width',
        'transition-duration': 150,
      },
    },
    {
      selector: 'edge[type = "paper_cites_paper"], edge[type = "note_link"], edge[type = "custom_relation"]',
      style: { 'target-arrow-shape': 'vee', 'arrow-scale': 0.78 },
    },
    {
      selector: 'edge[type = "co_author"]',
      style: { 'line-style': 'dashed', 'line-dash-pattern': [6, 4] },
    },
    {
      selector: 'edge[type = "paper_tag"], edge[type = "note_tag"], edge[type = "paper_category"]',
      style: { 'line-style': 'dotted', opacity: isDark ? 0.14 : 0.18 },
    },
    // Soft fade for non-ego elements
    { selector: '.faded', style: { opacity: 0.1 } },
    // A compact node can be promoted on hover without a zoom event.
    {
      selector: 'node.ego-center, node.ego-hop1, node.ego-hop2, node:selected',
      style: {
        label: 'data(cardLabel)',
        width: 'data(cardWidth)',
        height: 'data(cardHeight)',
        'text-max-width': 194,
        'font-size': 11.5,
      },
    },
    // Ego 2-hop highlight (softer tier)
    {
      selector: 'node.ego-hop2',
      style: {
        opacity: 0.82,
        'z-index': 16,
      },
    },
    {
      selector: 'edge.ego-hop2',
      style: {
        opacity: 0.56,
        width: 1.6,
        'z-index': 12,
      },
    },
    // Ego 1-hop & center highlight
    {
      selector: 'node.ego-hop1',
      style: {
        opacity: 1,
        'border-width': 2.2,
        'z-index': 22,
      },
    },
    {
      selector: 'node.ego-center, node:selected',
      style: {
        opacity: 1,
        'border-width': 2.8,
        'border-color': selectBorder,
        'font-weight': 600,
        'z-index': 30,
      },
    },
    {
      selector: 'edge.ego-hop1',
      style: {
        opacity: 0.88,
        width: 2.2,
        label: 'data(label)',
        'font-size': 9.5,
        color: labelColor,
        'text-background-color': canvasBg,
        'text-background-opacity': 0.94,
        'text-background-padding': 3,
        'text-rotation': 'autorotate',
        'z-index': 18,
      },
    },
    { selector: 'edge.ego-hop1[type = "topic_similarity"], edge.ego-hop2[type = "topic_similarity"]', style: { 'line-color': edgePalette.topic_similarity, 'target-arrow-color': edgePalette.topic_similarity } },
    { selector: 'edge.ego-hop1[type = "co_author"], edge.ego-hop2[type = "co_author"]', style: { 'line-color': edgePalette.co_author, 'target-arrow-color': edgePalette.co_author } },
    { selector: 'edge.ego-hop1[type = "paper_cites_paper"], edge.ego-hop2[type = "paper_cites_paper"]', style: { 'line-color': edgePalette.paper_cites_paper, 'target-arrow-color': edgePalette.paper_cites_paper } },
    { selector: 'edge.ego-hop1[type = "note_paper"], edge.ego-hop1[type = "note_link"], edge.ego-hop2[type = "note_paper"], edge.ego-hop2[type = "note_link"]', style: { 'line-color': edgePalette.note_paper, 'target-arrow-color': edgePalette.note_paper } },
    { selector: 'edge.ego-hop1[type = "custom_relation"], edge.ego-hop2[type = "custom_relation"]', style: { 'line-color': edgePalette.custom_relation, 'target-arrow-color': edgePalette.custom_relation } },
    { selector: 'edge:selected', style: { opacity: 1, width: 2.6, 'line-color': selectBorder, 'target-arrow-color': selectBorder } },
  ] as unknown as StylesheetJson;
}

function runGraphLayout(cy: Core, mode: LayoutMode) {
  const arrangeCards = mode === 'global' && cy.nodes().length <= 64;
  const layout = cy.layout(
    mode === 'local'
      ? {
          name: 'concentric',
          animate: true,
          animationDuration: 300,
          fit: true,
          padding: 56,
          concentric: (node) => node.degree(),
          levelWidth: () => 2,
          minNodeSpacing: 84,
        } as cytoscape.LayoutOptions
      : {
          name: 'cose',
          animate: !arrangeCards,
          animationDuration: 320,
          fit: !arrangeCards,
          padding: 46,
          nodeRepulsion: 9500,
          idealEdgeLength: (edge: cytoscape.EdgeSingular) => {
            const type = edge.data('type');
            if (type === 'co_author') return 120;
            if (type === 'topic_similarity') return 145;
            return 155;
          },
          componentSpacing: 48,
          edgeElasticity: 90,
          nodeDimensionsIncludeLabels: true,
          gravity: 0.9,
          numIter: 900,
        } as cytoscape.LayoutOptions,
  );
  if (arrangeCards) {
    layout.one('layoutstop', () => {
      const nodes = cy.nodes();
      if (cy.destroyed() || !nodes.length || !cy.width() || !cy.height()) return;
      const positions = spaceGraphCards(nodes.map(node => ({
        ...node.position(), width: node.outerWidth(), height: node.outerHeight(),
      })), cy.width() / cy.height());
      nodes.positions((_node, index) => ({ x: positions[index].x, y: positions[index].y }));
      cy.fit(nodes, 60);
      if (cy.zoom() > 1.35) {
        cy.zoom(1.35);
        cy.center(nodes);
      }
    });
  }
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
        className="flex h-7 w-full items-center gap-1.5 bg-transparent px-1 text-left text-pq-sm font-medium text-[var(--pq-text)]"
      >
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
        )}
        <span className="min-w-0 flex-1 truncate">{title}</span>
        {summary ? (
          <span className="shrink-0 text-pq-xs tabular-nums text-[var(--pq-text-faint)]">{summary}</span>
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
  const scene = useThemeStore(state => state.scene);
  const isDarkGraph = resolvedTheme === 'dark';

  // Top 3-view switcher state
  const [activeView, setActiveView] = useState<WorkspaceViewMode>('graph');
  const [matrixSelectedPaperIds, setMatrixSelectedPaperIds] = useState<string[]>([]);

  // Graph data & selection state
  const [snapshot, setSnapshot] = useState<KnowledgeGraphSnapshot | null>(null);
  const [libraryPapers, setLibraryPapers] = useState<LiteraturePaper[]>([]);
  const [libraryCategories, setLibraryCategories] = useState<LiteratureCategory[]>([]);
  const [selectedNode, setSelectedNode] = useState<KnowledgeGraphNode | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<KnowledgeGraphEdge | null>(null);
  const [egoHops, setEgoHops] = useState<1 | 2>(1);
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
  const [selectedRelationTargetId, setSelectedRelationTargetId] = useState<string | null>(null);
  const [matrixMounted, setMatrixMounted] = useState(false);
  const [relationWorking, setRelationWorking] = useState(false);
  const [referenceSyncProgress, setReferenceSyncProgress] = useState<LibraryReferenceProgress | null>(null);
  const [referenceSyncWorking, setReferenceSyncWorking] = useState(false);
  const [refreshToken, setRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Related Work outline modal state
  const [relatedWorkOpen, setRelatedWorkOpen] = useState(false);
  const [relatedWorkMarkdown, setRelatedWorkMarkdown] = useState('');
  const [relatedWorkLoading, setRelatedWorkLoading] = useState(false);
  const [relatedWorkError, setRelatedWorkError] = useState('');
  const [relatedWorkMissingModel, setRelatedWorkMissingModel] = useState(false);
  const [relatedWorkCopied, setRelatedWorkCopied] = useState(false);
  const relatedWorkRequestIdRef = useRef<string>('');
  const hasInitialFitRef = useRef(false);

  useEffect(() => {
    const clearMissing = () => setRelatedWorkMissingModel(false);
    window.addEventListener(MODEL_PRESETS_UPDATED_EVENT, clearMissing);
    return () => window.removeEventListener(MODEL_PRESETS_UPDATED_EVENT, clearMissing);
  }, []);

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
    if (activeView === 'matrix') {
      setMatrixMounted(true);
    }
  }, [activeView]);

  useEffect(() => {
    const onFocusGraphSearch = () => {
      setActiveView('graph');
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
    if (activeView !== 'graph') return;
    const timer = window.setTimeout(() => cyRef.current?.resize(), 180);
    return () => window.clearTimeout(timer);
  }, [activeView, containerWidth, isCompactGraph, sidebarOpen, selectedNode, selectedEdge]);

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

  // Semantic color mapping + legend
  const colorMeta = useMemo(() => {
    const clusterPalette = isDarkGraph ? LANE_COLORS_DARK : LANE_COLORS_LIGHT;
    const ccfPalette = isDarkGraph ? CCF_COLORS_DARK : CCF_COLORS_LIGHT;
    const yearRamp = isDarkGraph ? YEAR_RAMP_DARK : YEAR_RAMP_LIGHT;
    const fallbackColor = isDarkGraph ? '#75736c' : '#8c8980';

    if (colorMode === 'ccf') {
      return {
        getColor: (node: KnowledgeGraphNode) => {
          if (node.type !== 'paper') return isDarkGraph ? '#5cb88a' : '#2f7d57';
          const paper = node.paperId ? paperById.get(node.paperId) : null;
          const rank = lookupVenueRankings(paper?.publication || node.subtitle, paper ?? undefined).ccf;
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
          if (node.type !== 'paper') return isDarkGraph ? '#5cb88a' : '#2f7d57';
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
        if (node.type === 'note') return isDarkGraph ? '#5cb88a' : '#2f7d57';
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

  const formatCard = useMemo(() => {
    const context = document.createElement('canvas').getContext('2d');
    if (context) context.font = '600 12px ' + graphFontFamily();
    const measure = (value: string) => context?.measureText(value).width ?? value.length * 10;
    return (node: KnowledgeGraphNode, paper?: LiteraturePaper | null) => {
      const compactLabel = shortenText(node.label, 14);
      return {
        ...measureGraphCard(buildCardNodeLabel(node, paper), measure, node.type === 'paper' ? 184 : 136),
        compactLabel, compactWidth: Math.ceil(measure(compactLabel)) + 2,
      };
    };
  }, []);

  const toElements = useCallback(
    (graph: KnowledgeGraphSnapshot): ElementDefinition[] => {
      return [
        ...graph.nodes.map((node) => {
          const paper = node.paperId ? paperById.get(node.paperId) : null;
          return {
            data: {
              ...node,
              ...formatCard(node, paper),
              nodeColor: colorMeta.getColor(node),
            },
          };
        }),
        ...graph.edges.map((edge) => ({ data: edge })),
      ];
    },
    [colorMeta, paperById, formatCard],
  );

  const openGraphNode = useCallback(
    (node: KnowledgeGraphNode, options?: { splitMode?: boolean }) => {
      if (node.type === 'paper' && node.paperId) {
        emitOpenLibraryPaper(node.paperId, options);
        return;
      }
      if (node.type === 'note' && node.noteId) {
        openNoteTab(node.noteId, node.label);
      }
    },
    [openNoteTab],
  );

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
    const nodes =
      hideIsolatedNodes && connectedIds.size > 0
        ? baseNodes.filter((node) => connectedIds.has(node.id))
        : baseNodes;
    return { ...snapshot, nodes, edges: activeEdges };
  }, [enabledEdgeTypes, enabledNodeTypes, hideIsolatedNodes, snapshot]);

  const hiddenIsolatedCount = useMemo(() => {
    if (!snapshot || !hideIsolatedNodes) return 0;
    const allowed = new Set(snapshot.nodes.filter((n) => enabledNodeTypes[n.type]).map((n) => n.id));
    const edges = snapshot.edges.filter(
      (e) => enabledEdgeTypes[e.type] && allowed.has(e.source) && allowed.has(e.target),
    );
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

  // Ego neighborhood (1~2 hops) for selected node
  const egoNeighborhood = useMemo(
    () =>
      selectedNode
        ? computeEgoNeighborhood(filteredSnapshot, selectedNode.id, egoHops, locale)
        : null,
    [egoHops, filteredSnapshot, locale, selectedNode],
  );

  const egoPaperIds = useMemo(() => {
    if (!egoNeighborhood || !selectedNode) return [];
    const ids: string[] = [];
    if (selectedNode.type === 'paper' && selectedNode.paperId) {
      ids.push(selectedNode.paperId);
    }
    for (const neighbor of egoNeighborhood.neighbors) {
      if (neighbor.node.type === 'paper' && neighbor.node.paperId) {
        ids.push(neighbor.node.paperId);
      }
    }
    return Array.from(new Set(ids));
  }, [egoNeighborhood, selectedNode]);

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

  useEffect(() => {
    quickRelationSourceRef.current = quickRelationSourceNode;
  }, [quickRelationSourceNode]);

  // Apply Ego Focus classes on Cytoscape whenever selectedNode, selectedEdge, or egoHops changes
  const applyEgoClasses = useCallback(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.elements().removeClass('faded ego-center ego-hop1 ego-hop2');

    if (selectedNode && egoNeighborhood) {
      cy.elements().addClass('faded');
      const centerEl = cy.$id(selectedNode.id);
      if (!centerEl.empty()) {
        centerEl.removeClass('faded').addClass('ego-center').select();
      }
      for (const id of egoNeighborhood.hop1NodeIds) {
        cy.$id(id).removeClass('faded').addClass('ego-hop1');
      }
      for (const id of egoNeighborhood.hop2NodeIds) {
        cy.$id(id).removeClass('faded').addClass('ego-hop2');
      }
      for (const edgeId of egoNeighborhood.hop1EdgeIds) {
        cy.$id(edgeId).removeClass('faded').addClass('ego-hop1');
      }
      for (const edgeId of egoNeighborhood.hop2EdgeIds) {
        cy.$id(edgeId).removeClass('faded').addClass('ego-hop2');
      }
      return;
    }

    if (selectedEdge) {
      const edgeEl = cy.$id(selectedEdge.id);
      if (!edgeEl.empty()) {
        cy.elements().addClass('faded');
        edgeEl.removeClass('faded').addClass('ego-hop1').select();
        edgeEl.connectedNodes().removeClass('faded').addClass('ego-hop1');
      }
    }
  }, [egoNeighborhood, selectedEdge, selectedNode]);

  useEffect(() => {
    applyEgoClasses();
  }, [applyEgoClasses]);

  const selectGraphNode = useCallback((node: KnowledgeGraphNode) => {
    setSelectedNode(node);
    setSelectedEdge(null);
    setContextMenu(null);
  }, []);

  const selectGraphEdge = useCallback((edge: KnowledgeGraphEdge) => {
    setSelectedEdge(edge);
    setSelectedNode(null);
    setContextMenu(null);
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedNode(null);
    setSelectedEdge(null);
    setContextMenu(null);
    const cy = cyRef.current;
    if (cy) {
      cy.elements().removeClass('faded ego-center ego-hop1 ego-hop2').unselect();
    }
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

  const createRelation = useCallback(
    async (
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
        setSelectedRelationTargetId(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setRelationWorking(false);
      }
    },
    [l, relationDescription, relationLabel],
  );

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

  // Mount Cytoscape ONCE
  useEffect(() => {
    if (!containerRef.current) return;

    const cy = cytoscape({
      container: containerRef.current,
      elements: [],
      style: buildGraphStyles(isDarkGraph),
      minZoom: 0.16,
      maxZoom: 3.2,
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
        const useCompact =
          nodes.length > 35 &&
          zoom < 0.48 &&
          !isHub &&
          !node.selected() &&
          !node.hasClass('ego-center') &&
          !node.hasClass('ego-hop1');
        node.toggleClass('label-compact', useCompact);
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
        target.removeClass('faded').addClass('ego-center');
        target.neighborhood().removeClass('faded').addClass('ego-hop1');
      }
    });

    cy.on('mouseout', 'node', () => {
      setHoveredNode(null);
      containerRef.current?.style.removeProperty('cursor');
      if (!cy.elements(':selected').length) {
        cy.elements().removeClass('faded ego-center ego-hop1 ego-hop2');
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
      selectGraphNode(data);
    });

    cy.on('tap', 'edge', (event) => {
      selectGraphEdge(event.target.data() as KnowledgeGraphEdge);
    });

    cy.on('tap', (event) => {
      if (event.target === cy) {
        clearSelection();
        applySemanticLabels();
      }
    });

    cy.on('dbltap', 'node', (event) => {
      const data = event.target.data() as KnowledgeGraphNode;
      if (data.type === 'paper' || data.type === 'note') {
        openGraphNode(data);
      }
    });

    cy.on('cxttap', 'node', (event) => {
      const data = event.target.data() as KnowledgeGraphNode;
      selectGraphNode(data);
      const orig = event.originalEvent as MouseEvent | undefined;
      const rect = containerRef.current?.getBoundingClientRect();
      const x = orig?.clientX ?? (rect ? rect.left + event.renderedPosition.x : event.renderedPosition.x);
      const y = orig?.clientY ?? (rect ? rect.top + event.renderedPosition.y : event.renderedPosition.y);
      setContextMenu({ x, y, node: data });
    });

    let hadSize = containerRef.current.clientWidth > 0 && containerRef.current.clientHeight > 0;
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
            hasInitialFitRef.current = true;
          } else if (!hasInitialFitRef.current) {
            cy.fit(undefined, 54);
            hasInitialFitRef.current = true;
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
  }, [clearSelection, openGraphNode, selectGraphEdge, selectGraphNode]);

  useEffect(() => {
    layoutModeRef.current = layoutMode;
  }, [layoutMode]);

  useEffect(() => {
    cyRef.current?.style(buildGraphStyles(isDarkGraph));
  }, [isDarkGraph, scene]);

  // Sync elements smoothly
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
        const paper = node.paperId ? paperById.get(node.paperId) : null;
        existing.data({
          nodeColor: colorMeta.getColor(node),
          ...formatCard(node, paper),
        });
      }
    }
    renderedEdgeIdsRef.current = nextEdgeIds;
  }, [colorMeta, filteredSnapshot, layoutMode, paperById, toElements, formatCard]);

  const fitGraph = () => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.resize();
    if (cy.nodes().length > 0) {
      cy.fit(undefined, 54);
    }
  };

  const resetGraphView = () => {
    const cy = cyRef.current;
    clearSelection();
    setHoveredNode(null);
    setQuickRelationSourceNode(null);
    if (layoutMode !== 'global') {
      setLayoutMode('global');
    }
    if (!cy) return;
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

  const focusGraphNode = useCallback(
    (node: KnowledgeGraphNode) => {
      const cy = cyRef.current;
      selectGraphNode(node);
      if (!cy) return;
      const target = cy.$id(node.id);
      if (target.empty()) return;
      cy.animate({ center: { eles: target }, zoom: Math.max(cy.zoom(), 1.0), duration: 240 });
    },
    [selectGraphNode],
  );

  const handleLocatePaperInGraph = useCallback(
    (paperId: string) => {
      setActiveView('graph');
      const targetNode =
        filteredSnapshot?.nodes.find((n) => n.paperId === paperId) ??
        snapshot?.nodes.find((n) => n.paperId === paperId);
      if (!targetNode) return;
      if (hideIsolatedNodes && !filteredSnapshot?.nodes.some((n) => n.id === targetNode.id)) {
        setHideIsolatedNodes(false);
      }
      window.setTimeout(() => {
        focusGraphNode(targetNode);
      }, 120);
    },
    [filteredSnapshot, focusGraphNode, hideIsolatedNodes, snapshot],
  );

  const handleAddPaperToMatrix = useCallback((paperId: string) => {
    setMatrixSelectedPaperIds((prev) =>
      prev.includes(paperId) ? prev : [...prev, paperId],
    );
    setActiveView('matrix');
  }, []);

  const handleSendEgoToMatrix = useCallback(() => {
    if (egoPaperIds.length === 0) return;
    setMatrixSelectedPaperIds((prev) =>
      Array.from(new Set([...prev, ...egoPaperIds])).slice(0, 12),
    );
    setActiveView('matrix');
  }, [egoPaperIds]);

  const handleGenerateRelatedWork = useCallback(
    async (targetNode?: KnowledgeGraphNode | null) => {
      const node = targetNode ?? selectedNode;
      if (!node || !filteredSnapshot) return;
      const ego = computeEgoNeighborhood(filteredSnapshot, node.id, egoHops, locale);
      if (!ego) return;

      const centerPaper = node.paperId ? paperById.get(node.paperId) ?? null : null;
      setRelatedWorkOpen(true);
      setRelatedWorkError('');
      setRelatedWorkMissingModel(false);
      setRelatedWorkCopied(false);

      const { preset } = await resolveGraphAiPreset();
      if (!preset || !isModelPresetConfigured(preset)) {
        setRelatedWorkMissingModel(true);
        setRelatedWorkLoading(false);
        setRelatedWorkMarkdown(
          buildFallbackRelatedWorkOutline({
            centerNode: node,
            centerPaper,
            ego,
            paperById,
            locale,
          }),
        );
        return;
      }

      setRelatedWorkLoading(true);
      setRelatedWorkMarkdown('');
      const { systemContext, userPrompt } = buildRelatedWorkPrompt({
        centerNode: node,
        centerPaper,
        ego,
        paperById,
        locale,
      });

      try {
        const finalText = await streamRelatedWorkOutline({
          preset,
          title: node.label,
          systemContext,
          userPrompt,
          locale,
          onRequestId: (id) => {
            relatedWorkRequestIdRef.current = id;
          },
          onDelta: (fullText) => {
            setRelatedWorkMarkdown(fullText);
          },
        });
        if (finalText) {
          setRelatedWorkMarkdown(finalText);
        }
      } catch (err) {
        setRelatedWorkError(err instanceof Error ? err.message : String(err));
        setRelatedWorkMarkdown((cur) =>
          cur ||
          buildFallbackRelatedWorkOutline({
            centerNode: node,
            centerPaper,
            ego,
            paperById,
            locale,
          }),
        );
      } finally {
        setRelatedWorkLoading(false);
        relatedWorkRequestIdRef.current = '';
      }
    },
    [egoHops, filteredSnapshot, locale, paperById, selectedNode],
  );

  const stopRelatedWorkStream = () => {
    if (relatedWorkRequestIdRef.current) {
      void cancelDocumentQaStream(relatedWorkRequestIdRef.current);
      relatedWorkRequestIdRef.current = '';
      setRelatedWorkLoading(false);
    }
  };

  const copyRelatedWorkMarkdown = async () => {
    if (!relatedWorkMarkdown) return;
    try {
      await navigator.clipboard.writeText(relatedWorkMarkdown);
      setRelatedWorkCopied(true);
      window.setTimeout(() => setRelatedWorkCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const downloadRelatedWorkMarkdown = () => {
    if (!relatedWorkMarkdown) return;
    const blob = new Blob([relatedWorkMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `related-work-outline-${Date.now()}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const exportGraphPng = () => {
    const cy = cyRef.current;
    if (!cy) return;
    const blob = cy.png({
      output: 'blob',
      full: true,
      scale: 2,
      bg: graphColor('--pq-bg-primary', isDarkGraph ? '#141413' : '#f8f8f5'),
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
  const selectedPaper = selectedNode?.paperId ? paperById.get(selectedNode.paperId) ?? null : null;
  const selectedPaperBadge = selectedNode?.type === 'paper'
    ? formatVenueBadge(selectedPaper, selectedNode.subtitle)
    : null;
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
    .filter(
      (n) =>
        !normalizedTargetSearch ||
        `${n.label} ${n.subtitle ?? ''}`.toLowerCase().includes(normalizedTargetSearch),
    )
    .slice(0, 40);

  const viewTabs: Array<{
    id: WorkspaceViewMode;
    zh: string;
    en: string;
    icon: typeof Network;
    badge?: number;
  }> = [
    { id: 'graph', zh: '关系图谱', en: 'Graph', icon: Network },
    { id: 'timeline', zh: '研究脉络', en: 'Timeline', icon: CalendarRange },
    {
      id: 'matrix',
      zh: '对比矩阵',
      en: 'Matrix',
      icon: Table2,
      badge: matrixSelectedPaperIds.length || undefined,
    },
  ];

  return (
    <div
      ref={workspaceRootRef}
      className="relative flex h-full min-h-0 flex-col overflow-hidden bg-[var(--pq-bg-primary)]"
    >
      {/* Shared Top Workspace Header + 3-View Switcher */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-4">
        {/* Left title & counts */}
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--pq-radius-md)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]">
            <Network className="h-4 w-4" strokeWidth={1.9} />
          </div>
          <div className="min-w-0">
            <div className="truncate text-pq-base font-semibold text-[var(--pq-text)]">
              {l('文献知识图谱', 'Literature Knowledge Workspace')}
            </div>
            <div className="hidden text-pq-xs tabular-nums text-[var(--pq-text-faint)] sm:block">
              {l(
                `${libraryPapers.length} 篇文献 · ${edgeCount} 条关联`,
                `${libraryPapers.length} papers · ${edgeCount} links`,
              )}
            </div>
          </div>
        </div>

        {/* Center 3-View Segmented Switcher */}
        <nav
          aria-label={l('切换图谱视图', 'Switch workspace view')}
          className="inline-flex items-center rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-0.5"
        >
          {viewTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveView(tab.id)}
                className={cn(
                  'inline-flex h-7 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-3 text-pq-sm font-medium transition-colors duration-150',
                  active
                    ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)] shadow-[var(--pq-shadow-float)]'
                    : 'bg-transparent text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                )}
              >
                <Icon
                  className={cn(
                    'h-3.5 w-3.5',
                    active ? 'text-[var(--pq-accent)]' : 'text-[var(--pq-text-faint)]',
                  )}
                  strokeWidth={1.9}
                />
                <span>{isEnglish ? tab.en : tab.zh}</span>
                {tab.badge ? (
                  <span className="rounded-full bg-[var(--pq-accent-soft)] px-1.5 py-0.5 text-pq-xs font-semibold tabular-nums text-[var(--pq-accent)]">
                    {tab.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* Right quick utilities */}
        <div className="flex items-center gap-1.5">
          {referenceSyncProgress && referenceSyncWorking ? (
            <span className="hidden text-pq-xs tabular-nums text-[var(--pq-text-faint)] md:inline">
              {referenceSyncProgress.current}/{referenceSyncProgress.total}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => void syncReferences()}
            disabled={referenceSyncWorking}
            title={l('同步库内文献引用关系', 'Sync citation relations')}
            className="pq-button h-7 gap-1.5 px-2.5 text-pq-sm disabled:opacity-45"
          >
            {referenceSyncWorking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Link2 className="h-3.5 w-3.5" />
            )}
            <span className="hidden md:inline">{l('同步引用', 'Sync Citations')}</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Body */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* VIEW 1: Knowledge Graph (always mounted, toggled via hidden to preserve Cytoscape state) */}
        <div
          className={cn(
            'relative flex h-full min-h-0 w-full flex-1 overflow-hidden',
            activeView !== 'graph' && 'hidden',
          )}
        >
          {/* Left Floating Control Drawer */}
          {sidebarOpen ? (
            <aside
              className={cn(
                'absolute bottom-3 left-3 top-3 z-30 flex flex-col overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)]',
                isCompactGraph ? 'w-[min(276px,calc(100%-24px))]' : 'w-[254px]',
              )}
            >
              <div className="border-b border-[var(--pq-border-subtle)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-pq-base font-semibold text-[var(--pq-text)]">
                      {l('图谱筛选与控制', 'Graph Controls')}
                    </div>
                    <div className="text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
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
                    className="min-w-0 flex-1 bg-transparent text-pq-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
                  />
                </label>

                <label className="mt-2 flex cursor-pointer items-center justify-between text-pq-sm text-[var(--pq-text-muted)]">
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
                    <span className="tabular-nums text-pq-xs text-[var(--pq-text-faint)]">
                      -{hiddenIsolatedCount}
                    </span>
                  ) : null}
                </label>

                <div className="mt-2.5 grid grid-cols-4 gap-0.5 rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] p-0.5">
                  {PERSPECTIVES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyPerspective(item.id)}
                      className={cn(
                        'h-6 rounded-[var(--pq-radius-sm)] bg-transparent text-pq-xs font-medium transition-colors',
                        perspective === item.id
                          ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)]'
                          : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                      )}
                    >
                      {isEnglish ? item.en : item.zh}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-auto px-3 pb-3 pt-2">
                <div className="grid grid-cols-2 gap-0.5 rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] p-0.5">
                  {(['global', 'local'] as LayoutMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setLayoutMode(mode)}
                      className={cn(
                        'h-6 rounded-[var(--pq-radius-sm)] bg-transparent text-pq-sm font-medium transition-colors',
                        layoutMode === mode
                          ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)]'
                          : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                      )}
                    >
                      {mode === 'global' ? l('全局力导', 'Global') : l('局部同心', 'Local')}
                    </button>
                  ))}
                </div>

                {layoutMode === 'local' ? (
                  <div className="mt-2 px-1">
                    <div className="flex items-center justify-between text-pq-xs text-[var(--pq-text-muted)]">
                      <span>{l('局部跳数深度', 'Local Depth')}</span>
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
                        className="flex h-7 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-1.5 text-pq-sm text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)]"
                      >
                        <input
                          type="checkbox"
                          checked={enabledNodeTypes[item.type]}
                          onChange={() =>
                            setEnabledNodeTypes((c) => ({ ...c, [item.type]: !c[item.type] }))
                          }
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
                        className="flex h-7 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-1.5 text-pq-sm text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)]"
                      >
                        <input
                          type="checkbox"
                          checked={enabledEdgeTypes[item.type]}
                          onChange={() =>
                            setEnabledEdgeTypes((c) => ({ ...c, [item.type]: !c[item.type] }))
                          }
                          className="h-3.5 w-3.5 accent-[var(--pq-accent)]"
                        />
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor: (isDarkGraph
                              ? EDGE_HIGHLIGHT_DARK
                              : EDGE_HIGHLIGHT_LIGHT)[item.type],
                          }}
                        />
                        <span className="truncate">{isEnglish ? item.en : item.zh}</span>
                      </label>
                    ))}
                  </div>
                </CollapsiblePanel>

                <CollapsiblePanel
                  title={l('添加自定义关系', 'Add Relation')}
                  collapsed={collapsedPanels.customRelations}
                  onToggle={() =>
                    setCollapsedPanels((c) => ({ ...c, customRelations: !c.customRelations }))
                  }
                >
                  <div className="space-y-1.5">
                    <button
                      type="button"
                      disabled={!selectedNode}
                      onClick={() => selectedNode && setRelationSourceNode(selectedNode)}
                      className="pq-button h-7 w-full justify-center px-2 text-pq-sm disabled:opacity-40"
                    >
                      {relationSourceNode
                        ? shortenText(relationSourceNode.label, 18)
                        : l('设选中节点为起点', 'Set source')}
                    </button>
                    <input
                      value={relationTargetSearch}
                      onChange={(e) => setRelationTargetSearch(e.target.value)}
                      placeholder={l('搜索终点节点', 'Target node')}
                      className="pq-input h-7 w-full px-2 text-pq-sm"
                    />
                    <div className="max-h-28 overflow-auto rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
                      {relationTargetOptions.map((node) => {
                        const isPicked = selectedRelationTargetId === node.id;
                        return (
                          <button
                            key={node.id}
                            type="button"
                            onClick={() => {
                              setSelectedRelationTargetId(node.id);
                              selectGraphNode(node);
                            }}
                            className={cn(
                              'flex h-7 w-full items-center px-2 text-left text-pq-xs transition-colors',
                              isPicked
                                ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                                : 'bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                            )}
                          >
                            <span className="truncate">{node.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <input
                      value={relationLabel}
                      onChange={(e) => setRelationLabel(e.target.value)}
                      placeholder={l('关系标签，如 extends', 'Label, e.g. extends')}
                      className="pq-input h-7 w-full px-2 text-pq-sm"
                    />
                    <input
                      value={relationDescription}
                      onChange={(e) => setRelationDescription(e.target.value)}
                      placeholder={l('说明（可选）', 'Note (optional)')}
                      className="pq-input h-7 w-full px-2 text-pq-sm"
                    />
                    <button
                      type="button"
                      disabled={
                        relationWorking ||
                        !relationSourceNode ||
                        !((selectedRelationTargetId && snapshot?.nodes.find((n) => n.id === selectedRelationTargetId)) || selectedNode) ||
                        relationSourceNode.id === ((selectedRelationTargetId && snapshot?.nodes.find((n) => n.id === selectedRelationTargetId)) || selectedNode)?.id
                      }
                      onClick={() => {
                        const targetNode =
                          (selectedRelationTargetId
                            ? snapshot?.nodes.find((n) => n.id === selectedRelationTargetId) ?? null
                            : null) ?? selectedNode;
                        void createRelation(relationSourceNode, targetNode);
                      }}
                      className="pq-button-primary h-7 w-full justify-center px-2 text-pq-sm disabled:opacity-40"
                    >
                      {relationWorking ? l('保存中…', 'Saving…') : l('添加关系', 'Add Relation')}
                    </button>
                  </div>
                </CollapsiblePanel>

                <CollapsiblePanel
                  title={l('核心枢纽节点', 'Top Hubs')}
                  collapsed={collapsedPanels.graphStats}
                  onToggle={() => setCollapsedPanels((c) => ({ ...c, graphStats: !c.graphStats }))}
                >
                  <div className="space-y-0.5">
                    {graphStats.map((item, idx) => (
                      <button
                        key={item.node.id}
                        type="button"
                        onClick={() => focusGraphNode(item.node)}
                        className="flex h-7 w-full items-center gap-1.5 rounded-[var(--pq-radius-sm)] bg-transparent px-1.5 text-left text-pq-xs text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                      >
                        <span className="w-3.5 shrink-0 tabular-nums text-[var(--pq-text-faint)]">
                          {idx + 1}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{item.node.label}</span>
                        <span className="shrink-0 tabular-nums text-pq-xs text-[var(--pq-text-faint)]">
                          {item.degree}
                        </span>
                      </button>
                    ))}
                  </div>
                </CollapsiblePanel>
              </div>

              <div className="border-t border-[var(--pq-border-subtle)] p-2.5">
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={rerunLayout}
                    className="pq-button h-7 px-0"
                    title={l('重新布局', 'Re-layout')}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={fitGraph}
                    className="pq-button h-7 px-0"
                    title={l('适配窗口', 'Fit view')}
                  >
                    <Maximize2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!selectedNode) return;
                      setLocalNodeId(selectedNode.id);
                      setLayoutMode('local');
                    }}
                    disabled={!selectedNode}
                    className="pq-button h-7 px-0 disabled:opacity-40"
                    title={l('设为局部中心', 'Local center')}
                  >
                    <Crosshair className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={exportGraphPng}
                    className="pq-button h-7 px-0"
                    title={l('导出 PNG', 'Export PNG')}
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </aside>
          ) : null}

          {isCompactGraph && sidebarOpen ? (
            <div
              className="absolute inset-0 z-20 bg-black/30"
              onClick={() => setSidebarOpen(false)}
            />
          ) : null}

          {/* Soft Dot-Grid Graph Canvas */}
          <section
            className={cn(
              'relative min-w-0 flex-1 bg-[var(--pq-bg-primary)] [background-size:24px_24px]',
              isDarkGraph
                ? 'bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,245,0.065)_1px,transparent_0)]'
                : 'bg-[radial-gradient(circle_at_1px_1px,rgba(24,24,22,0.095)_1px,transparent_0)]',
            )}
          >
            <div ref={containerRef} className="h-full w-full" />

            {/* Top-left floating toolbar */}
            <div
              className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 transition-[left] duration-200"
              style={{ left: !isCompactGraph && sidebarOpen ? 278 : undefined }}
            >
              {!sidebarOpen ? (
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  className="pq-button pointer-events-auto h-7 px-2.5 text-pq-sm shadow-[var(--pq-shadow-popover)]"
                >
                  <PanelLeftOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>{l('筛选面板', 'Controls')}</span>
                </button>
              ) : null}

              <div className="pointer-events-auto inline-flex h-7 items-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-0.5 shadow-[var(--pq-shadow-popover)]">
                {(
                  [
                    { id: 'folder' as ColorMode, zh: '文件夹', en: 'Folder' },
                    { id: 'ccf' as ColorMode, zh: 'CCF', en: 'CCF' },
                    { id: 'year' as ColorMode, zh: '年份', en: 'Year' },
                  ]
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setColorMode(item.id)}
                    className={cn(
                      'h-6 rounded-[var(--pq-radius-sm)] bg-transparent px-2 text-pq-xs font-medium transition-colors',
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
                className="pq-button pointer-events-auto h-7 gap-1 px-2.5 text-pq-sm shadow-[var(--pq-shadow-popover)]"
              >
                <RotateCcw className="h-3 w-3" strokeWidth={1.9} />
                <span>{l('重置', 'Reset')}</span>
              </button>

              {/* Ego Focus Mode active pill */}
              {selectedNode && egoNeighborhood ? (
                <div className="pointer-events-auto flex items-center gap-1.5 rounded-[var(--pq-radius-md)] border border-[var(--pq-accent-border-strong)] bg-[var(--pq-surface-1)] px-2.5 py-1 text-pq-sm shadow-[var(--pq-shadow-float)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--pq-accent)]" />
                  <span className="font-medium text-[var(--pq-text)]">
                    {l('Ego 聚焦', 'Ego Focus')}
                  </span>
                  <div className="inline-flex rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] p-0.5">
                    {([1, 2] as const).map((hop) => (
                      <button
                        key={hop}
                        type="button"
                        onClick={() => setEgoHops(hop)}
                        className={cn(
                          'h-5 rounded-[var(--pq-radius-sm)] px-1.5 text-pq-xs font-medium transition-colors',
                          egoHops === hop
                            ? 'bg-[var(--pq-accent)] text-[var(--pq-accent-text)]'
                            : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                        )}
                      >
                        {l(`${hop} 跳`, `${hop}-hop`)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="ml-0.5 rounded p-0.5 text-[var(--pq-text-faint)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                    title={l('退出聚焦', 'Exit Ego Focus')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}

              {quickRelationSourceNode ? (
                <div className="pointer-events-auto flex max-w-[280px] items-center gap-1.5 rounded-[var(--pq-radius-md)] border border-[var(--pq-accent-border)] bg-[var(--pq-surface-1)] px-2.5 py-1 text-pq-sm text-[var(--pq-text)] shadow-[var(--pq-shadow-float)]">
                  <span className="truncate">
                    {l(
                      `点击目标节点连接：${quickRelationSourceNode.label}`,
                      `Pick target for: ${quickRelationSourceNode.label}`,
                    )}
                  </span>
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
                <div className="pointer-events-auto flex max-w-sm items-center gap-1.5 rounded-[var(--pq-radius-md)] border border-rose-500/30 bg-[var(--pq-error-bg)] px-2.5 py-1 text-pq-sm text-[var(--pq-error)]">
                  <CircleAlert className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{error}</span>
                </div>
              ) : null}
            </div>

            {/* Hover preview card (only when nothing selected) */}
            {hoveredNode && !selectedNode && !selectedEdge
              ? (() => {
                  const paper = hoveredNode.node.paperId
                    ? paperById.get(hoveredNode.node.paperId)
                    : null;
                  const badge =
                    hoveredNode.node.type === 'paper'
                      ? formatVenueBadge(paper, hoveredNode.node.subtitle)
                      : null;
                  return (
                    <div className="pointer-events-none absolute right-3 top-3 z-10 max-w-[290px] rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1-translucent)] px-3.5 py-2.5 shadow-[var(--pq-shadow-popover)]">
                      <div className="line-clamp-2 text-pq-base font-semibold leading-[1.38] text-[var(--pq-text)]">
                        {hoveredNode.node.label}
                      </div>
                      {paper?.publication || hoveredNode.node.subtitle ? (
                        <div className="mt-1 line-clamp-1 text-pq-xs text-[var(--pq-text-muted)]">
                          {paper?.publication || hoveredNode.node.subtitle}
                        </div>
                      ) : null}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
                        {badge?.ccfTier ? (
                          <span
                            className={cn(
                              'inline-flex items-center rounded-[var(--pq-radius-sm)] border px-1 py-0.5 text-pq-xs font-semibold leading-none',
                              ccfBadgeClassName(badge.ccfTier),
                            )}
                          >
                            CCF {badge.ccfTier}
                          </span>
                        ) : null}
                        {badge?.year ? <span>{badge.year}</span> : null}
                        <span>{l(`${hoveredNode.degree} 条关联`, `${hoveredNode.degree} links`)}</span>
                        <span className="ml-auto text-pq-xs text-[var(--pq-accent)]">
                          {l('点击进入 Ego 聚焦', 'Click for Ego focus')}
                        </span>
                      </div>
                    </div>
                  );
                })()
              : null}

            {/* Hidden isolated nodes notice */}
            {hideIsolatedNodes && hiddenIsolatedCount > 0 ? (
              <div className="absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1-translucent)] px-2.5 py-1 text-pq-xs text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-popover)]">
                <span className="tabular-nums">
                  {l(
                    `已隐藏 ${hiddenIsolatedCount} 篇孤立文献`,
                    `${hiddenIsolatedCount} isolated hidden`,
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setHideIsolatedNodes(false)}
                  className="font-medium text-[var(--pq-accent)] hover:underline"
                >
                  {l('显示全部', 'Show all')}
                </button>
              </div>
            ) : null}

            {/* Active color-mode legend */}
            <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-3 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1-translucent)] px-3 py-1.5 text-pq-xs text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-popover)] md:flex">
              {colorMeta.legend.map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="max-w-[96px] truncate">{item.label}</span>
                </span>
              ))}
            </div>

            {/* Zoom controls */}
            <div className="absolute bottom-3 right-3 z-10 flex items-center overflow-hidden rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] text-pq-sm shadow-[var(--pq-shadow-float)]">
              <button
                type="button"
                onClick={() => {
                  const cy = cyRef.current;
                  if (!cy) return;
                  cy.zoom({
                    level: Math.max(0.16, cy.zoom() / 1.25),
                    renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
                  });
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
                  cy.zoom({
                    level: Math.min(3.2, cy.zoom() * 1.25),
                    renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
                  });
                }}
                className="h-7 w-7 bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                aria-label={l('放大', 'Zoom in')}
              >
                +
              </button>
            </div>

            {/* Context menu */}
            {contextMenu ? (
              <FloatingMenuSurface
                x={contextMenu.x}
                y={contextMenu.y}
                onClose={() => setContextMenu(null)}
                className="pq-popover-in w-52 rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] py-1 text-pq-sm shadow-[var(--pq-shadow-dialog)]"
              >
                <button
                  type="button"
                  disabled={!(contextMenu.node.type === 'paper' || contextMenu.node.type === 'note')}
                  onClick={() => {
                    const node = contextMenu.node;
                    setContextMenu(null);
                    openGraphNode(node);
                  }}
                  className="flex h-7 w-full items-center gap-2 bg-transparent px-3 text-left text-[var(--pq-text)] hover:bg-[var(--pq-hover)] disabled:opacity-40"
                >
                  <BookOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {l('在阅读器打开', 'Open in Reader')}
                </button>
                {contextMenu.node.type === 'paper' && contextMenu.node.paperId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const node = contextMenu.node;
                      setContextMenu(null);
                      openGraphNode(node, { splitMode: true });
                    }}
                    className="flex h-7 w-full items-center gap-2 bg-transparent px-3 text-left text-[var(--pq-text)] hover:bg-[var(--pq-hover)]"
                  >
                    <Columns2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                    {l('加入双论文分屏对照', 'Open in Split View')}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => {
                    const node = contextMenu.node;
                    setContextMenu(null);
                    void handleGenerateRelatedWork(node);
                  }}
                  className="flex h-7 w-full items-center gap-2 bg-transparent px-3 text-left text-[var(--pq-text)] hover:bg-[var(--pq-hover)]"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[var(--pq-accent)]" strokeWidth={1.8} />
                  {l('生成 Related Work 提纲', 'Related Work Outline')}
                </button>
                <div className="my-1 border-t border-[var(--pq-border-subtle)]" />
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
                  {l('切换局部同心布局', 'Local Concentric')}
                </button>
                <button
                  type="button"
                  onClick={() => startQuickRelation(contextMenu.node)}
                  className="flex h-7 w-full items-center gap-2 bg-transparent px-3 text-left text-[var(--pq-text)] hover:bg-[var(--pq-hover)]"
                >
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {l('连线到其他节点', 'Connect to Node')}
                </button>
              </FloatingMenuSurface>
            ) : null}

            {loading ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="flex items-center gap-2 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3.5 py-2 text-pq-sm text-[var(--pq-text-muted)] shadow-[var(--pq-shadow-float)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {l('正在构建知识图谱…', 'Building graph…')}
                </div>
              </div>
            ) : null}

            {!loading && !error && nodeCount === 0 ? (
              <div className="absolute inset-0 flex items-center justify-center p-4">
                <div className="rounded-[var(--pq-radius-lg)] border border-dashed border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-6 py-7 text-center text-pq-base text-[var(--pq-text-muted)]">
                  {l(
                    '暂无可显示的节点，请先导入文献或创建笔记。',
                    'No graph nodes yet. Import papers or create notes first.',
                  )}
                </div>
              </div>
            ) : null}
          </section>

          {/* Right Ego Focus & Inspector Drawer */}
          {selectedNode ? (
            <aside className="flex w-[348px] shrink-0 flex-col border-l border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
              {/* Header */}
              <div className="border-b border-[var(--pq-border-subtle)] px-4 py-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {selectedPaperBadge?.year ? (
                        <span className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-semibold tabular-nums text-[var(--pq-text)]">
                          {selectedPaperBadge.year}
                        </span>
                      ) : null}
                      {selectedPaperBadge?.venue ? (
                        <span className="max-w-[140px] truncate rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)]">
                          {selectedPaperBadge.venue}
                        </span>
                      ) : null}
                      {selectedPaperBadge?.ccfTier ? (
                        <span
                          className={cn(
                            'rounded-[var(--pq-radius-sm)] border px-1.5 py-0.5 text-pq-xs font-semibold leading-none',
                            ccfBadgeClassName(selectedPaperBadge.ccfTier),
                          )}
                        >
                          CCF {selectedPaperBadge.ccfTier}
                        </span>
                      ) : null}
                      {selectedNode.type !== 'paper' ? (
                        <span className="rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)]">
                          {selectedNode.type === 'note'
                            ? l('笔记', 'Note')
                            : selectedNode.type === 'tag'
                              ? l('标签', 'Tag')
                              : l('文件夹', 'Folder')}
                        </span>
                      ) : null}
                    </div>
                    <h3 className="mt-1.5 text-pq-base font-semibold leading-[1.4] text-[var(--pq-text)]">
                      {selectedNode.label}
                    </h3>
                    {selectedPaper?.publication ? (
                      <div className="mt-1 text-pq-sm text-[var(--pq-text-muted)]">
                        {selectedPaper.publication}
                      </div>
                    ) : selectedNode.subtitle ? (
                      <div className="mt-1 text-pq-sm text-[var(--pq-text-muted)]">
                        {selectedNode.subtitle}
                      </div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="pq-icon-button h-6 w-6 shrink-0"
                    aria-label={l('关闭详情', 'Close drawer')}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Quick Actions */}
                <div className="mt-3 flex flex-col gap-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    {canOpenSelectedNode ? (
                      <button
                        type="button"
                        onClick={() => openGraphNode(selectedNode)}
                        className="pq-button-primary h-7 justify-center gap-1.5 px-2 text-pq-sm"
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        <span>{l('在阅读器打开', 'Open Reader')}</span>
                      </button>
                    ) : null}
                    {selectedNode.type === 'paper' && selectedNode.paperId ? (
                      <button
                        type="button"
                        onClick={() => openGraphNode(selectedNode, { splitMode: true })}
                        className="pq-button h-7 justify-center gap-1.5 px-2 text-pq-sm"
                      >
                        <Columns2 className="h-3.5 w-3.5" />
                        <span>{l('双论文分屏对照', 'Split Compare')}</span>
                      </button>
                    ) : null}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleGenerateRelatedWork(selectedNode)}
                    className="pq-button h-8 w-full justify-center gap-1.5 border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-3 text-pq-sm font-medium text-[var(--pq-accent)] hover:bg-[var(--pq-accent-bg-hover)]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{l('一键生成选中子图 Related Work 提纲', 'Generate Related Work Outline')}</span>
                  </button>

                  {egoPaperIds.length >= 2 ? (
                    <button
                      type="button"
                      onClick={handleSendEgoToMatrix}
                      className="pq-button h-7 w-full justify-center gap-1.5 px-2.5 text-pq-xs text-[var(--pq-text-muted)]"
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      <span>
                        {l(
                          `将此子图 ${egoPaperIds.length} 篇文献送入对比矩阵`,
                          `Compare ${egoPaperIds.length} subgraph papers in Matrix`,
                        )}
                      </span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Scrollable Inspector Body */}
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3">
                {/* Authors & Tags */}
                {selectedPaper?.authors?.length ? (
                  <div>
                    <div className="text-pq-xs font-medium text-[var(--pq-text-faint)]">
                      {l('作者', 'Authors')}
                    </div>
                    <div className="mt-1 text-pq-sm leading-[1.45] text-[var(--pq-text-muted)]">
                      {selectedPaper.authors.map((a) => a.name).join(', ')}
                    </div>
                  </div>
                ) : null}

                {selectedPaper?.aiSummary || selectedPaper?.abstractText ? (
                  <div>
                    <div className="text-pq-xs font-medium text-[var(--pq-text-faint)]">
                      {selectedPaper.aiSummary
                        ? l('核心摘要（AI）', 'Core Summary (AI)')
                        : l('摘要', 'Abstract')}
                    </div>
                    <p className="mt-1 text-pq-sm leading-[1.55] text-[var(--pq-text-muted)]">
                      {shortenText(
                        selectedPaper.aiSummary || selectedPaper.abstractText || '',
                        320,
                      )}
                    </p>
                  </div>
                ) : null}

                {selectedPaper?.tags?.length ? (
                  <div className="flex flex-wrap gap-1">
                    {selectedPaper.tags.slice(0, 8).map((tag) => (
                      <span
                        key={tag.id}
                        className="rounded-full border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 py-0.5 text-pq-xs text-[var(--pq-text-muted)]"
                      >
                        #{tag.name}
                      </span>
                    ))}
                  </div>
                ) : null}

                {/* Ego Focus 1~2 Hop Neighbors & Relation Reasons */}
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-pq-sm font-semibold text-[var(--pq-text)]">
                      {l('关联节点与原因', 'Connected Nodes & Reasons')}
                      <span className="ml-1.5 text-pq-xs font-normal tabular-nums text-[var(--pq-text-faint)]">
                        ({egoNeighborhood?.neighbors.length ?? 0})
                      </span>
                    </div>
                    <div className="inline-flex rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-0.5">
                      {([1, 2] as const).map((hop) => (
                        <button
                          key={hop}
                          type="button"
                          onClick={() => setEgoHops(hop)}
                          className={cn(
                            'h-5 rounded-[var(--pq-radius-sm)] px-2 text-pq-xs font-medium transition-colors',
                            egoHops === hop
                              ? 'bg-[var(--pq-surface-1)] text-[var(--pq-text)]'
                              : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                          )}
                        >
                          {l(`${hop} 跳`, `${hop}-hop`)}
                        </button>
                      ))}
                    </div>
                  </div>

                  {!egoNeighborhood || egoNeighborhood.neighbors.length === 0 ? (
                    <div className="mt-2 rounded-[var(--pq-radius-md)] border border-dashed border-[var(--pq-border)] px-3 py-3 text-pq-sm text-[var(--pq-text-faint)]">
                      {l('当前筛选条件下暂无关联节点。', 'No connected nodes under current filters.')}
                    </div>
                  ) : (
                    <div className="mt-2 space-y-1.5">
                      {egoNeighborhood.neighbors.map((neighbor) => {
                        const nPaper = neighbor.node.paperId
                          ? paperById.get(neighbor.node.paperId)
                          : null;
                        const nBadge =
                          neighbor.node.type === 'paper'
                            ? formatVenueBadge(nPaper, neighbor.node.subtitle)
                            : null;
                        const primaryEdge = neighbor.edges[0]?.edge;
                        const edgeColor = primaryEdge
                          ? (isDarkGraph ? EDGE_HIGHLIGHT_DARK : EDGE_HIGHLIGHT_LIGHT)[
                              primaryEdge.type
                            ]
                          : 'var(--pq-accent)';

                        return (
                          <div
                            key={neighbor.node.id}
                            className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-2.5 transition-colors hover:border-[var(--pq-border-strong)]"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => focusGraphNode(neighbor.node)}
                                className="min-w-0 flex-1 text-left"
                              >
                                <div className="flex flex-wrap items-center gap-1">
                                  <span
                                    className={cn(
                                      'rounded-[var(--pq-radius-sm)] px-1.5 py-0.5 text-pq-xs font-semibold',
                                      neighbor.hop === 1
                                        ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                        : 'bg-[var(--pq-surface-3)] text-[var(--pq-text-muted)]',
                                    )}
                                  >
                                    {l(`${neighbor.hop} 跳`, `${neighbor.hop}-hop`)}
                                  </span>
                                  {nBadge?.year ? (
                                    <span className="text-pq-xs tabular-nums text-[var(--pq-text-faint)]">
                                      {nBadge.year}
                                    </span>
                                  ) : null}
                                  {nBadge?.venue ? (
                                    <span className="max-w-[96px] truncate text-pq-xs text-[var(--pq-text-faint)]">
                                      {nBadge.venue}
                                    </span>
                                  ) : null}
                                </div>
                                <div className="mt-1 line-clamp-2 text-pq-sm font-medium leading-[1.35] text-[var(--pq-text)] hover:text-[var(--pq-accent)]">
                                  {neighbor.node.label}
                                </div>
                              </button>

                              {neighbor.node.type === 'paper' && neighbor.node.paperId ? (
                                <button
                                  type="button"
                                  onClick={() => openGraphNode(neighbor.node, { splitMode: true })}
                                  title={l('加入双论文分屏对照', 'Open in Split View')}
                                  className="pq-icon-button h-6 w-6 shrink-0"
                                >
                                  <Columns2 className="h-3 w-3" />
                                </button>
                              ) : null}
                            </div>

                            {/* Relation reasons */}
                            <div className="mt-1.5 space-y-1">
                              {neighbor.edges.slice(0, 2).map((item) => (
                                <div
                                  key={item.edge.id}
                                  className="flex items-start gap-1.5 text-pq-xs leading-[1.4] text-[var(--pq-text-muted)]"
                                >
                                  <span
                                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                                    style={{ backgroundColor: edgeColor }}
                                  />
                                  <span className="min-w-0 flex-1">
                                    {neighbor.hop === 2 && neighbor.viaNodeLabel
                                      ? `${l('经由', 'via')} ${shortenText(neighbor.viaNodeLabel, 18)} · ${item.reason}`
                                      : item.reason}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </aside>
          ) : selectedEdge ? (
            <aside className="flex w-[320px] shrink-0 flex-col border-l border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="text-pq-base font-semibold text-[var(--pq-text)]">
                  {l('关系详情', 'Relation Details')}
                </div>
                <button
                  type="button"
                  onClick={clearSelection}
                  className="pq-icon-button h-6 w-6"
                  aria-label={l('关闭', 'Close')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-3 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-3 text-pq-sm">
                <div className="font-medium text-[var(--pq-text)]">
                  {selectedEdgeSource?.label ?? selectedEdge.source}
                </div>
                <div className="my-1.5 flex items-center gap-1.5 text-pq-xs font-medium text-[var(--pq-accent)]">
                  <span>↓</span>
                  <span>{describeEdgeReason(selectedEdge, locale)}</span>
                </div>
                <div className="font-medium text-[var(--pq-text)]">
                  {selectedEdgeTarget?.label ?? selectedEdge.target}
                </div>
              </div>
              {canDeleteSelectedEdge ? (
                <button
                  type="button"
                  disabled={relationWorking}
                  onClick={() => void deleteRelation(selectedEdge.id)}
                  className="pq-button mt-3 h-7 justify-center gap-1.5 border-[var(--pq-border)] text-pq-sm text-[var(--pq-danger)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{l('删除此自定义关系', 'Delete Custom Relation')}</span>
                </button>
              ) : null}
            </aside>
          ) : null}
        </div>

        {/* VIEW 2: Research Timeline */}
        {activeView === 'timeline' ? (
          <div className="min-h-0 flex-1 overflow-hidden">
            <TimelineView
              papers={libraryPapers}
              categories={libraryCategories}
              edges={snapshot?.edges ?? []}
              isDark={isDarkGraph}
              onOpenPaper={(paperId) => emitOpenLibraryPaper(paperId)}
              onSplitPaper={(paperId) => emitOpenLibraryPaper(paperId, { splitMode: true })}
              onLocateInGraph={handleLocatePaperInGraph}
              onAddToMatrix={handleAddPaperToMatrix}
            />
          </div>
        ) : null}

        {/* VIEW 3: Literature Comparison Matrix (kept mounted once visited) */}
        {matrixMounted ? (
          <div className={cn('min-h-0 flex-1 overflow-hidden', activeView === 'matrix' ? 'block' : 'hidden')}>
            <MatrixView
              papers={libraryPapers}
              categories={libraryCategories}
              selectedPaperIds={matrixSelectedPaperIds}
              onChangeSelectedPaperIds={setMatrixSelectedPaperIds}
              egoPaperIds={egoPaperIds}
              onOpenPaper={(paperId) => emitOpenLibraryPaper(paperId)}
              onSplitPaper={(paperId) => emitOpenLibraryPaper(paperId, { splitMode: true })}
            />
          </div>
        ) : null}
      </div>

      {/* Related Work Outline Modal */}
      <Modal
        open={relatedWorkOpen}
        onClose={() => {
          if (!relatedWorkLoading) setRelatedWorkOpen(false);
        }}
        closeOnBackdrop={!relatedWorkLoading}
        panelClassName="flex max-h-[82vh] max-w-[740px] flex-col"
        ariaLabel={l('Related Work 写作提纲', 'Related Work Outline')}
      >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--pq-border-subtle)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-[var(--pq-accent)]" />
                <div className="min-w-0">
                  <div className="truncate text-pq-base font-semibold text-[var(--pq-text)]">
                    {l('Related Work 写作提纲', 'Related Work Outline')}
                  </div>
                  {selectedNode ? (
                    <div className="truncate text-pq-xs text-[var(--pq-text-faint)]">
                      {l(
                        `基于「${selectedNode.label}」及 ${egoHops} 跳聚焦子图`,
                        `Based on "${selectedNode.label}" & ${egoHops}-hop subgraph`,
                      )}
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {relatedWorkLoading ? (
                  <button
                    type="button"
                    onClick={stopRelatedWorkStream}
                    className="pq-button h-7 gap-1 px-2.5 text-pq-sm text-[var(--pq-danger)]"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>{l('停止', 'Stop')}</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!relatedWorkMarkdown}
                      onClick={() => void copyRelatedWorkMarkdown()}
                      className="pq-button h-7 gap-1 px-2.5 text-pq-sm disabled:opacity-40"
                    >
                      {relatedWorkCopied ? (
                        <Check className="h-3.5 w-3.5 text-[var(--pq-success)]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      <span>{relatedWorkCopied ? l('已复制', 'Copied') : l('复制', 'Copy')}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!relatedWorkMarkdown}
                      onClick={downloadRelatedWorkMarkdown}
                      className="pq-button h-7 gap-1 px-2.5 text-pq-sm disabled:opacity-40"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{l('导出 .md', 'Export .md')}</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => {
                    stopRelatedWorkStream();
                    setRelatedWorkOpen(false);
                  }}
                  className="pq-icon-button h-7 w-7"
                  aria-label={l('关闭', 'Close')}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {relatedWorkMissingModel ? (
              <div className="flex items-center justify-between gap-2 border-b border-[var(--pq-border)] bg-[var(--pq-warning-bg)] px-4 py-2 text-pq-sm text-[var(--pq-warning)]">
                <span>
                  {l(
                    '当前未配置 AI 模型，已生成基于子图结构的本地大纲。配置模型后可一键生成学术叙事版。',
                    'No AI model configured; showing structural outline. Configure a model for full narrative synthesis.',
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => emitOpenPreferences('models')}
                  className="pq-button h-6 shrink-0 px-2 text-pq-xs"
                >
                  {l('去配置', 'Settings')}
                </button>
              </div>
            ) : null}

            {relatedWorkError ? (
              <div className="border-b border-[var(--pq-border)] bg-[var(--pq-error-bg)] px-4 py-2 text-pq-sm text-[var(--pq-error)]">
                {relatedWorkError}
              </div>
            ) : null}

            <div className="min-h-[260px] flex-1 overflow-y-auto px-5 py-4">
              {relatedWorkLoading && !relatedWorkMarkdown ? (
                <div className="flex h-48 items-center justify-center gap-2 text-pq-base text-[var(--pq-text-muted)]">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--pq-accent)]" />
                  <span>{l('正在整合聚焦子图并撰写 Related Work 提纲…', 'Drafting Related Work outline…')}</span>
                </div>
              ) : (
                <div className="text-pq-base text-[var(--pq-text)]">
                  <MarkdownPreview content={relatedWorkMarkdown} />
                </div>
              )}
            </div>
      </Modal>
    </div>
  );
}
