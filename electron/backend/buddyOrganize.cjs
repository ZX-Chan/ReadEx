const { isDeepStrictEqual } = require('node:util');
const { id, now } = require('./utils.cjs');
const { normalizeTag } = require('./libraryStore.cjs');
const { recordLocalTombstones } = require('./syncTombstones.cjs');

function check(condition, code = 'BUDDY_INVALID') {
  if (!condition) throw new Error(code);
}
const unchanged = matches => check(matches, 'BUDDY_STALE');
const key = text => text.trim().toLowerCase();
const sameSet = (a, b) => Array.isArray(b) && isDeepStrictEqual([...a].sort(), [...b].sort());

function verifyName(name) {
  check(typeof name === 'string' && name.trim() && name.length <= 100 && !/[\x00-\x1f]/u.test(name));
}

// Only create a segment the user saw as new. A name is never a substitute for
// a missing ID. Equal paths in the same batch share the newly created nodes.
function assignFolder(categories, created, path, time) {
  let parentId = null;
  for (const part of path) {
    check(part && typeof part === 'object');
    verifyName(part.name);
    const siblings = categories.filter(c => !c.isSystem && (c.parentId || null) === parentId);
    if (part.id !== null) {
      unchanged(siblings.some(c => c.id === part.id && c.name === part.name));
      parentId = part.id;
      continue;
    }
    check(!part.name.includes('/') && !['.', '..'].includes(part.name.trim()));
    let folder = siblings.find(c => key(c.name) === key(part.name));
    if (folder) {
      unchanged(created.has(folder.id));
    } else {
      folder = {
        id: id('cat'), name: part.name.trim(), parentId, sortOrder: siblings.length, isSystem: false,
        systemKey: null, createdAt: time, updatedAt: time, paperCount: 0,
      };
      categories.push(folder);
      created.set(folder.id, folder);
    }
    parentId = folder.id;
  }
  return parentId;
}

function createBuddyOrganizeCommands({ store, appPaths }) {
  // Inverse data stays in this process. A renderer can only present the most
  // recent receipt, never supply old records to replace arbitrary metadata.
  let last;
  return {
    async library_buddy_organize({ edits }) {
      check(Array.isArray(edits) && edits.length);
      check(new Set(edits.map(edit => edit?.paperId)).size === edits.length);
      const library = store.load();
      const papers = new Map(library.papers.map(p => [p.id, p]));
      const created = new Map();
      const changes = [];
      const time = now();

      for (const edit of edits) {
        check(edit?.before && Array.isArray(edit.tags) && Array.isArray(edit.destination));
        check(edit.destination.length <= 12 && edit.tags.length <= 100);
        const paper = papers.get(edit.paperId);
        unchanged(paper && paper.title === edit.before.title);
        const before = {};
        const after = {};
        if (edit.tags.length) {
          unchanged(isDeepStrictEqual(paper.tags.map(t => t.name), edit.before.tags));
          const seen = new Set(paper.tags.map(t => key(t.name)));
          const tags = [...paper.tags];
          for (const name of edit.tags) {
            verifyName(name);
            if (seen.has(key(name))) continue;
            seen.add(key(name));
            tags.push({ ...normalizeTag(name.trim()), sortOrder: tags.length });
          }
          if (tags.length > paper.tags.length) {
            before.tags = paper.tags;
            after.tags = tags;
          }
        }
        if (edit.destination.length) {
          unchanged(sameSet(paper.categoryIds, edit.before.categoryIds));
          const folder = assignFolder(library.categories, created, edit.destination, time);
          if (!paper.categoryIds.includes(folder)) {
            before.categoryIds = paper.categoryIds;
            after.categoryIds = [...paper.categoryIds, folder];
          }
        }
        if (edit.isFavorite !== undefined) {
          check(typeof edit.isFavorite === 'boolean');
          unchanged(paper.isFavorite === edit.before.isFavorite);
          if (paper.isFavorite !== edit.isFavorite) {
            before.isFavorite = paper.isFavorite;
            after.isFavorite = edit.isFavorite;
          }
        }
        if (!Object.keys(after).length) continue;
        changes.push({ paperId: paper.id, before, after });
        Object.assign(paper, after, { updatedAt: time });
      }

      check(changes.length);
      // store.load() returns a private snapshot. Commit the entire validated
      // batch in a single SQLite transaction without yielding between edits.
      store.save(library);
      last = { token: id('organize'), changes, created };
      return { token: last.token, count: changes.length, created: created.size };
    },

    async library_buddy_undo({ token }) {
      check(last && last.token === token, 'BUDDY_EXPIRED');
      const library = store.load();
      const papers = new Map(library.papers.map(p => [p.id, p]));
      const time = now();
      for (const { paperId, before, after } of last.changes) {
        const paper = papers.get(paperId);
        unchanged(paper);
        for (const field of Object.keys(after)) {
          unchanged(field === 'categoryIds' ? sameSet(paper[field], after[field]) : isDeepStrictEqual(paper[field], after[field]));
        }
        Object.assign(paper, before, { updatedAt: time });
      }

      const used = new Set(library.papers.flatMap(p => p.categoryIds));
      const removed = [];
      for (const original of [...last.created.values()].reverse()) {
        const folder = library.categories.find(c => c.id === original.id);
        if (!folder || folder.isSystem || used.has(folder.id) ||
          folder.name !== original.name || folder.parentId !== original.parentId ||
          folder.updatedAt !== original.updatedAt || folder.sortOrder !== original.sortOrder ||
          library.categories.some(c => c.parentId === folder.id)) continue;
        library.categories = library.categories.filter(c => c.id !== folder.id);
        removed.push(folder.id);
      }
      store.save(library);
      last = undefined;
      if (removed.length) recordLocalTombstones(appPaths, 'categories', removed, time);
    },
  };
}

module.exports = { createBuddyOrganizeCommands };
