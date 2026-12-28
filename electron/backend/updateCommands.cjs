const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const { readRelease, releaseCooldown, RELEASES } = require('./updateRelease.cjs');
const { cleanUpdateCache } = require('./updateCache.cjs');
const GITHUB_WEB_HOST = 'github.com';
const TRUSTED_RELEASE_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);
const UPDATE_PROGRESS_EVENT = 'paperquay://app-update-progress';

function isTrustedReleaseDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' && TRUSTED_RELEASE_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isTrustedReleasePageUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === GITHUB_WEB_HOST;
  } catch {
    return false;
  }
}

function parseSha256Digest(raw) {
  const value = String(raw || '').trim().replace(/^sha256:/i, '').trim();
  return /^[0-9a-f]{64}$/i.test(value) ? value.toLowerCase() : '';
}

function parseSha256SumsText(text, targetAssetName) {
  const target = String(targetAssetName || '').trim();
  if (!target || !text) return '';
  const targetLower = target.toLowerCase();
  let caseInsensitiveMatch = '';

  for (const rawLine of String(text).split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([0-9a-f]{64})\s+\*?(.+?)\s*$/i);
    if (!match) continue;
    const digest = match[1].toLowerCase();
    const listedName = path.basename(match[2].trim());
    if (match[2].trim() === target || listedName === target) {
      return digest;
    }
    if (!caseInsensitiveMatch && (match[2].trim().toLowerCase() === targetLower || listedName.toLowerCase() === targetLower)) {
      caseInsensitiveMatch = digest;
    }
  }

  return caseInsensitiveMatch;
}

function hashFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hasher = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hasher.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hasher.digest('hex')));
  });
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

