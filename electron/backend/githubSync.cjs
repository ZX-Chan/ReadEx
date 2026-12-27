const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { runWithConcurrency } = require('./githubSyncClient.cjs');
const {
  loadLocalTombstones,
  mergeTombstones,
  normalizeTombstones,
  saveLocalTombstones,
} = require('./syncTombstones.cjs');
const {
  cleanString,
  hashFile,
  pathExists,
  readJson,
  safeFileName,
  writeJsonSync,
} = require('./utils.cjs');

const SYNC_SCHEMA_VERSION = 1;
const SYNC_ROOT = 'readex-sync';
const MANIFEST_PATH = `${SYNC_ROOT}/manifest.json`;
const CATEGORIES_PATH = `${SYNC_ROOT}/categories.json`;
const NOTE_FOLDERS_PATH = `${SYNC_ROOT}/note-folders.json`;
const GRAPH_RELATIONS_PATH = `${SYNC_ROOT}/graph-relations.json`;
const SETTINGS_PATH = `${SYNC_ROOT}/settings.json`;
const TOMBSTONES_PATH = `${SYNC_ROOT}/tombstones.json`;
const PAPERS_PREFIX = `${SYNC_ROOT}/papers/`;
const NOTES_PREFIX = `${SYNC_ROOT}/notes/`;
const DERIVED_PREFIX = `${SYNC_ROOT}/derived/`;
const RELATION_STORE_FILE = 'paperquay-knowledge-graph-relations.json';

const SENSITIVE_KEY_PATTERN = /(api[_-]?key|token|password|secret|authorization|cookie|private[_-]?key)/i;

// Explicit allowlist of safe, portable ReaderSettings keys (never includes API keys, tokens, proxy, or local paths).
const SYNCABLE_READER_SETTINGS_KEYS = [
  'uiLanguage',
  'uiStyle',
  'navLayout',
  'uiFontFamily',
  'uiFontSize',
  'enableAnimations',
  'agentReasoningDisplay',
  'buddySystemPrompt',
  'buddyPrompts',
  'libraryVisibleColumns',
  'libraryCustomColumns',
  'libraryAllowHorizontalScroll',
  'autoLoadSiblingJson',
  'autoMineruParse',
  'autoGenerateSummary',
  'localRagEnabled',
  'localRagTopK',
  'ragSourceMode',
  'libraryBatchConcurrency',
  'showLibraryReadingHeatmap',
  'enablePdfReadingHeatmap',
  'enableSelectionTranslation',
  'highlightSelectionTranslation',
  'enablePdfParagraphTranslationPopover',
  'autoTranslateSelection',
  'autoTranslateImportedTitles',
  'smoothScroll',
  'compactReading',
  'showBlockMeta',
  'hidePageDecorationsInBlockView',
  'softPageShadow',
  'invertPdfInDarkMode',
  'translationBatchSize',
  'translationConcurrency',
  'translationRequestsPerMinute',
  'embeddingDimensions',
  'embeddingRequestTimeoutSeconds',
  'embeddingBatchSize',
  'modelRuntimeConfigs',
  'summarySourceMode',
  'summaryOutputLanguage',
  'qaSourceMode',
  'translationProvider',
  'selectionTranslationProvider',
  'translationSourceLanguage',
  'translationTargetLanguage',
  'translationDisplayMode',
];

// Explicit allowlist of safe, portable library.settings keys (excludes storageDir, zoteroLocalDataDir, openAlexApiKey, openAlexMailto).
const SYNCABLE_LIBRARY_SETTINGS_KEYS = [
  'importMode',
  'autoRenameFiles',
  'fileNamingRule',
  'createCategoryFolders',
  'folderWatchEnabled',
  'backupEnabled',
  'preserveOriginalPath',
  'openAlexEnabled',
];

function stripSensitiveFieldsDeep(value) {
  if (Array.isArray(value)) {
    return value.map((item) => stripSensitiveFieldsDeep(item));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) continue;
      out[key] = stripSensitiveFieldsDeep(val);
    }
    return out;
  }
  return value;
}

function pickAllowlistedSettings(source, allowlist) {
  if (!source || typeof source !== 'object') return {};
  const out = {};
  for (const key of allowlist) {
    if (Object.prototype.hasOwnProperty.call(source, key) && source[key] !== undefined) {
      out[key] = stripSensitiveFieldsDeep(source[key]);
    }
  }
  return out;
}

function sanitizeSettingsForSync(readerConfig, librarySettings) {
  const rawReaderSettings = readerConfig && typeof readerConfig === 'object' ? readerConfig.settings : null;
  const readerSettings = pickAllowlistedSettings(rawReaderSettings, SYNCABLE_READER_SETTINGS_KEYS);
  const safeLibrarySettings = pickAllowlistedSettings(librarySettings, SYNCABLE_LIBRARY_SETTINGS_KEYS);
  const updatedAtMs = Number(readerConfig?.settingsUpdatedAtMs) || 0;
  return {
    schemaVersion: SYNC_SCHEMA_VERSION,
    updatedAtMs,
    readerSettings,
    librarySettings: safeLibrarySettings,
  };
}

