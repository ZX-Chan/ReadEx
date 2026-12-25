import { invoke } from '../platform/electron/core';
import { listen } from '../platform/electron/event';

export const GITHUB_SYNC_PROGRESS_EVENT = 'paperquay://github-sync-progress';
export const GITHUB_SYNC_COMPLETED_EVENT = 'readex:github-sync-completed';

export type GithubSyncMode = 'sync' | 'pull' | 'push';

export interface GithubSyncSettingsView {
  enabled: boolean;
  owner: string;
  repo: string;
  branch: string;
  tokenConfigured: boolean;
  releaseTag: string;
  includePdfs: boolean;
  includeDerived: boolean;
  autoSyncOnStartup: boolean;
  autoSyncIntervalMinutes: number;
  lastSyncedAtMs: number;
  lastSyncStatus: string;
  lastSyncMessage: string;
  lastCommitSha: string;
  updatedAtMs: number;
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
  warnings: string[];
  message: string;
}

export async function getGithubSyncSettings(): Promise<GithubSyncSettingsView> {
  return invoke<GithubSyncSettingsView>('github_sync_get_settings');
}

export async function updateGithubSyncSettings(
  settings: GithubSyncSettingsPatch,
): Promise<GithubSyncSettingsView> {
  return invoke<GithubSyncSettingsView>('github_sync_update_settings', { settings });
}

export async function testGithubSyncConnection(): Promise<GithubSyncTestResult> {
  return invoke<GithubSyncTestResult>('github_sync_test_connection');
}

export async function runGithubSync(mode: GithubSyncMode = 'sync'): Promise<GithubSyncRunResult> {
  const result = await invoke<GithubSyncRunResult>('github_sync_run', { mode });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(GITHUB_SYNC_COMPLETED_EVENT, { detail: result }));
  }
  return result;
}

export async function listenGithubSyncProgress(
  handler: (payload: GithubSyncProgressPayload) => void,
): Promise<() => void> {
  return listen<GithubSyncProgressPayload>(GITHUB_SYNC_PROGRESS_EVENT, (event) => {
    handler(event.payload);
  });
}
