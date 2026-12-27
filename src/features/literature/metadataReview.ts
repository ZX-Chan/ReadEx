import { isPreprintDoi, isPreprintVenue } from '../../../electron/backend/publicationIdentifiers.mjs';
import type { LiteraturePaper, UpdatePaperRequest } from '../../types/library';
import { expandsVenue } from '../../../electron/backend/venueIdentity.mjs';
import type { MetadataLookupResult } from '../../types/metadata';

export const metadataKeys = ['publication','doi','year','authors','title','url','abstractText'] as const;
export type MetadataKey = (typeof metadataKeys)[number];

export { isPreprintDoi as preprintDoi };

export function metadataRows(paper: LiteraturePaper, hit: MetadataLookupResult) {
  const currentPreprint = isPreprintDoi(paper.doi) || isPreprintVenue(paper.publication);
  const upgrade = currentPreprint && hit.kind === 'published' && Boolean(hit.doi);
  return metadataKeys.flatMap((key) => {
    const before = key === 'authors' ? paper.authors.map((a) => a.name).join(', ') : paper[key]?.trim() || '';
    const after = key === 'authors' ? hit.authors.join(', ') : hit[key]?.trim() || '';
    if (!after || before === after || key === 'doi' && before.toLowerCase() === after.toLowerCase()) return [];
    const updatePreprint = upgrade && (key === 'publication' ||
      key === 'doi' && isPreprintDoi(before) ||
      key === 'url' && /^https?:\/\/(?:www\.)?arxiv\.org\//i.test(before) ||
      key === 'year' && Number(after) > Number(before));
    const expanded = key === 'publication' && hit.match?.doi && expandsVenue(before, after);
    return [{ key, before, after, suggested: !hit.reviewReason && (!before || updatePreprint || expanded) }];
  });
}

export function reviewPatch(paper: LiteraturePaper, hit: MetadataLookupResult, keys: Set<MetadataKey>) {
  const patch: UpdatePaperRequest = {paperId: paper.id, expectedUpdatedAt: paper.updatedAt};
  for (const {key,after} of metadataRows(paper, hit)) {
    if (!keys.has(key)) continue;
    if (key === 'authors') patch.authors = hit.authors.map((name) => name.trim()).filter(Boolean);
    else patch[key] = after;
  }
  return patch;
}

export function metadataSourceName(source: string) {
  const names: Record<string, string> = {
    crossref: 'Crossref', datacite: 'DataCite', openalex: 'OpenAlex',
    openreview: 'OpenReview', arxiv: 'arXiv', dblp: 'DBLP',
  };
  return source.split('+').map((part) => names[part] || part).join(' · ');
}