function mergeSyncedSettings(localConfig, localLibrarySettings, remotePayload, mode = 'sync') {
  if (!remotePayload || typeof remotePayload !== 'object') {
    return { applied: false, nextConfig: localConfig, nextLibrarySettings: localLibrarySettings };
  }
  const remoteTs = Number(remotePayload.updatedAtMs) || 0;
  const localTs = Number(localConfig?.settingsUpdatedAtMs) || 0;
  const shouldApply = mode === 'pull' || remoteTs > localTs || (localTs === 0 && remoteTs > 0);
  if (!shouldApply) {
    return { applied: false, nextConfig: localConfig, nextLibrarySettings: localLibrarySettings };
  }

  const safeRemoteReader = pickAllowlistedSettings(remotePayload.readerSettings, SYNCABLE_READER_SETTINGS_KEYS);
  const safeRemoteLibrary = pickAllowlistedSettings(remotePayload.librarySettings, SYNCABLE_LIBRARY_SETTINGS_KEYS);
  const baseConfig = localConfig && typeof localConfig === 'object' ? localConfig : { version: 1, settings: {} };
  const baseReaderSettings = baseConfig.settings && typeof baseConfig.settings === 'object' ? baseConfig.settings : {};
  const nextConfig = {
    ...baseConfig,
    settings: {
      ...baseReaderSettings,
      ...safeRemoteReader,
    },
    settingsUpdatedAtMs: remoteTs || Date.now(),
  };
  const nextLibrarySettings = {
    ...(localLibrarySettings && typeof localLibrarySettings === 'object' ? localLibrarySettings : {}),
    ...safeRemoteLibrary,
  };
  return {
    applied: true,
    nextConfig,
    nextLibrarySettings,
  };
}

function gitBlobSha(contentUtf8) {
  const buf = Buffer.from(String(contentUtf8 ?? ''), 'utf8');
  const header = Buffer.from(`blob ${buf.length}\0`, 'utf8');
  return crypto.createHash('sha1').update(header).update(buf).digest('hex');
}

function stableJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function pdfAssetName(contentHash) {
  return `pdf-${cleanString(contentHash).toLowerCase()}.pdf`;
}

function sanitizeEntitySegment(idValue) {
  return encodeURIComponent(cleanString(idValue)).replace(/%/g, '_');
}

function toPortableAttachment(attachment) {
  return {
    id: cleanString(attachment.id),
    paperId: cleanString(attachment.paperId),
    kind: cleanString(attachment.kind) || 'pdf',
    relativePath: cleanString(attachment.relativePath),
    fileName: cleanString(attachment.fileName) || 'document.pdf',
    mimeType: cleanString(attachment.mimeType) || 'application/pdf',
    fileSize: Number(attachment.fileSize) || 0,
    contentHash: cleanString(attachment.contentHash),
    createdAt: Number(attachment.createdAt) || 0,
    assetName: attachment.contentHash ? pdfAssetName(attachment.contentHash) : '',
  };
}

function toPortablePaper(paper) {
  return {
    id: cleanString(paper.id),
    title: String(paper.title ?? ''),
    translatedTitle: paper.translatedTitle ?? null,
    year: paper.year ?? null,
    publication: paper.publication ?? null,
    doi: paper.doi ?? null,
    url: paper.url ?? null,
    abstractText: paper.abstractText ?? null,
    importedAt: Number(paper.importedAt) || 0,
    updatedAt: Number(paper.updatedAt) || 0,
    lastReadAt: paper.lastReadAt != null ? Number(paper.lastReadAt) : null,
    readingProgress: Number(paper.readingProgress) || 0,
    isFavorite: Boolean(paper.isFavorite),
    userNote: paper.userNote ?? null,
    aiSummary: paper.aiSummary ?? null,
    citation: paper.citation ?? null,
    source: cleanString(paper.source) || 'local',
    sortOrder: Number(paper.sortOrder) || 0,
    keywords: Array.isArray(paper.keywords) ? paper.keywords : [],
    authors: Array.isArray(paper.authors) ? paper.authors : [],
    tags: Array.isArray(paper.tags) ? paper.tags : [],
    categoryIds: Array.isArray(paper.categoryIds) ? paper.categoryIds : [],
    attachments: Array.isArray(paper.attachments)
      ? paper.attachments.map(toPortableAttachment)
      : [],
  };
}

function mergeCategories(localCategories = [], remoteCategories = [], categoryTombstones = {}) {
  const map = new Map();
  for (const cat of localCategories) {
    if (cat?.id) map.set(cat.id, cat);
  }
  for (const remote of remoteCategories) {
    if (!remote?.id) continue;
    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, { ...remote, paperCount: 0 });
      continue;
    }
    const localTs = Number(local.updatedAt) || 0;
    const remoteTs = Number(remote.updatedAt) || 0;
    if (remoteTs > localTs) {
      map.set(remote.id, { ...local, ...remote, paperCount: 0 });
    }
  }
  return Array.from(map.values())
    .filter((cat) => {
      if (cat.isSystem) return true;
      const deletedAt = Number(categoryTombstones?.[cat.id]) || 0;
      const updatedAt = Number(cat.updatedAt || cat.createdAt) || 0;
      return deletedAt <= updatedAt;
    })
    .sort((a, b) => {
      if (Boolean(a.isSystem) !== Boolean(b.isSystem)) return a.isSystem ? -1 : 1;
      return (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    });
}

