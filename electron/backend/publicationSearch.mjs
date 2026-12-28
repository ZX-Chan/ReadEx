import { extractArxivId, normalizeDoi } from './publicationIdentifiers.mjs';
import { anthologyDoiHint, anthologyUrlId } from './proceedings.mjs';

// Keys here are for comparisons only. An Anthology URL is never a license
// to save a constructed DOI or assign a conference ranking.
export function publicationSearch(input) {
  const raw = String(input ?? '').trim();
  if (!raw || /\s/.test(raw.replace(/^(?:doi|arxiv)\s*[:：]\s*/i, ''))) return null;
  const arxiv = extractArxivId(raw).toLowerCase();
  if (arxiv) return { kind: 'arXiv', key: arxiv, needle: arxiv };
  const anthology = anthologyUrlId(raw);
  if (anthology) return { kind: 'ACL Anthology', key: anthologyDoiHint(raw), needle: anthology };
  const doi = normalizeDoi(raw);
  return doi ? { kind: 'DOI', key: doi, needle: doi } : null;
}

export function matchesPublication(paper, lookup) {
  if (!lookup) return false;
  if (lookup.kind === 'arXiv') {
    return extractArxivId(paper.doi, paper.url).toLowerCase() === lookup.key;
  }
  const registered = normalizeDoi(paper.doi);
  if (registered) return registered === lookup.key;
  const linked = normalizeDoi(paper.url) || anthologyDoiHint(paper.url);
  return linked === lookup.key;
}
