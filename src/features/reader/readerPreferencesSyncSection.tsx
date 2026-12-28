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
import { desktopErrorMessage } from '../../platform/electron/core';

import {
  getGithubSyncLiveState,
  getGithubSyncSettings,
  resolveGithubRemarkConflict,
  runGithubSync,
  subscribeGithubSyncState,
  testGithubSyncConnection,
  updateGithubSyncSettings,
  type GithubSyncMode,
  type GithubSyncSettingsPatch,
  type GithubSyncSettingsView,
  type GithubSyncTestResult,
} from '../../services/githubSync';
import { SyncRemarkReview } from './SyncRemarkReview';
import LibraryConfirmDialog from '../literature/components/LibraryConfirmDialog';
import type { ReaderPreferencesLocalizer } from './readerPreferencesTypes';

interface ReaderPreferencesSyncSectionProps {
  l: ReaderPreferencesLocalizer;
  editor: ReturnType<typeof useSyncEditor>;
}

// Read older saved failures as well as the current run. Never hide a different error.
function commonDownloadFailure(warnings: string[]) {
  if (warnings.length < 2) return null;
  const entries = warnings.map(warning => /^下载 PDF 失败 \((.+)\): (.+)$/.exec(warning));
  const reason = entries[0]?.[2];
  if (!reason || entries.some(entry => entry?.[2] !== reason)) return null;
  return { reason, names: entries.map(entry => entry![1]) };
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

type Draft = { repoInput: string; branchInput: string; releaseTagInput: string; tokenInput: string };
const blank: Draft = { repoInput: '', branchInput: 'main', releaseTagInput: 'readex-blobs', tokenInput: '' };

function draftOf(cfg: GithubSyncSettingsView): Draft {
  return {
    repoInput: [cfg.owner, cfg.repo].filter(Boolean).join('/'),
    branchInput: cfg.branch || blank.branchInput,
    releaseTagInput: cfg.releaseTag || blank.releaseTagInput,
    tokenInput: '',
  };
}

function patchFor(draft: Draft, l: ReaderPreferencesLocalizer): GithubSyncSettingsPatch {
  const input = draft.repoInput.trim();
  const path = input.replace(/^(?:git@github\.com:|(?:https?:\/\/)?(?:www\.)?github\.com\/)/i, '');
  const match = /^@?([a-z0-9-]+)\/([a-z0-9._-]+)\/?$/i.exec(path);
  const owner = match?.[1] ?? '';
  const repo = match?.[2].replace(/\.git$/i, '') ?? '';
  if (input && (!owner || !repo || repo === '.' || repo === '..')) {
    throw new Error(l('请填入 owner/repo 或完整的 GitHub 仓库地址。', 'Enter owner/repo or the GitHub repository URL.'));
  }
  return {
    owner, repo,
    branch: draft.branchInput.trim() || blank.branchInput,
    releaseTag: draft.releaseTagInput.trim() || blank.releaseTagInput,
    ...(draft.tokenInput.trim() ? { token: draft.tokenInput.trim() } : {}),
  };
}

// The settings window owns the draft so switching sections or searching never writes a partial connection.
export function useSyncEditor(visible: boolean, l: ReaderPreferencesLocalizer) {
  const [live, setLive] = useState(getGithubSyncLiveState);
  const [config, setConfig] = useState<GithubSyncSettingsView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftRef = useRef<Draft | null>(null);
  const savingRef = useRef(false);
  const revision = useRef(0);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [warningsExpanded, setWarningsExpanded] = useState(false);
  const [testResult, setTestResult] = useState<GithubSyncTestResult | null>(null);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const refresh = () => {
      const ticket = ++revision.current;
      void getGithubSyncSettings().then(loaded => {
        if (!active || ticket !== revision.current) return;
        setConfig(loaded);
        if (!draftRef.current) setErrorMessage('');
      }).catch(error => {
        if (active && ticket === revision.current) setErrorMessage(desktopErrorMessage(error));
      });
    };
    refresh();
    let { running, conflictRevision } = getGithubSyncLiveState();
    const unsubscribe = subscribeGithubSyncState(next => {
      if (!active) return;
      setLive(next);
      if ((running && !next.running) || conflictRevision !== next.conflictRevision) refresh();
      conflictRevision = next.conflictRevision;
      if (!running && next.running) {
        if (!draftRef.current) setErrorMessage('');
        setWarningsExpanded(false);
      }
      running = next.running;
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [visible]);

  const discard = () => {
    draftRef.current = null;
    setDraft(null);
    setTestResult(null);
    setErrorMessage('');
  };

  const change = (field: keyof Draft, value: string) => {
    if (!config) return;
    const initial = draftOf(config);
    const next = { ...(draftRef.current ?? initial), [field]: value };
    draftRef.current = (Object.keys(initial) as (keyof Draft)[]).some(key => next[key] !== initial[key]) ? next : null;
    setDraft(draftRef.current);
    setTestResult(null);
    setErrorMessage('');
  };

  const persistForm = async (overrides?: GithubSyncSettingsPatch) => {
    if (savingRef.current || !config) return null;
    const toSave = draftRef.current;
    if (!toSave && !overrides) return config;
    savingRef.current = true;
    revision.current++;
    setSaving(true);
    setErrorMessage('');
    try {
      const updated = await updateGithubSyncSettings({ ...(toSave ? patchFor(toSave, l) : {}), ...overrides });
      setConfig(updated);
      if (draftRef.current === toSave) {
        setDraft(null);
        draftRef.current = null;
      }
      return updated;
    } catch (error) {
      setErrorMessage(desktopErrorMessage(error));
      setTestResult(null);
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return {
    live, config, setConfig, draft: draft ?? (config ? draftOf(config) : blank),
    dirty: !!draft, saving, setSaving, testing, setTesting, warningsExpanded, setWarningsExpanded,
    testResult, setTestResult, errorMessage, setErrorMessage, change, discard, persistForm,
  };
}

export function ReaderPreferencesSyncSection({ l, editor }: ReaderPreferencesSyncSectionProps) {
  const {
    live, config, setConfig, draft, dirty, saving, setSaving, testing, setTesting, warningsExpanded,
    setWarningsExpanded, testResult, setTestResult, errorMessage, setErrorMessage, change, discard, persistForm,
  } = editor;
  const [more, setMore] = useState(false);
  const [pendingConfirm, setPendingConfirm] = useState<null | 'pull' | 'push' | 'clear-token' | 'public-push' | 'public-sync'>(null);

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    setErrorMessage('');
    try {
      if (!await persistForm()) return;
      setTestResult(await testGithubSyncConnection());
    } catch (error) {
      setTestResult({ ok: false, message: desktopErrorMessage(error) });
    } finally {
      setTesting(false);
    }
  };

  const handleClearToken = async () => {
    setTestResult(null);
    await persistForm({ clearToken: true });
  };

  const handleRunSync = async (mode: GithubSyncMode, confirmPublic?: string) => {
    setErrorMessage('');
    try {
      const saved = await persistForm();
      if (!saved?.enabled) return;
      if (mode !== 'pull' && testResult?.isPrivate === false && !confirmPublic) {
        setPendingConfirm(mode === 'sync' ? 'public-sync' : 'public-push');
        return;
      }
      setTestResult(null);
      await runGithubSync(mode, { confirmPublic });
    } catch (error) {
      setErrorMessage(desktopErrorMessage(error));
    }
  };

  const { repoInput, tokenInput, branchInput, releaseTagInput } = draft;
  const { progress, plan, lastResult: runResult } = live;
  const syncingMode = live.running ? live.mode || 'sync' : null;
  const isBusy = Boolean(syncingMode || testing || saving || !config);
  const publicConfirmation = pendingConfirm === 'public-sync' || pendingConfirm === 'public-push';
  const target = config ? config.owner + '/' + config.repo : '';
  const warnings = runResult?.warnings || config?.lastSyncWarnings || [];
  const downloadFailure = commonDownloadFailure(warnings);
  const summary = runResult?.message || config?.lastSyncMessage || '';
  const issue = live.issue;
  const error = errorMessage || (!syncingMode && live.lastError) ||
    (!syncingMode && config?.lastSyncStatus === 'error' && config.lastSyncMessage);
  const scheduled = Boolean(config?.autoSyncOnStartup || config?.autoSyncIntervalMinutes);
  const ready = Boolean(config?.enabled && config.owner && config.repo && config.tokenConfigured);
  const next = !config?.enabled ? l('未启用', 'Disabled')
    : !scheduled ? l('仅手动', 'Manual only')
    : !ready ? l('等待配置', 'Setup needed')
    : config?.autoSyncPaused ? l('已暂停', 'Paused')
    : plan.offline ? l('恢复联网后', 'When online')
    : plan.nextAt ? new Date(plan.nextAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : l('下次启动时', 'Next launch');

  return (
    <div data-sync-panel className="space-y-4">
      <div className="space-y-3 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3">
        <div className="flex items-center gap-2">
          <Cloud className="h-4 w-4 shrink-0 text-[var(--pq-accent)]" strokeWidth={1.8} />
          <label className="min-w-0 flex-1 font-semibold" htmlFor="pref-gh-sync-enabled">
            {l('GitHub 云同步', 'GitHub sync')}
            <span className="ml-2 break-all font-normal text-[var(--pq-text-muted)]">{config?.owner && config.repo ? target : ''}</span>
          </label>
          <SyncSwitch
            id="pref-gh-sync-enabled"
            checked={Boolean(config?.enabled)}
            disabled={isBusy}
            onChange={(next) => void persistForm({ enabled: next })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-pq-sm text-[var(--pq-text-muted)]">
          <div>{l('上次成功', 'Last success')} <span className="ml-1 text-[var(--pq-text)]">{formatTime(config?.lastSuccessAtMs || 0) || '—'}</span></div>
          <div>{l('下次自动同步', 'Next auto-sync')} <span className="ml-1 text-[var(--pq-text)]">{next}</span></div>
          {scheduled && config?.enabled && (
            <button type="button" className="text-[var(--pq-accent)] hover:underline disabled:opacity-50" disabled={isBusy}
              onClick={() => void persistForm({ autoSyncPaused: !config.autoSyncPaused })}>
              {config.autoSyncPaused ? l('恢复自动同步', 'Resume auto-sync') : l('暂停自动同步', 'Pause auto-sync')}
            </button>
          )}
        </div>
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
          {issue === 'partial' || issue === 'error' ? l('重试双向同步', 'Retry sync') : l('立即双向同步', 'Sync Now')}
        </button>
        <button
          type="button"
          disabled={isBusy}
          onClick={() => void handleTest()}
          className="pq-button inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-3 text-pq-base disabled:opacity-50"
        >
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
          {l('测试连接', 'Test Connection')}
        </button>
          <button type="button" aria-expanded={more} aria-controls="sync-directions" className="ml-auto min-h-8 text-pq-sm text-[var(--pq-text-muted)] hover:text-[var(--pq-text)]" onClick={() => setMore(!more)}>
            {more ? l('收起', 'Less') : l('更多同步方式', 'More options')}
          </button>
        </div>
        <div id="sync-directions" hidden={!more}>
          <div className="flex flex-wrap items-center gap-2">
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
          {l('云端 → 本机', 'Remote → local')}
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
          {l('本机 → 云端', 'Local → remote')}
        </button>
          </div>
          <p className="mt-2 text-pq-sm text-[var(--pq-text-muted)]">{l('单向上传会跳过拉取，可能覆盖其他设备的改动。', 'A one-way push can overwrite changes from other devices.')}</p>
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
            testResult.ok && testResult.isPrivate !== false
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
      {error ? (
        <div role="alert" tabIndex={-1} data-sync-save-error className="flex items-start gap-2 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-error-bg)] p-3 text-pq-sm text-[var(--pq-error)]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="break-words">{dirty && errorMessage && (
            <strong className="mr-1 font-medium">{l('连接未保存。', 'Connection not saved.')}</strong>
          )}{desktopErrorMessage(error)}</span>
        </div>
      ) : null}
      </div>
      <SyncRemarkReview l={l} items={config?.conflicts} disabled={isBusy}
        repository={JSON.stringify([config?.owner, config?.repo, config?.branch || 'main'])}
        onSave={async (item, text) => {
        setSaving(true);
        try {
          const conflicts = await resolveGithubRemarkConflict(item, text);
          setConfig(current => current && { ...current, conflicts });
        } catch (reason) {
          const latest = await getGithubSyncSettings().catch(() => null);
          if (latest) setConfig(latest);
          throw reason;
        } finally {
          setSaving(false);
        }
      }} />
      {/* Last Sync Summary */}
      {(!syncingMode && !error && (runResult || config?.lastSyncedAtMs)) ? (
        <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3 text-pq-sm">
          <div className="flex items-center justify-between gap-2 text-[var(--pq-text)]">
            <span className="font-medium">
              {issue === 'conflict' ? l('有备注待核对', 'Review remarks')
                : issue === 'partial' ? l('部分未同步', 'Partially synced') : l('同步完成', 'Sync complete')}
            </span>
            <span className="text-pq-sm tabular-nums text-[var(--pq-text-muted)]">
              {formatTime(runResult?.syncedAtMs || config?.lastSyncedAtMs || 0)}
              {(runResult?.commitSha || config?.lastCommitSha)
                ? ` · ${(runResult?.commitSha || config?.lastCommitSha || '').slice(0, 7)}`
                : ''}
            </span>
          </div>
          <p className="mt-1 text-[var(--pq-text-muted)]">
            {warnings.length ? summary.replace(/^(双向同步|拉取|推送)完成：/, '')
              .replace(/。（另有 (\d+) 项未完成，请展开查看并重试）$/, ' · $1 项未完成') : summary}
          </p>
          {downloadFailure ? (
            <details data-sync-download-failures className="mt-2 break-words text-pq-sm text-[var(--pq-warning)]">
              <summary className="cursor-pointer">
                {l(`${warnings.length} 份 PDF 下载失败`, `${warnings.length} PDF downloads failed`)} · {downloadFailure.reason === 'Redirect was cancelled'
                  ? l('下载跳转被取消', 'Redirect cancelled') : downloadFailure.reason}
              </summary>
              <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-auto pl-4 text-[var(--pq-text-muted)]">
                {downloadFailure.names.map((name, idx) => <li key={idx}>{name}</li>)}
              </ul>
            </details>
          ) : warnings.length > 0 ? (
            <div className="mt-2 space-y-1">
              <ul className="max-h-48 list-disc space-y-0.5 overflow-auto break-words pl-4 text-pq-sm text-[var(--pq-warning)]">
                {(warningsExpanded ? warnings : warnings.slice(0, 10)).map((warning, idx) => (
                  <li key={idx}>{warning}</li>
                ))}
              </ul>
              {warnings.length > 10 ? (
                <button
                  type="button"
                  onClick={() => setWarningsExpanded((prev) => !prev)}
                  className="pl-4 text-pq-xs font-medium text-[var(--pq-warning)] underline-offset-2 hover:underline"
                >
                  {warningsExpanded
                    ? l('收起多余警告', 'Collapse warnings')
                    : l(
                        `展开全部警告（还有 ${warnings.length - 10} 条）`,
                        `Show all warnings (${warnings.length - 10} more)`,
                      )}
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div data-sync-connection>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-pq-base font-semibold">{l('连接私有仓库', 'Private repository')}</h3>
          {dirty && <div className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-pq-sm">
            <button type="button" className="text-[var(--pq-text-muted)] hover:underline disabled:opacity-50"
              disabled={saving} onClick={discard}>{l('放弃改动', 'Discard edits')}</button>
            <button type="button" className="text-[var(--pq-accent)] hover:underline disabled:opacity-50"
              disabled={isBusy} onClick={() => void persistForm()}>{l('保存连接', 'Save connection')}</button>
          </div>}
        </div>
        <div className="divide-y divide-[var(--pq-border-subtle)]">
        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <div className="min-w-0">
            <label htmlFor="pref-gh-sync-repo" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('仓库地址', 'Repository')}
            </label>
          </div>
          <input
            id="pref-gh-sync-repo"
            type="text"
            value={repoInput}
            disabled={isBusy}
            onChange={event => change('repoInput', event.target.value)}
            placeholder="owner/repo"
            className="pq-input h-8 max-w-full shrink-0 w-64 px-2.5 text-pq-base"
          />
        </div>

        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <div className="min-w-0">
            <label htmlFor="pref-gh-sync-token" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('Personal Access Token (PAT)', 'Personal Access Token (PAT)')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {config?.tokenConfigured
                ? l('已保存在本机', 'Saved locally')
                : l('需要仓库内容读写权限', 'Requires read and write access to Contents')}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="relative flex items-center">
              <KeyRound className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--pq-text-faint)]" />
              <input
                id="pref-gh-sync-token"
                type="password"
                value={tokenInput}
                disabled={isBusy}
              onChange={event => change('tokenInput', event.target.value)}
              placeholder={config?.tokenConfigured ? '••••••••••••••••' : 'github_pat_...'}
                className="pq-input h-8 max-w-full shrink-0 w-56 pl-8 pr-2.5 text-pq-base"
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

        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <label htmlFor="pref-gh-sync-branch" className="text-pq-base font-medium text-[var(--pq-text)]">
            {l('分支与 PDF Release 标签', 'Branch & PDF Release Tag')}
          </label>
          <div className="flex items-center gap-2">
            <input
              id="pref-gh-sync-branch"
              type="text"
              value={branchInput}
              disabled={isBusy}
              onChange={event => change('branchInput', event.target.value)}
              placeholder="main"
              className="pq-input h-8 max-w-full shrink-0 w-28 px-2.5 text-pq-base"
            />
            <input
              aria-label={l('Release 标签', 'Release Tag')}
              type="text"
              value={releaseTagInput}
              disabled={isBusy}
              onChange={event => change('releaseTagInput', event.target.value)}
              placeholder="readex-blobs"
              className="pq-input h-8 max-w-full shrink-0 w-36 px-2.5 text-pq-base"
            />
          </div>
        </div>
        </div>
      </div>
      <h3 className="text-pq-base font-semibold">{l('自动同步', 'Automatic sync')}</h3>
      <div className="divide-y divide-[var(--pq-border-subtle)] border-y border-[var(--pq-border-subtle)]">

        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <div>
            <label htmlFor="pref-gh-sync-startup" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('启动时双向同步', 'Auto-Sync on Startup')}
            </label>
          </div>
          <SyncSwitch
            id="pref-gh-sync-startup"
            checked={Boolean(config?.autoSyncOnStartup)}
            disabled={isBusy || !config?.enabled}
            onChange={(next) => void persistForm({ autoSyncOnStartup: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <div>
            <label htmlFor="pref-gh-sync-interval" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('定时双向同步', 'Scheduled sync')}
            </label>
          </div>
          <select
            id="pref-gh-sync-interval"
            value={config?.autoSyncIntervalMinutes ?? 0}
            disabled={isBusy || !config?.enabled}
            onChange={(event) =>
              void persistForm({ autoSyncIntervalMinutes: Number(event.target.value) || 0 })
            }
            className="pq-input h-8 max-w-full shrink-0 w-40 px-2.5 text-pq-base"
          >
            <option value={0}>{l('不定时同步', 'No periodic sync')}</option>
            <option value={5}>{l('每 5 分钟', 'Every 5 minutes')}</option>
            <option value={15}>{l('每 15 分钟', 'Every 15 minutes')}</option>
            <option value={30}>{l('每 30 分钟', 'Every 30 minutes')}</option>
            <option value={60}>{l('每 60 分钟', 'Every 60 minutes')}</option>
          </select>
        </div>
      </div>
      <h3 className="text-pq-base font-semibold">{l('同步内容', 'Sync scope')}</h3>
      <p className="text-pq-sm text-[var(--pq-text-muted)]">{l('默认同步题录、笔记、批注和图谱关系。', 'Metadata, notes, annotations and graph links sync by default.')}</p>
      <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <div>
            <label htmlFor="pref-gh-sync-pdfs" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('同步 PDF 原文', 'Sync PDFs')}
            </label>
          </div>
          <SyncSwitch
            id="pref-gh-sync-pdfs"
            checked={config?.includePdfs !== false}
            disabled={isBusy}
            onChange={(next) => void persistForm({ includePdfs: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <div>
            <label htmlFor="pref-gh-sync-derived" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('同步翻译与摘要缓存', 'Sync Translation & Summary Caches')}
            </label>
          </div>
          <SyncSwitch
            id="pref-gh-sync-derived"
            checked={config?.includeDerived !== false}
            disabled={isBusy}
            onChange={(next) => void persistForm({ includeDerived: next })}
          />
        </div>

        <div className="flex items-center justify-between gap-x-4 gap-y-2 py-3 max-md:flex-wrap">
          <div>
            <label htmlFor="pref-gh-sync-settings" className="text-pq-base font-medium text-[var(--pq-text)]">
              {l('同步应用设置', 'Sync App Settings')}
            </label>
            <div className="text-pq-sm text-[var(--pq-text-muted)]">
              {l('同步外观、自定义列与 Buddy 提示词。自动概览和翻译、密钥、代理与路径只保留在本机。', 'Syncs appearance, custom columns and Buddy prompts. Automatic requests, credentials, proxy and local paths stay on this device.')}
            </div>
          </div>
          <SyncSwitch
            id="pref-gh-sync-settings"
            checked={config?.includeSettings !== false}
            disabled={isBusy}
            onChange={(next) => void persistForm({ includeSettings: next })}
          />
        </div>
      </div>

      <LibraryConfirmDialog
        open={pendingConfirm !== null}
        title={publicConfirmation ? l('确认公开上传？', 'Upload publicly?') :
          pendingConfirm === 'pull'
            ? l('执行仅拉取合并？', 'Run Pull Only?')
            : pendingConfirm === 'push'
              ? l('执行仅推送上传？', 'Run Push Only?')
              : pendingConfirm === 'clear-token'
                ? l('清除已保存的 GitHub Token？', 'Clear saved GitHub Token?')
                : ''
        }
        description={publicConfirmation ? l(target + ' 是公开仓库。任何人都能看到本次上传的论文信息、笔记和已选文件。', target + ' is public. Anyone can read the uploaded metadata, notes and selected files.') :
          pendingConfirm === 'pull'
            ? l('云端的设置和删除操作会应用到这台设备。本机更改不会上传。', 'Remote settings may overwrite local settings, and remote tombstones will delete matching local records. Prefer bidirectional Sync.')
            : pendingConfirm === 'push'
              ? l('将跳过云端更改，可能覆盖其他设备编辑的分类、图谱关系、删除记录和设置。', 'Pushing without pulling may overwrite remote categories, graph relations, tombstones, and settings. Prefer bidirectional Sync.')
              : pendingConfirm === 'clear-token'
                ? l('清除后同步与连接测试将无法继续，直到重新填写令牌。', 'Sync and connection tests will stop working until you save a new token.')
                : undefined
        }
        confirmLabel={publicConfirmation ? l('仅本次公开上传', 'Upload publicly once') :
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
          if (publicConfirmation) void handleRunSync(action === 'public-sync' ? 'sync' : 'push', target);
          setPendingConfirm(null);
          if (action === 'pull') void handleRunSync('pull');
          if (action === 'push') void handleRunSync('push');
          if (action === 'clear-token') void handleClearToken();
        }}
      />
    </div>
  );
}
