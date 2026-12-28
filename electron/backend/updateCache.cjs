const fs = require('node:fs/promises');
const path = require('node:path');

// NSIS may still hold its own executable when it launches the new app.
async function removeCachedFile(file, expected, { hashFile, checkFolder, delays }) {
  for (let attempt = 0; ; attempt++) {
    try {
      await checkFolder(file);
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink()) return false;
      if (expected) {
        if (!(await hashFile(file)).startsWith(expected)) return false;
      } else if (Date.now() - stat.mtimeMs < 86400_000) {
        return false;
      }
      await checkFolder(file);
      const current = await fs.lstat(file);
      if (!current.isFile() || current.ino !== stat.ino || current.size !== stat.size ||
          current.mtimeMs !== stat.mtimeMs) return false;
      await fs.unlink(file);
      return true;
    } catch (error) {
      if (!['EBUSY', 'EPERM', 'EACCES'].includes(error.code) || attempt >= delays.length) return false;
      await new Promise(resolve => setTimeout(resolve, delays[attempt]));
    }
  }
}

// Some previous versions only wrote a marker after launching NSIS. Recover
// unmarked downloads using the staging layout and the digest in its name.
async function cleanUpdateCache(root, version, marker, options) {
  const stat = await fs.lstat(root).catch(() => null);
  if (!stat?.isDirectory() || stat.isSymbolicLink()) return false;
  let removed = false;
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const match = /^(\d+\.\d+\.\d+)-([a-f0-9]{16})$/.exec(entry.name);
    if (!match || !entry.isDirectory() || entry.isSymbolicLink()) continue;
    const [, target, prefix] = match;
    const folder = path.join(root, entry.name);
    const installed = options.compare(version, target) >= 0;
    const items = await fs.readdir(folder, { withFileTypes: true }).catch(() => []);
    for (const item of items) {
      if (!item.isFile() || item.isSymbolicLink()) continue;
      const exact = marker?.targetVersion === target && marker.name === item.name &&
        /^[a-f0-9]{64}$/.test(marker.sha256) && marker.sha256.startsWith(prefix) && /\.(exe|msi)$/i.test(item.name);
      const artifact = /^ReadEx-(\d+\.\d+\.\d+)-win-x64\.(exe|msi)(\.part-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})?$/i.exec(item.name);
      if (!exact && artifact?.[1] !== target) continue;
      const partial = !!artifact?.[3];
      if (!partial && !installed) continue;
      const expected = partial ? null : exact ? marker.sha256 : prefix;
      const cleared = await removeCachedFile(path.join(folder, item.name), expected, options);
      removed = cleared || removed;
    }
    // Never recurse into the directory or touch any remaining entries.
    if (installed || !items.length) {
      const dir = await fs.lstat(folder).catch(() => null);
      if (dir?.isDirectory() && !dir.isSymbolicLink()) await fs.rmdir(folder).catch(() => {});
    }
  }
  return removed;
}

module.exports = { cleanUpdateCache };
