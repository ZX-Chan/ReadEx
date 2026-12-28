const { cleanString, parseRetryAfterMs } = require('./utils.cjs');
const { resolveAppFetch } = require('./networkFetch.cjs');

const GITHUB_API_HOST = 'api.github.com';
const API_VERSION = '2022-11-28';

function defaultApiBase() {
  return `https://${GITHUB_API_HOST}`;
}

function normalizeRepoOwner(value) {
  return cleanString(value).replace(/^@/, '').trim();
}

function normalizeRepoName(value) {
  return cleanString(value).replace(/\.git$/i, '').trim();
}

function normalizeBranch(value) {
  return cleanString(value) || 'main';
}

function normalizeReleaseTag(value) {
  return cleanString(value) || 'readex-blobs';
}

function extractOwnerRepoFromPath(rawValue) {
  const trimmed = cleanString(rawValue).replace(/^git@[^:]+:/i, '');
  if (!trimmed) return null;
  let pathPart = trimmed;
  if (/^[a-z]+:\/\//i.test(trimmed)) {
    try {
      pathPart = new URL(trimmed).pathname;
    } catch {
      pathPart = trimmed;
    }
  } else if (/^[^/\s]+\.[a-z]{2,}\//i.test(trimmed)) {
    pathPart = trimmed.replace(/^[^/\s]+\.[a-z]{2,}\//i, '');
  }
  const parts = pathPart.split('/').filter(Boolean);
  if (parts.length >= 2) {
    return {
      owner: normalizeRepoOwner(parts[0]),
      repo: normalizeRepoName(parts[1]),
    };
  }
  return null;
}

function parseOwnerRepoInput(rawOwner, rawRepo) {
  const ownerInput = cleanString(rawOwner);
  const repoInput = cleanString(rawRepo);
  if (/^https?:$/i.test(ownerInput)) {
    const parsed = extractOwnerRepoFromPath(`${ownerInput}//${repoInput}`);
    if (parsed) return parsed;
  }
  if (ownerInput.includes('/')) {
    const parsed = extractOwnerRepoFromPath(ownerInput);
    if (parsed) return parsed;
  }
  if (repoInput.includes('/')) {
    const parsed = extractOwnerRepoFromPath(repoInput);
    if (parsed) return parsed;
  }
  return {
    owner: normalizeRepoOwner(ownerInput),
    repo: normalizeRepoName(repoInput),
  };
}

function resolveDefaultFetch() {
  return resolveAppFetch();
}

async function runWithConcurrency(items, concurrency, worker) {
  if (!Array.isArray(items) || items.length === 0) return [];
  const limit = Math.max(1, Math.min(concurrency || 1, items.length));
  const results = new Array(items.length);
  let cursor = 0;
  async function next() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: limit }, () => next()));
  return results;
}

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(fetchImpl, url, init = {}, options = {}) {
  const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 25000;
  const maxAttempts = Math.max(1, Number(options.maxAttempts) || 3);
  let lastError = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        ...init,
        signal: controller.signal,
      });
      if (RETRYABLE_HTTP_STATUSES.has(response.status) && attempt < maxAttempts) {
        await response.body?.cancel?.().catch(() => {});
        const retryAfterMs = parseRetryAfterMs(response.headers?.get?.('retry-after'), Date.now(), 10_000);
        const delayMs = retryAfterMs !== null
          ? retryAfterMs
          : Math.min(6000, 450 * Math.pow(2, attempt - 1) + Math.round(Math.random() * 200));
        await sleepMs(delayMs);
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts) break;
      const delayMs = Math.min(6000, 450 * Math.pow(2, attempt - 1) + Math.round(Math.random() * 200));
      await sleepMs(delayMs);
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastError?.name === 'AbortError') {
    throw new Error(`连接 GitHub 超时（${Math.round(timeoutMs / 1000)} 秒），请检查网络或代理设置。`);
  }
  throw lastError || new Error('GitHub 网络请求失败。');
}

