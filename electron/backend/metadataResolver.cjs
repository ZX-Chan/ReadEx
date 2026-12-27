const { anthologyDoiHint } = require('./proceedings.mjs');
const { appFetch } = require('./networkFetch.cjs');
const { issueVenue, issueCodes, expandsVenue, needsFullVenue, confirmsVenue } = require('./venueIdentity.mjs');
const {
  normalizeDoi, extractArxivId, isPreprintDoi, isPreprintVenue, plainText, chooseMetadata,
} = require('./metadataIdentity.cjs');

const list = (value) => Array.isArray(value) ? value : value == null ? [] : [value];
const first = (...values) => values.flat().find((v) => typeof v === 'string' && v.trim())?.trim() || null;
const encode = encodeURIComponent;

function crossrefVenue(item) {
  const container = first(item['container-title'], item.event?.name);
  if (!container) return null;
  const issue = issueVenue(container, first(item.issue, item['journal-issue']?.issue));
  if (issue) return issue;
  if (!issueCodes(container) && expandsVenue(container, first(item.event?.name))) return item.event.name;
  if (/^lecture notes in (?:computer science|artificial intelligence)$/i.test(container) && item.event?.name) {
    return item.event.name;
  }
  return container;
}

function crossrefRecord(item) {
  if (!item?.title || item.type && !['journal-article','proceedings-article','book-chapter','posted-content','report'].includes(item.type)) return null;
  if (item.subtype === 'peer-review' || item['update-to']?.length) return null;
  const title = first(item.title);
  const subtitle = first(item.subtitle);
  const publication = crossrefVenue(item);
  const event = Boolean(issueVenue(first(item['container-title']), first(item.issue, item['journal-issue']?.issue))) ||
    item.type === 'proceedings-article' ||
    item.type === 'book-chapter' && Boolean(item.event?.name);
  const venueKind = event ? 'conference' : item.type === 'journal-article' ? 'journal' : undefined;
  return {
    source: 'crossref', doi: item.DOI, url: item.URL,
    title: subtitle && title && !title.includes(subtitle) ? title + ': ' + subtitle : title,
    authors: list(item.author).map((a) => [a.given, a.family].filter(Boolean).join(' ') || a.name),
    year: (item.issued || item.published || item['published-print'] || item['published-online'])?.['date-parts']?.[0]?.[0],
    registeredVenue: {
      container: first(item['container-title'], item.event?.name),
      issue: first(item.issue, item['journal-issue']?.issue),
    },
    publication, venueKind, kind: item.type === 'posted-content' ? 'preprint' : undefined,
    abstractText: item.abstract,
  };
}

function dataCiteRecord(item) {
  const a = item?.attributes;
  if (!a || !list(a.titles).length) return null;
  const doi = normalizeDoi(a.doi || item.id);
  const resource = a.types?.resourceTypeGeneral;
  if (resource && !/^(?:text|preprint|journalarticle|conferencepaper|report)$/i.test(resource)) return null;
  const arxiv = extractArxivId(doi, a.url);
  return {
    source: 'datacite', doi, url: a.url, title: a.titles[0].title,
    authors: list(a.creators).map((c) => [c.givenName, c.familyName].filter(Boolean).join(' ') || c.name),
    year: a.publicationYear,
    publication: arxiv ? 'arXiv' : first(a.container?.title),
    venueKind: resource === 'JournalArticle' ? 'journal' : resource === 'ConferencePaper' ? 'conference' : undefined,
    kind: arxiv || resource === 'Preprint' ? 'preprint' : undefined,
    abstractText: list(a.descriptions).find((v) => v.descriptionType === 'Abstract')?.description,
  };
}

