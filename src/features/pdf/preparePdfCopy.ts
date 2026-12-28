import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PaperAnnotation } from '../../types/reader';
import type { PdfCopyRequest } from './pdfCopy';
import { pdfMarks } from './pdfMarkGeometry';

export async function preparePdfCopy(
  pdf: PDFDocumentProxy,
  selection: PaperAnnotation[],
  signal: AbortSignal,
): Promise<Uint8Array> {
  const pageCount = pdf.numPages;
  const marks = await pdfMarks(selection, pageCount, async number => {
    signal.throwIfAborted();
    const page = await pdf.getPage(number);
    return page.getViewport({ scale: 1 });
  });
  signal.throwIfAborted();
  // PDF.js serializes its own toolbar annotations first. The worker receives
  // an independent buffer so transfer cannot detach the currently open PDF.
  const saved = pdf.annotationStorage.size ? await pdf.saveDocument() : await pdf.getData();
  signal.throwIfAborted();
  const bytes = new Uint8Array(saved);
  const worker = new Worker(new URL('./pdfCopy.worker.ts', import.meta.url), { type: 'module' });
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = ({ data }) => {
        signal.removeEventListener('abort', abort);
        if (data.bytes instanceof Uint8Array) resolve(data.bytes);
        else reject(new Error(data.error));
      };
      worker.onerror = () => {
        signal.removeEventListener('abort', abort);
        reject(new Error('unsupported'));
      };
      worker.postMessage({ bytes, marks, pageCount } satisfies PdfCopyRequest, [bytes.buffer]);
    });
  } finally {
    worker.terminate();
  }
}
