import { AnnotationMode, type PDFDocumentProxy, type PDFPageProxy } from 'pdfjs-dist';
import { areaBetween, encompassing, type PageLine } from './pdfReferenceBounds';

export interface RenderedReferencePage {
  canvas: HTMLCanvasElement;
  lines: PageLine[];
}

type PageViewport = ReturnType<PDFPageProxy['getViewport']>;

async function measure(page: PDFPageProxy, viewport: PageViewport) {
  const { items } = await page.getTextContent();
  const { width, height } = viewport;
  const lines: PageLine[] = [];
  let row: PageLine[] = [];
  const flush = () => {
    if (!row.length) return;
    lines.push({ text: row.map(run => run.text).join(' '), ...encompassing(row) });
    row = [];
  };
  for (const item of items) {
    if (!('str' in item)) continue;
    const [a, b, , , x, y] = item.transform;
    if (item.str.trim()) {
      const size = Math.hypot(a, b) || 1;
      const [left, baseline] = viewport.convertToViewportPoint(x, y);
      const [end, bottom] = viewport.convertToViewportPoint(x + item.width * a / size, y + item.width * b / size);
      const h = item.height || size;
      const rect = areaBetween(
        left / width, (baseline - .9 * h) / height, end / width, (bottom + .24 * h) / height,
      );
      const previous = row[row.length - 1];
      if (previous && (Math.abs(rect.top - previous.top) > Math.max(.008, rect.height) ||
          rect.left > previous.left + previous.width + .08)) flush();
      row.push({ ...rect, text: item.str.trim() });
    }
    if (item.hasEOL) flush();
  }
  flush();
  return lines;
}

// The PDF.js viewer owns the page and its resources. Never call page.cleanup()
// here. Keep just two finished rasters across tabs and cancel abandoned work.
const recent = new Map<PDFDocumentProxy, RenderedReferencePage & { number: number }>();

export async function renderReferencePage(
  pdf: PDFDocumentProxy, number: number, signal: AbortSignal,
): Promise<RenderedReferencePage> {
  const cached = recent.get(pdf);
  if (cached?.number === number) return cached;
  const page = await pdf.getPage(number);
  signal.throwIfAborted();
  const initial = page.getViewport({ scale: 1 });
  const scale = Math.min(3, 2048 / Math.max(initial.width, initial.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const canvasContext = canvas.getContext('2d', { alpha: false });
  if (!canvasContext) throw new Error('Canvas unavailable');
  const task = page.render({ canvasContext, viewport, annotationMode: AnnotationMode.DISABLE });
  const cancel = () => task.cancel();
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const [lines] = await Promise.all([measure(page, initial).catch(() => []), task.promise]);
    signal.throwIfAborted();
    const rendered = { number, lines, canvas };
    recent.delete(pdf);
    recent.set(pdf, rendered);
    if (recent.size > 2) recent.delete(recent.keys().next().value!);
    return rendered;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}

export function forgetReferencePage(pdf: PDFDocumentProxy) {
  recent.delete(pdf);
}
