const { Worker } = require('node:worker_threads');
const { searchFulltext, snippetCount } = require('./libraryFulltext.cjs');

// Use one read-only worker per open library. Small indexes are faster in
// place. The only cache is the last set of matching IDs, never PDF text.
function createLibrarySearchReader(db, filename) {
  let worker;
  let idle;
  let sequence = 0;
  let closed = false;
  let unavailable = false;
  let last;
  const pending = new Map();

  function retire() {
    clearTimeout(idle);
    const current = worker;
    worker = undefined;
    for (const job of pending.values()) job.reject(new Error('Full-text reader stopped'));
    pending.clear();
    return current?.terminate();
  }

  function start() {
    const current = new Worker(require.resolve('./libraryFulltext.cjs'), {
      workerData: { readexFulltext: filename },
    });
    current.on('message', ({ id, result, error }) => {
      const job = pending.get(id);
      if (!job) return;
      pending.delete(id);
      if (error) job.reject(new Error(error));
      else job.resolve(result);
      if (!pending.size) {
        current.unref();
        idle = setTimeout(retire, 20_000);
        idle.unref();
      }
    });
    const failed = () => {
      if (worker !== current) return;
      unavailable = true;
      void retire();
    };
    current.once('error', failed);
    current.once('exit', failed);
    return current;
  }

  async function read(request) {
    if (closed) throw new Error('Library closed');
    if (!unavailable && filename !== ':memory:' &&
        (worker || db.prepare('SELECT 1 FROM paper_fulltext LIMIT 1 OFFSET 31').get())) {
      try {
        worker ??= start();
        clearTimeout(idle);
        worker.ref();
        return await new Promise((resolve, reject) => {
          const id = ++sequence;
          pending.set(id, { resolve, reject });
          worker.postMessage({ id, request });
        });
      } catch (error) {
        if (closed) throw error;
        // Keep literal and indexed search available if this runtime
        // cannot load workers or open the read-only connection.
        unavailable = true;
        void retire();
      }
    }
    return searchFulltext(db, request);
  }

  function ids(query) {
    const revision = db.prepare('PRAGMA data_version').get().data_version;
    if (last?.query === query && last.revision === revision) return last.task;
    const task = read({ query, idsOnly: true });
    last = { query, revision, task };
    task.catch(() => { if (last?.task === task) last = undefined; });
    return task;
  }

  async function snippets(query, limit, pageIds) {
    const count = snippetCount(limit);
    if (Array.isArray(pageIds) || last?.query === query) {
      if (Array.isArray(pageIds) && !pageIds.length) return [];
      const matches = await ids(query);
      const allowed = new Set(matches);
      const paperIds = pageIds ? [...new Set(pageIds)].filter(id => allowed.has(id)).slice(0, count)
        : matches.slice(0, count);
      if (!paperIds.length) return [];
      return read({ query, paperIds, limit: count });
    }
    // A standalone Buddy query only needs its small quota of snippets.
    return read({ query, limit: count });
  }

  return {
    ids, snippets,
    invalidate() { last = undefined; },
    close() {
      closed = true;
      last = undefined;
      return retire();
    },
  };
}

module.exports = { createLibrarySearchReader };
