// Pure helpers for PDF import, catalog matching and metadata review.
export function displayDoi(value) {
  let input = String(value ?? '').trim().replace(/^[\s(<[]+/, '').replace(/^doi\s*[:：]\s*/i, '');
  if (/^https?:\/\/(?:dx\.)?doi\.org\//i.test(input)) {
    try { input = decodeURIComponent(new URL(input).pathname.slice(1)); } catch { return ''; }
  }
  input = input.trim().replace(/[.,;:。，；]+$/u, '');
  for (const [open, close] of [['(', ')'], ['[', ']'], ['<', '>']]) {
    while (input.endsWith(close) && input.split(close).length > input.split(open).length) {
      input = input.slice(0, -1);
    }
  }
  return /^10\.\d{4,9}\/[^\s"<>]+$/i.test(input) ? input : '';
}

export function normalizeDoi(value) {
  return displayDoi(value).toLowerCase();
}

// A different DOI invalidates the cached citation count of an edited record.
export function citationIdentity(paper) {
  const doi = normalizeDoi(paper?.doi);
  if (doi) return 'doi:' + doi;
  const authors = (paper?.authors || []).map(a => typeof a === 'string' ? a : a?.name);
  return JSON.stringify([paper?.title, paper?.year, authors]).toLowerCase();
}

export function extractArxivId(doi, url) {
  const id = /^(?:arxiv\s*:\s*|10\.48550\/arxiv\.|https?:\/\/(?:www\.|export\.)?arxiv\.org\/(?:abs|pdf|html)\/)?(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})(?:v\d+)?(?:\.pdf)?(?:[?#].*)?$/i;
  for (const input of [doi, url]) {
    const raw = String(input ?? '').trim();
    const match = (normalizeDoi(raw) || raw).match(id);
    if (match) return match[1];
  }
  return '';
}

export function isPreprintVenue(value) {
  return /^(?:arxiv(?:\.org)?\b|corr\b|biorxiv\b|medrxiv\b|ssrn\b|chemrxiv\b|preprint\b|research square\b)/i.test(String(value ?? '').trim());
}

export function isPreprintDoi(doi) {
  return /^(?:10\.48550\/arxiv\.|10\.1101\/|10\.2139\/ssrn\.)/i.test(normalizeDoi(doi));
}
