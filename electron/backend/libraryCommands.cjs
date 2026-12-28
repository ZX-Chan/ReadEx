const { createBuddyOrganizeCommands } = require('./buddyOrganize.cjs');
const { recordConcurrentRemark } = require('./syncConflicts.cjs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const {
  attachCategoryCounts,
  normalizeAuthor,
  normalizeTag,
  createPaperMatcher,
  sortPapers,
} = require('./libraryStore.cjs');
const { recordLocalTombstones } = require('./syncTombstones.cjs');
const { appFetch } = require('./networkFetch.cjs');
const { anthologyDoiHint, proceedings } = require('./proceedings.mjs');
const { citationIdentity } = require('./publicationIdentifiers.mjs');
const { matchesPublication, publicationSearch } = require('./publicationSearch.mjs');
const { attachLibraryPdf } = require('./libraryAttachment.cjs');
const { createMetadataResolver } = require('./metadataResolver.cjs');
const {
  normalizeDoi, extractArxivId, decodeHtmlEntities, normalizeTitleForMatching, authorsOverlap,
  isPreprintDoi, needsVenueLookup, hasIncompleteAuthors, planMetadataUpdate,
} = require('./metadataIdentity.cjs');
const {
  cleanString,
  ensureFile,
  fileNameFromPath,
  hashBytes,
  hashFile,
  id,
  isPdf,
  now,
  safeFileName,
} = require('./utils.cjs');

const LIBRARY_REFERENCE_PROGRESS_EVENT = 'paperquay://library-reference-progress';
const MAX_CROSSREF_REFERENCES_PER_PAPER = 200;

function comparablePath(filePath) {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isSamePath(left, right) {
  return comparablePath(left) === comparablePath(right);
}

function isSubPath(root, candidate) {
  const relative = path.relative(path.resolve(root), path.resolve(candidate));
  return Boolean(relative) && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function pathExists(filePath) {
  return fsp.access(filePath).then(() => true).catch(() => false);
}

async function copyFileIfNeeded(sourcePath, targetPath) {
  await fsp.mkdir(path.dirname(targetPath), { recursive: true });

  if (await pathExists(targetPath)) {
    return false;
  }

  await fsp.copyFile(sourcePath, targetPath);
  return true;
}

async function migrateLibraryStorageDirectory(library, previousStorageDir, nextStorageDir) {
  const previousDir = cleanString(previousStorageDir);
  const targetDir = cleanString(nextStorageDir);

  if (!previousDir || !targetDir || isSamePath(previousDir, targetDir)) {
    return { copiedFiles: 0, updatedAttachments: 0 };
  }

  await fsp.mkdir(targetDir, { recursive: true });
  let copiedFiles = 0;
  let updatedAttachments = 0;

  const canCopyWholeDirectory =
    !isSubPath(previousDir, targetDir) &&
    !isSubPath(targetDir, previousDir);

  if (canCopyWholeDirectory && await pathExists(previousDir)) {
    await fsp.cp(previousDir, targetDir, {
      recursive: true,
      force: false,
      errorOnExist: false,
    });
  }

  for (const paper of library.papers) {
    for (const attachment of paper.attachments ?? []) {
      if (!attachment?.storedPath) {
        continue;
      }

      const storedPath = attachment.storedPath;
      const relativePath = cleanString(attachment.relativePath) ||
        (isSubPath(previousDir, storedPath) ? path.relative(previousDir, storedPath) : '');

      if (!relativePath || !isSubPath(previousDir, storedPath)) {
        continue;
      }

      const nextPath = path.join(targetDir, relativePath);

      if (!isSamePath(storedPath, nextPath)) {
        if (await pathExists(storedPath)) {
          copiedFiles += await copyFileIfNeeded(storedPath, nextPath) ? 1 : 0;
        }

        attachment.storedPath = nextPath;
        attachment.relativePath = relativePath;
        attachment.fileName = attachment.fileName || fileNameFromPath(nextPath);
        attachment.missing = !(await pathExists(nextPath));
        updatedAttachments += 1;
        paper.updatedAt = now();
      }
    }
  }

  return { copiedFiles, updatedAttachments };
}

function firstString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return decodeHtmlEntities(value.trim());
    }

    if (Array.isArray(value)) {
      const nextValue = value.find((item) => typeof item === 'string' && item.trim());
      if (nextValue) return decodeHtmlEntities(nextValue.trim());
    }
  }

  return null;
}

function normalizeYear(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }

  const text = cleanString(value);
  const match = text.match(/\b(18|19|20|21)\d{2}\b/);
  return match?.[0] ?? null;
}

function doiUrl(doi) {
  const normalized = normalizeDoi(doi);
  return normalized ? `https://doi.org/${normalized}` : '';
}

