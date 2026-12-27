const path = require('node:path');
const { cleanString, readJson, writeJsonSync } = require('./utils.cjs');

const TOMBSTONE_STORE_FILE = 'readex-sync-tombstones.json';
const TOMBSTONE_BUCKETS = ['papers', 'categories', 'graphRelations'];

function createEmptyTombstones() {
  return {
    version: 1,
    papers: {},
    categories: {},
    graphRelations: {},
  };
}

function normalizeBucket(rawBucket) {
  const out = {};
  if (!rawBucket || typeof rawBucket !== 'object') {
    return out;
  }
  for (const [rawId, rawTs] of Object.entries(rawBucket)) {
    const key = cleanString(rawId);
    const ts = Number(rawTs);
    if (!key || !Number.isFinite(ts) || ts <= 0) continue;
    out[key] = Math.trunc(ts);
  }
  return out;
}

function normalizeTombstones(raw) {
  const input = raw && typeof raw === 'object' ? raw : {};
  return {
    version: 1,
    papers: normalizeBucket(input.papers),
    categories: normalizeBucket(input.categories),
    graphRelations: normalizeBucket(input.graphRelations),
  };
}

function mergeTombstones(localRaw, remoteRaw) {
  const local = normalizeTombstones(localRaw);
  const remote = normalizeTombstones(remoteRaw);
  const merged = createEmptyTombstones();

  for (const bucket of TOMBSTONE_BUCKETS) {
    const target = merged[bucket];
    for (const [id, ts] of Object.entries(local[bucket])) {
      target[id] = Math.max(target[id] || 0, ts);
    }
    for (const [id, ts] of Object.entries(remote[bucket])) {
      target[id] = Math.max(target[id] || 0, ts);
    }
  }

  return merged;
}

function tombstoneStorePath(appPaths) {
  if (!appPaths?.dataDir) return '';
  return path.join(appPaths.dataDir, TOMBSTONE_STORE_FILE);
}

function loadLocalTombstones(appPaths) {
  const filePath = tombstoneStorePath(appPaths);
  if (!filePath) return createEmptyTombstones();
  return normalizeTombstones(readJson(filePath, null));
}

function saveLocalTombstones(appPaths, tombstones) {
  const filePath = tombstoneStorePath(appPaths);
  if (!filePath) return;
  writeJsonSync(filePath, normalizeTombstones(tombstones));
}

function recordLocalTombstones(appPaths, bucket, ids, timestampMs = Date.now()) {
  if (!appPaths?.dataDir || !TOMBSTONE_BUCKETS.includes(bucket)) return;
  const ts = Math.trunc(Number(timestampMs) || Date.now());
  if (!Number.isFinite(ts) || ts <= 0) return;

  const list = Array.isArray(ids) ? ids : [ids];
  const validIds = list.map(cleanString).filter(Boolean);
  if (validIds.length === 0) return;

  const tombstones = loadLocalTombstones(appPaths);
  const target = tombstones[bucket];
  let changed = false;
  for (const id of validIds) {
    if ((target[id] || 0) < ts) {
      target[id] = ts;
      changed = true;
    }
  }
  if (changed) {
    saveLocalTombstones(appPaths, tombstones);
  }
}

module.exports = {
  TOMBSTONE_STORE_FILE,
  createEmptyTombstones,
  loadLocalTombstones,
  mergeTombstones,
  normalizeTombstones,
  recordLocalTombstones,
  saveLocalTombstones,
};
