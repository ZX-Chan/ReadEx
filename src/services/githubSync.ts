import { invoke } from '../platform/electron/core';
import { listen } from '../platform/electron/event';

export const GITHUB_SYNC_PROGRESS_EVENT = 'paperquay://github-sync-progress';
export const GITHUB_SYNC_COMPLETED_EVENT = 'readex:github-sync-completed';
export const GITHUB_SYNC_SETTINGS_CHANGED_EVENT = 'readex:github-sync-settings-changed';
export const READER_SETTINGS_SYNCED_EVENT = 'readex:reader-settings-synced';
const LIBRARY_DATA_UPDATED_EVENT = 'paperquay:library-data-updated';
const NOTE_CHANGED_EVENT = 'paperquay:note-changed';

export type GithubSyncMode = 'sync' | 'pull' | 'push';

export interface GithubSyncRuntimeState {
  running: boolean;
  mode: GithubSyncMode | null;
  progress: GithubSyncProgressPayload | null;
  startedAtMs?: number;
}

export interface GithubSyncSettingsView {
  enabled: boolean;
  owner: string;
  repo: string;
  branch: string;
  tokenConfigured: boolean;
  releaseTag: string;
  includePdfs: boolean;
  includeDerived: boolean;
  includeSettings: boolean;
  autoSyncOnStartup: boolean;
  autoSyncIntervalMinutes: number;
  lastSyncedAtMs: number;
  lastSyncStatus: string;
  lastSyncMessage: string;
  lastCommitSha: string;
  updatedAtMs: number;
  runtime?: GithubSyncRuntimeState;
}

export interface GithubSyncSettingsPatch {
  enabled?: boolean;
  owner?: string;
  repo?: string;
  branch?: string;
  token?: string;
  clearToken?: boolean;
  releaseTag?: string;
  includePdfs?: boolean;
  includeDerived?: boolean;
  includeSettings?: boolean;
  autoSyncOnStartup?: boolean;
  autoSyncIntervalMinutes?: number;
}

export interface GithubSyncTestResult {
  ok: boolean;
  fullName?: string;
  isPrivate?: boolean;
  defaultBranch?: string;
  hasPushPermission?: boolean;
  message: string;
}

export interface GithubSyncProgressPayload {
  phase: string;
  message: string;
  completed: number;
  total: number;
  mode: GithubSyncMode;
  timestamp: number;
}

export interface GithubSyncRunResult {
  ok: boolean;
  mode: GithubSyncMode;
  syncedAtMs: number;
  commitSha: string;
  papersPulled: number;
  papersUpdated: number;
  notesPulled: number;
  notesUpdated: number;
  graphRelationsCount: number;
  pushedFilesCount: number;
  pdfUploaded: number;
  pdfDownloaded: number;
  pdfSkipped: number;
  derivedDownloaded: number;
  settingsPulled?: boolean;
  warnings: string[];
  message: string;
}

export interface GithubSyncLiveState {
  running: boolean;
  mode: GithubSyncMode | null;
  progress: GithubSyncProgressPayload | null;
  lastResult: GithubSyncRunResult | null;
  lastError: string;
}

let liveState: GithubSyncLiveState = {
  running: false,
  mode: null,
  progress: null,
  lastResult: null,
  lastError: '',
};

const listeners = new Set<(state: GithubSyncLiveState) => void>();
let globalProgressBound = false;

function notifyLiveState() {
  const snapshot = { ...liveState };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function notifyWorkspaceDataRefreshed() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(LIBRARY_DATA_UPDATED_EVENT, { detail: { source: 'github-sync' } }),
  );
  window.dispatchEvent(new CustomEvent(NOTE_CHANGED_EVENT));
  window.dispatchEvent(new CustomEvent(READER_SETTINGS_SYNCED_EVENT));
}

function ensureGlobalProgressListener() {
  if (globalProgressBound || typeof window === 'undefined') return;
  globalProgressBound = true;
  void listen<GithubSyncProgressPayload>(GITHUB_SYNC_PROGRESS_EVENT, (event) => {
    const payload = event.payload;
    if (!payload) return;
    liveState = {
      ...liveState,
      running: payload.phase !== 'done',
      mode: payload.mode || liveState.mode,
      progress: payload,
      lastError: payload.phase === 'start' ? '' : liveState.lastError,
    };
    notifyLiveState();
    if (payload.phase === 'apply-local' || payload.phase === 'done') {
      notifyWorkspaceDataRefreshed();
    }
  }).catch(() => {
    globalProgressBound = false;
  });
}

export function getGithubSyncLiveState(): GithubSyncLiveState {
  return { ...liveState };
}

export function subscribeGithubSyncState(
  listener: (state: GithubSyncLiveState) => void,
): () => void {
  ensureGlobalProgressListener();
  listeners.add(listener);
  listener({ ...liveState });
  return () => {
    listeners.delete(listener);
  };
}

export async function getGithubSyncSettings(): Promise<GithubSyncSettingsView> {
  ensureGlobalProgressListener();
  const view = await invoke<GithubSyncSettingsView>('github_sync_get_settings');
  if (view.runtime) {
    liveState = {
      ...liveState,
      running: Boolean(view.runtime.running),
      mode: view.runtime.running ? (view.runtime.mode || liveState.mode) : null,
      progress: view.runtime.running ? (view.runtime.progress || liveState.progress) : liveState.progress,
    };
    notifyLiveState();
  }
  return view;
}

export async function updateGithubSyncSettings(
  settings: GithubSyncSettingsPatch,
): Promise<GithubSyncSettingsView> {
  const updated = await invoke<GithubSyncSettingsView>('github_sync_update_settings', { settings });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GITHUB_SYNC_SETTINGS_CHANGED_EVENT, { detail: updated }));
  }
  return updated;
}

export async function testGithubSyncConnection(): Promise<GithubSyncTestResult> {
  return invoke<GithubSyncTestResult>('github_sync_test_connection');
}

export async function runGithubSync(mode: GithubSyncMode = 'sync'): Promise<GithubSyncRunResult> {
  ensureGlobalProgressListener();
  liveState = {
    ...liveState,
    running: true,
    mode,
    lastError: '',
    progress: liveState.progress && liveState.running
      ? liveState.progress
      : {
          phase: 'start',
          message: '正在准备同步…',
          completed: 0,
          total: 0,
          mode,
          timestamp: Date.now(),
        },
  };
  notifyLiveState();

  try {
    const result = await invoke<GithubSyncRunResult>('github_sync_run', { mode });
    liveState = {
      ...liveState,
      running: false,
      mode: null,
      lastResult: result,
      lastError: '',
    };
    notifyLiveState();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(GITHUB_SYNC_COMPLETED_EVENT, { detail: result }));
    }
    notifyWorkspaceDataRefreshed();
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    liveState = {
      ...liveState,
      running: false,
      mode: null,
      lastError: message,
    };
    notifyLiveState();
    throw error;
  }
}

export async function listenGithubSyncProgress(
  handler: (payload: GithubSyncProgressPayload) => void,
): Promise<() => void> {
  return listen<GithubSyncProgressPayload>(GITHUB_SYNC_PROGRESS_EVENT, (event) => {
    handler(event.payload);
  });
}
