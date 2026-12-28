import type { PDFDocumentProxy } from 'pdfjs-dist';
import { pdfTextWithLayout } from '../utils/pdfTextLayout.ts';

type TextDocument = Pick<PDFDocumentProxy, 'numPages' | 'getPage'>;
export type AttachTextDocument = (opening: Promise<TextDocument>) => () => void;

// Share the formatting contract between the live reader and standalone files.
// Only standalone callers own their pages. Calling cleanup on a viewer page
// can discard resources while its canvas or text layer is still rendering.
export async function pdfDocumentText(
  pdf: TextDocument,
  options: { preserveLines?: boolean; cleanupPages?: boolean } = {},
): Promise<string> {
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    try {
      const { items } = await page.getTextContent();
      const text = options.preserveLines
        ? pdfTextWithLayout(items)
        : items.map(item => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ').trim();
      if (text) pages.push(`# Page ${pageNumber}\n${text}`);
    } finally {
      if (options.cleanupPages) page.cleanup();
    }
  }
  return pages.join('\n\n');
}

// Each source in a reader tab owns its own instance. A delayed extraction
// never borrows a document from another tab or a subsequent source.
export function createReaderTextSource(
  loadFile: () => Promise<string>,
  onText: (text: string) => void,
) {
  let opening: Promise<TextDocument> | undefined;
  let pending: Promise<string> | undefined;
  const attach: AttachTextDocument = task => {
    opening = task;
    return () => {
      if (opening === task) opening = undefined;
    };
  };

  async function extract() {
    const task = opening;
    if (task) {
      try {
        const doc = await task;
        if (opening === task) return await pdfDocumentText(doc, { preserveLines: true });
      } catch {
        // A stage change can detach the viewer while it is reading a page.
        // Retry with the original file and propagate errors from that path.
      }
    }
    return loadFile();
  }

  const read = () => {
    if (!pending) {
      pending = extract().then(text => {
        if (text.trim()) onText(text);
        return text;
      }).catch(error => {
        pending = undefined;
        throw error;
      });
    }
    return pending;
  };
  return { attach, read };
}
