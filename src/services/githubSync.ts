import { createSyncSchedule, type SyncPlan } from './syncSchedule';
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

export interface GithubRemarkConflict {
  paperId: string;
  revision: string;
  title: string;
  local: string;
  remote: string;
  previous: string[];
  detectedAt: number;
  localAt?: number;
  remoteAt?: number;
}

export interface GithubSyncSettingsView {
  conflicts?: GithubRemarkConflict[];
  enabled: boolean;
  owner: string;
  repo: string;
  branch: string;
  tokenConfigured: boolean;
  releaseTag: string;
  includePdfs: boolean;
  includeDerived: boolean;
  includeSettings: boolean;
  autoSyncPaused?: boolean;
  lastSuccessAtMs?: number;
  lastSyncWarnings?: string[];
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
  autoSyncPaused?: boolean;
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
  result?: GithubSyncRunResult;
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
  conflictCount?: number;
  settingsPulled?: boolean;
  warnings: string[];
  message: string;
}

export interface GithubSyncLiveState {
  plan: SyncPlan;
  conflictRevision?: number;
  issue: 'error' | 'partial' | 'conflict' | null;
  running: boolean;
  mode: GithubSyncMode | null;
  progress: GithubSyncProgressPayload | null;
  lastResult: GithubSyncRunResult | null;
  lastError: string;
}

let liveState: GithubSyncLiveState = {
  issue: null,
  plan: { nextAt: 0, offline: false },
  running: false,
  mode: null,
  progress: null,
  lastResult: null,
  lastError: '',
};

const listeners = new Set<(state: GithubSyncLiveState) => void>();
let globalProgressBound = false;
let activeRun: { mode: GithubSyncMode; result: Promise<GithubSyncRunResult> } | undefined;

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

function finishSync(result: GithubSyncRunResult) {
  liveState = {
    ...liveState,
    running: false,
    mode: null,
    lastResult: result,
    issue: result.conflictCount ? 'conflict' : result.warnings?.length ? 'partial' : null,
    lastError: '',
  };
  notifyLiveState();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GITHUB_SYNC_COMPLETED_EVENT, { detail: result }));
  }
  notifyWorkspaceDataRefreshed();
}

function failSync(message: string) {
  liveState = { ...liveState, running: false, mode: null, lastError: message, lastResult: null, issue: 'error' };
  notifyLiveState();
}

