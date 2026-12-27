import type { DocumentChatAttachment } from '../../types/reader';

/** Coordinates are fractions of the displayed page in its original rotation. */
export interface PdfArea {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function pdfCanvasAttachment(
  canvas: HTMLCanvasElement, area: PdfArea, page: number, name: string,
): DocumentChatAttachment | null {
  const { left: x, top: y, width: w, height: h } = area;
  if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 ||
      x + w > 1.00001 || y + h > 1.00001 || !canvas.width || !canvas.height) return null;
  const width = w * canvas.width;
  const height = h * canvas.height;
  const scale = Math.min(1, 1500 / Math.max(width, height));
  const crop = document.createElement('canvas');
  crop.width = Math.max(1, Math.round(width * scale));
  crop.height = Math.max(1, Math.round(height * scale));
  const ctx = crop.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, crop.width, crop.height);
  ctx.drawImage(canvas, x * canvas.width, y * canvas.height, width, height, 0, 0, crop.width, crop.height);
  const dataUrl = crop.toDataURL('image/png');
  if (!dataUrl.startsWith('data:image/png')) return null;
  return {
    id: crypto.randomUUID(), kind: 'screenshot', name, dataUrl, mimeType: 'image/png',
    size: Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * .75),
    pdfLocation: {
      pageNumber: page,
      bbox: [x * 1000, y * 1000, Math.min(1, x + w) * 1000, Math.min(1, y + h) * 1000],
      bboxCoordinateSystem: 'normalized-1000',
    },
  };
}
