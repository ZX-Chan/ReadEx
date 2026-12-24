export type ParsedPaperIdentifier =
  | { kind: 'arxiv'; id: string; pdfUrl: string; absUrl: string }
  | { kind: 'doi'; id: string; doiUrl: string };

const ARXIV_URL_PATTERN = /arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?/i;
const ARXIV_OLD_URL_PATTERN = /arxiv\.org\/(?:abs|pdf)\/([a-z-]+(?:\.[a-z-]+)?\/\d{7})(?:v\d+)?(?:\.pdf)?/i;
const ARXIV_PREFIX_PATTERN = /^arxiv:\s*(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})(?:v\d+)?$/i;
const ARXIV_BARE_PATTERN = /^(\d{4}\.\d{4,5})(?:v\d+)?$/i;
const DOI_PATTERN = /(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[^\s"'<>]+)/i;

export function parseQuickAddIdentifier(input: string): ParsedPaperIdentifier | null {
  const raw = String(input ?? '').trim();
  if (!raw) return null;

  const arxivMatch =
    raw.match(ARXIV_URL_PATTERN) ??
    raw.match(ARXIV_OLD_URL_PATTERN) ??
    raw.match(ARXIV_PREFIX_PATTERN) ??
    raw.match(ARXIV_BARE_PATTERN);
  if (arxivMatch?.[1]) {
    const id = arxivMatch[1].trim();
    return {
      kind: 'arxiv',
      id,
      pdfUrl: `https://arxiv.org/pdf/${id}.pdf`,
      absUrl: `https://arxiv.org/abs/${id}`,
    };
  }

  const doiMatch = raw.match(DOI_PATTERN);
  if (doiMatch?.[1]) {
    const id = doiMatch[1].replace(/[.,;)\]]+$/, '').trim();
    if (id.length >= 7) {
      return {
        kind: 'doi',
        id,
        doiUrl: `https://doi.org/${id}`,
      };
    }
  }

  return null;
}
