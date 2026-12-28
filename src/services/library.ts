import { invoke } from '../platform/electron/core';
import { listen } from '../platform/electron/event';
import type {
  AssignPaperCategoryRequest,
  CreateCategoryRequest,
  DeletePaperRequest,
  FetchAllReferencesResult,
  FetchPaperReferencesResult,
  ImportedPdfResult,
  ImportPdfRequest,
  LibraryReferenceProgress,
  LibrarySettings,
  LibrarySnapshot,
  ListPapersRequest,
  PaperReference,
  LiteratureAttachment,
  LiteratureCategory,
  LiteraturePaper,
  LiteratureTag,
  MoveCategoryRequest,
  RelocateAttachmentRequest,
  ReorderPapersRequest,
  UpdatePaperRequest,
  UpdateCategoryRequest,
} from '../types/library';

export const LIBRARY_REFERENCE_PROGRESS_EVENT = 'paperquay://library-reference-progress';

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return fallback;
}

export async function selectLibraryPdfFiles(): Promise<string[]> {
  try {
    return (await invoke<string[] | null>('library_select_pdf_files')) ?? [];
  } catch (error) {
    throw new Error(toErrorMessage(error, '选择 PDF 文件失败'));
  }
}

export async function initializeLiteratureLibrary(): Promise<LibrarySnapshot> {
  try {
    return await invoke<LibrarySnapshot>('library_init');
  } catch (error) {
    throw new Error(toErrorMessage(error, '初始化文献库失败'));
  }
}

export async function getLibrarySettings(): Promise<LibrarySettings> {
  try {
    return await invoke<LibrarySettings>('library_get_settings');
  } catch (error) {
    throw new Error(toErrorMessage(error, '读取文献库设置失败'));
  }
}

export async function updateLibrarySettings(
  settings: LibrarySettings,
): Promise<LibrarySettings> {
  try {
    return await invoke<LibrarySettings>('library_update_settings', { settings });
  } catch (error) {
    throw new Error(toErrorMessage(error, '保存文献库设置失败'));
  }
}

export async function selectLibraryPdfFolder(): Promise<string[]> {
  try {
    return await invoke<string[]>('library_select_pdf_folder');
  } catch (error) {
    throw new Error(toErrorMessage(error, '选择 PDF 文件夹失败'));
  }
}

export function organizeWithBuddy(edits: import('../features/agent/buddyActions').BuddyEdit[]) {
  return invoke<import('../features/agent/buddyActions').OrganizeReceipt>('library_buddy_organize', { edits });
}

export function undoBuddyOrganization(token: string) {
  return invoke<void>('library_buddy_undo', { token });
}

export async function listLibraryCategories(): Promise<LiteratureCategory[]> {
  try {
    return await invoke<LiteratureCategory[]>('library_list_categories');
  } catch (error) {
    throw new Error(toErrorMessage(error, '读取分类失败'));
  }
}

export async function listLibraryTags(): Promise<LiteratureTag[]> {
  try {
    return await invoke<LiteratureTag[]>('library_list_tags');
  } catch (error) {
    throw new Error(toErrorMessage(error, '读取文献标签失败'));
  }
}

export function recordLibraryPaperRead(paperId: string): Promise<void> {
  return invoke('library_record_paper_read', { paperId });
}

export async function createLibraryCategory(
  request: CreateCategoryRequest,
): Promise<LiteratureCategory> {
  try {
    return await invoke<LiteratureCategory>('library_create_category', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '创建分类失败'));
  }
}

export async function updateLibraryCategory(
  request: UpdateCategoryRequest,
): Promise<LiteratureCategory> {
  try {
    return await invoke<LiteratureCategory>('library_update_category', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '更新分类失败'));
  }
}

export async function moveLibraryCategory(
  request: MoveCategoryRequest,
): Promise<LiteratureCategory> {
  try {
    return await invoke<LiteratureCategory>('library_move_category', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '移动分类失败'));
  }
}

export async function reorderLibraryCategories(
  request: import('../types/library').ReorderCategoriesRequest,
): Promise<LiteratureCategory[]> {
  try {
    return await invoke<LiteratureCategory[]>('library_reorder_categories', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '保存分类排序失败'));
  }
}

export async function deleteLibraryCategory(
  categoryId: string,
  expectedPath?: import('../features/agent/buddyActions').FolderPath,
): Promise<void> {
  try {
    await invoke('library_delete_category', { categoryId, expectedPath });
  } catch (error) {
    throw new Error(toErrorMessage(error, '删除分类失败'));
  }
}

export async function listLibraryPapers(
  request: ListPapersRequest = {},
): Promise<LiteraturePaper[]> {
  try {
    return await invoke<LiteraturePaper[]>('library_list_papers', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '读取文献列表失败'));
  }
}

export async function reorderLibraryPapers(
  request: ReorderPapersRequest,
): Promise<void> {
  try {
    await invoke('library_reorder_papers', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '保存文献排序失败'));
  }
}

export async function importPdfsToLibrary(
  request: ImportPdfRequest,
): Promise<ImportedPdfResult[]> {
  try {
    return await invoke<ImportedPdfResult[]>('library_import_pdfs', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '导入 PDF 失败'));
  }
}

export async function assignPaperToLibraryCategory(
  request: AssignPaperCategoryRequest,
): Promise<LiteraturePaper> {
  try {
    return await invoke<LiteraturePaper>('library_assign_paper_category', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '移动文献到分类失败'));
  }
}

