const { proceedings, sameProceedings, separateTrack, isGenericAcl } = require('./proceedings.mjs');
const { sameVenueSeries } = require('./venueHomonyms.mjs');
const { needsFullVenue, expandsVenue, fseVenue, confirmsVenue } = require('./venueIdentity.mjs');
const { normalizeDoi, extractArxivId, isPreprintVenue, isPreprintDoi } = require('./publicationIdentifiers.mjs');

function decodeHtmlEntities(value) {
  return String(value ?? '')
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|ndash|mdash|#x[\da-f]+|#\d+);/gi, (raw) => {
      const key = raw.slice(1, -1).toLowerCase();
      if (!key.startsWith('#')) {
        return { amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', ndash:'–', mdash:'—' }[key];
      }
      const code = key.startsWith('#x') ? parseInt(key.slice(2),16) : Number(key.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : raw;
    });
}

function plainText(value) {
  return decodeHtmlEntities(String(value ?? '').replace(/<\/?[a-z][^>]*>/gi, ' ')).replace(/\s+/g, ' ').trim();
}

function normalizeTitleForMatching(value) {
  return plainText(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim();
}

function authorKeys(list) {
  return (Array.isArray(list) ? list : []).flatMap((a) => {
    const raw = typeof a === 'string' ? a : a?.name || [a?.given, a?.family].filter(Boolean).join(' ');
    const name = plainText(raw).replace(/\bet\s+al\.?|\band\s+others\b|\s+\d{4}$/gi, '').trim();
    if (!name || /^(?:anonymous|unknown)(?: authors?)?$|^n\/?a$|^none$|^author$/i.test(name)) return [];
    const parts = name.split(/[,，]/);
    const ordered = normalizeTitleForMatching(parts.length === 2 ? parts[1] + ' ' + parts[0] : name);
    const words = ordered.split(' ').filter(Boolean);
    if (!words.length) return [];
    return [{ family: words.at(-1), given: words.length > 1 ? words[0] : '' }];
  });
}

function authorsOverlap(left, right) {
  const a = authorKeys(left);
  const b = authorKeys(right);
  if (!a.length || !b.length) return null;
  return a.some(({family, given}) => b.some((other) => {
    if (family !== other.family) return false;
    if (!given || !other.given || given === other.given) return true;
    return (given.length === 1 || other.given.length === 1) && given[0] === other.given[0];
  }));
}



function isPlaceholderVenue(value) {
  const venue = String(value ?? '').trim();
  return !venue || /^(?:-|software and its engineering|human-centered computing|computing methodologies)|->|;\s*$/i.test(venue);
}

function needsVenueLookup(venue, paper) {
  return isGenericAcl(venue) || proceedings(venue, paper)?.track === 'conflict' ||
    isPlaceholderVenue(venue) || needsFullVenue(venue) || isPreprintVenue(venue) ||
    /^(?:lecture notes in computer science|proceedings of the acm on (?:software engineering|programming languages|management of data)|pacmse|pacmpl)$/i.test(venue);
}

function compatibleVenues(a, b) {
  if (isPlaceholderVenue(a) || isPlaceholderVenue(b)) return true;
  if (expandsVenue(a, b) || expandsVenue(b, a)) return true;
  const leftVolume = proceedings(a);
  const rightVolume = proceedings(b);
  if (leftVolume && rightVolume) return sameProceedings(leftVolume, rightVolume);
  if (separateTrack(a) !== separateTrack(b)) return false;
  if (sameVenueSeries(a, b) || sameVenueSeries(b, a)) return true;
  const leftFse = fseVenue(a);
  const rightFse = fseVenue(b);
  if (leftFse && rightFse) return leftFse.id === rightFse.id;
  if (isPreprintVenue(a) || isPreprintVenue(b)) return isPreprintVenue(a) && isPreprintVenue(b);
  const key = (v) => normalizeTitleForMatching(v).replace(/\b(?:proceedings of|the|acm|ieee|\d+(?:st|nd|rd|th)?)\b/g, ' ').replace(/\s+/g,' ').trim();
  const left = key(a);
  const right = key(b);
  if (left === right) return true;
  // Crossref places “Extended Abstracts” before the CHI name. OpenAlex
  // inserts it after “CHI Conference” and appends the CHI EA acronym.
  const chiExtended = /^(?:extended abstracts of chi conference|chi conference extended abstracts) on human factors in computing systems(?: chi ea)?$/;
  if (chiExtended.test(left) && chiExtended.test(right)) return true;
  const hasShortName = (long, short) => short.length >= 3 && !short.includes(' ') && long.split(' ').includes(short)
    && !separateTrack(long);
  return hasShortName(left, right) || hasShortName(right, left);
}

function safeUrl(value) {
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || /^(?:api\.)?openalex\.org$/i.test(url.hostname)) return null;
    return url.href;
  } catch { return null; }
}

function yearOf(value) {
  return String(value ?? '').match(/\b(?:18|19|20|21)\d{2}\b/)?.[0] ?? null;
}