function mergeNoteFolders(localFolders = [], remoteFolders = []) {
  const map = new Map();
  for (const folder of localFolders) {
    if (folder?.id) map.set(folder.id, folder);
  }
  for (const remote of remoteFolders) {
    if (!remote?.id) continue;
    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, remote);
      continue;
    }
    const localTs = Number(local.updatedAt) || 0;
    const remoteTs = Number(remote.updatedAt) || 0;
    const remoteDeleted = remote.deletedAt != null;
    const localDeleted = local.deletedAt != null;
    if (remoteTs > localTs || (remoteTs === localTs && remoteDeleted && !localDeleted)) {
      map.set(remote.id, remote);
    }
  }
  return Array.from(map.values()).sort((a, b) => {
    const orderDiff = (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0);
    if (orderDiff !== 0) return orderDiff;
    const createdDiff = (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    if (createdDiff !== 0) return createdDiff;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

function mergeAttachments(localAttachments = [], remoteAttachments = []) {
  const byId = new Map();
  const byHash = new Map();

  for (const att of localAttachments) {
    if (!att?.id) continue;
    byId.set(att.id, att);
    if (att.contentHash) byHash.set(att.contentHash, att);
  }

  for (const remote of remoteAttachments) {
    if (!remote?.id) continue;
    const existing = byId.get(remote.id) || (remote.contentHash ? byHash.get(remote.contentHash) : null);
    if (existing) {
      byId.set(existing.id, {
        ...remote,
        ...existing,
        contentHash: existing.contentHash || remote.contentHash || '',
        fileSize: existing.fileSize || remote.fileSize || 0,
        storedPath: existing.storedPath || '',
        originalPath: existing.originalPath || null,
        missing: existing.storedPath ? Boolean(existing.missing) : true,
      });
    } else {
      byId.set(remote.id, {
        ...remote,
        originalPath: null,
        storedPath: '',
        missing: true,
      });
    }
  }

  return Array.from(byId.values());
}

function mergePaperPair(local, remote) {
  const localTs = Number(local.updatedAt) || 0;
  const remoteTs = Number(remote.updatedAt) || 0;
  const winner = remoteTs > localTs ? remote : local;
  const loser = remoteTs > localTs ? local : remote;

  const localReadTs = Number(local.lastReadAt) || 0;
  const remoteReadTs = Number(remote.lastReadAt) || 0;
  const readWinner = remoteReadTs > localReadTs ? remote : local;

  return {
    ...loser,
    ...winner,
    lastReadAt: readWinner.lastReadAt ?? winner.lastReadAt ?? null,
    readingProgress:
      remoteReadTs > localReadTs
        ? Number(remote.readingProgress) || 0
        : localReadTs > remoteReadTs
          ? Number(local.readingProgress) || 0
          : Math.max(Number(local.readingProgress) || 0, Number(remote.readingProgress) || 0),
    attachments: mergeAttachments(local.attachments, remote.attachments),
  };
}

function mergePapers(localPapers = [], remotePapers = [], paperTombstones = {}) {
  const map = new Map();
  const localIds = new Set();
  const pulledIds = new Set();
  const updatedIds = new Set();

  for (const paper of localPapers) {
    if (paper?.id) {
      map.set(paper.id, paper);
      localIds.add(paper.id);
    }
  }

  for (const remote of remotePapers) {
    if (!remote?.id) continue;
    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, {
        ...remote,
        attachments: mergeAttachments([], remote.attachments),
      });
      pulledIds.add(remote.id);
      continue;
    }
    const localTs = Number(local.updatedAt) || 0;
    const remoteTs = Number(remote.updatedAt) || 0;
    const merged = mergePaperPair(local, remote);
    if (remoteTs > localTs) {
      updatedIds.add(remote.id);
    }
    map.set(remote.id, merged);
  }

  const papers = [];
  let deletedLocalCount = 0;
  let pulledCount = 0;
  let updatedLocalCount = 0;
  for (const paper of map.values()) {
    const deletedAt = Number(paperTombstones?.[paper.id]) || 0;
    const updatedAt = Number(paper.updatedAt || paper.importedAt) || 0;
    if (deletedAt > updatedAt) {
      if (localIds.has(paper.id)) {
        deletedLocalCount += 1;
      }
      continue;
    }
    papers.push(paper);
    if (pulledIds.has(paper.id)) pulledCount += 1;
    if (updatedIds.has(paper.id)) updatedLocalCount += 1;
  }

  return {
    papers,
    pulledCount,
    updatedLocalCount,
    deletedLocalCount,
  };
}

function mergeNotes(localNotes = [], remoteNotes = []) {
  const map = new Map();
  let pulledCount = 0;
  let updatedLocalCount = 0;

  for (const note of localNotes) {
    if (note?.id) map.set(note.id, note);
  }

  for (const remote of remoteNotes) {
    if (!remote?.id) continue;
    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, remote);
      pulledCount += 1;
      continue;
    }
    const localTs = Number(local.updatedAt) || 0;
    const remoteTs = Number(remote.updatedAt) || 0;
    if (remoteTs > localTs) {
      map.set(remote.id, remote);
      updatedLocalCount += 1;
    }
  }

  return {
    notes: Array.from(map.values()),
    pulledCount,
    updatedLocalCount,
  };
}

function mergeGraphRelations(localRelations = [], remoteRelations = [], relationTombstones = {}) {
  const map = new Map();
  for (const rel of localRelations) {
    if (rel?.id) map.set(rel.id, rel);
  }
  for (const remote of remoteRelations) {
    if (!remote?.id) continue;
    const local = map.get(remote.id);
    if (!local) {
      map.set(remote.id, remote);
      continue;
    }
    const localTs = Number(local.updatedAt || local.createdAt) || 0;
    const remoteTs = Number(remote.updatedAt || remote.createdAt) || 0;
    if (remoteTs > localTs) {
      map.set(remote.id, remote);
    }
  }
  return Array.from(map.values()).filter((rel) => {
    const deletedAt = Number(relationTombstones?.[rel.id]) || 0;
    const updatedAt = Number(rel.updatedAt || rel.createdAt) || 0;
    return deletedAt <= updatedAt;
  });
}

function loadLocalGraphRelations(appPaths) {
  const filePath = path.join(appPaths.dataDir, RELATION_STORE_FILE);
  const raw = readJson(filePath, null);
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray(raw.relations)) return raw.relations;
  return [];
}

function saveLocalGraphRelations(appPaths, relations) {
  const filePath = path.join(appPaths.dataDir, RELATION_STORE_FILE);
  writeJsonSync(filePath, {
    version: 1,
    updatedAt: Date.now(),
    relations,
  });
}

