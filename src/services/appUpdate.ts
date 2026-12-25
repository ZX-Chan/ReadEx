import { invoke } from '../platform/electron/core';
import { listen } from '../platform/electron/event';

export const APP_UPDATE_PROGRESS_EVENT = 'paperquay://app-update-progress';
export const APP_UPDATE_STATUS_CHANGED_EVENT = 'readex:app-update-status-changed';
const LAST_STARTUP_CHECK_KEY = 'readex-last-update-check-ms-v1';
const STARTUP_CHECK_COOLDOWN_MS = 12 * 60 * 60 * 1000;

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
  checking: boolean;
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

function broadcastUpdateStatus(status: AppUpdateStatus) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_UPDATE_STATUS_CHANGED_EVENT, { detail: status }));
  }
}

export async function getAppUpdateStatus(): Promise<AppUpdateStatus> {
  return invoke<AppUpdateStatus>('app_update_get_status');
}

export async function checkAppUpdate(): Promise<AppUpdateStatus> {
  const status = await invoke<AppUpdateStatus>('app_update_check');
  broadcastUpdateStatus(status);
  return status;
}

export async function downloadAppUpdate(): Promise<AppUpdateStatus> {
  const status = await invoke<AppUpdateStatus>('app_update_download');
  broadcastUpdateStatus(status);
  return status;
}

export async function openAppUpdateReleasePage(): Promise<AppUpdateStatus> {
  return invoke<AppUpdateStatus>('app_update_open_release_page');
}

export async function listenAppUpdateProgress(
  handler: (progress: AppUpdateProgress) => void,
): Promise<() => void> {
  return listen<AppUpdateProgress>(APP_UPDATE_PROGRESS_EVENT, (event) => {
    handler(event.payload);
  });
}

export function shouldRunStartupUpdateCheck(): boolean {
  try {
    const raw = window.localStorage.getItem(LAST_STARTUP_CHECK_KEY);
    const last = raw ? Number(raw) : 0;
    return !Number.isFinite(last) || Date.now() - last >= STARTUP_CHECK_COOLDOWN_MS;
  } catch {
    return true;
  }
}

export function markStartupUpdateChecked(): void {
  try {
    window.localStorage.setItem(LAST_STARTUP_CHECK_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
}