// Allow punctuation, hyphenation and a small number of editorial variations.
// A non-exact title is review-only unless the caller also supplied the exact DOI.
function titleEvidence(left, right) {
  const a = normalizeTitleForMatching(left);
  const b = normalizeTitleForMatching(right);
  if (!a || !b) return null;
  if (a === b) return 'exact';
  const words = a.split(' ');
  const other = b.split(' ');
  if (a.replace(/ /g, '') === b.replace(/ /g, '')) return 'close';
  if (Math.min(words.length, other.length) < 5) return null;
  const distinct = (xs) => xs.filter((word) => /[\d+#]|^(?:no|not|non|without|with|vs|ii|iii|iv)$/i.test(word)).join(' ');
  if (distinct(words) !== distinct(other)) return null;
  const remaining = [...other];
  let common = 0;
  for (const word of words) {
    const index = remaining.indexOf(word);
    if (index >= 0) { common++; remaining.splice(index, 1); }
  }
  return 2 * common / (words.length + other.length) >= 0.90 ? 'close' : null;
}

function assess(query, raw) {
  const title = plainText(raw?.title);
  if (!title || !raw?.source) return null;
  const doi = normalizeDoi(raw.doi);
  const requested = normalizeDoi(query.doi);
  const sameDoi = Boolean(requested && requested === doi);
  const id = extractArxivId(query.doi, query.url);
  const recordId = extractArxivId(doi, raw.url);
  const sameArxiv = Boolean(id && recordId && id.toLowerCase() === recordId.toLowerCase());
  if (id && recordId && !sameArxiv) return null;
  const matchTitle = titleEvidence(query.title, title);
  if (query.title && !matchTitle) return null;
  if (!query.title && !(sameDoi || sameArxiv)) return null;
  const authors = (Array.isArray(raw.authors) ? raw.authors : []).map(plainText).filter(Boolean);
  const author = authorsOverlap(query.authors, authors);
  const year = yearOf(raw.year);
  const localYear = yearOf(query.year);
  const delta = year && localYear ? Number(year) - Number(localYear) : null;
  if (author === false || (delta !== null && (delta < -2 || delta > 3))) return null;
  const publication = plainText(raw.publication) || null;
  const kind = isPreprintDoi(doi) || isPreprintVenue(publication) || raw.kind === 'preprint'
    ? 'preprint' : publication ? 'published' : 'unknown';
  const normalized = normalizeTitleForMatching(title);
  const distinctive = normalized.length >= 30 && normalized.split(' ').length >= 5 ||
    (normalized.match(/\p{Script=Han}/gu) || []).length >= 12;
  const weak = !sameDoi && !sameArxiv && (matchTitle !== 'exact' ||
    (!author && !distinctive) || (delta !== null && Math.abs(delta) > 1 && !author));
  const url = safeUrl(raw.url);
  const record = {
    source: raw.source, title, authors, year, kind,
    ...(raw.venueKind && kind === 'published' ? {venueKind:raw.venueKind} : {}),
    ...(raw.registeredVenue?.container && kind === 'published' ? {registeredVenue:{
      container: plainText(raw.registeredVenue.container).slice(0, 260),
      issue: plainText(raw.registeredVenue.issue).slice(0, 40) || null,
    }} : {}),
    publication: isPreprintDoi(doi) && !isPreprintVenue(publication)
      ? (recordId ? 'arXiv' : null) : publication,
    doi: doi || null,
    url: (doi && (kind !== 'preprint' || !url) ? 'https://doi.org/' + doi : url) || null,
    abstractText: plainText(raw.abstractText) || null,
    ...(Number.isFinite(raw.citedByCount) ? { citedByCount: raw.citedByCount } : {}),
    match: { doi: sameDoi, arxiv: sameArxiv, title: matchTitle, author, year: delta === null ? null : delta === 0 },
  };
  const priority = (sameDoi && !isPreprintDoi(doi) ? 200 : 0) + (weak ? 0 : 100) +
    (kind === 'published' ? 42 : kind === 'unknown' ? 12 : 0) + (sameArxiv || sameDoi ? 10 : 0) +
    (doi ? 8 : 0) + (author ? 4 : 0) + (delta === 0 ? 2 : 0) +
    ({crossref: 1, datacite: 1, dblp: 0.8, arxiv: 0.5, openalex: 0.4, openreview: 0.3}[raw.source] || 0);
  return {record, priority, weak};
}

function conflictingSources(first, second) {
  if (!titleEvidence(first.title, second.title) || authorsOverlap(first.authors, second.authors) === false) return true;
  if (first.year && second.year && Math.abs(Number(first.year) - Number(second.year)) > 1) return true;
  if (!first.publication || !second.publication) return false;
  if (compatibleVenues(first.publication, second.publication)) return false;
  // The generic PACM journal from a secondary provider is consistent with
  // its registered issue. Two different issues are not interchangeable.
  return !(first.registeredVenue?.container === second.publication ||
    second.registeredVenue?.container === first.publication);
}

function chooseMetadata(query, results) {
  const ranked = results.map((item) => assess(query, item)).filter(Boolean).sort((a,b) => b.priority - a.priority);
  if (!ranked.length) return null;
  const primary = ranked[0];
  const best = primary.record;
  const requested = normalizeDoi(query.doi);
  const pinned = best.match.doi && !isPreprintDoi(requested);
  const alternatives = [];
  const sources = new Set([best.source]);
  let ambiguous = false;
  let sourceConflict = false;
  const addAlternative = (other) => {
    if (alternatives.length < 3 && !alternatives.some((a) => a.doi === other.doi &&
        a.publication === other.publication && a.title === other.title)) alternatives.push(other);
  };
  for (const {record: other, weak} of ranked.slice(1)) {
    if (weak && !primary.weak) continue;
    const exactDoi = best.doi && best.doi === other.doi;
    const sameArxiv = extractArxivId(best.doi, best.url) &&
      extractArxivId(best.doi, best.url) === extractArxivId(other.doi, other.url);
    if (exactDoi || sameArxiv) {
      if (conflictingSources(best, other)) {
        sourceConflict = true;
        addAlternative(other);
        continue;
      }
      // Only the same record may supply missing data. No borrowing a venue from a different DOI.
      sources.add(other.source);
      if (!best.authors.length) best.authors = other.authors;
      best.abstractText ||= other.abstractText;
      best.year ||= other.year;
      if ((best.kind === 'unknown' && other.publication) ||
          (exactDoi && expandsVenue(best.publication, other.publication))) {
        best.publication = other.publication;
        best.venueKind = other.venueKind;
        best.registeredVenue = other.registeredVenue;
        best.kind = other.kind;
      }
      continue;
    }
    if (other.kind !== best.kind || pinned) continue;
    if (best.doi && other.doi || !compatibleVenues(best.publication, other.publication) ||
        authorsOverlap(best.authors, other.authors) === false) {
      ambiguous = true;
      addAlternative(other);
    }
  }
  best.source = [...sources].join('+');
  const upgrade = best.kind === 'published' && Boolean(best.doi) && isPreprintDoi(requested);
  let reason = null;
  const linkDoi = normalizeDoi(query.url);
  if (requested && linkDoi && requested !== linkDoi && !isPreprintDoi(linkDoi)) reason = 'doi';
  else if (requested && !best.match.doi && !upgrade) reason = 'doi';
  else if (sourceConflict) reason = 'sources';
  else if (proceedings(best.publication, best)?.track === 'conflict' ||
      proceedings(query.publication, query)?.track === 'conflict') reason = 'venue';
  else if (ambiguous) reason = 'multiple';
  else if (primary.weak || best.match.title === 'close') reason = 'weak';
  else if (query.publication && !isPreprintVenue(query.publication) &&
      (best.kind === 'preprint' || (!compatibleVenues(query.publication, best.publication) &&
        !confirmsVenue(query.publication,best.publication,best.venueKind)))) reason = 'venue';
  else if (query.doi && !requested && !extractArxivId(query.doi)) reason = 'doi';
  if (reason) best.reviewReason = reason;
  if (alternatives.length) best.alternatives = alternatives;
  return best;
}

function hasIncompleteAuthors(authors) {
  return !authorKeys(authors).length || (authors.length === 1 &&
    /\bet\s+al\.?\s*$/i.test(authors[0]?.name || authors[0]));
}

function planMetadataUpdate(paper, result) {
  const patch = {};
  if (!result || result.reviewReason) return patch;
  const current = normalizeDoi(paper.doi);
  const upgrade = result.kind === 'published' && result.doi &&
    (isPreprintDoi(current) || isPreprintVenue(paper.publication)) &&
    (!current || isPreprintDoi(current) || current === result.doi);
  const set = (key, allowed) => {
    if (allowed && result[key] && result[key] !== paper[key]) patch[key] = result[key];
  };
  const expansion = result.kind === 'published' && (result.match?.doi || result.match?.title === 'exact' && result.match.author) &&
    expandsVenue(paper.publication, result.publication);
  set('publication', isPlaceholderVenue(paper.publication) || upgrade || expansion);
  set('doi', !paper.doi || (upgrade && isPreprintDoi(current)));
  set('url', !paper.url || (upgrade && Boolean(extractArxivId('', paper.url))));
  set('year', !paper.year || (upgrade && Number(result.year) > Number(paper.year)));
  set('abstractText', !paper.abstractText);
  if (hasIncompleteAuthors(paper.authors) && authorKeys(result.authors).length) patch.authors = result.authors;
  return patch;
}

module.exports = {
  normalizeDoi, extractArxivId, decodeHtmlEntities, plainText, normalizeTitleForMatching, authorsOverlap,
  isPreprintDoi, isPreprintVenue, needsVenueLookup, hasIncompleteAuthors, chooseMetadata, planMetadataUpdate,
};