async function resolveLocalAttachmentPath(storageDir, paper, att) {
  const candidates = [];
  const storedPath = cleanString(att?.storedPath);
  if (storedPath) candidates.push(storedPath);

  const relativePath = cleanString(att?.relativePath);
  if (storageDir && relativePath && !relativePath.includes('..')) {
    const resolvedRoot = path.resolve(storageDir);
    const fromRel = path.resolve(storageDir, relativePath);
    if (fromRel.startsWith(resolvedRoot)) {
      candidates.push(fromRel);
    }
  }

  const originalPath = cleanString(att?.originalPath);
  if (originalPath) candidates.push(originalPath);

  if (storageDir && cleanString(att?.contentHash)) {
    candidates.push(buildSyncedPdfTargetPath(storageDir, paper, att));
  }

  const seen = new Set();
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    if (!(await pathExists(candidate))) continue;
    try {
      const stat = await fsp.stat(candidate);
      if (stat.isFile() && stat.size > 0) {
        return { resolvedPath: candidate, size: stat.size };
      }
    } catch {
      // Ignore unreadable candidate
    }
  }
  return null;
}

async function ensureLocalAttachmentHashes(library, storageDir = '') {
  let dirty = false;
  const items = [];
  for (const paper of library.papers) {
    for (const att of paper.attachments ?? []) {
      items.push({ paper, att });
    }
  }
  const resolvedRoot = storageDir ? path.resolve(storageDir) : '';
  await runWithConcurrency(items, 6, async ({ paper, att }) => {
    const found = await resolveLocalAttachmentPath(storageDir, paper, att);
    if (!found) {
      if (!att.missing) {
        att.missing = true;
        dirty = true;
      }
      return;
    }
    const { resolvedPath, size } = found;
    if (att.storedPath !== resolvedPath) {
      att.storedPath = resolvedPath;
      dirty = true;
    }
    if (resolvedRoot && path.resolve(resolvedPath).startsWith(resolvedRoot)) {
      const rel = path.relative(storageDir, resolvedPath).replace(/\\/g, '/');
      if (att.relativePath !== rel) {
        att.relativePath = rel;
        dirty = true;
      }
    }
    if (att.missing) {
      att.missing = false;
      dirty = true;
    }
    if (att.fileSize !== size) {
      att.fileSize = size;
      dirty = true;
    }
    if (!att.contentHash) {
      try {
        att.contentHash = await hashFile(resolvedPath);
        dirty = true;
      } catch {
        // Ignore unreadable files
      }
    }
  });
  return dirty;
}

async function collectLocalDerivedJsonFiles(storageDir) {
  const results = [];
  if (!storageDir || !(await pathExists(storageDir))) return results;

  async function walk(dir, depth = 0) {
    if (depth > 4) return;
    let entries = [];
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.json')) {
        const rel = path.relative(storageDir, fullPath).replace(/\\/g, '/');
        if (rel.includes('/translations/') || rel.includes('/summaries/') || rel.startsWith('translations/') || rel.startsWith('summaries/')) {
          try {
            const stat = await fsp.stat(fullPath);
            if (stat.size <= 2 * 1024 * 1024) {
              const content = await fsp.readFile(fullPath, 'utf8');
              results.push({
                relativePath: rel,
                remotePath: `${DERIVED_PREFIX}${rel}`,
                content,
              });
            }
          } catch {
            // Skip unreadable derived cache
          }
        }
      }
    }
  }

  await walk(storageDir, 0);
  return results;
}

function buildSyncedPdfTargetPath(storageDir, paper, attachment) {
  const syncedRoot = path.join(storageDir, 'synced-pdfs');
  const rawName = safeFileName(attachment.fileName || `${paper.title || paper.id}.pdf`, 'document.pdf');
  const hashSuffix = cleanString(attachment.contentHash).slice(0, 8);
  const ext = path.extname(rawName) || '.pdf';
  const base = rawName.slice(0, rawName.length - ext.length) || 'document';
  const finalName = hashSuffix ? `${base}_${hashSuffix}${ext}` : rawName;
  return path.join(syncedRoot, finalName);
}

function isNonFastForwardConflict(error) {
  return Boolean(
    error &&
    Number(error.status) === 422 &&
    /fast[- ]?forward|reference.*cannot be updated|not a fast forward/i.test(String(error.message || '')),
  );
}

async function runGithubSync(context, client, options = {}) {
  const { store, noteStore, appPaths } = context;
  const mode = options.mode === 'pull' || options.mode === 'push' ? options.mode : 'sync';
  const onProgress = typeof options.onProgress === 'function' ? options.onProgress : () => {};

  const emit = (phase, message, completed = 0, total = 0) => {
    onProgress({
      phase,
      message,
      completed,
      total,
      mode,
      timestamp: Date.now(),
    });
  };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await runGithubSyncPass({ store, noteStore, appPaths, client, mode, emit });
    } catch (error) {
      if (isNonFastForwardConflict(error)) {
        if (mode === 'sync' && attempt === 0) {
          emit('retry', '检测到远端已有新提交，正在自动重新拉取合并后重试…', 0, 0);
          continue;
        }
        if (mode === 'push') {
          throw new Error('远端仓库已有其他设备的新提交，请改为点击「立即双向同步」先合并远端变更后再提交。');
        }
      }
      throw error;
    }
  }
}

