import { EncryptedPDFError, PDFDict, PDFDocument, PDFName, PDFNumber } from 'pdf-lib';
import type { PdfMark } from './pdfMarkGeometry';

export interface PdfCopyRequest {
  bytes: Uint8Array;
  pageCount: number;
  marks: PdfMark[];
}

// A normal appearance stream makes the mark visible in viewers which do
// not synthesize text markup from QuadPoints. Keep it a native annotation.
function attachMark(document: PDFDocument, mark: PdfMark, seen: Set<number>) {
  const page = document.getPage(mark.page - 1);
  const ctx = document.context;
  const quadPoints = mark.lines.flat();
  const xs = quadPoints.filter((_, i) => i % 2 === 0);
  const ys = quadPoints.filter((_, i) => i % 2 === 1);
  const rect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const highlight = mark.kind === 'Highlight';
  const numbers = (...args: number[]) => args.map(v => PDFNumber.of(v).toString()).join(' ');
  const stream = ['q', '/Ink gs', numbers(...mark.color) + ' rg'];
  for (const [ax,ay,bx,by,cx,cy,dx,dy] of mark.lines) {
    // A narrow band at the bottom of the *displayed* line also works
    // for pages whose text runs vertically in the underlying PDF.
    const band = highlight ? 1 : .095;
    stream.push(
      numbers(cx + (ax - cx) * band, cy + (ay - cy) * band) + ' m',
      numbers(dx + (bx - dx) * band, dy + (by - dy) * band) + ' l',
      numbers(dx,dy) + ' l', numbers(cx,cy) + ' l', 'h f',
    );
  }
  stream.push('Q');
  const appearance = ctx.register(ctx.flateStream(stream.join('\n'), {
    Type: 'XObject', Subtype: 'Form', BBox: rect,
    Resources: { ExtGState: { Ink: { Type: 'ExtGState', ca: highlight ? .28 : 1, BM: highlight ? 'Multiply' : 'Normal' } } },
  }));
  const ref = ctx.register(ctx.obj({
    Type: 'Annot', Subtype: mark.kind, P: page.ref,
    Rect: rect, QuadPoints: quadPoints, C: mark.color, F: 4,
    AP: { N: appearance }, Border: [0, 0, 0],
  }));
  // A document may share an indirect annotation array between pages.
  if (!seen.has(mark.page)) {
    const array = page.node.Annots()?.clone(ctx) ?? ctx.obj([]);
    page.node.set(PDFName.Annots, array);
    seen.add(mark.page);
  }
  page.node.Annots()!.push(ref);
}

export async function makePdfCopy({ bytes, marks, pageCount }: PdfCopyRequest) {
  const document = await PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: true })
    .catch(error => { throw new Error(error instanceof EncryptedPDFError ? 'encrypted' : 'unsupported'); });
  if (document.getPageCount() !== pageCount || !marks.length) throw new Error('page');
  // Rewriting a signed file would invalidate that signature.
  if (document.catalog.has(PDFName.of('Perms')) || document.context.enumerateIndirectObjects().some(([, obj]) =>
    obj instanceof PDFDict && (obj.has(PDFName.of('ByteRange')) || obj.get(PDFName.of('Type')) === PDFName.of('Sig') ||
      (obj.get(PDFName.of('FT')) === PDFName.of('Sig') && obj.has(PDFName.of('V')))))) {
    throw new Error('signed');
  }
  const seen = new Set<number>();
  for (const mark of marks) attachMark(document, mark, seen);
  return document.save({ updateFieldAppearances: false, addDefaultPage: false });
}
