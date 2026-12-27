import { extractArxivId, isPreprintDoi, isPreprintVenue, normalizeDoi } from '../../../electron/backend/publicationIdentifiers.mjs';
import { expandsVenue } from '../../../electron/backend/venueIdentity.mjs';
import type { LocalPdfMetadataPreview, MetadataLookupRequest, MetadataLookupResult } from '../../types/metadata';
import { getFileNameFromPath } from '../../utils/text.ts';
import type { ImportDraftItem } from './importTypes';

const GENERIC_TITLE_TOKENS = [
  'untitled',
  'document',
  'article',
  'paper',
  'pdf',
  'download',
  '中国知网',
  'cnki',
];

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function normalizeTitleKey(value: string): string {
  return normalizeWhitespace(value)
    .toLocaleLowerCase()
    .replace(/\.pdf$/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function normalizeAuthors(authors: string[]): string {
  return authors
    .map((author) => normalizeWhitespace(author))
    .filter(Boolean)
    .join(', ');
}

function hasValue(value: string | null | undefined): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function draftText(value: string | null | undefined): string {
  return typeof value === 'string' ? value : '';
}

function titleLooksGeneric(title: string): boolean {
  const normalized = normalizeWhitespace(title).toLocaleLowerCase();

  if (!normalized || normalized.length < 6) {
    return true;
  }

  return GENERIC_TITLE_TOKENS.includes(normalized) || /^(?:untitled|paper|article|document|download)(?:[\s._-]*\d+)+$/.test(normalized);
}

export function canAutoReplaceTitle(currentTitle: string, path: string): boolean {
  const normalizedCurrent = normalizeTitleKey(currentTitle);

  if (!normalizedCurrent) {
    return true;
  }

  return (
    normalizedCurrent === normalizeTitleKey(titleFromPdfPath(path)) ||
    titleLooksGeneric(currentTitle)
  );
}

function selectTitle(
  currentTitle: string,
  path: string,
  candidateTitle: string | null | undefined,
): string {
  if (!hasValue(candidateTitle)) {
    return currentTitle;
  }

  const normalizedCandidate = normalizeWhitespace(candidateTitle);

  if (normalizeTitleKey(currentTitle) === normalizeTitleKey(normalizedCandidate)) {
    return normalizedCandidate;
  }

  return canAutoReplaceTitle(currentTitle, path) ? normalizedCandidate : currentTitle;
}

export function titleFromPdfPath(path: string): string {
  return getFileNameFromPath(path).replace(/\.pdf$/i, '') || 'Untitled PDF';
}

export function importLookupRequest(draft: ImportDraftItem): MetadataLookupRequest {
  const doi = draft.doi.trim();
  const url = draftText(draft.url).trim();
  const identified = normalizeDoi(doi || url) || extractArxivId(doi, url);
  const title = draft.title.trim() || titleFromPdfPath(draft.path);
  // A download filename should not veto a DOI lookup or be sent as a search query.
  const filename = normalizeTitleKey(title) === normalizeTitleKey(titleFromPdfPath(draft.path));
  return {
    doi: doi || null,
    title: (identified && filename) || titleLooksGeneric(title) ? null : title,
    authors: draft.authors.split(/[,;，；]/).map(name => name.trim()).filter(Boolean),
    year: draft.year || null,
    publication: draft.publication,
    url: url || null,
  };
}

export function sameImportIdentity(a: ImportDraftItem, b: ImportDraftItem): boolean {
  return a.path === b.path && a.title === b.title && a.doi === b.doi && a.url === b.url &&
    a.publication === b.publication && a.authors === b.authors && a.year === b.year;
}

export function mergeLocalPdfMetadataIntoDraft(
  draft: ImportDraftItem,
  metadata: LocalPdfMetadataPreview,
): ImportDraftItem {
  const nextAuthors = normalizeAuthors(metadata.authors);

  return {
    ...draft,
    title: selectTitle(draft.title, draft.path, metadata.title),
    authors: draft.authors.trim() || nextAuthors || draft.authors,
    year: draft.year.trim() || normalizeWhitespace(metadata.year ?? '') || draft.year,
    publication:
      draft.publication.trim() ||
      normalizeWhitespace(metadata.publication ?? '') ||
      draft.publication,
    doi: draft.doi.trim() || normalizeWhitespace(metadata.doi ?? '') || draft.doi,
    url: draftText(draft.url).trim() || metadata.url || draftText(draft.url),
  };
}

export function mergeRemoteMetadataIntoDraft(
  draft: ImportDraftItem,
  metadata: MetadataLookupResult,
): ImportDraftItem {
  if (metadata.reviewReason) return draft;
  const nextAuthors = normalizeAuthors(metadata.authors);
  const currentDoi = normalizeDoi(draft.doi);
  const nextDoi = normalizeDoi(metadata.doi);
  const upgrade = metadata.kind === 'published' && nextDoi && !isPreprintDoi(nextDoi) &&
    (isPreprintDoi(currentDoi) || isPreprintVenue(draft.publication) || extractArxivId('', draft.url)) &&
    (!currentDoi || isPreprintDoi(currentDoi) || currentDoi === nextDoi);
  if (currentDoi && nextDoi && currentDoi !== nextDoi && !upgrade) return draft;
  const expand = metadata.kind === 'published' && metadata.match?.doi &&
    expandsVenue(draft.publication,metadata.publication);
  const publication = normalizeWhitespace(metadata.publication ?? '');
  const year = normalizeWhitespace(metadata.year ?? '');
  const url = normalizeWhitespace(metadata.url ?? '');

  return {
    ...draft,
    title: selectTitle(draft.title, draft.path, metadata.title),
    authors: draft.authors.trim() || nextAuthors || draft.authors,
    year: year && (!draft.year.trim() || (upgrade && Number(year) > Number(draft.year))) ? year : draft.year,
    publication: publication && (!draft.publication.trim() || upgrade || expand) ? publication : draft.publication,
    doi: nextDoi && (!draft.doi.trim() || upgrade) ? nextDoi : draft.doi,
    url: url && (!draftText(draft.url).trim() || upgrade && extractArxivId('',draft.url)) ? url : draftText(draft.url),
    abstractText:
      draftText(draft.abstractText).trim() ||
      normalizeWhitespace(metadata.abstractText ?? '') ||
      draftText(draft.abstractText),
  };
}
