const { spawn } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const REPO_OWNER = 'ZX-Chan';
const REPO_NAME = 'ReadEx';
const GITHUB_API_HOST = 'api.github.com';
const GITHUB_WEB_HOST = 'github.com';
const UPDATE_PROGRESS_EVENT = 'paperquay://app-update-progress';

function latestReleaseApiUrl() {
  return `https://${GITHUB_API_HOST}/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
}

function defaultReleasesPageUrl() {
  return `https://${GITHUB_WEB_HOST}/${REPO_OWNER}/${REPO_NAME}/releases`;
}

function cleanVersion(value) {
  const text = String(value ?? '').trim().replace(/^app-v/i, '').replace(/^v/i, '');
  const match = text.match(/\d+(?:\.\d+){0,2}(?:[-+][0-9A-Za-z.-]+)?/);
  return match ? match[0] : '';
}

function compareVersionParts(left, right) {
  for (let index = 0; index < 3; index += 1) {
    const delta = (left[index] ?? 0) - (right[index] ?? 0);
    if (delta !== 0) {
      return delta > 0 ? 1 : -1;
    }
  }
  return 0;
}

function compareVersions(leftValue, rightValue) {
  const left = cleanVersion(leftValue);
  const right = cleanVersion(rightValue);
  if (!left || !right) {
    return left === right ? 0 : left ? 1 : -1;
  }
  const [leftCore] = left.split('-');
  const [rightCore] = right.split('-');
  return compareVersionParts(
    leftCore.split('.').map((part) => Number.parseInt(part, 10) || 0),
    rightCore.split('.').map((part) => Number.parseInt(part, 10) || 0),
  );
}

function getAutoUpdateSupport() {
  return {
    supported: false,
    channel: 'disabled',
    reason: 'disabled',
  };
}

function selectPlatformReleaseAsset(assets = [], platform = process.platform, arch = process.arch) {
  const list = Array.isArray(assets)
    ? assets.filter((item) => item && typeof item.name === 'string' && typeof item.browser_download_url === 'string')
    : [];
  if (list.length === 0) return null;

  const lowerName = (item) => item.name.toLowerCase();

  if (platform === 'win32') {
    return (
      list.find((item) => lowerName(item).endsWith('.exe') && !lowerName(item).includes('blockmap')) ||
      list.find((item) => lowerName(item).endsWith('.msi')) ||
      null
    );
  }

  if (platform === 'darwin') {
    const isArm = arch === 'arm64';
    const dmgs = list.filter((item) => lowerName(item).endsWith('.dmg'));
    if (dmgs.length === 0) return null;
    if (isArm) {
      return dmgs.find((item) => /arm64|aarch64|apple/.test(lowerName(item))) || dmgs[0];
    }
    return dmgs.find((item) => /x64|intel|x86_64/.test(lowerName(item))) || dmgs[0];
  }

  if (platform === 'linux') {
    return (
      list.find((item) => lowerName(item).endsWith('.appimage')) ||
      list.find((item) => lowerName(item).endsWith('.deb')) ||
      list.find((item) => lowerName(item).endsWith('.tar.gz')) ||
      null
    );
  }

  return null;
}

function safeDownloadFileName(name) {
  const cleaned = path.basename(String(name || 'ReadEx-Setup.exe')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  return cleaned || 'ReadEx-Setup.exe';
}

function resolveDefaultFetch() {
  try {
    const electron = require('electron');
    if (electron?.net && typeof electron.net.fetch === 'function') {
      return (url, init) => electron.net.fetch(url, init);
    }
  } catch {
    // Fallback to global fetch outside Electron runtime (e.g. unit tests).
  }
  return globalThis.fetch;
}

const PENDING_CLEANUP_FILE = 'pending-update-cleanup.json';

function buildWindowsNsisUpgradeArgs() {
  // Native electron-builder NSIS flags (same as electron-updater):
  // --updated: wait for current app exit & preserve shortcuts
  // /S: silent install into existing HKCU/HKLM InstallLocation (auto-elevates via UAC if per-machine)
  // --force-run: relaunch ReadEx as normal user once installation finishes
  return ['--updated', '/S', '--force-run'];
}

async function launchWindowsNsisInstaller(installerPath, options = {}) {
  const spawnImpl = options.spawnImpl || spawn;
  const electronShell = options.shell || null;
  const args = buildWindowsNsisUpgradeArgs();

  try {
    await new Promise((resolve, reject) => {
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };

      const child = spawnImpl(installerPath, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      });

      const timer = setTimeout(() => finish(null), 4000);

      if (child && typeof child.once === 'function') {
        child.once('spawn', () => {
          try { child.unref?.(); } catch {}
          finish(null);
        });
        child.once('error', (err) => finish(err));
      } else {
        try { child?.unref?.(); } catch {}
        finish(null);
      }
    });
    return { method: 'nsis-direct', args };
  } catch (spawnErr) {
    if (electronShell?.openPath) {
      const openError = await electronShell.openPath(installerPath);
      if (!openError) {
        return { method: 'shell-open', args: [] };
      }
      throw new Error(`启动安装程序失败：${openError}`);
    }
    throw new Error(`启动安装程序失败：${spawnErr instanceof Error ? spawnErr.message : String(spawnErr)}`);
  }
}

