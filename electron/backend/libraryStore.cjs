const path = require('node:path');
const { createLibraryDatabaseStore } = require('./libraryDatabaseStore.cjs');
const { hashBytes, now } = require('./utils.cjs');

const SYSTEM_CATEGORIES = [
  ['system-all', 'All Papers', 'all', 0],
  ['system-recent', 'Recently Imported', 'recent', 1],
  ['system-uncategorized', 'Uncategorized', 'uncategorized', 2],
  ['system-favorites', 'Favorites', 'favorites', 3],
];

function createAppPaths(app) {
  const dataDir = path.join(app.getPath('userData'), 'PaperQuay');

  return {
    dataDir,
    configPath: path.join(dataDir, '.settings', 'paperquay.config.json'),
    mineruCacheDir: path.join(dataDir, '.mineru-cache'),
    remotePdfDownloadDir: path.join(dataDir, '.downloads', 'pdfs'),
    libraryPath: path.join(dataDir, 'paperquay-library.json'),
    libraryDatabasePath: path.join(dataDir, 'paperquay-library.sqlite'),
    notesDatabasePath: path.join(dataDir, 'paperquay-notes.sqlite'),
    ragDatabasePath: path.join(dataDir, 'paperquay-rag.sqlite'),
    screenshotDir: path.join(dataDir, '.screenshots'),
  };
}

function createDefaultLibrary(appPaths) {
  const timestamp = now();

  return {
    version: 1,
    settings: {
      storageDir: path.join(appPaths.dataDir, 'paperquay-data'),
      zoteroLocalDataDir: '',
      importMode: 'copy',
      autoRenameFiles: true,
      fileNamingRule: '{author}_{year}_{title}',
      createCategoryFolders: false,
      folderWatchEnabled: false,
      backupEnabled: false,
      preserveOriginalPath: true,
      openAlexEnabled: true,
      openAlexApiKey: '',
      openAlexMailto: '',
    },
    categories: SYSTEM_CATEGORIES.map(([id, name, systemKey, sortOrder]) => ({
      id,
      name,
      parentId: null,
      sortOrder,
      isSystem: true,
      systemKey,
      createdAt: timestamp,
      updatedAt: timestamp,
      paperCount: 0,
    })),
    papers: [],
    webdav: {
      endpointUrl: '',
      remoteRoot: 'paperquay/backups',
      username: '',
      password: '',
      includePdfs: true,
      includeDerived: true,
      updatedAtMs: 0,
    },
    githubSync: {
      enabled: false,
      owner: '',
      repo: '',
      branch: 'main',
      token: '',
      releaseTag: 'readex-blobs',
      includePdfs: true,
      includeDerived: true,
      includeSettings: true,
      autoSyncOnStartup: false,
      autoSyncIntervalMinutes: 0,
      autoSyncPaused: false,
      lastSuccessAtMs: 0,
      lastSyncWarnings: [],
      lastSyncedAtMs: 0,
      lastSyncStatus: '',
      lastSyncMessage: '',
      lastCommitSha: '',
      updatedAtMs: 0,
    },
  };
}

function normalizeLibrary(raw, appPaths) {
  const defaults = createDefaultLibrary(appPaths);
  const rawObject = raw && typeof raw === 'object' ? raw : {};
  const { ragIndexes: _legacyRagIndexes, ...rawLibrary } = rawObject;
  const library = {
    ...defaults,
    ...rawLibrary,
    settings: { ...defaults.settings, ...(rawLibrary.settings ?? {}) },
    categories: Array.isArray(rawLibrary.categories) ? rawLibrary.categories : defaults.categories,
    papers: Array.isArray(rawLibrary.papers) ? rawLibrary.papers : [],
    webdav: { ...defaults.webdav, ...(rawLibrary.webdav ?? {}) },
    githubSync: { ...defaults.githubSync, ...(rawLibrary.githubSync ?? {}) },
  };
  const existingIds = new Set(library.categories.map((category) => category.id));

  for (const category of defaults.categories) {
    if (!existingIds.has(category.id)) {
      library.categories.push(category);
    }
  }

  return library;
}

function createLibraryStore(appPaths) {
  return createLibraryDatabaseStore(appPaths, { normalizeLibrary });
}

function descendantsOf(categoryId, categories) {
  const ids = new Set([categoryId]);
  // Iterating a Set also visits new entries. A bad parent cycle cannot loop.
  const children = new Map();
  for (const item of categories) {
    if (item.isSystem || !item.parentId) continue;
    if (!children.has(item.parentId)) children.set(item.parentId, []);
    children.get(item.parentId).push(item.id);
  }
  for (const id of ids) {
    for (const child of children.get(id) ?? []) ids.add(child);
  }
  return ids;
}

function categoryCounts(library) {
  const papers = library.papers;
  const counts = new Map();
  counts.set('all', papers.length);
  counts.set('recent', Math.min(30, papers.length));
  counts.set('uncategorized', papers.filter((paper) => paper.categoryIds.length === 0).length);
  counts.set('favorites', papers.filter((paper) => paper.isFavorite).length);

  for (const category of library.categories) {
    if (category.isSystem) continue;
    const descendants = descendantsOf(category.id, library.categories);
    counts.set(category.id, papers.filter((paper) => paper.categoryIds.some((id) => descendants.has(id))).length);
  }

  return counts;
}

function attachCategoryCounts(library) {
  const counts = categoryCounts(library);

  return library.categories
    .map((category) => ({
      ...category,
      paperCount: category.isSystem ? counts.get(category.systemKey) ?? 0 : counts.get(category.id) ?? 0,
    }))
    .sort((left, right) =>
      Number(right.isSystem) - Number(left.isSystem) ||
      Number(Boolean(left.parentId)) - Number(Boolean(right.parentId)) ||
      left.sortOrder - right.sortOrder ||
      left.name.localeCompare(right.name),
    );
}

