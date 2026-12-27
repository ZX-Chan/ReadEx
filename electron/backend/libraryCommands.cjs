const fsp = require('node:fs/promises');
const path = require('node:path');
const {
  attachCategoryCounts,
  normalizeAuthor,
  normalizeTag,
  paperMatches,
  sortPapers,
} = require('./libraryStore.cjs');
const { recordLocalTombstones } = require('./syncTombstones.cjs');
const { appFetch } = require('./networkFetch.cjs');
const {
  cleanString,
  ensureFile,
  fileNameFromPath,
  hashBytes,
  hashFile,
  id,
  isPdf,
  now,
  readRequestJson,
  safeFileName,
} = require('./utils.cjs');

const OPENALEX_API_BASE = 'https://api.openalex.org';
const LIBRARY_REFERENCE_PROGRESS_EVENT = 'paperquay://library-reference-progress';
const MAX_CROSSREF_REFERENCES_PER_PAPER = 200;

function comparablePath(filePath) {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSamePath(left, right) {
  return comparablePath(left) === comparablePath(right);
}

function isSubPath(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function pathExists(filePath) {
  return fsp.access(filePath).then(() => true).catch(() => false);
}

async function copyFileIfNeeded(sourcePath, targetPath) {
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });

  if (await pathExists(targetPath)) {
    return false;
  }

  await fsp.copyFile(sourcePath, targetPath);
  return true;
}

async function migrateLibraryStorageDirectory(library, previousStorageDir, nextStorageDir) {
  const previousDir = cleanString(previousStorageDir);
  const targetDir = cleanString(nextStorageDir);

  if (!previousDir || !targetDir || isSamePath(previousDir, targetDir)) {
    return { copiedFiles: 0, updatedAttachments: 0 };
  }

  await fsp.mkdir(targetDir, { recursive: true });
  let copiedFiles = 0;
  let updatedAttachments = 0;

  const canCopyWholeDirectory =
    !isSubPath(previousDir, targetDir) &&
    !isSubPath(targetDir, previousDir);

  if (canCopyWholeDirectory && await pathExists(previousDir)) {
    await fsp.cp(previousDir, targetDir, {
      recursive: true,
      force: false,
      errorOnExist: false,
    });
  }

  for (const paper of library.papers) {
    for (const attachment of paper.attachments ?? []) {
      if (!attachment?.storedPath) {
        continue;
      }

      const storedPath = attachment.storedPath;
      const relativePath = cleanString(attachment.relativePath) ||
        (isSubPath(previousDir, storedPath) ? path.relative(previousDir, storedPath) : '');

      if (!relativePath || !isSubPath(previousDir, storedPath)) {
        continue;
      }

      const nextPath = path.join(targetDir, relativePath);

      if (!isSamePath(storedPath, nextPath)) {
        if (await pathExists(storedPath)) {
          copiedFiles += await copyFileIfNeeded(storedPath, nextPath) ? 1 : 0;
        }

        attachment.storedPath = nextPath;
        attachment.relativePath = relativePath;
        attachment.fileName = attachment.fileName || fileNameFromPath(nextPath);
        attachment.missing = !(await pathExists(nextPath));
        updatedAttachments += 1;
        paper.updatedAt = now();
      }
    }
  }

  return { copiedFiles, updatedAttachments };
}

function normalizeDoi(value) {
  return cleanString(value)
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, '')
    .replace(/^doi:/i, '')
    .trim()
    .toLowerCase();
}

function decodeHtmlEntities(value) {
  return String(value ?? '')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : _;
    });
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return decodeHtmlEntities(value.trim());
    }

    if (Array.isArray(value)) {
      const nextValue = value.find((item) => typeof item === 'string' && item.trim());
      if (nextValue) return decodeHtmlEntities(nextValue.trim());
    }
  }

  return null;
}

function normalizeYear(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  const text = cleanString(value);
  const match = text.match(/\b(18|19|20|21)\d{2}\b/);
  return match?.[0] ?? null;
}

function doiUrl(doi) {
  const normalized = normalizeDoi(doi);
  return normalized ? `https://doi.org/${normalized}` : '';
}

