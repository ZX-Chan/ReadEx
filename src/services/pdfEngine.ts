// Only import this module when a PDF is actually needed. All reading,
// metadata and text extraction paths use the same engine and bundled worker.
import { GlobalWorkerOptions } from 'pdfjs-dist';

GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

export { getDocument } from 'pdfjs-dist';
