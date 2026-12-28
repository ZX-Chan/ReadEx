// Local three-way merge state, scoped to a repository and branch. Keep only
// fingerprints of acknowledged remarks. Unresolved alternatives stay on disk
// until an explicit choice; this file is never part of the synced tree.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

function fingerprint(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function remark(paper) {
  return String(paper.userNote ?? '');
}

function openJournal(appPaths, settings = {}) {
  const repo = fingerprint([settings.owner, settings.repo, settings.branch || 'main']);
  const file = appPaths?.dataDir && path.join(appPaths.dataDir, 'sync-history', repo + '.json');
  let state = { base: [], pending: [] };
  if (file && fs.existsSync(file)) {
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(state?.base) || !Array.isArray(state?.pending)) {
      throw new Error('备注同步历史不完整。已保留本机和云端数据。');
    }
  }
  const base = new Map(state.base);
  const pending = new Map(state.pending);
  const save = () => {
    if (!file) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = file + '.tmp';
    fs.writeFileSync(temp, JSON.stringify({ base: [...base], pending: [...pending] }), 'utf8');
    fs.renameSync(temp, file);
  };
  return { repo, base, pending, save };
}

function alternatives(previous, local, remote) {
  if (!previous) return [];
  const versions = new Set([...previous.previous, previous.local, previous.remote]);
  versions.delete(local);
  versions.delete(remote);
  return [...versions];
}

// A delayed inspector write can arrive after sync replaced the text on disk.
// Preserve that intervening version before applying the user's new text.
function recordConcurrentRemark(appPaths, library, paper, value, expected) {
  if (value === undefined || typeof expected !== 'string') return false;
  const saved = remark(paper);
  const local = String(value ?? '');
  if (saved === expected || saved === local) return false;
  if (!appPaths?.dataDir) throw new Error('无法保存备注的另一份版本。');
  const journal = openJournal(appPaths, library.githubSync);
  const previous = journal.pending.get(paper.id);
  const remote = previous?.remote ?? saved;
  const now = Date.now();
  journal.pending.set(paper.id, {
    local, remote,
    previous: previous ? alternatives({ ...previous, previous: [...previous.previous, saved] }, local, remote) : [],
    localAt: now, remoteAt: previous?.remoteAt ?? paper.updatedAt, detectedAt: now,
  });
  journal.save();
  return true;
}

function reconcileRemarks({ appPaths, library, merged, remote, mode, blocked, paperPath }) {
  const journal = openJournal(appPaths, library.githubSync);
  const locals = new Map(library.papers.map(p => [p.id, p]));
  const next = new Map();
  let changed = false;
  for (const paper of merged) {
    const { id } = paper;
    const local = locals.get(id);
    const other = remote.get(id);
    const file = paperPath(id);
    const previous = journal.pending.get(id);
    if (previous) blocked.add(file);
    if (mode !== 'push' && local && other) {
      const left = remark(local);
      const right = remark(other);
      const base = journal.base.get(id);
      if (previous || (left !== right && fingerprint(left) !== base && fingerprint(right) !== base)) {
        // Without a shared ancestor, keep both on the first disagreement too.
        paper.userNote = local.userNote;
        if (!previous || previous.local !== left || previous.remote !== right) {
          journal.pending.set(id, {
            local: left, remote: right, previous: alternatives(previous, left, right),
            localAt: local.updatedAt, remoteAt: other.updatedAt, detectedAt: Date.now(),
          });
          changed = true;
        }
        blocked.add(file);
      } else if (left !== right) {
        // An unrelated metadata edit must not overwrite a change to the remark.
        paper.userNote = fingerprint(left) === base ? other.userNote : local.userNote;
      }
    }
    if (blocked.has(file)) continue;
    const acknowledged = mode === 'pull' ? other : paper;
    if (acknowledged) next.set(id, fingerprint(remark(acknowledged)));
  }
  // A winning deletion has no remaining paper to review. Leave its local
  // alternatives recoverable, but do not block the tombstone or report a phantom conflict.
  if (changed) journal.save();

  return {
    acknowledge(papers) {
      // A pending save may have added conflicts while attachments transferred.
      const latest = openJournal(appPaths, library.githubSync);
      // Only advance the baseline after the push succeeded or a pull completed.
      let dirty = false;
      for (const [id, digest] of next) {
        if (latest.pending.has(id) || latest.base.get(id) === digest) continue;
        latest.base.set(id, digest);
        dirty = true;
      }
      if (dirty) latest.save();
      return papers.filter(p => latest.pending.has(p.id)).length;
    },
  };
}

function conflictView(journal, paper) {
  const entry = journal.pending.get(paper.id);
  if (!entry) return null;
  const local = remark(paper);
  return {
    ...entry,
    paperId: paper.id, title: paper.title, local,
    localAt: local === entry.local ? entry.localAt : paper.updatedAt,
    previous: alternatives(entry, local, entry.remote),
    revision: fingerprint([journal.repo, paper.id, entry, local]),
  };
}

function listConflicts(appPaths, library) {
  const journal = openJournal(appPaths, library.githubSync);
  if (!journal.pending.size) return [];
  return library.papers.map(p => conflictView(journal, p)).filter(Boolean)
    .sort((a, b) => b.detectedAt - a.detectedAt);
}

async function resolveConflict({ appPaths, store }, { paperId, revision, text }) {
  const library = store.load();
  const journal = openJournal(appPaths, library.githubSync);
  const paper = library.papers.find(p => p.id === paperId);
  const current = paper && conflictView(journal, paper);
  if (!current || revision !== current.revision || typeof text !== 'string') {
    throw new Error('备注已有变化，请重新对照最新版本。');
  }
  paper.userNote = text;
  paper.updatedAt = Math.max(Date.now(), (Number(paper.updatedAt) || 0) + 1, (Number(current.remoteAt) || 0) + 1);
  await store.save(library);
  const latest = openJournal(appPaths, library.githubSync);
  if (fingerprint(latest.pending.get(paperId) ?? null) !== fingerprint(journal.pending.get(paperId))) return;
  latest.base.set(paperId, fingerprint(current.remote));
  latest.pending.delete(paperId);
  latest.save();
}

module.exports = { listConflicts, reconcileRemarks, recordConcurrentRemark, resolveConflict };
