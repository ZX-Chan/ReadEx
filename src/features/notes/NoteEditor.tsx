import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { registerInstallSave } from '../../services/pendingWrites';
import { mergeAttributes, Node as TiptapNode, type Editor, type Range } from '@tiptap/core';
import {
  EditorContent,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type NodeViewProps,
} from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import { Color, TextStyle } from '@tiptap/extension-text-style';
import Link from '@tiptap/extension-link';
import Image from '@tiptap/extension-image';
import { Table } from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Mathematics from '@tiptap/extension-mathematics';
import { Markdown } from '@tiptap/markdown';
import { useLocaleText } from '../../i18n/uiLanguage';
import { normalizeMarkdownMath } from '../../utils/markdown';
import { LiveMathInputRules } from './extensions/LiveMathInputRules';
import { MathEditPopover, type MathEditTarget } from './MathEditPopover';
import type { ResolvedPos } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { cellAround, cellNear, tableEditingKey } from '@tiptap/pm/tables';
import type { EditorView } from '@tiptap/pm/view';
import { all, createLowlight } from 'lowlight';
import {
  Bold,
  Code2,
  ClipboardPaste,
  Copy,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Pilcrow,
  Plus,
  Quote,
  RefreshCw,
  RemoveFormatting,
  Save,
  Scissors,
  Sparkles,
  Strikethrough,
  Table2,
  Tag,
  Trash2,
} from 'lucide-react';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import { NOTE_CHANGED_EVENT, type NoteChangedEventDetail } from '../../app/appEvents';
import type { LiteraturePaper } from '../../types/library';
import type { Note, NoteAnchor, NoteAnchorInsertRequest, NoteTagSummary, UpdateNoteRequest } from '../../types/notes';
import { cn } from '../../utils/cn';
import { HashTag } from './extensions/HashTag';
import { NoteAnchorLink } from './extensions/NoteAnchorLink';
import { PaperReference } from './extensions/PaperReference';
import { SlashCommand } from './extensions/SlashCommand';
import { WikiLink } from './extensions/WikiLink';
import type { NoteSuggestionItem } from './extensions/suggestionMenu';
import {
  copyTextToClipboard,
  NotesContextMenu,
  type NotesContextMenuEntry,
} from './NotesContextMenu';
import {
  collectText,
  extractNoteAnchorIds,
  extractOutline,
  extractOutlineFromMarkdown,
  extractPaperRefs,
  extractWikiTitles,
  noteContentToTiptap,
  titleFromNoteContent,
} from './notesTiptap';
import { NoteBlockControls } from './NoteBlockControls';
import { NoteEditorToolbar } from './NoteEditorToolbar';
import {
  clampDocPosition,
  deleteNoteBlock,
  duplicateNoteBlock,
  focusNoteBlock,
  focusTextPosition,
  getBlockLabelFromNode,
  getEditorContextAtPoint,
  insertComponentBelowBlock,
  insertParagraphBelowBlock,
  type NoteEditorContextMenuState,
} from './noteEditorBlockUtils.ts';
import { normalizeTagInput, noteAnchorBlockFromAnchor } from './noteUtils';
import { noteAnchorMarkdown, restoreNoteReferences } from './noteAnchorMarkdown';
import {
  componentBlockNode,
  clearNoteEditorDraft,
  getImageFilesFromDataTransfer,
  headingNode,
  insertImageFilesIntoView,
  isImageFile,
  isNoteRecord,
  mergeAnchors,
  normalizeAnchorPageLabel,
  normalizeAnchorSourceTitle,
  normalizeSuggestionQuery,
  NOTE_TEMPLATES,
  paragraphNode,
  signature,
  slashCommandItems,
  snapshotFromEditor,
  snapshotFromNote,
  readNoteEditorDraft,
  writeNoteEditorDraft,
  type EditorSnapshot,
  type NoteSlashCommandItem,
} from './noteEditorUtils';
import 'katex/dist/katex.min.css';

const lowlight = createLowlight(all);

const EditableTable = Table.extend({
  selectable: false,
});

type TableCellPointer = {
  cell: HTMLTableCellElement;
  clientX: number;
  clientY: number;
};

function isTableCellEditClick(event: MouseEvent) {
  if (event.button !== 0) return false;

  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (target.closest('.column-resize-handle')) return false;
  if (target.closest('button, input, textarea, select, a, .pq-tiptap-token, [contenteditable="false"]')) return false;

  return Boolean(target.closest('td, th'));
}

function getClickedTableCell(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof Element)) return null;
  const cell = target.closest('td, th');
  return cell instanceof HTMLTableCellElement ? cell : null;
}

function getTableCellStartFromResolvedPosition($pos: ResolvedPos) {
  for (let depth = $pos.depth; depth > 0; depth -= 1) {
    const name = $pos.node(depth).type.name;
    if (name === 'tableCell' || name === 'tableHeader') return $pos.before(depth);
  }

  return null;
}

function getTableCellStartNearPosition(view: EditorView, position: number) {
  const safePosition = Math.max(0, Math.min(position, view.state.doc.content.size));
  const $pos = view.state.doc.resolve(safePosition);
  const directCellStart = getTableCellStartFromResolvedPosition($pos);
  if (directCellStart !== null) return directCellStart;

  const nearbyCell = cellAround($pos) ?? cellNear($pos);
  return nearbyCell?.pos ?? null;
}

function createTextSelectionInsideTableCell(view: EditorView, cellStart: number, preferredPosition?: number) {
  const { doc } = view.state;
  const cellNode = doc.nodeAt(cellStart);
  if (!cellNode) return null;

  const cellEnd = cellStart + cellNode.nodeSize;
  const positions: number[] = [];

  if (typeof preferredPosition === 'number') {
    positions.push(Math.max(cellStart + 1, Math.min(preferredPosition, cellEnd - 1)));
  }

  cellNode.descendants((node, offset) => {
    if (!node.isTextblock) return true;

    positions.push(cellStart + 1 + offset + 1);
    return false;
  });

  positions.push(cellStart + 1);

  for (const position of positions) {
    try {
      const safePosition = Math.max(cellStart + 1, Math.min(position, cellEnd - 1));
      const selection = TextSelection.near(doc.resolve(safePosition), 1);
      const selectionCellStart = getTableCellStartFromResolvedPosition(selection.$from);

      if (selectionCellStart === cellStart) {
        return selection;
      }
    } catch {
      // Ignore invalid cursor candidates and try the next table-cell textblock.
    }
  }

  return null;
}

function createTableCellTextSelection(view: EditorView, pointer: TableCellPointer) {
  const positions: number[] = [];
  const positionAtCoords = view.posAtCoords({ left: pointer.clientX, top: pointer.clientY });

  if (positionAtCoords?.inside !== undefined && positionAtCoords.inside >= 0) {
    positions.push(positionAtCoords.inside);
  }

  if (positionAtCoords) {
    positions.push(positionAtCoords.pos);
  }

  try {
    positions.push(view.posAtDOM(pointer.cell, 0));
    positions.push(view.posAtDOM(pointer.cell, 0) + 1);
  } catch {
    // Some browser/table DOM positions cannot be mapped directly.
  }

  for (const position of positions) {
    const cellStart = getTableCellStartNearPosition(view, position);
    if (cellStart === null) continue;

    const selection = createTextSelectionInsideTableCell(view, cellStart, positionAtCoords?.pos);
    if (selection) return selection;
  }

  return null;
}

function setTableCellTextSelection(view: EditorView, pointer: TableCellPointer) {
  window.requestAnimationFrame(() => {
    if (!view.dom.isConnected) return;

    const selection = createTableCellTextSelection(view, pointer);
    if (!selection) return;

    view.dispatch(
      view.state.tr
        .setSelection(selection)
        .setMeta(tableEditingKey, -1)
        .scrollIntoView(),
    );
    view.focus();
  });
}

function useNoteText() {
  const l = useLocaleText();
  return {
    headingPlaceholder: l('输入标题…', 'Heading…'),
    bodyPlaceholder: l('开始记录…', 'Start writing…'),
    untitled: l('未命名笔记', 'Untitled note'),
    tagsPlaceholder: l('标签', 'Tags'),
    saving: l('保存中…', 'Saving…'),
    dirty: l('未保存', 'Unsaved'),
    saved: l('已保存', 'Saved'),
    save: l('保存', 'Save'),
    failed: l('保存失败', 'Save failed'),
    retry: l('重试', 'Retry'),
    externalUpdate: l('有外部更新', 'Updated elsewhere'),
    externalUpdateDescription: l('这条笔记已在其他位置保存。刷新后会加载最新版本。', 'Refresh to load the version saved elsewhere.'),
    externalUpdateDirtyDescription: l('当前编辑器还有未保存内容。刷新会用最新版本覆盖当前编辑器。', 'Refreshing will replace your unsaved edits with the latest version.'),
    refresh: l('刷新', 'Refresh'),
  };
}

