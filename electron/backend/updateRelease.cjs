const path = require('node:path');
const fs = require('node:fs/promises');
const { parseRetryAfterMs } = require('./utils.cjs');

const REPOSITORY = 'ZX-Chan/ReadEx';
const RELEASES = 'https://github.com/' + REPOSITORY + '/releases';
const DAY = 86400_000;

function httpFailure(status, limited, retryAtMs) {
  const message = limited ? 'GitHub 请求频率受限' : 'GitHub 拒绝访问';
  return Object.assign(new Error(message + ' (HTTP ' + status + ')'), { status, limited, retryAtMs });
}

// Only the reason and deadline are persisted. A proxy can return a plain 403
// without any rate limit, and a renderer reload must not reset an actual ban.
function releaseCooldown(app) {
  const root = app?.getPath?.('userData');
  const file = root && path.join(root, 'readex-update-backoff.json');
  let last;
  let loaded = false;
  return {
    async check() {
      if (!loaded && file) {
        loaded = true;
        try {
          const { status, limited, retryAtMs } = JSON.parse(await fs.readFile(file, 'utf8'));
          if ([403, 429].includes(status) && Number.isFinite(retryAtMs) && retryAtMs <= Date.now() + DAY) {
            last = httpFailure(status, limited === true, retryAtMs);
          }
        } catch { /* First launch or no stored cooldown. */ }
      }
      if (last?.retryAtMs > Date.now()) throw last;
      if (last && file) await fs.unlink(file).catch(() => {});
      last = undefined;
    },
    async failed(response) {
      const status = response.status;
      if (status !== 403 && status !== 429) return;
      const header = key => response.headers?.get?.(key);
      const now = Date.now();
      const retry = parseRetryAfterMs(header('retry-after'), now, DAY);
      const exhausted = header('x-ratelimit-remaining') === '0';
      const reset = exhausted ? Number(header('x-ratelimit-reset')) * 1000 : 0;
      let limited = status === 429 || exhausted || retry !== null;
      if (!limited) {
        try { limited = /(?:secondary )?rate limit|abuse detection/i.test((await response.json()).message || ''); }
        catch { /* Non-JSON proxy response. */ }
      }
      const deadline = Math.max(Number.isFinite(reset) ? reset : 0, now + (retry ?? 0));
      const retryAtMs = deadline > now ? Math.min(now + DAY, deadline) : now + (limited ? 3600_000 : 900_000);
      last = httpFailure(status, limited, retryAtMs);
      if (file) await fs.writeFile(file, JSON.stringify({ status, limited, retryAtMs })).catch(() => {});
      throw last;
    },
  };
}

// Only accept the exact Windows artifacts written by release.yml. Build all
// URLs here, never follow an installer URL supplied in the checksum text.
function windowsRelease(text) {
  const assets = [];
  let version;
  for (const line of text.split(/\r?\n/)) {
    const match = /^([\da-f]{64})\s+\*?(ReadEx-(\d+\.\d+\.\d+)-win-x64\.(?:exe|msi))$/i.exec(line.trim());
    if (!match) continue;
    const [, digest, name, v] = match;
    if ((version && version !== v) || assets.some(item => item.name.toLowerCase() === name.toLowerCase())) return null;
    version = v;
    assets.push({ name, digest, browser_download_url: RELEASES + '/download/app-v' + v + '/' + name });
  }
  if (!assets.length) return null;
  return { assets, tag_name: 'app-v' + version, html_url: RELEASES + '/tag/app-v' + version };
}

async function readRelease({ fetchImpl, currentVersion, useWindowsFeed, signal, trusted, compare, cooldown }) {
  await cooldown.check();
  const fetch = (url, accept, abort = signal) => fetchImpl(url, {
    method: 'GET', headers: { Accept: accept, 'User-Agent': 'ReadEx/' + currentVersion },
    signal: abort, cache: 'no-store', redirect: 'follow',
  });
  if (useWindowsFeed) {
    let release;
    try {
      const response = await fetch(RELEASES + '/latest/download/SHA256SUMS.txt', 'text/plain, application/octet-stream');
      await cooldown.failed(response);
      if (response.ok && (!response.url || trusted(response.url))) {
        release = windowsRelease(await response.text());
      }
    } catch (error) {
      if (error.retryAtMs || signal.aborted) throw error;
    }
    if (release) {
      if (compare(release.tag_name, currentVersion) > 0) {
        // The tagged template is the source for the release body. A blocked
        // raw host must not prevent detection or delay a verified update.
        const controller = new AbortController();
        const abort = () => controller.abort();
        signal.addEventListener('abort', abort, { once: true });
        const timer = setTimeout(abort, 3000);
        try {
          const notes = await fetch('https://raw.githubusercontent.com/' + REPOSITORY + '/' + release.tag_name +
            '/.github/release-notes.md', 'text/plain', controller.signal);
          if (notes.ok && (!notes.url || new URL(notes.url).hostname === 'raw.githubusercontent.com')) {
            release.body = (await notes.text()).slice(0, 64000).replaceAll('{{VERSION}}', release.tag_name.slice(5));
          }
        } catch { /* Notes are optional. */ }
        finally {
          clearTimeout(timer);
          signal.removeEventListener('abort', abort);
        }
      }
      return release;
    }
  }
  const response = await fetch('https://api.github.com/repos/' + REPOSITORY + '/releases/latest', 'application/vnd.github+json');
  await cooldown.failed(response);
  if (response.status === 404) throw new Error('未找到正式版本 (HTTP 404)');
  if (!response.ok) throw new Error('检查更新失败 (HTTP ' + response.status + ')');
  return response.json();
}

module.exports = { readRelease, releaseCooldown, RELEASES };
