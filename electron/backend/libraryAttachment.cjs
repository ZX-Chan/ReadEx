const fs = require('node:fs/promises');
const path = require('node:path');
const { id, hashFile, isPdf, now, safeFileName } = require('./utils.cjs');

async function looksLikePdf(file, size) {
  const handle = await fs.open(file, 'r');
  try {
    const head = Buffer.alloc(Math.min(size, 1024));
    const tail = Buffer.alloc(Math.min(size, 8192));
    await handle.read(head, 0, head.length, 0);
    await handle.read(tail, 0, tail.length, size - tail.length);
    return head.includes('%PDF-') && tail.includes('%%EOF');
  } finally {
    await handle.close();
  }
}

function response(store, result) {
  if (!result.paperId) return result;
  const paper = store.readCatalog().papers.find(p => p.id === result.paperId);
  return paper ? { status: result.status, paper } : { status: 'missing' };
}

// Only for records with no PDF. Make a managed copy even when the import
// preference is "move". The original file never belongs to this operation.
async function attachLibraryPdf(store, request = {}) {
  const { paperId, contentHash, title, doi, sourcePath } = request;
  if (typeof sourcePath !== 'string' || !path.isAbsolute(sourcePath) || !isPdf(sourcePath) ||
      !paperId || typeof title !== 'string' || !/^[a-f0-9]{64}$/.test(contentHash)) return { status: 'invalid' };
  const target = { paperId, contentHash, title, doi };
  const check = store.checkPdfTarget(target);
  if (check.status !== 'ready') return response(store, check);
  const stat = await fs.stat(sourcePath);
  if (!stat.isFile() || !await looksLikePdf(sourcePath, stat.size)) return { status: 'invalid' };

  const { storageDir } = check;
  const attachmentId = id('att');
  const fileName = safeFileName(path.basename(sourcePath));
  const relativePath = attachmentId + '.pdf';
  const storedPath = path.join(storageDir, relativePath);
  await fs.mkdir(storageDir, { recursive: true });
  await fs.copyFile(sourcePath, storedPath, fs.constants.COPYFILE_EXCL);
  let committed = false;
  try {
    // Bind the confirmed preview to the actual bytes in the library.
    if (await hashFile(storedPath) !== contentHash) return { status: 'changed' };
    const fileSize = (await fs.stat(storedPath)).size;
    const result = store.attachFirstPdf(target, {
      id: attachmentId, paperId, kind: 'pdf', originalPath: sourcePath, storedPath, relativePath,
      fileName, mimeType: 'application/pdf', fileSize, contentHash, createdAt: now(), missing: false,
    }, storageDir);
    committed = result.status === 'saved';
    return response(store, result);
  } finally {
    // Exclusively created above. Never remove a source or an existing copy.
    if (!committed) await fs.unlink(storedPath);
  }
}

module.exports = { attachLibraryPdf };
