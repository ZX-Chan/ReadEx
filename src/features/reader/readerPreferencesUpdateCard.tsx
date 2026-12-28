import { memo, useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Download, ExternalLink, Loader2, RefreshCw, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAppLocale, useLocaleText } from '../../i18n/uiLanguage';
import { desktopErrorMessage } from '../../platform/electron/core';
import {
  cancelAppUpdateDownload, checkAppUpdate, downloadAppUpdate, getAppUpdateStatus, installAppUpdate,
  openAppUpdateReleasePage, setUpdateReminders, useAppUpdateStatus, useUpdateReminders, type AppUpdateStatus,
} from '../../services/appUpdate';
import { hasUnsentBuddyDrafts } from '../../services/pendingWrites';
import { releaseNotes } from '../../services/releaseNotes';
import { getGithubSyncLiveState, subscribeGithubSyncState } from '../../services/githubSync';
import type { ReaderPreferencesLocalizer } from './readerPreferencesTypes';
import './updates.css';

const button = 'pq-button h-8 gap-1.5 whitespace-nowrap px-3 text-pq-base';
const primary = 'pq-button-primary h-8 whitespace-nowrap px-3 text-pq-base';
const busy = (s?: AppUpdateStatus | null) => Boolean(s?.checking || s?.downloading || s?.saving || s?.installing);

function size(bytes: number) {
  if (!bytes) return '';
  return bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
}

const ReleasePreview = memo(function ReleasePreview({ notes }: { notes: string }) {
  const body = releaseNotes(notes, useAppLocale() === 'en-US');
  if (!body) return null;
  return (
    <div className="rx-update-notes" data-wheel-scroll-target tabIndex={0}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
        img: () => null,
        a: ({ href, children }) => href && /^https:\/\//i.test(href)
          ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>,
      }}>{body}</ReactMarkdown>
    </div>
  );
});

function useOperation() {
  const [error, setError] = useState('');
  const act = (operation: () => Promise<unknown>) => {
    setError('');
    void operation().catch(reason => setError(desktopErrorMessage(reason)));
  };
  return { act, error };
}

function UpdateProgress({ status }: { status: AppUpdateStatus }) {
  const progress = status.downloadProgress;
  const pct = Math.round(Math.max(0, Math.min(100, progress?.percent || 0)));
  const l = useLocaleText();
  return (
    <div className="space-y-1.5 text-pq-sm tabular-nums">
      <div className="flex items-center justify-between gap-2">
        <span>{size(progress?.transferred || 0) || l('正在连接…', 'Connecting…')}{progress?.total ? ' / ' + size(progress.total) : ''}</span>
        <span>{progress?.bytesPerSecond ? size(progress.bytesPerSecond) + '/s' : ''}{progress?.total ? '  ' + pct + '%' : ''}</span>
      </div>
      <div role="progressbar" aria-label={l('下载更新', 'Download update')} aria-valuenow={progress?.total ? pct : undefined}
        className="h-1.5 overflow-hidden rounded-full bg-[var(--pq-surface-3)]">
        <div className="h-full bg-[var(--pq-accent)]" style={{ width: pct + '%' }} />
      </div>
    </div>
  );
}