function pendingCleanupFilePath(app) {
  try {
    const userData = app?.getPath?.('userData');
    if (userData) return path.join(userData, PENDING_CLEANUP_FILE);
  } catch {
    // ignore
  }
  return '';
}

async function recordPendingInstallerCleanup(app, installerPath, targetVersion) {
  const metaPath = pendingCleanupFilePath(app);
  if (!metaPath || !installerPath) return;
  try {
    await fsp.mkdir(path.dirname(metaPath), { recursive: true });
    await fsp.writeFile(
      metaPath,
      JSON.stringify({ installerPath, targetVersion: cleanVersion(targetVersion), createdAtMs: Date.now() }),
      'utf8',
    );
  } catch {
    // Best-effort cleanup marker
  }
}

async function cleanupPendingInstaller(app) {
  const metaPath = pendingCleanupFilePath(app);
  if (!metaPath) return false;
  try {
    const raw = await fsp.readFile(metaPath, 'utf8');
    const record = JSON.parse(raw);
    const installerPath = String(record?.installerPath || '').trim();
    const targetVersion = cleanVersion(record?.targetVersion || '');
    const createdAtMs = Number(record?.createdAtMs) || 0;
    const currentVersion = cleanVersion(app?.getVersion?.() || '0.0.0');
    const upgraded = targetVersion ? compareVersions(currentVersion, targetVersion) >= 0 : false;
    const expired = createdAtMs > 0 && Date.now() - createdAtMs > 30 * 60 * 1000;

    if (upgraded || expired) {
      if (installerPath) {
        await fsp.rm(installerPath, { force: true }).catch(() => {});
      }
      await fsp.rm(metaPath, { force: true }).catch(() => {});
      return true;
    }
  } catch {
    // No pending cleanup marker or unreadable
  }
  return false;
}