function stripAuthorPlaceholderSuffix(value) {
  return decodeHtmlEntities(cleanString(value))
    .replace(/\b(?:et\s+al\.?|and\s+others)\b/gi, '')
    .replace(/[,;.\s]+$/g, '')
    .trim();
}

function isPlaceholderAuthorName(value) {
  const cleaned = stripAuthorPlaceholderSuffix(value).toLowerCase();
  if (!cleaned) return true;
  return /^(?:anonymous(?:\s+authors?)?|unknown(?:\s+authors?)?|n\/?a|none|author)$/.test(cleaned);
}

function extractVenueYear(venue) {
  const text = cleanString(venue);
  if (!text) return null;
  const fourDigit = text.match(/\b((?:19|20)\d{2})\b/);
  if (fourDigit) return Number.parseInt(fourDigit[1], 10);
  const apos = text.match(/['’](\d{2})\b/);
  if (apos) {
    const yy = Number.parseInt(apos[1], 10);
    return yy >= 70 ? 1900 + yy : 2000 + yy;
  }
  return null;
}

function hasVenueYearMismatch(venue, paperYear) {
  const vYear = extractVenueYear(venue);
  const pYear = Number(normalizeYear(paperYear));
  if (!vYear || !pYear) return false;
  return Math.abs(vYear - pYear) > 2;
}

function hasHtmlEntity(value) {
  return /&(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);/i.test(cleanString(value));
}

const READIT_FETCH_HEADERS = {
  'User-Agent': 'ReadEx/' + require('../../package.json').version,
};

function libraryFetch(url, init = {}, timeoutMs = 15_000) {
  return appFetch(url, init, { timeoutMs });
}

function httpFetch(url, init) {
  return libraryFetch(url, init, 15_000);
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emitLibraryReferenceProgress(sender, payload) {
  if (!sender || typeof sender.send !== 'function') {
    return;
  }

  sender.send('paperquay:event', LIBRARY_REFERENCE_PROGRESS_EVENT, {
    updatedAt: Date.now(),
    ...payload,
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function crossrefReferenceTitle(reference) {
  return firstString(
    reference?.['article-title'],
    reference?.articleTitle,
    reference?.title,
    reference?.['series-title'],
  );
}

function crossrefReferenceJournal(reference) {
  return firstString(
    reference?.['journal-title'],
    reference?.journalTitle,
    reference?.['volume-title'],
    reference?.['container-title'],
  );
}

function mapCrossrefReference(reference, index, paperId) {
  const doi = normalizeDoi(reference?.DOI || reference?.doi);
  const title = crossrefReferenceTitle(reference);
  const unstructured = firstString(reference?.unstructured, reference?.key);

  return {
    id: `ref:${paperId}:${index + 1}`,
    paperId,
    seq: index + 1,
    doi,
    title: title || '',
    authors: firstString(reference?.author) || '',
    year: normalizeYear(reference?.year),
    journal: crossrefReferenceJournal(reference) || '',
    volume: cleanString(reference?.volume),
    issue: cleanString(reference?.issue),
    pages: firstString(reference?.['first-page'], reference?.page, reference?.pages) || '',
    unstructured: unstructured || '',
  };
}

function createLibraryCommands(context) {
  const { appPaths, store } = context;
  const metadata = context.metadataResolver || createMetadataResolver({ headers: READIT_FETCH_HEADERS });

  async function fetchCrossrefReferences(paper, force = false) {
    const doi = normalizeDoi(paper.doi);
    if (!doi || extractArxivId(doi)) return [];
    const references = await metadata.references(doi, force);
    return references.slice(0, MAX_CROSSREF_REFERENCES_PER_PAPER)
      .map((reference, index) => mapCrossrefReference(reference, index, paper.id))
      .filter((reference) => reference.doi || reference.title || reference.unstructured);
  }

  const commands = {
    ...createBuddyOrganizeCommands(context),
    async library_init() {
      const library = store.load();
      await store.save(library);
      return {
        settings: library.settings,
        categories: attachCategoryCounts(library),
        papers: sortPapers(library.papers, { sortBy: 'manual' }),
      };
    },

    async library_get_settings() {
      return store.load().settings;
    },

    async library_update_settings({ settings }) {
      const library = store.load();
      const previousStorageDir = library.settings.storageDir;
      library.settings = {
        ...library.settings,
        ...settings,
        importMode: settings.importMode || library.settings.importMode,
      };
      if (library.settings.storageDir) {
        await migrateLibraryStorageDirectory(
          library,
          previousStorageDir,
          library.settings.storageDir,
        );
        await fsp.mkdir(library.settings.storageDir, { recursive: true });
      }
      await store.save(library);
      return library.settings;
    },

    async library_list_categories() {
      return attachCategoryCounts(store.load());
    },

    async library_list_tags() {
      const tags = new Map();
      for (const paper of store.load().papers) {
        for (const tag of paper.tags ?? []) {
          if (!tags.has(tag.id)) tags.set(tag.id, tag);
        }
      }
      return [...tags.values()].sort((left, right) => left.name.localeCompare(right.name));
    },

    async library_create_category({ request }) {
      const library = store.load();
      const name = cleanString(request?.name);
      if (!name) throw new Error('Category name cannot be empty');

      const parentId = request?.parentId || null;
      const normalized = name.toLocaleLowerCase();
      const duplicate = library.categories.find(
        (item) =>
          !item.isSystem &&
          (item.parentId || null) === parentId &&
          cleanString(item.name).toLocaleLowerCase() === normalized,
      );
      if (duplicate) {
        throw new Error(`分类“${name}”已存在，请使用其他名称`);
      }

      const category = {
        id: id('cat'),
        name,
        parentId,
        sortOrder: library.categories.filter((item) => item.parentId === parentId && !item.isSystem).length,
        isSystem: false,
        systemKey: null,
        createdAt: now(),
        updatedAt: now(),
        paperCount: 0,
      };
      library.categories.push(category);
      await store.save(library);
      return attachCategoryCounts(library).find((item) => item.id === category.id);
    },

    async library_update_category({ request }) {
      const library = store.load();
      const category = library.categories.find((item) => item.id === request.id);
      if (!category) throw new Error('Category does not exist');
      if (category.isSystem) throw new Error('System categories cannot be modified');

      const nextName =
        request.name != null && cleanString(request.name)
          ? cleanString(request.name)
          : category.name;
      const nextParentId =
        request.parentId !== undefined ? (request.parentId || null) : (category.parentId || null);

      if (nextParentId === category.id) {
        throw new Error('不能将分类移动到自身下方');
      }

      let cursorParentId = nextParentId;
      while (cursorParentId) {
        if (cursorParentId === category.id) {
          throw new Error('不能将分类移动到其子分类下方');
        }
        const parentNode = library.categories.find((item) => item.id === cursorParentId);
        cursorParentId = parentNode?.parentId || null;
      }

      const normalized = nextName.toLocaleLowerCase();
      const duplicate = library.categories.find(
        (item) =>
          !item.isSystem &&
          item.id !== category.id &&
          (item.parentId || null) === nextParentId &&
          cleanString(item.name).toLocaleLowerCase() === normalized,
      );
      if (duplicate) {
        throw new Error(`分类“${nextName}”已存在，请使用其他名称`);
      }

      category.name = nextName;
      category.parentId = nextParentId;
      if (request.sortOrder != null) category.sortOrder = request.sortOrder;
      category.updatedAt = now();

      await store.save(library);
      return attachCategoryCounts(library).find((item) => item.id === category.id);
    },

    async library_move_category({ request }) {
      return commands.library_update_category({
        request: {
          id: request.categoryId,
          parentId: request.parentId ?? null,
          sortOrder: request.sortOrder,
        },
      });
    },

    async library_reorder_categories({ request }) {
      const library = store.load();
      const parentId = request?.parentId || null;
      const requestedIds = Array.isArray(request?.categoryIds) ? request.categoryIds.filter(Boolean) : [];
      const order = new Map(requestedIds.map((categoryId, index) => [categoryId, index]));
      const siblings = library.categories
        .filter((item) => !item.isSystem && (item.parentId || null) === parentId)
        .sort((left, right) => {
          const leftRank = order.has(left.id) ? order.get(left.id) : Number.MAX_SAFE_INTEGER;
          const rightRank = order.has(right.id) ? order.get(right.id) : Number.MAX_SAFE_INTEGER;
          return leftRank - rightRank || left.sortOrder - right.sortOrder || left.name.localeCompare(right.name);
        });

      siblings.forEach((category, index) => {
        category.sortOrder = index;
        category.updatedAt = now();
      });

      await store.save(library);
      return attachCategoryCounts(library);
    },

    async library_delete_category({ categoryId, expectedPath }) {
      const library = store.load();
      const target = library.categories.find((item) => item.id === categoryId);
      if (!target) throw new Error('Category does not exist');
      if (target.isSystem) throw new Error('System categories cannot be deleted');

      if (expectedPath !== undefined) {
        if (!Array.isArray(expectedPath) || !expectedPath.length) throw new Error('BUDDY_INVALID');
        let current = target;
        for (const part of [...expectedPath].reverse()) {
          if (!current || current.id !== part.id || current.name !== part.name) throw new Error('BUDDY_STALE');
          current = current.parentId ? library.categories.find(c => c.id === current.parentId) : null;
        }
        if (current !== null) throw new Error('BUDDY_STALE');
      }
      const removeIds = new Set([categoryId]);
      let changed = true;
      while (changed) {
        changed = false;
        for (const category of library.categories) {
          if (category.parentId && removeIds.has(category.parentId) && !removeIds.has(category.id)) {
            removeIds.add(category.id);
            changed = true;
          }
        }
      }

      const deletedAt = now();
      library.categories = library.categories.filter((item) => !removeIds.has(item.id));
      for (const paper of library.papers) {
        const nextCategoryIds = paper.categoryIds.filter((id) => !removeIds.has(id));
        if (nextCategoryIds.length !== paper.categoryIds.length) {
          paper.categoryIds = nextCategoryIds;
          paper.updatedAt = deletedAt;
        }
      }
      await store.save(library);
      recordLocalTombstones(context.appPaths, 'categories', Array.from(removeIds), deletedAt);
    },

    async library_list_papers({ request = {} }) {
      const limit = Math.max(1, Math.min(1000, request.limit ?? 300));
      const lookup = request.identifierMode && publicationSearch(request.search);
      const exact = lookup && request.identifierMode === 'record';
      const mentions = lookup && request.identifierMode === 'body';
      const searchText = mentions ? lookup.needle : cleanString(request.search);
      let fulltextIds;
      if (!exact && searchText.length >= 2) {
        const ids = store.matchPaperText ? await store.matchPaperText(searchText)
          : store.searchPaperFulltextIds?.(searchText) ?? store.searchPaperFulltext?.(searchText, limit).map(hit => hit.paperId);
        if (ids) fulltextIds = new Set(ids);
      }
      const library = store.readCatalog?.() ?? store.load();
      const inScope = createPaperMatcher(exact || mentions ? { ...request, search: '' } : request, library, fulltextIds);
      const matches = exact ? paper => inScope(paper) && matchesPublication(paper, lookup)
        : mentions ? paper => inScope(paper) && fulltextIds?.has(paper.id) : inScope;
      const matched = sortPapers(library.papers.filter(matches), request);
      return request.allMatches === true ? matched : matched.slice(0, limit);
    },

    async library_index_paper_text({ paperId, text }) {
      const ok = store.savePaperFulltext(cleanString(paperId), String(text ?? ''));
      return { ok };
    },

    async library_indexed_text_lengths() {
      return store.listIndexedTextLengths();
    },

    async library_get_indexed_paper_ids() {
      return store.listIndexedPaperIds();
    },

    async library_search_fulltext({ query, limit = 80, paperIds }) {
      if (store.previewPaperText) return store.previewPaperText(cleanString(query), limit, paperIds);
      return store.searchPaperFulltext(cleanString(query), limit);
    },

    async library_get_ui_meta({ key }) {
      return store.getUiMeta(cleanString(key));
    },

    async library_set_ui_meta({ key, value }) {
      store.setUiMeta(cleanString(key), value);
      return { ok: true };
    },

    async library_record_paper_read({ paperId }) {
      store.recordPaperRead(cleanString(paperId), now());
    },

    async library_reorder_papers({ request }) {
      const library = store.load();
      // A filtered view owns only its existing slots in the manual order.
      const papers = sortPapers(library.papers, { sortBy: 'manual' });
      const byId = new Map(papers.map(paper => [paper.id, paper]));
      const requested = new Set((request.paperIds ?? []).filter(id => byId.has(id)));
      if (requested.size < 2) return;
      const next = requested.values();
      papers.forEach((paper, index) => {
        const item = requested.has(paper.id) ? byId.get(next.next().value) : paper;
        item.sortOrder = index;
      });
      await store.save(library);
    },

    async library_import_pdfs({ request }) {
      const library = store.load();
      const results = [];
      const storageDir = library.settings.storageDir || path.join(appPaths.dataDir, 'paperquay-data');
      await fsp.mkdir(storageDir, { recursive: true });

      for (const sourcePath of request.paths ?? []) {
        try {
          if (!isPdf(sourcePath)) throw new Error('Only PDF files can be imported');
          await ensureFile(sourcePath);

          const bytes = await fsp.readFile(sourcePath);
          const contentHash = hashBytes(bytes);
          const duplicate = library.papers.find((paper) =>
            paper.attachments.some((attachment) => attachment.contentHash === contentHash),
          );

          if (duplicate) {
            results.push({ sourcePath, paper: duplicate, duplicated: true, existingPaperId: duplicate.id, status: 'duplicate', message: 'Duplicate PDF' });
            continue;
          }

          const metadata = request.metadata?.[sourcePath] ?? {};
          const paperId = id('paper');
          const fileName = safeFileName(fileNameFromPath(sourcePath));
          let storedPath = sourcePath;
          let relativePath = null;
          const importMode = request.importMode || library.settings.importMode;

          if (importMode !== 'keep') {
            storedPath = path.join(storageDir, `${paperId}-${fileName}`);
            if (importMode === 'move') await fsp.rename(sourcePath, storedPath);
            else await fsp.copyFile(sourcePath, storedPath);
            relativePath = path.relative(storageDir, storedPath);
          }

          const stat = await fsp.stat(storedPath);
          const paper = {
            id: paperId,
            title: cleanString(metadata.title) || path.basename(fileName, path.extname(fileName)),
            year: metadata.year ?? null,
            publication: metadata.publication ?? null,
            doi: metadata.doi ?? null,
            url: metadata.url ?? null,
            abstractText: metadata.abstractText ?? null,
            keywords: Array.isArray(metadata.keywords) ? metadata.keywords : [],
            importedAt: now(),
            updatedAt: now(),
            lastReadAt: null,
            readingProgress: 0,
            isFavorite: false,
            userNote: null,
            aiSummary: null,
            citation: null,
            source: 'local',
            sortOrder: Math.min(0, ...library.papers.map((item) => item.sortOrder ?? 0)) - 1,
            authors: (metadata.authors ?? []).map(normalizeAuthor),
            tags: [],
            categoryIds: request.targetCategoryId ? [request.targetCategoryId] : [],
            attachments: [{
              id: id('att'),
              paperId,
              kind: 'pdf',
              originalPath: sourcePath,
              storedPath,
              relativePath,
              fileName,
              mimeType: 'application/pdf',
              fileSize: stat.size,
              contentHash,
              createdAt: now(),
              missing: false,
            }],
          };
          library.papers.push(paper);
          results.push({ sourcePath, paper, duplicated: false, existingPaperId: null, status: 'imported', message: 'Imported' });
        } catch (error) {
          results.push({ sourcePath, paper: null, duplicated: false, existingPaperId: null, status: 'failed', message: error instanceof Error ? error.message : String(error) });
        }
      }

      // Reading/copying PDFs yields to sync and normal edits. Append imports
      // to the current catalog instead of replacing it with the pre-I/O copy.
      const latest = store.load();
      const existingIds = new Set(latest.papers.map(paper => paper.id));
      for (const result of results) {
        if (result.status === 'imported' && !existingIds.has(result.paper.id)) {
          latest.papers.push(result.paper);
        }
      }
      await store.save(latest);
      for (const result of results) {
        const paper = result.status === 'imported' ? result.paper : null;
        if (!paper?.id || !paper.doi) {
          continue;
        }

        fetchCrossrefReferences(paper)
          .then((refs) => {
            if (refs.length > 0) {
              store.saveReferences(paper.id, refs, paper.doi);
            }
          })
          .catch((error) => {
            console.warn(`[PaperQuay] Failed to fetch Crossref references for imported paper ${paper.id}: ${error instanceof Error ? error.message : String(error)}`);
          });
      }
      return results;
    },

    async library_assign_paper_category({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.id === request.paperId);
      if (!paper) throw new Error('Paper does not exist');
      if (!paper.categoryIds.includes(request.categoryId)) paper.categoryIds.push(request.categoryId);
      paper.updatedAt = now();
      await store.save(library);
      return paper;
    },

    async library_update_paper({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.id === request.paperId);
      if (!paper) throw new Error('Paper does not exist');
      // The reader or another device may have supplied an overview during generation.
      if (request.onlyIfSummaryMissing && cleanString(paper.aiSummary)) return paper;
      if (request.expectedUpdatedAt != null && request.expectedUpdatedAt !== paper.updatedAt) {
        throw new Error('METADATA_CHANGED');
      }

      const remarkConflict = recordConcurrentRemark(appPaths, library, paper, request.userNote, request.expectedUserNote);
      for (const key of ['title', 'translatedTitle', 'year', 'publication', 'doi', 'url', 'abstractText', 'userNote', 'aiSummary', 'citation']) {
        if (request[key] !== undefined) paper[key] = request[key];
      }
      if (request.keywords) paper.keywords = request.keywords.map(cleanString).filter(Boolean);
      if (request.authors) paper.authors = request.authors.map(cleanString).filter(Boolean).map(normalizeAuthor);
      if (request.tags) {
        const existingTags = new Map(paper.tags.map((tag) => [tag.name.toLowerCase(), tag]));
        const nextTags = new Map();
        for (const name of request.tags.map(cleanString).filter(Boolean)) {
          const key = name.toLowerCase();
          if (!nextTags.has(key)) nextTags.set(key, existingTags.get(key) ?? normalizeTag(name));
        }
        paper.tags = [...nextTags.values()];
      }
      if (Array.isArray(request.categoryIds)) {
        paper.categoryIds = [...new Set(request.categoryIds.map(cleanString).filter(Boolean))];
      }
      if (request.isFavorite != null) paper.isFavorite = Boolean(request.isFavorite);
      paper.updatedAt = now();

      await store.save(library);
      return remarkConflict ? { ...paper, remarkConflict: true } : paper;
    },

    async library_delete_paper({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.id === request.paperId);
      library.papers = library.papers.filter((item) => item.id !== request.paperId);

      if (request.deleteFiles && paper) {
        for (const attachment of paper.attachments) {
          await fsp.rm(attachment.storedPath, { force: true }).catch(() => {});
        }
      }

      const deletedAt = now();
      await store.save(library);
      recordLocalTombstones(context.appPaths, 'papers', [request.paperId], deletedAt);
    },

    async library_attach_pdf({ request }) {
      return attachLibraryPdf(store, request);
    },

    async library_relocate_attachment({ request }) {
      const library = store.load();
      const paper = library.papers.find((item) => item.attachments.some((attachment) => attachment.id === request.attachmentId));
      if (!paper) throw new Error('Attachment does not exist');

      const attachment = paper.attachments.find((item) => item.id === request.attachmentId);
      await ensureFile(request.newPath);
      const stat = await fsp.stat(request.newPath);
      attachment.storedPath = request.newPath;
      attachment.fileName = fileNameFromPath(request.newPath);
      attachment.fileSize = stat.size;
      attachment.contentHash = await hashFile(request.newPath);
      attachment.missing = false;
      paper.updatedAt = now();

      await store.save(library);
      return attachment;
    },

    async library_get_paper_references({ paperId }) {
      return store.loadReferences(cleanString(paperId));
    },

    async library_fetch_paper_references({ paperId, force = false }) {
      const targetPaperId = cleanString(paperId);
      if (!targetPaperId) {
        throw new Error('Paper id is required');
      }

      const library = store.load();
      const paper = library.papers.find((item) => item.id === targetPaperId);
      if (!paper) {
        throw new Error('Paper does not exist');
      }

      if (!normalizeDoi(paper.doi) || extractArxivId(paper.doi)) {
        return { paperId: targetPaperId, fetched: 0, skipped: true, references: [] };
      }

      const cached = store.loadReferences(targetPaperId);
      if (!force && cached.length > 0) {
        return { paperId: targetPaperId, fetched: cached.length, skipped: true, references: cached };
      }

      const refs = await fetchCrossrefReferences(paper, force);
      const saved = store.saveReferences(targetPaperId, refs, paper.doi);
      return { paperId: targetPaperId, fetched: saved.length, skipped: false, references: saved };
    },

    async library_fetch_all_references({ force = false } = {}, event) {
      const papers = store.load().papers.filter((paper) => normalizeDoi(paper.doi) && !extractArxivId(paper.doi));
      let fetched = 0;
      let skipped = 0;
      let failed = 0;

      emitLibraryReferenceProgress(event?.sender, {
        status: 'running',
        current: 0,
        total: papers.length,
        fetched,
        skipped,
        failed,
      });

      for (const [index, paper] of papers.entries()) {
        const cached = store.loadReferences(paper.id);
        if (!force && cached.length > 0) {
          skipped += 1;
          emitLibraryReferenceProgress(event?.sender, {
            status: 'running',
            current: index + 1,
            total: papers.length,
            paperId: paper.id,
            title: paper.title,
            fetched,
            skipped,
            failed,
          });
          await delay(50);
          continue;
        }

        try {
          const refs = await fetchCrossrefReferences(paper, force);
          store.saveReferences(paper.id, refs, paper.doi);
          fetched += 1;
        } catch (error) {
          failed += 1;
          console.warn(`[PaperQuay] Failed to fetch Crossref references for ${paper.id}: ${error instanceof Error ? error.message : String(error)}`);
        }

        emitLibraryReferenceProgress(event?.sender, {
          status: 'running',
          current: index + 1,
          total: papers.length,
          paperId: paper.id,
          title: paper.title,
          fetched,
          skipped,
          failed,
        });
        await delay(50);
      }

      const result = { fetched, skipped, failed };
      emitLibraryReferenceProgress(event?.sender, {
        status: failed > 0 ? 'error' : 'done',
        current: papers.length,
        total: papers.length,
        ...result,
      });
      return result;
    },

    async lookup_literature_metadata({ request }) {
      return metadata.lookup(request, store.load().settings);
    },

    async library_resolve_venues({ request = {} }) {
      const { papers, settings } = store.load();
      const targetIds = Array.isArray(request.paperIds) ? new Set(request.paperIds) : null;
      const candidates = papers.filter((paper) => (!targetIds || targetIds.has(paper.id)) &&
        (cleanString(paper.title) || normalizeDoi(paper.doi)) &&
        (request.force || !normalizeDoi(paper.doi) || isPreprintDoi(normalizeDoi(paper.doi)) ||
          needsVenueLookup(paper.publication, paper) || hasIncompleteAuthors(paper.authors) ||
          hasVenueYearMismatch(paper.publication, paper.year) || hasHtmlEntity(paper.publication)));
      const result = {
        checked: candidates.length, updated: 0, authorsUpdated: 0, venuesUpdated: 0,
        doisUpdated: 0, missed: 0, failed: 0, reviewPaperIds: [], checkedPaperIds: [], failedPaperIds: [],
      };
      const pending = new Map();
      const identity = (paper) => JSON.stringify([paper.title, paper.doi, paper.url, paper.year, paper.publication,
        paper.authors?.map((a) => a.name)]);
      let cursor = 0;
      const worker = async () => {
        while (cursor < candidates.length) {
          const paper = candidates[cursor++];
          const original = identity(paper);
          try {
            const hit = await metadata.lookup(paper, settings);
            result.checkedPaperIds.push(paper.id);
            if (!hit) result.missed++;
            else if (hit.reviewReason) result.reviewPaperIds.push(paper.id);
            else pending.set(paper.id, { original, hit });
          } catch {
            result.failed++;
            result.failedPaperIds.push(paper.id);
          }
          if (cursor < candidates.length) await sleepMs(300);
        }
      };
      await Promise.all(Array.from({ length: Math.min(2, candidates.length) }, worker));
      if (!pending.size) return result;

      // A lookup may take several seconds. Apply the patch to the latest library,
      // preserving concurrent notes, moves and deletions, and skip edited identities.
      const current = store.load();
      for (const paper of current.papers) {
        const match = pending.get(paper.id);
        if (!match) continue;
        if (identity(paper) !== match.original) {
          result.reviewPaperIds.push(paper.id);
          continue;
        }
        const patch = planMetadataUpdate(paper, match.hit);
        if (!patch.publication && hasHtmlEntity(paper.publication)) {
          patch.publication = decodeHtmlEntities(paper.publication);
        }
        if (patch.authors) {
          patch.authors = patch.authors.filter((name) => !isPlaceholderAuthorName(name)).map(normalizeAuthor);
          if (!patch.authors.length) delete patch.authors;
        }
        if (!Object.keys(patch).length) continue;
        if (patch.authors) result.authorsUpdated++;
        if (patch.publication) result.venuesUpdated++;
        if (patch.doi) result.doisUpdated++;
        Object.assign(paper, patch, { updatedAt: now() });
        result.updated++;
      }
      if (result.updated) await store.save(current);
      return result;
    },

    async library_quick_add_identifier({ request = {} }) {
      let library = store.load();
      const rawInput = cleanString(request?.input);
      const targetCategoryId = cleanString(request?.categoryId) || null;
      if (!rawInput) throw new Error('Identifier is required.');

      const arxivId = extractArxivId(rawInput);
      const anthologyHint = anthologyDoiHint(rawInput);
      const doiId = normalizeDoi(rawInput) || anthologyHint;
      if (!arxivId && !doiId) {
        throw new Error('Could not recognize a DOI, arXiv ID or ACL Anthology link.');
      }

      // Already filed identifiers work offline and need no metadata call.
      const lookup = publicationSearch(rawInput);
      const filed = lookup && library.papers.find(paper => matchesPublication(paper, lookup));
      if (filed) return { duplicated: true, paper: filed, downloadedPdf: false };

      let openAccessPdf = '';
      const merged = await metadata.lookup({
        doi: doiId,
        url: arxivId ? 'https://arxiv.org/abs/' + arxivId : anthologyHint ? rawInput : '',
      }, library.settings, url => { openAccessPdf = url; });
      if (merged?.reviewReason) throw new Error('Multiple or conflicting records found. Use a publication DOI.');

      if (!merged?.title || (anthologyHint && normalizeDoi(merged.doi) !== anthologyHint)) {
        throw new Error('No metadata found for this identifier.');
      }

      // Check duplicate DOI or exact normalized title before downloading PDF
      const normDoi = normalizeDoi(merged.doi || doiId);
      const normTitle = normalizeTitleForMatching(merged.title);
      const findDuplicate = () => library.papers.find((paper) => {
        const existingDoi = normalizeDoi(paper.doi);
        if (normDoi && existingDoi === normDoi) return true;
        if (normDoi && existingDoi && !isPreprintDoi(existingDoi) && !isPreprintDoi(normDoi)) return false;
        return normTitle.length >= 10 && normalizeTitleForMatching(paper.title) === normTitle &&
          authorsOverlap(paper.authors, merged.authors) !== false;
      });
      library = store.load();
      const existing = findDuplicate();
      if (existing) {
        return { duplicated: true, paper: existing, downloadedPdf: false };
      }

      // 2. Locate open-access PDF URL
      const pdfCandidates = [];
      if (arxivId) {
        pdfCandidates.push(`https://arxiv.org/pdf/${arxivId}.pdf`);
      }
      const metaArxiv = extractArxivId(merged.doi, merged.url);
      if (metaArxiv && metaArxiv !== arxivId) {
        pdfCandidates.push(`https://arxiv.org/pdf/${metaArxiv}.pdf`);
      }
      // Reuse the exact DOI lookup. A second, unverified search can attach
      // another paper's PDF or spend a second OpenAlex request unnecessarily.
      const volume = proceedings(merged.publication, merged);
      if (volume?.anthologyId && volume.track !== 'conflict' && normDoi === '10.18653/v1/' + volume.anthologyId) {
        pdfCandidates.push(`https://aclanthology.org/${volume.anthologyId}.pdf`);
      }
      if (openAccessPdf && !arxivId && normDoi === doiId && library.settings.openAlexEnabled !== false) {
        pdfCandidates.push(openAccessPdf);
      }

      // 3. Download PDF and verify %PDF- header
      let pdfBytes = null;
      for (const pdfUrl of [...new Set(pdfCandidates)]) {
        try {
          const resp = await httpFetch(pdfUrl, {
            signal: AbortSignal.timeout(30_000),
            headers: READIT_FETCH_HEADERS,
          });
          if (!resp.ok) continue;
          const buf = Buffer.from(await resp.arrayBuffer());
          if (buf.length > 1024 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
            pdfBytes = buf;
            break;
          }
        } catch {
          // Try next candidate
        }
      }

      library = store.load();
      const addedWhileDownloading = findDuplicate();
      if (addedWhileDownloading) return { duplicated: true, paper: addedWhileDownloading, downloadedPdf: false };

      const paperId = id('paper');
      const attachments = [];
      let downloadedPdf = false;

      if (pdfBytes) {
        const storageDir = library.settings.storageDir || path.join(appPaths.dataDir, 'paperquay-data');
        await fsp.mkdir(storageDir, { recursive: true });
        const baseName = safeFileName(`${merged.title.slice(0, 72)}.pdf`);
        const fileName = baseName.toLowerCase().endsWith('.pdf') ? baseName : `${baseName}.pdf`;
        const storedPath = path.join(storageDir, `${paperId}-${fileName}`);
        await fsp.writeFile(storedPath, pdfBytes);
        const contentHash = hashBytes(pdfBytes);
        attachments.push({
          id: id('att'),
          paperId,
          kind: 'pdf',
          originalPath: storedPath,
          storedPath,
          relativePath: path.relative(storageDir, storedPath),
          fileName,
          mimeType: 'application/pdf',
          fileSize: pdfBytes.length,
          contentHash,
          createdAt: now(),
          missing: false,
        });
        downloadedPdf = true;
      }

      const venue = merged.publication || (arxivId ? 'arXiv' : null);
      const paper = {
        id: paperId,
        title: cleanString(merged.title),
        year: merged.year ?? null,
        publication: venue,
        doi: normDoi || null,
        url: merged.url || (arxivId ? `https://arxiv.org/abs/${arxivId}` : doiId ? doiUrl(doiId) : null),
        abstractText: merged.abstractText ? decodeHtmlEntities(String(merged.abstractText).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) : null,
        keywords: [],
        importedAt: now(),
        updatedAt: now(),
        lastReadAt: null,
        readingProgress: 0,
        isFavorite: false,
        userNote: null,
        aiSummary: null,
        citation: null,
        source: arxivId ? 'arxiv' : 'doi',
        sortOrder: Math.min(0, ...library.papers.map((item) => item.sortOrder ?? 0)) - 1,
        authors: (merged.authors ?? [])
          .map((name) => decodeHtmlEntities(cleanString(name)))
          .filter((name) => name && !isPlaceholderAuthorName(name))
          .map(normalizeAuthor),
        tags: [],
        categoryIds: targetCategoryId ? [targetCategoryId] : [],
        attachments,
      };

      library.papers.push(paper);
      await store.save(library);
      return { duplicated: false, paper, downloadedPdf };
    },

    async library_fetch_citations({ request = {} }) {
      const library = store.load();
      const targetIds = Array.isArray(request?.paperIds)
        ? new Set(request.paperIds)
        : null;
      const candidates = library.papers.filter((paper) => {
        if (targetIds && !targetIds.has(paper.id)) return false;
        return Boolean(cleanString(paper.doi) || cleanString(paper.title));
      });

      const results = {};
      const concurrency = 3;
      let cursor = 0;

      let openAlexRateLimited = false;
      const runWorker = async () => {
        while (cursor < candidates.length && !openAlexRateLimited) {
          const index = cursor;
          cursor += 1;
          const paper = candidates[index];
          const openAlex = await metadata.citations(paper, library.settings).catch(() => null);
          if (openAlex?._rateLimited) {
            openAlexRateLimited = true;
            break;
          }
          if (!openAlex) continue;
          const resolvedUrl = openAlex.url;
          if (typeof openAlex.citedByCount === 'number' && Number.isFinite(openAlex.citedByCount)) {
            results[paper.id] = {
              count: Math.max(0, Math.round(openAlex.citedByCount)),
              identity: citationIdentity(paper),
              ...(resolvedUrl ? { url: resolvedUrl } : {}),
            };
          }
          // Citation requests are read-only. Only metadata review can change identifiers.
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(concurrency, candidates.length) }, () => runWorker()),
      );

      return results;
    },
  };

  return commands;
}

module.exports = { createLibraryCommands };
