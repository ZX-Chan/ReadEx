import { Fold, navigateBranch, useDragExpand } from '../../components/Fold';
import { countFolderItems } from '../../utils/folderTree';
import { SideDrawer } from '../../components/SideDrawer';
import { useClosingPanel } from '../../hooks/usePanelMotion';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  NotebookText,
  PanelLeft,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  FOCUS_NOTES_SEARCH_EVENT,
  NOTE_CHANGED_EVENT,
  consumePendingOpenNote,
  OPEN_NOTE_EVENT,
  emitJumpToNoteAnchor,
  emitOpenLibraryPaper,
  type NoteChangedEventDetail,
  type OpenNoteEventDetail,
} from '../../app/appEvents';
import { listLibraryPapers } from '../../services/library';
import { getNote, listNoteFolders, restoreNote, saveNoteFolders } from '../../services/notes';
import { useContainerWidth } from '../../hooks/useContainerWidth';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useNotesStore } from '../../stores/useNotesStore';
import { useTabsStore, type NoteTab } from '../../stores/useTabsStore';
import type { LiteraturePaper } from '../../types/library';
import type { Note, NoteAnchor } from '../../types/notes';
import { cn } from '../../utils/cn';
import LibraryConfirmDialog from '../literature/components/LibraryConfirmDialog';
import { NoteEditor, NotePreview } from './NoteEditor';
import {
  copyTextToClipboard,
  NotesContextMenu,
  shouldUseNativeTextContextMenu,
  type NotesContextMenuEntry,
} from './NotesContextMenu';
import { extractNoteOutline } from './notesTiptap';

const NOTE_FOLDERS_STORAGE_KEY = 'paperquay:note-folders:v1';
const UNCATEGORIZED_FOLDER_ID = '__uncategorized__';
const NOTE_DRAG_MIME = 'application/x-paperquay-note-id';
const NOTES_WORKSPACE_EDITOR_SOURCE_ID = 'paperquay:notes-workspace-editor';

interface NoteFolder {
  id: string;
  name: string;
  parentId: string | null;
}

type FolderEditDraft =
  | { kind: 'create'; parentId: string | null; value: string }
  | { kind: 'rename'; folderId: string; value: string };