function createUpdateCommands(context) {
  const { app } = context;
  const fetchImpl = context.fetchImpl || resolveDefaultFetch();

  // Clean up previous installer automatically after a successful upgrade
  void cleanupPendingInstaller(app);

  const getShell = () => {
    if (context.shell) return context.shell;
    try {
      return require('electron').shell;
    } catch {
      return null;
    }
  };

  let state = {
    currentVersion: cleanVersion(app?.getVersion?.() || '0.0.0'),
    latestVersion: '',
    hasUpdate: false,
    checkStatus: 'idle',
    releaseUrl: defaultReleasesPageUrl(),
    releaseName: '',
    releaseNotes: '',
    publishedAt: '',
    assetName: '',
    assetDownloadUrl: '',
    assetSize: 0,
    downloadedPath: '',
    checkedAtMs: 0,
    checking: false,
    downloading: false,
    downloaded: false,
    installing: false,
    downloadProgress: null,
    error: '',
    autoUpdateSupported: false,
    autoUpdateChannel: 'github-releases',
    autoUpdateUnsupportedReason: 'manual-installer',
    canDownload: false,
    canInstall: false,
  };

  function emitProgress(sender, payload) {
    if (!sender || typeof sender.send !== 'function') return;
    sender.send('paperquay:event', UPDATE_PROGRESS_EVENT, payload);
  }

  return {
    app_update_get_status() {
      return { ...state };
    },

    async app_update_check() {
      const currentVersion = cleanVersion(app?.getVersion?.() || state.currentVersion);
      state = {
        ...state,
        currentVersion,
        checkStatus: 'checking',
        checking: true,
        error: '',
      };

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);

      try {
        const response = await fetchImpl(latestReleaseApiUrl(), {
          method: 'GET',
          headers: {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': `ReadEx/${currentVersion}`,
          },
          signal: controller.signal,
        });

        if (!response.ok) {
          if (response.status === 403) {
            throw new Error('GitHub API 请求频率受限 (HTTP 403)，请稍后再试或点击「发布页」手动查看。');
          }
          if (response.status === 404) {
            throw new Error('未在 GitHub 找到已发布的正式版本 (HTTP 404)。');
          }
          throw new Error(`连接 GitHub 检查更新失败 (HTTP ${response.status})。`);
        }

        const data = await response.json();
        const latestVersion = cleanVersion(data?.tag_name || data?.name || '');
        if (!latestVersion) {
          throw new Error('未能解析 GitHub 最新版本号，请点击「发布页」手动确认。');
        }
        const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
        const matchedAsset = selectPlatformReleaseAsset(data?.assets || []);

        state = {
          ...state,
          currentVersion,
          latestVersion,
          hasUpdate,
          checkStatus: hasUpdate ? 'update-available' : 'up-to-date',
          releaseUrl: String(data?.html_url || defaultReleasesPageUrl()),
          releaseName: String(data?.name || `ReadEx v${latestVersion}`),
          releaseNotes: String(data?.body || ''),
          publishedAt: String(data?.published_at || ''),
          assetName: matchedAsset?.name || '',
          assetDownloadUrl: matchedAsset?.browser_download_url || '',
          assetSize: Number(matchedAsset?.size) || 0,
          canDownload: Boolean(hasUpdate && matchedAsset?.browser_download_url),
          checkedAtMs: Date.now(),
          checking: false,
          error: '',
        };
        return { ...state };
      } catch (error) {
        const rawMessage = error instanceof Error ? error.message : String(error);
        const isNetworkError = /fetch failed|ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|network/i.test(rawMessage);
        const message = error?.name === 'AbortError'
          ? '连接 GitHub 超时（12 秒），请检查网络或代理设置。'
          : isNetworkError
            ? `无法连接 GitHub（网络异常或代理未生效）：${rawMessage}`
            : rawMessage;
        state = {
          ...state,
          checkStatus: 'error',
          checking: false,
          checkedAtMs: Date.now(),
          error: message,
        };
        return { ...state };
      } finally {
        clearTimeout(timeout);
      }
    },

    async app_update_download(_args, event) {
      if (!state.assetDownloadUrl) {
        throw new Error('未找到适用于当前系统的安装包链接，请前往 Release 页面手动下载。');
      }
      if (state.downloading) {
        return { ...state };
      }

      state = {
        ...state,
        downloading: true,
        downloaded: false,
        error: '',
        downloadProgress: { transferred: 0, total: state.assetSize || 0, percent: 0, bytesPerSecond: 0 },
      };

      const downloadsDir = app?.getPath ? app.getPath('downloads') : require('node:os').tmpdir();
      await fsp.mkdir(downloadsDir, { recursive: true });
      const fileName = safeDownloadFileName(state.assetName);
      const destPath = path.join(downloadsDir, fileName);
      const tmpPath = `${destPath}.part`;

      try {
        let total = state.assetSize || 0;
        let transferred = 0;
        const maxDownloadAttempts = 2;
        let lastDownloadErr = null;

        for (let attempt = 1; attempt <= maxDownloadAttempts; attempt += 1) {
          const controller = new AbortController();
          let stallTimer = setTimeout(() => controller.abort(), 25000);
          const resetStallTimer = () => {
            clearTimeout(stallTimer);
            stallTimer = setTimeout(() => controller.abort(), 25000);
          };

          try {
            const response = await fetchImpl(state.assetDownloadUrl, {
              method: 'GET',
              headers: {
                Accept: 'application/octet-stream',
                'User-Agent': `ReadEx/${state.currentVersion}`,
              },
              redirect: 'follow',
              signal: controller.signal,
            });

            if (!response.ok || !response.body) {
              throw new Error(`下载安装包失败 (HTTP ${response.status})`);
            }

            total = Number(response.headers.get('content-length')) || state.assetSize || 0;
            transferred = 0;
            let lastEmit = 0;
            let speedWindowStart = Date.now();
            let speedWindowBytes = 0;
            let bytesPerSecond = 0;

            const reader = response.body.getReader();
            const fileStream = fs.createWriteStream(tmpPath);

            try {
              while (true) {
                resetStallTimer();
                const { done, value } = await reader.read();
                if (done) break;
                if (value) {
                  transferred += value.byteLength;
                  speedWindowBytes += value.byteLength;
                  if (!fileStream.write(Buffer.from(value))) {
                    await new Promise((resolve) => fileStream.once('drain', resolve));
                  }
                  const nowMs = Date.now();
                  const elapsedMs = nowMs - speedWindowStart;
                  if (elapsedMs >= 500) {
                    bytesPerSecond = Math.round((speedWindowBytes * 1000) / elapsedMs);
                    speedWindowStart = nowMs;
                    speedWindowBytes = 0;
                  }
                  if (nowMs - lastEmit >= 120 || (total > 0 && transferred >= total)) {
                    lastEmit = nowMs;
                    const percent = total > 0 ? Math.min(100, Math.round((transferred / total) * 100)) : 0;
                    state.downloadProgress = { transferred, total, percent, bytesPerSecond };
                    emitProgress(event?.sender, state.downloadProgress);
                  }
                }
              }
              await new Promise((resolve, reject) => {
                fileStream.on('error', reject);
                fileStream.end(resolve);
              });
            } catch (err) {
              fileStream.destroy();
              await fsp.rm(tmpPath, { force: true }).catch(() => {});
              throw err;
            }

            lastDownloadErr = null;
            break;
          } catch (err) {
            lastDownloadErr = err?.name === 'AbortError'
              ? new Error('下载安装包超时卡顿（25 秒无响应），请检查网络或代理后重试。')
              : err;
            if (attempt < maxDownloadAttempts) {
              await new Promise((resolve) => setTimeout(resolve, 1000));
            }
          } finally {
            clearTimeout(stallTimer);
          }
        }

        if (lastDownloadErr) {
          throw lastDownloadErr;
        }

        await fsp.rm(destPath, { force: true }).catch(() => {});
        await fsp.rename(tmpPath, destPath);

        state = {
          ...state,
          downloading: false,
          downloaded: true,
          downloadedPath: destPath,
          canInstall: true,
          downloadProgress: { transferred, total: total || transferred, percent: 100 },
        };
        emitProgress(event?.sender, state.downloadProgress);

        const isWindowsPackagedExe = process.platform === 'win32'
          && Boolean(app?.isPackaged)
          && destPath.toLowerCase().endsWith('.exe');

        if (isWindowsPackagedExe) {
          state = { ...state, installing: true };
          await recordPendingInstallerCleanup(app, destPath, state.latestVersion);
          await launchWindowsNsisInstaller(destPath, { shell: getShell() });
          setTimeout(() => {
            try {
              app.quit();
            } catch {
              // ignore quit error
            }
          }, 350);
        } else {
          const electronShell = getShell();
          if (electronShell?.openPath) {
            const openError = await electronShell.openPath(destPath);
            if (openError) {
              throw new Error(`安装包已下载，但自动打开失败：${openError}`);
            }
          }
        }

        return { ...state };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        state = {
          ...state,
          downloading: false,
          installing: false,
          error: message,
        };
        throw error;
      }
    },

    async app_update_install() {
      if (!state.downloadedPath) {
        throw new Error('安装包尚未下载。');
      }
      const isWindowsPackagedExe = process.platform === 'win32'
        && Boolean(app?.isPackaged)
        && state.downloadedPath.toLowerCase().endsWith('.exe');
      if (isWindowsPackagedExe) {
        state = { ...state, installing: true };
        await recordPendingInstallerCleanup(app, state.downloadedPath, state.latestVersion);
        await launchWindowsNsisInstaller(state.downloadedPath, { shell: getShell() });
        setTimeout(() => {
          try {
            app.quit();
          } catch {
            // ignore quit error
          }
        }, 350);
        return { ...state };
      }
      const electronShell = getShell();
      if (electronShell?.openPath) {
        const openError = await electronShell.openPath(state.downloadedPath);
        if (openError) {
          throw new Error(`打开安装包失败：${openError}`);
        }
      }
      return { ...state };
    },

    async app_update_open_release_page() {
      const electronShell = getShell();
      const targetUrl = state.releaseUrl || defaultReleasesPageUrl();
      if (electronShell?.openExternal) {
        await electronShell.openExternal(targetUrl);
      }
      return { ...state };
    },
  };
}

module.exports = {
  buildWindowsNsisUpgradeArgs,
  cleanVersion,
  cleanupPendingInstaller,
  compareVersions,
  createUpdateCommands,
  getAutoUpdateSupport,
  launchWindowsNsisInstaller,
  recordPendingInstallerCleanup,
  selectPlatformReleaseAsset,
};