async function runGithubSyncPass({ store, noteStore, appPaths, client, mode, emit }) {

  const library = store.load();
  const syncConfig = library.githubSync || {};
  const includePdfs = syncConfig.includePdfs !== false;
  const includeDerived = syncConfig.includeDerived !== false;
  const includeSettings = syncConfig.includeSettings !== false;
  const storageDir = cleanString(library.settings?.storageDir) || path.join(appPaths.dataDir, 'paperquay-data');
  let localReaderConfig = appPaths?.configPath ? readJson(appPaths.configPath, null) : null;

  emit('prepare', '正在扫描本地文献、笔记与附件校验和…');
  const localHashesUpdated = await ensureLocalAttachmentHashes(library, storageDir);
  if (localHashesUpdated && mode === 'push') {
    await store.save(library);
  }
  const localNotes = noteStore.listNotes({ includeDeleted: true, limit: 5000 });
  const localNoteFolders = typeof noteStore.listFolders === 'function'
    ? noteStore.listFolders({ includeDeleted: true })
    : [];
  const localGraphRelations = loadLocalGraphRelations(appPaths);
  const localTombstones = loadLocalTombstones(appPaths);

  emit('fetch-tree', '正在读取 GitHub 远程仓库索引…');
  const head = await client.getBranchHead();
  const remoteTree = head?.treeSha ? await client.getTreeMap(head.treeSha) : new Map();

  let remoteCategories = [];
  let remoteNoteFolders = [];
  const remotePapers = [];
  const remoteNotes = [];
  let remoteGraphRelations = [];
  let remoteTombstones = null;
  let remoteSettingsPayload = null;
  const remoteDerivedEntries = [];

  if (mode !== 'push' && remoteTree.size > 0) {
    const localShaByPath = new Map();
    localShaByPath.set(CATEGORIES_PATH, gitBlobSha(stableJson(library.categories)));
    localShaByPath.set(NOTE_FOLDERS_PATH, gitBlobSha(stableJson(localNoteFolders)));
    localShaByPath.set(GRAPH_RELATIONS_PATH, gitBlobSha(stableJson(localGraphRelations)));
    localShaByPath.set(TOMBSTONES_PATH, gitBlobSha(stableJson(localTombstones)));
    if (includeSettings) {
      const localPortableSettings = sanitizeSettingsForSync(localReaderConfig, library.settings);
      localShaByPath.set(SETTINGS_PATH, gitBlobSha(stableJson(localPortableSettings)));
    }
    for (const paper of library.papers) {
      const pPath = `${PAPERS_PREFIX}${sanitizeEntitySegment(paper.id)}.json`;
      localShaByPath.set(pPath, gitBlobSha(stableJson(toPortablePaper(paper))));
    }
    for (const note of localNotes) {
      const nPath = `${NOTES_PREFIX}${sanitizeEntitySegment(note.id)}.json`;
      localShaByPath.set(nPath, gitBlobSha(stableJson(note)));
    }

    const entriesToFetch = [];
    if (remoteTree.has(CATEGORIES_PATH)) {
      const entry = remoteTree.get(CATEGORIES_PATH);
      if (localShaByPath.get(CATEGORIES_PATH) !== entry.sha) {
        entriesToFetch.push({ kind: 'categories', entry });
      }
    }
    if (remoteTree.has(NOTE_FOLDERS_PATH)) {
      const entry = remoteTree.get(NOTE_FOLDERS_PATH);
      if (localShaByPath.get(NOTE_FOLDERS_PATH) !== entry.sha) {
        entriesToFetch.push({ kind: 'note-folders', entry });
      }
    }
    if (remoteTree.has(GRAPH_RELATIONS_PATH)) {
      const entry = remoteTree.get(GRAPH_RELATIONS_PATH);
      if (localShaByPath.get(GRAPH_RELATIONS_PATH) !== entry.sha) {
        entriesToFetch.push({ kind: 'graph', entry });
      }
    }
    if (remoteTree.has(TOMBSTONES_PATH)) {
      const entry = remoteTree.get(TOMBSTONES_PATH);
      if (localShaByPath.get(TOMBSTONES_PATH) !== entry.sha) {
        entriesToFetch.push({ kind: 'tombstones', entry });
      }
    }
    if (includeSettings && remoteTree.has(SETTINGS_PATH)) {
      const entry = remoteTree.get(SETTINGS_PATH);
      if (localShaByPath.get(SETTINGS_PATH) !== entry.sha) {
        entriesToFetch.push({ kind: 'settings', entry });
      }
    }
    for (const [remotePath, entry] of remoteTree.entries()) {
      if (remotePath.startsWith(PAPERS_PREFIX) && remotePath.endsWith('.json')) {
        if (localShaByPath.get(remotePath) !== entry.sha) {
          entriesToFetch.push({ kind: 'paper', entry });
        }
      } else if (remotePath.startsWith(NOTES_PREFIX) && remotePath.endsWith('.json')) {
        if (localShaByPath.get(remotePath) !== entry.sha) {
          entriesToFetch.push({ kind: 'note', entry });
        }
      } else if (includeDerived && remotePath.startsWith(DERIVED_PREFIX) && remotePath.endsWith('.json')) {
        remoteDerivedEntries.push(entry);
      }
    }

    let fetched = 0;
    const totalFetch = entriesToFetch.length;
    if (totalFetch > 0) {
      emit('pull-entities', `正在并发拉取远端数据 (0/${totalFetch})…`, 0, totalFetch);
      await runWithConcurrency(entriesToFetch, 8, async (item) => {
        try {
          const text = await client.getBlobText(item.entry.sha);
          const parsed = JSON.parse(text);
          if (item.kind === 'categories' && Array.isArray(parsed)) {
            remoteCategories = parsed;
          } else if (item.kind === 'note-folders' && Array.isArray(parsed)) {
            remoteNoteFolders = parsed;
          } else if (item.kind === 'graph' && Array.isArray(parsed)) {
            remoteGraphRelations = parsed;
          } else if (item.kind === 'tombstones' && parsed && typeof parsed === 'object') {
            remoteTombstones = normalizeTombstones(parsed);
          } else if (item.kind === 'settings' && parsed && typeof parsed === 'object') {
            remoteSettingsPayload = parsed;
          } else if (item.kind === 'paper' && parsed?.id) {
            remotePapers.push(parsed);
          } else if (item.kind === 'note' && parsed?.id) {
            remoteNotes.push(parsed);
          }
        } catch {
          // Ignore corrupted remote JSON files without aborting sync
        } finally {
          fetched += 1;
          if (fetched === 1 || fetched === totalFetch || fetched % 5 === 0) {
            emit('pull-entities', `正在并发拉取远端数据 (${fetched}/${totalFetch})…`, fetched, totalFetch);
          }
        }
      });
    }
  }

  emit('merge', '正在合并多端文献、笔记与图谱关系…');
  const mergedTombstones = mode === 'push'
    ? localTombstones
    : mergeTombstones(localTombstones, remoteTombstones);
  const mergedCategories = mode === 'push'
    ? library.categories
    : mergeCategories(library.categories, remoteCategories, mergedTombstones.categories);
  const paperMerge = mode === 'push'
    ? { papers: library.papers, pulledCount: 0, updatedLocalCount: 0, deletedLocalCount: 0 }
    : mergePapers(library.papers, remotePapers, mergedTombstones.papers);
  if (mode !== 'push') {
    const activeCategoryIds = new Set(mergedCategories.map((cat) => cat.id));
    for (const paper of paperMerge.papers) {
      if (!Array.isArray(paper.categoryIds) || paper.categoryIds.length === 0) continue;
      const nextCategoryIds = paper.categoryIds.filter(
        (catId) => activeCategoryIds.has(catId) || !mergedTombstones.categories[catId],
      );
      if (nextCategoryIds.length !== paper.categoryIds.length) {
        paper.categoryIds = nextCategoryIds;
      }
    }
  }
  const noteMerge = mode === 'push'
    ? { notes: localNotes, pulledCount: 0, updatedLocalCount: 0 }
    : mergeNotes(localNotes, remoteNotes);
  const mergedNoteFolders = mode === 'push'
    ? localNoteFolders
    : mergeNoteFolders(localNoteFolders, remoteNoteFolders);
  const mergedGraphRelations = mode === 'push'
    ? localGraphRelations
    : mergeGraphRelations(localGraphRelations, remoteGraphRelations, mergedTombstones.graphRelations);

  let settingsPulled = false;
  if (mode !== 'push' && includeSettings && remoteSettingsPayload) {
    const settingsMerge = mergeSyncedSettings(
      localReaderConfig,
      library.settings,
      remoteSettingsPayload,
      mode,
    );
    if (settingsMerge.applied) {
      localReaderConfig = settingsMerge.nextConfig;
      library.settings = settingsMerge.nextLibrarySettings;
      if (appPaths?.configPath) {
        writeJsonSync(appPaths.configPath, localReaderConfig);
      }
      settingsPulled = true;
    }
  }

  // Persist merged metadata & notes immediately so UI reflects pulled papers before PDFs finish downloading
  if (mode !== 'push') {
    emit('apply-local', '正在写入文献元数据与笔记…');
    library.categories = mergedCategories;
    library.papers = paperMerge.papers;
    await store.save(library);

    if (noteMerge.pulledCount > 0 || noteMerge.updatedLocalCount > 0) {
      noteStore.upsertSyncedNotes(noteMerge.notes);
    }

    if (remoteNoteFolders.length > 0 && typeof noteStore.upsertSyncedFolders === 'function') {
      noteStore.upsertSyncedFolders(mergedNoteFolders);
    }

    if (mergedGraphRelations.length > 0 || localGraphRelations.length > 0) {
      saveLocalGraphRelations(appPaths, mergedGraphRelations);
    }

    if (appPaths?.dataDir) {
      saveLocalTombstones(appPaths, mergedTombstones);
    }
  }

  // Pull missing derived JSON caches concurrently if enabled
  let derivedDownloaded = 0;
  if (mode !== 'push' && includeDerived && remoteDerivedEntries.length > 0) {
    const missingDerived = [];
    for (const entry of remoteDerivedEntries) {
      const rel = entry.path.slice(DERIVED_PREFIX.length);
      if (!rel || rel.includes('..')) continue;
      const targetPath = path.resolve(storageDir, rel);
      if (!targetPath.startsWith(path.resolve(storageDir))) continue;
      if (!(await pathExists(targetPath))) {
        missingDerived.push({ entry, targetPath });
      }
    }
    if (missingDerived.length > 0) {
      await runWithConcurrency(missingDerived, 8, async ({ entry, targetPath }) => {
        try {
          const text = await client.getBlobText(entry.sha);
          await fsp.mkdir(path.dirname(targetPath), { recursive: true });
          await fsp.writeFile(targetPath, text, 'utf8');
          derivedDownloaded += 1;
        } catch {
          // Best-effort derived cache restore
        }
      });
    }
  }

  // Handle PDF binaries via GitHub Release Assets
  let pdfUploaded = 0;
  let pdfDownloaded = 0;
  let pdfSkipped = 0;
  const warnings = [];

  if (includePdfs) {
    const needDownload = [];
    const needUpload = [];
    let reusedLocalPdf = false;

    const resolvedRoot = path.resolve(storageDir);
    for (const paper of paperMerge.papers) {
      for (const att of paper.attachments ?? []) {
        const foundLocal = await resolveLocalAttachmentPath(storageDir, paper, att);
        let hasLocal = false;
        if (foundLocal) {
          if (att.storedPath !== foundLocal.resolvedPath || att.missing || att.fileSize !== foundLocal.size) {
            att.storedPath = foundLocal.resolvedPath;
            if (path.resolve(foundLocal.resolvedPath).startsWith(resolvedRoot)) {
              att.relativePath = path.relative(storageDir, foundLocal.resolvedPath).replace(/\\/g, '/');
            }
            att.fileSize = foundLocal.size;
            att.missing = false;
            reusedLocalPdf = true;
          }
          if (!att.contentHash) {
            try {
              att.contentHash = await hashFile(foundLocal.resolvedPath);
              reusedLocalPdf = true;
            } catch {
              // Ignore unreadable file
            }
          }
          hasLocal = true;
        }

        if (!att.contentHash) {
          if (!hasLocal && mode !== 'push') {
            warnings.push(`跳过缺少校验和的 PDF (${att.fileName || paper.title || paper.id})：源设备尚未上传该文件`);
          }
          continue;
        }

        const assetName = pdfAssetName(att.contentHash);
        if (!hasLocal && mode !== 'push') {
          needDownload.push({ paper, att, assetName });
        } else if (hasLocal && mode !== 'pull') {
          needUpload.push({ paper, att, assetName });
        }
      }
    }

    if (needDownload.length > 0 || needUpload.length > 0) {
      emit('release', '正在连接 GitHub Release Assets (PDF 存储)…');
      const release = await client.ensureBlobRelease();
      const assets = await client.listReleaseAssets(release.id);

      // Report PDFs that are missing from GitHub Release Assets instead of silently ignoring them
      const downloadable = [];
      for (const item of needDownload) {
        if (assets.has(item.assetName)) {
          downloadable.push(item);
        } else {
          warnings.push(`云端 Release 未找到 PDF (${item.att.fileName || item.paper.title || item.paper.id})：请先在拥有本地原文件的设备上点击「立即双向同步」或「仅推送上传」`);
        }
      }
      if (downloadable.length > 0) {
        const groupedByAsset = new Map();
        for (const item of downloadable) {
          if (!groupedByAsset.has(item.assetName)) {
            groupedByAsset.set(item.assetName, []);
          }
          groupedByAsset.get(item.assetName).push(item);
        }
        const uniqueTasks = Array.from(groupedByAsset.entries());
        let doneCount = 0;
        let saveChain = Promise.resolve();
        const checkpointSave = () => {
          saveChain = saveChain.then(async () => {
            library.categories = mergedCategories;
            library.papers = paperMerge.papers;
            await store.save(library);
          }).catch(() => {});
          return saveChain;
        };

        emit('download-pdf', `正在并发下载缺失 PDF (0/${uniqueTasks.length})…`, 0, uniqueTasks.length);
        await runWithConcurrency(uniqueTasks, 4, async ([assetName, items]) => {
          const remoteAsset = assets.get(assetName);
          const primary = items[0];
          try {
            const bytes = await client.downloadReleaseAsset(remoteAsset.id, remoteAsset.browserDownloadUrl);
            if (!bytes || bytes.length === 0) {
              throw new Error('下载结果为空文件');
            }
            for (const { paper, att } of items) {
              const targetPath = buildSyncedPdfTargetPath(storageDir, paper, att);
              const tmpPath = `${targetPath}.part`;
              await fsp.mkdir(path.dirname(targetPath), { recursive: true });
              await fsp.writeFile(tmpPath, bytes);
              await fsp.rm(targetPath, { force: true }).catch(() => {});
              await fsp.rename(tmpPath, targetPath);
              att.storedPath = targetPath;
              att.relativePath = path.relative(storageDir, targetPath).replace(/\\/g, '/');
              att.fileSize = bytes.length;
              att.missing = false;
            }
            pdfDownloaded += items.length;
          } catch (error) {
            warnings.push(`下载 PDF 失败 (${primary.att.fileName}): ${error instanceof Error ? error.message : String(error)}`);
          } finally {
            doneCount += 1;
            if (doneCount % 5 === 0 && mode !== 'push') {
              await checkpointSave();
            }
            emit('download-pdf', `正在并发下载缺失 PDF (${doneCount}/${uniqueTasks.length}): ${primary.att.fileName}`, doneCount, uniqueTasks.length);
          }
        });
        await saveChain;
      }

      // Upload new PDFs concurrently (3 workers, content-hash deduplicated)
      const uniqueUploads = [];
      const seenUploadAssets = new Set();
      for (const item of needUpload) {
        if (assets.has(item.assetName) || seenUploadAssets.has(item.assetName)) {
          pdfSkipped += 1;
          continue;
        }
        seenUploadAssets.add(item.assetName);
        uniqueUploads.push(item);
      }
      if (uniqueUploads.length > 0) {
        let doneCount = 0;
        emit('upload-pdf', `正在并发上传新 PDF (0/${uniqueUploads.length})…`, 0, uniqueUploads.length);
        await runWithConcurrency(uniqueUploads, 3, async ({ att, assetName }) => {
          try {
            const bytes = await fsp.readFile(att.storedPath);
            await client.uploadReleaseAsset(release.upload_url, assetName, bytes);
            pdfUploaded += 1;
          } catch (error) {
            warnings.push(`上传 PDF 失败 (${att.fileName}): ${error instanceof Error ? error.message : String(error)}`);
          } finally {
            doneCount += 1;
            emit('upload-pdf', `正在并发上传新 PDF (${doneCount}/${uniqueUploads.length}): ${att.fileName}`, doneCount, uniqueUploads.length);
          }
        });
      }
    }

    // Persist updated PDF paths after downloads or local reuse
    if (mode !== 'push' && (pdfDownloaded > 0 || reusedLocalPdf)) {
      library.categories = mergedCategories;
      library.papers = paperMerge.papers;
      await store.save(library);
    }
  }

  // Push changed text files to GitHub in 1 atomic commit
  let commitSha = head?.commitSha || '';
  let pushedFilesCount = 0;

  if (mode !== 'pull') {
    emit('push-tree', '正在计算增量变更并提交到 GitHub…');
    const desiredFiles = new Map();
    desiredFiles.set(CATEGORIES_PATH, stableJson(mergedCategories));
    if (mergedNoteFolders.length > 0 || remoteTree.has(NOTE_FOLDERS_PATH)) {
      desiredFiles.set(NOTE_FOLDERS_PATH, stableJson(mergedNoteFolders));
    }
    desiredFiles.set(GRAPH_RELATIONS_PATH, stableJson(mergedGraphRelations));
    if (includeSettings) {
      const portableSettings = sanitizeSettingsForSync(localReaderConfig, library.settings);
      desiredFiles.set(SETTINGS_PATH, stableJson(portableSettings));
    }

    const hasTombstones =
      Object.keys(mergedTombstones.papers).length > 0 ||
      Object.keys(mergedTombstones.categories).length > 0 ||
      Object.keys(mergedTombstones.graphRelations).length > 0;
    if (hasTombstones || remoteTree.has(TOMBSTONES_PATH)) {
      desiredFiles.set(TOMBSTONES_PATH, stableJson(mergedTombstones));
    }

    const activePaperIds = new Set();
    for (const paper of paperMerge.papers) {
      activePaperIds.add(paper.id);
      const pPath = `${PAPERS_PREFIX}${sanitizeEntitySegment(paper.id)}.json`;
      desiredFiles.set(pPath, stableJson(toPortablePaper(paper)));
    }

    const deletes = [];
    for (const paperId of Object.keys(mergedTombstones.papers)) {
      if (activePaperIds.has(paperId)) continue;
      const pPath = `${PAPERS_PREFIX}${sanitizeEntitySegment(paperId)}.json`;
      if (remoteTree.has(pPath)) {
        deletes.push(pPath);
      }
    }

    for (const note of noteMerge.notes) {
      const nPath = `${NOTES_PREFIX}${sanitizeEntitySegment(note.id)}.json`;
      desiredFiles.set(nPath, stableJson(note));
    }

    if (includeDerived) {
      const derivedFiles = await collectLocalDerivedJsonFiles(storageDir);
      for (const df of derivedFiles) {
        desiredFiles.set(df.remotePath, df.content);
      }
    }

    const upserts = [];
    for (const [remotePath, content] of desiredFiles.entries()) {
      const existing = remoteTree.get(remotePath);
      const nextSha = gitBlobSha(content);
      if (!existing || existing.sha !== nextSha) {
        upserts.push({ path: remotePath, content });
      }
    }

    if (upserts.length > 0 || deletes.length > 0 || !remoteTree.has(MANIFEST_PATH)) {
      const manifest = {
        schemaVersion: SYNC_SCHEMA_VERSION,
        app: 'ReadEx',
        syncedAt: new Date().toISOString(),
        counts: {
          categories: mergedCategories.length,
          papers: paperMerge.papers.length,
          notes: noteMerge.notes.length,
          graphRelations: mergedGraphRelations.length,
        },
      };
      upserts.push({ path: MANIFEST_PATH, content: stableJson(manifest) });

      const commitRes = await client.commitFiles({
        upserts,
        deletes,
        message: `chore(readex-sync): sync ${paperMerge.papers.length} papers & ${noteMerge.notes.length} notes`,
      });
      commitSha = commitRes.commitSha || commitSha;
      pushedFilesCount = upserts.length + deletes.length;
    }
  }

  const finishedAtMs = Date.now();
  const warningSuffix = warnings.length > 0 ? `（另有 ${warnings.length} 项 PDF 同步警告，请展开查看）` : '';
  const summaryMessage =
    mode === 'pull'
      ? `拉取完成：新增 ${paperMerge.pulledCount} 篇文献、更新 ${paperMerge.updatedLocalCount} 篇，笔记新增/更新 ${noteMerge.pulledCount + noteMerge.updatedLocalCount} 条，下载 ${pdfDownloaded} 份 PDF。${warningSuffix}`
      : mode === 'push'
        ? `推送完成：提交 ${pushedFilesCount} 个变更文件，上传 ${pdfUploaded} 份新 PDF（跳过 ${pdfSkipped} 份已存在）。${warningSuffix}`
        : `双向同步完成：拉取 ${paperMerge.pulledCount + paperMerge.updatedLocalCount} 篇文献、${noteMerge.pulledCount + noteMerge.updatedLocalCount} 条笔记，提交 ${pushedFilesCount} 个文件，PDF 上传 ${pdfUploaded} / 下载 ${pdfDownloaded}。${warningSuffix}`;

  // Persist sync status metadata locally
  const freshLibrary = store.load();
  freshLibrary.githubSync = {
    ...freshLibrary.githubSync,
    lastSyncedAtMs: finishedAtMs,
    lastSyncStatus: warnings.length > 0 ? 'warning' : 'success',
    lastSyncMessage: summaryMessage,
    lastCommitSha: commitSha,
  };
  await store.save(freshLibrary);

  emit('done', summaryMessage, 1, 1);

  return {
    ok: true,
    mode,
    syncedAtMs: finishedAtMs,
    commitSha,
    papersPulled: paperMerge.pulledCount,
    papersUpdated: paperMerge.updatedLocalCount,
    notesPulled: noteMerge.pulledCount,
    notesUpdated: noteMerge.updatedLocalCount,
    graphRelationsCount: mergedGraphRelations.length,
    pushedFilesCount,
    pdfUploaded,
    pdfDownloaded,
    pdfSkipped,
    derivedDownloaded,
    settingsPulled,
    warnings,
    message: summaryMessage,
  };
}

module.exports = {
  gitBlobSha,
  isNonFastForwardConflict,
  mergeCategories,
  mergeGraphRelations,
  mergeNoteFolders,
  mergeNotes,
  mergePapers,
  mergeSyncedSettings,
  mergeTombstones,
  pdfAssetName,
  runGithubSync,
  sanitizeSettingsForSync,
  toPortablePaper,
};
