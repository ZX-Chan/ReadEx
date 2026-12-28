import type { PaperAnnotation } from '../../types/reader';
import { isValidBBox } from '../../utils/bbox.ts';
import { markSegments } from './selectionLines.ts';

export type MarkKind = 'Highlight' | 'Underline';
export type PdfMark = {
  page: number;
  kind: MarkKind;
  color: number[];
  // PDF text markup order, one quad per visible line fragment.
  lines: number[][];
};

interface Viewport {
  width: number;
  height: number;
  convertToPdfPoint: (x: number, y: number) => number[];
}

export function markKind(item: PaperAnnotation): MarkKind | undefined {
  if (item.blockType === 'user-highlight') return 'Highlight';
  if (item.blockType === 'user-underline') return 'Underline';
}

export function markColor(item: Pick<PaperAnnotation, 'blockId' | 'markInk'>) {
  if (typeof item.markInk === 'string' && /^#[0-9a-f]{6}$/i.test(item.markInk)) return item.markInk;
  const id = typeof item.blockId === 'string' ? item.blockId : '';
  return id.match(/^user-(?:hl|ul):(#[0-9a-f]{6}):/i)?.[1] ?? '#eab308';
}

// Convert using the same PDF.js viewport as the reader. It already accounts
// for the crop box, page rotation, units and the inverted Y axis. Do not
// forward annotation notes, copied text, message ids or paths to the writer.
export async function pdfMarks(
  items: readonly PaperAnnotation[],
  pageCount: number,
  viewport: (page: number) => Promise<Viewport>,
): Promise<PdfMark[]> {
  const views = new Map<number, Viewport>();
  const marks: PdfMark[] = [];
  for (const item of items) {
    const kind = markKind(item);
    if (!kind) continue;
    const page = item.pageIndex + 1;
    if (!Number.isInteger(page) || page < 1 || page > pageCount) throw new Error('page');
    const view = views.get(page) ?? await viewport(page);
    views.set(page, view);
    const [width, height] = item.bboxCoordinateSystem === 'normalized-1000' ? [1000, 1000] :
      item.bboxPageSize ?? [view.width, view.height];
    if (!(width > 0 && height > 0)) throw new Error('page');
    const point = (x: number, y: number) => view.convertToPdfPoint(x * view.width / width, y * view.height / height);
    const lines = markSegments(item).map(box => {
      if (!isValidBBox(box)) throw new Error('page');
      const [l, t, r, b] = box;
      if (l < 0 || t < 0 || r > width || b > height) throw new Error('page');
      const quad = [...point(l,t), ...point(r,t), ...point(l,b), ...point(r,b)];
      if (quad.length !== 8 || !quad.every(Number.isFinite)) throw new Error('page');
      return quad;
    });
    const hex = markColor(item);
    const color = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    marks.push({ page, color, lines, kind });
  }
  return marks;
}
