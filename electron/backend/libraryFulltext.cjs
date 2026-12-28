const { parentPort, workerData } = require('node:worker_threads');

function hasFulltextFts(db) {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'paper_fulltext_fts'")
    .get();
  return Boolean(row?.name);
}

function identifierKind(query) {
  if (/^10\.\d{4,9}\/\S+$/i.test(query)) return 'doi';
  if (/^\d{4}\.[a-z]+-[a-z0-9-]+\.\d+$/i.test(query)) return 'anthology';
  if (/^(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[a-z-]+)?\/\d{7})$/i.test(query)) return 'arxiv';
  return '';
}

// A reference may end with a period or include a versioned PDF URL.
// Do not count "study.820" for "study.82", even if the correct reference
// comes later in the same document. Use this same location for the preview.
function identifierIndex(lower, needle, kind) {
  let pos = lower.indexOf(needle);
  while (pos >= 0) {
    if (!/[a-z0-9_]/.test(lower.charAt(pos - 1))) {
      let tail = lower.slice(pos + needle.length);
      if (kind === 'arxiv') tail = tail.replace(/^v\d+/, '');
      if (kind !== 'doi') tail = tail.replace(/^\.(pdf|bib)\b/, '');
      if (!/^(?:[a-z0-9_]|[./:;+-][a-z0-9])/.test(tail)) return pos;
    }
    pos = lower.indexOf(needle, pos + 1);
  }
  return -1;
}

function buildFulltextSnippet(text, query) {
  const content = String(text ?? '');
  const trimmedQuery = String(query ?? '').trim();
  if (!content || !trimmedQuery) return '';
  const lower = content.toLowerCase();
  const terms = identifierKind(trimmedQuery) ? [] : [
    trimmedQuery.toLowerCase(),
    ...trimmedQuery
      .toLowerCase()
      .split(/\s+/)
      .filter((t) => t.length >= 2),
  ];
  let idx = terms.length ? -1 : identifierIndex(lower, trimmedQuery.toLowerCase(), identifierKind(trimmedQuery));
  let matchLen = trimmedQuery.length;
  for (const term of terms) {
    const pos = lower.indexOf(term);
    if (pos >= 0) {
      idx = pos;
      matchLen = term.length;
      break;
    }
  }
  if (idx < 0) return content.slice(0, 96);
  const start = Math.max(0, idx - 32);
  const end = Math.min(content.length, idx + matchLen + 60);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < content.length ? '…' : '';
  return `${prefix}${content.slice(start, end).trim()}${suffix}`;
}

function buildSafeFtsMatchQuery(query) {
  const tokens = String(query ?? '')
    .trim()
    .split(/[\s"'*():^+\-.,;/\\]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && /[a-z0-9]/i.test(t));
  if (tokens.length === 0) return '';
  return tokens.map((token) => `"${token.replace(/"/g, '')}"*`).join(' AND ');
}

// FTS matches prefixes and non-adjacent terms. Literal matches also find
// CJK text and words containing the query away from the start of a token.
function matchingIds(db, query, limit = -1) {
  if (query.length < 2) return [];
  const found = new Set();
  // unicode61 strips punctuation. Keep wildcard-looking characters literal
  // so a query such as "80_" doesn't also match "80%".
  const identifier = identifierKind(query);
  if (!identifier && !/[\u4e00-\u9fff%_\\]/.test(query) && hasFulltextFts(db)) {
    const match = buildSafeFtsMatchQuery(query);
    if (match) {
      try {
        const hits = db.prepare(`
          SELECT pf.paper_id FROM paper_fulltext_fts fts
          JOIN paper_fulltext pf ON pf.paper_id = fts.paper_id
          WHERE paper_fulltext_fts MATCH ? LIMIT ?
        `).all(match, limit);
        for (const item of hits) found.add(item.paper_id);
      } catch { /* A malformed or unavailable FTS index can use literal matches. */ }
    }
  }
  if (found.size && (found.size === limit ||
      found.size === db.prepare('SELECT COUNT(*) AS n FROM paper_fulltext').get().n)) return [...found];

  const pattern = `%${query.replace(/[%_\\]/g, '\\$&')}%`;
  if (identifier) {
    const needle = query.toLowerCase();
    const candidates = db.prepare("SELECT paper_id, full_text FROM paper_fulltext WHERE full_text LIKE ? ESCAPE '\\' COLLATE NOCASE");
    for (const row of candidates.iterate(pattern)) {
      if (identifierIndex(row.full_text.toLowerCase(), needle, identifier) < 0) continue;
      found.add(row.paper_id);
      if (found.size === limit) break;
    }
    return [...found];
  }
  const rows = db.prepare(`
    SELECT paper_id FROM paper_fulltext
    WHERE full_text LIKE ? ESCAPE '\\' COLLATE NOCASE LIMIT ?
  `).all(pattern, limit);
  for (const { paper_id } of rows) {
    found.add(paper_id);
    if (found.size === limit) break;
  }
  return [...found];
}

function snippetCount(limit) {
  return Math.max(1, Math.min(200, Math.floor(Number(limit) || 50)));
}

function searchFulltext(db, { query, idsOnly, limit, paperIds }) {
  if (idsOnly) return matchingIds(db, query);
  const count = snippetCount(limit);
  const ids = paperIds ? paperIds.slice(0, count) : matchingIds(db, query, count);
  // Read one row at a time. A 200-result page can otherwise materialize
  // tens of megabytes of PDF text just to display a few words per paper.
  const text = db.prepare('SELECT full_text FROM paper_fulltext WHERE paper_id = ?');
  const hits = [];
  for (const paperId of ids) {
    const row = text.get(paperId);
    if (row) hits.push({ paperId, snippet: buildFulltextSnippet(row.full_text, query) });
  }
  return hits;
}

module.exports = { hasFulltextFts, searchFulltext, snippetCount };

if (parentPort && workerData?.readexFulltext) {
  const { DatabaseSync } = require('./nodeSqlite.cjs');
  parentPort.on('message', ({ id, request }) => {
    let db;
    try {
      // No live handle between queries. A profile can be restored or
      // replaced on Windows while the idle worker still exists.
      db = new DatabaseSync(workerData.readexFulltext, { readOnly: true, timeout: 5000 });
      const result = searchFulltext(db, request);
      db.close();
      parentPort.postMessage({ id, result });
    } catch (error) {
      if (db?.isOpen) db.close();
      parentPort.postMessage({ id, error: error.message });
    }
  });
}