function openAlexRecord(item) {
  if (!item || item.is_retracted || item.is_paratext || /^(?:dataset|peer-review|erratum|editorial|paratext)$/i.test(item.type)) return null;
  const location = item.primary_location || {};
  const primary = location.source || item.host_venue;
  const preprint = item.type === 'preprint' || isPreprintDoi(normalizeDoi(item.doi));
  // Secondary locations can be unrelated repositories. They are download
  // options, never a substitute for the actual venue of publication.
  const publication = primary?.type === 'repository' && !isPreprintVenue(primary.display_name)
    ? null : first(primary?.display_name);
  const words = [];
  for (const [word, positions] of Object.entries(item.abstract_inverted_index ?? {})) {
    for (const pos of list(positions)) {
      if (Number.isInteger(pos) && pos >= 0 && pos < 10000) words[pos] = word;
    }
  }
  return {
    source: 'openalex', title: first(item.title, item.display_name), doi: item.doi,
    authors: list(item.authorships).map((a) => a?.author?.display_name),
    year: item.publication_year || item.publication_date,
    publication: preprint && !isPreprintVenue(publication) ? null : publication,
    venueKind: primary?.type === 'journal' || primary?.type === 'conference' ? primary.type : undefined,
    kind: preprint ? 'preprint' : undefined, url: location.landing_page_url,
    citedByCount: item.cited_by_count, abstractText: words.filter(Boolean).join(' '),
  };
}

function openReviewRecord(note) {
  const read = (field) => field?.value ?? field;
  const venue = first(read(note?.content?.venue));
  if (!venue || /submitted|submission|withdraw|reject|under review|workshop|corr\b|arxiv|decision pending/i.test(venue)) return null;
  const clean = venue.replace(/\s+(?:oral|poster|spotlight|regular|notable[- ]top[- ]\d+%?)$/i, '');
  return {
    source: 'openreview', title: read(note.content.title), authors: read(note.content.authors),
    year: venue.match(/\b20\d{2}\b/)?.[0], publication: clean,
    url: note.id ? 'https://openreview.net/forum?id=' + encode(note.id) : null,
    abstractText: read(note.content.abstract),
  };
}

function dblpRecord(hit) {
  const info = hit?.info;
  if (!info?.title || !info.venue) return null;
  return {
    source: 'dblp', title: info.title, authors: list(info.authors?.author).map((a) => a?.text || a),
    year: info.year, publication: first(info.venue), doi: info.doi, url: first(info.ee, info.url),
  };
}

function arxivRecords(xml) {
  const entries = String(xml).match(/<entry\b[^>]*>[\s\S]*?<\/entry>/gi) || [];
  return entries.map((entry) => {
    const read = (key) => plainText(entry.match(new RegExp('<' + key + '\\b[^>]*>([\\s\\S]*?)<\\/' + key + '>', 'i'))?.[1]);
    const id = extractArxivId('', read('id').replace(/^http:/, 'https:'));
    if (!id) return null;
    return {
      source: 'arxiv', title: read('title'), publication: 'arXiv', kind: 'preprint',
      authors: [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/gi)].map((m) => plainText(m[1])),
      year: read('published'), url: 'https://arxiv.org/abs/' + id, abstractText: read('summary'),
      // The arXiv DOI, when registered, is supplied by DataCite. An author
      // comment or journal-ref field alone never verifies a published record.
      relatedDoi: normalizeDoi(read('arxiv:doi')),
    };
  });
}

