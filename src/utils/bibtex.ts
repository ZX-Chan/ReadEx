import type { LiteraturePaper } from '../types/library';

const CONFERENCE_PATTERN =
  /\b(proceedings|proc\.?|conference|conf\.?|symposium|symp\.?|workshop|icse|fse|esec|issta|ase|msr|saner|icsme|popl|pldi|oopsla|icfp|s&p|sp|ccs|usenix|ndss|eurosp|neurips|nips|icml|iclr|cvpr|iccv|eccv|acl|emnlp|naacl|coling|aaai|ijcai|kdd|www|sigir|recsys|sigmod|vldb|icde|pods|icmr|mm|icme|mmsys|osdi|sosp|nsdi|eurosys|atc|fast|asplos|isca|micro|hpca|chi|uist|cscw|siggraph|mobisys|mobicom|infocom|sigcomm|conext|imc|sc|hpdc|ppopp|cav|lics|dac|iccad)\b/i;

const PREPRINT_PATTERN = /\b(arxiv|corr|biorxiv|medrxiv|ssrn|preprint|techrxiv)\b/i;

const TITLE_STOP_WORDS = new Set([
  'a', 'an', 'the', 'of', 'in', 'on', 'for', 'to', 'and', 'or', 'with', 'via', 'from', 'by', 'at', 'as', 'is', 'are', 'towards', 'toward', 'using', 'based',
]);

function normalizeAsciiSlug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function sanitizeField(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function isUsableExternalUrl(value: string | null | undefined): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\/(?:www\.)?openalex\.org\/W\d+\b/i.test(trimmed)) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : '';
}

function extractFirstTitleWord(title: string): string {
  const words = title.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  for (const word of words) {
    const slug = normalizeAsciiSlug(word);
    if (slug && !TITLE_STOP_WORDS.has(slug)) {
      return slug.slice(0, 18);
    }
  }
  return normalizeAsciiSlug(words[0] ?? '') || 'paper';
}

export function buildBibtexKey(paper: LiteraturePaper, usedKeys?: Set<string>): string {
  const rawLastName = paper.authors?.[0]?.name?.trim().split(/\s+/).pop() ?? '';
  const authorSlug = normalizeAsciiSlug(rawLastName) || 'paper';
  const yearSlug = (paper.year ?? '').trim().replace(/[^0-9]/g, '').slice(0, 4) || 'nd';
  const wordSlug = extractFirstTitleWord(paper.title ?? '');
  const baseKey = `${authorSlug}${yearSlug}${wordSlug}`;

  if (!usedKeys) {
    return baseKey;
  }

  let candidate = baseKey;
  let suffixIndex = 1;
  while (usedKeys.has(candidate)) {
    const letter = suffixIndex <= 25 ? String.fromCharCode(97 + suffixIndex) : `_${suffixIndex}`;
    candidate = `${baseKey}${letter}`;
    suffixIndex += 1;
  }
  usedKeys.add(candidate);
  return candidate;
}

function deduplicateExistingCitationKey(rawCitation: string, usedKeys?: Set<string>): string {
  if (!usedKeys) return rawCitation;
  const match = rawCitation.match(/^(@[a-zA-Z]+\s*\{\s*)([^,\s]+)(\s*,)/);
  if (!match) return rawCitation;
  const [, prefix, originalKey, comma] = match;
  let key = originalKey;
  let suffixIndex = 1;
  while (usedKeys.has(key)) {
    const letter = suffixIndex <= 25 ? String.fromCharCode(97 + suffixIndex) : `_${suffixIndex}`;
    key = `${originalKey}${letter}`;
    suffixIndex += 1;
  }
  usedKeys.add(key);
  if (key === originalKey) return rawCitation;
  return `${prefix}${key}${comma}${rawCitation.slice(match[0].length)}`;
}

export function formatBibtexCitation(paper: LiteraturePaper, usedKeys?: Set<string>): string {
  const existing = paper.citation?.trim() ?? '';
  if (/^@[a-zA-Z]+\s*\{[\s\S]*\}$/.test(existing)) {
    return deduplicateExistingCitationKey(existing, usedKeys);
  }

  const venue = sanitizeField(paper.publication ?? '');
  const isPreprint = !venue || PREPRINT_PATTERN.test(venue);
  const isConference = Boolean(venue) && !isPreprint && CONFERENCE_PATTERN.test(venue);
  const entryType = isConference ? 'inproceedings' : isPreprint ? 'misc' : 'article';
  const key = buildBibtexKey(paper, usedKeys);
  const title = sanitizeField(paper.title ?? '') || 'Untitled';
  const authors = (paper.authors ?? [])
    .map((author) => sanitizeField(author.name))
    .filter(Boolean)
    .join(' and ') || 'Unknown';
  const year = sanitizeField(paper.year ?? '');
  const doi = sanitizeField(paper.doi ?? '').replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '');
  const url = isUsableExternalUrl(paper.url);

  const lines = [
    `@${entryType}{${key},`,
    `  title = {${title}},`,
    `  author = {${authors}},`,
  ];

  if (venue && !isPreprint) {
    lines.push(`  ${isConference ? 'booktitle' : 'journal'} = {${venue}},`);
  } else if (venue) {
    lines.push(`  note = {${venue}},`);
  }

  if (year) {
    lines.push(`  year = {${year}},`);
  }
  if (doi) {
    lines.push(`  doi = {${doi}},`);
  }
  if (url && (!doi || !url.toLowerCase().includes(doi.toLowerCase()))) {
    lines.push(`  url = {${url}},`);
  }

  lines.push('}');
  return lines.join('\n');
}

export function buildBibtexFileContent(papers: LiteraturePaper[]): string {
  const usedKeys = new Set<string>();
  const entries = papers.map((paper) => formatBibtexCitation(paper, usedKeys));
  return entries.length > 0 ? `${entries.join('\n\n')}\n` : '';
}

export function sanitizeBibFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${cleaned || 'readex-references'}.bib`;
}

export function downloadBibtexFile(filename: string, content: string): void {
  const safeName = filename.toLowerCase().endsWith('.bib') ? filename : sanitizeBibFilename(filename);
  const blob = new Blob([content], { type: 'application/x-bibtex;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