function ensureGlobalProgressListener() {
  if (globalProgressBound || typeof window === 'undefined') return;
  globalProgressBound = true;
  void listen<GithubSyncProgressPayload>(GITHUB_SYNC_PROGRESS_EVENT, (event) => {
    const payload = event.payload;
    if (!payload) return;
    if (payload.phase === 'failed' || (payload.phase === 'done' && payload.result)) {
      // The caller will finish through invoke(). Only observers (including a
      // reloaded renderer) need the terminal broadcast.
      if (!activeRun && (liveState.running || !liveState.progress)) {
        liveState = { ...liveState, progress: payload };
        if (payload.result) finishSync(payload.result);
        else failSync(payload.message);
      }
      return;
    }
    liveState = {
      ...liveState,
      running: Boolean(activeRun) || payload.phase !== 'done',
      mode: payload.mode || liveState.mode,
      progress: payload,
      lastError: payload.phase === 'start' ? '' : liveState.lastError,
    };
    notifyLiveState();
    if (!activeRun && payload.phase === 'done') {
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
  // A read must never publish a second completion to the same subscribers.
  return invoke<GithubSyncSettingsView>('github_sync_get_settings');
}

export function notifyGithubRemarkConflict() {
  liveState = { ...liveState, issue: 'conflict', conflictRevision: (liveState.conflictRevision ?? 0) + 1 };
  notifyLiveState();
}

function issueFor(view: GithubSyncSettingsView): GithubSyncLiveState['issue'] {
  if (view.conflicts?.length) return 'conflict';
  if (!view.enabled) return null;
  if (view.lastSyncStatus === 'error') return 'error';
  return view.lastSyncStatus === 'warning' ? 'partial' : null;
}

export function installGithubSyncSchedule() {
  let changed = false;
  const schedule = createSyncSchedule({
    now: Date.now,
    busy: () => liveState.running,
    online: () => navigator.onLine,
    arm: (callback, delay) => {
      const timer = window.setTimeout(callback, delay);
      return () => window.clearTimeout(timer);
    },
    sync: () => { void runGithubSync('sync', { background: true }).catch(() => {}); },
    publish: plan => { liveState = { ...liveState, plan }; notifyLiveState(); },
  });
  const onChange = (event: Event) => {
    changed = true;
    const settings = (event as CustomEvent<GithubSyncSettingsView>).detail;
    if (!settings) return;
    liveState = {
      ...liveState, issue: issueFor(settings),
      ...(!settings.lastSyncedAtMs && !liveState.running ? { lastResult: null, progress: null } : {}),
      ...(settings.lastSyncStatus !== 'error' ? { lastError: '' } : {}),
    };
    schedule.configure(settings);
  };
  window.addEventListener(GITHUB_SYNC_SETTINGS_CHANGED_EVENT, onChange);
  window.addEventListener('online', schedule.reconnect);
  const initial = liveState;
  void getGithubSyncSettings().then(settings => {
    if (changed) return;
    if (initial === liveState) {
      const runtime = settings.runtime;
      liveState = {
        ...liveState, issue: issueFor(settings),
        running: Boolean(runtime?.running),
        mode: runtime?.running ? runtime.mode : null,
        progress: runtime?.running ? runtime.progress : null,
      };
    }
    schedule.configure(settings, !liveState.running && !liveState.lastResult);
  }).catch(reason => {
    if (changed) return;
    liveState = { ...liveState, issue: 'error', lastError: String(reason) };
    notifyLiveState();
  });
  return () => {
    changed = true;
    window.removeEventListener(GITHUB_SYNC_SETTINGS_CHANGED_EVENT, onChange);
    window.removeEventListener('online', schedule.reconnect);
    schedule.dispose();
  };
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

export async function resolveGithubRemarkConflict(
  { paperId, revision }: GithubRemarkConflict,
  text: string,
): Promise<GithubRemarkConflict[]> {
  const remaining = await invoke<GithubRemarkConflict[]>('github_sync_resolve_conflict', { paperId, revision, text });
  window.dispatchEvent(new CustomEvent(LIBRARY_DATA_UPDATED_EVENT, { detail: { source: 'github-sync' } }));
  liveState = { ...liveState, issue: remaining.length ? 'conflict' : 'partial' };
  notifyLiveState();
  return remaining;
}

export async function testGithubSyncConnection(): Promise<GithubSyncTestResult> {
  return invoke<GithubSyncTestResult>('github_sync_test_connection');
}

type RunOptions = { background?: boolean; confirmPublic?: string };

export function runGithubSync(mode: GithubSyncMode = 'sync', options: RunOptions = {}): Promise<GithubSyncRunResult> {
  if (activeRun) {
    return mode === activeRun.mode ? activeRun.result : Promise.reject(new Error('已有其他同步任务正在运行。'));
  }
  const result = executeGithubSync(mode, options).finally(() => { activeRun = undefined; });
  activeRun = { mode, result };
  return result;
}

async function executeGithubSync(mode: GithubSyncMode, options: RunOptions): Promise<GithubSyncRunResult> {
  ensureGlobalProgressListener();
  liveState = {
    ...liveState,
    running: true,
    mode,
    issue: null,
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
    const result = await invoke<GithubSyncRunResult>('github_sync_run', { mode, ...options });
    finishSync(result);
    return result;
  } catch (error) {
    failSync(error instanceof Error ? error.message : String(error));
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