function getAutoUpdateSupport(app, platform = process.platform) {
  if (platform === 'win32' && Boolean(app?.isPackaged)) {
    return {
      supported: true,
      channel: 'github-releases',
      reason: 'supported',
    };
  }
  if (!app?.isPackaged) {
    return {
      supported: false,
      channel: 'github-releases',
      reason: 'unpackaged',
    };
  }
  return {
    supported: false,
    channel: 'github-releases',
    reason: 'manual-installer',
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

function stagedInstallerPath(app, version, name, digest) {
  const root = app?.getPath?.('userData') || require('node:os').tmpdir();
  return path.join(root, 'readex-updates', version + '-' + digest.slice(0, 16), safeDownloadFileName(name));
}

async function checkStagingFolder(file) {
  const folder = path.dirname(file);
  // A user can move a directory and leave a junction in its place.
  for (const dir of [path.dirname(folder), folder]) {
    const stat = await fsp.lstat(dir);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('更新缓存目录不可用，请检查应用数据目录。');
  }
}

async function recordPendingInstallerCleanup(app, installerPath, targetVersion, sha256) {
  const metaPath = pendingCleanupFilePath(app);
  if (!metaPath || !installerPath || !parseSha256Digest(sha256)) return;
  const name = path.basename(installerPath);
  if (stagedInstallerPath(app, cleanVersion(targetVersion), name, sha256) !== installerPath) return;
  try {
    await fsp.mkdir(path.dirname(metaPath), { recursive: true });
    await fsp.writeFile(
      metaPath,
      JSON.stringify({ name, sha256, targetVersion: cleanVersion(targetVersion) }),
      'utf8',
    );
  } catch {
    // Best-effort cleanup marker
  }
}

async function cleanupPendingInstaller(app, delays = [2000, 6000, 15000]) {
  const metaPath = pendingCleanupFilePath(app);
  const current = cleanVersion(app?.getVersion?.());
  if (!metaPath || !current) return false;
  let marker;
  try {
    marker = JSON.parse(await fsp.readFile(metaPath, 'utf8'));
  } catch { /* A marker is optional, including after interrupted installs. */ }
  const root = path.join(path.dirname(metaPath), 'readex-updates');
  const removed = await cleanUpdateCache(root, current, marker, {
    delays, hashFile: hashFileSha256, checkFolder: checkStagingFolder, compare: compareVersions,
  });
  // Never dereference a legacy absolute Downloads path. Only retire the same
  // marker we found on startup, not one written by a subsequent update.
  const target = cleanVersion(marker?.targetVersion);
  if (target && compareVersions(current, target) >= 0) {
    try {
      const latest = JSON.parse(await fsp.readFile(metaPath, 'utf8'));
      if (JSON.stringify(latest) === JSON.stringify(marker)) await fsp.unlink(metaPath);
    } catch { /* Retry on a future launch. */ }
  }
  return removed;
}

function createUpdateCommands(context) {
  const { app } = context;
  const fetchImpl = context.fetchImpl || resolveDefaultFetch();

  // Clean up previous installer automatically after a successful upgrade
  if (app?.isPackaged !== false) void cleanupPendingInstaller(app).catch(() => {});
  const cooldown = releaseCooldown(app);

  const getShell = () => {
    if (context.shell) return context.shell;
    try {
      return require('electron').shell;
    } catch {
      return null;
    }
  };

  const support = getAutoUpdateSupport(app, context.platform);
  let state = {
    currentVersion: cleanVersion(app?.getVersion?.() || '0.0.0'),
    latestVersion: '',
    hasUpdate: false,
    checkStatus: 'idle',
    retryAtMs: 0,
    releaseUrl: RELEASES,
    releaseName: '',
    releaseNotes: '',
    publishedAt: '',
    assetName: '',
    assetDownloadUrl: '',
    assetSha256: '',
    assetSize: 0,
    downloadedPath: '',
    checkedAtMs: 0,
    lastSuccessfulCheckAtMs: 0,
    checking: false,
    downloading: false,
    downloaded: false,
    installing: false,
    downloadProgress: null,
    error: '',
    autoUpdateSupported: support.supported,
    autoUpdateChannel: support.channel,
    autoUpdateUnsupportedReason: support.reason,
    canDownload: false,
    canInstall: false,
  };

  function emitProgress(sender, payload) {
    if (!sender || sender.isDestroyed?.() || typeof sender.send !== 'function') return;
    sender.send('paperquay:event', UPDATE_PROGRESS_EVENT, payload);
  }

  let active = null;
  function exclusive(kind, run) {
    if (active) {
      if (active.kind === kind) return active.result;
      if (kind === 'check') return Promise.resolve({ ...state });
      return Promise.reject(new Error('更新任务正在进行，请稍后再试。'));
    }
    if (state.installing) return Promise.resolve({ ...state });
    const result = run().finally(() => { active = null; });
    active = { kind, result };
    return result;
  }

  async function checkRelease() {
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
      const data = await readRelease({
        fetchImpl, currentVersion, signal: controller.signal, cooldown,
        useWindowsFeed: support.supported, trusted: isTrustedReleaseDownloadUrl, compare: compareVersions,
      });
      const latestVersion = cleanVersion(data?.tag_name || data?.name || '');
      if (!latestVersion) {
        throw new Error('无法识别版本号');
      }
      const hasUpdate = compareVersions(latestVersion, currentVersion) > 0;
      const releaseAssets = Array.isArray(data?.assets) ? data.assets : [];
      const matchedAsset = selectPlatformReleaseAsset(releaseAssets, context.platform);
      const rawDownloadUrl = matchedAsset?.browser_download_url || '';
      const trustedDownloadUrl = rawDownloadUrl && isTrustedReleaseDownloadUrl(rawDownloadUrl)
        ? rawDownloadUrl
        : '';
      let assetSha256 = matchedAsset ? parseSha256Digest(matchedAsset.digest) : '';
      if (hasUpdate && !assetSha256 && matchedAsset && trustedDownloadUrl) {
        const checksumAsset = releaseAssets.find(
          (item) =>
            item &&
            typeof item.name === 'string' &&
            item.name.toLowerCase() === 'sha256sums.txt' &&
            isTrustedReleaseDownloadUrl(item.browser_download_url),
        );
        if (checksumAsset) {
          try {
            const sumRes = await fetchImpl(checksumAsset.browser_download_url, {
              method: 'GET',
              headers: {
                Accept: 'text/plain',
                'User-Agent': `ReadEx/${currentVersion}`,
              },
              redirect: 'follow',
              signal: controller.signal,
            });
            if (sumRes.ok) {
              const sumText = await sumRes.text();
              assetSha256 = parseSha256SumsText(sumText, matchedAsset.name);
            }
          } catch {
            // Keep assetSha256 empty so download stays safely blocked.
          }
        }
      }
      const safeReleaseUrl = isTrustedReleasePageUrl(data?.html_url)
        ? String(data.html_url)
        : RELEASES;

      const canDownload = Boolean(hasUpdate && trustedDownloadUrl && assetSha256);
      let downloadedPath = '';
      if (canDownload && app?.getPath) {
        const candidate = stagedInstallerPath(app, latestVersion, matchedAsset.name, assetSha256);
        try {
          await checkStagingFolder(candidate);
          const stat = await fsp.lstat(candidate);
          if (stat.isFile() && (!matchedAsset.size || stat.size === Number(matchedAsset.size)) &&
              await hashFileSha256(candidate) === assetSha256) downloadedPath = candidate;
        } catch { /* No complete local copy. */ }
      }
      const checkedAtMs = Date.now();
      state = {
        ...state,
        currentVersion,
        latestVersion,
        hasUpdate,
        checkStatus: hasUpdate ? 'update-available' : 'up-to-date',
        releaseUrl: safeReleaseUrl,
        releaseName: String(data?.name || `ReadEx v${latestVersion}`),
        releaseNotes: String(data?.body || ''),
        publishedAt: String(data?.published_at || ''),
        assetName: matchedAsset?.name || '',
        assetDownloadUrl: trustedDownloadUrl,
        assetSha256,
        assetSize: Number(matchedAsset?.size) || 0,
        canDownload,
        downloadedPath,
        canInstall: Boolean(downloadedPath),
        downloaded: Boolean(downloadedPath),
        downloadProgress: null,
        checkedAtMs,
        lastSuccessfulCheckAtMs: checkedAtMs,
        retryAtMs: 0,
        checking: false,
        error: '',
      };
      return { ...state };
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      const isNetworkError = /fetch failed|ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|network|net::ERR_/i.test(rawMessage);
      const message = error?.name === 'AbortError'
        ? '连接 GitHub 超时'
        : isNetworkError
          ? '无法连接 GitHub'
          : rawMessage;
      state = {
        ...state,
        checkStatus: 'error',
        retryAtMs: error?.retryAtMs || 0,
        checking: false,
        checkedAtMs: Date.now(),
        error: message,
      };
      return { ...state };
    } finally {
      clearTimeout(timeout);
    }
  }

  let transfer;
  async function download(event) {
    if (!state.hasUpdate) throw new Error('没有可下载的新版本。');
    if (state.downloaded && state.downloadedPath) return { ...state };
    if (!state.assetDownloadUrl) {
      throw new Error('未找到适用于当前系统的安装包链接，请前往 Release 页面手动下载。');
    }
    if (!isTrustedReleaseDownloadUrl(state.assetDownloadUrl)) {
      throw new Error('安装包下载域名不受信任，已中止自动下载，请前往 GitHub 发布页手动下载。');
    }
    if (!state.assetSha256) {
      throw new Error('该版本安装包缺少 SHA-256 校验信息，为安全起见已取消自动下载与安装，请前往 GitHub 发布页手动核验下载。');
    }
    const destPath = stagedInstallerPath(app, state.latestVersion, state.assetName, state.assetSha256);
    const tmpPath = destPath + '.part-' + crypto.randomUUID();
    transfer = { cancelled: false, controller: null };
    state = {
      ...state,
      downloading: true,
      downloaded: false,
      error: '',
      downloadProgress: { transferred: 0, total: state.assetSize || 0, percent: 0, bytesPerSecond: 0 },
    };
    try {
      const root = path.dirname(path.dirname(destPath));
      await fsp.mkdir(root, { recursive: true });
      if ((await fsp.lstat(root)).isSymbolicLink()) throw new Error('更新缓存目录不可用，请检查应用数据目录。');
      await fsp.mkdir(path.dirname(destPath), { recursive: true });
      await checkStagingFolder(destPath);
      let total = state.assetSize || 0;
      let transferred = 0;
      const maxDownloadAttempts = 2;
      let lastDownloadErr = null;

      for (let attempt = 1; attempt <= maxDownloadAttempts; attempt += 1) {
        const controller = new AbortController();
        if (transfer.cancelled) throw new Error('cancelled');
        transfer.controller = controller;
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
          const file = await fsp.open(tmpPath, 'w');
          const hasher = crypto.createHash('sha256');
          try {
            while (true) {
              resetStallTimer();
              const { done, value } = await reader.read();
              if (transfer.cancelled) throw new Error('cancelled');
              if (done) break;
              if (value) {
                const chunkBuf = Buffer.from(value);
                hasher.update(chunkBuf);
                transferred += chunkBuf.byteLength;
                speedWindowBytes += chunkBuf.byteLength;
                await file.writeFile(chunkBuf);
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
          } finally {
            await file.close();
            reader.releaseLock();
          }

          if (state.assetSize > 0 && transferred !== state.assetSize) {
            await fsp.rm(tmpPath, { force: true }).catch(() => {});
            throw new Error(`安装包大小校验失败（期望 ${state.assetSize} 字节，实际 ${transferred} 字节），已删除临时文件。`);
          }
          const actualSha256 = hasher.digest('hex');
          if (actualSha256 !== state.assetSha256) {
            await fsp.rm(tmpPath, { force: true }).catch(() => {});
            const hashError = new Error('安装包 SHA-256 校验失败，文件可能已损坏或被篡改，已删除临时文件并中止安装。');
            hashError.nonRetryable = true;
            throw hashError;
          }

          lastDownloadErr = null;
          break;
        } catch (err) {
          if (transfer.cancelled) throw err;
          if (err?.nonRetryable) {
            lastDownloadErr = err;
            break;
          }
          lastDownloadErr = err?.name === 'AbortError'
            ? new Error('下载超时')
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

      if (transfer.cancelled) throw new Error('cancelled');
      transfer = null;
      await checkStagingFolder(destPath);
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
      return { ...state };
    } catch (error) {
      await fsp.rm(tmpPath, { force: true }).catch(() => {});
      if (transfer?.cancelled) {
        state = { ...state, downloading: false, downloadProgress: null, error: '' };
        return { ...state };
      }
      state = {
        ...state, downloading: false, downloadProgress: null,
        error: error instanceof Error ? error.message : String(error),
      };
      throw error;
    } finally {
      transfer = null;
    }
  }

  async function install() {
    if (context.isSyncRunning?.()) throw new Error('正在同步，请在同步结束后再安装。');
    if (!state.hasUpdate || !state.downloaded || !state.downloadedPath || !state.canInstall) {
      throw new Error('安装包尚未下载。');
    }
    if (!state.assetSha256) throw new Error('缺少安装包 SHA-256 校验信息，已中止安装。');
    context.updateInstalling = true;
    state = { ...state, installing: true, error: '' };
    try {
      let actual;
      try {
        await checkStagingFolder(state.downloadedPath);
        const stat = await fsp.lstat(state.downloadedPath);
        if (!stat.isFile()) throw new Error('invalid path');
        actual = await hashFileSha256(state.downloadedPath);
      } catch {
        state = { ...state, downloaded: false, downloadedPath: '', canInstall: false };
        throw new Error('无法读取安装包，请重新下载。');
      }
      if (actual !== state.assetSha256) {
        state = { ...state, downloaded: false, downloadedPath: '', canInstall: false };
        throw new Error('安装包 SHA-256 校验失败，已中止安装。请重新下载。');
      }
      if (support.supported && state.downloadedPath.toLowerCase().endsWith('.exe')) {
        await recordPendingInstallerCleanup(app, state.downloadedPath, state.latestVersion, actual);
        await launchWindowsNsisInstaller(state.downloadedPath, { shell: getShell() });
        setTimeout(() => app.quit(), 350);
      } else {
        const shell = getShell();
        if (!shell?.openPath) throw new Error('当前环境无法打开安装包。');
        if (support.supported) await recordPendingInstallerCleanup(app, state.downloadedPath, state.latestVersion, actual);
        const error = await shell.openPath(state.downloadedPath);
        if (error) throw new Error('打开安装包失败：' + error);
        state = { ...state, installing: false };
      }
      return { ...state };
    } catch (error) {
      state = { ...state, installing: false, error: error instanceof Error ? error.message : String(error) };
      throw error;
    } finally {
      context.updateInstalling = state.installing;
    }
  }

  return {
    app_update_get_status: (options) => {
      // A renderer reload loses the original invoke promise. Let the new
      // renderer observe its completion without starting another transfer.
      if (options?.waitForIdle && active) {
        return active.result.catch(() => undefined).then(() => ({ ...state }));
      }
      return { ...state };
    },
    app_update_check: () => exclusive('check', checkRelease),
    app_update_download: (_args, event) => exclusive('download', () => download(event)),
    app_update_cancel_download: () => {
      if (active?.kind !== 'download' || !transfer) return { ...state };
      transfer.cancelled = true;
      transfer.controller?.abort();
      return active.result;
    },
    app_update_install: () => exclusive('install', install),

    async app_update_open_release_page() {
      const electronShell = getShell();
      const targetUrl = isTrustedReleasePageUrl(state.releaseUrl)
        ? state.releaseUrl
        : RELEASES;
      if (electronShell?.openExternal) {
        await electronShell.openExternal(targetUrl);
      }
      return { ...state };
    },
  };
}

module.exports = {
  TRUSTED_RELEASE_DOWNLOAD_HOSTS,
  buildWindowsNsisUpgradeArgs,
  cleanVersion,
  cleanupPendingInstaller,
  compareVersions,
  createUpdateCommands,
  getAutoUpdateSupport,
  hashFileSha256,
  isTrustedReleaseDownloadUrl,
  isTrustedReleasePageUrl,
  launchWindowsNsisInstaller,
  parseSha256Digest,
  parseSha256SumsText,
  recordPendingInstallerCleanup,
  selectPlatformReleaseAsset,
};
