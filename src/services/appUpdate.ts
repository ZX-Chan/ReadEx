import { useSyncExternalStore } from 'react';
import { getGithubSyncLiveState } from './githubSync';
import { flushForInstall } from './pendingWrites';
import { createUpdateSchedule, startupCheckDelay } from './updateSchedule';
import { invoke } from '../platform/electron/core';
import { listen } from '../platform/electron/event';

export const APP_UPDATE_PROGRESS_EVENT = 'paperquay://app-update-progress';
export const APP_UPDATE_STATUS_CHANGED_EVENT = 'readex:app-update-status-changed';
type CheckRecord = { version: string; checkedAt: number; latest: string };
const LAST_CHECK = 'readex-successful-app-check-v2';

export interface AppUpdateProgress {
  transferred: number;
  total: number;
  percent: number;
  bytesPerSecond?: number;
}

export type AppUpdateCheckStatus = 'idle' | 'checking' | 'up-to-date' | 'update-available' | 'error';

export interface AppUpdateStatus {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  checkStatus: AppUpdateCheckStatus;
  releaseUrl: string;
  releaseName: string;
  releaseNotes: string;
  publishedAt: string;
  assetName: string;
  assetDownloadUrl: string;
  assetSize: number;
  downloadedPath: string;
  checkedAtMs: number;
  lastSuccessfulCheckAtMs?: number;
  checking: boolean;
  saving?: boolean;
  offer?: boolean;
  retryAtMs?: number;
  downloading: boolean;
  downloaded: boolean;
  installing: boolean;
  downloadProgress: AppUpdateProgress | null;
  error: string;
  autoUpdateSupported: boolean;
  autoUpdateChannel: string;
  autoUpdateUnsupportedReason: string;
  canDownload: boolean;
  canInstall: boolean;
}

let snapshot: AppUpdateStatus | null = null;
const subscribers = new Set<() => void>();
let active: { kind: 'check' | 'download' | 'install'; result: Promise<AppUpdateStatus> } | null = null;
let initialRead: Promise<AppUpdateStatus> | undefined;
let schedule: ReturnType<typeof createUpdateSchedule> | undefined;

function previousCheck(): CheckRecord | null {
  try {
    const record = JSON.parse(window.localStorage.getItem(LAST_CHECK) || 'null');
    return typeof record?.version === 'string' && typeof record.latest === 'string' &&
      Number.isFinite(record.checkedAt) ? record : null;
  } catch { return null; }
}

function publish(next: AppUpdateStatus) {
  if (!next.lastSuccessfulCheckAtMs && snapshot?.currentVersion === next.currentVersion) {
    next = { ...next, lastSuccessfulCheckAtMs: snapshot.lastSuccessfulCheckAtMs };
  }
  snapshot = next;
  for (const subscriber of subscribers) subscriber();
  window.dispatchEvent(new CustomEvent(APP_UPDATE_STATUS_CHANGED_EVENT, { detail: next }));
  return next;
}

function subscribe(listener: () => void) {
  subscribers.add(listener);
  return () => { subscribers.delete(listener); };
}

