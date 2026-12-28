import { anthologyUrlId } from '../../electron/backend/proceedings.mjs';
import { extractArxivId, normalizeDoi } from '../../electron/backend/publicationIdentifiers.mjs';

const references = /^(?:\d{1,2}(?:\.\d+)*[.)、]?\s*)?(?:references(?:\s+and\s+notes)?|bibliography|literature cited|参考文献|參考文獻)\s*[:：.]?$/i;
const doiPrefix = /^(?:article\s+)?(?:doi|digital object identifier)\s*[:：]?\s*/i;
const identifier = /(?:https?:\/\/(?:dx\.)?doi\.org\/)?10\.\d{4,9}(?:\/|%2f)[\w.!$&'()*+,;=:%@/?#~-]+/ig;
const arxiv = /^(?:arxiv\s*:\s*|https?:\/\/(?:www\.)?arxiv\.org\/(?:abs|pdf|html)\/)(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})(?:v\d+)?(?:\.pdf)?(?=\s|\[|$)/i;

function tidy(value: string): string {
  return value.replace(/[\u00ad\u200b]/g, '').replace(/\s+/g, ' ').trim();
}

// Only trust an identifier in a structured field or at the start of its own
// line. Inline citations in the abstract and references may describe any paper.
export function extractPdfIdentifiers(lines: string[], fields: string[] = []) {
  const dois = new Set<string>();
  const preprints = new Set<string>();
  const anthology = new Set<string>();
  const collect = (line: string) => {
    const volume = anthologyUrlId(line);
    if (volume) anthology.add(volume);
    const id = line.match(arxiv)?.[1];
    if (id) preprints.add(id);
    const value = line.replace(/^[([<]\s*/, '').replace(doiPrefix, '');
    const found = [...value.matchAll(identifier)];
    if (found[0]?.index !== 0) return;
    for (const [token] of found) {
      const doi = normalizeDoi(token);
      if (doi) dois.add(doi);
    }
  };
  for (const field of fields) collect(tidy(field));
  for (let i = 0; i < lines.length; i++) {
    let line = tidy(lines[i]);
    if (references.test(line)) break;
    // Some PDFs wrap exactly after the resolver URL or registrant prefix.
    if (/^(?:https?:\/\/(?:dx\.)?doi\.org\/(?:10\.\d{4,9}\/)?|10\.\d{4,9}\/)$/i.test(line.replace(doiPrefix, ''))) {
      const next = tidy(lines[i + 1] ?? '');
      if (next && !references.test(next) && !/\s/.test(next)) line += next;
      else continue;
    }
    collect(line);
  }
  const doi = dois.size === 1 ? [...dois][0] : null;
  const arxivId = preprints.size === 1 ? [...preprints][0] : '';
  // A catalog link is a hint for the resolver. Do not manufacture an identifier.
  const volume = anthology.size === 1 && !preprints.size ? [...anthology][0] : '';
  const url = volume && (!dois.size || doi === '10.18653/v1/' + volume)
    ? 'https://aclanthology.org/' + volume + '/'
    : arxivId && !anthology.size && (!dois.size || extractArxivId(doi) === arxivId)
      ? 'https://arxiv.org/abs/' + arxivId : null;
  return {doi, url};
}

export function pdfPublication(name: string, subject: string): string | null {
  const title = tidy(name) || tidy(subject);
  if (!title || title.length > 220 || /^(?:abstract|keywords?|摘要|关键词|arxiv:)|https?:\/\/|\b10\.\d{4,9}\//i.test(title)) return null;
  // PDF Subject frequently contains the abstract, keywords or a subject taxonomy.
  return tidy(name) || /\b(?:journal|transactions|proceedings|conference|congress|symposium|workshop|letters)\b|学报|期刊|国际会议/i.test(title)
    ? title : null;
}

// An advisory for a human comparing a local file. Never use a title
// extracted from a file name to contradict an existing record.
export function attachmentTitleDiffers(saved: string, detected: string | null, fileName: string) {
  const key = (title: string) => title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const original = key(saved);
  const pdf = key(detected ?? '');
  if (!original || !pdf || pdf === key(fileName.replace(/\.pdf$/i, ''))) return false;
  return original !== pdf;
}
