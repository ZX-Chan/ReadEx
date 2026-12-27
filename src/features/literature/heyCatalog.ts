import { buildBuddyIndex, createTextSearch, estimateTextTokens, tokenPrefix } from '../reader/buddyIndex.ts';

interface CatalogEntry { id: string; text: string }
interface LocalHit { paperId: string; snippet: string }

export const CATALOG_TOKENS = 3000;
const MAX_CANDIDATES = 24;
const MAX_PER_PAPER = 235;

/** The full metadata stays local. Only IDs present in the actual prompt can
 * be returned or trigger a second PDF lookup. Entries are newest first. */
export function createHeyCatalog(rows: CatalogEntry[]) {
  const byId = new Map(rows.map(row => [row.id, row]));
  let rank: ReturnType<typeof createTextSearch<CatalogEntry>> | undefined;
  const rankRows = (query: string, limit: number) => {
    const extra = [
      [/位置先验/, 'position prior'], [/检索|召回/, 'retrieval recall'], [/多模态/, 'multimodal'],
      [/大模型|语言模型/, 'LLM language model'], [/推理/, 'reasoning'], [/幻觉/, 'hallucination'],
      [/向量/, 'embedding vector'], [/图像/, 'image'], [/推荐/, 'recommendation'],
    ] as const;
    const terms = extra.filter(([pattern]) => pattern.test(query)).map(([, words]) => words).join(' ');
    return (rank ??= createTextSearch(rows))(query + ' ' + terms, limit);
  };

  // Keep the recency fallback out of instant suggestions. A user pressing ↓
  // should only see something related to what they actually typed.
  let instant: Array<{id: string; title: string; text: string}> | undefined;
  const quickMatch = (query: string) => {
    const key = query.trim().normalize('NFKC').toLowerCase();
    if (key.length < 2) return [];
    instant ??= rows.map(({id, text}) => {
      const normalized = text.normalize('NFKC').toLowerCase();
      return {id, title: normalized.split(' | ', 1)[0], text: normalized};
    });
    const found = new Set<string>();
    for (const field of ['title', 'text'] as const) {
      for (const row of instant) {
        if (row[field].includes(key)) found.add(row.id);
        if (found.size >= 3) return [...found];
      }
    }
    for (const row of rankRows(key, 3)) found.add(row.id);
    return [...found].slice(0, 3);
  };

  const select = (query: string, hits: LocalHit[] = [], previousIds: string[] = []) => {
    const snippets = new Map(hits.map(hit => [hit.paperId, hit.snippet]));
    const ranked = rankRows(query, MAX_CANDIDATES);
    const candidates = new Set<string>([
      ...ranked.slice(0, 6).map(item => item.id),
      ...hits.slice(0, 6).map(hit => hit.paperId),
      ...previousIds.slice(0, 5),
      ...ranked.slice(6).map(item => item.id),
      ...hits.slice(6).map(hit => hit.paperId),
    ]);
    // Retain all small collections and use recent items when lexical matching
    // has too little signal, for example a question about "my last import".
    if (rows.length <= MAX_CANDIDATES || candidates.size < 6) {
      const limit = rows.length <= MAX_CANDIDATES || !candidates.size ? MAX_CANDIDATES : 6;
      for (const row of rows) {
        if (candidates.size >= limit) break;
        candidates.add(row.id);
      }
    }
    const validIds = new Set<string>();
    const lines: string[] = [];
    let remaining = CATALOG_TOKENS;
    for (const id of candidates) {
      const entry = byId.get(id);
      if (!entry || validIds.size >= MAX_CANDIDATES) continue;
      const prefix = id + ' | ';
      const snippet = snippets.get(id);
      const evidence = snippet ? ' | match:' + tokenPrefix(snippet.replace(/\s+/g, ' '), 65) : '';
      const budget = Math.min(remaining, MAX_PER_PAPER) - estimateTextTokens(prefix + evidence) - 2;
      if (budget < 24) continue;
      const line = prefix + tokenPrefix(entry.text, budget) + evidence;
      const cost = estimateTextTokens(line + '\n');
      if (cost > remaining) continue;
      lines.push(line);
      remaining -= cost;
      validIds.add(id);
    }
    return { text: lines.join('\n'), validIds, total: rows.length };
  };
  return Object.assign(select, { quickMatch });
}

export function heyPdfExcerpt(source: string, query: string): string {
  const index = buildBuddyIndex(source);
  const hits = index.search(query, 3);
  const parts = hits.length ? hits : index.passages.slice(0, 2);
  return tokenPrefix(parts.map(p => 'p.' + p.page + ' ' + tokenPrefix(p.text, 220)).join('\n'), 420);
}