export type CitationResult = { count: number; identity: string; url?: string };

export async function fetchLibraryCitations(
  request: { paperIds?: string[] } = {},
): Promise<Record<string, CitationResult>> {
  try {
    return await invoke<Record<string, CitationResult>>('library_fetch_citations', { request });
  } catch {
    return {};
  }
}

export async function getIndexedTextLengths() {
  return invoke<Record<string, number>>('library_indexed_text_lengths');
}

export interface MetadataRefreshResult {
  checked: number;
  updated: number;
  authorsUpdated: number;
  venuesUpdated: number;
  doisUpdated: number;
  missed: number;
  failed: number;
  checkedPaperIds: string[];
  failedPaperIds?: string[];
  reviewPaperIds: string[];
}

export async function resolveLibraryVenues(
  request: { paperIds?: string[]; force?: boolean } = {},
): Promise<MetadataRefreshResult> {
  try {
    return await invoke<MetadataRefreshResult>(
      'library_resolve_venues',
      { request },
    );
  } catch (error) {
    throw new Error(toErrorMessage(error, '检索会议期刊收录失败'));
  }
}

export async function updateLibraryPaper(
  request: UpdatePaperRequest,
): Promise<LiteraturePaper & { remarkConflict?: boolean }> {
  try {
    return await invoke<LiteraturePaper>('library_update_paper', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '更新文献信息失败'));
  }
}

export async function deleteLibraryPaper(
  request: DeletePaperRequest,
): Promise<void> {
  try {
    await invoke('library_delete_paper', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '删除文献记录失败'));
  }
}

type AttachPdfResult =
  | { status: 'saved' | 'present' | 'duplicate' | 'occupied'; paper: LiteraturePaper }
  | { status: 'missing' | 'invalid' | 'edited' | 'changed' | 'moved' };

export function attachLibraryPdf(paper: LiteraturePaper, sourcePath: string, contentHash: string) {
  return invoke<AttachPdfResult>('library_attach_pdf', {
    request: { paperId: paper.id, title: paper.title, doi: paper.doi, sourcePath, contentHash },
  });
}

export async function relocateLibraryAttachment(
  request: RelocateAttachmentRequest,
): Promise<LiteratureAttachment> {
  try {
    return await invoke<LiteratureAttachment>('library_relocate_attachment', { request });
  } catch (error) {
    throw new Error(toErrorMessage(error, '重新定位 PDF 文件失败'));
  }
}

export async function getLibraryPaperReferences(paperId: string): Promise<PaperReference[]> {
  try {
    return await invoke<PaperReference[]>('library_get_paper_references', { paperId });
  } catch (error) {
    throw new Error(toErrorMessage(error, '读取参考文献缓存失败'));
  }
}

export async function fetchLibraryPaperReferences(
  paperId: string,
  force = false,
): Promise<FetchPaperReferencesResult> {
  try {
    return await invoke<FetchPaperReferencesResult>('library_fetch_paper_references', { paperId, force });
  } catch (error) {
    throw new Error(toErrorMessage(error, '同步参考文献失败'));
  }
}

export async function fetchAllLibraryReferences(force = false): Promise<FetchAllReferencesResult> {
  try {
    return await invoke<FetchAllReferencesResult>('library_fetch_all_references', { force });
  } catch (error) {
    throw new Error(toErrorMessage(error, '批量同步参考文献失败'));
  }
}

export async function quickAddLibraryIdentifier(request: {
  input: string;
  categoryId?: string | null;
}): Promise<{ duplicated: boolean; paper: LiteraturePaper; downloadedPdf: boolean }> {
  try {
    return await invoke<{ duplicated: boolean; paper: LiteraturePaper; downloadedPdf: boolean }>(
      'library_quick_add_identifier',
      { request },
    );
  } catch (error) {
    throw new Error(toErrorMessage(error, '通过链接添加文献失败'));
  }
}

export async function indexLibraryPaperText(
  paperId: string,
  text: string,
): Promise<{ ok: boolean }> {
  try {
    return await invoke<{ ok: boolean }>('library_index_paper_text', { paperId, text });
  } catch {
    return { ok: false };
  }
}

export async function getIndexedLibraryPaperIds(): Promise<string[]> {
  try {
    return (await invoke<string[]>('library_get_indexed_paper_ids')) ?? [];
  } catch {
    return [];
  }
}

export async function searchLibraryFulltext(
  query: string,
  limit = 80,
  paperIds?: string[],
): Promise<Array<{ paperId: string; snippet: string }>> {
  try {
    return (await invoke<Array<{ paperId: string; snippet: string }>>('library_search_fulltext', {
      query,
      limit,
      paperIds,
    })) ?? [];
  } catch {
    return [];
  }
}

export async function getLibraryUiMeta<T = unknown>(key: string): Promise<T | null> {
  try {
    return (await invoke<T | null>('library_get_ui_meta', { key })) ?? null;
  } catch {
    return null;
  }
}

export async function setLibraryUiMeta(key: string, value: unknown): Promise<boolean> {
  try {
    const res = await invoke<{ ok: boolean }>('library_set_ui_meta', { key, value });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function listenLibraryReferenceProgress(
  handler: (progress: LibraryReferenceProgress) => void,
): Promise<() => void> {
  return listen<LibraryReferenceProgress>(LIBRARY_REFERENCE_PROGRESS_EVENT, ({ payload }) => {
    if (payload) {
      handler(payload);
    }
  });
}
