import type { BuddyIndex, BuddyPage } from '../reader/buddyIndex.ts';
import type { PdfCrossRefKind } from './pdfCrossRefPreview.ts';

export type ReferenceKind = PdfCrossRefKind;
export interface ReferenceToken {
  kind: ReferenceKind;
  number: string;
  start: number;
  end: number;
}

export interface ReferencePlace {
  page: number;
  /** UTF-16 offset in the local page text, not an index into the PDF stream. */
  offset: number;
  text: string;
  /** Range of the label within a mention excerpt. */
  emphasis?: [number, number];
}

export interface PaperReference extends ReferencePlace {
  kind: ReferenceKind;
  number: string;
  mentions: ReferencePlace[];
}

export interface PdfPageJump {
  pageIndex: number;
  nonce: number;
  /** A click on an inferred target in Buddy opens a preview in place. */
  reference?: Pick<ReferenceToken, 'kind' | 'number'>;
}

export interface ReferenceIndex {
  entries: PaperReference[];
  resolve: (token: Pick<ReferenceToken, 'kind' | 'number'>, page: number) => PaperReference | undefined;
}

const id = String.raw`(?:[A-Z](?:\.)?)?\d{1,3}(?:[.\-]\d{1,3}){0,2}(?:[a-z]|[（(][a-z][)）])?`;
const labelPattern = new RegExp(
  String.raw`(\b(?:fig(?:ure)?s?\.?|tab(?:le)?s?\.?)|图|表|(?:\beq(?:uation)?s?\.?|公式|式)\s*[（(]?)\s*(${id}|[IVX]{1,6})(?![a-z0-9]|[.]\d)`,
  'giu',
);
const bracketPattern = /[\[［]\s*[1-9]\d{0,2}(?:\s*[,，–-]\s*[1-9]\d{0,2})*\s*[\]］]/gu;
const mathTag = new RegExp(String.raw`[（(]\s*(${id})\s*[)）]\s*[,，.。]?\s*$`, 'iu');
const mathSigns = /[=≔≜∝≈≃≡≠⩾≥≤<>∫∑∏∥→↦∈⊂∇√∞]/u;
const bibliography = /^(?:(?:\d{1,2}|[IVX]+)[.、]?\s*)?(?:references(?: and notes)?|bibliography|参考文献)\s*[:：]?$/i;
const citationLine = /^\s*[\[［]\s*([1-9]\d{0,2})\s*[\]］]\s*(.*)$/;
const bibliographyItem = /^([1-9]\d{0,2})[.、]\s+(.{8,})$/;
const year = /\b(?:19|20)\d{2}[a-z]?\b/;
const stopAtHeading = /^(?:abstract|references|bibliography|conclusions?|appendix\b.*|参考文献|附录.*|(?:[1-9]\d?(?:\.\d+){0,3}[.、]?\s+)[A-Z\u3400-\u9fff][^.,;。！？]{1,65})$/i;

const cleanId = (number: string) => number.replace(/[\s()（）]/g, '').toUpperCase();
const keyFor = (token: Pick<ReferenceToken, 'kind' | 'number'>) => token.kind + ':' + cleanId(token.number);

export function referenceLabel(token: Pick<ReferenceToken, 'kind' | 'number'>, english = false): string {
  const n = token.number;
  switch (token.kind) {
    case 'figure': return (english ? 'Figure ' : '图 ') + n;
    case 'table': return (english ? 'Table ' : '表 ') + n;
    case 'equation': return (english ? 'Eq. (' : '式 (') + n + ')';
    case 'citation': return '[' + n + ']';
  }
}

/** Keep exact character ranges. A single PDF text run can contain several
 * different references and ordinary prose between them. */
