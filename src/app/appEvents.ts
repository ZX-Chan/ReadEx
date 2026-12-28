import type { NotePdfLocation } from '../types/notes';

export const OPEN_PREFERENCES_EVENT = 'paperquay:open-preferences';
export const UI_LANGUAGE_CHANGED_EVENT = 'paperquay:ui-language-changed';
export const OPEN_STANDALONE_PDF_EVENT = 'paperquay:open-standalone-pdf';
export const OPEN_LIBRARY_PAPER_EVENT = 'paperquay:open-library-paper';
export const JUMP_TO_NOTE_ANCHOR_EVENT = 'paperquay:jump-to-note-anchor';
export const NOTE_CHANGED_EVENT = 'paperquay:note-changed';
export const TOGGLE_LIBRARY_SIDEBAR_EVENT = 'paperquay:toggle-library-sidebar';
export const TOGGLE_LIBRARY_INSPECTOR_EVENT = 'paperquay:toggle-library-inspector';
export const FOCUS_LIBRARY_SEARCH_EVENT = 'paperquay:focus-library-search';
export const FOCUS_GRAPH_SEARCH_EVENT = 'paperquay:focus-graph-search';
export const FOCUS_NOTES_SEARCH_EVENT = 'paperquay:focus-notes-search';

export function emitFocusGraphSearch() {
  window.dispatchEvent(new CustomEvent(FOCUS_GRAPH_SEARCH_EVENT));
}

export function emitFocusNotesSearch() {
  window.dispatchEvent(new CustomEvent(FOCUS_NOTES_SEARCH_EVENT));
}
export const LIBRARY_LAYOUT_STATE_EVENT = 'paperquay:library-layout-state';
export const SEND_TO_AGENT_EVENT = 'paperquay:send-to-agent';
export const OPEN_NOTE_EVENT = 'paperquay:open-note';
export const TOGGLE_PDF_DARK_INVERT_EVENT = 'paperquay:toggle-pdf-dark-invert';

export function emitTogglePdfDarkInvert() {
  window.dispatchEvent(new CustomEvent(TOGGLE_PDF_DARK_INVERT_EVENT));
}

export interface OpenNoteEventDetail {
  noteId: string;
}

let pendingOpenNoteDetail: OpenNoteEventDetail | null = null;

export function emitOpenNote(noteId: string) {
  pendingOpenNoteDetail = { noteId };
  window.dispatchEvent(
    new CustomEvent<OpenNoteEventDetail>(OPEN_NOTE_EVENT, {
      detail: { noteId },
    }),
  );
}

export function consumePendingOpenNote(): OpenNoteEventDetail | null {
  const detail = pendingOpenNoteDetail;
  pendingOpenNoteDetail = null;
  return detail;
}

export interface SendToAgentEventDetail {
  paperIds: string[];
  instruction?: string;
}

let pendingSendToAgentDetail: SendToAgentEventDetail | null = null;

export function emitSendToAgent(detail: SendToAgentEventDetail) {
  pendingSendToAgentDetail = detail;
  window.dispatchEvent(
    new CustomEvent<SendToAgentEventDetail>(SEND_TO_AGENT_EVENT, {
      detail,
    }),
  );
}

export function consumePendingSendToAgent(): SendToAgentEventDetail | null {
  const detail = pendingSendToAgentDetail;
  pendingSendToAgentDetail = null;
  return detail;
}

export interface LibraryLayoutStateDetail {
  sidebarOpen: boolean;
  inspectorOpen: boolean;
}

export function emitToggleLibrarySidebar() {
  window.dispatchEvent(new CustomEvent(TOGGLE_LIBRARY_SIDEBAR_EVENT));
}

export function emitToggleLibraryInspector() {
  window.dispatchEvent(new CustomEvent(TOGGLE_LIBRARY_INSPECTOR_EVENT));
}

export function emitFocusLibrarySearch() {
  window.dispatchEvent(new CustomEvent(FOCUS_LIBRARY_SEARCH_EVENT));
}

export function emitLibraryLayoutState(detail: LibraryLayoutStateDetail) {
  window.dispatchEvent(
    new CustomEvent<LibraryLayoutStateDetail>(LIBRARY_LAYOUT_STATE_EVENT, {
      detail,
    }),
  );
}

export interface OpenPreferencesEventDetail {
  section?:
    | 'general'
    | 'library'
    | 'sync'
    | 'reading'
    | 'mineru'
    | 'backup'
    | 'translation'
    | 'models'
    | 'embedding'
    | 'summaryQa'
    | 'updates';
}

export function emitOpenPreferences(section?: OpenPreferencesEventDetail['section']) {
  window.dispatchEvent(
    new CustomEvent<OpenPreferencesEventDetail>(OPEN_PREFERENCES_EVENT, {
      detail: { section },
    }),
  );
}

export interface JumpToNoteAnchorEventDetail {
  requestId?: string;
  jumpSource?: 'note-anchor' | 'agent-rag';
  targetPaperId?: string;
  noteId: string;
  noteTitle?: string;
  notePaperId?: string;
  anchorId: string;
  anchorPaperId?: string;
  anchorLabel?: string;
  blockId?: string | null;
  pageIndex?: number | null;
  previewText?: string | null;
  sourceType?: string | null;
  pdfLocation?: NotePdfLocation | null;
}

export interface NoteChangedEventDetail {
  action: 'created' | 'updated' | 'deleted';
  noteId: string;
  note?: unknown;
  updatedAt?: number;
  sourceId?: string;
}

export function emitOpenStandalonePdf() {
  window.dispatchEvent(new CustomEvent(OPEN_STANDALONE_PDF_EVENT));
}

export interface OpenLibraryPaperEventDetail {
  paperId: string;
  splitMode?: boolean;
  locate?: boolean;
}

export function emitOpenLibraryPaper(paperId: string, options?: Omit<OpenLibraryPaperEventDetail, 'paperId'>) {
  window.dispatchEvent(
    new CustomEvent<OpenLibraryPaperEventDetail>(OPEN_LIBRARY_PAPER_EVENT, {
      detail: { ...options, paperId },
    }),
  );
}

export function emitJumpToNoteAnchor(detail: JumpToNoteAnchorEventDetail) {
  window.dispatchEvent(
    new CustomEvent<JumpToNoteAnchorEventDetail>(JUMP_TO_NOTE_ANCHOR_EVENT, {
      detail,
    }),
  );
}

export function emitNoteChanged(detail: NoteChangedEventDetail) {
  window.dispatchEvent(
    new CustomEvent<NoteChangedEventDetail>(NOTE_CHANGED_EVENT, {
      detail,
    }),
  );
}

export function emitUiLanguageChanged(language: 'zh-CN' | 'en-US') {
  window.dispatchEvent(
    new CustomEvent<{ language: 'zh-CN' | 'en-US' }>(UI_LANGUAGE_CHANGED_EVENT, {
      detail: { language },
    }),
  );
}