function createNoteEditorSourceId() {
  return `note-editor-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function NoteComponentBlockView({ node, selected, updateAttributes }: NodeViewProps) {
  const title = typeof node.attrs.title === 'string' && node.attrs.title.trim()
    ? node.attrs.title
    : 'Component';

  return (
    <NodeViewWrapper
      as="section"
      className={cn('pq-note-component-block', selected ? 'is-selected' : '')}
    >
      <div className="pq-note-component-header" contentEditable={false}>
        <div className="pq-note-component-kicker">Component</div>
        <input
          value={title}
          onChange={(event) => updateAttributes({ title: event.target.value })}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          className="pq-note-component-title-input"
          aria-label="Component title"
        />
      </div>
      <NodeViewContent className="pq-note-component-content" />
    </NodeViewWrapper>
  );
}

const NoteComponentBlock = TiptapNode.create({
  name: 'noteComponentBlock',
  group: 'block',
  content: 'block+',
  defining: true,
  draggable: true,

  addAttributes() {
    return {
      title: {
        default: 'Component',
      },
      variant: {
        default: 'note',
      },
    };
  },

  parseHTML() {
    return [{ tag: 'section[data-type="note-component-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'section',
      mergeAttributes(HTMLAttributes, { 'data-type': 'note-component-block' }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(NoteComponentBlockView);
  },
});

interface NoteAnchorBlockOptions {
  HTMLAttributes: Record<string, unknown>;
  onClick: ((anchorId: string) => void) | null;
}

function NoteAnchorBlockView({ node, selected, extension }: NodeViewProps) {
  const anchorId = String(node.attrs.anchorId || '');
  const label = normalizeAnchorPageLabel(String(node.attrs.label || '定位'));
  const sourceLabel = String(node.attrs.sourceLabel || '摘录');
  const sourceTitle = normalizeAnchorSourceTitle(String(node.attrs.sourceTitle || ''), sourceLabel);
  const excerpt = String(node.attrs.excerpt || '');
  const onClick = (extension.options as NoteAnchorBlockOptions).onClick;

  return (
    <NodeViewWrapper
      as="figure"
      className={cn('pq-note-anchor-card', selected ? 'is-selected' : '')}
      data-type="note-anchor-block"
      spellCheck={false}
    >
      <blockquote className="pq-note-anchor-card-quote" contentEditable={false}>
        <span aria-hidden="true">“</span>
        {excerpt || '无摘录文本'}
        <span aria-hidden="true">”</span>
      </blockquote>
      <figcaption className="pq-note-anchor-card-meta" contentEditable={false}>
        <span className="pq-note-anchor-card-source" title={sourceTitle}>{sourceTitle}</span>
        <button
          type="button"
          className="pq-note-anchor-card-page"
          onMouseDown={(event) => event.preventDefault()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (anchorId) onClick?.(anchorId);
          }}
          title="点击定位到原文"
          aria-label={`点击定位到原文 ${label}`}
        >
          {label}
        </button>
      </figcaption>
    </NodeViewWrapper>
  );
}

const NoteAnchorBlock = TiptapNode.create<NoteAnchorBlockOptions>({
  name: 'noteAnchorBlock',
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,

  addOptions() {
    return {
      HTMLAttributes: {},
      onClick: null,
    };
  },

  addAttributes() {
    return {
      anchorId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-note-anchor-id'),
        renderHTML: (attributes) =>
          attributes.anchorId ? { 'data-note-anchor-id': attributes.anchorId } : {},
      },
      label: {
        default: '定位',
        parseHTML: (element) => element.getAttribute('data-note-anchor-label') || '定位',
        renderHTML: (attributes) =>
          attributes.label ? { 'data-note-anchor-label': attributes.label } : {},
      },
      sourceLabel: {
        default: '摘录',
        parseHTML: (element) => element.getAttribute('data-note-anchor-source') || '摘录',
        renderHTML: (attributes) =>
          attributes.sourceLabel ? { 'data-note-anchor-source': attributes.sourceLabel } : {},
      },
      sourceTitle: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-note-anchor-source-title') ||
          element.querySelector('[data-note-anchor-source-title]')?.textContent ||
          '',
        renderHTML: (attributes) =>
          attributes.sourceTitle ? { 'data-note-anchor-source-title': attributes.sourceTitle } : {},
      },
      excerpt: {
        default: '',
        parseHTML: (element) =>
          element.getAttribute('data-note-anchor-excerpt') ||
          element.querySelector('[data-note-anchor-excerpt]')?.textContent ||
          '',
        renderHTML: (attributes) =>
          attributes.excerpt ? { 'data-note-anchor-excerpt': attributes.excerpt } : {},
      },
    };
  },

  parseHTML() {
    return [{ tag: 'figure[data-type="note-anchor-block"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const label = normalizeAnchorPageLabel(String(node.attrs.label || '定位'));
    const sourceLabel = String(node.attrs.sourceLabel || '摘录');
    const sourceTitle = normalizeAnchorSourceTitle(String(node.attrs.sourceTitle || ''), sourceLabel);
    const excerpt = String(node.attrs.excerpt || '');

    return [
      'figure',
      mergeAttributes(
        this.options.HTMLAttributes,
        HTMLAttributes,
        { 'data-type': 'note-anchor-block', class: 'pq-note-anchor-card' },
      ),
      ['blockquote', { 'data-note-anchor-excerpt': 'true', class: 'pq-note-anchor-card-quote' }, [
        'span',
        { 'aria-hidden': 'true' },
        '“',
      ], excerpt || '无摘录文本', [
        'span',
        { 'aria-hidden': 'true' },
        '”',
      ]],
      [
        'figcaption',
        { 'data-note-anchor-meta': 'true', class: 'pq-note-anchor-card-meta' },
        ['span', {
          'data-note-anchor-source-title': 'true',
          class: 'pq-note-anchor-card-source',
          title: sourceTitle,
        }, sourceTitle],
        [
          'span',
          {
            'data-type': 'noteAnchorLink',
            'data-note-anchor-id': node.attrs.anchorId,
            'data-note-anchor-label': label,
            class: 'pq-note-anchor-card-page pq-tiptap-note-anchor',
            title: '点击定位到原文',
          },
          label,
        ],
      ],
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(NoteAnchorBlockView);
  },

  renderMarkdown(node) {
    return noteAnchorMarkdown(node.attrs?.anchorId || '', node.attrs?.label || 'PDF', true);
  },
});

function runSlashCommand(editor: Editor, range: Range, item: NoteSlashCommandItem) {
  const chain = editor.chain().focus().deleteRange(range);

  if (item.id === 'paragraph') {
    chain.setParagraph().run();
    return;
  }

  if (item.id === 'heading-1') {
    chain.setNode('heading', { level: 1 }).run();
    return;
  }

  if (item.id === 'heading-2') {
    chain.setNode('heading', { level: 2 }).run();
    return;
  }

  if (item.id === 'heading-3') {
    chain.setNode('heading', { level: 3 }).run();
    return;
  }

  if (item.id === 'bullet-list') {
    chain.toggleBulletList().run();
    return;
  }

  if (item.id === 'ordered-list') {
    chain.toggleOrderedList().run();
    return;
  }

  if (item.id === 'task-list') {
    chain.toggleTaskList().run();
    return;
  }

  if (item.id === 'quote') {
    chain.toggleBlockquote().run();
    return;
  }

  if (item.id === 'code-block') {
    chain.toggleCodeBlock().run();
    return;
  }

  if (item.id === 'table') {
    chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    return;
  }

  if (item.id === 'component') {
    const insertAt = range.from;
    chain.insertContent(componentBlockNode('Component'), { updateSelection: false }).run();
    focusTextPosition(editor, insertAt + 2);
    return;
  }

  if (item.id === 'math') {
    chain.insertInlineMath({ latex: 'E = mc^2' }).insertContent(' ').run();
    return;
  }

  if (item.id.startsWith('template:')) {
    const templateId = item.id.slice('template:'.length);
    const template = NOTE_TEMPLATES.find((entry) => entry.id === templateId);
    if (template) {
      chain.insertContent([...template.content, paragraphNode()]).run();
    }
  }
}

interface NoteEditorProps {
  note: Note | null;
  saving: boolean;
  onUpdate: (
    noteId: string,
    patch: UpdateNoteRequest,
    options?: { sourceId?: string },
  ) => Note | void | Promise<Note | void>;
  notes?: Note[];
  tags?: NoteTagSummary[];
  papers?: LiteraturePaper[];
  pendingAnchorInsert?: NoteAnchorInsertRequest | null;
  onPendingAnchorInsertHandled?: (requestId: string) => void;
  compact?: boolean;
  editorSourceId?: string;
  externalUpdateNote?: Note | null;
  onExternalUpdateChange?: (noteId: string, externalUpdate: boolean) => void;
  onExternalUpdateApply?: (note: Note) => void;
  onOpenNote?: (noteId: string) => void;
  onTagClick?: (tag: string) => void;
  onPaperClick?: (paperId: string) => void;
  onJumpToNoteAnchor?: (note: Note, anchor: NoteAnchor) => void;
  onLiveOutlineChange?: (items: Array<{ id: string; level: number; text: string }>) => void;
}

function iconNode(node: ReactNode) {
  return node;
}

async function readTextFromClipboard() {
  const bridgeText = window.paperquay?.clipboard?.readText?.();
  const normalizedBridgeText = bridgeText?.trim() ?? '';
  if (normalizedBridgeText) return normalizedBridgeText;

  try {
    return (await navigator.clipboard?.readText?.())?.trim() ?? '';
  } catch {
    return '';
  }
}

type NoteEditorViewMode = 'rich' | 'md-edit';

function hasRichTiptapNodes(node: unknown): boolean {
  if (!node || typeof node !== 'object') return false;
  const record = node as { type?: string; content?: unknown[] };
  if (
    record.type === 'noteAnchorBlock' ||
    record.type === 'noteAnchorLink' ||
    record.type === 'wikiLink' ||
    record.type === 'paperReference' ||
    record.type === 'table' ||
    record.type === 'image' ||
    record.type === 'noteComponentBlock' ||
    record.type === 'inlineMath' ||
    record.type === 'blockMath'
  ) {
    return true;
  }
  return Array.isArray(record.content) && record.content.some(hasRichTiptapNodes);
}

function looksLikeMarkdownOrLatex(value: string): boolean {
  return /(^|\n)#{1,6}\s|\$\$|\\\(|\\\[|\\begin\{|```|(^|\n)\s*[-*]\s+\S|\$[^$\n]+\$/m.test(value);
}

function detectDefaultNoteMode(_note: Note | null, _compact: boolean): NoteEditorViewMode {
  // Always open in the single unified MarkText / Feishu-style WYSIWYG document mode.
  return 'rich';
}

function getEditorMarkdownSafe(editor: Editor | null): string {
  if (!editor || editor.isDestroyed) return '';
  try {
    const maybeGetMarkdown = (editor as Editor & { getMarkdown?: () => string }).getMarkdown;
    if (typeof maybeGetMarkdown === 'function') {
      return maybeGetMarkdown.call(editor) ?? '';
    }
  } catch {
    // Fallback handled by caller
  }
  return '';
}