function createNoteFolderId() {
  return `note-folder-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function cleanFolderName(value: string) {
  return value.replace(/\s+/g, ' ').trim().slice(0, 48);
}

function normalizeNoteFolders(value: unknown): NoteFolder[] {
  if (!Array.isArray(value)) return [];

  const folders = value
    .map((item): NoteFolder | null => {
      if (!item || typeof item !== 'object') return null;
      const draft = item as Partial<NoteFolder>;
      const id = typeof draft.id === 'string' ? draft.id.trim() : '';
      const name = typeof draft.name === 'string' ? cleanFolderName(draft.name) : '';

      if (!id || !name) return null;

      return {
        id,
        name,
        parentId: typeof draft.parentId === 'string' && draft.parentId.trim() ? draft.parentId.trim() : null,
      };
    })
    .filter((item): item is NoteFolder => Boolean(item));

  const ids = new Set(folders.map((folder) => folder.id));
  return folders.map((folder) => ({
    ...folder,
    parentId: folder.parentId && folder.parentId !== folder.id && ids.has(folder.parentId)
      ? folder.parentId
      : null,
  }));
}

function loadNoteFolders() {
  if (typeof window === 'undefined') return [];

  try {
    return normalizeNoteFolders(JSON.parse(window.localStorage.getItem(NOTE_FOLDERS_STORAGE_KEY) || '[]'));
  } catch {
    return [];
  }
}

function getFolderDescendantIds(folderId: string, folders: NoteFolder[]) {
  const result: string[] = [];
  const stack = folders.filter((folder) => folder.parentId === folderId).map((folder) => folder.id);

  while (stack.length > 0) {
    const id = stack.pop();
    if (!id || result.includes(id)) continue;
    result.push(id);
    stack.push(...folders.filter((folder) => folder.parentId === id).map((folder) => folder.id));
  }

  return result;
}

function getFolderPath(folder: NoteFolder, folders: NoteFolder[]) {
  const byId = new Map(folders.map((item) => [item.id, item]));
  const names = [folder.name];
  let parentId = folder.parentId;

  const seen = new Set([folder.id]);
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) break;
    names.unshift(parent.name);
    parentId = parent.parentId;
  }

  return names.join(' / ');
}

function compareTreeNotes(left: Note, right: Note) {
  if (Boolean(left.isPinned) !== Boolean(right.isPinned)) {
    return left.isPinned ? -1 : 1;
  }

  if (left.updatedAt !== right.updatedAt) {
    return right.updatedAt - left.updatedAt;
  }

  return (left.title || '未命名笔记').localeCompare(right.title || '未命名笔记', 'zh-Hans-CN');
}

function groupNotesByDirectFolder(notes: Note[], folders: NoteFolder[]) {
  const knownFolderIds = new Set(folders.map((folder) => folder.id));
  const result = new Map<string | null, Note[]>();

  result.set(null, []);
  for (const folder of folders) {
    result.set(folder.id, []);
  }

  for (const note of notes) {
    const folderId = note.folderId && knownFolderIds.has(note.folderId) ? note.folderId : null;
    const folderNotes = result.get(folderId) ?? [];
    folderNotes.push(note);
    result.set(folderId, folderNotes);
  }

  for (const folderNotes of result.values()) {
    folderNotes.sort(compareTreeNotes);
  }

  return result;
}

function isNoteEventRecord(value: unknown): value is Note {
  if (!value || typeof value !== 'object') return false;
  const note = value as Partial<Note>;
  return typeof note.id === 'string' && typeof note.updatedAt === 'number';
}

function buildFolderChildren(folders: NoteFolder[]) {
  const children = new Map<string | null, NoteFolder[]>();

  for (const folder of folders) {
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder);
    children.set(folder.parentId, siblings);
  }

  for (const siblings of children.values()) {
    siblings.sort((left, right) => left.name.localeCompare(right.name, 'zh-Hans-CN'));
  }

  return children;
}

interface FolderInlineEditorProps {
  depth: number;
  value: string;
  placeholder: string;
  mode: 'create' | 'rename';
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}

function FolderInlineEditor({
  depth,
  value,
  placeholder,
  mode,
  onChange,
  onCommit,
  onCancel,
}: FolderInlineEditorProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div
      className="flex items-center gap-1 py-0.5"
      style={{ paddingLeft: `${Math.min(depth * 12, 36)}px` }}
    >
      <span className="h-6 w-5 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-accent-border-strong)] bg-[var(--pq-accent-bg)] px-1.5 py-1 shadow-[0_0_0_3px_var(--pq-accent-bg)]">
        {mode === 'create' ? (
          <FolderPlus className="h-3.5 w-3.5 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.8} />
        ) : (
          <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.8} />
        )}
        <input
          ref={inputRef}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onCommit();
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              onCancel();
            }
          }}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent text-xs font-medium text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
        />
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onCommit}
          className="pq-icon-button h-5 w-5 rounded"
          title="确认"
          aria-label="确认"
        >
          <Check className="h-3 w-3" strokeWidth={2} />
        </button>
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={onCancel}
          className="pq-icon-button h-5 w-5 rounded"
          title="取消"
          aria-label="取消"
        >
          <X className="h-3 w-3" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}

interface FolderNoteTreeItemProps {
  note: Note;
  depth: number;
  active: boolean;
  dragging: boolean;
  onSelect: (noteId: string, keepDirectory?: boolean) => void;
  onOpen: (noteId: string) => void;
  onDragStart: (event: DragEvent<HTMLElement>, note: Note) => void;
  onDragEnd: () => void;
  onContextMenu: (event: MouseEvent, note: Note) => void;
}

function FolderNoteTreeItem({
  note,
  depth,
  active,
  dragging,
  onSelect,
  onOpen,
  onDragStart,
  onDragEnd,
  onContextMenu,
}: FolderNoteTreeItemProps) {
  return (
    <article
      data-branch
      draggable
      aria-grabbed={dragging}
      className={cn('group relative py-0.5 transition-opacity', dragging ? 'opacity-45' : '')}
      style={{ paddingLeft: `${Math.min(depth * 12 + 25, 72)}px` }}
      onDragStart={(event) => onDragStart(event, note)}
      onDragEnd={onDragEnd}
      onContextMenu={(event) => onContextMenu(event, note)}
    >
      <button
        type="button"
        data-branch-label
        data-directory-note={note.id}
        aria-current={active ? 'true' : undefined}
        title={note.title}
        onClick={() => onSelect(note.id)}
        onDoubleClick={() => onOpen(note.id)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            if (!event.repeat) onOpen(note.id);
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const rows = Array.from(event.currentTarget.closest('[data-note-directory]')
              ?.querySelectorAll<HTMLButtonElement>('[data-directory-note]') ?? []).filter(row => !row.closest('[inert]'));
            const next = rows[rows.indexOf(event.currentTarget) + (event.key === 'ArrowUp' ? -1 : 1)];
            if (next?.dataset.directoryNote) {
              next.focus({ preventScroll: true });
              next.scrollIntoView({ block: 'nearest' });
              onSelect(next.dataset.directoryNote, true);
            }
          }
        }}
        className={cn(
          'relative flex w-full min-w-0 items-center gap-2 rounded-[var(--pq-radius-sm)] px-2 py-1.5 text-left text-xs transition',
          active
            ? 'bg-[var(--pq-accent-bg)] text-[var(--pq-text)]'
            : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
        )}
      >
        {active ? <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-[var(--pq-accent)]" /> : null}
        <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
        <span className="min-w-0 flex-1 truncate font-medium">
          {note.title || '未命名笔记'}
        </span>
        {note.type === 'ai-chat' ? (
          <span title="LLM 生成" className="shrink-0 text-[var(--pq-accent)]">
            <Sparkles className="h-3 w-3" strokeWidth={2} />
          </span>
        ) : null}
      </button>
    </article>
  );
}

interface FolderTreeItemProps {
  folder: NoteFolder;
  depth: number;
  childrenByParent: Map<string | null, NoteFolder[]>;
  notesByFolder: Map<string | null, Note[]>;
  activeFolderId: string | null;
  activeNoteId: string | null;
  expandedFolderIds: Set<string>;
  noteCounts: Map<string, number>;
  draggingNoteId: string | null;
  dragOverFolderId: string | null;
  folderEditDraft: FolderEditDraft | null;
  onSelect: (folderId: string) => void;
  onToggle: (folderId: string) => void;
  onNoteSelect: (noteId: string, keepDirectory?: boolean) => void;
  onNoteOpen: (noteId: string) => void;
  onNoteDragStart: (event: DragEvent<HTMLElement>, note: Note) => void;
  onNoteDragEnd: () => void;
  onNoteContextMenu: (event: MouseEvent, note: Note) => void;
  onFolderDragOver: (event: DragEvent<HTMLElement>, folder: NoteFolder) => void;
  onFolderDragLeave: (event: DragEvent<HTMLElement>, folder: NoteFolder) => void;
  onFolderDrop: (event: DragEvent<HTMLElement>, folder: NoteFolder) => void;
  onFolderEditChange: (value: string) => void;
  onFolderEditCommit: () => void;
  onFolderEditCancel: () => void;
  onContextMenu: (event: MouseEvent, folder: NoteFolder) => void;
}

function FolderTreeItem({
  folder,
  depth,
  childrenByParent,
  notesByFolder,
  activeFolderId,
  activeNoteId,
  expandedFolderIds,
  noteCounts,
  draggingNoteId,
  dragOverFolderId,
  folderEditDraft,
  onSelect,
  onToggle,
  onNoteSelect,
  onNoteOpen,
  onNoteDragStart,
  onNoteDragEnd,
  onNoteContextMenu,
  onFolderDragOver,
  onFolderDragLeave,
  onFolderDrop,
  onFolderEditChange,
  onFolderEditCommit,
  onFolderEditCancel,
  onContextMenu,
}: FolderTreeItemProps) {
  const l = useLocaleText();
  const children = childrenByParent.get(folder.id) ?? [];
  const directNotes = notesByFolder.get(folder.id) ?? [];
  const expanded = expandedFolderIds.has(folder.id);
  const active = activeFolderId === folder.id;
  const dragTarget = dragOverFolderId === folder.id;
  const renaming = folderEditDraft?.kind === 'rename' && folderEditDraft.folderId === folder.id;
  const creatingChild = folderEditDraft?.kind === 'create' && folderEditDraft.parentId === folder.id;
  const expandable = children.length > 0 || directNotes.length > 0 || creatingChild;

  return (
    <div data-branch>
      {renaming ? (
        <FolderInlineEditor
          depth={depth}
          value={folderEditDraft.value}
          placeholder="分类名称"
          mode="rename"
          onChange={onFolderEditChange}
          onCommit={onFolderEditCommit}
          onCancel={onFolderEditCancel}
        />
      ) : (
        <div
          className="group flex items-center gap-1"
          style={{ paddingLeft: `${Math.min(depth * 12, 36)}px` }}
          onContextMenu={(event) => onContextMenu(event, folder)}
        >
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              if (expandable) onToggle(folder.id);
            }}
            className={cn(
              'flex h-6 w-5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition',
              expandable ? 'hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]' : 'opacity-0',
            )}
            data-branch-toggle
            aria-expanded={expandable ? expanded : undefined}
            aria-label={(expanded ? l('收起', 'Collapse') : l('展开', 'Expand')) + ' ' + folder.name}
            disabled={!expandable}
          >
            <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>

          <button
            type="button"
            data-branch-label
            aria-expanded={expandable ? expanded : undefined}
            onClick={() => onSelect(folder.id)}
            onDragOver={(event) => onFolderDragOver(event, folder)}
            onDragLeave={(event) => onFolderDragLeave(event, folder)}
            onDrop={(event) => onFolderDrop(event, folder)}
            className={cn(
              'flex min-w-0 flex-1 items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] border border-transparent px-2 py-1.5 text-xs transition',
              dragTarget
                ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-bg)] text-[var(--pq-text)]'
                : '',
              active
                ? 'bg-[var(--pq-accent-bg)] text-[var(--pq-text)]'
                : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
            )}
          >
            <span className="inline-flex min-w-0 items-center gap-2">
              {expanded ? (
                <FolderOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              ) : (
                <Folder className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              )}
              <span className="truncate">{folder.name}</span>
            </span>
            <span className="shrink-0 text-pq-xs text-[var(--pq-text-faint)]">
              {noteCounts.get(folder.id) ?? 0}
            </span>
          </button>
        </div>
      )}

      {expandable && <Fold open={expanded || creatingChild}>{() => (
        <div className="pt-0.5 space-y-0.5">
          {creatingChild ? (
            <FolderInlineEditor
              depth={depth + 1}
              value={folderEditDraft.value}
              placeholder="子分类名称"
              mode="create"
              onChange={onFolderEditChange}
              onCommit={onFolderEditCommit}
              onCancel={onFolderEditCancel}
            />
          ) : null}
          {directNotes.map((note) => (
            <FolderNoteTreeItem
              key={note.id}
              note={note}
              depth={depth + 1}
              active={note.id === activeNoteId}
              dragging={draggingNoteId === note.id}
              onSelect={onNoteSelect}
              onOpen={onNoteOpen}
              onDragStart={onNoteDragStart}
              onDragEnd={onNoteDragEnd}
              onContextMenu={onNoteContextMenu}
            />
          ))}
          {children.map((child) => (
            <FolderTreeItem
              key={child.id}
              folder={child}
              depth={depth + 1}
              childrenByParent={childrenByParent}
              notesByFolder={notesByFolder}
              activeFolderId={activeFolderId}
              activeNoteId={activeNoteId}
              expandedFolderIds={expandedFolderIds}
              noteCounts={noteCounts}
              draggingNoteId={draggingNoteId}
              dragOverFolderId={dragOverFolderId}
              folderEditDraft={folderEditDraft}
              onSelect={onSelect}
              onToggle={onToggle}
              onNoteSelect={onNoteSelect}
              onNoteOpen={onNoteOpen}
              onNoteDragStart={onNoteDragStart}
              onNoteDragEnd={onNoteDragEnd}
              onNoteContextMenu={onNoteContextMenu}
              onFolderDragOver={onFolderDragOver}
              onFolderDragLeave={onFolderDragLeave}
              onFolderDrop={onFolderDrop}
              onFolderEditChange={onFolderEditChange}
              onFolderEditCommit={onFolderEditCommit}
              onFolderEditCancel={onFolderEditCancel}
              onContextMenu={onContextMenu}
            />
          ))}
        </div>
      )}</Fold>}
    </div>
  );
}

type WorkspaceContextMenu =
  | { kind: 'surface'; x: number; y: number }
  | { kind: 'note'; x: number; y: number; note: Note }
  | { kind: 'folder'; x: number; y: number; folder: NoteFolder };

function notePlainText(note: Note) {
  return note.contentText || note.content || note.excerpt || '';
}

function createNoteAnchorJumpRequestId() {
  return `note-anchor-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function resolveNoteAnchorTargetPaperId(note: Note, anchor: NoteAnchor) {
  const rawTarget = (anchor.paperId || note.paperId || '').trim();

  if (!rawTarget) {
    return '';
  }

  if (
    rawTarget.startsWith('native-library:') ||
    rawTarget.startsWith('standalone:') ||
    rawTarget.startsWith('onboarding:')
  ) {
    return rawTarget;
  }

  return `native-library:${rawTarget}`;
}

function NotesRightPanel({
  note,
  liveOutline,
  onJumpToNoteAnchor,
  onOpenNote,
  onClose,
}: {
  note: Note | null;
  liveOutline?: Array<{ id: string; level: number; text: string }> | null;
  onJumpToNoteAnchor: (note: Note, anchor: NoteAnchor) => void;
  onOpenNote: (noteId: string) => void;
  onClose: () => void;
}) {
  const l = useLocaleText();
  const outline = useMemo(
    () => (liveOutline !== undefined && liveOutline !== null ? liveOutline : extractNoteOutline(note)),
    [liveOutline, note],
  );

  const jumpToHeading = (index: number, text: string) => {
    const headings = Array.from(
      document.querySelectorAll<HTMLElement>('.pq-tiptap-editor .ProseMirror h1, .pq-tiptap-editor .ProseMirror h2, .pq-tiptap-editor .ProseMirror h3, .pq-tiptap-editor .ProseMirror h4, .pq-tiptap-editor .ProseMirror h5, .pq-tiptap-editor .ProseMirror h6'),
    ).filter(heading => heading.getClientRects().length > 0);
    const target =
      headings[index] ??
      headings.find((el) => (el.textContent ?? '').trim() === text.trim());
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden border-l border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
      <section className="max-h-[58%] overflow-y-auto border-b border-[var(--pq-border)] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xs font-semibold text-[var(--pq-text-faint)]">
            {l('大纲', 'Outline')}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pq-icon-button h-7 w-7"
            title={l('隐藏大纲', 'Hide outline')}
            aria-label={l('隐藏大纲', 'Hide outline')}
          >
            <PanelRightClose className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </div>
        <div className="mt-3 space-y-0.5">
          {outline.length > 0 ? outline.map((item, idx) => (
            <button
              key={item.id}
              type="button"
              onClick={() => jumpToHeading(idx, item.text)}
              title={item.text}
              className="block w-full truncate rounded-[var(--pq-radius-sm)] bg-transparent px-2 py-1 text-left text-xs text-[var(--pq-text-muted)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-accent)]"
              style={{ paddingLeft: `${Math.min(26, 8 + (item.level - 1) * 10)}px` }}
            >
              {item.text}
            </button>
          )) : (
            <div className="px-2 py-1 text-xs text-[var(--pq-text-faint)]">
              {l('添加标题后会在这里显示', 'Add a heading to see it here')}
            </div>
          )}
        </div>
      </section>

      <section className="min-h-0 flex-1 overflow-y-auto p-4">
        {note && note.anchors.length > 0 && (
          <div className="mb-4 border-b border-[var(--pq-border)] pb-3">
            <h3 className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--pq-text-faint)]">
              {l('原文定位', 'PDF sources')} <span className="tabular-nums">{note.anchors.length}</span>
            </h3>
            {note.anchors.map(anchor => (
              <button
                key={anchor.id}
                type="button"
                data-note-source={anchor.id}
                title={[anchor.sourceTitle, anchor.excerpt].filter(Boolean).join('\n')}
                onClick={() => onJumpToNoteAnchor(note, anchor)}
                className="group flex w-full flex-col items-start gap-1 rounded-[var(--pq-radius-sm)] px-2 py-2 text-left text-xs hover:bg-[var(--pq-hover)]"
              >
                <span className="max-w-full truncate font-medium text-[var(--pq-accent)]">
                  {anchor.label || 'PDF'} <span aria-hidden>↗</span>
                </span>
                <span className="line-clamp-2 break-words leading-relaxed text-[var(--pq-text-muted)] group-hover:text-[var(--pq-text)]">
                  {anchor.excerpt || anchor.sourceTitle}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="text-xs font-semibold text-[var(--pq-text-faint)]">
          {l('反向链接', 'Backlinks')}
        </div>
        <div className="mt-3 space-y-2">
          {note?.backlinks?.length ? note.backlinks.map((backlink) => (
            <button
              key={`${backlink.sourceNoteId}-${backlink.targetNoteId}`}
              type="button"
              onClick={() => onOpenNote(backlink.sourceNoteId)}
              className="block w-full rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-3 py-2 text-left transition hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-bg-secondary)]"
            >
              <div className="truncate text-xs font-semibold text-[var(--pq-text)]">
                {backlink.sourceTitle}
              </div>
              {backlink.sourceExcerpt ? (
                <div className="mt-1 line-clamp-2 text-pq-xs leading-4 text-[var(--pq-text-muted)]">
                  {backlink.sourceExcerpt}
                </div>
              ) : null}
            </button>
          )) : (
            <div className="px-2 py-1 text-xs text-[var(--pq-text-faint)]">
              {l('暂无反向链接', 'No backlinks')}
            </div>
          )}
        </div>
      </section>
    </aside>
  );
}

export function NotesWorkspace() {
  const {
    notes,
    tags,
    activeNoteId,
    search,
    tag,
    loading,
    saving,
    error,
    setActiveNoteId,
    setSearch,
    setTag,
    loadNotes,
    refreshTags,
    createWorkspaceNote,
    updateWorkspaceNote,
    deleteWorkspaceNote,
  } = useNotesStore();
  const [papers, setPapers] = useState<LiteraturePaper[]>([]);
  const l = useLocaleText();
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onFocusNotesSearch = () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener(FOCUS_NOTES_SEARCH_EVENT, onFocusNotesSearch);
    return () => window.removeEventListener(FOCUS_NOTES_SEARCH_EVENT, onFocusNotesSearch);
  }, []);
  const containerWidth = useContainerWidth(workspaceRef, 1280);
  const isCompactNotes = containerWidth < 780;
  const isWideNotes = containerWidth >= 1140;
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<WorkspaceContextMenu | null>(null);
  const [folders, setFolders] = useState<NoteFolder[]>([]);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  // Notes and folders load separately. The first paint of either collection
  // must already have its default expansion state.
  const [expandedFolderIds, setExpandedFolderIds] = useState(() => new Set([UNCATEGORIZED_FOLDER_ID]));
  const hasAutoExpandedFoldersRef = useRef(false);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [folderEditDraft, setFolderEditDraft] = useState<FolderEditDraft | null>(null);
  const [pendingDeleteFolder, setPendingDeleteFolder] = useState<{ folder: NoteFolder; hasNotes: boolean } | null>(null);
  const [pendingDeleteNote, setPendingDeleteNote] = useState<Note | null>(null);
  const [undoBanner, setUndoBanner] = useState<{
    message: string;
    onUndo: () => Promise<void>;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const dismissUndoBanner = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoBanner(null);
  }, []);

  const showUndoBanner = useCallback((message: string, onUndo: () => Promise<void>) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoBanner({ message, onUndo });
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null;
      setUndoBanner(null);
    }, 7000);
  }, []);

  useEffect(() => () => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
  }, []);

  const persistFolders = useCallback((nextFolders: NoteFolder[]) => {
    setFolders(nextFolders);
    void saveNoteFolders(nextFolders.map((item, idx) => ({ ...item, sortOrder: idx })))
      .then((saved) => {
        setFolders(normalizeNoteFolders(saved));
      })
      .catch(() => {
        // Keep optimistic UI state; next refresh reconciles from SQLite
      });
  }, []);

  const reloadFoldersFromStore = useCallback(async () => {
    try {
      const allStored = await listNoteFolders({ includeDeleted: true });
      if (allStored.length > 0) {
        const activeStored = allStored.filter((folder) => folder.deletedAt == null);
        setFolders(normalizeNoteFolders(activeStored));
        return;
      }
      const legacy = loadNoteFolders();
      if (legacy.length > 0) {
        const migrated = await saveNoteFolders(legacy.map((item, idx) => ({ ...item, sortOrder: idx })));
        setFolders(normalizeNoteFolders(migrated));
        try {
          window.localStorage.removeItem(NOTE_FOLDERS_STORAGE_KEY);
        } catch {
          // ignore
        }
      } else {
        setFolders([]);
      }
    } catch {
      setFolders(loadNoteFolders());
    }
  }, []);
  const [liveOutline, setLiveOutline] = useState<Array<{ id: string; level: number; text: string }> | null>(null);
  const tabs = useTabsStore((state) => state.tabs);
  const activeTabId = useTabsStore((state) => state.activeTabId);
  const openNoteTab = useTabsStore((state) => state.openNoteTab);
  const updateNoteTabTitle = useTabsStore((state) => state.updateNoteTabTitle);
  const setNoteTabExternalUpdate = useTabsStore((state) => state.setNoteTabExternalUpdate);

  const activeNoteTab = useMemo(
    () =>
      tabs.find((tab): tab is NoteTab => tab.id === activeTabId && tab.type === 'note') ??
      null,
    [activeTabId, tabs],
  );

  // The directory can be filtered while an independently opened note is still
  // being edited. Never substitute the first search result for an open tab.
  const editedId = activeNoteTab?.noteId;
  const listed = notes.find(item => item.id === (editedId ?? activeNoteId));
  const [outsideList, setOutsideList] = useState<Note | null>(null);
  useEffect(() => {
    if (!editedId || listed) {
      // Keep the displayed note mounted while a changed filter removes its
      // row and the individual record is fetched.
      setOutsideList(editedId && listed ? listed : null);
      return;
    }
    let current = true;
    void getNote(editedId).then(item => {
      if (current) setOutsideList(item);
    }).catch(() => { if (current) setOutsideList(null); });
    return () => { current = false; };
  }, [editedId, listed, notes]);
  const activeNote = listed ?? (editedId
    ? outsideList?.id === editedId ? outsideList : null
    : notes[0] ?? null);
  useEffect(() => { setLiveOutline(null); }, [editedId]);
  const childrenByParent = useMemo(() => buildFolderChildren(folders), [folders]);
  const notesByFolder = useMemo(() => groupNotesByDirectFolder(notes, folders), [folders, notes]);
  const uncategorizedCount = notesByFolder.get(null)?.length ?? 0;
  const folderNoteCounts = useMemo(() => countFolderItems(folders, notesByFolder), [folders, notesByFolder]);
  const creatingRootFolder = folderEditDraft?.kind === 'create' && folderEditDraft.parentId === null;

  useLayoutEffect(() => {
    if (!folders.length || hasAutoExpandedFoldersRef.current) return;
    hasAutoExpandedFoldersRef.current = true;
    setExpandedFolderIds(current => {
      const next = new Set(current);
      for (const folder of folders) {
        if (!folder.parentId) next.add(folder.id);
      }
      return next;
    });
  }, [folders]);

  // A search reveals matching paths without changing the normal directory.
  // A manual collapse wins until the filter changes, even while results load.
  const query = search.trim();
  const filtering = Boolean(query || tag);
  const [filterFolds, setFilterFolds] = useState(() => new Map<string, boolean>());
  useLayoutEffect(() => {
    setFilterFolds(current => current.size ? new Map() : current);
  }, [query, tag]);
  const effectiveExpandedFolderIds = useMemo(() => {
    if (!filtering) return expandedFolderIds;
    const next = new Set(expandedFolderIds);
    if (uncategorizedCount) next.add(UNCATEGORIZED_FOLDER_ID);
    for (const id of folderNoteCounts.keys()) next.add(id);
    for (const [id, open] of filterFolds) {
      if (open) next.add(id);
      else next.delete(id);
    }
    return next;
  }, [expandedFolderIds, folderNoteCounts, filtering, filterFolds, uncategorizedCount]);

  const uncategorizedExpanded = effectiveExpandedFolderIds.has(UNCATEGORIZED_FOLDER_ID);

  useEffect(() => {
    void reloadFoldersFromStore();
  }, [reloadFoldersFromStore]);

  useEffect(() => {
    if (!activeFolderId || activeFolderId === UNCATEGORIZED_FOLDER_ID) return;
    if (!folders.some((folder) => folder.id === activeFolderId)) {
      setActiveFolderId(null);
    }
  }, [activeFolderId, folders]);

  const openNote = useCallback(
    (noteId: string) => {
      const note = notes.find((item) => item.id === noteId);
      setActiveNoteId(noteId);
      setLeftDrawerOpen(false);
      setRightDrawerOpen(false);
      openNoteTab(noteId, note?.title || '未命名笔记');
    },
    [notes, openNoteTab, setActiveNoteId],
  );

  const previewNote = (noteId: string, keepDirectory = false) => {
    setActiveNoteId(noteId);
    if (isCompactNotes && !keepDirectory) setLeftDrawerOpen(false);
  };

  const setFolderOpen = useCallback((id: string, open: boolean) => {
    if (filtering) {
      setFilterFolds(current => new Map(current).set(id, open));
      return;
    }
    setExpandedFolderIds(current => {
      if (current.has(id) === open) return current;
      const next = new Set(current);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  }, [filtering]);

  const toggleFolder = (id: string) => setFolderOpen(id, !effectiveExpandedFolderIds.has(id));
  const expandFolder = useCallback((id: string) => setFolderOpen(id, true), [setFolderOpen]);
  useDragExpand(draggingNoteId && dragOverFolderId && !effectiveExpandedFolderIds.has(dragOverFolderId)
    && childrenByParent.has(dragOverFolderId) ? dragOverFolderId : null, expandFolder);

  const selectFolder = useCallback((folderId: string | null) => {
    setActiveFolderId(folderId);
    if (folderId) expandFolder(folderId);
    setTag(null);
  }, [expandFolder, setTag]);

  const startCreateFolder = useCallback((parentId: string | null = null) => {
    setFolderEditDraft({ kind: 'create', parentId, value: '' });
    if (parentId) expandFolder(parentId);
  }, [expandFolder]);

  const startRenameFolder = useCallback((folder: NoteFolder) => {
    setFolderEditDraft({ kind: 'rename', folderId: folder.id, value: folder.name });
  }, []);

  const updateFolderEditValue = useCallback((value: string) => {
    setFolderEditDraft((current) => current ? { ...current, value } : current);
  }, []);

  const cancelFolderEdit = useCallback(() => {
    setFolderEditDraft(null);
  }, []);

  const commitFolderEdit = useCallback(() => {
    if (!folderEditDraft) return;

    const name = cleanFolderName(folderEditDraft.value);
    if (!name) {
      setFolderEditDraft(null);
      return;
    }

    if (folderEditDraft.kind === 'create') {
      const id = createNoteFolderId();
      const parentId = folderEditDraft.parentId;
      persistFolders([...folders, { id, name, parentId }]);
      setActiveFolderId(id);
      setTag(null);
      if (parentId) expandFolder(parentId);
    } else {
      persistFolders(
        folders.map((item) => (item.id === folderEditDraft.folderId ? { ...item, name } : item)),
      );
    }

    setFolderEditDraft(null);
  }, [folderEditDraft, folders, persistFolders, setTag, expandFolder]);

  const deleteFolder = useCallback((folder: NoteFolder) => {
    const removedIds = new Set([folder.id, ...getFolderDescendantIds(folder.id, folders)]);
    const hasNotes = notes.some((note) => note.folderId && removedIds.has(note.folderId));
    setPendingDeleteFolder({ folder, hasNotes });
  }, [folders, notes]);

  const confirmDeleteFolder = useCallback(() => {
    if (!pendingDeleteFolder) return;
    const { folder } = pendingDeleteFolder;
    setPendingDeleteFolder(null);
    const removedIds = new Set([folder.id, ...getFolderDescendantIds(folder.id, folders)]);

    persistFolders(folders.filter((item) => !removedIds.has(item.id)));
    setExpandedFolderIds((current) => {
      const next = new Set(current);
      for (const id of removedIds) next.delete(id);
      return next;
    });
    if (activeFolderId && removedIds.has(activeFolderId)) {
      setActiveFolderId(null);
    }
    setFolderEditDraft((current) => {
      if (!current) return current;
      if (current.kind === 'rename' && removedIds.has(current.folderId)) return null;
      if (current.kind === 'create' && current.parentId && removedIds.has(current.parentId)) return null;
      return current;
    });

    const affectedNotes = notes.filter((note) => note.folderId && removedIds.has(note.folderId));
    if (affectedNotes.length > 0) {
      void Promise.allSettled(affectedNotes.map(note => updateWorkspaceNote(note.id, { folderId: null })));
    }
  }, [activeFolderId, folders, notes, pendingDeleteFolder, persistFolders, updateWorkspaceNote]);

  useEffect(() => {
    if (!activeNoteTab) {
      return;
    }

    if (activeNoteTab.noteId !== activeNoteId) {
      setActiveNoteId(activeNoteTab.noteId);
    }
  }, [activeNoteId, activeNoteTab, setActiveNoteId]);

  useEffect(() => {
    if (activeNote) {
      updateNoteTabTitle(activeNote.id, activeNote.title || '未命名笔记');
    }
  }, [activeNote, updateNoteTabTitle]);

  useEffect(() => {
    void refreshTags();
    void listLibraryPapers({ allMatches: true, sortBy: 'updatedAt', sortDirection: 'desc' })
      .then(setPapers)
      .catch(() => setPapers([]));
  }, [refreshTags]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotes();
    }, search ? 180 : 0);

    return () => window.clearTimeout(timer);
  }, [loadNotes, search, tag]);

  useEffect(() => {
    const handleNoteChanged = (event: Event) => {
      const detail = (event as CustomEvent<NoteChangedEventDetail>).detail;
      if (!detail?.noteId) return;
      const fromThisWorkspaceEditor = detail.sourceId === NOTES_WORKSPACE_EDITOR_SOURCE_ID;

      if (detail.action === 'updated') {
        if (isNoteEventRecord(detail.note)) {
          updateNoteTabTitle(detail.note.id, detail.note.title || '未命名笔记');
        }
        setNoteTabExternalUpdate(detail.noteId, !fromThisWorkspaceEditor);
      }

      if (detail.action === 'deleted') {
        setNoteTabExternalUpdate(detail.noteId, false);
      }

      window.setTimeout(() => {
        void loadNotes();
        void refreshTags();
        void reloadFoldersFromStore();
      }, 0);
    };

    const handleOpenNote = (event: Event) => {
      const detail = (event as CustomEvent<OpenNoteEventDetail>).detail;
      consumePendingOpenNote();
      if (detail?.noteId) {
        void openNote(detail.noteId);
      }
    };
    window.addEventListener(NOTE_CHANGED_EVENT, handleNoteChanged);
    window.addEventListener(OPEN_NOTE_EVENT, handleOpenNote);
    const pending = consumePendingOpenNote();
    if (pending?.noteId) {
      void openNote(pending.noteId);
    }
    return () => {
      window.removeEventListener(NOTE_CHANGED_EVENT, handleNoteChanged);
      window.removeEventListener(OPEN_NOTE_EVENT, handleOpenNote);
    };
  }, [loadNotes, openNote, refreshTags, reloadFoldersFromStore, setNoteTabExternalUpdate, updateNoteTabTitle]);

  const handleCreateNote = useCallback((targetFolderId: string | null = activeFolderId) => {
    const folderId =
      targetFolderId && targetFolderId !== UNCATEGORIZED_FOLDER_ID
        ? targetFolderId
        : null;

    void createWorkspaceNote({
      title: '未命名笔记',
      contentText: '',
      tags: tag ? [tag] : [],
      folderId,
    }).then((note) => {
      openNoteTab(note.id, note.title || '未命名笔记');
    });
  }, [activeFolderId, createWorkspaceNote, openNoteTab, tag]);

  const handleCreateNoteInCurrentFolder = useCallback(() => {
    handleCreateNote(activeFolderId);
  }, [activeFolderId, handleCreateNote]);

  const moveNoteToFolder = useCallback((noteId: string, folderId: string | null) => {
    const note = notes.find((item) => item.id === noteId);
    if (!note || (note.folderId ?? null) === folderId) return;

    void updateWorkspaceNote(noteId, { folderId });
  }, [notes, updateWorkspaceNote]);

  const handleNoteDragStart = useCallback((event: DragEvent<HTMLElement>, note: Note) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(NOTE_DRAG_MIME, note.id);
    event.dataTransfer.setData('text/plain', note.title || '未命名笔记');
    setDraggingNoteId(note.id);
  }, []);

  const handleNoteDragEnd = useCallback(() => {
    setDraggingNoteId(null);
    setDragOverFolderId(null);
  }, []);

  const handleFolderDragOver = useCallback((event: DragEvent<HTMLElement>, folder: NoteFolder) => {
    if (!draggingNoteId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragOverFolderId(folder.id);
  }, [draggingNoteId]);

  const handleFolderDragLeave = useCallback((event: DragEvent<HTMLElement>, folder: NoteFolder) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragOverFolderId((current) => (current === folder.id ? null : current));
    }
  }, []);

  const handleFolderDrop = useCallback((event: DragEvent<HTMLElement>, folder: NoteFolder) => {
    event.preventDefault();
    const noteId = event.dataTransfer.getData(NOTE_DRAG_MIME);
    setDraggingNoteId(null);
    setDragOverFolderId(null);
    if (!noteId) return;
    moveNoteToFolder(noteId, folder.id);
  }, [moveNoteToFolder]);

  const handleUncategorizedDragOver = useCallback((event: DragEvent<HTMLElement>) => {
    if (!draggingNoteId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setDragOverFolderId(UNCATEGORIZED_FOLDER_ID);
  }, [draggingNoteId]);

  const handleUncategorizedDragLeave = useCallback((event: DragEvent<HTMLElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setDragOverFolderId((current) => (current === UNCATEGORIZED_FOLDER_ID ? null : current));
    }
  }, []);

  const handleUncategorizedDrop = useCallback((event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const noteId = event.dataTransfer.getData(NOTE_DRAG_MIME);
    setDraggingNoteId(null);
    setDragOverFolderId(null);
    if (!noteId) return;
    moveNoteToFolder(noteId, null);
  }, [moveNoteToFolder]);

  const handleOpenPaper = useCallback((paperId: string) => {
    emitOpenLibraryPaper(paperId);
  }, []);

  const handleJumpToNoteAnchor = useCallback((note: Note, anchor: NoteAnchor) => {
    emitJumpToNoteAnchor({
      requestId: createNoteAnchorJumpRequestId(),
      targetPaperId: resolveNoteAnchorTargetPaperId(note, anchor),
      noteId: note.id,
      noteTitle: note.title,
      notePaperId: note.paperId,
      anchorId: anchor.id,
      anchorPaperId: anchor.paperId,
      anchorLabel: anchor.label,
      pageIndex: anchor.pageIndex ?? (anchor.pdfLocation?.pageNumber ? anchor.pdfLocation.pageNumber - 1 : null),
      sourceType: anchor.source ?? null,
      previewText: anchor.excerpt || null,
      blockId: anchor.blockId ?? null,
      pdfLocation: anchor.pdfLocation ?? null,
    });
  }, []);

  const openSurfaceContextMenu = (event: MouseEvent) => {
    if (shouldUseNativeTextContextMenu(event.target)) return;
    event.preventDefault();
    setContextMenu({ kind: 'surface', x: event.clientX, y: event.clientY });
  };

  const openNoteContextMenu = (event: MouseEvent, note: Note) => {
    if (shouldUseNativeTextContextMenu(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ kind: 'note', x: event.clientX, y: event.clientY, note });
  };

  const openFolderContextMenu = (event: MouseEvent, folder: NoteFolder) => {
    if (shouldUseNativeTextContextMenu(event.target)) return;
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ kind: 'folder', x: event.clientX, y: event.clientY, folder });
  };

  const contextMenuEntries = useMemo<NotesContextMenuEntry[]>(() => {
    if (!contextMenu) return [];

    if (contextMenu.kind === 'note') {
      const { note } = contextMenu;
      const contentText = notePlainText(note);
      const folderMoveEntries: NotesContextMenuEntry[] = [
        {
          id: 'move-note-uncategorized',
          label: '移动到未分类',
          disabled: !note.folderId,
          icon: <Folder className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => {
            void updateWorkspaceNote(note.id, { folderId: null });
          },
        },
        ...folders.map((folder): NotesContextMenuEntry => ({
          id: `move-note-${folder.id}`,
          label: `移动到 ${getFolderPath(folder, folders)}`,
          disabled: note.folderId === folder.id,
          icon: <Folder className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => {
            void updateWorkspaceNote(note.id, { folderId: folder.id });
          },
        })),
      ];

      return [
        {
          id: 'open-note',
          label: l('在新标签页编辑', 'Edit in tab'),
          tone: 'accent',
          icon: <FileText className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => openNote(note.id),
        },
        {
          id: 'copy-title',
          label: '复制标题',
          icon: <Copy className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => copyTextToClipboard(note.title || '未命名笔记'),
        },
        {
          id: 'copy-content',
          label: '复制正文',
          disabled: !contentText.trim(),
          icon: <Copy className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => copyTextToClipboard(contentText),
        },
        { type: 'separator', id: 'note-folder-separator' },
        ...folderMoveEntries,
        { type: 'separator', id: 'note-state-separator' },
        {
          id: 'toggle-pin',
          label: note.isPinned ? '取消置顶' : '置顶笔记',
          icon: <Pin className="h-4 w-4" fill={note.isPinned ? 'currentColor' : 'none'} strokeWidth={1.8} />,
          onSelect: () => {
            void updateWorkspaceNote(note.id, { isPinned: !note.isPinned });
          },
        },
        {
          id: 'toggle-favorite',
          label: note.isFavorite ? '取消收藏' : '收藏笔记',
          icon: <Star className="h-4 w-4" fill={note.isFavorite ? 'currentColor' : 'none'} strokeWidth={1.8} />,
          onSelect: () => {
            void updateWorkspaceNote(note.id, { isFavorite: !note.isFavorite });
          },
        },
        { type: 'separator', id: 'note-danger-separator' },
        {
          id: 'delete-note',
          label: '删除笔记',
          tone: 'danger',
          icon: <Trash2 className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => setPendingDeleteNote(note),
        },
      ];
    }

    if (contextMenu.kind === 'folder') {
      const { folder } = contextMenu;

      return [
        {
          id: 'new-note-in-folder',
          label: '在此分类新建笔记',
          tone: 'accent',
          icon: <Plus className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => handleCreateNote(folder.id),
        },
        {
          id: 'new-child-folder',
          label: '新建子分类',
          icon: <FolderPlus className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => startCreateFolder(folder.id),
        },
        {
          id: 'rename-folder',
          label: '重命名分类',
          icon: <Pencil className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => startRenameFolder(folder),
        },
        { type: 'separator', id: 'folder-danger-separator' },
        {
          id: 'delete-folder',
          label: '删除分类',
          tone: 'danger',
          icon: <Trash2 className="h-4 w-4" strokeWidth={1.8} />,
          onSelect: () => deleteFolder(folder),
        },
      ];
    }

    return [
      {
        id: 'new-note',
        label: '新建笔记',
        tone: 'accent',
        icon: <Plus className="h-4 w-4" strokeWidth={1.8} />,
        onSelect: handleCreateNoteInCurrentFolder,
      },
      {
        id: 'new-folder',
        label: '新建一级分类',
        tone: 'accent',
        icon: <FolderPlus className="h-4 w-4" strokeWidth={1.8} />,
        onSelect: () => startCreateFolder(null),
      },
      {
        id: 'clear-filter',
        label: '清除筛选',
        disabled: !search && !tag && !activeFolderId,
        icon: <Search className="h-4 w-4" strokeWidth={1.8} />,
        onSelect: () => {
          setSearch('');
          setTag(null);
          setActiveFolderId(null);
        },
      },
    ];
  }, [
    activeFolderId,
    contextMenu,
    deleteFolder,
    deleteWorkspaceNote,
    folders,
    handleCreateNote,
    handleCreateNoteInCurrentFolder,
    openNote,
    search,
    setSearch,
    setTag,
    startCreateFolder,
    startRenameFolder,
    tag,
    updateWorkspaceNote,
  ]);

  const leftSidebarContent = (
    <aside
      className="flex h-full min-h-0 flex-col overflow-hidden border-r border-[var(--pq-border-subtle)] bg-[var(--pq-surface-1)]"
      onContextMenu={openSurfaceContextMenu}
    >
      <div className="border-b border-[var(--pq-border-subtle)] px-3 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--pq-radius-md)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]">
              <NotebookText className="h-4 w-4" strokeWidth={1.8} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-[var(--pq-text)]">
                {l('笔记', 'Notes')}
              </div>
              <div className="mt-0.5 text-pq-xs text-[var(--pq-text-faint)]">
                {l(`${notes.length} 篇笔记`, `${notes.length} notes`)}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={handleCreateNoteInCurrentFolder}
              className="pq-icon-button h-8 w-8 rounded-[var(--pq-radius-md)] bg-[var(--pq-accent-bg)] text-[var(--pq-accent)]"
              title={l('新建笔记', 'New note')}
              aria-label={l('新建笔记', 'New note')}
            >
              <Plus className="h-4 w-4" strokeWidth={1.8} />
            </button>
            {isCompactNotes ? (
              <button
                type="button"
                onClick={() => setLeftDrawerOpen(false)}
                className="pq-icon-button h-8 w-8 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)]"
                title={l('收起列表', 'Close sidebar')}
                aria-label={l('收起列表', 'Close sidebar')}
              >
                <X className="h-4 w-4" strokeWidth={1.8} />
              </button>
            ) : null}
          </div>
        </div>

        <div className="pq-input mt-3 flex h-8 items-center gap-2 rounded-[var(--pq-radius-md)] px-2.5">
          <Search className="h-3.5 w-3.5 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
          <input
            ref={searchInputRef}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'Escape' || !search || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.stopPropagation();
              setSearch('');
            }}
            aria-label={l('搜索笔记', 'Search notes')}
            placeholder={l('搜索笔记', 'Search notes')}
            className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-[var(--pq-text-faint)]"
          />
          {search && (
            <button type="button" className="pq-icon-button h-5 w-5 shrink-0"
              aria-label={l('清空搜索', 'Clear search')}
              onClick={() => { setSearch(''); searchInputRef.current?.focus(); }}>
              <X size={14} />
            </button>
          )}
        </div>

        {error ? (
          <div className="mt-3 rounded-[var(--pq-radius-sm)] border border-[var(--pq-error-bg)] bg-[var(--pq-error-bg)] px-2.5 py-1.5 text-xs text-[var(--pq-error)]">
            {error}
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 py-3">
        {loading && !notes.length ? (
          <div className="space-y-1">
            <div className="h-7 animate-pulse rounded-[var(--pq-radius-sm)] bg-[var(--pq-bg-secondary)]" />
            <div className="h-7 animate-pulse rounded-[var(--pq-radius-sm)] bg-[var(--pq-bg-secondary)]" />
            <div className="h-7 animate-pulse rounded-[var(--pq-radius-sm)] bg-[var(--pq-bg-secondary)]" />
          </div>
        ) : (
          <div className="space-y-4" onKeyDown={navigateBranch}>
            <section className="space-y-1">
              <div className="px-2 text-pq-xs font-medium text-[var(--pq-text-faint)]">
                {l('工作区', 'Workspace')}
              </div>

              <button
                type="button"
                onClick={() => {
                  selectFolder(null);
                }}
                className={cn(
                  'flex h-8 w-full items-center justify-between rounded-[var(--pq-radius-md)] px-2 text-xs transition',
                  !tag && !activeFolderId
                    ? 'bg-[var(--pq-accent-bg)] font-medium text-[var(--pq-accent)]'
                    : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                )}
              >
                <span className="inline-flex min-w-0 items-center gap-2">
                  <FileText className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                  <span className="truncate">{l('全部笔记', 'All Notes')}</span>
                </span>
                <span className="shrink-0 text-pq-xs text-[var(--pq-text-faint)]">{notes.length}</span>
              </button>

              <div data-branch>
                <div className="group flex items-center gap-1">
                  <button
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      if (uncategorizedCount > 0) toggleFolder(UNCATEGORIZED_FOLDER_ID);
                    }}
                    className={cn(
                      'flex h-7 w-5 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition',
                      uncategorizedCount > 0 ? 'hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]' : 'opacity-0',
                    )}
                    data-branch-toggle
                    aria-expanded={uncategorizedCount ? uncategorizedExpanded : undefined}
                    aria-label={uncategorizedExpanded ? l('收起未分类', 'Collapse uncategorized') : l('展开未分类', 'Expand uncategorized')}
                    disabled={uncategorizedCount === 0}
                  >
                    <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.8} />
                  </button>
                  <button
                    type="button"
                    data-branch-label
                    aria-expanded={uncategorizedCount ? uncategorizedExpanded : undefined}
                    onClick={() => selectFolder(UNCATEGORIZED_FOLDER_ID)}
                    onDragOver={handleUncategorizedDragOver}
                    onDragLeave={handleUncategorizedDragLeave}
                    onDrop={handleUncategorizedDrop}
                    className={cn(
                      'flex h-8 min-w-0 flex-1 items-center justify-between gap-2 rounded-[var(--pq-radius-md)] border border-transparent px-2 text-xs transition',
                      dragOverFolderId === UNCATEGORIZED_FOLDER_ID
                        ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-bg)] text-[var(--pq-text)]'
                        : '',
                      activeFolderId === UNCATEGORIZED_FOLDER_ID
                        ? 'bg-[var(--pq-accent-bg)] font-medium text-[var(--pq-accent)]'
                        : 'text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                    )}
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      {uncategorizedExpanded ? (
                        <FolderOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                      ) : (
                        <Folder className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                      )}
                      <span className="truncate">{l('未分类', 'Uncategorized')}</span>
                    </span>
                    <span className="shrink-0 text-pq-xs text-[var(--pq-text-faint)]">{uncategorizedCount}</span>
                  </button>
                </div>

                <Fold open={uncategorizedExpanded}>{() => (
                  <div className="pt-0.5 space-y-0.5">
                    {(notesByFolder.get(null) ?? []).map((note) => (
                      <FolderNoteTreeItem
                        key={note.id}
                        note={note}
                        depth={1}
                        active={note.id === activeNote?.id}
                        dragging={draggingNoteId === note.id}
                        onSelect={previewNote}
                        onOpen={openNote}
                        onDragStart={handleNoteDragStart}
                        onDragEnd={handleNoteDragEnd}
                        onContextMenu={openNoteContextMenu}
                      />
                    ))}
                  </div>
                )}</Fold>
              </div>
            </section>

            <section className="space-y-1">
              <div className="flex h-7 items-center justify-between px-2">
                <span className="text-pq-xs font-medium text-[var(--pq-text-faint)]">
                  {l('文件夹', 'Folders')}
                </span>
                <button
                  type="button"
                  onClick={() => startCreateFolder(null)}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
                  title={l('新建一级分类', 'New folder')}
                  aria-label={l('新建一级分类', 'New folder')}
                >
                  <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.8} />
                </button>
              </div>

              {creatingRootFolder ? (
                <FolderInlineEditor
                  depth={0}
                  value={folderEditDraft.value}
                  placeholder={l('分类名称', 'Folder name')}
                  mode="create"
                  onChange={updateFolderEditValue}
                  onCommit={commitFolderEdit}
                  onCancel={cancelFolderEdit}
                />
              ) : null}

              {(childrenByParent.get(null) ?? []).map((folder) => (
                <FolderTreeItem
                  key={folder.id}
                  folder={folder}
                  depth={0}
                  childrenByParent={childrenByParent}
                  notesByFolder={notesByFolder}
                  activeFolderId={activeFolderId}
                  activeNoteId={activeNote?.id ?? null}
                  expandedFolderIds={effectiveExpandedFolderIds}
                  noteCounts={folderNoteCounts}
                  draggingNoteId={draggingNoteId}
                  dragOverFolderId={dragOverFolderId}
                  folderEditDraft={folderEditDraft}
                  onSelect={selectFolder}
                  onToggle={toggleFolder}
                  onNoteSelect={previewNote}
                  onNoteOpen={openNote}
                  onNoteDragStart={handleNoteDragStart}
                  onNoteDragEnd={handleNoteDragEnd}
                  onNoteContextMenu={openNoteContextMenu}
                  onFolderDragOver={handleFolderDragOver}
                  onFolderDragLeave={handleFolderDragLeave}
                  onFolderDrop={handleFolderDrop}
                  onFolderEditChange={updateFolderEditValue}
                  onFolderEditCommit={commitFolderEdit}
                  onFolderEditCancel={cancelFolderEdit}
                  onContextMenu={openFolderContextMenu}
                />
              ))}

              {!creatingRootFolder && (childrenByParent.get(null) ?? []).length === 0 ? (
                <button
                  type="button"
                  onClick={() => startCreateFolder(null)}
                  className="flex h-9 w-full items-center gap-2 rounded-[var(--pq-radius-md)] border border-dashed border-[var(--pq-border)] px-2 text-left text-xs text-[var(--pq-text-faint)] transition hover:border-[var(--pq-border-strong)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text-muted)]"
                >
                  <FolderPlus className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span className="truncate">{l('新建分类', 'New folder')}</span>
                </button>
              ) : null}
            </section>
          </div>
        )}
      </div>
    </aside>
  );

  const isStandaloneNoteTab = Boolean(activeNoteTab);
  useLayoutEffect(() => {
    if (isStandaloneNoteTab) return;
    workspaceRef.current?.querySelector('[data-directory-note][aria-current=true]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [activeNote?.id, isStandaloneNoteTab, isCompactNotes, leftDrawerOpen]);

  useEffect(() => {
    if (!isCompactNotes) setLeftDrawerOpen(false);
    if (isWideNotes) setRightDrawerOpen(false);
  }, [isCompactNotes, isWideNotes]);

  const outlineRef = useRef<HTMLDivElement>(null);
  const showOutline = useClosingPanel(outlineRef, isWideNotes && rightPanelOpen ? 'outline' : null);
  const directory = !isCompactNotes && !isStandaloneNoteTab;
  const directoryWidth = isWideNotes ? 'clamp(236px, 20vw, 284px)' : 'clamp(228px, 22vw, 272px)';
  const notesGridTemplateColumns = [directory && directoryWidth, 'minmax(0, 1fr)', isWideNotes && 'auto'].filter(Boolean).join(' ');

  return (
    <div
      ref={workspaceRef}
      data-note-directory={!isStandaloneNoteTab || undefined}
      onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || event.key !== 'Escape' ||
          contextMenu || folderEditDraft || pendingDeleteNote || pendingDeleteFolder) return;
        if (!leftDrawerOpen && !rightDrawerOpen) return;
        event.preventDefault();
        event.stopPropagation();
        const trigger = leftDrawerOpen ? '[data-note-sidebar]' : '[data-note-outline]';
        setLeftDrawerOpen(false);
        setRightDrawerOpen(false);
        workspaceRef.current?.querySelector<HTMLButtonElement>(trigger)?.focus();
      }}
      className="pq-notes-workspace relative grid h-full min-h-0 overflow-hidden bg-[var(--pq-surface-1)] text-[var(--pq-text)]"
      style={{
        gridTemplateColumns: notesGridTemplateColumns,
      }}
    >
      {directory ? leftSidebarContent : null}

      <main className="relative flex h-full min-w-0 flex-col overflow-hidden bg-[var(--pq-bg-primary)]">
        {((isCompactNotes && !isStandaloneNoteTab) || !isWideNotes || !rightPanelOpen) ? (
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {isCompactNotes && !isStandaloneNoteTab ? (
                <button
                  type="button"
                  onClick={() => {
                    setLeftDrawerOpen((current) => !current);
                    setRightDrawerOpen(false);
                  }}
                  className="pq-button h-8 px-2.5 text-xs"
                  data-note-sidebar
                  aria-expanded={leftDrawerOpen}
                  title={l('笔记目录', 'Notes Sidebar')}
                >
                  <PanelLeft className="h-3.5 w-3.5" strokeWidth={1.8} />
                  <span>{l('目录', 'Notes')}</span>
                </button>
              ) : null}
            </div>

            {(!isWideNotes || !rightPanelOpen) ? (
              <button
                type="button"
                onClick={() => {
                  if (isWideNotes) {
                    setRightPanelOpen(true);
                  } else {
                    setRightDrawerOpen((current) => !current);
                    setLeftDrawerOpen(false);
                  }
                }}
                className="pq-button h-8 px-2.5 text-xs"
                data-note-outline
                aria-expanded={rightDrawerOpen}
                title={l('大纲与反链', 'Outline & Backlinks')}
              >
                <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
                <span>{l('大纲', 'Outline')}</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {activeNote && !isStandaloneNoteTab ? (
          <NotePreview
            key={activeNote.id}
            note={activeNote}
            onEdit={() => openNote(activeNote.id)}
            onOpenNote={openNote}
            onTagClick={setTag}
            onPaperClick={handleOpenPaper}
            onJumpToNoteAnchor={handleJumpToNoteAnchor}
          />
        ) : (
          <NoteEditor
            key={activeNote?.id ?? 'empty'}
            note={activeNote}
            saving={saving}
            notes={notes}
            tags={tags}
            papers={papers}
            onUpdate={async (noteId, patch, options) => {
              const updated = await updateWorkspaceNote(noteId, patch, {
                ...options,
                sourceId: options?.sourceId ?? NOTES_WORKSPACE_EDITOR_SOURCE_ID,
              });
              setOutsideList(previous => previous?.id === updated.id ? updated : previous);
              updateNoteTabTitle(updated.id, updated.title || '未命名笔记');
              setNoteTabExternalUpdate(updated.id, false);
              return updated;
            }}
            editorSourceId={NOTES_WORKSPACE_EDITOR_SOURCE_ID}
            onExternalUpdateChange={setNoteTabExternalUpdate}
            onOpenNote={openNote}
            onTagClick={setTag}
            onPaperClick={handleOpenPaper}
            onJumpToNoteAnchor={handleJumpToNoteAnchor}
            onLiveOutlineChange={setLiveOutline}
          />
        )}
      </main>

      {isWideNotes && showOutline && (
        <div ref={outlineRef} className="rx-notes-outline min-h-0 overflow-hidden" data-closing={!rightPanelOpen || undefined}>
          <NotesRightPanel note={activeNote} liveOutline={isStandaloneNoteTab ? liveOutline : null}
            onJumpToNoteAnchor={handleJumpToNoteAnchor} onOpenNote={openNote} onClose={() => setRightPanelOpen(false)} />
        </div>
      )}

      {isCompactNotes && !isStandaloneNoteTab && (
        <SideDrawer side="left" open={leftDrawerOpen} className="z-40 bg-black/30"
          onClose={() => setLeftDrawerOpen(false)}>
          <div
            className="h-full w-[min(288px,86%)] overflow-hidden bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)]"
            onClick={(event) => event.stopPropagation()}
          >
            {leftSidebarContent}
          </div>
        </SideDrawer>
      )}

      {!isWideNotes && (
        <SideDrawer side="right" open={rightDrawerOpen} className="z-40 justify-end bg-black/30"
          onClose={() => setRightDrawerOpen(false)}>
          <div
            className="h-full w-[min(300px,86%)] overflow-hidden bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)]"
            onClick={(event) => event.stopPropagation()}
          >
            <NotesRightPanel
              note={activeNote}
              liveOutline={isStandaloneNoteTab ? liveOutline : null}
              onJumpToNoteAnchor={(note, anchor) => {
                handleJumpToNoteAnchor(note, anchor);
                setRightDrawerOpen(false);
              }}
              onOpenNote={(noteId) => {
                openNote(noteId);
                setRightDrawerOpen(false);
              }}
              onClose={() => setRightDrawerOpen(false)}
            />
          </div>
        </SideDrawer>
      )}

      {contextMenu ? (
        <NotesContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          title={contextMenu.kind === 'note' ? contextMenu.note.title || '未命名笔记' : '笔记'}
          entries={contextMenuEntries}
          onClose={() => setContextMenu(null)}
        />
      ) : null}

      <LibraryConfirmDialog
        open={pendingDeleteFolder !== null}
        title={pendingDeleteFolder ? `删除“${pendingDeleteFolder.folder.name}”？` : ''}
        description={pendingDeleteFolder?.hasNotes ? '其中的笔记会移至未分类。' : '子分类将一并移除。'}
        confirmLabel="删除"
        cancelLabel="取消"
        danger
        onClose={() => setPendingDeleteFolder(null)}
        onConfirm={confirmDeleteFolder}
      />

      <LibraryConfirmDialog
        open={pendingDeleteNote !== null}
        title={pendingDeleteNote ? l(`删除笔记“${pendingDeleteNote.title || '未命名笔记'}”？`, `Delete "${pendingDeleteNote.title || 'Untitled Note'}"?`) : ''}
        description={l('删除后可在 7 秒内撤销恢复。', 'You can undo within 7 seconds to restore it.')}
        confirmLabel={l('删除', 'Delete')}
        cancelLabel={l('取消', 'Cancel')}
        danger
        allowDontAskAgain={false}
        onClose={() => setPendingDeleteNote(null)}
        onConfirm={() => {
          const target = pendingDeleteNote;
          setPendingDeleteNote(null);
          if (!target) return;
          void deleteWorkspaceNote(target.id).then(() => {
            showUndoBanner(
              l(`已删除笔记“${target.title || '未命名笔记'}”`, `Deleted "${target.title || 'Untitled Note'}"`),
              async () => {
                const restored = await restoreNote(target.id);
                await loadNotes();
                await refreshTags();
                if (restored) {
                  setActiveNoteId(restored.id);
                }
              },
            );
          });
        }}
      />

      {undoBanner ? (
        <div className="pq-fade-in absolute bottom-3 left-1/2 z-50 inline-flex -translate-x-1/2 items-center gap-2 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-elevated)] px-3 py-2 text-pq-sm text-[var(--pq-text)] shadow-[var(--pq-shadow-popover)]">
          <span>{undoBanner.message}</span>
          <button
            type="button"
            onClick={() => {
              const runUndo = undoBanner.onUndo;
              dismissUndoBanner();
              void runUndo();
            }}
            className="inline-flex h-6 items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-2 text-pq-xs font-medium text-[var(--pq-accent)] transition-colors hover:bg-[var(--pq-accent-bg)]"
          >
            <RotateCcw className="h-3 w-3" strokeWidth={1.8} />
            {l('撤销', 'Undo')}
          </button>
          <button
            type="button"
            onClick={dismissUndoBanner}
            aria-label={l('关闭提示', 'Dismiss')}
            className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--pq-radius-sm)] text-[var(--pq-text-faint)] transition-colors hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
          >
            <X className="h-3 w-3" strokeWidth={1.8} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

export default NotesWorkspace;