export function useAppUpdateStatus() {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export function getAppUpdateStatus() {
  if (snapshot) return Promise.resolve(snapshot);
  if (!initialRead) {
    initialRead = invoke<AppUpdateStatus>('app_update_get_status').then(status => {
      if (snapshot) return snapshot;
      const record = previousCheck();
      if (!status.checking && !status.downloading && record?.version === status.currentVersion && !status.checkedAtMs && record.checkedAt <= Date.now()) {
        return publish({ ...status, lastSuccessfulCheckAtMs: record.checkedAt });
      }
      return publish(status);
    }).finally(() => { initialRead = undefined; });
  }
  return initialRead;
}

function single(kind: NonNullable<typeof active>['kind'], start: () => Promise<AppUpdateStatus>) {
  if (active?.kind === kind) return active.result;
  if (active) return Promise.reject(new Error('An update operation is already running.'));
  const result = start().finally(() => { active = null; });
  active = { kind, result };
  return result;
}

function didCheck(status: AppUpdateStatus) {
  return status.checkStatus === 'update-available' || status.checkStatus === 'up-to-date';
}

export function checkAppUpdate(automatic = false) {
  return single('check', async () => {
    const prior = await getAppUpdateStatus();
    if ((prior.retryAtMs ?? 0) > Date.now()) return prior;
    publish({ ...prior, checking: true, checkStatus: 'checking', error: '', offer: false });
    let next: AppUpdateStatus;
    try {
      next = await invoke<AppUpdateStatus>('app_update_check');
    } catch (reason) {
      next = { ...prior, checking: false, checkStatus: 'error', error: String(reason) };
    }
    const success = didCheck(next);
    const checkedAt = success ? next.checkedAtMs || Date.now() : prior.lastSuccessfulCheckAtMs;
    if (success) {
      try {
        window.localStorage.setItem(LAST_CHECK, JSON.stringify({
          version: next.currentVersion, latest: next.latestVersion, checkedAt,
        }));
      } catch { /* Storage is optional. */ }
    }
    schedule?.result(success, next.retryAtMs);
    return publish({
      ...next, lastSuccessfulCheckAtMs: checkedAt,
      offer: automatic && success && next.hasUpdate,
    });
  });
}

async function failUpdate(prior: AppUpdateStatus, error: unknown): Promise<never> {
  const latest = await invoke<AppUpdateStatus>('app_update_get_status').catch(() => prior);
  publish({ ...latest, saving: false, downloading: false, installing: false,
    error: error instanceof Error ? error.message : String(error) });
  throw error;
}

export function downloadAppUpdate() {
  return single('download', async () => {
    const prior = await getAppUpdateStatus();
    if (prior.downloaded) return prior;
    publish({ ...prior, downloading: true, error: '', downloadProgress: null });
    try {
      return publish(await invoke<AppUpdateStatus>('app_update_download'));
    } catch (error) {
      return failUpdate(prior, error);
    }
  });
}

export async function cancelAppUpdateDownload() {
  if (!snapshot?.downloading) return;
  // Completion is published by the original request, including after reload.
  await invoke('app_update_cancel_download');
}

const PROMPTS = 'readex-update-prompts';
let reminders: boolean | undefined;

function readReminders() {
  if (reminders === undefined) {
    try { reminders = window.localStorage.getItem(PROMPTS) !== 'off'; }
    catch { reminders = true; }
  }
  return reminders;
}

export function useUpdateReminders() {
  return useSyncExternalStore(subscribe, readReminders);
}

export function setUpdateReminders(enabled: boolean) {
  reminders = enabled;
  try { window.localStorage.setItem(PROMPTS, enabled ? 'on' : 'off'); } catch { /* Session only. */ }
  for (const subscriber of subscribers) subscriber();
}

export function installAppUpdate(saveFailed: string, syncing: string) {
  return single('install', async () => {
    const prior = await getAppUpdateStatus();
    publish({ ...prior, error: '', saving: true });
    try {
      if (getGithubSyncLiveState().running) throw new Error(syncing);
      await flushForInstall().catch(() => { throw new Error(saveFailed); });
      if (getGithubSyncLiveState().running) throw new Error(syncing);
      publish({ ...prior, installing: true, error: '' });
      return publish(await invoke<AppUpdateStatus>('app_update_install'));
    } catch (error) {
      return failUpdate(prior, error);
    }
  });
}

export function openAppUpdateReleasePage() {
  return invoke<AppUpdateStatus>('app_update_open_release_page');
}

export function startAppUpdates() {
  const current = createUpdateSchedule({
    arm: (callback, delay) => {
      const timer = window.setTimeout(() => void callback(), delay);
      return () => window.clearTimeout(timer);
    },
    check: async () => {
      if (!navigator.onLine || snapshot?.checking || snapshot?.downloading || snapshot?.installing) return false;
      if (active && active.kind !== 'check') return false;
      return didCheck(await checkAppUpdate(true));
    },
  });
  schedule = current;
  window.addEventListener('online', current.reconnect);
  void getAppUpdateStatus().then(async status => {
    if (schedule !== current) return;
    // Rejoin a main-process task that outlived the previous renderer. Only its
    // progress events are replayed, so the original invoke cannot update us.
    if (!active && (status.checking || status.downloading)) {
      const settled = await invoke<AppUpdateStatus>('app_update_get_status', { waitForIdle: true });
      if (schedule !== current || active) return;
      status = publish({ ...settled, offer: status.checking && didCheck(settled) && settled.hasUpdate });
      current.result(didCheck(status), status.retryAtMs);
      return;
    }
    if (status.checkStatus === 'error') {
      current.result(false, status.retryAtMs);
    } else {
      current.start(startupCheckDelay(Date.now(), status.checkedAtMs));
    }
  }).catch(reason => {
    if (schedule !== current) return;
    if (!active && snapshot && (snapshot.checking || snapshot.downloading)) {
      publish({ ...snapshot, checking: false, downloading: false, checkStatus: 'error', error: String(reason) });
    }
    current.result(false);
  });
  const off = listen<AppUpdateProgress>(APP_UPDATE_PROGRESS_EVENT, event => {
    if (snapshot?.downloading) publish({ ...snapshot, downloadProgress: event.payload });
  }).catch(() => undefined);
  return () => {
    current.dispose();
    if (schedule === current) schedule = undefined;
    window.removeEventListener('online', current.reconnect);
    void off.then(stop => stop?.());
  };
}
