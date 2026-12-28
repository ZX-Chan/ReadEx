const { cleanString, now } = require('./utils.cjs');
const { githubSyncView } = require('./libraryStore.cjs');
const {
  GithubSyncClient,
  normalizeBranch,
  normalizeReleaseTag,
  parseOwnerRepoInput,
} = require('./githubSyncClient.cjs');
const { listConflicts, resolveConflict } = require('./syncConflicts.cjs');
const { runGithubSync } = require('./githubSync.cjs');

const GITHUB_SYNC_PROGRESS_EVENT = 'paperquay://github-sync-progress';

function emitSyncProgress(sender, payload) {
  let sent = false;
  try {
    const { BrowserWindow } = require('electron');
    if (BrowserWindow && typeof BrowserWindow.getAllWindows === 'function') {
      for (const win of BrowserWindow.getAllWindows()) {
        if (!win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
          win.webContents.send('paperquay:event', GITHUB_SYNC_PROGRESS_EVENT, payload);
          sent = true;
        }
      }
    }
  } catch {
    // Outside Electron runtime (e.g. unit tests)
  }
  if (!sent && sender && typeof sender.send === 'function') {
    sender.send('paperquay:event', GITHUB_SYNC_PROGRESS_EVENT, payload);
  }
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
    includeSettings:
      patch.includeSettings !== undefined ? Boolean(patch.includeSettings) : current.includeSettings !== false,
    autoSyncPaused: patch.autoSyncPaused !== undefined ? Boolean(patch.autoSyncPaused) : Boolean(current.autoSyncPaused),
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

  if (current.owner !== owner || current.repo !== repo || current.branch !== library.githubSync.branch) {
    Object.assign(library.githubSync, {
      lastSyncedAtMs: 0, lastSuccessAtMs: 0, lastSyncStatus: '',
      lastSyncWarnings: [], lastSyncMessage: '', lastCommitSha: '',
    });
  }

  return { library, githubSync: library.githubSync };
}

function createGithubSyncCommands(context) {
  const { store } = context;
  let activeRunPromise = null;
  context.isSyncRunning = () => Boolean(activeRunPromise);
  let runtimeState = {
    running: false,
    mode: null,
    progress: null,
    startedAtMs: 0,
  };

  return {
    github_sync_get_settings() {
      const library = store.load();
      return {
        ...githubSyncView(library.githubSync),
        conflicts: listConflicts(context.appPaths, library),
        runtime: { ...runtimeState },
      };
    },

    async github_sync_resolve_conflict(args) {
      if (activeRunPromise) throw new Error('同步正在进行，完成后再处理备注。');
      await resolveConflict(context, args);
      return listConflicts(context.appPaths, store.load());
    },

    async github_sync_update_settings({ settings }) {
      if (activeRunPromise) throw new Error('同步正在进行，完成后再更改同步配置。');
      const { library, githubSync } = updateGithubSyncSettings(store, settings ?? {});
      await store.save(library);
      if (!activeRunPromise && !githubSync.lastSyncedAtMs) {
        runtimeState = { running: false, mode: null, progress: null, startedAtMs: 0 };
      }
      return {
        ...githubSyncView(githubSync),
        conflicts: listConflicts(context.appPaths, library),
        runtime: { ...runtimeState },
      };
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
      if (context.updateInstalling) throw new Error('正在安装更新，请在重启后同步。');
      const mode = args?.mode === 'pull' || args?.mode === 'push' ? args.mode : 'sync';
      if (activeRunPromise) {
        if (runtimeState.mode !== mode) throw new Error('已有其他同步方式正在运行，请稍后重试。');
        return activeRunPromise;
      }
      const settings = store.load().githubSync || {};
      if (!settings.enabled || (args.background && settings.autoSyncPaused)) {
        throw new Error('云同步已暂停。');
      }
      const client = new GithubSyncClient(settings);

      runtimeState = {
        running: true,
        mode,
        progress: {
          phase: 'start',
          message: '正在准备同步…',
          completed: 0,
          total: 0,
          mode,
          timestamp: now(),
        },
        startedAtMs: now(),
      };
      emitSyncProgress(event?.sender, runtimeState.progress);

      activeRunPromise = (async () => {
        let terminal;
        try {
          if (mode !== 'pull') {
            // A repository can be made public after the initial connection test.
            const access = await client.testConnection();
            const target = settings.owner + '/' + settings.repo;
            if (!access.isPrivate && (args.background || args.confirmPublic !== target)) {
              throw new Error('目标是公开仓库，已停止上传。请切换至私有仓库，或通过测试连接确认本次公开上传。');
            }
            if (access.hasPushPermission === false) throw new Error('仓库没有写入权限，请检查令牌权限。');
          }
          const result = await runGithubSync(context, client, {
            mode,
            onProgress: (payload) => {
              // Terminal events also reach windows that opened after the original invocation.
              if (payload.phase === 'done') return;
              runtimeState = { ...runtimeState, progress: payload };
              emitSyncProgress(event?.sender, payload);
            },
          });
          terminal = { phase: 'done', result, message: result.message, completed: 1, total: 1 };
          return result;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          terminal = { phase: 'failed', message, completed: 0, total: 0 };
          const library = store.load();
          library.githubSync = {
            ...library.githubSync,
            lastSuccessAtMs: githubSyncView(library.githubSync).lastSuccessAtMs,
            lastSyncWarnings: [],
            lastSyncStatus: 'error',
            lastSyncMessage: message,
          };
          await store.save(library);
          throw error;
        } finally {
          const progress = { ...terminal, mode, timestamp: now() };
          runtimeState = { ...runtimeState, running: false, progress };
          activeRunPromise = null;
          emitSyncProgress(event?.sender, progress);
        }
      })();

      return activeRunPromise;
    },
  };
}

module.exports = { createGithubSyncCommands };
