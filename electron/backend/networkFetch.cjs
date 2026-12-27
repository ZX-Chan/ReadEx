const INITIAL_PROXY_ENV = {
  HTTP_PROXY: process.env.HTTP_PROXY,
  HTTPS_PROXY: process.env.HTTPS_PROXY,
  ALL_PROXY: process.env.ALL_PROXY,
};

function cleanProxyInput(value) {
  return String(value ?? '').trim();
}

function normalizeProxyUrl(rawProxyUrl) {
  const raw = cleanProxyInput(rawProxyUrl);
  if (!raw) return '';
  if (/^:?\d{1,5}$/.test(raw)) {
    const port = Number(raw.replace(/^:/, ''));
    return port >= 1 && port <= 65535 ? `http://127.0.0.1:${port}` : '';
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) && /^[\w.-]+:\d{1,5}$/.test(raw)) {
    return `http://${raw}`;
  }
  return raw;
}

function loadElectronModule(electronOverride) {
  if (electronOverride !== undefined) {
    return electronOverride;
  }
  try {
    return require('electron');
  } catch {
    return null;
  }
}

async function applyAppProxySettings(rawProxyUrl, options = {}) {
  const normalized = normalizeProxyUrl(rawProxyUrl);
  const env = options.env || process.env;
  let defaultSession = options.session;
  if (defaultSession === undefined) {
    const electron = loadElectronModule(options.electron);
    defaultSession = electron?.session?.defaultSession ?? null;
  }

  if (normalized) {
    if (defaultSession && typeof defaultSession.setProxy === 'function') {
      await defaultSession.setProxy({
        proxyRules: normalized,
        proxyBypassRules: 'localhost,127.0.0.1,<local>',
      });
    }
    for (const key of Object.keys(INITIAL_PROXY_ENV)) {
      env[key] = normalized;
    }
    if (!env.NO_PROXY) {
      env.NO_PROXY = 'localhost,127.0.0.1';
    }
  } else {
    if (defaultSession && typeof defaultSession.setProxy === 'function') {
      await defaultSession.setProxy({ mode: 'system' });
    }
    for (const [key, originalValue] of Object.entries(INITIAL_PROXY_ENV)) {
      if (originalValue === undefined) delete env[key];
      else env[key] = originalValue;
    }
  }

  return { ok: true, proxyUrl: normalized };
}

function resolveAppFetch(customFetchImpl, electronOverride) {
  if (typeof customFetchImpl === 'function') {
    return customFetchImpl;
  }
  const electron = loadElectronModule(electronOverride);
  const appReady = !electron?.app || typeof electron.app.isReady !== 'function' || electron.app.isReady();
  if (electron?.net && typeof electron.net.fetch === 'function' && appReady) {
    return (url, init) => electron.net.fetch(url, init);
  }
  return globalThis.fetch;
}

function appFetch(url, init = {}, options = {}) {
  const fetchImpl = resolveAppFetch(options.fetchImpl, options.electron);
  const hasTimeout = Number.isFinite(options.timeoutMs) && options.timeoutMs > 0;
  if (!hasTimeout) {
    return fetchImpl(url, init);
  }
  const timeoutMs = Math.max(1, Math.trunc(options.timeoutMs));
  const controller = new AbortController();
  const timer = setTimeout(() => {
    const err = new Error(`Request timed out after ${Math.max(1, Math.round(timeoutMs / 1000))}s`);
    err.name = 'TimeoutError';
    controller.abort(err);
  }, timeoutMs);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, controller.signal])
    : controller.signal;
  return Promise.resolve()
    .then(() => fetchImpl(url, { ...init, signal }))
    .finally(() => {
      clearTimeout(timer);
    });
}

module.exports = {
  INITIAL_PROXY_ENV,
  appFetch,
  applyAppProxySettings,
  normalizeProxyUrl,
  resolveAppFetch,
};