function normalizeAuthor(name, sortOrder) {
  return {
    id: `auth_${hashBytes(Buffer.from(name)).slice(0, 12)}`,
    name,
    givenName: null,
    familyName: null,
    sortOrder,
  };
}

function normalizeTag(name) {
  return {
    id: `tag_${hashBytes(Buffer.from(name.toLowerCase())).slice(0, 12)}`,
    name,
    color: null,
  };
}

// Prepare category membership once per query. In particular, opening
// Recent should sort once, not once for each paper in the library.
function createPaperMatcher(request, library, fulltextIds) {
  const selected = Array.isArray(request.paperIds) ? new Set(request.paperIds) : null;
  const scope = library.categories.find(item => item.id === request.categoryId)?.systemKey;
  const recent = scope === 'recent' ? new Set(library.papers.slice()
    .sort((a, b) => b.importedAt - a.importedAt || a.title.localeCompare(b.title))
    .slice(0, 30).map(paper => paper.id)) : null;
  const allowed = request.categoryId && !scope ? descendantsOf(request.categoryId, library.categories) : null;
  const search = typeof request.search === 'string' ? request.search.trim().toLowerCase() : '';
  return paper => {
    if (selected && !selected.has(paper.id)) return false;
    if (recent && !recent.has(paper.id)) return false;
    if (scope === 'uncategorized' && paper.categoryIds.length) return false;
    if (scope === 'favorites' && !paper.isFavorite) return false;
    if (allowed && !paper.categoryIds.some(id => allowed.has(id))) return false;
    if (request.tagId && !paper.tags.some(tag => tag.id === request.tagId)) return false;
    if (!search || fulltextIds?.has(paper.id)) return true;

    return [
      paper.title, paper.translatedTitle, paper.year, paper.publication, paper.doi,
      paper.abstractText, paper.keywords.join(' '),
      paper.authors.map(author => author.name).join(' '),
      paper.tags.map(tag => tag.name).join(' '),
    ].filter(Boolean).join('\n').toLowerCase().includes(search);
  };
}

function sortPapers(papers, request = {}) {
  const direction = request.sortDirection === 'asc' ? 1 : -1;
  const sortBy = request.sortBy || 'manual';
  const getValue = (paper) => {
    if (sortBy === 'title') return paper.title.toLowerCase();
    if (sortBy === 'year') return paper.year ?? '';
    if (sortBy === 'author') return paper.authors[0]?.name?.toLowerCase() ?? '';
    if (sortBy === 'updatedAt') return paper.updatedAt;
    if (sortBy === 'lastReadAt') return paper.lastReadAt ?? 0;
    if (sortBy === 'importedAt') return paper.importedAt;
    return paper.sortOrder;
  };

  return papers.slice().sort((left, right) => {
    if (sortBy === 'lastReadAt') {
      const unreadOrder = Number(left.lastReadAt == null) - Number(right.lastReadAt == null);
      if (unreadOrder) return unreadOrder;
    }
    const leftValue = getValue(left);
    const rightValue = getValue(right);
    if (leftValue < rightValue) return sortBy === 'manual' ? -1 : -1 * direction;
    if (leftValue > rightValue) return sortBy === 'manual' ? 1 : 1 * direction;
    return left.title.localeCompare(right.title);
  });
}

function webdavView(settings) {
  return {
    endpointUrl: settings.endpointUrl,
    remoteRoot: settings.remoteRoot,
    username: settings.username,
    passwordConfigured: Boolean(settings.password),
    includePdfs: settings.includePdfs !== false,
    includeDerived: settings.includeDerived !== false,
    updatedAtMs: settings.updatedAtMs || 0,
  };
}

function githubSyncView(settings = {}) {
  return {
    enabled: Boolean(settings.enabled),
    owner: String(settings.owner || ''),
    repo: String(settings.repo || ''),
    branch: String(settings.branch || 'main'),
    tokenConfigured: Boolean(settings.token),
    releaseTag: String(settings.releaseTag || 'readex-blobs'),
    includePdfs: settings.includePdfs !== false,
    includeDerived: settings.includeDerived !== false,
    includeSettings: settings.includeSettings !== false,
    autoSyncOnStartup: Boolean(settings.autoSyncOnStartup),
    autoSyncIntervalMinutes: Number(settings.autoSyncIntervalMinutes) || 0,
    autoSyncPaused: Boolean(settings.autoSyncPaused),
    lastSyncedAtMs: Number(settings.lastSyncedAtMs) || 0,
    lastSuccessAtMs: Number(settings.lastSuccessAtMs) ||
      (settings.lastSyncStatus === 'success' ? Number(settings.lastSyncedAtMs) || 0 : 0),
    lastSyncWarnings: Array.isArray(settings.lastSyncWarnings) ? settings.lastSyncWarnings.slice(0, 100) : [],
    lastSyncStatus: String(settings.lastSyncStatus || ''),
    lastSyncMessage: String(settings.lastSyncMessage || ''),
    lastCommitSha: String(settings.lastCommitSha || ''),
    updatedAtMs: Number(settings.updatedAtMs) || 0,
  };
}

module.exports = {
  attachCategoryCounts,
  createAppPaths,
  createLibraryStore,
  githubSyncView,
  normalizeAuthor,
  normalizeTag,
  createPaperMatcher,
  sortPapers,
  webdavView,
};