class GithubSyncClient {
  constructor(config = {}) {
    const { owner, repo } = parseOwnerRepoInput(config.owner, config.repo);
    this.owner = owner;
    this.repo = repo;
    this.branch = normalizeBranch(config.branch);
    this.token = cleanString(config.token);
    this.releaseTag = normalizeReleaseTag(config.releaseTag);
    this.apiBase = cleanString(config.apiBase) || defaultApiBase();
    this.fetchImpl = config.fetchImpl || resolveDefaultFetch();

    if (!this.owner || !this.repo) {
      throw new Error('GitHub 仓库 owner 和 repo 不能为空。');
    }
    if (!this.token) {
      throw new Error('GitHub Personal Access Token 不能为空。');
    }
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('当前运行环境不支持 fetch。');
    }
  }

  buildHeaders(extra = {}) {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.token}`,
      'X-GitHub-Api-Version': API_VERSION,
      'User-Agent': 'ReadEx-GitHub-Sync',
      ...extra,
    };
  }

  async requestJson(pathname, options = {}) {
    const isAbsolute = /^https?:\/\//i.test(pathname);
    const url = isAbsolute ? pathname : `${this.apiBase}${pathname}`;
    const headers = this.buildHeaders(options.headers || {});
    if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetchWithRetry(
      this.fetchImpl,
      url,
      {
        method: options.method || 'GET',
        headers,
        body: options.body,
      },
      {
        timeoutMs: options.timeoutMs || 25000,
        maxAttempts: options.maxAttempts || 3,
      },
    );

    if (response.status === 204) {
      return { status: 204, data: null };
    }

    const text = await response.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { message: text.slice(0, 300) };
      }
    }

    if (!response.ok) {
      if (options.allowStatuses && options.allowStatuses.includes(response.status)) {
        return { status: response.status, data: parsed };
      }
      const detail = parsed?.message || response.statusText || `HTTP ${response.status}`;
      const hint = response.status === 404
        ? ` [目标: ${this.owner}/${this.repo} @ ${this.branch} | ${pathname}]（请检查仓库名是否为 owner/repo，以及 PAT 是否已勾选该私有仓库并开启 Contents: Read and write 权限）`
        : '';
      const error = new Error(`GitHub API 请求失败 (${response.status}): ${detail}${hint}`);
      error.status = response.status;
      error.payload = parsed;
      throw error;
    }

    return { status: response.status, data: parsed };
  }

  async testConnection() {
    const { data } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`,
    );
    const hasPush = data?.permissions ? Boolean(data.permissions.push || data.permissions.admin) : true;
    return {
      ok: true,
      fullName: data?.full_name || `${this.owner}/${this.repo}`,
      isPrivate: Boolean(data?.private),
      defaultBranch: cleanString(data?.default_branch) || this.branch,
      hasPushPermission: hasPush,
      message: data?.private
        ? `连接成功（私有仓库 ${data.full_name}）`
        : `连接成功（注意：${data?.full_name || `${this.owner}/${this.repo}`} 是公开仓库，建议改为私有仓库）`,
    };
  }

  async getBranchHead() {
    const refPath = `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/ref/heads/${encodeURIComponent(this.branch)}`;
    const { status, data } = await this.requestJson(refPath, {
      allowStatuses: [404, 409],
    });
    if (status === 404 || status === 409) {
      return null;
    }
    const commitSha = cleanString(data?.object?.sha);
    if (!commitSha) throw new Error('远端提交信息不完整，已停止同步。');

    const commitRes = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/commits/${commitSha}`,
    );
    const treeSha = cleanString(commitRes.data?.tree?.sha);
    if (!treeSha) throw new Error('远端文件索引不完整，已停止同步。');
    return { commitSha, treeSha };
  }

  async getTreeMap(treeSha) {
    if (!treeSha) return new Map();
    const { data } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/trees/${treeSha}?recursive=1`,
    );
    const map = new Map();
    if (data?.truncated || !Array.isArray(data?.tree)) {
      throw new Error('远端文件列表不完整，已停止同步以保护未读取的记录。');
    }
    for (const entry of data?.tree ?? []) {
      if (entry.type === 'blob' && entry.path && entry.sha) {
        map.set(entry.path, {
          path: entry.path,
          sha: entry.sha,
          size: Number(entry.size) || 0,
        });
      }
    }
    return map;
  }

  async getBlobText(blobSha) {
    const { data } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/blobs/${blobSha}`,
    );
    if (data?.encoding === 'base64' && typeof data.content === 'string') {
      return Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf8');
    }
    return typeof data?.content === 'string' ? data.content : '';
  }

  async createBlob(contentUtf8) {
    const { data } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/blobs`,
      {
        method: 'POST',
        body: JSON.stringify({
          content: Buffer.from(String(contentUtf8 ?? ''), 'utf8').toString('base64'),
          encoding: 'base64',
        }),
      },
    );
    return cleanString(data?.sha);
  }

  async ensureInitializedBranch() {
    const existing = await this.getBranchHead();
    if (existing) return existing;

    const { data: repoInfo } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}`,
    );
    const defaultBranch = cleanString(repoInfo?.default_branch) || this.branch;

    if (defaultBranch !== this.branch) {
      const defaultRefPath = `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/ref/heads/${encodeURIComponent(defaultBranch)}`;
      const { status, data } = await this.requestJson(defaultRefPath, { allowStatuses: [404, 409] });
      if (status === 200 && data?.object?.sha) {
        await this.requestJson(
          `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/refs`,
          {
            method: 'POST',
            body: JSON.stringify({
              ref: `refs/heads/${this.branch}`,
              sha: data.object.sha,
            }),
          },
        );
        const created = await this.getBranchHead();
        if (created) return created;
      }
    }

    const readmeContent = Buffer.from(
      '# ReadEx Sync Data\n\nManaged automatically by ReadEx GitHub Sync.\n',
      'utf8',
    ).toString('base64');

    await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/contents/README.md`,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: 'chore(readex-sync): initialize sync repository',
          content: readmeContent,
        }),
      },
    );

    let initialized = await this.getBranchHead();
    if (!initialized && defaultBranch !== this.branch) {
      this.branch = defaultBranch;
      initialized = await this.getBranchHead();
    }
    if (!initialized) {
      throw new Error(`初始化分支 ${this.branch} 失败，请确认 Token 具备 Contents 读写权限。`);
    }
    return initialized;
  }

  async commitFiles({ upserts = [], deletes = [], expectedHead, message = 'chore(readex-sync): sync library & notes' }) {
    if (upserts.length === 0 && deletes.length === 0) {
      const head = await this.getBranchHead();
      return {
        committed: false,
        commitSha: head?.commitSha || '',
      };
    }

    // Never attach a diff computed against an older snapshot to a newer parent.
    // A second change after this check is rejected by the non-forced ref update.
    const head = expectedHead === undefined ? await this.ensureInitializedBranch() : await this.getBranchHead();
    if (!head || (expectedHead !== undefined && head.commitSha !== expectedHead)) {
      throw Object.assign(new Error('Remote changed (not a fast forward)'), { status: 422 });
    }
    const createdEntries = await runWithConcurrency(upserts, 8, async (item) => {
      const blobSha = await this.createBlob(item.content);
      return {
        path: item.path,
        mode: '100644',
        type: 'blob',
        sha: blobSha,
      };
    });
    const treeEntries = [...createdEntries];

    for (const deletePath of deletes) {
      treeEntries.push({
        path: deletePath,
        mode: '100644',
        type: 'blob',
        sha: null,
      });
    }

    const { data: newTree } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/trees`,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: head.treeSha,
          tree: treeEntries,
        }),
      },
    );

    const { data: newCommit } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/commits`,
      {
        method: 'POST',
        body: JSON.stringify({
          message,
          tree: newTree.sha,
          parents: [head.commitSha],
        }),
      },
    );

    await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/git/refs/heads/${encodeURIComponent(this.branch)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({
          sha: newCommit.sha,
          force: false,
        }),
      },
    );

    return {
      committed: true,
      commitSha: cleanString(newCommit.sha),
    };
  }

  async ensureBlobRelease() {
    const tagPath = `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/releases/tags/${encodeURIComponent(this.releaseTag)}`;
    const { status, data } = await this.requestJson(tagPath, {
      allowStatuses: [404],
    });
    if (status === 200 && data?.id) {
      return data;
    }

    await this.ensureInitializedBranch();

    const { data: created } = await this.requestJson(
      `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/releases`,
      {
        method: 'POST',
        body: JSON.stringify({
          tag_name: this.releaseTag,
          target_commitish: this.branch,
          name: 'ReadEx Sync Blobs (PDFs)',
          body: 'Managed automatically by ReadEx GitHub Sync for content-deduplicated PDF storage.',
          draft: false,
          prerelease: true,
        }),
      },
    );
    return created;
  }

  async listReleaseAssets(releaseId) {
    const assets = new Map();
    let page = 1;
    while (page <= 20) {
      const { data } = await this.requestJson(
        `/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/releases/${releaseId}/assets?per_page=100&page=${page}`,
      );
      const list = Array.isArray(data) ? data : [];
      for (const asset of list) {
        if (asset?.name && asset?.id) {
          assets.set(asset.name, {
            id: asset.id,
            name: asset.name,
            size: Number(asset.size) || 0,
            url: asset.url,
            browserDownloadUrl: cleanString(asset.browser_download_url),
          });
        }
      }
      if (list.length < 100) break;
      page += 1;
    }
    return assets;
  }

  async uploadReleaseAsset(uploadUrlTemplate, assetName, buffer) {
    const baseUploadUrl = String(uploadUrlTemplate || '').replace(/\{[^}]+\}$/, '');
    if (!baseUploadUrl) {
      throw new Error('GitHub Release upload_url 缺失，无法上传 PDF 附件。');
    }
    const url = `${baseUploadUrl}?name=${encodeURIComponent(assetName)}`;
    const payload = Buffer.isBuffer(buffer)
      ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      : buffer instanceof Uint8Array
        ? buffer
        : new Uint8Array(Buffer.from(buffer));
    const uploadTimeoutMs = Math.max(
      90_000,
      Math.min(600_000, Math.ceil((payload.byteLength / (64 * 1024)) * 1000)),
    );
    const response = await fetchWithRetry(
      this.fetchImpl,
      url,
      {
        method: 'POST',
        headers: this.buildHeaders({
          'Content-Type': 'application/octet-stream',
        }),
        body: payload,
      },
      { timeoutMs: uploadTimeoutMs, maxAttempts: 3 },
    );
    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      if (response.status === 422 && /already_exists/i.test(errText)) {
        return { name: assetName, alreadyExists: true };
      }
      throw new Error(`上传 PDF 资源 ${assetName} 失败 (${response.status}): ${errText.slice(0, 240)}`);
    }
    return response.json();
  }

  async downloadReleaseAsset(assetId, fallbackDownloadUrl = '') {
    const url = `${this.apiBase}/repos/${encodeURIComponent(this.owner)}/${encodeURIComponent(this.repo)}/releases/assets/${assetId}`;
    let response = await fetchWithRetry(
      this.fetchImpl,
      url,
      {
        method: 'GET',
        headers: this.buildHeaders({
          Accept: 'application/octet-stream',
        }),
        redirect: 'manual',
      },
      { timeoutMs: 30000, maxAttempts: 3 },
    );

    const isRedirectStatus = response.status >= 300 && response.status < 400;
    const isOpaqueRedirect = response.status === 0 || response.type === 'opaqueredirect';
    const rawLocation = isRedirectStatus ? response.headers?.get?.('location') : '';

    if (isRedirectStatus && rawLocation) {
      let redirectUrl = rawLocation;
      try {
        redirectUrl = new URL(rawLocation, url).toString();
      } catch {
        // Keep raw location if URL construction fails
      }
      response = await fetchWithRetry(
        this.fetchImpl,
        redirectUrl,
        {
          method: 'GET',
          redirect: 'follow',
        },
        { timeoutMs: 90000, maxAttempts: 3 },
      );
    } else if (isOpaqueRedirect || (isRedirectStatus && !rawLocation)) {
      // Chromium / electron.net.fetch returns opaqueredirect (status 0) for redirect: 'manual'
      // and automatically strips Authorization on cross-origin redirects when redirect: 'follow'.
      response = await fetchWithRetry(
        this.fetchImpl,
        url,
        {
          method: 'GET',
          headers: this.buildHeaders({
            Accept: 'application/octet-stream',
          }),
          redirect: 'follow',
        },
        { timeoutMs: 90000, maxAttempts: 3 },
      );
    }

    if (!response.ok && cleanString(fallbackDownloadUrl)) {
      response = await fetchWithRetry(
        this.fetchImpl,
        cleanString(fallbackDownloadUrl),
        {
          method: 'GET',
          headers: this.buildHeaders({
            Accept: 'application/octet-stream',
          }),
          redirect: 'follow',
        },
        { timeoutMs: 90000, maxAttempts: 2 },
      );
    }

    if (!response.ok) {
      throw new Error(`下载 PDF 资源 #${assetId} 失败 (${response.status})`);
    }
    const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    if (buffer.length === 0) {
      throw new Error(`下载 PDF 资源 #${assetId} 失败：返回内容为空`);
    }
    if ((contentType.includes('text/html') || contentType.includes('application/json')) && buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error(`下载 PDF 资源 #${assetId} 返回了非 PDF 内容 (${contentType})`);
    }
    return buffer;
  }
}

module.exports = {
  GithubSyncClient,
  fetchWithRetry,
  normalizeBranch,
  normalizeReleaseTag,
  normalizeRepoName,
  normalizeRepoOwner,
  parseOwnerRepoInput,
  runWithConcurrency,
};
