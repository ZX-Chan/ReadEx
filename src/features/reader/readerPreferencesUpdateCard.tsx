import { useEffect, useState } from 'react';
import { desktopErrorMessage } from '../../platform/electron/core';
import { CheckCircle2, Download, ExternalLink, Loader2, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  checkAppUpdate, downloadAppUpdate, getAppUpdateStatus, installAppUpdate,
  openAppUpdateReleasePage, postponeAppUpdate, useAppUpdateStatus,
} from '../../services/appUpdate';
import { getGithubSyncLiveState, subscribeGithubSyncState } from '../../services/githubSync';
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

const button = 'pq-button inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--pq-radius-sm)] px-3 text-pq-base disabled:opacity-50';
const primary = 'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent-button-bg)] px-3 py-1.5 text-pq-base font-medium text-[var(--pq-accent-button-text)] hover:bg-[var(--pq-accent-button-bg-hover)] disabled:opacity-50';

export function ReaderPreferencesUpdateCard({ l }: ReaderPreferencesUpdateCardProps) {
  const status = useAppUpdateStatus();
  const [sync, setSync] = useState(getGithubSyncLiveState);
  const [error, setError] = useState('');
  useEffect(() => {
    void getAppUpdateStatus().catch(reason => setError(desktopErrorMessage(reason)));
    return subscribeGithubSyncState(setSync);
  }, []);
  const act = (operation: () => Promise<unknown>) => {
    setError('');
    void operation().catch(reason => setError(desktopErrorMessage(reason)));
  };
  const busy = Boolean(status?.checking || status?.downloading || status?.saving || status?.installing);
  const progress = status?.downloadProgress;
  const successAt = status?.lastSuccessfulCheckAtMs;
  const pct = Math.max(0, Math.min(100, progress?.percent || 0));
  const restart = Boolean(status?.autoUpdateSupported && /\.exe$/i.test(status.assetName));
  const syncMessage = l('正在同步，结束后即可安装。', 'Wait for sync to finish before installing.');
  const message = error || status?.error;

  return (
    <div className="space-y-3 text-pq-base" id="pref-update" data-update-card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 font-semibold">
            ReadEx {status?.currentVersion ? 'v' + status.currentVersion : ''}
            {status?.checkStatus === 'up-to-date' && (
              <span className="inline-flex items-center gap-1 text-pq-sm font-normal text-[var(--pq-success)]">
                <CheckCircle2 size={14} />{l('已是最新', 'Up to date')}
              </span>
            )}
          </h3>
          <p className="mt-1 text-pq-sm text-[var(--pq-text-muted)]" role="status">
            {status?.checking ? l('正在检查新版本…', 'Checking for updates…')
              : successAt ? l('上次成功检查 ', 'Last checked ') + new Date(successAt).toLocaleString()
              : status?.checkStatus === 'error' ? l('检查失败，会自动重试', 'Check failed. Retrying automatically.')
              : l('尚未检查更新', 'No successful check yet')}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => act(checkAppUpdate)}>
            <RefreshCw size={14} className={status?.checking ? 'animate-spin' : ''} />
            {l('检查更新', 'Check for updates')}
          </button>
          <button type="button" className={button} onClick={() => act(openAppUpdateReleasePage)}>
            {l('发布页', 'Releases')}<ExternalLink size={13} />
          </button>
        </div>
      </div>
      {message && !busy && (
        <div role="alert" className="flex items-start gap-2 rounded-[var(--pq-radius-sm)] bg-[var(--pq-error-bg)] p-2.5 text-pq-sm text-[var(--pq-error)]">
          <ShieldAlert className="mt-0.5 shrink-0" size={15} />
          <span className="break-words">{desktopErrorMessage(message)}</span>
        </div>
      )}
      {status?.hasUpdate && (
        <div className="space-y-3 rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{l('新版本', 'New release')} v{status.latestVersion}</span>
            {status.downloaded && <span className="inline-flex items-center gap-1 text-pq-sm text-[var(--pq-success)]">
              <CheckCircle2 size={14} />{l('已下载并校验', 'Downloaded and verified')}</span>}
          </div>
          {status.releaseNotes && <p className="max-h-44 select-text overflow-auto whitespace-pre-wrap break-words leading-5 text-[var(--pq-text-muted)]">{status.releaseNotes}</p>}
          {status.downloading && (
            <div className="space-y-1">
              <div className="flex flex-wrap justify-between gap-1 text-pq-sm tabular-nums">
                <span>{formatSize(progress?.transferred || 0)} {progress?.total ? '/ ' + formatSize(progress.total) : ''}</span>
                <span>{progress?.bytesPerSecond ? formatSize(progress.bytesPerSecond) + '/s · ' : ''}{progress?.total ? Math.round(pct) + '%' : ''}</span>
              </div>
              <div role="progressbar" aria-label={l('下载安装包', 'Download installer')} aria-valuenow={progress?.total ? Math.round(pct) : undefined}
                className="h-1.5 overflow-hidden rounded-full bg-[var(--pq-surface-3)]">
                <div className="h-full bg-[var(--pq-accent)]" style={{ width: pct + '%' }} />
              </div>
            </div>
          )}
          {status.downloaded ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={primary} disabled={busy || sync.running || !status.canInstall}
                  onClick={() => act(() => installAppUpdate(
                    l('有更改未保存。请检查笔记或设置后重试，应用会保持打开。', 'Some changes could not be saved. Check notes or settings before retrying.'),
                    syncMessage,
                  ))}>
                  {(status.saving || status.installing) && <Loader2 size={14} className="animate-spin" />}
                  {status.saving ? l('正在保存…', 'Saving…') : status.installing ? l('正在安装…', 'Installing…')
                    : restart ? l('保存并重启', 'Save and restart') : l('打开安装包', 'Open installer')}
                </button>
                {!status.postponed && <button type="button" className={button} disabled={busy} onClick={postponeAppUpdate}>{l('稍后', 'Later')}</button>}
              </div>
              <p role="status" className="text-pq-sm text-[var(--pq-text-muted)]">
                {sync.running ? syncMessage : status.postponed ? l('已保留安装包。本次使用期间不再提醒。', 'Installer retained. Reminders are muted for this session.')
                  : restart ? l('安装前会保存笔记和阅读位置，再次校验安装包后重启。', 'Notes and reading positions will be saved and the installer verified again before restart.')
                  : l('打开前会再次校验本地安装包。', 'The local installer will be verified again before opening.')}
              </p>
            </>
          ) : status.canDownload ? (
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={primary} disabled={busy} onClick={() => act(downloadAppUpdate)}>
                {status.downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                {status.downloading ? l('下载中…', 'Downloading…') : l('下载安装包', 'Download installer') + (status.assetSize ? ' · ' + formatSize(status.assetSize) : '')}
              </button>
              <span className="text-pq-sm text-[var(--pq-text-muted)]">{l('下载后由你决定何时安装。', 'Choose when to install after downloading.')}</span>
            </div>
          ) : <p className="text-pq-sm text-[var(--pq-text-muted)]">{l('没有可自动校验的安装包，请到发布页查看。', 'No verifiable installer found. See the release page.')}</p>}
        </div>
      )}
    </div>
  );
}
