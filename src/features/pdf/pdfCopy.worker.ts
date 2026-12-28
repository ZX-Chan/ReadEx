import { makePdfCopy, type PdfCopyRequest } from './pdfCopy';

self.onmessage = async ({ data }: MessageEvent<PdfCopyRequest>) => {
  try {
    const bytes = await makePdfCopy(data);
    self.postMessage({ bytes }, { transfer: [bytes.buffer] });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'unsupported' });
  }
};