function normalizeTitleForMatching(value) {
  return cleanString(value)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function titleTokens(value) {
  return normalizeTitleForMatching(value)
    .split(' ')
    .filter((token) => token.length > 1);
}

function diceCoefficient(left, right) {
  const leftTokens = titleTokens(left);
  const rightTokens = titleTokens(right);

  if (leftTokens.length === 0 || rightTokens.length === 0) {
    return 0;
  }

  const rightCounts = new Map();
  for (const token of rightTokens) {
    rightCounts.set(token, (rightCounts.get(token) ?? 0) + 1);
  }

  let matches = 0;
  for (const token of leftTokens) {
    const count = rightCounts.get(token) ?? 0;
    if (count <= 0) continue;
    matches += 1;
    rightCounts.set(token, count - 1);
  }

  return (2 * matches) / (leftTokens.length + rightTokens.length);
}

function titleSimilarity(left, right) {
  const normalizedLeft = normalizeTitleForMatching(left);
  const normalizedRight = normalizeTitleForMatching(right);

  if (!normalizedLeft || !normalizedRight) {
    return 0;
  }

  if (normalizedLeft === normalizedRight) {
    return 1;
  }

  return diceCoefficient(normalizedLeft, normalizedRight);
}

const STRICT_TITLE_MATCH_THRESHOLD = 0.9;
const DOI_CONTRADICTION_THRESHOLD = 0.72;

function stripAuthorPlaceholderSuffix(value) {
  return decodeHtmlEntities(cleanString(value))
    .replace(/\b(?:et\s+al\.?|and\s+others)\b/gi, '')
    .replace(/[,;.\s]+$/g, '')
    .trim();
}

function isPlaceholderAuthorName(value) {
  const cleaned = stripAuthorPlaceholderSuffix(value).toLowerCase();
  if (!cleaned) return true;
  return /^(?:anonymous(?:\s+authors?)?|unknown(?:\s+authors?)?|n\/?a|none|author)$/.test(cleaned);
}

function hasIncompleteAuthors(authors) {
  if (!Array.isArray(authors) || authors.length === 0) return true;
  const rawNames = authors
    .map((entry) => (typeof entry === 'string' ? entry : entry?.name || entry?.family || ''))
    .map(cleanString)
    .filter(Boolean);
  if (rawNames.length === 0) return true;
  if (rawNames.every(isPlaceholderAuthorName)) return true;
  if (rawNames.length === 1 && /\bet\s+al\.?\b/i.test(rawNames[0])) return true;
  return false;
}

function extractAuthorLastNames(authors) {
  if (!Array.isArray(authors)) return [];
  const names = [];
  for (const entry of authors) {
    const raw =
      typeof entry === 'string'
        ? entry
        : entry?.family || entry?.name || entry?.author?.display_name || entry?.text || '';
    const cleaned = stripAuthorPlaceholderSuffix(raw);
    if (!cleaned || isPlaceholderAuthorName(cleaned)) continue;
    const parts = cleaned.replace(/[,;]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    const last = (parts[parts.length - 1] || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
    if (last.length >= 2) {
      names.push(last);
    }
  }
  return [...new Set(names)];
}

function hasAuthorOverlap(localAuthors, candidateAuthors) {
  const local = extractAuthorLastNames(localAuthors);
  const candidate = extractAuthorLastNames(candidateAuthors);
  if (local.length === 0 || candidate.length === 0) {
    return true;
  }
  const candidateSet = new Set(candidate);
  return local.some((name) => candidateSet.has(name));
}

function parseNumericYear(value) {
  const text = cleanString(value);
  const match = text.match(/\b((?:19|20)\d{2})\b/);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  return Number.isFinite(year) ? year : null;
}

function isYearPlausible(localYear, candidateYear) {
  const local = parseNumericYear(localYear);
  const candidate = parseNumericYear(candidateYear);
  if (!local || !candidate) return true;
  return candidate >= local - 2 && candidate <= local + 3;
}

function extractVenueYear(venue) {
  const text = cleanString(venue);
  if (!text) return null;
  const fourDigit = text.match(/\b((?:19|20)\d{2})\b/);
  if (fourDigit) return Number.parseInt(fourDigit[1], 10);
  const apos = text.match(/['’](\d{2})\b/);
  if (apos) {
    const yy = Number.parseInt(apos[1], 10);
    return yy >= 70 ? 1900 + yy : 2000 + yy;
  }
  return null;
}

function hasVenueYearMismatch(venue, paperYear) {
  const vYear = extractVenueYear(venue);
  const pYear = parseNumericYear(paperYear);
  if (!vYear || !pYear) return false;
  return Math.abs(vYear - pYear) > 2;
}

function hasHtmlEntity(value) {
  return /&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/i.test(cleanString(value));
}

function isOpenAlexEntityUrl(value) {
  return /^https?:\/\/(?:api\.)?openalex\.org\/W\d+/i.test(cleanString(value));
}

const READIT_FETCH_HEADERS = {
  'User-Agent': 'ReadEx/0.1.26 (mailto:readex@example.com)',
};

function libraryFetch(url, init = {}, timeoutMs = 15_000) {
  return appFetch(url, init, { timeoutMs });
}

function httpFetch(url, init) {
  return libraryFetch(url, init, 15_000);
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pickOpenAlexVenue(item) {
  const candidates = [
    item.primary_location?.source?.display_name,
    item.host_venue?.display_name,
    ...(Array.isArray(item.locations) ? item.locations.map((loc) => loc?.source?.display_name) : []),
  ]
    .map(cleanString)
    .filter(Boolean);
  return candidates.find((name) => !isPreprintVenue(name)) || candidates[0] || null;
}

function bestOpenAlexTitleMatch(results, requestedTitle, { authors, year } = {}) {
  const candidates = (Array.isArray(results) ? results : [])
    .map((item) => {
      const venue = pickOpenAlexVenue(item);
      const itemAuthors = (item.authorships ?? []).map((a) => a?.author?.display_name).filter(Boolean);
      const itemYear = normalizeYear(item.publication_year);
      return {
        item,
        score: titleSimilarity(requestedTitle, firstString(item?.title, item?.display_name)),
        isPreprint: isPreprintVenue(venue),
        authorOk: hasAuthorOverlap(authors, itemAuthors),
        yearOk: isYearPlausible(year, itemYear),
      };
    })
    .filter((candidate) => candidate.score >= STRICT_TITLE_MATCH_THRESHOLD && candidate.authorOk && candidate.yearOk)
    .sort((left, right) => Number(left.isPreprint) - Number(right.isPreprint) || right.score - left.score);

  return candidates[0]?.item ?? null;
}

function bestCrossrefTitleMatch(items, requestedTitle, { authors, year } = {}) {
  const candidates = (Array.isArray(items) ? items : [])
    .map((item) => {
      const venue = firstString(item?.['container-title'], item?.event?.name);
      const isPeerReviewed = item?.type === 'proceedings-article' || item?.type === 'journal-article';
      const itemAuthors = Array.isArray(item?.author) ? item.author : [];
      const itemYear = normalizeYear(item?.issued?.['date-parts']?.[0]?.[0] ?? item?.published?.['date-parts']?.[0]?.[0]);
      return {
        item,
        score: titleSimilarity(requestedTitle, firstString(Array.isArray(item?.title) ? item.title[0] : item?.title)),
        isPreprint: isPreprintVenue(venue) || item?.type === 'posted-content',
        isPeerReviewed,
        authorOk: hasAuthorOverlap(authors, itemAuthors),
        yearOk: isYearPlausible(year, itemYear),
      };
    })
    .filter((candidate) => candidate.score >= STRICT_TITLE_MATCH_THRESHOLD && candidate.authorOk && candidate.yearOk)
    .sort(
      (left, right) =>
        Number(left.isPreprint) - Number(right.isPreprint) ||
        Number(right.isPeerReviewed) - Number(left.isPeerReviewed) ||
        right.score - left.score,
    );

  return candidates[0]?.item ?? null;
}

function buildUrl(base, params) {
  const url = new URL(base);

  for (const [key, value] of Object.entries(params ?? {})) {
    const normalized = cleanString(value);
    if (normalized) {
      url.searchParams.set(key, normalized);
    }
  }

  return url.toString();
}

function hasMetadataValue(metadata) {
  return Boolean(
    metadata &&
    (
      cleanString(metadata.doi) ||
      cleanString(metadata.title) ||
      cleanString(metadata.year) ||
      cleanString(metadata.publication) ||
      cleanString(metadata.url) ||
      cleanString(metadata.abstractText) ||
      (Array.isArray(metadata.authors) && metadata.authors.length > 0)
    ),
  );
}

function abstractFromOpenAlexInvertedIndex(invertedIndex) {
  if (!invertedIndex || typeof invertedIndex !== 'object') {
    return null;
  }

  const positionedWords = [];

  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;

    for (const position of positions) {
      if (Number.isInteger(position) && position >= 0) {
        positionedWords[position] = word;
      }
    }
  }

  const abstract = positionedWords.filter(Boolean).join(' ').trim();
  return abstract || null;
}

function mapOpenAlexWork(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }

  const publication = pickOpenAlexVenue(item);
  const doi = normalizeDoi(item.doi);
  const landingUrl =
    item.locations?.find((loc) => loc?.source?.display_name && !isPreprintVenue(loc.source.display_name) && loc?.landing_page_url)?.landing_page_url ||
    item.primary_location?.landing_page_url ||
    null;

  return {
    source: 'openalex',
    doi: doi || null,
    title: firstString(item.title, item.display_name),
    authors: (item.authorships ?? [])
      .map((authorship) => cleanString(authorship?.author?.display_name))
      .filter(Boolean),
    year: normalizeYear(item.publication_year ?? item.publication_date),
    publication: cleanString(publication) || null,
    url: firstString(landingUrl, doiUrl(doi)),
    citedByCount: Number.isFinite(Number(item.cited_by_count)) ? Number(item.cited_by_count) : null,
    abstractText: abstractFromOpenAlexInvertedIndex(item.abstract_inverted_index),
  };
}

function resolveCrossrefVenue(item) {
  const container = firstString(item?.['container-title'], item?.event?.name);
  const issue = cleanString(item?.issue || item?.['journal-issue']?.issue);
  const containerLower = container.toLowerCase();

  if (
    containerLower.includes('proceedings of the acm on software engineering') ||
    containerLower.includes('proc. acm softw. eng')
  ) {
    if (/^(?:FSE|ISSTA)\b/i.test(issue)) {
      return issue.toUpperCase().replace(/\s+/g, ' ').trim();
    }
  }
  if (
    containerLower.includes('proceedings of the acm on programming languages') ||
    containerLower.includes('proc. acm program. lang')
  ) {
    if (/^OOPSLA\d*$/i.test(issue)) return 'OOPSLA';
    if (/^(?:POPL|PLDI|ICFP|OOPSLA)\b/i.test(issue)) {
      return issue.toUpperCase().replace(/\s+/g, ' ').trim();
    }
  }
  if (containerLower.includes('proceedings of the acm on management of data')) {
    return 'SIGMOD';
  }
  if (containerLower.includes('proceedings of the acm on networking') && /conext/i.test(issue)) {
    return 'CoNEXT';
  }
  if (containerLower.includes('proceedings of the vldb endowment')) {
    return 'VLDB';
  }
  if (
    containerLower.includes('proceedings of the acm on human-computer interaction') &&
    issue
  ) {
    return issue.toUpperCase().replace(/\d+$/, '').trim();
  }
  return container;
}

function mapCrossrefWork(item) {
  if (!item || typeof item !== 'object') {
    return null;
  }

  return {
    source: 'crossref',
    doi: normalizeDoi(item.DOI) || null,
    title: firstString(item.title),
    authors: (item.author ?? [])
      .map((author) => [author.given, author.family].filter(Boolean).join(' '))
      .map(cleanString)
      .filter(Boolean),
    year: normalizeYear(item.issued?.['date-parts']?.[0]?.[0] ?? item.published?.['date-parts']?.[0]?.[0]),
    publication: resolveCrossrefVenue(item),
    url: firstString(item.URL, doiUrl(item.DOI)),
    abstractText: firstString(item.abstract),
  };
}

function mergeMetadataResults(...results) {
  const usefulResults = results.filter(hasMetadataValue);
  if (usefulResults.length === 0) {
    return null;
  }

  const merged = {
    source: usefulResults.map((result) => result.source).join('+'),
    doi: null,
    title: null,
    authors: [],
    year: null,
    publication: null,
    url: null,
    abstractText: null,
  };

  for (const result of usefulResults) {
    merged.doi ||= cleanString(result.doi) || null;
    merged.title ||= cleanString(result.title) || null;
    merged.year ||= cleanString(result.year) || null;
    merged.publication ||= cleanString(result.publication) || null;
    merged.url ||= cleanString(result.url) || null;
    merged.abstractText ||= cleanString(result.abstractText) || null;

    if (merged.authors.length === 0 && Array.isArray(result.authors) && result.authors.length > 0) {
      merged.authors = result.authors.map(cleanString).filter(Boolean);
    }
  }

  return merged;
}

function normalizeMatchTitle(value) {
  return cleanString(value)
    .toLowerCase()
    .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, ' ')
    .trim();
}

function isPreprintVenue(venue) {
  const raw = cleanString(venue);
  const lower = raw.toLowerCase();
  if (!lower || lower === 'corr' || lower.includes('arxiv') || lower.includes('biorxiv') || lower.includes('medrxiv') || lower.includes('ssrn')) {
    return true;
  }
  // Treat broken ACM CCS subject classification strings leaked from PDF metadata as invalid venues.
  if (
    raw.startsWith('-') ||
    raw.includes('->') ||
    /;\s*$/.test(raw) ||
    lower.includes('software and its engineering') ||
    lower.includes('human-centered computing') ||
    lower.includes('computing methodologies') ||
    lower === 'lecture notes in computer science' ||
    lower === 'proceedings of the acm on software engineering' ||
    lower === 'proceedings of the acm on programming languages' ||
    lower === 'proceedings of the acm on management of data' ||
    lower === 'pacmse' ||
    lower === 'pacmpl'
  ) {
    return true;
  }
  return false;
}

function titleTokenSimilarity(left, right) {
  const a = new Set(normalizeMatchTitle(left).split(' ').filter((token) => token.length > 1));
  const b = new Set(normalizeMatchTitle(right).split(' ').filter((token) => token.length > 1));
  if (a.size === 0 || b.size === 0) return 0;
  let overlap = 0;
  for (const token of a) {
    if (b.has(token)) overlap += 1;
  }
  return overlap / Math.max(a.size, b.size);
}

async function lookupDblpMetadata({ title, authors, year }) {
  const cleanTitle = cleanString(title);
  if (!cleanTitle) return null;

  const endpoint = `https://dblp.org/search/publ/api?q=${encodeURIComponent(cleanTitle)}&format=json&h=8`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await libraryFetch(endpoint, { signal: controller.signal }, 0);
    if (!response.ok) return null;
    const data = await response.json();
    const rawHits = data?.result?.hits?.hit;
    const hits = Array.isArray(rawHits) ? rawHits : rawHits ? [rawHits] : [];
    const targetNorm = normalizeMatchTitle(cleanTitle);

    const candidates = hits
      .map((hit) => hit?.info)
      .filter(Boolean)
      .map((info) => {
        const hitTitle = cleanString(String(info.title || '').replace(/\.$/, ''));
        const hitNorm = normalizeMatchTitle(hitTitle);
        const exact = hitNorm === targetNorm;
        const score = exact ? 1 : titleTokenSimilarity(cleanTitle, hitTitle);
        const venue = Array.isArray(info.venue) ? cleanString(info.venue[0]) : cleanString(info.venue);
        const isPreprint = isPreprintVenue(venue);
        const rawHitAuthors = info.authors?.author;
        const hitAuthors = (Array.isArray(rawHitAuthors) ? rawHitAuthors : rawHitAuthors ? [rawHitAuthors] : [])
          .map((a) => cleanString(typeof a === 'string' ? a : a?.text))
          .filter(Boolean);
        return {
          info,
          score,
          venue: decodeHtmlEntities(venue),
          isPreprint,
          authorOk: hasAuthorOverlap(authors, hitAuthors),
          yearOk: isYearPlausible(year, info.year),
          type: cleanString(info.type),
        };
      })
      .filter((item) => item.score >= STRICT_TITLE_MATCH_THRESHOLD && item.venue && item.authorOk && item.yearOk)
      .sort((a, b) =>
        Number(a.isPreprint) - Number(b.isPreprint) ||
        b.score - a.score ||
        (Number(b.info.year) || 0) - (Number(a.info.year) || 0),
      );

    const best = candidates[0];
    if (!best) return null;

    const rawAuthors = best.info.authors?.author;
    const authors = (Array.isArray(rawAuthors) ? rawAuthors : rawAuthors ? [rawAuthors] : [])
      .map((a) => cleanString(typeof a === 'string' ? a : a?.text))
      .filter(Boolean);

    return {
      source: 'dblp',
      title: cleanString(String(best.info.title || '').replace(/\.$/, '')) || cleanTitle,
      authors,
      year: cleanString(best.info.year) || null,
      publication: best.venue || null,
      doi: normalizeDoi(best.info.doi) || null,
      url: cleanString(best.info.ee || best.info.url) || null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupOpenReviewMetadata({ title, authors, year }) {
  const cleanTitle = cleanString(title);
  if (!cleanTitle) return null;

  const endpoint = `https://api2.openreview.net/notes/search?term=${encodeURIComponent(cleanTitle)}&limit=8`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await httpFetch(endpoint, { signal: controller.signal, headers: READIT_FETCH_HEADERS });
    if (!response.ok) return null;
    const data = await response.json();
    const notes = Array.isArray(data?.notes) ? data.notes : [];
    const readVal = (field) => (field && typeof field === 'object' ? cleanString(field.value) : cleanString(field));

    const candidates = notes
      .map((note) => {
        const hitTitle = readVal(note?.content?.title);
        const rawVenue = readVal(note?.content?.venue);
        const venueLower = rawVenue.toLowerCase();
        const rejected =
          !rawVenue ||
          /submitted to|withdrawn|rejected|desk reject|under review|workshop|corr|arxiv/i.test(venueLower);
        const score = titleSimilarity(cleanTitle, hitTitle);
        const cleanVenue = rawVenue
          .replace(/\s+(?:oral|poster|spotlight|regular|tiny\s*papers?|notable[- ]top[- ]\d+%?)\b.*$/i, '')
          .trim();
        const yearMatch = rawVenue.match(/\b(20\d{2})\b/);
        const hitYear = yearMatch ? yearMatch[1] : null;
        const rawHitAuthors = note?.content?.authors?.value ?? note?.content?.authors;
        const hitAuthors = Array.isArray(rawHitAuthors) ? rawHitAuthors.map(cleanString).filter(Boolean) : [];
        return {
          note,
          hitTitle,
          rawVenue,
          cleanVenue: decodeHtmlEntities(cleanVenue),
          rejected,
          score,
          authorOk: hasAuthorOverlap(authors, hitAuthors),
          yearOk: isYearPlausible(year, hitYear),
          year: hitYear,
        };
      })
      .filter((item) => !item.rejected && item.score >= STRICT_TITLE_MATCH_THRESHOLD && item.cleanVenue && item.authorOk && item.yearOk)
      .sort((a, b) => b.score - a.score);

    const best = candidates[0];
    if (!best) return null;

    const rawAuthors = best.note?.content?.authors?.value ?? best.note?.content?.authors;
    const authors = Array.isArray(rawAuthors) ? rawAuthors.map(cleanString).filter(Boolean) : [];

    return {
      source: 'openreview',
      title: best.hitTitle || cleanTitle,
      authors,
      year: best.year,
      publication: best.cleanVenue,
      doi: null,
      url: best.note?.id ? `https://openreview.net/forum?id=${best.note.id}` : null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function extractArxivId(doi, url) {
  const hay = `${cleanString(doi)} ${cleanString(url)}`;
  const match = hay.match(/(?:arXiv[:/]|arxiv\.org\/(?:abs|pdf)\/)(\d{4}\.\d{4,5}(?:v\d+)?)/i);
  return match ? match[1] : '';
}

function parseVenueFromArxivComment(comment) {
  const text = cleanString(comment);
  if (!text) return '';
  const match = text.match(
    /(?:accepted\s+(?:at|to|by|in|for)|published\s+(?:at|in)|to\s+appear\s+(?:at|in)|appears\s+in)\s+([^.;(\n]{3,70})/i,
  );
  if (!match) return '';
  const candidate = match[1]
    .replace(/\s*\([^)]*\)\s*$/, '')
    .replace(/,\s*(?:oral|poster|spotlight|highlight|best paper|demo|camera ready).*$/i, '')
    .trim();
  if (/workshop|arxiv|corr/i.test(candidate)) return '';
  return candidate;
}

function readXmlTag(xml, tag) {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? cleanString(decodeHtmlEntities(match[1].replace(/\s+/g, ' '))) : '';
}

async function lookupArxivMetadata({ doi, url, title, authors, year }) {
  const arxivId = extractArxivId(doi, url);
  const cleanTitle = cleanString(title);
  if (!arxivId && !cleanTitle) return null;

  const query = arxivId
    ? `id_list=${encodeURIComponent(arxivId)}`
    : `search_query=${encodeURIComponent(`ti:"${cleanTitle.replace(/"/g, '')}"`)}&max_results=5`;
  const endpoint = `https://export.arxiv.org/api/query?${query}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await httpFetch(endpoint, { signal: controller.signal, headers: READIT_FETCH_HEADERS });
    if (!response.ok) return null;
    const xml = await response.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];

    let fallbackResult = null;
    for (const entry of entries) {
      const hitTitle = readXmlTag(entry, 'title');
      if (cleanTitle && titleSimilarity(cleanTitle, hitTitle) < STRICT_TITLE_MATCH_THRESHOLD) {
        continue;
      }
      const authorMatches = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi)].map((m) =>
        decodeHtmlEntities(cleanString(m[1])),
      );
      if (!hasAuthorOverlap(authors, authorMatches)) {
        continue;
      }
      const published = readXmlTag(entry, 'published');
      const entryYear = normalizeYear(published);
      if (!isYearPlausible(year, entryYear)) {
        continue;
      }
      const journalRef = readXmlTag(entry, 'arxiv:journal_ref');
      const comment = readXmlTag(entry, 'arxiv:comment');
      const venue = (!isPreprintVenue(journalRef) ? journalRef : '') || parseVenueFromArxivComment(comment);
      const entryDoi = normalizeDoi(readXmlTag(entry, 'arxiv:doi'));
      const idUrl = readXmlTag(entry, 'id');
      const summary = readXmlTag(entry, 'summary');
      const candidate = {
        source: 'arxiv',
        title: hitTitle || cleanTitle,
        authors: authorMatches,
        year: entryYear,
        publication: venue ? decodeHtmlEntities(venue) : null,
        doi: entryDoi || null,
        url: entryDoi ? doiUrl(entryDoi) : (idUrl && /^https?:\/\//i.test(idUrl) ? idUrl : null),
        abstractText: summary || null,
      };
      if (venue) {
        return candidate;
      }
      if (!fallbackResult && (authorMatches.length > 0 || summary)) {
        fallbackResult = candidate;
      }
    }
    return fallbackResult;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupOpenAlexMetadata({ doi, title, authors, year, settings }) {
  if (settings?.openAlexEnabled === false) {
    return null;
  }

  const params = {
    api_key: settings?.openAlexApiKey,
    mailto: cleanString(settings?.openAlexMailto) || 'readex@example.com',
  };

  if (doi) {
    const endpoint = buildUrl(`${OPENALEX_API_BASE}/works/${encodeURIComponent(doiUrl(doi))}`, params);
    const response = await httpFetch(endpoint, { headers: READIT_FETCH_HEADERS });
    if (response.status === 429) return { _rateLimited: true, source: 'openalex' };
    if (!response.ok) return null;
    const data = await readRequestJson(response, 'OpenAlex metadata');
    const mapped = mapOpenAlexWork(data);
    if (mapped && title && mapped.title && titleSimilarity(title, mapped.title) < DOI_CONTRADICTION_THRESHOLD) {
      return { _doiMismatch: true, source: 'openalex' };
    }
    return mapped;
  }

  if (!title) return null;

  const sanitized = cleanString(title).replace(/[:,&]/g, ' ').replace(/\s+/g, ' ').trim();
  const attempts = [
    buildUrl(`${OPENALEX_API_BASE}/works`, { ...params, filter: `title.search:${sanitized}`, 'per-page': '10' }),
    buildUrl(`${OPENALEX_API_BASE}/works`, { ...params, search: title, 'per-page': '10' }),
  ];

  for (const endpoint of attempts) {
    const response = await httpFetch(endpoint, { headers: READIT_FETCH_HEADERS });
    if (response.status === 429) return { _rateLimited: true, source: 'openalex' };
    if (!response.ok) continue;
    const data = await readRequestJson(response, 'OpenAlex metadata');
    const item = bestOpenAlexTitleMatch(data?.results, title, { authors, year });
    const mapped = mapOpenAlexWork(item);
    if (mapped) return mapped;
  }
  return null;
}

async function lookupCrossrefMetadata({ doi, title, authors, year }) {
  const endpoint = doi
    ? `https://api.crossref.org/works/${encodeURIComponent(doi)}`
    : title
      ? `https://api.crossref.org/works?rows=10&query.title=${encodeURIComponent(title)}`
      : '';

  if (!endpoint) {
    return null;
  }

  const data = await readRequestJson(await httpFetch(endpoint, { headers: READIT_FETCH_HEADERS }), 'Crossref metadata');
  const item = doi ? data.message : bestCrossrefTitleMatch(data.message?.items, title, { authors, year });
  const mapped = mapCrossrefWork(item);
  if (mapped && doi && title && mapped.title && titleSimilarity(title, mapped.title) < DOI_CONTRADICTION_THRESHOLD) {
    return { _doiMismatch: true, source: 'crossref' };
  }
  return mapped;
}

function emitLibraryReferenceProgress(sender, payload) {
  if (!sender || typeof sender.send !== 'function') {
    return;
  }

  sender.send('paperquay:event', LIBRARY_REFERENCE_PROGRESS_EVENT, {
    updatedAt: Date.now(),
    ...payload,
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function crossrefReferenceTitle(reference) {
  return firstString(
    reference?.['article-title'],
    reference?.articleTitle,
    reference?.title,
    reference?.['series-title'],
  );
}

function crossrefReferenceJournal(reference) {
  return firstString(
    reference?.['journal-title'],
    reference?.journalTitle,
    reference?.['volume-title'],
    reference?.['container-title'],
  );
}

function mapCrossrefReference(reference, index, paperId) {
  const doi = normalizeDoi(reference?.DOI || reference?.doi);
  const title = crossrefReferenceTitle(reference);
  const unstructured = firstString(reference?.unstructured, reference?.key);

  return {
    id: `ref:${paperId}:${index + 1}`,
    paperId,
    seq: index + 1,
    doi,
    title: title || '',
    authors: firstString(reference?.author) || '',
    year: normalizeYear(reference?.year),
    journal: crossrefReferenceJournal(reference) || '',
    volume: cleanString(reference?.volume),
    issue: cleanString(reference?.issue),
    pages: firstString(reference?.['first-page'], reference?.page, reference?.pages) || '',
    unstructured: unstructured || '',
  };
}

async function fetchCrossrefReferences(doi, paperId = '') {
  const normalizedDoi = normalizeDoi(doi);
  if (!normalizedDoi) {
    return [];
  }

  const endpoint = `https://api.crossref.org/works/${encodeURIComponent(normalizedDoi)}`;
  const data = await readRequestJson(await libraryFetch(endpoint, { headers: READIT_FETCH_HEADERS }, 15_000), 'Crossref references');
  const references = Array.isArray(data?.message?.reference) ? data.message.reference : [];

  return references
    .slice(0, MAX_CROSSREF_REFERENCES_PER_PAPER)
    .map((reference, index) => mapCrossrefReference(reference, index, paperId))
    .filter((reference) => reference.doi || reference.title || reference.unstructured);
}

function createLibraryCommands(context) {
  const { appPaths, store } = context;

  const commands = {
    async library_init() {
      const library = store.load();
      await store.save(library);
      return {
        settings: library.settings,
        categories: attachCategoryCounts(library),
        papers: sortPapers(library.papers, { sortBy: 'manual' }),
      };
    },

    async library_get_settings() {
      return store.load().settings;
    },

    async library_update_settings({ settings }) {
      const library = store.load();
      const previousStorageDir = library.settings.storageDir;
      library.settings = {
        ...library.settings,
        ...settings,
        importMode: settings.importMode || library.settings.importMode,
      };
      if (library.settings.storageDir) {
        await migrateLibraryStorageDirectory(
          library,
          previousStorageDir,
          library.settings.storageDir,
        );
        await fsp.mkdir(library.settings.storageDir, { recursive: true });
      }
      await store.save(library);
      return library.settings;
    },

    async library_list_categories() {
      return attachCategoryCounts(store.load());
    },

    async library_list_tags() {
      const tags = new Map();
      for (const paper of store.load().papers) {
        for (const tag of paper.tags ?? []) {
          if (!tags.has(tag.id)) tags.set(tag.id, tag);
        }
      }
      return [...tags.values()].sort((left, right) => left.name.localeCompare(right.name));
    },

    async library_create_category({ request }) {
      const library = store.load();
      const name = cleanString(request?.name);
      if (!name) throw new Error('Category name cannot be empty');

      const parentId = request?.parentId || null;
      const normalized = name.toLocaleLowerCase();
      const duplicate = library.categories.find(
        (item) =>
          !item.isSystem &&
          (item.parentId || null) === parentId &&
          cleanString(item.name).toLocaleLowerCase() === normalized,
      );
      if (duplicate) {
        throw new Error(`分类“${name}”已存在，请使用其他名称`);
      }

      const category = {
        id: id('cat'),
        name,
        parentId,
        sortOrder: library.categories.filter((item) => item.parentId === parentId && !item.isSystem).length,
        isSystem: false,
        systemKey: null,
        createdAt: now(),
        updatedAt: now(),
        paperCount: 0,
      };
      library.categories.push(category);
      await store.save(library);
      return attachCategoryCounts(library).find((item) => item.id === category.id);
    },

    async library_update_category({ request }) {
      const library = store.load();
      const category = library.categories.find((item) => item.id === request.id);
      if (!category) throw new Error('Category does not exist');
      if (category.isSystem) throw new Error('System categories cannot be modified');

      const nextName =
        request.name != null && cleanString(request.name)
          ? cleanString(request.name)
          : category.name;
      const nextParentId =
        request.parentId !== undefined ? (request.parentId || null) : (category.parentId || null);

      if (nextParentId === category.id) {
        throw new Error('不能将分类移动到自身下方');
      }

      let cursorParentId = nextParentId;
      while (cursorParentId) {
        if (cursorParentId === category.id) {
          throw new Error('不能将分类移动到其子分类下方');
        }
        const parentNode = library.categories.find((item) => item.id === cursorParentId);
        cursorParentId = parentNode?.parentId || null;
      }

      const normalized = nextName.toLocaleLowerCase();
      const duplicate = library.categories.find(
        (item) =>
          !item.isSystem &&
          item.id !== category.id &&
          (item.parentId || null) === nextParentId &&
          cleanString(item.name).toLocaleLowerCase() === normalized,
      );
      if (duplicate) {
        throw new Error(`分类“${nextName}”已存在，请使用其他名称`);
      }

      category.name = nextName;
      category.parentId = nextParentId;
      if (request.sortOrder != null) category.sortOrder = request.sortOrder;
      category.updatedAt = now();

      await store.save(library);
      return attachCategoryCounts(library).find((item) => item.id === category.id);
    },

    async library_move_category({ request }) {
      return commands.library_update_category({
        request: {
          id: request.categoryId,
          parentId: request.parentId ?? null,
          sortOrder: request.sortOrder,
        },
      });
    },

    async library_reorder_categories({ request }) {
      const library = store.load();
      const parentId = request?.parentId || null;
      const requestedIds = Array.isArray(request?.categoryIds) ? request.categoryIds.filter(Boolean) : [];
      const order = new Map(requestedIds.map((categoryId, index) => [categoryId, index]));
      const siblings = library.categories
        .filter((item) => !item.isSystem && (item.parentId || null) === parentId)
        .sort((left, right) => {
          const leftRank = order.has(left.id) ? order.get(left.id) : Number.MAX_SAFE_INTEGER;
          const rightRank = order.has(right.id) ? order.get(right.id) : Number.MAX_SAFE_INTEGER;
          return leftRank - rightRank || left.sortOrder - right.sortOrder || left.name.localeCompare(right.name);
        });

      siblings.forEach((category, index) => {
        category.sortOrder = index;
        category.updatedAt = now();
      });

      await store.save(library);
      return attachCategoryCounts(library);
    },

    async library_delete_category({ categoryId }) {
      const library = store.load();
      const target = library.categories.find((item) => item.id === categoryId);
      if (!target) throw new Error('Category does not exist');
      if (target.isSystem) throw new Error('System categories cannot be deleted');

      const removeIds = new Set([categoryId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const category of library.categories) {
          if (category.parentId && removeIds.has(category.parentId) && !removeIds.has(category.id)) {
            removeIds.add(category.id);
            changed = true;
          }
        }
      }

      const deletedAt = now();
      library.categories = library.categories.filter((item) => !removeIds.has(item.id));
      for (const paper of library.papers) {
        const nextCategoryIds = paper.categoryIds.filter((id) => !removeIds.has(id));
        if (nextCategoryIds.length !== paper.categoryIds.length) {
          paper.categoryIds = nextCategoryIds;
          paper.updatedAt = deletedAt;
        }
      }
      await store.save(library);
      recordLocalTombstones(context.appPaths, 'categories', Array.from(removeIds), deletedAt);
    },

    async library_list_papers({ request = {} }) {
      const library = store.load();
      const limit = Math.max(1, Math.min(1000, request.limit ?? 300));
      const searchText = cleanString(request.search);
      const fulltextIds =
        searchText.length >= 2 && typeof store.searchPaperFulltext === 'function'
          ? new Set(store.searchPaperFulltext(searchText, limit).map((item) => item.paperId))
          : null;
      return sortPapers(
        library.papers.filter((paper) => {
          if (paperMatches(paper, request, library)) return true;
          if (!fulltextIds || !fulltextIds.has(paper.id)) return false;
          // Preserve category/tag/favorite scoping when matching via PDF body fulltext.
          return paperMatches(paper, { ...request, search: '' }, library);
        }),
        request,
      ).slice(0, limit);
    },

    async library_index_paper_text({ paperId, text }) {
      const ok = store.savePaperFulltext(cleanString(paperId), String(text ?? ''));
      return { ok };
    },

    async library_get_indexed_paper_ids() {
      return store.listIndexedPaperIds();
    },

    async library_search_fulltext({ query, limit = 80 }) {
      return store.searchPaperFulltext(cleanString(query), limit);
    },

    async library_get_ui_meta({ key }) {
      return store.getUiMeta(cleanString(key));
    },

    async library_set_ui_meta({ key, value }) {
      store.setUiMeta(cleanString(key), value);
      return { ok: true };
    },

    async library_record_paper_read({ paperId }) {
      store.recordPaperRead(cleanString(paperId), now());
    },

    async library_reorder_papers({ request }) {
      const library = store.load();
      const order = new Map((request.paperIds ?? []).map((paperId, index) => [paperId, index]));
      for (const paper of library.papers) {
        if (order.has(paper.id)) paper.sortOrder = order.get(paper.id);
      }
      await store.save(library);
    },

    async library_import_pdfs({ request }) {
      const library = store.load();
      const results = [];
      const storageDir = library.settings.storageDir || path.join(appPaths.dataDir, 'paperquay-data');
      await fsp.mkdir(storageDir, { recursive: true });

      for (const sourcePath of request.paths ?? []) {
        try {
          if (!isPdf(sourcePath)) throw new Error('Only PDF files can be imported');
          await ensureFile(sourcePath);

          const bytes = await fsp.readFile(sourcePath);
          const contentHash = hashBytes(bytes);
          const duplicate = library.papers.find((paper) =>
            paper.attachments.some((attachment) => attachment.contentHash === contentHash),
          );

          if (duplicate) {
            results.push({ sourcePath, paper: duplicate, duplicated: true, existingPaperId: duplicate.id, status: 'duplicate', message: 'Duplicate PDF' });
            continue;
          }

          const metadata = request.metadata?.[sourcePath] ?? {};
          const paperId = id('paper');
          const fileName = safeFileName(fileNameFromPath(sourcePath));
          let storedPath = sourcePath;
          let relativePath = null;
          const importMode = request.importMode || library.settings.importMode;

          if (importMode !== 'keep') {
            storedPath = path.join(storageDir, `${paperId}-${fileName}`);
            if (importMode === 'move') await fsp.rename(sourcePath, storedPath);
            else await fsp.copyFile(sourcePath, storedPath);
            relativePath = path.relative(storageDir, storedPath);
          }

          const stat = await fsp.stat(storedPath);
          const paper = {
            id: paperId,
            title: cleanString(metadata.title) || path.basename(fileName, path.extname(fileName)),
            year: metadata.year ?? null,
            publication: metadata.publication ?? null,
            doi: metadata.doi ?? null,
            url: metadata.url ?? null,
            abstractText: metadata.abstractText ?? null,
            keywords: Array.isArray(metadata.keywords) ? metadata.keywords : [],
            importedAt: now(),
            updatedAt: now(),
            lastReadAt: null,
            readingProgress: 0,
            isFavorite: false,
            userNote: null,
            aiSummary: null,
            citation: null,
            source: 'local',
            sortOrder: Math.min(0, ...library.papers.map((item) => item.sortOrder ?? 0)) - 1,
            authors: (metadata.authors ?? []).map(normalizeAuthor),
            tags: [],
            categoryIds: request.targetCategoryId ? [request.targetCategoryId] : [],
            attachments: [{
              id: id('att'),
              paperId,
              kind: 'pdf',
              originalPath: sourcePath,
              storedPath,
              relativePath,
              fileName,
              mimeType: 'application/pdf',
              fileSize: stat.size,
              contentHash,
              createdAt: now(),
              missing: false,
            }],
          };
          library.papers.push(paper);
          results.push({ sourcePath, paper, duplicated: false, existingPaperId: null, status: 'imported', message: 'Imported' });
        } catch (error) {
          results.push({ sourcePath, paper: null, duplicated: false, existingPaperId: null, status: 'failed', message: error instanceof Error ? error.message : String(error) });
        }
      }

      await store.save(library);
      for (const result of results) {
        const paper = result.status === 'imported' ? result.paper : null;
        if (!paper?.id || !paper.doi) {
          continue;
        }

        fetchCrossrefReferences(paper.doi, paper.id)
          .then((refs) => {
            if (refs.length > 0) {
              store.saveReferences(paper.id, refs);
            }
          })
          .catch((error) => {
            console.warn(`[PaperQuay] Failed to fetch Crossref references for imported paper ${paper.id}: ${error instanceof Error ? error.message : String(error)}`);
          });
      }
      return results;
    },

    async library_assign_paper_category({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.id === request.paperId);
      if (!paper) throw new Error('Paper does not exist');
      if (!paper.categoryIds.includes(request.categoryId)) paper.categoryIds.push(request.categoryId);
      paper.updatedAt = now();
      await store.save(library);
      return paper;
    },

    async library_update_paper({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.id === request.paperId);
      if (!paper) throw new Error('Paper does not exist');

      for (const key of ['title', 'translatedTitle', 'year', 'publication', 'doi', 'url', 'abstractText', 'userNote', 'aiSummary', 'citation']) {
        if (request[key] !== undefined) paper[key] = request[key];
      }
      if (request.keywords) paper.keywords = request.keywords.map(cleanString).filter(Boolean);
      if (request.authors) paper.authors = request.authors.map(cleanString).filter(Boolean).map(normalizeAuthor);
      if (request.tags) {
        const existingTags = new Map(paper.tags.map((tag) => [tag.name.toLowerCase(), tag]));
        const nextTags = new Map();
        for (const name of request.tags.map(cleanString).filter(Boolean)) {
          const key = name.toLowerCase();
          if (!nextTags.has(key)) nextTags.set(key, existingTags.get(key) ?? normalizeTag(name));
        }
        paper.tags = [...nextTags.values()];
      }
      if (Array.isArray(request.categoryIds)) {
        paper.categoryIds = [...new Set(request.categoryIds.map(cleanString).filter(Boolean))];
      }
      if (request.isFavorite != null) paper.isFavorite = Boolean(request.isFavorite);
      paper.updatedAt = now();

      await store.save(library);
      return paper;
    },

    async library_delete_paper({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.id === request.paperId);
      library.papers = library.papers.filter((item) => item.id !== request.paperId);

      if (request.deleteFiles && paper) {
        for (const attachment of paper.attachments) {
          await fsp.rm(attachment.storedPath, { force: true }).catch(() => {});
        }
      }

      const deletedAt = now();
      await store.save(library);
      recordLocalTombstones(context.appPaths, 'papers', [request.paperId], deletedAt);
    },

    async library_relocate_attachment({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.attachments.some((attachment) => attachment.id === request.attachmentId));
      if (!paper) throw new Error('Attachment does not exist');

      const attachment = paper.attachments.find((item) => item.id === request.attachmentId);
      await ensureFile(request.newPath);
      const stat = await fsp.stat(request.newPath);
      attachment.storedPath = request.newPath;
      attachment.fileName = fileNameFromPath(request.newPath);
      attachment.fileSize = stat.size;
      attachment.contentHash = await hashFile(request.newPath);
      attachment.missing = false;
      paper.updatedAt = now();

      await store.save(library);
      return attachment;
    },

    async library_get_paper_references({ paperId }) {
      return store.loadReferences(cleanString(paperId));
    },

    async library_fetch_paper_references({ paperId, force = false }) {
      const targetPaperId = cleanString(paperId);
      if (!targetPaperId) {
        throw new Error('Paper id is required');
      }

      const library = store.load();
      const paper = library.papers.find((item) => item.id === targetPaperId);
      if (!paper) {
        throw new Error('Paper does not exist');
      }

      if (!paper.doi) {
        return { paperId: targetPaperId, fetched: 0, skipped: true, references: [] };
      }

      const cached = store.loadReferences(targetPaperId);
      if (!force && cached.length > 0) {
        return { paperId: targetPaperId, fetched: cached.length, skipped: true, references: cached };
      }

      const refs = await fetchCrossrefReferences(paper.doi, targetPaperId);
      const saved = store.saveReferences(targetPaperId, refs);
      return { paperId: targetPaperId, fetched: saved.length, skipped: false, references: saved };
    },

    async library_fetch_all_references({ force = false } = {}, event) {
      const papers = store.load().papers.filter((paper) => normalizeDoi(paper.doi));
      let fetched = 0;
      let skipped = 0;
      let failed = 0;

      emitLibraryReferenceProgress(event?.sender, {
        status: 'running',
        current: 0,
        total: papers.length,
        fetched,
        skipped,
        failed,
      });

      for (const [index, paper] of papers.entries()) {
        const cached = store.loadReferences(paper.id);
        if (!force && cached.length > 0) {
          skipped += 1;
          emitLibraryReferenceProgress(event?.sender, {
            status: 'running',
            current: index + 1,
            total: papers.length,
            paperId: paper.id,
            title: paper.title,
            fetched,
            skipped,
            failed,
          });
          await delay(50);
          continue;
        }

        try {
          const refs = await fetchCrossrefReferences(paper.doi, paper.id);
          store.saveReferences(paper.id, refs);
          fetched += 1;
        } catch (error) {
          failed += 1;
          console.warn(`[PaperQuay] Failed to fetch Crossref references for ${paper.id}: ${error instanceof Error ? error.message : String(error)}`);
        }

        emitLibraryReferenceProgress(event?.sender, {
          status: 'running',
          current: index + 1,
          total: papers.length,
          paperId: paper.id,
          title: paper.title,
          fetched,
          skipped,
          failed,
        });
        await delay(50);
      }

      const result = { fetched, skipped, failed };
      emitLibraryReferenceProgress(event?.sender, {
        status: failed > 0 ? 'error' : 'done',
        current: papers.length,
        total: papers.length,
        ...result,
      });
      return result;
    },

    async lookup_literature_metadata({ request }) {
      const library = store.load();
      const doi = normalizeDoi(request?.doi);
      const title = cleanString(request?.title);
      const authors = Array.isArray(request?.authors) ? request.authors : [];
      const year = cleanString(request?.year);
      if (!doi && !title) return null;

      const [rawCrossref, openReviewResult, arxivResult, rawOpenAlex] = await Promise.all([
        lookupCrossrefMetadata({ doi, title, authors, year }).catch(() => null),
        lookupOpenReviewMetadata({ title, authors, year }).catch(() => null),
        lookupArxivMetadata({ doi, url: request?.url, title, authors, year }).catch(() => null),
        lookupOpenAlexMetadata({ doi, title, authors, year, settings: library.settings }).catch(() => null),
      ]);
      const crossrefResult = rawCrossref && !rawCrossref._doiMismatch ? rawCrossref : null;
      const openAlexResult = rawOpenAlex && !rawOpenAlex._doiMismatch && !rawOpenAlex._rateLimited ? rawOpenAlex : null;

      const merged = mergeMetadataResults(crossrefResult, openReviewResult, arxivResult, openAlexResult);
      if (merged && isPreprintVenue(merged.publication)) {
        const nonPreprint = [crossrefResult, openReviewResult, arxivResult, openAlexResult].find(
          (item) => item?.publication && !isPreprintVenue(item.publication),
        );
        if (nonPreprint) merged.publication = nonPreprint.publication;
      }
      return merged;
    },

    async library_resolve_venues({ request = {} }) {
      const library = store.load();
      const targetIds = Array.isArray(request?.paperIds) && request.paperIds.length > 0
        ? new Set(request.paperIds)
        : null;
      const force = Boolean(request?.force);
      const candidates = library.papers.filter((paper) => {
        if (targetIds && !targetIds.has(paper.id)) return false;
        if (!cleanString(paper.title)) return false;
        return (
          force ||
          isPreprintVenue(paper.publication) ||
          isOpenAlexEntityUrl(paper.url) ||
          hasHtmlEntity(paper.publication) ||
          hasVenueYearMismatch(paper.publication, paper.year) ||
          hasIncompleteAuthors(paper.authors)
        );
      });

      let updated = 0;
      let checked = 0;
      let authorsUpdated = 0;
      let venuesUpdated = 0;
      const concurrency = 2;
      let cursor = 0;

      const runWorker = async () => {
        while (cursor < candidates.length) {
          const index = cursor;
          cursor += 1;
          const paper = candidates[index];
          checked += 1;
          let changed = false;

          // Immediately decode HTML entities left in previously imported fields (e.g. "&amp;").
          if (hasHtmlEntity(paper.publication)) {
            const decodedPub = decodeHtmlEntities(paper.publication);
            if (decodedPub !== paper.publication) {
              paper.publication = decodedPub;
              changed = true;
            }
          }
          if (hasHtmlEntity(paper.title)) {
            const decodedTitle = decodeHtmlEntities(paper.title);
            if (decodedTitle !== paper.title) {
              paper.title = decodedTitle;
              changed = true;
            }
          }

          const existingDoi = normalizeDoi(paper.doi);
          const matchHints = { authors: paper.authors, year: paper.year };
          let [rawCrossref, openReview] = await Promise.all([
            lookupCrossrefMetadata({ doi: existingDoi, title: paper.title, ...matchHints }).catch(() => null),
            lookupOpenReviewMetadata({ title: paper.title, ...matchHints }).catch(() => null),
          ]);
          const doiWasWrong = Boolean(existingDoi && rawCrossref?._doiMismatch);
          if (doiWasWrong) {
            paper.doi = '';
            if (cleanString(paper.url) && (!/^https?:\/\//i.test(paper.url) || paper.url.toLowerCase().includes(existingDoi.toLowerCase()))) {
              paper.url = '';
            }
            changed = true;
            rawCrossref = await lookupCrossrefMetadata({ doi: '', title: paper.title, ...matchHints }).catch(() => null);
          }
          if (isOpenAlexEntityUrl(paper.url)) {
            paper.url = '';
            changed = true;
          }

          const crossref = rawCrossref && !rawCrossref._doiMismatch ? rawCrossref : null;
          const merged = mergeMetadataResults(crossref, openReview);
          let nextPublication = merged?.publication && !isPreprintVenue(merged.publication) ? merged.publication : '';
          let nextYear = merged?.year || '';
          let nextDoi = merged?.doi || '';
          let nextUrl = merged?.url || '';
          let nextAuthors = Array.isArray(merged?.authors) && merged.authors.length > 0 ? merged.authors : [];
          let nextAbstract = cleanString(merged?.abstractText);

          if (!nextPublication || nextAuthors.length === 0) {
            const [arxivMeta, rawOpenAlex] = await Promise.all([
              lookupArxivMetadata({ doi: paper.doi, url: paper.url, title: paper.title, ...matchHints }).catch(() => null),
              lookupOpenAlexMetadata({ doi: doiWasWrong ? '' : existingDoi, title: paper.title, ...matchHints, settings: library.settings }).catch(() => null),
            ]);
            const openAlex = rawOpenAlex && !rawOpenAlex._doiMismatch && !rawOpenAlex._rateLimited ? rawOpenAlex : null;
            const fallbackMerged = mergeMetadataResults(openAlex, arxivMeta);
            if (!nextPublication && fallbackMerged?.publication && !isPreprintVenue(fallbackMerged.publication)) {
              nextPublication = fallbackMerged.publication;
            }
            if (!nextYear && fallbackMerged?.year) nextYear = fallbackMerged.year;
            if (!nextDoi && fallbackMerged?.doi) nextDoi = fallbackMerged.doi;
            if (!nextUrl && fallbackMerged?.url && !isOpenAlexEntityUrl(fallbackMerged.url)) {
              nextUrl = fallbackMerged.url;
            }
            if (nextAuthors.length === 0 && Array.isArray(fallbackMerged?.authors) && fallbackMerged.authors.length > 0) {
              nextAuthors = fallbackMerged.authors;
            }
            if (!nextAbstract && cleanString(fallbackMerged?.abstractText)) {
              nextAbstract = cleanString(fallbackMerged.abstractText);
            }
          }

          const currentMismatch = hasVenueYearMismatch(paper.publication, paper.year);
          if (nextPublication && nextPublication !== cleanString(paper.publication)) {
            paper.publication = nextPublication;
            venuesUpdated += 1;
            changed = true;
          } else if (!nextPublication && currentMismatch && !existingDoi) {
            // Clear demonstrably stale/wrong cross-decade venue matches (e.g. 2025 paper tagged SCC'05).
            paper.publication = '';
            changed = true;
          }

          // Upgrade preprint year (e.g. 2025 -> 2026) when a verified peer-reviewed publication year exists.
          const curYearNum = parseNumericYear(paper.year);
          const nextYearNum = parseNumericYear(nextYear);
          const venueYearNum = extractVenueYear(nextPublication || paper.publication);
          const resolvedPubYear = nextYearNum ?? venueYearNum;
          if (!cleanString(paper.year) && resolvedPubYear) {
            paper.year = String(resolvedPubYear);
            changed = true;
          } else if (
            nextPublication &&
            curYearNum &&
            resolvedPubYear &&
            resolvedPubYear > curYearNum &&
            resolvedPubYear <= curYearNum + 2
          ) {
            paper.year = String(resolvedPubYear);
            changed = true;
          }
          if (!cleanString(paper.doi) && nextDoi) {
            paper.doi = nextDoi;
            changed = true;
          }
          if (!cleanString(paper.url) && nextUrl && !isOpenAlexEntityUrl(nextUrl)) {
            paper.url = nextUrl;
            changed = true;
          }
          if (hasIncompleteAuthors(paper.authors) && nextAuthors.length > 0) {
            const normalizedNext = nextAuthors
              .map((name) => decodeHtmlEntities(cleanString(name)))
              .filter((name) => name && !isPlaceholderAuthorName(name))
              .map(normalizeAuthor);
            if (normalizedNext.length > 0) {
              paper.authors = normalizedNext;
              authorsUpdated += 1;
              changed = true;
            }
          }
          if (!cleanString(paper.abstractText) && nextAbstract) {
            paper.abstractText = decodeHtmlEntities(nextAbstract.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
            changed = true;
          }
          if (changed) {
            paper.updatedAt = now();
            updated += 1;
          }
          await sleepMs(150);
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, candidates.length) }, () => runWorker()),
      );

      if (updated > 0) {
        await store.save(library);
      }

      return { checked, updated, authorsUpdated, venuesUpdated };
    },

    async library_quick_add_identifier({ request = {} }) {
      const library = store.load();
      const rawInput = cleanString(request?.input);
      const targetCategoryId = cleanString(request?.categoryId) || null;
      if (!rawInput) throw new Error('Identifier is required.');

      const arxivMatch =
        rawInput.match(/arxiv\.org\/(?:abs|pdf|html)\/(\d{4}\.\d{4,5})(?:v\d+)?(?:\.pdf)?/i) ||
        rawInput.match(/arxiv\.org\/(?:abs|pdf)\/([a-z-]+(?:\.[a-z-]+)?\/\d{7})(?:v\d+)?(?:\.pdf)?/i) ||
        rawInput.match(/^arxiv:\s*(\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})(?:v\d+)?$/i) ||
        rawInput.match(/^(\d{4}\.\d{4,5})(?:v\d+)?$/i);
      const doiMatch = rawInput.match(/(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:\s*)?(10\.\d{4,9}\/[^\s"'<>]+)/i);
      const arxivId = arxivMatch ? arxivMatch[1].trim() : '';
      const doiId = !arxivId && doiMatch ? doiMatch[1].replace(/[.,;)\]]+$/, '').trim() : '';

      if (!arxivId && !doiId) {
        throw new Error('Could not recognize an arXiv URL/ID or DOI.');
      }

      // 1. Fetch metadata from authoritative sources
      const [arxivMeta, rawCrossref, rawOpenAlex] = await Promise.all([
        arxivId
          ? lookupArxivMetadata({ doi: `arXiv:${arxivId}`, url: `https://arxiv.org/abs/${arxivId}`, title: '' }).catch(() => null)
          : Promise.resolve(null),
        doiId
          ? lookupCrossrefMetadata({ doi: doiId, title: '' }).catch(() => null)
          : Promise.resolve(null),
        doiId
          ? lookupOpenAlexMetadata({ doi: doiId, title: '', settings: library.settings }).catch(() => null)
          : Promise.resolve(null),
      ]);

      const crossrefMeta = rawCrossref && !rawCrossref._doiMismatch ? rawCrossref : null;
      const openAlexMeta = rawOpenAlex && !rawOpenAlex._doiMismatch && !rawOpenAlex._rateLimited ? rawOpenAlex : null;
      let merged = mergeMetadataResults(crossrefMeta, arxivMeta, openAlexMeta);

      // For arXiv papers, also check OpenReview / Crossref by title to grab the accepted venue!
      if (arxivId && merged?.title) {
        const [orMeta, crByTitle] = await Promise.all([
          lookupOpenReviewMetadata({ title: merged.title, authors: merged.authors, year: merged.year }).catch(() => null),
          lookupCrossrefMetadata({ doi: '', title: merged.title, authors: merged.authors, year: merged.year }).catch(() => null),
        ]);
        const validCr = crByTitle && !crByTitle._doiMismatch ? crByTitle : null;
        merged = mergeMetadataResults(validCr, orMeta, merged);
      }

      if (!merged?.title) {
        throw new Error('No metadata found for this identifier.');
      }

      // Check duplicate DOI or exact normalized title before downloading PDF
      const normDoi = normalizeDoi(merged.doi || doiId);
      const normTitle = normalizeTitleForMatching(merged.title);
      const existing = library.papers.find((paper) => {
        if (normDoi && normalizeDoi(paper.doi) === normDoi) return true;
        if (normTitle.length >= 10 && normalizeTitleForMatching(paper.title) === normTitle) return true;
        return false;
      });
      if (existing) {
        return { duplicated: true, paper: existing, downloadedPdf: false };
      }

      // 2. Locate open-access PDF URL
      const pdfCandidates = [];
      if (arxivId) {
        pdfCandidates.push(`https://arxiv.org/pdf/${arxivId}.pdf`);
      }
      const metaArxiv = extractArxivId(merged.doi, merged.url);
      if (metaArxiv && metaArxiv !== arxivId) {
        pdfCandidates.push(`https://arxiv.org/pdf/${metaArxiv}.pdf`);
      }
      if (doiId) {
        // Ask OpenAlex directly for open-access best_oa_location.pdf_url
        try {
          const oaEndpoint = buildUrl(`${OPENALEX_API_BASE}/works/${encodeURIComponent(doiUrl(doiId))}`, {
            api_key: library.settings?.openAlexApiKey,
            mailto: cleanString(library.settings?.openAlexMailto) || 'readex@example.com',
          });
          const oaResp = await httpFetch(oaEndpoint, { headers: READIT_FETCH_HEADERS });
          if (oaResp.ok) {
            const oaData = await oaResp.json();
            const pdfUrl =
              cleanString(oaData?.best_oa_location?.pdf_url) ||
              (Array.isArray(oaData?.locations)
                ? oaData.locations.map((loc) => cleanString(loc?.pdf_url)).find(Boolean)
                : '');
            if (pdfUrl && /^https?:\/\//i.test(pdfUrl)) {
              pdfCandidates.push(pdfUrl);
            }
          }
        } catch {
          // Ignore OA lookup failures
        }
      }

      // 3. Download PDF and verify %PDF- header
      let pdfBytes = null;
      for (const pdfUrl of [...new Set(pdfCandidates)]) {
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 30_000);
          const resp = await httpFetch(pdfUrl, {
            signal: controller.signal,
            headers: READIT_FETCH_HEADERS,
          });
          clearTimeout(timer);
          if (!resp.ok) continue;
          const buf = Buffer.from(await resp.arrayBuffer());
          if (buf.length > 1024 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
            pdfBytes = buf;
            break;
          }
        } catch {
          // Try next candidate
        }
      }

      const paperId = id('paper');
      const attachments = [];
      let downloadedPdf = false;

      if (pdfBytes) {
        const storageDir = library.settings.storageDir || path.join(appPaths.dataDir, 'paperquay-data');
        await fsp.mkdir(storageDir, { recursive: true });
        const baseName = safeFileName(`${merged.title.slice(0, 72)}.pdf`);
        const fileName = baseName.toLowerCase().endsWith('.pdf') ? baseName : `${baseName}.pdf`;
        const storedPath = path.join(storageDir, `${paperId}-${fileName}`);
        await fsp.writeFile(storedPath, pdfBytes);
        const contentHash = hashBytes(pdfBytes);
        attachments.push({
          id: id('att'),
          paperId,
          kind: 'pdf',
          originalPath: storedPath,
          storedPath,
          relativePath: path.relative(storageDir, storedPath),
          fileName,
          mimeType: 'application/pdf',
          fileSize: pdfBytes.length,
          contentHash,
          createdAt: now(),
          missing: false,
        });
        downloadedPdf = true;
      }

      const venue = merged.publication && !isPreprintVenue(merged.publication) ? merged.publication : (arxivId ? `arXiv:${arxivId}` : null);
      const paper = {
        id: paperId,
        title: cleanString(merged.title),
        year: merged.year ?? null,
        publication: venue,
        doi: normDoi || null,
        url: merged.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : doiId ? doiUrl(doiId) : null),
        abstractText: merged.abstractText ? decodeHtmlEntities(String(merged.abstractText).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) : null,
        keywords: [],
        importedAt: now(),
        updatedAt: now(),
        lastReadAt: null,
        readingProgress: 0,
        isFavorite: false,
        userNote: null,
        aiSummary: null,
        citation: null,
        source: arxivId ? 'arxiv' : 'doi',
        sortOrder: Math.min(0, ...library.papers.map((item) => item.sortOrder ?? 0)) - 1,
        authors: (merged.authors ?? [])
          .map((name) => decodeHtmlEntities(cleanString(name)))
          .filter((name) => name && !isPlaceholderAuthorName(name))
          .map(normalizeAuthor),
        tags: [],
        categoryIds: targetCategoryId ? [targetCategoryId] : [],
        attachments,
      };

      library.papers.push(paper);
      await store.save(library);
      return { duplicated: false, paper, downloadedPdf };
    },

    async library_fetch_citations({ request = {} }) {
      const library = store.load();
      const targetIds = Array.isArray(request?.paperIds) && request.paperIds.length > 0
        ? new Set(request.paperIds)
        : null;
      const candidates = library.papers.filter((paper) => {
        if (targetIds && !targetIds.has(paper.id)) return false;
        return Boolean(cleanString(paper.doi) || cleanString(paper.title));
      });

      const results = {};
      let mutated = false;
      const concurrency = 3;
      let cursor = 0;

      let openAlexRateLimited = false;
      const runWorker = async () => {
        while (cursor < candidates.length && !openAlexRateLimited) {
          const index = cursor;
          cursor += 1;
          const paper = candidates[index];
          const existingDoi = normalizeDoi(paper.doi);
          let openAlex = await lookupOpenAlexMetadata({
            doi: existingDoi,
            title: paper.title,
            settings: library.settings,
          }).catch(() => null);

          if (openAlex?._rateLimited) {
            openAlexRateLimited = true;
            break;
          }

          if (openAlex?._doiMismatch) {
            paper.doi = '';
            if (cleanString(paper.url) && paper.url.toLowerCase().includes(existingDoi.toLowerCase())) {
              paper.url = '';
            }
            mutated = true;
            openAlex = await lookupOpenAlexMetadata({
              doi: '',
              title: paper.title,
              settings: library.settings,
            }).catch(() => null);
            if (openAlex?._rateLimited) {
              openAlexRateLimited = true;
              break;
            }
          }

          if (isOpenAlexEntityUrl(paper.url)) {
            paper.url = '';
            mutated = true;
          }

          if (!openAlex || openAlex._doiMismatch || openAlex._rateLimited) continue;
          const resolvedUrl = openAlex.doi
            ? `https://doi.org/${openAlex.doi}`
            : openAlex.url && !isOpenAlexEntityUrl(openAlex.url)
              ? openAlex.url
              : '';
          if (typeof openAlex.citedByCount === 'number' && Number.isFinite(openAlex.citedByCount)) {
            results[paper.id] = {
              count: Math.max(0, Math.round(openAlex.citedByCount)),
              ...(resolvedUrl ? { url: resolvedUrl } : {}),
            };
          }
          if (!cleanString(paper.doi) && openAlex.doi) {
            paper.doi = openAlex.doi;
            mutated = true;
          }
          if (!cleanString(paper.url) && resolvedUrl) {
            paper.url = resolvedUrl;
            mutated = true;
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, candidates.length) }, () => runWorker()),
      );

      if (mutated) {
        await store.save(library);
      }

      return results;
    },
  };

  return commands;
}

module.exports = { createLibraryCommands };
