const { cleanString, now } = require('./utils.cjs');
const { githubSyncView } = require('./libraryStore.cjs');
const {
  GithubSyncClient,
  normalizeBranch,
  normalizeReleaseTag,
  parseOwnerRepoInput,
} = require('./githubSyncClient.cjs');
const { runGithubSync } = require('./githubSync.cjs');

const GITHUB_SYNC_PROGRESS_EVENT = 'paperquay://github-sync-progress';

function emitSyncProgress(sender, payload) {
  if (!sender || typeof sender.send !== 'function') return;
  sender.send('paperquay:event', GITHUB_SYNC_PROGRESS_EVENT, payload);
}

function updateGithubSyncSettings(store, patch = {}) {
  const library = store.load();
  const current = library.githubSync || {};
  const { owner, repo } = parseOwnerRepoInput(
    patch.owner !== undefined ? patch.owner : current.owner,
    patch.repo !== undefined ? patch.repo : current.repo,
  );

  library.githubSync = {
    ...current,
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : Boolean(current.enabled),
    owner,
    repo,
    branch: patch.branch !== undefined ? normalizeBranch(patch.branch) : normalizeBranch(current.branch),
    token: patch.clearToken
      ? ''
      : patch.token != null && String(patch.token).trim() !== ''
        ? cleanString(patch.token)
        : cleanString(current.token),
    releaseTag:
      patch.releaseTag !== undefined
        ? normalizeReleaseTag(patch.releaseTag)
        : normalizeReleaseTag(current.releaseTag),
    includePdfs: patch.includePdfs !== undefined ? Boolean(patch.includePdfs) : current.includePdfs !== false,
    includeDerived:
      patch.includeDerived !== undefined ? Boolean(patch.includeDerived) : current.includeDerived !== false,
    autoSyncOnStartup:
      patch.autoSyncOnStartup !== undefined
        ? Boolean(patch.autoSyncOnStartup)
        : Boolean(current.autoSyncOnStartup),
    autoSyncIntervalMinutes:
      patch.autoSyncIntervalMinutes !== undefined
        ? Math.max(0, Math.min(240, Math.trunc(Number(patch.autoSyncIntervalMinutes) || 0)))
        : Number(current.autoSyncIntervalMinutes) || 0,
    updatedAtMs: now(),
  };

  return { library, githubSync: library.githubSync };
}

function createGithubSyncCommands(context) {
  const { store } = context;

  return {
    github_sync_get_settings() {
      return githubSyncView(store.load().githubSync);
    },

    async github_sync_update_settings({ settings }) {
      const { library, githubSync } = updateGithubSyncSettings(store, settings ?? {});
      await store.save(library);
      return githubSyncView(githubSync);
    },

    async github_sync_test_connection() {
      const settings = store.load().githubSync || {};
      if (!cleanString(settings.owner) || !cleanString(settings.repo)) {
        return {
          ok: false,
          message: '请先填写 GitHub 仓库 owner 和 repo（例如 your-name/readex-sync）。',
        };
      }
      if (!cleanString(settings.token)) {
        return {
          ok: false,
          message: '请先填写 GitHub Personal Access Token（需具备目标仓库 Contents 读写权限）。',
        };
      }

      try {
        const client = new GithubSyncClient(settings);
        return await client.testConnection();
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : String(error),
        };
      }
    },

    async github_sync_run(args = {}, event) {
      const settings = store.load().githubSync || {};
      const client = new GithubSyncClient(settings);
      try {
        return await runGithubSync(context, client, {
          mode: args?.mode || 'sync',
          onProgress: (payload) => emitSyncProgress(event?.sender, payload),
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const library = store.load();
        library.githubSync = {
          ...library.githubSync,
          lastSyncStatus: 'error',
          lastSyncMessage: message,
        };
        await store.save(library);
        throw error;
      }
    },
  };
}

module.exports = { createGithubSyncCommands };
