const fs = require('node:fs/promises');
const path = require('node:path');

// Copy exports never replace an existing document, including another link
// to the original. Only the path returned by the native save dialog is used.
async function savePdfCopy(bytes, defaultPath, choosePath) {
  if (!(bytes instanceof Uint8Array) || Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('ascii', 0, 5) !== '%PDF-') {
    throw new Error('Invalid PDF copy');
  }
  const base = defaultPath.replace(/\.pdf$/i, '');
  let suggested = base + '.pdf';
  for (let n = 2; n < 100 && await fs.lstat(suggested).catch(() => false); n++) {
    suggested = base + '-' + n + '.pdf';
  }
  const target = await choosePath(suggested);
  if (!target) return { status: 'canceled' };
  if (path.extname(target).toLowerCase() !== '.pdf') return { status: 'extension' };
  let file;
  try {
    file = await fs.open(target, 'wx');
  } catch (error) {
    if (error?.code === 'EEXIST') return { status: 'exists' };
    throw error;
  }
  try {
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
  } catch (error) {
    await fs.unlink(target).catch(() => {});
    throw error;
  }
  return { status: 'saved', path: target };
}

module.exports = { savePdfCopy };
