import type { DocumentChatAttachment, PaperAnnotation } from '../../types/reader';
import { markColor } from '../pdf/pdfMarkGeometry.ts';
import { estimateTextTokens } from './buddyIndex.ts';

// New marks retain a long passage without allowing Select All to create a
// second full paper in the annotation history. Never split a Unicode scalar.
const MAX_QUOTE_LENGTH = 4000;
export function savedHighlight(text: string) {
  const trimmed = text.trim();
  const quoteTruncated = trimmed.length > MAX_QUOTE_LENGTH;
  const quote = quoteTruncated
    ? trimmed.slice(0, MAX_QUOTE_LENGTH).replace(/[\ud800-\udbff]$/, '').trimEnd()
    : trimmed;
  return { quote, quoteTruncated };
}

export interface HighlightClip {
  id: string;
  page: number;
  text: string;
  underline: boolean;
  pens: string[];
  partial: 'possible' | 'known' | null;
  location: NonNullable<DocumentChatAttachment['pdfLocation']>;
}

export function highlightClips(marks: PaperAnnotation[]): HighlightClip[] {
  const clips: HighlightClip[] = [];
  const seen = new Map<string, HighlightClip>();
  // User selections have a verbatim quote. Buddy pins can be a generated
  // interpretation, a thumbnail caption or even an image filename.
  const eligible = marks.filter(m => (m.blockType === 'user-highlight' || m.blockType === 'user-underline') &&
    Number.isSafeInteger(m.pageIndex) && m.pageIndex >= 0 && typeof m.quote === 'string');
  eligible.sort((a, b) => a.pageIndex - b.pageIndex || (a.bbox?.[1] ?? 0) - (b.bbox?.[1] ?? 0) ||
    (a.bbox?.[0] ?? 0) - (b.bbox?.[0] ?? 0) || a.createdAt - b.createdAt);
  for (const mark of eligible) {
    const text = mark.quote?.trim();
    if (!text) continue;
    const page = mark.pageIndex + 1;
    const underline = mark.blockType === 'user-underline';
    const pen = underline ? 'underline' : markColor(mark).toLowerCase();
    // Multiple pens on the same words share a row. Equal strings elsewhere
    // on the page must still jump to their respective locations.
    const key = JSON.stringify([page, mark.bboxCoordinateSystem, mark.bbox, text]);
    const previous = seen.get(key);
    if (previous) {
      if (!previous.pens.includes(pen)) previous.pens.push(pen);
      continue;
    }
    const clip: HighlightClip = {
      id: mark.id, text, page, underline, pens: [pen],
      partial: mark.quoteTruncated ? 'known' : mark.quoteTruncated == null && text.length === 500 ? 'possible' : null,
      location: {
        pageNumber: page, bbox: mark.bbox,
        bboxCoordinateSystem: mark.bboxCoordinateSystem, bboxPageSize: mark.bboxPageSize,
      },
    };
    seen.set(key, clip);
    clips.push(clip);
  }
  return clips;
}

export function countPens(clips: HighlightClip[]) {
  const counts = new Map<string, number>();
  for (const clip of clips) {
    for (const pen of clip.pens) counts.set(pen, (counts.get(pen) ?? 0) + 1);
  }
  return counts;
}

export function clipMatches(clip: HighlightClip, query: string, pen = '') {
  if (pen && !clip.pens.includes(pen)) return false;
  const needle = query.trim().toLowerCase();
  const page = /^(?:p\.?|第)\s*(\d+)\s*页?$/i.exec(needle);
  if (page) return clip.page === Number(page[1]);
  const haystack = (clip.page + ' ' + clip.text).toLowerCase();
  return needle.split(/\s+/).every(token => haystack.includes(token));
}

export function clipAttachment(clip: HighlightClip, english: boolean): DocumentChatAttachment {
  const label = english ? 'p.' + clip.page + ' quote' : '第 ' + clip.page + ' 页引文';
  const short = clip.text.replace(/\s+/g, ' ');
  return {
    id: 'clip-' + clip.id,
    name: label, kind: 'quote', mimeType: 'text/plain', size: clip.text.length,
    textContent: clip.text, pdfLocation: clip.location,
    summary: short.length <= 72 ? short : short.slice(0, 72).replace(/[\ud800-\udbff]$/, '') + '…',
  };
}

function distinctPassages(clips: HighlightClip[], seen = new Set<string>()) {
  return clips.filter(clip => {
    const key = clip.page + '\n' + clip.text;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function pendingQuotes(clips: HighlightClip[], current: DocumentChatAttachment[], english: boolean) {
  const existing = new Set(current.filter(item => item.kind === 'quote')
    .map(item => item.pdfLocation?.pageNumber + '\n' + item.textContent?.trim()));
  const additions = distinctPassages(clips, existing)
    .map(clip => clipAttachment(clip, english));
  const tokens = additions.reduce((n, item) => n + estimateTextTokens(item.name + '\n' + item.textContent) + 6, 0);
  return { additions, tokens };
}

export function copyHighlights(clips: HighlightClip[], title: string, english: boolean) {
  // Plain text, one source and page per quote, with no internal IDs or paths.
  return distinctPassages(clips).map(clip => [
    clip.text,
    '— ' + title.trim() + ' · ' + (english ? 'PDF p.' + clip.page : 'PDF 第 ' + clip.page + ' 页') +
      (clip.partial ? (english ? ' · Excerpt' : ' · 节选') : ''),
  ].join('\n')).join('\n\n');
}
