const TRUSTED_RELEASE_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'api.github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

function isTrustedReleaseDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !parsed.port &&
      TRUSTED_RELEASE_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function resolveAssetRedirect(location, from, apiBase) {
  if (!location) throw new Error('未收到 PDF 下载地址');
  const next = new URL(location, from);
  const base = new URL(apiBase);
  const loopback = base.protocol === 'http:' && base.hostname === '127.0.0.1' &&
    next.protocol === base.protocol && next.hostname === base.hostname && !next.username && !next.password;
  if (!loopback && !isTrustedReleaseDownloadUrl(next.href)) throw new Error('PDF 下载地址不受信任');
  return next.href;
}

// Electron 42 net.fetch rejects a manual redirect before returning a response.
// net.request exposes the Location in an event. End this request there and
// return a single hop so the caller controls the credentials on the next one.
function requestAssetHop(url, { headers, signal }) {
  const { net } = require('electron');
  return new Promise((resolve, reject) => {
    const request = net.request({ url, method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store' });
    let settled = false;
    const finish = (err, result) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      if (err) reject(err);
      else resolve(result);
    };
    const onAbort = () => {
      finish(signal.reason);
      request.abort();
    };
    request.on('error', error => finish(error));
    request.on('redirect', (status, _method, location) => {
      finish(null, { status, ok: false, headers: new Headers({ location }) });
      request.abort();
    });
    request.on('response', response => {
      const status = response.statusCode;
      const result = { status, ok: status === 200, headers: new Headers(response.headers) };
      const chunks = [];
      response.on('error', error => finish(error));
      response.on('aborted', () => finish(new Error('PDF 下载中断')));
      response.on('end', () => finish(null, { ...result, arrayBuffer: () => Buffer.concat(chunks) }));
      response.on('data', chunk => { if (result.ok) chunks.push(chunk); });
    });
    for (const [key, value] of Object.entries(headers)) request.setHeader(key, value);
    signal.addEventListener('abort', onAbort, { once: true });
    request.end();
  });
}

module.exports = { TRUSTED_RELEASE_DOWNLOAD_HOSTS, isTrustedReleaseDownloadUrl, requestAssetHop, resolveAssetRedirect };
