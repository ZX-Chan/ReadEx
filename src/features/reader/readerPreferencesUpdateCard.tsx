import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';

import {
  checkAppUpdate,
  downloadAppUpdate,
  getAppUpdateStatus,
  listenAppUpdateProgress,
  openAppUpdateReleasePage,
  type AppUpdateProgress,
  type AppUpdateStatus,
} from '../../services/appUpdate';
import type { ReaderPreferencesLocalizer } from './readerPreferencesTypes';

interface ReaderPreferencesUpdateCardProps {
  l: ReaderPreferencesLocalizer;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatCheckTime(timestampMs: number): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return '';
  try {
    return new Date(timestampMs).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return '';
  }
}

export function ReaderPreferencesUpdateCard({ l }: ReaderPreferencesUpdateCardProps) {
  const [status, setStatus] = useState<AppUpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<AppUpdateProgress | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void getAppUpdateStatus()
      .then((res) => {
        if (active) {
          setStatus(res);
          if (res.error) setError(res.error);
        }
      })
      .catch(() => {});

    let unlisten: (() => void) | undefined;
    void listenAppUpdateProgress((nextProgress) => {
      if (active) setProgress(nextProgress);
    }).then((dispose) => {
      unlisten = dispose;
    });

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const handleCheck = async () => {
    setChecking(true);
    setError('');
    try {
      const next = await checkAppUpdate();
      setStatus(next);
      if (next.error) setError(next.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setChecking(false);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    setError('');
    setProgress({ transferred: 0, total: status?.assetSize || 0, percent: 0 });
    try {
      const next = await downloadAppUpdate();
      setStatus(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloading(false);
    }
  };

  const handleOpenRelease = () => {
    void openAppUpdateReleasePage();
  };

  const currentVersion = status?.currentVersion || '1.2.3';
  const displayError = error || status?.error || '';
  const checkedTime = formatCheckTime(status?.checkedAtMs || 0);
  const effectiveCheckStatus = checking || status?.checking
    ? 'checking'
    : displayError || status?.checkStatus === 'error'
      ? 'error'
      : status?.hasUpdate && status?.latestVersion
        ? 'update-available'
        : (status?.checkStatus === 'up-to-date' || Boolean(status?.checkedAtMs && status?.latestVersion)) && !displayError
          ? 'up-to-date'
          : 'idle';

  return (
    <div className="rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-pq-base font-semibold text-[var(--pq-text)]">
            <span>{l('软件版本与更新', 'Version & Updates')}</span>
            <span className="rounded-full border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 py-0.5 font-mono text-pq-xs font-normal text-[var(--pq-text-muted)]">
              v{currentVersion}
            </span>
            {effectiveCheckStatus === 'update-available' && status?.latestVersion ? (
              <span className="inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-soft)] px-2 py-0.5 text-pq-xs font-medium text-[var(--pq-accent)]">
                <Sparkles className="h-3 w-3" />
                {l(`发现新版本 v${status.latestVersion}`, `New v${status.latestVersion}`)}
              </span>
            ) : null}
            {effectiveCheckStatus === 'up-to-date' ? (
              <span className="inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-success-bg)] px-2 py-0.5 text-pq-xs font-medium text-[var(--pq-success)]">
                <CheckCircle2 className="h-3 w-3" />
                {l('已是最新', 'Up to date')}
              </span>
            ) : null}
            {effectiveCheckStatus === 'error' ? (
              <span className="inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] px-2 py-0.5 text-pq-xs font-medium text-[var(--pq-error)]">
                <ShieldAlert className="h-3 w-3" />
                {l('检查失败', 'Check failed')}
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 text-pq-sm text-[var(--pq-text-muted)]">
            {effectiveCheckStatus === 'checking'
              ? l('正在连接 GitHub Releases 检查更新…', 'Checking GitHub Releases for updates…')
              : effectiveCheckStatus === 'update-available'
                ? l(
                    `GitHub 最新版本：v${status?.latestVersion || ''}${checkedTime ? ` · 检查于 ${checkedTime}` : ''}，可一键下载安装包。`,
                    `Latest on GitHub: v${status?.latestVersion || ''}${checkedTime ? ` · Checked at ${checkedTime}` : ''}.`,
                  )
                : effectiveCheckStatus === 'up-to-date'
                  ? l(
                      `已确认当前为最新版本（GitHub 最新：v${status?.latestVersion || currentVersion}${checkedTime ? ` · 检查于 ${checkedTime}` : ''}）。`,
                      `Confirmed up to date (GitHub latest: v${status?.latestVersion || currentVersion}${checkedTime ? ` · Checked at ${checkedTime}` : ''}).`,
                    )
                  : effectiveCheckStatus === 'error'
                    ? l(
                        `上次检查失败${checkedTime ? `（${checkedTime}）` : ''}，无法确认是否为最新版本，请查看下方原因或打开发布页确认。`,
                        `Last check failed${checkedTime ? ` (${checkedTime})` : ''}. Unable to verify whether you are up to date.`,
                      )
                    : l('尚未检查更新，点击右侧按钮检查 GitHub Releases。', 'Not checked yet. Click to check GitHub Releases.')}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={checking || downloading}
            onClick={() => void handleCheck()}
            className="pq-button inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-3 text-pq-sm disabled:opacity-50"
          >
            {checking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            {l('检查更新', 'Check for Updates')}
          </button>

          <button
            type="button"
            onClick={handleOpenRelease}
            className="pq-button inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] px-2.5 text-pq-sm"
            title={l('在浏览器打开 GitHub Releases', 'Open GitHub Releases in browser')}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {l('发布页', 'Releases')}
          </button>
        </div>
      </div>

      {status?.hasUpdate ? (
        <div className="mt-3 space-y-2.5 border-t border-[var(--pq-border-subtle)] pt-3">
          {status.releaseNotes ? (
            <div className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-subtle)] bg-[var(--pq-bg-primary)] p-2.5 text-pq-sm leading-5 text-[var(--pq-text-muted)]">
              {status.releaseNotes.trim()}
            </div>
          ) : null}

          {downloading && progress ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-pq-sm text-[var(--pq-text-muted)]">
                <span>
                  {l('正在下载安装包…', 'Downloading installer…')} {status.assetName}
                </span>
                <span className="tabular-nums">
                  {progress.percent}%
                  {progress.total ? ` (${formatSize(progress.transferred)} / ${formatSize(progress.total)})` : ''}
                  {progress.bytesPerSecond && progress.bytesPerSecond > 0 ? ` · ${formatSize(progress.bytesPerSecond)}/s` : ''}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-[var(--pq-surface-3)]">
                <div
                  className="h-full rounded-full bg-[var(--pq-accent)] transition-[width]"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {status.canDownload ? (
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload()}
                className="inline-flex h-8 items-center gap-1.5 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-button-bg)] px-3.5 text-pq-sm font-medium text-[var(--pq-accent-button-text)] transition-colors hover:bg-[var(--pq-accent-button-bg-hover)] disabled:opacity-50"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                {status.installing
                  ? l('正在静默更新并重启…', 'Installing update & restarting…')
                  : status.downloaded
                    ? l('重新打开安装包', 'Open Installer Again')
                    : l(
                        `一键下载并更新${status.assetSize ? ` (${formatSize(status.assetSize)})` : ''}`,
                        `Download & Update${status.assetSize ? ` (${formatSize(status.assetSize)})` : ''}`,
                      )}
              </button>
            ) : null}

            {status.installing ? (
              <span className="inline-flex items-center gap-1 text-pq-sm text-[var(--pq-accent)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {l('即将关闭当前窗口并自动完成覆盖安装后重启', 'Closing app to install silently and relaunch')}
              </span>
            ) : status.downloaded ? (
              <span className="inline-flex items-center gap-1 text-pq-sm text-[var(--pq-success)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {l('已下载并自动打开安装程序（macOS 请拖入 Applications）', 'Downloaded and launched installer')}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}

      {displayError ? (
        <div className="mt-2.5 flex items-start gap-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-error-bg)] p-2.5 text-pq-sm text-[var(--pq-error)]">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div className="min-w-0">
            <span className="font-medium">{l('检查更新失败：', 'Update check failed: ')}</span>
            <span>{displayError}</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