function createMetadataResolver({ fetch = appFetch, headers = {}, timeoutMs = 6500,
  crossrefIntervalMs = fetch === appFetch ? 1050 : 0, workCacheMs = 120_000 } = {}) {
  const works = new Map();
  let crossrefSlot = Promise.resolve();
  const inFlight = new Map();
  const backoff = new Map();

  function request(source, url) {
    if (inFlight.has(url)) return inFlight.get(url);
    if (Date.now() < (backoff.get(source) || 0)) return Promise.resolve(null);
    const pending = (async () => {
      if (source === 'crossref' && crossrefIntervalMs) {
        // Pace bursts across imports, verification and references. Queued work
        // checks the provider's cooldown again before opening a connection.
        const slot = crossrefSlot;
        crossrefSlot = slot.then(() => Date.now() < (backoff.get(source) || 0) ? undefined :
          new Promise(resolve => setTimeout(resolve, crossrefIntervalMs)));
        await slot;
        if (Date.now() < (backoff.get(source) || 0)) return null;
      }
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
      if (response.status === 429 || response.status === 503) {
        const retry = Number(response.headers?.get?.('retry-after')) || 60;
        backoff.set(source, Date.now() + Math.min(3600, Math.max(5, retry)) * 1000);
        return null;
      }
      if (response.status === 404) return {};
      if (!response.ok) return null;
      const type = response.headers?.get?.('content-type') || '';
      if (/text\/html/i.test(type) || response.status === 202) {
        // An interstitial or queued response isn't bibliographic data.
        backoff.set(source, Date.now() + 5 * 60_000);
        return null;
      }
      if (source === 'arxiv') return await response.text();
      return await response.json();
    })().catch(() => null).finally(() => inFlight.delete(url));
    inFlight.set(url, pending);
    return pending;
  }

  async function crossrefWork(doi, force = false) {
    const cached = works.get(doi);
    if (!force && cached?.until > Date.now()) return cached.item;
    const data = await request('crossref', 'https://api.crossref.org/works/' + encode(doi));
    if (!data) return null;
    const item = data.message;
    if (!item || normalizeDoi(item.DOI) !== doi) return {};
    if (workCacheMs > 0) {
      works.set(doi, {item, until: Date.now() + workCacheMs});
      if (works.size > 24) works.delete(works.keys().next().value);
    }
    return item;
  }

  async function references(doi, force = false) {
    const item = await crossrefWork(doi, force);
    if (!item?.DOI) throw new Error('Crossref record unavailable');
    return list(item.reference);
  }

  async function openAlex(doi, title, settings, onOpenAccessPdf) {
    if (settings?.openAlexEnabled === false || (!doi && !title)) return null;
    const address = new URL('https://api.openalex.org/works' + (doi ? '/' + encode('https://doi.org/' + doi) : ''));
    if (!doi) {
      address.searchParams.set('filter', 'title.search:' + title.replace(/[:,&|]/g, ' ').replace(/\s+/g, ' '));
      address.searchParams.set('per-page', '10');
    }
    if (settings?.openAlexApiKey?.trim()) address.searchParams.set('api_key', settings.openAlexApiKey.trim());
    if (settings?.openAlexMailto?.trim()) address.searchParams.set('mailto', settings.openAlexMailto.trim());
    const data = await request('openalex', address.href);
    if (!data) return null;
    if (!doi) return list(data.results).map(openAlexRecord).filter(Boolean);
    const record = openAlexRecord(data);
    if (!record || normalizeDoi(record.doi) !== doi) return [];
    if (onOpenAccessPdf) {
      const location = [data.best_oa_location, data.primary_location, ...list(data.locations)]
        .find(entry => entry?.is_oa !== false && /^https:\/\//i.test(entry?.pdf_url));
      if (location) onOpenAccessPdf(location.pdf_url);
    }
    return [record];
  }

  async function citations(paper, settings) {
    if (settings?.openAlexEnabled === false) return null;
    const doi = normalizeDoi(paper.doi);
    const records = await openAlex(doi, paper.title, settings);
    if (!records && backoff.get('openalex') > Date.now()) return { _rateLimited: true };
    const hit = chooseMetadata({ ...paper, publication: null }, records || []);
    return !hit?.reviewReason && (!doi || hit?.match.doi) ? hit : null;
  }

  async function lookup(input, settings = {}, onOpenAccessPdf) {
    const query = {
      doi: first(input?.doi) || normalizeDoi(input?.url) || anthologyDoiHint(input?.url),
      title: plainText(input?.title), year: input?.year, authors: input?.authors,
      publication: input?.publication, url: input?.url,
    };
    const doi = normalizeDoi(query.doi);
    const arxivId = extractArxivId(query.doi, query.url);
    if (!query.title && !arxivId && !doi) return null;

    const records = [];
    let responded = false;
    async function gather(...tasks) {
      const groups = await Promise.all(tasks.filter(Boolean).map((t) => t.catch(() => null)));
      for (const group of groups) {
        if (!group) continue;
        responded = true;
        records.push(...group.filter(Boolean));
      }
      return chooseMetadata(query, records);
    }
    async function crossref(id, title) {
      if (id) {
        const item = await crossrefWork(id);
        return item ? [crossrefRecord(item)] : null;
      }
      const data = await request('crossref', 'https://api.crossref.org/works?rows=10&query.title=' + encode(title));
      return data ? list(data.message?.items).map(crossrefRecord) : null;
    }
    async function dataCite(id, title) {
      const url = 'https://api.datacite.org/dois' + (id ? '/' + encode(id) :
        '?query=' + encode('titles.title:"' + title.replace(/["\\]/g, ' ') + '"') + '&page%5Bsize%5D=5');
      const data = await request('datacite', url);
      return data ? list(data.data).map(dataCiteRecord)
        .filter(record => record && (!id || record.doi === normalizeDoi(id))) : null;
    }
    async function arxiv(id, title) {
      const url = 'https://export.arxiv.org/api/query?' + (id ? 'id_list=' + encode(id) :
        'search_query=' + encode('ti:"' + title.replace(/"/g, '') + '"') + '&max_results=5');
      const data = await request('arxiv', url);
      return data ? arxivRecords(data) : null;
    }
    async function openReview(title) {
      const data = await request('openreview', 'https://api2.openreview.net/notes/search?term=' + encode(title) + '&limit=8');
      return data ? list(data.notes).map(openReviewRecord) : null;
    }
    async function dblp(title) {
      const data = await request('dblp', 'https://dblp.org/search/publ/api?q=' + encode(title) + '&format=json&h=8');
      return data ? list(data.result?.hits?.hit).map(dblpRecord) : null;
    }

    // On opening a library, confirm an abbreviated venue with just the DOI.
    // Never start title search, upload a manuscript or rewrite user fields here.
    if (input?.venueByDoiOnly === true) {
      if (!doi || isPreprintDoi(doi) || !query.title || !needsFullVenue(query.publication)) return null;
      const confirmed = (candidate) => candidate && !candidate.reviewReason &&
        candidate.kind === 'published' && candidate.match.doi && candidate.match.title === 'exact' &&
        (!query.authors?.length || candidate.match.author === true) &&
        confirmsVenue(query.publication, candidate.publication, candidate.venueKind);
      const primary = await gather(crossref(doi));
      if (confirmed(primary)) return primary;
      if (primary?.reviewReason || primary?.publication && !needsFullVenue(primary.publication)) return null;
      const alternate = await gather(openAlex(doi, '', settings));
      return confirmed(alternate) ? alternate : null;
    }

    let hit = null;
    if (doi && !isPreprintDoi(doi)) {
      hit = await gather(crossref(doi), openAlex(doi, '', settings, onOpenAccessPdf));
      if (!hit) hit = await gather(dataCite(doi));
      if (hit?.match.doi && hit.publication && hit.kind !== 'preprint' &&
          (hit.reviewReason || issueCodes(hit.publication) || !needsFullVenue(hit.publication))) return hit;
    }
    if (arxivId) {
      // Resolve the arXiv identifier directly when possible. A DataCite ID
      // is only returned to the caller if the registry confirms it.
      hit = await gather(dataCite('10.48550/arxiv.' + arxivId), arxiv(arxivId));
    } else if (isPreprintDoi(doi)) {
      hit = await gather(crossref(doi), dataCite(doi));
    }
    const seed = hit;
    if (!query.title && seed?.title && seed.kind === 'preprint') {
      query.title = seed.title;
      query.authors = seed.authors;
      query.year = seed.year;
    }
    if (query.title) {
      hit = await gather(crossref('', query.title), openAlex('', query.title, settings),
        !arxivId && !doi && dataCite('', query.title));
      if (!hit || hit.kind !== 'published' || hit.reviewReason === 'weak') {
        const link = records.find((r) => r.source === 'arxiv' && r.relatedDoi && chooseMetadata(query, [r]));
        hit = await gather(
          openReview(query.title), dblp(query.title),
          !arxivId && !hit && arxiv('', query.title),
          !arxivId && doi && dataCite('', query.title),
          link && crossref(link.relatedDoi),
        );
      }
    }
    if (!responded) throw new Error('METADATA_UNAVAILABLE');
    return hit;
  }

  return { lookup, citations, references };
}

module.exports = { createMetadataResolver };