export function referenceTokens(text: string): ReferenceToken[] {
  const tokens: ReferenceToken[] = [];
  for (const match of text.matchAll(labelPattern)) {
    const label = match[1];
    const kind = /^(?:fig|图)/i.test(label) ? 'figure' : /^(?:tab|表)/i.test(label) ? 'table' : 'equation';
    const raw = match[2];
    if (!/\d/.test(raw) && (kind !== 'table' || raw !== raw.toUpperCase() ||
      !/^X{0,3}(?:IX|IV|V?I{0,3})$/.test(raw))) continue;
    const start = match.index!;
    let end = start + match[0].length;
    if (kind === 'equation' && /[（(]/.test(match[0]) && /[）)]/.test(text[end] ?? '')) end++;
    tokens.push({ kind, number: raw.replace(/[\s()（）]/g, ''), start, end });
  }
  for (const match of text.matchAll(bracketPattern)) {
    const items = [...match[0].matchAll(/\d+/g)];
    items.forEach((item, i) => {
      const pos = match.index! + item.index!;
      tokens.push({
        kind: 'citation', number: item[0],
        start: i === 0 ? match.index! : pos,
        end: i === items.length - 1 ? match.index! + match[0].length : pos + item[0].length,
      });
    });
  }
  return tokens.sort((a, b) => a.start - b.start);
}

