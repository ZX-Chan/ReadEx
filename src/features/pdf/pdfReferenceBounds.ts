import type { PdfArea } from './pdfCanvasAttachment.ts';
import type { PaperReference } from './pdfReferenceIndex.ts';
import { findQuoteFragments } from './pdfQuoteHighlight.ts';

export interface PageLine extends PdfArea { text: string }
export const fullPage: PdfArea = { left: 0, top: 0, width: 1, height: 1 };
const right = (r: PdfArea) => r.left + r.width;
const bottom = (r: PdfArea) => r.top + r.height;
const clamp = (n: number) => Math.min(1, Math.max(0, n));

export function areaBetween(x1: number, y1: number, x2: number, y2: number): PdfArea {
  const left = Math.min(clamp(x1), clamp(x2)), top = Math.min(clamp(y1), clamp(y2));
  return { left, top, width: Math.max(clamp(x1), clamp(x2)) - left, height: Math.max(clamp(y1), clamp(y2)) - top };
}

export function encompassing(rects: PdfArea[]) {
  return areaBetween(
    Math.min(...rects.map(r => r.left)), Math.min(...rects.map(r => r.top)),
    Math.max(...rects.map(right)), Math.max(...rects.map(bottom)),
  );
}

export interface ReferenceBounds {
  preview: PdfArea;
  caption?: PdfArea;
}

/** Estimate the viewing window only. No inferred rectangle is ever sent as a screenshot. */
export function referenceBounds(lines: PageLine[], ref: Pick<PaperReference, 'kind' | 'text'>): ReferenceBounds {
  const parts = findQuoteFragments(lines.map(line => line.text), ref.text);
  if (!parts.length) return { preview: fullPage };
  const caption = encompassing(parts.map(part => lines[part.index]));
  // Look for actual body columns on both sides of the page, ignoring short
  // plot labels. A centered equation on a single-column page stays full width.
  const body = lines.filter(line => line.width > .23 && line.text.length >= 18);
  const columns = body.filter(line => right(line) < .515).length >= 2 &&
    body.filter(line => line.left > .485).length >= 2;
  const x1 = columns && caption.left >= .49 ? .495 : Math.min(.052, caption.left - .015);
  const x2 = columns && right(caption) <= .51 ? .505 : Math.max(.948, right(caption) + .015);
  const window = (top: number, end: number) => ({ preview: areaBetween(x1, top, x2, end), caption });
  if (ref.kind === 'citation' || ref.kind === 'equation') {
    // Stop at the whitespace before adjacent lines, even on tightly set pages.
    const padding = ref.kind === 'citation' ? .016 : .035;
    let top = caption.top - padding, end = bottom(caption) + padding;
    for (const line of lines) {
      if (line.left >= x2 || right(line) <= x1) continue;
      if (bottom(line) < caption.top) top = Math.max(top, (bottom(line) + caption.top) / 2);
      if (line.top > bottom(caption)) end = Math.min(end, (bottom(caption) + line.top) / 2);
    }
    return window(top, end);
  }

  // Figures tend to precede their captions, tables tend to follow. Prefer the
  // opposite side if body text immediately follows/precedes the caption there.
  let above = Math.max(.01, caption.top - .55);
  let below = Math.min(.99, bottom(caption) + .55);
  for (const line of lines) {
    if (line.left >= x2 || right(line) <= x1) continue;
    const overlap = Math.min(right(line), x2) - Math.max(line.left, x1);
    const paragraphEnd = line.text.length > 6 && /[.!?。！？][”’)]?$/.test(line.text) && line.left < x1 + .13;
    if (!paragraphEnd && (line.text.length < 18 || overlap < (x2 - x1) * .51 && line.text.length < 50)) continue;
    if (bottom(line) < caption.top) above = Math.max(above, bottom(line) + .004);
    if (line.top > bottom(caption)) below = Math.min(below, line.top - .004);
  }
  const before = caption.top - above;
  const after = below - bottom(caption);
  const preferAbove = ref.kind === 'figure' ? before > .065 || before >= after : after < .065 && before > after;
  if (preferAbove) return window(Math.min(above, caption.top - .06), bottom(caption) + .014);
  return window(caption.top - .014, Math.max(below, bottom(caption) + .06));
}
