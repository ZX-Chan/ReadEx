import type { BBox } from '../../types/reader';
import { isValidBBox } from '../../utils/bbox.ts';

type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>;

// PDF.js can emit several adjacent runs or nested span rects for one
// visual line. Merge on the same baseline only, and never bridge columns.
export function selectionLines(rects: ArrayLike<Edges>, page: Edges): BBox[] {
  const width = page.right - page.left;
  const height = page.bottom - page.top;
  if (!(width > 0 && height > 0)) return [];
  const fragments: BBox[] = [];
  for (let i = 0; i < rects.length; i++) {
    const rect = rects[i];
    const box: BBox = [Math.max(page.left, rect.left), Math.max(page.top, rect.top),
      Math.min(page.right, rect.right), Math.min(page.bottom, rect.bottom)];
    if (isValidBBox(box)) fragments.push(box);
  }
  fragments.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const rows: BBox[][] = [];
  for (const box of fragments) {
    const row = rows[rows.length - 1];
    const first = row?.[0];
    const lineHeight = first ? first[3] - first[1] : 0;
    const boxHeight = box[3] - box[1];
    const overlap = first ? Math.min(box[3], first[3]) - box[1] : 0;
    if (row && overlap >= Math.max(lineHeight, boxHeight) * .66) row.push(box);
    else rows.push([box]);
  }
  const lines: BBox[] = [];
  for (const row of rows) {
    row.sort((a, b) => a[0] - b[0]);
    let line: BBox | undefined;
    for (const box of row) {
      if (!line || box[0] - line[2] > Math.min(line[3] - line[1], box[3] - box[1]) * .42) {
        line = box;
        lines.push(line);
      } else {
        line[1] = Math.min(line[1], box[1]);
        line[2] = Math.max(line[2], box[2]);
        line[3] = Math.max(line[3], box[3]);
      }
    }
  }
  const x = (v: number) => Math.round((v - page.left) * 100000 / width) / 100;
  const y = (v: number) => Math.round((v - page.top) * 100000 / height) / 100;
  return lines.map(([x1, y1, x2, y2]): BBox => [x(x1), y(y1), x(x2), y(y2)]).filter(isValidBBox);
}

export function markSegments(mark: { bbox: BBox; lineBboxes?: BBox[] }): BBox[] {
  const parts = mark.lineBboxes;
  if (Array.isArray(parts) && parts.length && parts.every(box => Array.isArray(box) && isValidBBox(box))) return parts;
  return [mark.bbox];
}