function captionScore(line: string, token: ReferenceToken) {
  const after = line.slice(token.end);
  if (/^\s*[,，、;；?？]/.test(after)) return 0;
  const labelOnly = !after.trim();
  const separator = /^\s*[.．:：。—–-]/.test(after);
  const body = after.replace(/^\s*[.．:：。—–-]?\s*/, '');
  // A line break immediately before "Table 1 shows ..." does not make it a caption.
  if (!separator && /^(?:(?:also |clearly |below |above )?(?:shows?|compare[sd]?|presents?|summari[sz]es?|illustrates?|suggests?|depicts?|lists?|gives?|reports?|displays?|provides?|reveals?|describes?|demonstrates?|indicates?|contains?|plots?|is|are|and|or|in|of|for|we|to|from|where|was|has|can|see|as)\b|[中上和与及或在为的可]|所示|给出|显示|展示|表明|列出|说明|可以|见|比较了)/i.test(body)) return 0;
  if (separator) return 4;
  if (labelOnly) return 3;
  return /^\s+(?:[A-Z\d\u3400-\u9fff]|[（(])/.test(after) ? 2 : 0;
}

interface Line {
  value: string;
  offset: number;
  tokens: ReferenceToken[];
}

function continuation(lines: Line[], start: number, kind: ReferenceKind) {
  const isSource = kind === 'citation';
  let result = lines[start].value;
  for (let i = start + 1; i < Math.min(start + (isSource ? 8 : 6), lines.length); i++) {
    const { value, tokens } = lines[i];
    if (!value || tokens[0]?.start === 0 || stopAtHeading.test(value) ||
        isSource && bibliographyItem.test(value) || result.length + value.length > 720) break;
    if (!isSource) {
      if (/[。！？.!?]["”’)\]]?$/.test(result) && result.replace(/^[^.:：]+[.:：]\s*/, '').length > 0) break;
      if (mathSigns.test(value) || /(?:\d+[.%]?\s+){2,}/.test(value)) break;
      if (kind === 'table' && i > start + 1 && !/[a-z\u3400-\u9fff]$/.test(result)) break;
    }
    result += '\n' + value;
  }
  return result.slice(0, 720);
}

type Candidate = { ref: PaperReference; score: number };

function pageLines({ text }: BuddyPage): Line[] {
  const result: Line[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    const value = line.trim();
    result.push({ value, offset: offset + line.indexOf(value), tokens: referenceTokens(value) });
    offset += line.length + 1;
  }
  return result;
}

function buildReferenceIndex(index: BuddyIndex): ReferenceIndex {
  const best = new Map<string, Candidate[]>();
  const uses: Array<ReferencePlace & { token: ReferenceToken }> = [];
  let inReferences = false;

  for (const page of index.pages.values()) {
    const lines = pageLines(page);
    const numberedSources = lines.filter(row => citationLine.test(row.value)).length;
    const record = (kind: ReferenceKind, number: string, row: Line, text: string, score: number) => {
      const ref: PaperReference = { kind, number, page: page.number, text, offset: row.offset, mentions: [] };
      const key = keyFor(ref);
      const previous = best.get(key) ?? [];
      if (previous.length && previous[0].score > score) return;
      if (!previous.length || previous[0].score < score) best.set(key, [{ ref, score }]);
      else if (previous[previous.length - 1].ref.page !== page.number) previous.push({ ref, score });
    };

    for (const [i, row] of lines.entries()) {
      const { value, tokens } = row;
      if (!value) continue;
      if (bibliography.test(value)) { inReferences = true; continue; }
      if (/^(?:appendix|supplementary (?:materials?|results)|附录)(?:$|[\s.:：A-Z\d])/i.test(value)) inReferences = false;
      const first = tokens[0];
      const entry = value.match(citationLine) ?? (inReferences ? value.match(bibliographyItem) : null);
      if (entry && (inReferences || numberedSources >= 2 || year.test(entry[2]))) {
        record('citation', entry[1], row, continuation(lines, i, 'citation'), inReferences ? 5 : 2);
        continue;
      }
      let caption = false;
      if (first?.start === 0 && (first.kind === 'figure' || first.kind === 'table')) {
        const score = captionScore(value, first);
        if (score) {
          record(first.kind, first.number, row, continuation(lines, i, first.kind), score);
          caption = true;
        }
      }

      const tag = value.match(mathTag);
      if (tag && !caption) {
        const prefix = value.slice(0, tag.index).trim();
        const prev = lines[i - 1]?.value ? lines[i - 1] : lines[i - 2];
        const eq = prefix ? row : prev;
        if (eq && eq.value.length <= 280 && mathSigns.test(eq.value) &&
            !/(?:\b(?:eq(?:uation)?s?\.?)|式)\s*$/i.test(prefix) &&
            !/[。！？.!?]$/.test(eq.value)) {
          record('equation', tag[1], eq, prefix ? value : eq.value + '\n' + value, 4);
        }
      }

      for (const token of tokens) {
        if (caption && first === token) continue;
        // Keep the label visible even in a long Chinese line with no spaces.
        let start = Math.max(0, token.start - 32);
        let end = Math.min(value.length, token.end + 84);
        if (start && /[a-z\d]/i.test(value[start - 1])) {
          const boundary = value.indexOf(' ', start);
          if (boundary >= start && boundary < token.start) start = boundary + 1;
        }
        if (end < value.length && /[a-z\d]/i.test(value[end])) {
          const boundary = value.lastIndexOf(' ', end);
          if (boundary > token.end) end = boundary;
        }
        if (/[\uDC00-\uDFFF]/.test(value[start])) start--;
        if (/[\uD800-\uDBFF]/.test(value[end - 1])) end++;
        uses.push({
          token, page: page.number, offset: row.offset + start,
          text: value.slice(start, end), emphasis: [token.start - start, token.end - start],
        });
      }
    }
  }

  function resolve(token: Pick<ReferenceToken, 'kind' | 'number'>, page: number) {
    const key = keyFor(token);
    const list = best.get(key) ?? best.get(key.replace(/(\d)[A-Z]$/, '$1'));
    if (!list?.length) return;
    return list.reduce((a, b) => Math.abs(a.ref.page - page) <= Math.abs(b.ref.page - page) ? a : b).ref;
  }
  // Only one shortcut per physical page, in document order.
  for (const { token, ...place } of uses) {
    const ref = resolve(token, place.page);
    if (!ref || ref.mentions[ref.mentions.length - 1]?.page === place.page) continue;
    ref.mentions.push(place);
  }
  const entries = Array.from(best.values()).flatMap(items => items.map(item => item.ref))
    .sort((a, b) => a.page - b.page || a.offset - b.offset);
  return { entries, resolve };
}

// The reader already extracted all text, including pages past p.80. Do not
// start a second PDF pass for hover, search or sidebar navigation.
const cache = new WeakMap<BuddyIndex, ReferenceIndex>();
export function referenceIndex(index: BuddyIndex) {
  let result = cache.get(index);
  if (!result) {
    result = buildReferenceIndex(index);
    cache.set(index, result);
  }
  return result;
}

export function filterReferences(items: PaperReference[], query: string, kind?: ReferenceKind) {
  const compact = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const page = query.trim().match(/^(?:p(?:age)?\.?\s*|第\s*)(\d+)\s*页?$/i);
  const key = compact(query);
  return items.filter(item => {
    if (kind && kind !== item.kind) return false;
    if (page) return item.page === Number(page[1]);
    if (!key) return true;
    const words = [referenceLabel(item), referenceLabel(item, true), item.text];
    if (item.kind === 'figure') words.push('Fig.' + item.number);
    if (item.kind === 'equation') words.push('公式' + item.number, 'Eq.' + item.number);
    return words.some(word => compact(word).includes(key));
  });
}