function countMarkdownWords(value: string): number {
  const cleaned = value.trim();
  if (!cleaned) return 0;
  const cjk = (cleaned.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const words = (cleaned.replace(/[\u4e00-\u9fff]/g, ' ').match(/[A-Za-z0-9_]+/g) ?? []).length;
  return cjk + words;
}

export function NoteEditor({
  note,
  saving,
  onUpdate,
  notes = [],
  tags = [],
  papers = [],
  pendingAnchorInsert = null,
  onPendingAnchorInsertHandled,
  compact = false,
  editorSourceId,
  externalUpdateNote = null,
  onExternalUpdateChange,
  onExternalUpdateApply,
  onOpenNote,
  onTagClick,
  onPaperClick,
  onJumpToNoteAnchor,
  onLiveOutlineChange,
}: NoteEditorProps) {
  const l = useLocaleText();
  const TEXT = useNoteText();
  const [title, setTitle] = useState(() => note?.title ?? '');
  const [tagText, setTagText] = useState(() => note?.tags.join(', ') ?? '');
  const [failedSaveId, setFailedSaveId] = useState<string | null>(null);
  const [tagEditorOpen, setTagEditorOpen] = useState(false);
  const [tagEditorAnchor, setTagEditorAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [paperLinkOpen, setPaperLinkOpen] = useState(false);
  const [paperLinkAnchor, setPaperLinkAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [paperLinkQuery, setPaperLinkQuery] = useState('');
  const [linkedPaperIds, setLinkedPaperIds] = useState<string[]>(() => {
    const ids = new Set<string>(note?.linkedPaperIds ?? []);
    if (note?.linkedPaperId && note.linkedPaperId !== 'global') ids.add(note.linkedPaperId);
    if (note?.paperId && note.paperId !== 'global') ids.add(note.paperId);
    return [...ids];
  });
  const paperLinkRef = useRef<HTMLDivElement | null>(null);
  const [color, setColor] = useState(() => note?.color ?? '#fef3c7');
  const [revision, setRevision] = useState(0);
  const [viewMode, setViewMode] = useState<NoteEditorViewMode>(() => detectDefaultNoteMode(note, compact));
  const [markdownDraft, setMarkdownDraft] = useState(() => note?.content || note?.contentText || '');
  const [mathEditTarget, setMathEditTarget] = useState<MathEditTarget | null>(null);
  const editorInstanceRef = useRef<Editor | null>(null);
  const mdTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const savedMarkdownRef = useRef(note?.content || note?.contentText || '');
  const savedMetaRef = useRef({
    title: note?.title ?? '',
    tagText: note?.tags.join(', ') ?? '',
    color: note?.color ?? '#fef3c7',
  });
  const [externalUpdateAvailable, setExternalUpdateAvailable] = useState(false);
  const [editorContextMenu, setEditorContextMenu] = useState<NoteEditorContextMenuState | null>(null);
  const snapshotRef = useRef<EditorSnapshot>({
    contentJson: noteContentToTiptap(null),
    contentHtml: '',
    contentText: '',
    wordCount: 0,
  });
  const editorSourceIdRef = useRef(editorSourceId ?? createNoteEditorSourceId());
  const lastSavedSignatureRef = useRef('');
  const latestCandidatesRef = useRef({ notes, tags, papers });
  const latestNoteRef = useRef<Note | null>(note);
  const externalNoteRef = useRef<Note | null>(null);
  const tagEditorRef = useRef<HTMLDivElement | null>(null);
  const editorBodyRef = useRef<HTMLDivElement | null>(null);
  const loadedNoteIdRef = useRef<string | null>(null);
  const appliedUpdatedAtRef = useRef<number | null>(note?.updatedAt ?? null);
  const dirtyRef = useRef(false);
  const selfSavingNoteIdRef = useRef<string | null>(null);
  const dirtySeqRef = useRef(0);
  const externalUpdateAvailableRef = useRef(false);
  const forceApplyIncomingRef = useRef(false);
  const lastSelectionRef = useRef<{ from: number; to: number } | null>(null);
  const handledAnchorInsertRequestRef = useRef('');
  const pendingAnchorsRef = useRef(new Map<string, NoteAnchor>());

  useEffect(() => {
    const ids = new Set<string>(note?.linkedPaperIds ?? []);
    if (note?.linkedPaperId && note.linkedPaperId !== 'global') ids.add(note.linkedPaperId);
    if (note?.paperId && note.paperId !== 'global') ids.add(note.paperId);
    setLinkedPaperIds([...ids]);
  }, [note?.id, note?.linkedPaperId, note?.linkedPaperIds, note?.paperId]);

  const toggleLinkedPaper = async (targetPaperId: string) => {
    if (!note) return;
    const next = linkedPaperIds.includes(targetPaperId)
      ? linkedPaperIds.filter((id) => id !== targetPaperId)
      : [...linkedPaperIds, targetPaperId];
    setLinkedPaperIds(next);
    await onUpdate(
      note.id,
      {
        linkedPaperIds: next,
        linkedPaperId: next[0] ?? null,
        paperId: next[0] ?? 'global',
      },
      { sourceId: editorSourceIdRef.current },
    );
  };

  useEffect(() => {
    if (editorSourceId && editorSourceIdRef.current !== editorSourceId) {
      editorSourceIdRef.current = editorSourceId;
    }
  }, [editorSourceId]);

  useEffect(() => {
    latestCandidatesRef.current = { notes, tags, papers };
  }, [notes, papers, tags]);

  useEffect(() => {
    latestNoteRef.current = note;
    if (note) {
      for (const anchor of note.anchors) {
        pendingAnchorsRef.current.delete(anchor.id);
      }
    }
  }, [note]);

  const jumpToAnchorId = useCallback((anchorId: string) => {
    const currentNote = latestNoteRef.current;
    const anchor =
      currentNote?.anchors.find((item) => item.id === anchorId) ??
      pendingAnchorsRef.current.get(anchorId);

    if (currentNote && anchor) {
      onJumpToNoteAnchor?.(currentNote, anchor);
    }
  }, [onJumpToNoteAnchor]);

  const openMathEditor = useCallback(
    (kind: 'inline' | 'block', node: { attrs?: Record<string, any> }, pos: number) => {
      const currentEditor = editorInstanceRef.current;
      let x = window.innerWidth / 2 - 180;
      let y = window.innerHeight / 3;
      if (currentEditor && !currentEditor.isDestroyed) {
        try {
          const coords = currentEditor.view.coordsAtPos(pos);
          x = coords.left;
          y = coords.bottom + 8;
        } catch {
          // Use fallback center coords
        }
      }
      setMathEditTarget({
        kind,
        pos,
        latex: String(node.attrs?.latex ?? ''),
        x,
        y,
      });
    },
    [],
  );

  const extensions = useMemo(() => [
    StarterKit.configure({
      codeBlock: false,
      link: false,
      dropcursor: {
        color: 'var(--pq-accent)',
        width: 2,
      },
    }),
    Highlight.configure({ multicolor: true }),
    TextStyle,
    Color,
    Link.configure({ openOnClick: false, autolink: true, linkOnPaste: true }),
    Image.configure({ allowBase64: true }),
    EditableTable.configure({ resizable: true, allowTableNodeSelection: false }),
    TableRow,
    TableCell,
    TableHeader,
    TaskList,
    TaskItem.configure({ nested: true }),
    Placeholder.configure({
      placeholder: ({ node }) =>
        node.type.name === 'heading' ? TEXT.headingPlaceholder : TEXT.bodyPlaceholder,
    }),
    CharacterCount,
    CodeBlockLowlight.configure({ lowlight }),
    Markdown.configure({ markedOptions: { breaks: true, gfm: true } }),
    Mathematics.configure({
      katexOptions: { throwOnError: false, strict: 'ignore' },
      inlineOptions: {
        onClick: (node, pos) => openMathEditor('inline', node, pos),
      },
      blockOptions: {
        onClick: (node, pos) => openMathEditor('block', node, pos),
      },
    }),
    LiveMathInputRules,
    NoteComponentBlock,
    NoteAnchorBlock.configure({
      onClick: jumpToAnchorId,
    }),
    SlashCommand.configure({
      items: slashCommandItems,
      command: ({ editor, range, item }) => runSlashCommand(editor, range, item),
    }),
    NoteAnchorLink.configure({
      HTMLAttributes: { class: 'pq-tiptap-token pq-tiptap-note-anchor' },
      onClick: jumpToAnchorId,
    }),
    WikiLink.configure({
      HTMLAttributes: { class: 'pq-tiptap-token pq-tiptap-wiki-link' },
      items: (query) => {
        const normalized = normalizeSuggestionQuery(query, ['[[']);
        return latestCandidatesRef.current.notes
          .filter((item) => item.id !== note?.id)
          .filter((item) => !normalized || item.title.toLocaleLowerCase().includes(normalized))
          .slice(0, 8)
          .map((item): NoteSuggestionItem => ({
            id: item.id,
            label: item.title || TEXT.untitled,
            description: item.contentText || item.excerpt || item.content || '',
          }));
      },
      onClick: (noteId) => onOpenNote?.(noteId),
    }),
    HashTag.configure({
      HTMLAttributes: { class: 'pq-tiptap-token pq-tiptap-hash-tag' },
      items: (query) => {
        const normalized = normalizeSuggestionQuery(query, ['#']);
        const values = new Map<string, number>();
        for (const item of latestCandidatesRef.current.tags) values.set(item.tag, item.count);
        for (const item of latestCandidatesRef.current.notes) {
          for (const tag of item.tags) values.set(tag, values.get(tag) ?? 0);
        }
        return Array.from(values.entries())
          .filter(([tag]) => !normalized || tag.toLocaleLowerCase().includes(normalized))
          .slice(0, 8)
          .map(([tag, count]) => ({
            id: tag,
            label: tag,
            description: `${count || 0} notes`,
          }));
      },
      onClick: (tag) => onTagClick?.(tag),
    }),
    PaperReference.configure({
      HTMLAttributes: { class: 'pq-tiptap-token pq-tiptap-paper-ref' },
      items: (query) => {
        const normalized = normalizeSuggestionQuery(query, ['@']);
        return latestCandidatesRef.current.papers
          .filter((paper) =>
            !normalized ||
            paper.id.toLocaleLowerCase().includes(normalized) ||
            paper.title.toLocaleLowerCase().includes(normalized),
          )
          .slice(0, 8)
          .map((paper) => ({
            id: paper.id,
            label: paper.title || paper.id,
            description: paper.authors.map((author) => author.name).join(', ') || paper.year || paper.id,
          }));
      },
      onClick: (paperId) => onPaperClick?.(paperId),
    }),
  ], [jumpToAnchorId, note?.id, onOpenNote, onPaperClick, onTagClick, openMathEditor]);

  const editor = useEditor({
    extensions,
    content: noteContentToTiptap(note),
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      handleDOMEvents: {
        mousedown: (view, event) => {
          if (!(event instanceof MouseEvent) || !isTableCellEditClick(event)) return false;

          const cell = getClickedTableCell(event);
          if (!cell) return false;

          setTableCellTextSelection(view, {
            cell,
            clientX: event.clientX,
            clientY: event.clientY,
          });

          return true;
        },
      },
      handleClick: (view, _position, event) => {
        if (!isTableCellEditClick(event)) return false;

        const cell = getClickedTableCell(event);
        if (!cell) return false;

        setTableCellTextSelection(view, {
          cell,
          clientX: event.clientX,
          clientY: event.clientY,
        });
        return false;
      },
      handlePaste: (view, event) => {
        const files = getImageFilesFromDataTransfer(event.clipboardData);
        if (files.length === 0) return false;

        event.preventDefault();
        return insertImageFilesIntoView(view, files);
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;

        const files = getImageFilesFromDataTransfer(event.dataTransfer);
        if (files.length === 0) return false;

        event.preventDefault();
        const position = view.posAtCoords({ left: event.clientX, top: event.clientY });
        return insertImageFilesIntoView(view, files, position?.pos ?? null);
      },
    },
    onUpdate: ({ editor }) => {
      snapshotRef.current = snapshotFromEditor(editor);
      setRevision((value) => value + 1);
    },
    onSelectionUpdate: ({ editor }) => {
      const { from, to } = editor.state.selection;
      lastSelectionRef.current = { from, to };
    },
  }, [note?.id]);
  editorInstanceRef.current = editor;

  const runContextCommand = useCallback((
    context: NoteEditorContextMenuState,
    command: () => void,
    options: { preserveSelection?: boolean } = {},
  ) => {
    if (!editor || editor.isDestroyed) return;

    if (!options.preserveSelection) {
      focusNoteBlock(editor, context.block, context.position);
    } else {
      editor.commands.focus();
    }

    command();
  }, [editor]);

  const editorContextMenuEntries = useMemo<NotesContextMenuEntry[]>(() => {
    if (!editor || editor.isDestroyed || !editorContextMenu) return [];

    const context = editorContextMenu;
    const { from, to } = editor.state.selection;
    const hasSelection = from !== to && context.position >= from && context.position <= to;
    const blockTitle = getBlockLabelFromNode(context.block.node);
    const run = (command: () => void, preserveSelection = false) => () =>
      runContextCommand(context, command, { preserveSelection });
    const getSelectedText = () => editor.state.doc.textBetween(
      editor.state.selection.from,
      editor.state.selection.to,
      '\n',
    );
    const copySelectionOrBlock = async () => {
      const selectedText = hasSelection ? getSelectedText() : '';
      await copyTextToClipboard(selectedText || context.block.node.textContent);
    };
    const cutSelection = async () => {
      const selectedText = getSelectedText();

      if (!selectedText.trim()) return;

      await copyTextToClipboard(selectedText);
      editor.chain().focus().deleteSelection().run();
    };
    const pasteClipboardText = async () => {
      const text = await readTextFromClipboard();

      if (!text || editor.isDestroyed) return;

      if (hasSelection) {
        editor.chain().focus().insertContent(text).run();
        return;
      }

      focusNoteBlock(editor, context.block, context.position);
      editor.commands.insertContent(text);
    };

    const tableEntries: NotesContextMenuEntry[] = context.inTable
      ? [
          {
            id: 'table-add-row-before',
            label: '在上方插入行',
            icon: iconNode(<Plus className="h-4 w-4" strokeWidth={1.8} />),
            onSelect: run(() => editor.chain().focus().addRowBefore().run()),
          },
          {
            id: 'table-add-row-after',
            label: '在下方插入行',
            icon: iconNode(<Plus className="h-4 w-4" strokeWidth={1.8} />),
            onSelect: run(() => editor.chain().focus().addRowAfter().run()),
          },
          {
            id: 'table-add-column-before',
            label: '在左侧插入列',
            icon: iconNode(<Table2 className="h-4 w-4" strokeWidth={1.8} />),
            onSelect: run(() => editor.chain().focus().addColumnBefore().run()),
          },
          {
            id: 'table-add-column-after',
            label: '在右侧插入列',
            icon: iconNode(<Table2 className="h-4 w-4" strokeWidth={1.8} />),
            onSelect: run(() => editor.chain().focus().addColumnAfter().run()),
          },
          { type: 'separator', id: 'table-separator-structure' },
          {
            id: 'table-toggle-header-row',
            label: '切换表头行',
            icon: iconNode(<Table2 className="h-4 w-4" strokeWidth={1.8} />),
            onSelect: run(() => editor.chain().focus().toggleHeaderRow().run()),
          },
          {
            id: 'table-toggle-header-column',
            label: '切换表头列',
            icon: iconNode(<Table2 className="h-4 w-4" strokeWidth={1.8} />),
            onSelect: run(() => editor.chain().focus().toggleHeaderColumn().run()),
          },
          {
            id: 'table-merge-cells',
            label: '合并单元格',
            icon: iconNode(<Table2 className="h-4 w-4" strokeWidth={1.8} />),
            disabled: !editor.can().mergeCells(),
            onSelect: run(() => editor.chain().focus().mergeCells().run()),
          },
          {
            id: 'table-split-cell',
            label: '拆分单元格',
            icon: iconNode(<Table2 className="h-4 w-4" strokeWidth={1.8} />),
            disabled: !editor.can().splitCell(),
            onSelect: run(() => editor.chain().focus().splitCell().run()),
          },
          { type: 'separator', id: 'table-separator-delete' },
          {
            id: 'table-delete-row',
            label: '删除当前行',
            icon: iconNode(<Trash2 className="h-4 w-4" strokeWidth={1.8} />),
            tone: 'danger',
            onSelect: run(() => editor.chain().focus().deleteRow().run()),
          },
          {
            id: 'table-delete-column',
            label: '删除当前列',
            icon: iconNode(<Trash2 className="h-4 w-4" strokeWidth={1.8} />),
            tone: 'danger',
            onSelect: run(() => editor.chain().focus().deleteColumn().run()),
          },
          {
            id: 'table-delete-table',
            label: '删除表格',
            icon: iconNode(<Trash2 className="h-4 w-4" strokeWidth={1.8} />),
            tone: 'danger',
            onSelect: run(() => editor.chain().focus().deleteTable().run()),
          },
          { type: 'separator', id: 'table-separator-block' },
        ]
      : [];

    return [
      ...tableEntries,
      {
        id: 'context-title',
        label: hasSelection ? '复制选中文本' : `复制${blockTitle}`,
        icon: iconNode(<Copy className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: copySelectionOrBlock,
      },
      {
        id: 'cut',
        label: '剪切',
        icon: iconNode(<Scissors className="h-4 w-4" strokeWidth={1.8} />),
        disabled: !hasSelection,
        onSelect: cutSelection,
      },
      {
        id: 'paste',
        label: '粘贴',
        icon: iconNode(<ClipboardPaste className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: pasteClipboardText,
      },
      { type: 'separator', id: 'context-separator-inline' },
      {
        id: 'bold',
        label: '加粗',
        icon: iconNode(<Bold className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleBold().run(), hasSelection),
      },
      {
        id: 'italic',
        label: '斜体',
        icon: iconNode(<Italic className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleItalic().run(), hasSelection),
      },
      {
        id: 'strike',
        label: '删除线',
        icon: iconNode(<Strikethrough className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleStrike().run(), hasSelection),
      },
      {
        id: 'highlight',
        label: '高亮',
        icon: iconNode(<Highlighter className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleHighlight({ color: '#fef3c7' }).run(), hasSelection),
      },
      {
        id: 'clear-marks',
        label: '清除文字样式',
        icon: iconNode(<RemoveFormatting className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().unsetAllMarks().run(), hasSelection),
      },
      { type: 'separator', id: 'context-separator-block-style' },
      {
        id: 'paragraph',
        label: '设为正文',
        icon: iconNode(<Pilcrow className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().setParagraph().run()),
      },
      {
        id: 'heading-1',
        label: '设为一级标题',
        icon: iconNode(<Heading1 className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleHeading({ level: 1 }).run()),
      },
      {
        id: 'heading-2',
        label: '设为二级标题',
        icon: iconNode(<Heading2 className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleHeading({ level: 2 }).run()),
      },
      {
        id: 'heading-3',
        label: '设为三级标题',
        icon: iconNode(<Heading3 className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleHeading({ level: 3 }).run()),
      },
      {
        id: 'bullet-list',
        label: '转换为无序列表',
        icon: iconNode(<List className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleBulletList().run()),
      },
      {
        id: 'ordered-list',
        label: '转换为有序列表',
        icon: iconNode(<ListOrdered className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleOrderedList().run()),
      },
      {
        id: 'task-list',
        label: '转换为任务列表',
        icon: iconNode(<ListChecks className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleTaskList().run()),
      },
      {
        id: 'quote',
        label: '转换为引用',
        icon: iconNode(<Quote className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleBlockquote().run()),
      },
      {
        id: 'code-block',
        label: '转换为代码块',
        icon: iconNode(<Code2 className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => editor.chain().focus().toggleCodeBlock().run()),
      },
      { type: 'separator', id: 'context-separator-block-actions' },
      {
        id: 'insert-below',
        label: '在下方插入一行',
        icon: iconNode(<Plus className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => insertParagraphBelowBlock(editor, context.block)),
      },
      {
        id: 'insert-component',
        label: '在下方插入组件块',
        icon: iconNode(<FileText className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => insertComponentBelowBlock(editor, context.block)),
      },
      {
        id: 'duplicate-block',
        label: '复制并插入当前块',
        icon: iconNode(<FileText className="h-4 w-4" strokeWidth={1.8} />),
        onSelect: run(() => duplicateNoteBlock(editor, context.block)),
      },
      {
        id: 'delete-block',
        label: '删除当前块',
        icon: iconNode(<Trash2 className="h-4 w-4" strokeWidth={1.8} />),
        tone: 'danger',
        onSelect: run(() => deleteNoteBlock(editor, context.block)),
      },
    ];
  }, [editor, editorContextMenu, runContextCommand]);

  const isMarkdownMode = viewMode !== 'rich';
  const currentSignature = useMemo(
    () => signature({ title, tagText, color, snapshot: snapshotRef.current }),
    [color, revision, tagText, title],
  );
  // Capture readiness during render. The load effect below updates refs before
  // the draft effect runs, while state still belongs to the previous note.
  const hydrated = Boolean(note && loadedNoteIdRef.current === note.id && editor && !editor.isDestroyed);
  const dirty = hydrated && (isMarkdownMode
    ? Boolean(
        note &&
          (markdownDraft !== savedMarkdownRef.current ||
            title !== savedMetaRef.current.title ||
            tagText !== savedMetaRef.current.tagText ||
            color !== savedMetaRef.current.color),
      )
    : Boolean(note && currentSignature !== lastSavedSignatureRef.current));
  const failedSave = Boolean(dirty && failedSaveId === note?.id);
  const currentTags = useMemo(() => normalizeTagInput(tagText), [tagText]);

  useEffect(() => {
    dirtyRef.current = dirty;
  }, [dirty]);

  useEffect(() => {
    if (!onLiveOutlineChange) return undefined;
    const timer = window.setTimeout(() => {
      if (!note) {
        onLiveOutlineChange([]);
        return;
      }
      if (viewMode === 'rich' && editor && !editor.isDestroyed) {
        const items = extractOutline(editor.getJSON());
        onLiveOutlineChange(items);
      } else {
        onLiveOutlineChange(extractOutlineFromMarkdown(markdownDraft));
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [editor, markdownDraft, note?.id, onLiveOutlineChange, revision, viewMode]);

  useEffect(() => {
    externalUpdateAvailableRef.current = externalUpdateAvailable;
  }, [externalUpdateAvailable]);

  const setExternalUpdateState = useCallback((value: boolean, noteId = note?.id) => {
    externalUpdateAvailableRef.current = value;
    setExternalUpdateAvailable(value);
    if (noteId) {
      onExternalUpdateChange?.(noteId, value);
    }
  }, [note?.id, onExternalUpdateChange]);

  useEffect(() => {
    if (!note) {
      setExternalUpdateState(false, loadedNoteIdRef.current ?? undefined);
      appliedUpdatedAtRef.current = null;
      return;
    }

    const handleNoteChanged = (event: Event) => {
      const detail = (event as CustomEvent<NoteChangedEventDetail>).detail;
      if (!detail || detail.noteId !== note.id) return;
      if (detail.sourceId && detail.sourceId === editorSourceIdRef.current) return;
      if (detail.action === 'deleted') return;

      const nextUpdatedAt = detail.updatedAt ?? (detail.note as Note | undefined)?.updatedAt ?? 0;
      const appliedUpdatedAt = appliedUpdatedAtRef.current ?? 0;

      if (nextUpdatedAt && nextUpdatedAt <= appliedUpdatedAt) return;
      if (isNoteRecord(detail.note, note.id)) {
        const incomingNote = detail.note;
        const incomingSnapshot = snapshotFromNote(incomingNote);
        const incomingSignature = signature({
          title: incomingNote.title ?? '',
          tagText: incomingNote.tags.join(', '),
          color: incomingNote.color ?? '#fef3c7',
          snapshot: incomingSnapshot,
        });
        const localSignature = signature({
          title,
          tagText,
          color,
          snapshot: snapshotRef.current,
        });

        if (incomingSignature === localSignature) {
          if (nextUpdatedAt > appliedUpdatedAt) {
            appliedUpdatedAtRef.current = nextUpdatedAt;
          }
          return;
        }

        externalNoteRef.current = incomingNote;
        setExternalUpdateState(true, note.id);
        return;
      }

      setExternalUpdateState(true, note.id);
    };

    window.addEventListener(NOTE_CHANGED_EVENT, handleNoteChanged);
    return () => window.removeEventListener(NOTE_CHANGED_EVENT, handleNoteChanged);
  }, [color, note, setExternalUpdateState, tagText, title]);

  useEffect(() => {
    if (!note || !isNoteRecord(externalUpdateNote, note.id)) return;

    const incomingSnapshot = snapshotFromNote(externalUpdateNote);
    const incomingSignature = signature({
      title: externalUpdateNote.title ?? '',
      tagText: externalUpdateNote.tags.join(', '),
      color: externalUpdateNote.color ?? '#fef3c7',
      snapshot: incomingSnapshot,
    });
    const localSignature = signature({
      title,
      tagText,
      color,
      snapshot: snapshotRef.current,
    });
    const appliedUpdatedAt = appliedUpdatedAtRef.current ?? 0;

    if (incomingSignature !== localSignature && (!externalUpdateNote.updatedAt || externalUpdateNote.updatedAt > appliedUpdatedAt)) {
      externalNoteRef.current = externalUpdateNote;
      setExternalUpdateState(true, note.id);
    }
  }, [color, externalUpdateNote, note, setExternalUpdateState, tagText, title]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const incomingSnapshot = snapshotFromNote(note);
    const nextTitle = note?.title ?? '';
    const nextTagText = note?.tags.join(', ') ?? '';
    const nextColor = note?.color ?? '#fef3c7';
    const incomingSignature = signature({
      title: nextTitle,
      tagText: nextTagText,
      color: nextColor,
      snapshot: incomingSnapshot,
    });
    const noteId = note?.id ?? null;
    const sameNote = loadedNoteIdRef.current === noteId;
    const forceApplyIncoming = forceApplyIncomingRef.current;
    forceApplyIncomingRef.current = false;
    const incomingUpdatedAt = note?.updatedAt ?? 0;
    const appliedUpdatedAt = appliedUpdatedAtRef.current ?? 0;
    const localSignature = signature({
      title,
      tagText,
      color,
      snapshot: snapshotRef.current,
    });
    const draft = !forceApplyIncoming && noteId
      ? readNoteEditorDraft(editorSourceIdRef.current, noteId, note?.updatedAt ?? null)
      : null;
    const canRestoreDraft =
      draft &&
      draft.savedSignature === incomingSignature &&
      draft.draftSignature !== incomingSignature &&
      (!sameNote || !dirtyRef.current || localSignature === incomingSignature);

    if (canRestoreDraft) {
      setTitle(draft.title);
      setTagText(draft.tagText);
      setColor(draft.color);

      if (editor && !editor.isDestroyed) {
        editor.commands.setContent(draft.snapshot.contentJson, { emitUpdate: false });
      }

      snapshotRef.current = draft.snapshot;
      pendingAnchorsRef.current = new Map(draft.pendingAnchors.map((anchor) => [anchor.id, anchor]));
      loadedNoteIdRef.current = noteId;
      appliedUpdatedAtRef.current = note?.updatedAt ?? null;
      lastSavedSignatureRef.current = incomingSignature;
      externalNoteRef.current = null;
      setExternalUpdateState(false, noteId ?? undefined);
      setRevision((value) => value + 1);
      return;
    }

    if (draft && noteId && draft.draftSignature === incomingSignature) {
      clearNoteEditorDraft(editorSourceIdRef.current, noteId);
    }

    const incomingHasUnappliedChanges =
      sameNote &&
      !forceApplyIncoming &&
      selfSavingNoteIdRef.current !== noteId &&
      incomingUpdatedAt > appliedUpdatedAt &&
      localSignature !== incomingSignature;

    // A saved Buddy answer is appended by this very sidebar while its editor
    // stays mounted offscreen. Adopt it immediately only if there is no local
    // work in progress. Changes from other editors still use the conflict UI.
    const acceptSidebarWrite = compact && incomingHasUnappliedChanges &&
      !dirtyRef.current && !editor.isFocused && !editor.view.composing &&
      !externalUpdateAvailableRef.current;
    if (incomingHasUnappliedChanges && !acceptSidebarWrite) {
      if (isNoteRecord(note, noteId)) {
        externalNoteRef.current = note;
      }
      setExternalUpdateState(true, noteId ?? undefined);
      return;
    }

    if (sameNote && externalUpdateAvailableRef.current && !forceApplyIncoming) {
      if (!isNoteRecord(externalNoteRef.current, noteId) && isNoteRecord(note, noteId)) {
        externalNoteRef.current = note;
      }
      return;
    }

    if (!sameNote || !dirtyRef.current || forceApplyIncoming) {
      setTitle(nextTitle);
      setTagText(nextTagText);
      setColor(nextColor);
      const nextMd = note?.content || note?.contentText || '';
      setMarkdownDraft(nextMd);
      savedMarkdownRef.current = nextMd;
      savedMetaRef.current = { title: nextTitle, tagText: nextTagText, color: nextColor };
      if (!sameNote || forceApplyIncoming) {
        setViewMode(detectDefaultNoteMode(note, compact));
      }
    }

    let appliedSignature = incomingSignature;
    if (editor && !editor.isDestroyed) {
      const isRawMarkdownNote = Boolean(!note?.contentJson && (note?.content || note?.contentText)?.trim());
      const editorContentChanged = isRawMarkdownNote
        ? true
        : JSON.stringify(editor.getJSON()) !== JSON.stringify(incomingSnapshot.contentJson);
      const shouldApplyContent =
        !sameNote ||
        forceApplyIncoming ||
        (acceptSidebarWrite || (!editor.isFocused && !dirtyRef.current && editorContentChanged));

      if (shouldApplyContent) {
        if (isRawMarkdownNote) {
          const mdSource = normalizeMarkdownMath(note?.content || note?.contentText || '');
          try {
            const parsed = editor.markdown?.parse(mdSource);
            if (parsed) editor.commands.setContent(restoreNoteReferences(parsed, note?.anchors ?? []), { emitUpdate: false });
            else editor.commands.setContent(mdSource, { contentType: 'markdown', emitUpdate: false });
          } catch {
            editor.commands.setContent(incomingSnapshot.contentJson, { emitUpdate: false });
          }
          snapshotRef.current = snapshotFromEditor(editor);
          appliedSignature = signature({
            title: nextTitle,
            tagText: nextTagText,
            color: nextColor,
            snapshot: snapshotRef.current,
          });
        } else {
          editor.commands.setContent(incomingSnapshot.contentJson, { emitUpdate: false });
          snapshotRef.current = incomingSnapshot;
        }
      }
    } else {
      snapshotRef.current = incomingSnapshot;
    }

    loadedNoteIdRef.current = noteId;
    appliedUpdatedAtRef.current = note?.updatedAt ?? null;
    lastSavedSignatureRef.current = appliedSignature;
    if (forceApplyIncoming || !sameNote) {
      externalNoteRef.current = null;
      setExternalUpdateState(false, noteId ?? undefined);
    }
    setRevision((value) => value + 1);
  }, [color, compact, editor, note, note?.id, note?.updatedAt, setExternalUpdateState, tagText, title]);

  useEffect(() => {
    if (!hydrated || !note || loadedNoteIdRef.current !== note.id || !lastSavedSignatureRef.current) {
      return;
    }

    if (!dirty) {
      clearNoteEditorDraft(editorSourceIdRef.current, note.id);
      return;
    }

    writeNoteEditorDraft(editorSourceIdRef.current, {
      noteId: note.id,
      baseUpdatedAt: appliedUpdatedAtRef.current ?? note.updatedAt ?? null,
      savedSignature: lastSavedSignatureRef.current,
      draftSignature: currentSignature,
      title,
      tagText,
      color,
      snapshot: snapshotRef.current,
      pendingAnchors: Array.from(pendingAnchorsRef.current.values()),
      updatedAt: Date.now(),
    });
  }, [color, currentSignature, dirty, hydrated, note, note?.id, note?.updatedAt, revision, tagText, title]);

  useEffect(() => {
    if (!editor || editor.isDestroyed || !note || !pendingAnchorInsert) return;
    if (pendingAnchorInsert.noteId && pendingAnchorInsert.noteId !== note.id) return;
    if (handledAnchorInsertRequestRef.current === pendingAnchorInsert.requestId) return;

    handledAnchorInsertRequestRef.current = pendingAnchorInsert.requestId;
    pendingAnchorsRef.current.set(pendingAnchorInsert.anchor.id, pendingAnchorInsert.anchor);

    const currentSelection = lastSelectionRef.current ?? {
      from: editor.state.selection.from,
      to: editor.state.selection.to,
    };
    const insertAt = clampDocPosition(editor, currentSelection.to);

    editor
      .chain()
      .focus(insertAt)
      .insertContentAt(insertAt, [noteAnchorBlockFromAnchor(pendingAnchorInsert.anchor), paragraphNode()], {
        updateSelection: true,
      })
      .run();

    window.requestAnimationFrame(() => {
      if (editor.isDestroyed) return;
      const endPosition = editor.state.selection.to;
      lastSelectionRef.current = { from: endPosition, to: endPosition };
      snapshotRef.current = snapshotFromEditor(editor);
      setRevision((value) => value + 1);
      onPendingAnchorInsertHandled?.(pendingAnchorInsert.requestId);
    });
  }, [editor, note, onPendingAnchorInsertHandled, pendingAnchorInsert]);

  const save = useCallback(async () => {
    if (!note || saving || !dirty || selfSavingNoteIdRef.current === note.id) return;
    setFailedSaveId(null);
    const targetNoteId = note.id;
    const startedSeq = dirtySeqRef.current;
    const tags = normalizeTagInput(tagText);
    const sourceId = editorSourceIdRef.current;
    const expectedUpdatedAt = appliedUpdatedAtRef.current ?? note.updatedAt;
    selfSavingNoteIdRef.current = targetNoteId;
    try {
      if (viewMode !== 'rich') {
        const nextTitle = title.trim() || titleFromNoteContent(markdownDraft);
        const wordCount = countMarkdownWords(markdownDraft);
        const updatedNote = await onUpdate(
          targetNoteId,
          {
            expectedUpdatedAt,
            title: nextTitle,
            color,
            tags,
            content: markdownDraft,
            contentJson: null,
            contentHtml: null,
            contentText: markdownDraft,
            wordCount,
            linkedNoteTitles: extractWikiTitles(markdownDraft),
            linkedPaperIds: [...new Set([...linkedPaperIds, ...extractPaperRefs(markdownDraft)])],
            linkedPaperId: linkedPaperIds[0] ?? note.linkedPaperId ?? null,
          },
          { sourceId },
        );
        if (!updatedNote) { setFailedSaveId(targetNoteId); return; }
        if (
          lastDirtyPayloadRef.current?.noteId === targetNoteId &&
          lastDirtyPayloadRef.current.seq === startedSeq
        ) {
          lastDirtyPayloadRef.current = null;
          clearNoteEditorDraft(sourceId, targetNoteId);
        }
        if (loadedNoteIdRef.current === targetNoteId) {
          appliedUpdatedAtRef.current = updatedNote?.updatedAt ?? note.updatedAt ?? Date.now();
          savedMarkdownRef.current = markdownDraft;
          savedMetaRef.current = { title: nextTitle, tagText, color };
          setExternalUpdateState(false, targetNoteId);
          setTitle(current => current === title ? nextTitle : current);
          setRevision((value) => value + 1);
        }
        return;
      }

      const snapshot = editor ? snapshotFromEditor(editor) : snapshotRef.current;
      snapshotRef.current = snapshot;
      const contentText = snapshot.contentText || collectText(snapshot.contentJson);
      const nextTitle = title.trim() || titleFromNoteContent(contentText);
      const contentAnchorIds = extractNoteAnchorIds(snapshot.contentJson);
      const pendingAnchors = Array.from(pendingAnchorsRef.current.values()).filter((anchor) =>
        contentAnchorIds.has(anchor.id),
      );
      const nextAnchors = mergeAnchors(note.anchors, pendingAnchors).filter((anchor) =>
        contentAnchorIds.has(anchor.id),
      );

      const updatedNote = await onUpdate(
        targetNoteId,
        {
          expectedUpdatedAt,
          title: nextTitle,
          color,
          tags,
          content: getEditorMarkdownSafe(editor) || contentText,
          contentJson: snapshot.contentJson,
          contentHtml: snapshot.contentHtml,
          contentText,
          wordCount: snapshot.wordCount,
          anchors: nextAnchors,
          pdfLocation: nextAnchors[0]?.pdfLocation ?? null,
          linkedNoteTitles: extractWikiTitles(contentText),
          linkedPaperIds: [...new Set([...linkedPaperIds, ...extractPaperRefs(contentText)])],
          linkedPaperId: linkedPaperIds[0] ?? note.linkedPaperId ?? null,
        },
        { sourceId },
      );
      if (!updatedNote) { setFailedSaveId(targetNoteId); return; }

      if (
        lastDirtyPayloadRef.current?.noteId === targetNoteId &&
        lastDirtyPayloadRef.current.seq === startedSeq
      ) {
        lastDirtyPayloadRef.current = null;
        clearNoteEditorDraft(sourceId, targetNoteId);
      }
      if (loadedNoteIdRef.current === targetNoteId) {
        for (const anchorId of Array.from(pendingAnchorsRef.current.keys())) {
          if (!contentAnchorIds.has(anchorId)) pendingAnchorsRef.current.delete(anchorId);
        }
        appliedUpdatedAtRef.current = updatedNote?.updatedAt ?? note.updatedAt ?? Date.now();
        savedMetaRef.current = { title: nextTitle, tagText, color };
        setExternalUpdateState(false, targetNoteId);
        lastSavedSignatureRef.current = signature({ title: nextTitle, tagText, color, snapshot });
        setTitle(current => current === title ? nextTitle : current);
        setRevision((value) => value + 1);
      }
    } catch {
      // Never mark a failed IPC write as saved or discard its recoverable draft.
      setFailedSaveId(targetNoteId);
    } finally {
      if (selfSavingNoteIdRef.current === targetNoteId) {
        selfSavingNoteIdRef.current = null;
      }
    }
  }, [color, dirty, editor, linkedPaperIds, markdownDraft, note, onUpdate, saving, setExternalUpdateState, tagText, title, viewMode]);

  const autoSaveTimerRef = useRef<number | null>(null);
  const saveRef = useRef(save);
  const onUpdateRef = useRef(onUpdate);
  const savingRef = useRef(saving);
  const lastDirtyPayloadRef = useRef<{
    noteId: string;
    seq: number;
    patch: Parameters<typeof onUpdate>[1];
    sourceId: string;
  } | null>(null);

  saveRef.current = save;
  onUpdateRef.current = onUpdate;
  savingRef.current = saving;

  useEffect(() => registerInstallSave(async () => {
    if (externalUpdateAvailableRef.current && dirtyRef.current) return false;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (lastDirtyPayloadRef.current) await saveRef.current();
    return !lastDirtyPayloadRef.current && !selfSavingNoteIdRef.current;
  }), []);

  const flushPendingAutoSave = useCallback((onlyIfNoteIdMismatch?: string | null) => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const pending = lastDirtyPayloadRef.current;
    if (!pending || externalUpdateAvailableRef.current) return;
    if (onlyIfNoteIdMismatch !== undefined && pending.noteId === onlyIfNoteIdMismatch) {
      return;
    }
    if (selfSavingNoteIdRef.current === pending.noteId) {
      return;
    }
    lastDirtyPayloadRef.current = null;
    void Promise.resolve(
      onUpdateRef.current(pending.noteId, pending.patch, { sourceId: pending.sourceId }),
    )
      .then(updated => {
        if (updated && lastDirtyPayloadRef.current?.noteId !== pending.noteId) {
          clearNoteEditorDraft(pending.sourceId, pending.noteId);
        }
      })
      .catch(() => {
        // Leave local draft recovery intact on error
      });
  }, []);

  useEffect(() => {
    const activeId = note?.id ?? null;
    if (lastDirtyPayloadRef.current && lastDirtyPayloadRef.current.noteId !== activeId) {
      flushPendingAutoSave(activeId);
    }
  }, [flushPendingAutoSave, note?.id]);

  useEffect(() => {
    if (!note || !dirty) {
      if (lastDirtyPayloadRef.current && lastDirtyPayloadRef.current.noteId === (note?.id ?? null)) {
        lastDirtyPayloadRef.current = null;
      }
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      return;
    }
    if (loadedNoteIdRef.current !== note.id) {
      return;
    }

    const tags = normalizeTagInput(tagText);
    const patch: Parameters<typeof onUpdate>[1] = viewMode !== 'rich'
      ? {
          title: title.trim() || titleFromNoteContent(markdownDraft),
          color,
          tags,
          content: markdownDraft,
          contentJson: null,
          contentHtml: null,
          contentText: markdownDraft,
          wordCount: countMarkdownWords(markdownDraft),
          linkedNoteTitles: extractWikiTitles(markdownDraft),
          linkedPaperIds: [...new Set([...linkedPaperIds, ...extractPaperRefs(markdownDraft)])],
          linkedPaperId: linkedPaperIds[0] ?? note.linkedPaperId ?? null,
        }
      : (() => {
          const snapshot = snapshotRef.current;
          const contentText = snapshot.contentText || collectText(snapshot.contentJson);
          const contentAnchorIds = extractNoteAnchorIds(snapshot.contentJson);
          const pendingAnchors = Array.from(pendingAnchorsRef.current.values()).filter((anchor) =>
            contentAnchorIds.has(anchor.id),
          );
          const nextAnchors = mergeAnchors(note.anchors, pendingAnchors).filter((anchor) =>
            contentAnchorIds.has(anchor.id),
          );
          return {
            title: title.trim() || titleFromNoteContent(contentText),
            color,
            tags,
            content: getEditorMarkdownSafe(editor) || contentText,
            contentJson: snapshot.contentJson,
            contentHtml: snapshot.contentHtml,
            contentText,
            wordCount: snapshot.wordCount,
            anchors: nextAnchors,
            pdfLocation: nextAnchors[0]?.pdfLocation ?? null,
            linkedNoteTitles: extractWikiTitles(contentText),
            linkedPaperIds: [...new Set([...linkedPaperIds, ...extractPaperRefs(contentText)])],
            linkedPaperId: linkedPaperIds[0] ?? note.linkedPaperId ?? null,
          };
        })();

    dirtySeqRef.current += 1;
    lastDirtyPayloadRef.current = {
      noteId: note.id,
      seq: dirtySeqRef.current,
      patch: { ...patch, expectedUpdatedAt: appliedUpdatedAtRef.current ?? note.updatedAt },
      sourceId: editorSourceIdRef.current,
    };

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (saving || failedSave || externalUpdateAvailable) return;
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      if (dirtyRef.current && !savingRef.current) {
        void saveRef.current();
      }
    }, 800);
  }, [color, dirty, editor, externalUpdateAvailable, failedSave, linkedPaperIds, markdownDraft, note, revision, saving, tagText, title, viewMode]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      flushPendingAutoSave();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingAutoSave();
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushPendingAutoSave();
    };
  }, [flushPendingAutoSave]);

  const refreshFromExternalUpdate = useCallback(() => {
    const incomingNote =
      note && isNoteRecord(externalUpdateNote, note.id)
        ? externalUpdateNote
        : externalNoteRef.current ?? note;
    if (!incomingNote) return;

    const incomingSnapshot = snapshotFromNote(incomingNote);
    const nextTitle = incomingNote.title ?? '';
    const nextTagText = incomingNote.tags.join(', ');
    const nextColor = incomingNote.color ?? '#fef3c7';

    setTitle(nextTitle);
    setTagText(nextTagText);
    setColor(nextColor);
    const nextMd = incomingNote.content || incomingNote.contentText || '';
    setMarkdownDraft(nextMd);
    savedMarkdownRef.current = nextMd;
    savedMetaRef.current = { title: nextTitle, tagText: nextTagText, color: nextColor };
    if (editor && !editor.isDestroyed) {
      editor.commands.setContent(incomingSnapshot.contentJson, { emitUpdate: false });
    }
    snapshotRef.current = incomingSnapshot;
    loadedNoteIdRef.current = incomingNote.id;
    appliedUpdatedAtRef.current = incomingNote.updatedAt ?? null;
    lastSavedSignatureRef.current = signature({
      title: nextTitle,
      tagText: nextTagText,
      color: nextColor,
      snapshot: incomingSnapshot,
    });
    pendingAnchorsRef.current.clear();
    externalNoteRef.current = null;
    clearNoteEditorDraft(editorSourceIdRef.current, incomingNote.id);
    setExternalUpdateState(false, incomingNote.id);
    onExternalUpdateApply?.(incomingNote);
    setRevision((value) => value + 1);
  }, [editor, externalUpdateNote, note, onExternalUpdateApply, setExternalUpdateState]);

  const handleEditorKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 's') {
      event.preventDefault();
      if (!dirty || saving) return;
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      void save();
    }
  }, [dirty, save, saving]);

  const openEditorContextMenu = useCallback((clientX: number, clientY: number) => {
    if (!editor || editor.isDestroyed) return false;

    const context = getEditorContextAtPoint(editor, clientX, clientY);
    if (!context) return false;

    setEditorContextMenu({
      x: clientX,
      y: clientY,
      ...context,
    });
    return true;
  }, [editor]);

  const handleEditorContextMenu = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (!editor || editor.isDestroyed) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const editorBody = event.currentTarget;
    if (!editorBody.contains(target)) return;
    if (target.closest('input, textarea, select')) {
      setEditorContextMenu(null);
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    openEditorContextMenu(event.clientX, event.clientY);
  }, [editor, openEditorContextMenu]);

  useEffect(() => {
    const editorBody = editorBodyRef.current;
    if (!editorBody || !editor || editor.isDestroyed) return undefined;

    const handleNativeContextMenu = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;
      if (!editorBody.contains(target)) return;
      if (target.closest('input, textarea, select')) {
        setEditorContextMenu(null);
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      openEditorContextMenu(event.clientX, event.clientY);
    };

    editorBody.addEventListener('contextmenu', handleNativeContextMenu, true);

    return () => {
      editorBody.removeEventListener('contextmenu', handleNativeContextMenu, true);
    };
  }, [editor, openEditorContextMenu]);

  if (!note) {
    return (
      <div className="flex h-full min-h-[280px] flex-col items-center justify-center bg-[var(--pq-surface-1)] px-6 text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-[var(--pq-radius-lg)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]">
          <FileText className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div className="mt-4 text-pq-md font-semibold text-[var(--pq-text)]">
          尚未选择笔记
        </div>
        <p className="mt-1.5 max-w-xs text-pq-sm leading-5 text-[var(--pq-text-muted)]">
          从左侧目录选择一篇笔记，或点击左上角 + 按钮开始记录你的阅读灵感与论文摘录。
        </p>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--pq-surface-1)]',
        compact ? 'pq-note-editor-compact' : '',
      )}
      onKeyDownCapture={(event) => {
        // ProseMirror handles Enter before bubbling through atomic inline nodes.
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const link = (event.target as Element).closest('[data-type="noteAnchorLink"]');
        const id = link?.getAttribute('data-note-anchor-id');
        if (!id) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) jumpToAnchorId(id);
      }}
      onKeyDown={handleEditorKeyDown}
    >
      <div className={cn('border-b border-[var(--pq-border)]', compact ? 'px-3 py-2.5' : 'px-4 py-3')}>
        <div className={cn('flex min-w-0 items-center', compact ? 'flex-wrap gap-x-2 gap-y-1.5' : 'gap-2.5')}>
          {note.type === 'ai-chat' ? (
            <span title="LLM 生成" className="shrink-0 text-[var(--pq-accent)]">
              <Sparkles className="h-4 w-4" strokeWidth={1.9} />
            </span>
          ) : null}
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={TEXT.untitled}
            title={title}
            aria-label={l('笔记标题', 'Note title')}
            className={cn(
              'min-w-0 flex-1 bg-transparent font-semibold leading-tight text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]',
              compact ? 'text-base' : 'text-xl',
            )}
          />

          <div className={cn('flex shrink-0 items-center gap-1.5 text-xs text-[var(--pq-text-faint)]', compact && 'w-full flex-wrap')}>
            <div className="mr-auto inline-flex items-center rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-0.5">
              {([
                { id: 'rich' as const, label: l('文档', 'Document') },
                { id: 'md-edit' as const, label: l('源码', 'Source') },
              ]).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    if (mode.id === viewMode) return;
                    if (viewMode === 'rich' && mode.id === 'md-edit') {
                      const exported = getEditorMarkdownSafe(editor);
                      setMarkdownDraft(exported || note.content || note.contentText || '');
                      savedMarkdownRef.current = exported || note.content || note.contentText || '';
                    } else if (viewMode !== 'rich' && mode.id === 'rich' && editor && !editor.isDestroyed &&
                      markdownDraft !== getEditorMarkdownSafe(editor)) {
                      try {
                        const source = normalizeMarkdownMath(markdownDraft);
                        const parsed = editor.markdown?.parse(source);
                        const anchors = mergeAnchors(note.anchors, pendingAnchorsRef.current.values());
                        if (parsed) editor.commands.setContent(restoreNoteReferences(parsed, anchors));
                        else editor.commands.setContent(source, { contentType: 'markdown' });
                      } catch {
                        editor.commands.setContent(noteContentToTiptap({ ...note, content: markdownDraft, contentJson: null }));
                      }
                      snapshotRef.current = snapshotFromEditor(editor);
                      setRevision((value) => value + 1);
                    }
                    setViewMode(mode.id);
                  }}
                  className={cn(
                    'rounded-[var(--pq-radius-sm)] px-2 py-0.5 text-pq-xs font-medium transition-colors',
                    viewMode === mode.id
                      ? 'bg-[var(--pq-surface-1)] text-[var(--pq-accent)]'
                      : 'text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]',
                  )}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            {externalUpdateAvailable ? (
              <span className="inline-flex items-center gap-1.5 text-[var(--pq-accent)]">
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {TEXT.externalUpdate}
              </span>
            ) : null}
            <span role="status" className={cn('whitespace-nowrap', failedSave && 'text-[var(--pq-error)]')}>
              {saving ? TEXT.saving : failedSave ? TEXT.failed : dirty ? TEXT.dirty : TEXT.saved}
            </span>

            <div ref={paperLinkRef} className="relative">
              <button
                type="button"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setPaperLinkAnchor({ x: Math.max(8, rect.right - 288), y: rect.bottom + 6 });
                  setTagEditorOpen(false);
                  setPaperLinkOpen((open) => !open);
                }}
                className={cn(
                  'pq-icon-button relative h-8 w-8 border',
                  linkedPaperIds.length > 0
                    ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-bg)] text-[var(--pq-accent)]'
                    : 'border-[var(--pq-border)] bg-[var(--pq-bg-secondary)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                )}
                title="关联文献"
                aria-label="关联文献"
              >
                <Link2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                {linkedPaperIds.length > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--pq-accent-button-bg)] px-1 text-pq-xs font-semibold tabular-nums leading-none text-[var(--pq-accent-button-text)]">
                    {linkedPaperIds.length > 9 ? '9+' : linkedPaperIds.length}
                  </span>
                ) : null}
              </button>

              {paperLinkOpen ? (
                <FloatingMenuSurface
                  x={paperLinkAnchor.x}
                  y={paperLinkAnchor.y}
                  onClose={() => setPaperLinkOpen(false)}
                  className="pq-popover-in w-72 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-2.5 shadow-[var(--pq-shadow-popover)]"
                >
                  <div className="mb-1.5 text-pq-xs font-medium text-[var(--pq-text-muted)]">关联文献</div>
                  <input
                    autoFocus
                    value={paperLinkQuery}
                    onChange={(event) => setPaperLinkQuery(event.target.value)}
                    placeholder="搜索标题..."
                    className="pq-input mb-2 h-7 w-full px-2 text-pq-sm"
                  />
                  <div className="max-h-48 space-y-0.5 overflow-y-auto">
                    {papers
                      .filter((p) => {
                        const q = paperLinkQuery.trim().toLowerCase();
                        return !q || p.title.toLowerCase().includes(q) || (p.translatedTitle ?? '').toLowerCase().includes(q);
                      })
                      .slice(0, 24)
                      .map((p) => {
                        const linked = linkedPaperIds.includes(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => void toggleLinkedPaper(p.id)}
                            className={cn(
                              'flex w-full items-center gap-2 rounded-[var(--pq-radius-sm)] px-2 py-1.5 text-left text-pq-sm transition-colors',
                              linked
                                ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                                : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
                            )}
                          >
                            <span className="min-w-0 flex-1 truncate">{p.title}</span>
                            {linked ? <span className="shrink-0 text-pq-xs">已关联</span> : null}
                          </button>
                        );
                      })}
                  </div>
                </FloatingMenuSurface>
              ) : null}
            </div>

            <div ref={tagEditorRef} className="relative">
              <button
                type="button"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  setTagEditorAnchor({ x: Math.max(8, rect.right - 320), y: rect.bottom + 6 });
                  setPaperLinkOpen(false);
                  setTagEditorOpen((value) => !value);
                }}
                className={cn(
                  'pq-icon-button relative h-8 w-8 border',
                  currentTags.length > 0
                    ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-bg)] text-[var(--pq-accent)]'
                    : 'border-[var(--pq-border)] bg-[var(--pq-bg-secondary)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                )}
                aria-expanded={tagEditorOpen}
                aria-label={TEXT.tagsPlaceholder}
                title={currentTags.length > 0 ? currentTags.map((item) => `#${item}`).join(' ') : TEXT.tagsPlaceholder}
              >
                <Tag className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                {currentTags.length > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--pq-accent-button-bg)] px-1 text-pq-xs font-semibold tabular-nums leading-none text-[var(--pq-accent-button-text)]">
                    {currentTags.length > 9 ? '9+' : currentTags.length}
                  </span>
                ) : null}
              </button>

              {tagEditorOpen ? (
                <FloatingMenuSurface
                  x={tagEditorAnchor.x}
                  y={tagEditorAnchor.y}
                  onClose={() => setTagEditorOpen(false)}
                  className="pq-card pq-popover-in w-[min(320px,calc(100vw-24px))] p-3 shadow-[var(--pq-shadow-popover)]"
                >
                  <label className="block">
                    <span className="mb-1.5 block text-pq-sm font-medium text-[var(--pq-text-muted)]">
                      Tags
                    </span>
                    <input
                      value={tagText}
                      onChange={(event) => setTagText(event.target.value)}
                      placeholder="tag1, tag2"
                      autoFocus
                      className="pq-input h-8 w-full px-3 text-xs"
                    />
                  </label>

                  {currentTags.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {currentTags.map((item) => (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setTagText(currentTags.filter((tag) => tag !== item).join(', '))}
                          className="rounded-full bg-[var(--pq-accent-bg)] px-2 py-1 text-pq-xs font-medium text-[var(--pq-accent)] transition hover:bg-[var(--pq-active)]"
                          title="移除此标签"
                        >
                          #{item}
                        </button>
                      ))}
                    </div>
                  ) : null}

                  {tags.length > 0 ? (
                    <div className="mt-3 border-t border-[var(--pq-border-subtle)] pt-2">
                      <div className="mb-1.5 text-pq-xs text-[var(--pq-text-faint)]">常用标签</div>
                      <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                        {tags.slice(0, 12).map((item) => {
                          const active = currentTags.includes(item.tag);

                          return (
                            <button
                              key={item.tag}
                              type="button"
                              onClick={() => {
                                if (active) return;
                                setTagText([...currentTags, item.tag].join(', '));
                              }}
                              disabled={active}
                              className={cn(
                                'rounded-full border px-2 py-1 text-pq-xs transition disabled:opacity-60',
                                active
                                  ? 'border-[var(--pq-accent-bg)] bg-[var(--pq-accent-bg)] text-[var(--pq-accent)]'
                                  : 'border-[var(--pq-border)] bg-[var(--pq-bg-secondary)] text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
                              )}
                            >
                              #{item.tag}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </FloatingMenuSurface>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {externalUpdateAvailable ? (
        <div className="flex items-start gap-3 border-b border-[var(--pq-border)] bg-[var(--pq-accent-bg)] px-4 py-2.5 text-xs text-[var(--pq-text)]">
          <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.8} />
          <div className="min-w-0 flex-1">
            <div className="font-medium text-[var(--pq-text)]">{TEXT.externalUpdate}</div>
            <div className="mt-0.5 leading-5 text-[var(--pq-text-muted)]">
              {dirty ? TEXT.externalUpdateDirtyDescription : TEXT.externalUpdateDescription}
            </div>
          </div>
          <button
            type="button"
            onClick={refreshFromExternalUpdate}
            className="pq-button h-7 shrink-0 px-2.5 text-xs"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.8} />
            {TEXT.refresh}
          </button>
        </div>
      ) : null}

      {viewMode === 'rich' ? (
        <>
          <NoteEditorToolbar editor={editor} compact={compact} />

          <div
            ref={editorBodyRef}
            className="pq-note-editor-body min-h-0 flex-1 overflow-y-auto"
            onContextMenu={handleEditorContextMenu}
            onScroll={() => setEditorContextMenu(null)}
          >
            <EditorContent editor={editor} className={cn('pq-tiptap-editor', compact ? 'is-compact' : '')} />
            <NoteBlockControls editor={editor} compact={compact} />
          </div>

          {editorContextMenu ? (
            <NotesContextMenu
              x={editorContextMenu.x}
              y={editorContextMenu.y}
              title={getBlockLabelFromNode(editorContextMenu.block.node)}
              entries={editorContextMenuEntries}
              onClose={() => setEditorContextMenu(null)}
              width={244}
            />
          ) : null}

          {mathEditTarget && editor && !editor.isDestroyed ? (
            <MathEditPopover
              target={mathEditTarget}
              onClose={() => setMathEditTarget(null)}
              onSave={(nextLatex) => {
                if (mathEditTarget.kind === 'block') {
                  editor.commands.updateBlockMath({ pos: mathEditTarget.pos, latex: nextLatex });
                } else {
                  editor.commands.updateInlineMath({ pos: mathEditTarget.pos, latex: nextLatex });
                }
                setMathEditTarget(null);
                editor.commands.focus();
              }}
              onDelete={() => {
                if (mathEditTarget.kind === 'block') {
                  editor.commands.deleteBlockMath({ pos: mathEditTarget.pos });
                } else {
                  editor.commands.deleteInlineMath({ pos: mathEditTarget.pos });
                }
                setMathEditTarget(null);
                editor.commands.focus();
              }}
            />
          ) : null}
        </>
      ) : (
        <textarea
          ref={mdTextareaRef}
          value={markdownDraft}
          onChange={(event) => setMarkdownDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Tab') {
              event.preventDefault();
              const target = event.currentTarget;
              const start = target.selectionStart;
              const end = target.selectionEnd;
              const next = `${markdownDraft.slice(0, start)}  ${markdownDraft.slice(end)}`;
              setMarkdownDraft(next);
              window.requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 2;
              });
            }
          }}
          placeholder="支持 Markdown 与 LaTeX 公式：$E=mc^2$、$$...$$、\begin{align}...\end{align}"
          className="h-full min-h-0 w-full flex-1 resize-none border-0 bg-transparent px-4 py-3 font-mono text-pq-base leading-[1.7] text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
        />
      )}

      <div className="flex items-center justify-between gap-3 border-t border-[var(--pq-border)] px-3 py-2 text-xs text-[var(--pq-text-faint)]">
        <span className="tabular-nums">
          {countMarkdownWords(viewMode === 'rich' ? snapshotRef.current.contentText : markdownDraft)} {l('字', 'words')}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void save()}
            disabled={!dirty || saving}
            className="pq-button-primary h-8 px-3 text-xs disabled:opacity-50"
            title="Ctrl / Cmd + S"
          >
            <Save className="h-3.5 w-3.5" strokeWidth={1.8} />
            {saving ? TEXT.saving : failedSave ? TEXT.retry : TEXT.save}
          </button>
        </div>
      </div>
    </div>
  );
}
