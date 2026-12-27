import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Cloud,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import clsx from 'clsx';

import {
  getGithubSyncLiveState,
  getGithubSyncSettings,
  runGithubSync,
  subscribeGithubSyncState,
  testGithubSyncConnection,
  updateGithubSyncSettings,
  type GithubSyncMode,
  type GithubSyncProgressPayload,
  type GithubSyncRunResult,
  type GithubSyncSettingsView,
  type GithubSyncTestResult,
} from '../../services/githubSync';
import LibraryConfirmDialog from '../literature/components/LibraryConfirmDialog';
import type { ReaderPreferencesLocalizer } from './readerPreferencesTypes';

interface ReaderPreferencesSyncSectionProps {
  l: ReaderPreferencesLocalizer;
}

function SyncSwitch({
  id,
  checked,
  onChange,
  disabled,
}: {
  id: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="pq-switch disabled:opacity-50 disabled:cursor-not-allowed"
    >
      <span className="pq-switch-thumb" />
    </button>
  );
}

function formatTime(ms: number): string {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return '';
  }
}

export function ReaderPreferencesSyncSection({ l }: ReaderPreferencesSyncSectionProps) {
  const initialLive = getGithubSyncLiveState();
  const [config, setConfig] = useState<GithubSyncSettingsView | null>(null);
  const [repoInput, setRepoInput] = useState('');
  const [branchInput, setBranchInput] = useState('main');
  const [releaseTagInput, setReleaseTagInput] = useState('readex-blobs');
  const [tokenInput, setTokenInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncingMode, setSyncingMode] = useState<GithubSyncMode | null>(initialLive.running ? initialLive.mode : null);
  const [pendingConfirm, setPendingConfirm] = useState<null | 'pull' | 'push' | 'clear-token'>(null);
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [progress, setProgress] = useState<GithubSyncProgressPayload | null>(initialLive.progress);
  const [testResult, setTestResult] = useState<GithubSyncTestResult | null>(null);
  const [runResult, setRunResult] = useState<GithubSyncRunResult | null>(initialLive.lastResult);
  const [errorMessage, setErrorMessage] = useState(initialLive.lastError);
  const formDraftRef = useRef({ dirty: false, repoInput: '', branchInput: 'main', releaseTagInput: 'readex-blobs', tokenInput: '' });

  useEffect(() => {
    let active = true;
    void getGithubSyncSettings()
      .then((loaded) => {
        if (!active) return;
        setConfig(loaded);
        const nextRepo = loaded.owner && loaded.repo ? `${loaded.owner}/${loaded.repo}` : loaded.owner || loaded.repo || '';
        const nextBranch = loaded.branch || 'main';
        const nextTag = loaded.releaseTag || 'readex-blobs';
        setRepoInput(nextRepo);
        setBranchInput(nextBranch);
        setReleaseTagInput(nextTag);
        formDraftRef.current = { dirty: false, repoInput: nextRepo, branchInput: nextBranch, releaseTagInput: nextTag, tokenInput: '' };
      })
      .catch((error) => {
        if (active) setErrorMessage(error instanceof Error ? error.message : String(error));
      });

    const unsubscribe = subscribeGithubSyncState((live) => {
      if (!active) return;
      setSyncingMode(live.running ? (live.mode || 'sync') : null);
      if (live.progress) setProgress(live.progress);
      if (live.lastResult) setRunResult(live.lastResult);
      if (live.lastError) setErrorMessage(live.lastError);
      if (!live.running && live.lastResult) {
        void getGithubSyncSettings().then((latest) => {
          if (active) setConfig(latest);
        }).catch(() => {});
      }
    });

    return () => {
      active = false;
      unsubscribe();
      if (formDraftRef.current.dirty) {
        const draft = formDraftRef.current;
        const trimmedRepo = draft.repoInput.trim().replace(/^git@[^:]+:/i, '');
        let pathPart = trimmedRepo;
        if (/^[a-z]+:\/\//i.test(trimmedRepo)) {
          try {
            pathPart = new URL(trimmedRepo).pathname;
          } catch {
            pathPart = trimmedRepo;
          }
        } else if (/^[^/\s]+\.[a-z]{2,}\//i.test(trimmedRepo)) {
          pathPart = trimmedRepo.replace(/^[^/\s]+\.[a-z]{2,}\//i, '');
        }
        const parts = pathPart.split('/').filter(Boolean);
        const owner = parts.length >= 2 ? parts[0].replace(/^@/, '') : trimmedRepo.replace(/^@/, '');
        const repo = parts.length >= 2 ? parts[1].replace(/\.git$/i, '') : '';
        void updateGithubSyncSettings({
          owner,
          repo,
          branch: draft.branchInput.trim() || 'main',
          releaseTag: draft.releaseTagInput.trim() || 'readex-blobs',
          ...(draft.tokenInput.trim() ? { token: draft.tokenInput.trim() } : {}),
        }).catch(() => {});
      }
    };
  }, []);

  const persistForm = async (overridePatch?: Parameters<typeof updateGithubSyncSettings>[0]) => {
    setSaving(true);
    setErrorMessage('');
    try {
      const trimmedRepo = repoInput.trim().replace(/^git@[^:]+:/i, '');
      let pathPart = trimmedRepo;
      if (/^[a-z]+:\/\//i.test(trimmedRepo)) {
        try {
          pathPart = new URL(trimmedRepo).pathname;
        } catch {
          pathPart = trimmedRepo;
        }
      } else if (/^[^/\s]+\.[a-z]{2,}\//i.test(trimmedRepo)) {
        pathPart = trimmedRepo.replace(/^[^/\s]+\.[a-z]{2,}\//i, '');
      }
      const parts = pathPart.split('/').filter(Boolean);
      const owner = parts.length >= 2 ? parts[0].replace(/^@/, '') : trimmedRepo.replace(/^@/, '');
      const repo = parts.length >= 2 ? parts[1].replace(/\.git$/i, '') : '';

      const updated = await updateGithubSyncSettings({
        owner,
        repo,
        branch: branchInput.trim() || 'main',
        releaseTag: releaseTagInput.trim() || 'readex-blobs',
        ...(tokenInput.trim() ? { token: tokenInput.trim() } : {}),
        ...(overridePatch ?? {}),
      });
      setConfig(updated);
      if (updated.owner && updated.repo) {
        setRepoInput(`${updated.owner}/${updated.repo}`);
      }
      if (tokenInput.trim()) setTokenInput('');
      formDraftRef.current.dirty = false;
      formDraftRef.current.tokenInput = '';
      return updated;
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    setErrorMessage('');
    try {
      await persistForm();
      const result = await testGithubSyncConnection();
      setTestResult(result);
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleClearToken = async () => {
    setTestResult(null);
    await persistForm({ clearToken: true });
  };

  const handleRunSync = async (mode: GithubSyncMode) => {
    setSyncingMode(mode);
    setErrorMessage('');
    setRunResult(null);
    setWarningsExpanded(false);
    setProgress({
      phase: 'start',
      message: l('正在准备同步…', 'Preparing sync…'),
      completed: 0,
      total: 0,
      mode,
      timestamp: Date.now(),
    });
    try {
      const saved = await persistForm();
      if (!saved) return;
      const result = await runGithubSync(mode);
      setRunResult(result);
      const latest = await getGithubSyncSettings();
      setConfig(latest);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : String(error));
      const latest = await getGithubSyncSettings().catch(() => null);
      if (latest) setConfig(latest);
    } finally {
      setSyncingMode(null);
    }
  };

  const isBusy = Boolean(syncingMode || testing || saving);

  return (
    <div className="space-y-5">
      {/* Intro & Architecture Summary */}
      <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3.5">
        <div className="flex items-start gap-2.5">
          <Cloud className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.8} />
          <div className="space-y-1 text-pq-sm leading-5 text-[var(--pq-text-muted)]">
            <div className="text-pq-base font-semibold text-[var(--pq-text)]">
              {l('GitHub 私有仓库多机同步（Git 树 + Release Assets）', 'GitHub Private Repo Sync (Git Tree + Release Assets)')}
            </div>
            <p>
              {l(
                '文献元数据、笔记、批注与知识图谱关系按实体拆分为 JSON 增量同步至私有仓库（零二进制冲突）；PDF 原文按 SHA-256 去重存放至同一仓库的 Release Assets，不占用 Git 仓库体积。API Key 等本地密钥不会上传。',
                'Metadata, notes, annotations, and graph relations sync as per-entity JSON files to your private repo (conflict-free); PDFs are deduplicated by SHA-256 in the same repo’s Release Assets without bloating Git history. Local API keys are never uploaded.',
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Repository & Token Configuration */}
      <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
        <div className="flex items-center justify-between gap-6 py-3">
          <div>
            <label htmlFor="pref-gh-sync-enabled" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('启用 GitHub 云同步', 'Enable GitHub Sync')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('开启后可使用手动同步与自动同步策略', 'Enables manual and automatic multi-device sync')}
            </div>
          </div>
          <SyncSwitch
            id="pref-gh-sync-enabled"
            checked={Boolean(config?.enabled)}
            disabled={isBusy}
            onChange={(next) => void persistForm({ enabled: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-6 py-3">
          <div className="min-w-0">
            <label htmlFor="pref-gh-sync-repo" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('私有仓库（owner/repo）', 'Private Repository (owner/repo)')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('建议新建一个专用 Private 仓库，例如 your-name/readex-sync', 'Use a dedicated private repo, e.g. your-name/readex-sync')}
            </div>
          </div>
          <input
            id="pref-gh-sync-repo"
            type="text"
            value={repoInput}
            onChange={(event) => {
              const v = event.target.value;
              setRepoInput(v);
              formDraftRef.current.repoInput = v;
              formDraftRef.current.dirty = true;
            }}
            onBlur={() => void persistForm()}
            placeholder="owner/readex-sync"
            className="pq-input h-8 w-64 px-2.5 text-pq-base"
          />
        </div>

        <div className="flex items-center justify-between gap-6 py-3">
          <div className="min-w-0">
            <label htmlFor="pref-gh-sync-token" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('Personal Access Token (PAT)', 'Personal Access Token (PAT)')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {config?.tokenConfigured
                ? l('已保存本地令牌（需具备目标仓库 Contents: Read and write 权限）', 'Token saved locally (requires Contents: Read and write)')
                : l('在 GitHub Settings → Fine-grained tokens 创建，授予目标仓库 Contents 读写权限', 'Create a Fine-grained token with Contents: Read and write')}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="relative flex items-center">
              <KeyRound className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--pq-text-faint)]" />
              <input
                id="pref-gh-sync-token"
                type="password"
                value={tokenInput}
                onChange={(event) => {
                  const v = event.target.value;
                  setTokenInput(v);
                  formDraftRef.current.tokenInput = v;
                  formDraftRef.current.dirty = true;
                }}
                onBlur={() => {
                  if (tokenInput.trim()) void persistForm();
                }}
                placeholder={config?.tokenConfigured ? '••••••••••••••••' : 'github_pat_...'}
                className="pq-input h-8 w-56 pl-8 pr-2.5 text-pq-base"
              />
            </div>
            {config?.tokenConfigured ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setPendingConfirm('clear-token')}
                title={l('清除已保存的 Token', 'Clear saved token')}
                className="pq-icon-button h-8 w-8 shrink-0 text-[var(--pq-text-muted)] hover:bg-[var(--pq-error-bg)] hover:text-[var(--pq-error)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        <div className="flex items-center justify-between gap-6 py-3">
          <label htmlFor="pref-gh-sync-branch" className="text-pq-base font-medium text-[var(--pq-text)]">
            {l('分支与 PDF Release 标签', 'Branch & PDF Release Tag')}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="pref-gh-sync-branch"
              type="text"
              value={branchInput}
              onChange={(event) => {
                const v = event.target.value;
                setBranchInput(v);
                formDraftRef.current.branchInput = v;
                formDraftRef.current.dirty = true;
              }}
              onBlur={() => void persistForm()}
              placeholder="main"
              className="pq-input h-8 w-28 px-2.5 text-pq-base"
            />
            <input
              aria-label={l('Release 标签', 'Release Tag')}
              type="text"
              value={releaseTagInput}
              onChange={(event) => {
                const v = event.target.value;
                setReleaseTagInput(v);
                formDraftRef.current.releaseTagInput = v;
                formDraftRef.current.dirty = true;
              }}
              onBlur={() => void persistForm()}
              placeholder="readex-blobs"
              className="pq-input h-8 w-36 px-2.5 text-pq-base"
            />
          </div>
        </div>
      </div>

      {/* Sync Scope & Auto-Sync Options */}
      <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
        <div className="flex items-center justify-between gap-6 py-3">
          <div>
            <label htmlFor="pref-gh-sync-pdfs" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('同步 PDF 原文（Release Assets 去重）', 'Sync PDF Files (Release Assets Deduplicated)')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('关闭后仅同步轻量元数据、笔记、批注与知识图谱', 'When off, only metadata, notes, annotations, and graph sync')}
            </div>
          </div>
          <SyncSwitch
            id="pref-gh-sync-pdfs"
            checked={config?.includePdfs !== false}
            disabled={isBusy}
            onChange={(next) => void persistForm({ includePdfs: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-6 py-3">
          <div>
            <label htmlFor="pref-gh-sync-derived" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('同步翻译与摘要缓存', 'Sync Translation & Summary Caches')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('同步已生成的单篇翻译与 AI 摘要 JSON，避免换机重复消耗模型额度', 'Avoids regenerating translations and AI summaries on other devices')}
            </div>
          </div>
          <SyncSwitch
            id="pref-gh-sync-derived"
            checked={config?.includeDerived !== false}
            disabled={isBusy}
            onChange={(next) => void persistForm({ includeDerived: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-6 py-3">
          <div>
            <label htmlFor="pref-gh-sync-settings" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('同步应用设置', 'Sync App Settings')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('同步外观、阅读偏好、自定义列与 Buddy 提示词；密钥、代理与本地路径不上传', 'Syncs appearance, preferences, custom columns, and Buddy prompts; keys, proxy, and local paths stay local')}
            </div>
          </div>
          <SyncSwitch
            id="pref-gh-sync-settings"
            checked={config?.includeSettings !== false}
            disabled={isBusy}
            onChange={(next) => void persistForm({ includeSettings: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-6 py-3">
          <div>
            <label htmlFor="pref-gh-sync-startup" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('启动 ReadEx 时自动双向同步', 'Auto-Sync on Startup')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('打开软件后在后台静默拉取最新笔记与文献变更', 'Silently pulls remote updates in the background when ReadEx starts')}
            </div>
          </div>
          <SyncSwitch
            id="pref-gh-sync-startup"
            checked={Boolean(config?.autoSyncOnStartup)}
            disabled={isBusy || !config?.enabled}
            onChange={(next) => void persistForm({ autoSyncOnStartup: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-6 py-3">
          <div>
            <label htmlFor="pref-gh-sync-interval" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('后台定时自动同步', 'Periodic Background Sync')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('按设定间隔自动执行增量双向同步', 'Automatically runs incremental two-way sync on an interval')}
            </div>
          </div>
          <select
            id="pref-gh-sync-interval"
            value={config?.autoSyncIntervalMinutes ?? 0}
            disabled={isBusy || !config?.enabled}
            onChange={(event) =>
              void persistForm({ autoSyncIntervalMinutes: Number(event.target.value) || 0 })
            }
            className="pq-input h-8 w-40 px-2.5 text-pq-base"
          >
            <option value={0}>{l('仅手动', 'Manual only')}</option>
            <option value={5}>{l('每 5 分钟', 'Every 5 minutes')}</option>
            <option value={15}>{l('每 15 分钟', 'Every 15 minutes')}</option>
            <option value={30}>{l('每 30 分钟', 'Every 30 minutes')}</option>
            <option value={60}>{l('每 60 分钟', 'Every 60 minutes')}</option>
          </select>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={isBusy || !config?.enabled}
          title={!config?.enabled ? l('请先启用 GitHub 云同步', 'Enable GitHub Sync first') : undefined}
          onClick={() => void handleRunSync('sync')}
          className="inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-button-bg)] px-3.5 text-pq-base font-medium text-[var(--pq-accent-button-text)] transition-colors hover:bg-[var(--pq-accent-button-bg-hover)] disabled:opacity-50"
        >
          {syncingMode === 'sync' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          {l('立即双向同步', 'Sync Now')}
        </button>

        <button
          type="button"
          disabled={isBusy || !config?.enabled}
          title={!config?.enabled ? l('请先启用 GitHub 云同步', 'Enable GitHub Sync first') : undefined}
          onClick={() => setPendingConfirm('pull')}
          className="pq-button inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-3 text-pq-base disabled:opacity-50"
        >
          {syncingMode === 'pull' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ArrowDownToLine className="h-3.5 w-3.5" />
          )}
          {l('仅拉取合并', 'Pull Only')}
        </button>

        <button
          type="button"
          disabled={isBusy || !config?.enabled}
          title={!config?.enabled ? l('请先启用 GitHub 云同步', 'Enable GitHub Sync first') : undefined}
          onClick={() => setPendingConfirm('push')}
          className="pq-button inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-3 text-pq-base disabled:opacity-50"
        >
          {syncingMode === 'push' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ArrowUpFromLine className="h-3.5 w-3.5" />
          )}
          {l('仅推送上传', 'Push Only')}
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleTest()}
          className="pq-button ml-auto inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-3 text-pq-base disabled:opacity-50"
        >
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {l('测试连接', 'Test Connection')}
        </button>
      </div>

      {/* Live Progress */}
      {syncingMode && progress ? (
        <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3">
          <div className="flex items-center justify-between text-pq-sm text-[var(--pq-text)]">
            <span className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--pq-accent)]" />
              {progress.message}
            </span>
            {progress.total > 0 ? (
              <span className="tabular-nums text-[var(--pq-text-muted)]">
                {progress.completed} / {progress.total}
              </span>
            ) : null}
          </div>
          {progress.total > 0 ? (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--pq-surface-3)]">
              <div
                className="h-full rounded-full bg-[var(--pq-accent)] transition-[width]"
                style={{ width: `${Math.min(100, Math.round((progress.completed / progress.total) * 100))}%` }}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Test Connection Result */}
      {testResult ? (
        <div
          className={clsx(
            'flex items-start gap-2 rounded-[var(--pq-radius-md)] border p-3 text-pq-sm',
            testResult.ok
              ? 'border-[var(--pq-border)] bg-[var(--pq-success-bg)] text-[var(--pq-success)]'
              : 'border-[var(--pq-border)] bg-[var(--pq-error-bg)] text-[var(--pq-error)]',
          )}
        >
          {testResult.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{testResult.message}</span>
        </div>
      ) : null}

      {/* Error Banner */}
      {errorMessage ? (
        <div className="flex items-start gap-2 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-error-bg)] p-3 text-pq-sm text-[var(--pq-error)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-all">{errorMessage}</span>
        </div>
      ) : null}

      {/* Last Sync Summary */}
      {(runResult || config?.lastSyncedAtMs) ? (
        <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3 text-pq-sm">
          <div className="flex items-center justify-between gap-2 text-[var(--pq-text)]">
            <span className="font-medium">
              {l('最近同步状态', 'Last Sync Status')}
            </span>
            <span className="text-pq-sm tabular-nums text-[var(--pq-text-muted)]">
              {formatTime(runResult?.syncedAtMs || config?.lastSyncedAtMs || 0)}
              {(runResult?.commitSha || config?.lastCommitSha)
                ? ` · ${(runResult?.commitSha || config?.lastCommitSha || '').slice(0, 7)}`
                : ''}
            </span>
          </div>
          <p className="mt-1 text-[var(--pq-text-muted)]">
            {runResult?.message || config?.lastSyncMessage}
          </p>
          {runResult?.warnings && runResult.warnings.length > 0 ? (
            <div className="mt-2 space-y-1">
              <ul className="list-disc space-y-0.5 pl-4 text-pq-sm text-[var(--pq-warning)]">
                {(warningsExpanded ? runResult.warnings : runResult.warnings.slice(0, 10)).map((warning, idx) => (
                  <li key={idx}>{warning}</li>
                ))}
              </ul>
              {runResult.warnings.length > 10 ? (
                <button
                  type="button"
                  onClick={() => setWarningsExpanded((prev) => !prev)}
                  className="pl-4 text-pq-xs font-medium text-[var(--pq-warning)] underline-offset-2 hover:underline"
                >
                  {warningsExpanded
                    ? l('收起多余警告', 'Collapse warnings')
                    : l(
                        `展开全部警告（还有 ${runResult.warnings.length - 10} 条）`,
                        `Show all warnings (${runResult.warnings.length - 10} more)`,
                      )}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <LibraryConfirmDialog
        open={pendingConfirm !== null}
        title={
          pendingConfirm === 'pull'
            ? l('执行仅拉取合并？', 'Run Pull Only?')
            : pendingConfirm === 'push'
              ? l('执行仅推送上传？', 'Run Push Only?')
              : pendingConfirm === 'clear-token'
                ? l('清除已保存的 GitHub Token？', 'Clear saved GitHub Token?')
                : ''
        }
        description={
          pendingConfirm === 'pull'
            ? l('远端设置可能覆盖本机设置，且远端墓碑记录会删除本机对应数据。建议优先使用双向同步。', 'Remote settings may overwrite local settings, and remote tombstones will delete matching local records. Prefer bidirectional Sync.')
            : pendingConfirm === 'push'
              ? l('跳过拉取直接推送可能覆盖远端的分类、图谱关系、墓碑与设置。建议优先使用双向同步。', 'Pushing without pulling may overwrite remote categories, graph relations, tombstones, and settings. Prefer bidirectional Sync.')
              : pendingConfirm === 'clear-token'
                ? l('清除后同步与连接测试将无法继续，直到重新填写令牌。', 'Sync and connection tests will stop working until you save a new token.')
                : undefined
        }
        confirmLabel={
          pendingConfirm === 'pull'
            ? l('确认拉取', 'Pull Now')
            : pendingConfirm === 'push'
              ? l('确认推送', 'Push Now')
              : l('确认清除', 'Clear Token')
        }
        cancelLabel={l('取消', 'Cancel')}
        danger
        allowDontAskAgain={false}
        onClose={() => setPendingConfirm(null)}
        onConfirm={() => {
          const action = pendingConfirm;
          setPendingConfirm(null);
          if (action === 'pull') void handleRunSync('pull');
          if (action === 'push') void handleRunSync('push');
          if (action === 'clear-token') void handleClearToken();
        }}
      />
    </div>
  );
}