export function UpdateOffer({ status: s, dismiss }: { status: AppUpdateStatus; dismiss?: () => void }) {
  const l = useLocaleText();
  const [sync, setSync] = useState(getGithubSyncLiveState);
  useEffect(() => subscribeGithubSyncState(setSync), []);
  const enabled = useUpdateReminders();
  const { act, error } = useOperation();
  const [confirmVersion, setConfirmVersion] = useState('');
  const warn = s.downloaded && confirmVersion === s.latestVersion;
  const installing = s.saving || s.installing;
  const restart = s.autoUpdateSupported && /\.exe$/i.test(s.assetName);
  const syncMessage = l('同步中，暂时无法安装', 'Sync in progress');
  const problem = error || (s.checkStatus !== 'error' ? s.error : '');
  const install = () => {
    if (restart && !warn && hasUnsentBuddyDrafts()) {
      setConfirmVersion(s.latestVersion);
      return;
    }
    setConfirmVersion('');
    act(() => installAppUpdate(l('保存失败，已暂停安装', 'Could not save changes. Installation paused.'), syncMessage));
  };
  const title = s.downloaded ? l('更新已就绪', 'Update ready')
    : s.downloading ? l('正在下载更新', 'Downloading update')
    : l('发现新版本', 'Update available');

  return (
    <div data-update-prompt={dismiss ? '' : undefined} className={dismiss ? 'space-y-4 p-5' : 'space-y-3 border-t border-[var(--pq-border)] pt-3'}>
      <div className="flex items-start gap-3">
        {dismiss && <span className="rx-update-symbol">{s.downloaded ? <CheckCircle2 size={21} /> : <Download size={21} />}</span>}
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <h3 className={dismiss ? 'w-full text-[16px] font-semibold' : 'font-semibold'}>{title}</h3>
          <span className="inline-flex items-center gap-1.5 text-pq-sm text-[var(--pq-text-muted)]">
            {dismiss && <>ReadEx v{s.currentVersion}<ArrowRight size={13} /></>}
            <span className="font-medium text-[var(--pq-text)]">v{s.latestVersion}</span>
          </span>
        </div>
        {dismiss && <button type="button" className="pq-icon-button -mr-1 -mt-1 h-7 w-7" aria-label={l('关闭', 'Close')}
          disabled={installing} onClick={dismiss}><X size={16} /></button>}
      </div>
      {warn ? <p data-draft-warning role="alert">{l('重启会清除未发送的 Buddy 草稿。', 'Restarting will discard unsent Buddy drafts.')}</p>
        : <ReleasePreview notes={s.releaseNotes || ''} />}
      {s.downloading && <UpdateProgress status={s} />}
      {s.downloaded && sync.running && <div role="status" className="text-pq-sm text-[var(--pq-text-muted)]">{syncMessage}</div>}
      {problem && !busy(s) && <div className="rx-update-error" role="alert">{desktopErrorMessage(problem)}</div>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {dismiss && !s.downloading && !warn && <label className="mr-auto inline-flex items-center gap-1.5 text-pq-sm text-[var(--pq-text-muted)]">
          <input type="checkbox" checked={!enabled} onChange={event => setUpdateReminders(!event.target.checked)} />
          {l('不再自动提示', 'Don’t show again')}
        </label>}
        {warn ? <button type="button" className={button} onClick={() => setConfirmVersion('')}>{l('取消', 'Cancel')}</button>
          : dismiss && <button type="button" className={button} disabled={installing} onClick={dismiss}>
          {s.downloading ? l('后台下载', 'Background') : l('稍后', 'Later')}
        </button>}
        {s.downloading ? <button type="button" className={button} onClick={() => act(cancelAppUpdateDownload)}>
          {l('取消下载', 'Cancel download')}
        </button> : s.downloaded ? (
          <button type="button" className={primary} disabled={busy(s) || sync.running || !s.canInstall}
            onClick={install}>
            {installing && <Loader2 size={14} className="animate-spin" />}
            {s.saving ? l('正在保存…', 'Saving…') : s.installing ? l('正在安装…', 'Installing…')
              : warn ? l('仍然重启', 'Restart anyway') : restart ? l('保存并重启', 'Save and restart') : l('打开安装包', 'Open installer')}
          </button>
        ) : s.canDownload ? (
          <button type="button" className={primary} disabled={busy(s)} onClick={() => act(downloadAppUpdate)}>
            {l('下载更新', 'Download update')}{s.assetSize ? ' · ' + size(s.assetSize) : ''}
          </button>
        ) : dismiss ? (
          <button type="button" className={primary} onClick={() => act(openAppUpdateReleasePage)}>
            {l('查看发布页', 'View release')}<ExternalLink size={13} />
          </button>
        ) : <span className="text-pq-sm text-[var(--pq-text-muted)]">{l('暂无可校验的安装包', 'No verified installer available')}</span>}
      </div>
    </div>
  );
}

export function ReaderPreferencesUpdateCard({ l }: { l: ReaderPreferencesLocalizer }) {
  const status = useAppUpdateStatus();
  const enabled = useUpdateReminders();
  const { act, error } = useOperation();
  const [now, setNow] = useState(Date.now);
  const retryAt = status?.retryAtMs || 0;
  useEffect(() => {
    if (retryAt <= Date.now()) return;
    const timer = window.setTimeout(() => setNow(Date.now()), retryAt - Date.now() + 50);
    return () => window.clearTimeout(timer);
  }, [retryAt]);
  useEffect(() => { act(getAppUpdateStatus); }, []);
  const message = error || (status?.checkStatus === 'error' ? status.error : '');
  const waiting = retryAt > now;
  return (
    <div className="space-y-3 text-pq-base" id="pref-update" data-update-card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex flex-wrap items-center gap-2 font-semibold">
            ReadEx {status?.currentVersion ? 'v' + status.currentVersion : ''}
            {status?.checkStatus === 'up-to-date' && <span className="inline-flex items-center gap-1 text-pq-sm font-normal text-[var(--pq-success)]">
              <CheckCircle2 size={14} />{l('已是最新', 'Up to date')}
            </span>}
          </h3>
          <div className="mt-1 text-pq-sm text-[var(--pq-text-muted)]" role="status">
            {status?.checking ? l('正在检查…', 'Checking…') : status?.lastSuccessfulCheckAtMs
              ? l('上次检查 ', 'Last checked ') + new Date(status.lastSuccessfulCheckAtMs).toLocaleString() : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy(status) || waiting} onClick={() => act(checkAppUpdate)}>
            <RefreshCw size={14} className={status?.checking ? 'animate-spin' : ''} />{l('检查更新', 'Check for updates')}
          </button>
          <button type="button" className={button} onClick={() => act(openAppUpdateReleasePage)}>
            {l('发布页', 'Releases')}<ExternalLink size={13} />
          </button>
        </div>
      </div>
      {message && !busy(status) && <div role="alert" className="rx-update-error">
        {desktopErrorMessage(message)}
        {waiting && ' · ' + new Date(retryAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + l(' 重试', ' retry')}
      </div>}
      <label className="inline-flex items-center gap-2">
        <input id="pref-update-prompts" type="checkbox" checked={enabled} onChange={e => setUpdateReminders(e.target.checked)} />
        {l('发现新版本时弹窗', 'Show a dialog for new versions')}
      </label>
      {status?.hasUpdate && <UpdateOffer status={status} />}
    </div>
  );
}
