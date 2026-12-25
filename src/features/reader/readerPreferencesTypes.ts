import type { ReactNode } from 'react';

import type {
  ModelProviderConfig,
  ModelProviderKind,
  ModelProviderModelItem,
  ModelReasoningMetadata,
  OpenAICompatibleModelListResult,
  OpenAICompatibleTestResult,
  QaModelPreset,
  ReaderSettings,
} from '../../types/reader';
import type { LibrarySettings } from '../../types/library';
import type { BatchProgressState, PreferencesSectionKey } from './readerShared';

export type ReaderPreferencesLocalizer = <T>(zh: T, en: T) => T;

export type ReaderSettingsChangeHandler = <Key extends keyof ReaderSettings>(
  key: Key,
  value: ReaderSettings[Key],
) => void;

export interface ReaderPreferencesSectionDescriptor {
  key: PreferencesSectionKey;
  title: string;
  description: string;
  icon: ReactNode;
}

export interface ReaderPreferencesWindowProps {
  open: boolean;
  onClose: () => void;
  preferredSection?: PreferencesSectionKey;
  settings: ReaderSettings;
  librarySettings: LibrarySettings | null;
  zoteroLocalDataDir: string;
  mineruApiToken: string;
  translationApiKey: string;
  summaryApiKey: string;
  embeddingApiKey: string;
  modelProviders: ModelProviderConfig[];
  qaModelPresets: QaModelPreset[];
  zoteroApiKey: string;
  zoteroUserId: string;
  libraryLoading: boolean;
  translating?: boolean;
  translatedCount?: number;
  onSettingChange: ReaderSettingsChangeHandler;
  onNativeLibrarySettingsChange: (patch: Partial<LibrarySettings>) => void;
  onSelectLibraryStorageDir: () => void;
  onZoteroLocalDataDirChange: (value: string) => void;
  onMineruApiTokenChange: (value: string) => void;
  onTranslationApiKeyChange: (value: string) => void;
  onSummaryApiKeyChange: (value: string) => void;
  onEmbeddingApiKeyChange: (value: string) => void;
  onZoteroApiKeyChange: (value: string) => void;
  onZoteroUserIdChange: (value: string) => void;
  onDetectLocalZotero: () => void;
  onSelectLocalZoteroDir: () => void;
  onReloadLocalZotero: () => void;
  onImportLocalZotero: () => void;
  onEnrichAllLibraryMetadata: () => void;
  onSelectMineruCacheDir: () => void;
  onSelectRemotePdfDownloadDir: () => void;
  onListLlmModels: (preset: QaModelPreset) => Promise<OpenAICompatibleModelListResult>;
  onTestLlmConnection: (preset?: QaModelPreset) => Promise<OpenAICompatibleTestResult>;
  onModelProviderAdd: (kind: ModelProviderKind) => void;
  onModelProviderRemove: (providerId: string) => void;
  onModelProviderChange: (providerId: string, patch: Partial<ModelProviderConfig>) => void;
  onProviderModelAdd: (providerId: string, model: string) => void;
  onProviderModelRemove: (providerId: string, modelItemId: string) => void;
  onProviderModelToggle: (providerId: string, model: string, reasoningMeta?: ModelReasoningMetadata) => void;
  onProviderModelUpdate: (providerId: string, modelItemId: string, patch: Partial<ModelProviderModelItem>) => void;
  onQaModelPresetAdd: () => void;
  onQaModelPresetRemove: (presetId: string) => void;
  onQaModelPresetChange: (presetId: string, patch: Partial<QaModelPreset>) => void;
  onTranslate?: (() => void) | null;
  onCancelTranslate?: (() => void) | null;
  onClearTranslations?: (() => void) | null;
  onBatchMineruParse: () => void;
  onBatchGenerateSummaries: () => void;
  onToggleBatchMineruPause: () => void;
  onCancelBatchMineru: () => void;
  onToggleBatchSummaryPause: () => void;
  onCancelBatchSummary: () => void;
  batchMineruRunning?: boolean;
  batchSummaryRunning?: boolean;
  batchMineruPaused?: boolean;
  batchSummaryPaused?: boolean;
  batchMineruProgress: BatchProgressState;
  batchSummaryProgress: BatchProgressState;
}
