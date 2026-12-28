import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { registerInstallSave, trackPendingWrite } from '../../services/pendingWrites';
import { TOGGLE_PDF_DARK_INVERT_EVENT } from '../../app/appEvents';

import {
  applyNetworkProxy,
  approveWritePath,
  getAppDefaultPaths,
  readLocalTextFileIfExists,
} from '../../services/desktop';
import type { AppDefaultPaths } from '../../services/desktop';
import {
  readReaderConfigFile,
  writeReaderConfigFile,
} from '../../services/readerConfig';
import {
  getLibrarySettings,
  updateLibrarySettings,
} from '../../services/library';
import { READER_SETTINGS_SYNCED_EVENT } from '../../services/githubSync';
import type {
  ModelProviderConfig,
  ModelProviderKind,
  ModelProviderModelItem,
  ModelReasoningMetadata,
  QaModelPreset,
  ReaderConfigFile,
  ReaderSecrets,
  ReaderSettings,
} from '../../types/reader';
import type { LibrarySettings } from '../../types/library';
import {
  LIBRARY_SETTINGS_UPDATED_EVENT,
  emitLibrarySettingsUpdated,
  type LibrarySettingsUpdatedEventDetail,
} from '../literature/libraryEvents';
import {
  emitUiLanguageChanged,
} from '../../app/appEvents';
import {
  applyAppearanceSettings,
  buildLegacyConfigPath,
  buildLegacyModelPresets,
  CONFIG_WRITE_DEBOUNCE_MS,
  createModelProvider,
  createModelProviderModelItem,
  createQaPreset,
  DEFAULT_QA_PRESET,
  DEFAULT_QA_PRESET_ID,
  DEFAULT_SECRETS,
  flattenModelProvidersToPresets,
  isModelPresetConfigured,
  loadSecrets,
  loadSettings,
  mergeReaderConfigWithDefaults,
  migrateLegacyPresetsToProviders,
  MODEL_PRESETS_UPDATED_EVENT,
  normalizeModelProviders,
  normalizeReaderSettings,
  pickLocaleText,
  READER_CONFIG_VERSION,
  resolveModelPreset,
  SECRETS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  SETTINGS_UPDATED_EVENT,
} from './readerShared';

type LocaleTextFn = <T,>(zh: T, en: T) => T;

export interface UseReaderSettingsOptions {
  setError: (value: string) => void;
  setStatusMessage: (value: string) => void;
}

export function useReaderSettings({
  setError,
  setStatusMessage,
}: UseReaderSettingsOptions) {
  const legacyModelPresetMigrationDoneRef = useRef(false);
  const settingsUpdatedAtMsRef = useRef<number>(0);
  const canWriteConfig = useRef(false);
  const lastAppearance = useRef<string>();

  const [settings, setSettings] = useState<ReaderSettings>(loadSettings);
  const [readerSecrets, setReaderSecrets] = useState<ReaderSecrets>(DEFAULT_SECRETS);
  const [zoteroLocalDataDir, setZoteroLocalDataDir] = useState('');
  const [librarySettings, setLibrarySettings] = useState<LibrarySettings | null>(null);
  const [appDefaultPaths, setAppDefaultPaths] = useState<AppDefaultPaths | null>(null);
  const [configHydrated, setConfigHydrated] = useState(false);

  const l = useCallback<LocaleTextFn>(
    (zh, en) => pickLocaleText(settings.uiLanguage, zh, en),
    [settings.uiLanguage],
  );

  const modelProviders = useMemo(
    () => normalizeModelProviders(readerSecrets.modelProviders, readerSecrets.qaModelPresets),
    [readerSecrets.modelProviders, readerSecrets.qaModelPresets],
  );
  const qaModelPresets = useMemo(
    () => flattenModelProvidersToPresets(modelProviders),
    [modelProviders],
  );

  const translationModelPreset = useMemo(
    () => resolveModelPreset(qaModelPresets, settings.translationModelPresetId),
    [qaModelPresets, settings.translationModelPresetId],
  );
  const selectionTranslationModelPreset = useMemo(
    () =>
      resolveModelPreset(qaModelPresets, settings.selectionTranslationModelPresetId) ??
      translationModelPreset,
    [qaModelPresets, settings.selectionTranslationModelPresetId, translationModelPreset],
  );
  const summaryModelPreset = useMemo(
    () => resolveModelPreset(qaModelPresets, settings.summaryModelPresetId) ?? translationModelPreset,
    [qaModelPresets, settings.summaryModelPresetId, translationModelPreset],
  );
  const summaryConfigured = isModelPresetConfigured(summaryModelPreset);

  const updateNativeLibrarySettings = useCallback(
    async (
      patch: Partial<LibrarySettings> | LibrarySettings,
      source = 'reader-preferences',
    ): Promise<LibrarySettings | null> => {
      try {
        const base = librarySettings ?? await getLibrarySettings();
        const nextSettings = await updateLibrarySettings({
          ...base,
          ...patch,
        });

        setLibrarySettings(nextSettings);

        if (Object.prototype.hasOwnProperty.call(patch, 'zoteroLocalDataDir')) {
          setZoteroLocalDataDir(nextSettings.zoteroLocalDataDir.trim());
        }

        emitLibrarySettingsUpdated(nextSettings, source);
        return nextSettings;
      } catch (nextError) {
        const message =
          nextError instanceof Error
            ? nextError.message
            : l('保存文库设置失败', 'Failed to save library settings');

        setError(message);
        setStatusMessage(message);
        return null;
      }
    },
    [l, librarySettings, setError, setStatusMessage],
  );

  const syncNativeLibraryZoteroDir = useCallback(
    async (dataDir: string, source = 'reader-settings'): Promise<LibrarySettings | null> => {
      const normalizedDataDir = dataDir.trim();

      try {
        const currentSettings = librarySettings ?? await getLibrarySettings();

        if (currentSettings.zoteroLocalDataDir.trim() === normalizedDataDir) {
          setLibrarySettings(currentSettings);
          return currentSettings;
        }

        return await updateNativeLibrarySettings(
          { zoteroLocalDataDir: normalizedDataDir },
          source,
        );
      } catch (nextError) {
        const message =
          nextError instanceof Error
            ? nextError.message
            : l('同步 Zotero 文库设置失败', 'Failed to sync Zotero library settings');

        setError(message);
        setStatusMessage(message);
        return null;
      }
    },
    [l, librarySettings, setError, setStatusMessage, updateNativeLibrarySettings],
  );

  const updateSetting = useCallback(<Key extends keyof ReaderSettings>(
    key: Key,
    value: ReaderSettings[Key],
  ) => {
    setSettings((current) => {
      if (Object.is(current[key], value)) {
        return current;
      }

      const nextSettings = normalizeReaderSettings({
        ...current,
        [key]: value,
      });

      if (Object.is(current[key], nextSettings[key])) {
        return current;
      }

      settingsUpdatedAtMsRef.current = Date.now();
      return nextSettings;
    });
  }, []);

  const updateReaderSecret = useCallback(<Key extends keyof ReaderSecrets>(
    key: Key,
    value: ReaderSecrets[Key],
  ) => {
    setReaderSecrets((current) => ({
      ...current,
      [key]: value,
    }));
  }, []);

  const reconcileRoleBindingsForPresets = useCallback((nextPresets: QaModelPreset[]) => {
    const validIds = new Set(nextPresets.map((preset) => preset.id));
    const fallbackPresetId = nextPresets[0]?.id ?? DEFAULT_QA_PRESET_ID;

    setSettings((current) => {
      const nextQa = validIds.has(current.qaActivePresetId) ? current.qaActivePresetId : fallbackPresetId;
      const nextTranslation = validIds.has(current.translationModelPresetId)
        ? current.translationModelPresetId
        : fallbackPresetId;
      const nextSelection = validIds.has(current.selectionTranslationModelPresetId)
        ? current.selectionTranslationModelPresetId
        : nextTranslation;
      const nextSummary = validIds.has(current.summaryModelPresetId)
        ? current.summaryModelPresetId
        : fallbackPresetId;
      const nextReview = validIds.has(current.reviewModelPresetId)
        ? current.reviewModelPresetId
        : nextSummary;
      const nextAgent = validIds.has(current.agentModelPresetId)
        ? current.agentModelPresetId
        : fallbackPresetId;
      const nextHey = validIds.has(current.heyModelPresetId)
        ? current.heyModelPresetId
        : nextAgent;

      if (
        nextQa === current.qaActivePresetId &&
        nextTranslation === current.translationModelPresetId &&
        nextSelection === current.selectionTranslationModelPresetId &&
        nextSummary === current.summaryModelPresetId &&
        nextReview === current.reviewModelPresetId &&
        nextAgent === current.agentModelPresetId &&
        nextHey === current.heyModelPresetId
      ) {
        return current;
      }

      return {
        ...current,
        qaActivePresetId: nextQa,
        translationModelPresetId: nextTranslation,
        selectionTranslationModelPresetId: nextSelection,
        summaryModelPresetId: nextSummary,
        reviewModelPresetId: nextReview,
        agentModelPresetId: nextAgent,
        heyModelPresetId: nextHey,
      };
    });
  }, []);

  const applyModelProvidersUpdate = useCallback(
    (updater: (currentProviders: ModelProviderConfig[]) => ModelProviderConfig[]) => {
      let nextFlattened: QaModelPreset[] | null = null;
      setReaderSecrets((current) => {
        const baseProviders = normalizeModelProviders(
          current.modelProviders,
          current.qaModelPresets,
        );
        const updatedProviders = updater(baseProviders);
        const normalizedProviders = updatedProviders.map((provider) =>
          createModelProvider(provider),
        );
        const flattened = flattenModelProvidersToPresets(normalizedProviders);
        nextFlattened = flattened;
        return {
          ...current,
          modelProviders: normalizedProviders,
          qaModelPresets: flattened,
        };
      });
      if (nextFlattened) {
        reconcileRoleBindingsForPresets(nextFlattened);
      }
    },
    [reconcileRoleBindingsForPresets],
  );

  const addModelProvider = useCallback(
    (kind: ModelProviderKind = 'api') => {
      const nextProvider = createModelProvider(
        kind === 'local_cli'
          ? {
              kind: 'local_cli',
              apiMode: 'local_cli',
              cliKind: 'agy',
              name: 'agy',
              models: [createModelProviderModelItem({ model: '' })],
            }
          : {
              kind: 'api',
              apiMode: 'chat_completions',
              name: '',
              baseUrl: '',
              apiKey: '',
              models: [],
            },
      );
      applyModelProvidersUpdate((providers) => [...providers, nextProvider]);
    },
    [applyModelProvidersUpdate],
  );

  const updateModelProvider = useCallback(
    (providerId: string, patch: Partial<ModelProviderConfig>) => {
      applyModelProvidersUpdate((providers) =>
        providers.map((provider) => {
          if (provider.id !== providerId) {
            return provider;
          }
          return createModelProvider({
            ...provider,
            ...patch,
          });
        }),
      );
    },
    [applyModelProvidersUpdate],
  );

  const removeModelProvider = useCallback(
    (providerId: string) => {
      applyModelProvidersUpdate((providers) => {
        const next = providers.filter((provider) => provider.id !== providerId);
        return next.length > 0 ? next : providers;
      });
    },
    [applyModelProvidersUpdate],
  );

  const addProviderModel = useCallback(
    (providerId: string, modelName: string) => {
      const trimmed = modelName.trim();
      applyModelProvidersUpdate((providers) =>
        providers.map((provider) => {
          if (provider.id !== providerId) {
            return provider;
          }
          if (provider.kind === 'api' && !trimmed) {
            return provider;
          }
          const key = trimmed.toLowerCase();
          if (provider.models.some((item) => item.model.trim().toLowerCase() === key)) {
            return provider;
          }
          return createModelProvider({
            ...provider,
            models: [...provider.models, createModelProviderModelItem({ model: trimmed })],
          });
        }),
      );
    },
    [applyModelProvidersUpdate],
  );

  const removeProviderModel = useCallback(
    (providerId: string, modelItemId: string) => {
      applyModelProvidersUpdate((providers) =>
        providers.map((provider) => {
          if (provider.id !== providerId) {
            return provider;
          }
          return createModelProvider({
            ...provider,
            models: provider.models.filter((item) => item.id !== modelItemId),
          });
        }),
      );
    },
    [applyModelProvidersUpdate],
  );

  const toggleProviderModel = useCallback(
    (providerId: string, modelName: string, reasoningMeta?: ModelReasoningMetadata) => {
      const trimmed = modelName.trim();
      applyModelProvidersUpdate((providers) =>
        providers.map((provider) => {
          if (provider.id !== providerId) {
            return provider;
          }
          if (provider.kind === 'api' && !trimmed) {
            return provider;
          }
          const key = trimmed.toLowerCase();
          const existing = provider.models.find((item) => item.model.trim().toLowerCase() === key);
          const nextModels = existing
            ? provider.models.filter((item) => item.id !== existing.id)
            : [
                ...provider.models,
                createModelProviderModelItem({ model: trimmed, reasoningMeta }),
              ];
          return createModelProvider({
            ...provider,
            models: nextModels,
          });
        }),
      );
    },
    [applyModelProvidersUpdate],
  );

  const updateProviderModel = useCallback(
    (providerId: string, modelItemId: string, patch: Partial<ModelProviderModelItem>) => {
      applyModelProvidersUpdate((providers) =>
        providers.map((provider) => {
          if (provider.id !== providerId) {
            return provider;
          }
          return createModelProvider({
            ...provider,
            models: provider.models.map((item) =>
              item.id === modelItemId
                ? createModelProviderModelItem({ ...item, ...patch, id: item.id })
                : item,
            ),
          });
        }),
      );
    },
    [applyModelProvidersUpdate],
  );

  const updateQaModelPreset = useCallback((presetId: string, patch: Partial<QaModelPreset>) => {
    setReaderSecrets((current) => ({
      ...current,
      qaModelPresets: current.qaModelPresets.map((preset) =>
        preset.id === presetId ? createQaPreset({ ...preset, ...patch }) : preset,
      ),
    }));
  }, []);

  const addQaModelPreset = useCallback(() => {
    addModelProvider('api');
  }, [addModelProvider]);

  const removeQaModelPreset = useCallback(
    (presetId: string) => {
      const owner = modelProviders.find((provider) =>
        provider.models.some((item) => item.id === presetId),
      );
      if (owner) {
        removeProviderModel(owner.id, presetId);
      }
    },
    [modelProviders, removeProviderModel],
  );

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const defaultPaths = await getAppDefaultPaths();

        if (cancelled) {
          return;
        }

        setAppDefaultPaths(defaultPaths);
        const legacySecrets = loadSecrets();
        let nextConfig = mergeReaderConfigWithDefaults(
          null,
          loadSettings(),
          legacySecrets,
          defaultPaths,
        );

        try {
          const parsedConfig = await readReaderConfigFile(defaultPaths);
          if (parsedConfig) {
            if (typeof parsedConfig.settingsUpdatedAtMs === 'number' && parsedConfig.settingsUpdatedAtMs > 0) {
              settingsUpdatedAtMsRef.current = parsedConfig.settingsUpdatedAtMs;
            }
            nextConfig = mergeReaderConfigWithDefaults(
              parsedConfig,
              loadSettings(),
              legacySecrets,
              defaultPaths,
            );
            if (!cancelled) canWriteConfig.current = true;
          } else {
            if (!cancelled) canWriteConfig.current = true;
            const legacyConfigText = await readLocalTextFileIfExists(
              buildLegacyConfigPath(defaultPaths.executableDir),
            );

            if (legacyConfigText) {
              const parsedLegacyConfig = JSON.parse(legacyConfigText) as Partial<ReaderConfigFile>;

              nextConfig = mergeReaderConfigWithDefaults(
                parsedLegacyConfig,
                loadSettings(),
                legacySecrets,
                defaultPaths,
              );
            }
          }
        } catch {
          if (!cancelled && !canWriteConfig.current) {
            // Don't overwrite an unreadable config (including provider keys)
            // with defaults when the pending save is flushed on close.
            setError(pickLocaleText(loadSettings().uiLanguage,
              '未能读取本机设置文件，已保留原文件。请检查文件后重启应用。',
              'Could not load settings. The original file was preserved. Check the file and restart ReadEx.'));
          }
        }
        if (cancelled) {
          return;
        }

        let nativeLibrarySettings: LibrarySettings | null = null;

        try {
          nativeLibrarySettings = await getLibrarySettings();
        } catch {
        }

        const configZoteroDir = nextConfig.zoteroLocalDataDir.trim();
        const nativeZoteroDir = nativeLibrarySettings?.zoteroLocalDataDir.trim() ?? '';
        const resolvedZoteroDir = nativeZoteroDir || configZoteroDir;
        const hydratedSecrets = nextConfig.secrets ?? DEFAULT_SECRETS;

        setSettings(nextConfig.settings);
        setReaderSecrets(hydratedSecrets);
        setZoteroLocalDataDir(resolvedZoteroDir);
        setLibrarySettings(nativeLibrarySettings);
        if (nativeLibrarySettings && configZoteroDir && !nativeZoteroDir) {
          const syncedSettings = await updateLibrarySettings({
            ...nativeLibrarySettings,
            zoteroLocalDataDir: configZoteroDir,
          });

          setLibrarySettings(syncedSettings);
          emitLibrarySettingsUpdated(syncedSettings, 'reader-config-hydration');
        }
      } finally {
        if (!cancelled) {
          setConfigHydrated(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleLibrarySettingsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<LibrarySettingsUpdatedEventDetail>).detail;

      if (!detail?.settings || detail.source?.startsWith('reader')) {
        return;
      }

      setLibrarySettings(detail.settings);
      setZoteroLocalDataDir(detail.settings.zoteroLocalDataDir.trim());
    };

    window.addEventListener(LIBRARY_SETTINGS_UPDATED_EVENT, handleLibrarySettingsUpdated);

    const handleExternalSettingsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<Partial<ReaderSettings>>).detail;
      if (!detail || typeof detail.heyModelPresetId !== 'string') {
        return;
      }
      const nextHeyId = detail.heyModelPresetId.trim();
      setSettings((current) =>
        current.heyModelPresetId === nextHeyId
          ? current
          : { ...current, heyModelPresetId: nextHeyId },
      );
    };

    window.addEventListener(SETTINGS_UPDATED_EVENT, handleExternalSettingsUpdated);

    return () => {
      window.removeEventListener(LIBRARY_SETTINGS_UPDATED_EVENT, handleLibrarySettingsUpdated);
      window.removeEventListener(SETTINGS_UPDATED_EVENT, handleExternalSettingsUpdated);
    };
  }, []);

  useEffect(() => {
    if (!configHydrated || !appDefaultPaths) {
      return undefined;
    }

    const handleSettingsSynced = () => {
      void (async () => {
        try {
          const parsedConfig = await readReaderConfigFile(appDefaultPaths);
          const remoteTs = Number(parsedConfig?.settingsUpdatedAtMs) || 0;
          if (parsedConfig?.settings && remoteTs > settingsUpdatedAtMsRef.current) {
            settingsUpdatedAtMsRef.current = remoteTs;
            setSettings((current) =>
              normalizeReaderSettings({
                ...current,
                ...parsedConfig.settings,
              }),
            );
          }
          const latestLibSettings = await getLibrarySettings().catch(() => null);
          if (latestLibSettings) {
            setLibrarySettings(latestLibSettings);
            emitLibrarySettingsUpdated(latestLibSettings, 'github-sync');
          }
        } catch {
          // Ignore transient read errors during sync
        }
      })();
    };

    window.addEventListener(READER_SETTINGS_SYNCED_EVENT, handleSettingsSynced);
    return () => {
      window.removeEventListener(READER_SETTINGS_SYNCED_EVENT, handleSettingsSynced);
    };
  }, [appDefaultPaths, configHydrated]);

  useEffect(() => {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    window.dispatchEvent(new CustomEvent(SETTINGS_UPDATED_EVENT, { detail: settings }));
    emitUiLanguageChanged(settings.uiLanguage);
    applyAppearanceSettings(settings);
  }, [settings]);

  useEffect(() => {
    void applyNetworkProxy(settings.httpProxyUrl);
  }, [settings.httpProxyUrl]);

  useEffect(() => {
    const mineruCacheDir = settings.mineruCacheDir.trim();

    if (!configHydrated || !mineruCacheDir) {
      return;
    }

    void approveWritePath(mineruCacheDir).catch((error) => {
      console.error('Failed to approve the configured MinerU cache directory.', error);
    });
  }, [configHydrated, settings.mineruCacheDir]);

  useEffect(() => {
    if (!configHydrated) {
      return;
    }
    window.dispatchEvent(new CustomEvent(MODEL_PRESETS_UPDATED_EVENT, { detail: qaModelPresets }));
  }, [configHydrated, qaModelPresets]);

  useEffect(() => {
    if (qaModelPresets.some((preset) => preset.id === settings.qaActivePresetId)) {
      return;
    }

    const fallbackPresetId = qaModelPresets[0]?.id ?? DEFAULT_QA_PRESET_ID;

    setSettings((current) => ({
      ...current,
      qaActivePresetId: fallbackPresetId,
    }));
  }, [qaModelPresets, settings.qaActivePresetId]);

  useEffect(() => {
    const handleTogglePdfDarkInvert = () => {
      settingsUpdatedAtMsRef.current = Date.now();
      setSettings((current) =>
        normalizeReaderSettings({
          ...current,
          invertPdfInDarkMode: !current.invertPdfInDarkMode,
        }),
      );
    };

    window.addEventListener(TOGGLE_PDF_DARK_INVERT_EVENT, handleTogglePdfDarkInvert);
    return () => {
      window.removeEventListener(TOGGLE_PDF_DARK_INVERT_EVENT, handleTogglePdfDarkInvert);
    };
  }, []);

  useEffect(() => {
    if (!configHydrated || !appDefaultPaths) {
      return undefined;
    }

    if (!canWriteConfig.current) return;
    // Discrete theme changes may be followed by an immediate reload. Keep
    // debouncing the text fields, but persist an appearance click right away.
    const appearance = JSON.stringify([
      settings.invertPdfInDarkMode, settings.uiStyle, settings.uiFontFamily, settings.uiLanguage,
    ]);
    const changed = lastAppearance.current !== undefined && lastAppearance.current !== appearance;
    lastAppearance.current = appearance;
    let pending = true;
    const commit = () => {
      if (!pending) return;
      pending = false;
      const nextConfig: Partial<ReaderConfigFile> = {
        version: READER_CONFIG_VERSION,
        settings,
        secrets: readerSecrets,
        zoteroLocalDataDir,
        leftSidebarCollapsed: false,
        settingsUpdatedAtMs: settingsUpdatedAtMsRef.current || Date.now(),
      };

      return trackPendingWrite(writeReaderConfigFile(nextConfig, appDefaultPaths))
        .then(() => {
          window.localStorage.removeItem(SECRETS_STORAGE_KEY);
        })
        .catch((error) => {
          pending = true;
          console.error('Failed to persist reader config to file.', error);
          return false;
        });
    };
    const unregister = registerInstallSave(commit);
    if (changed) void commit();
    const timer = window.setTimeout(commit, CONFIG_WRITE_DEBOUNCE_MS);
    window.addEventListener('beforeunload', commit);
    window.addEventListener('pagehide', commit);
    return () => {
      window.clearTimeout(timer);
      unregister();
      window.removeEventListener('beforeunload', commit);
      window.removeEventListener('pagehide', commit);
    };
  }, [
    appDefaultPaths,
    configHydrated,
    readerSecrets,
    settings,
    zoteroLocalDataDir,
  ]);

  useEffect(() => {
    if (!configHydrated || legacyModelPresetMigrationDoneRef.current) {
      return;
    }

    legacyModelPresetMigrationDoneRef.current = true;

    const hasConfiguredProviders =
      Array.isArray(readerSecrets.modelProviders) && readerSecrets.modelProviders.length > 0;
    const nextPresets = hasConfiguredProviders
      ? qaModelPresets
      : buildLegacyModelPresets(settings, readerSecrets);
    const nextProviders = hasConfiguredProviders
      ? modelProviders
      : migrateLegacyPresetsToProviders(nextPresets);
    const flattenedFromProviders = flattenModelProvidersToPresets(nextProviders);
    const effectivePresets = flattenedFromProviders.length > 0 ? flattenedFromProviders : nextPresets;
    const hasPresetMismatch =
      !hasConfiguredProviders ||
      effectivePresets.length !== readerSecrets.qaModelPresets.length ||
      effectivePresets.some((preset, index) => readerSecrets.qaModelPresets[index]?.id !== preset.id);
    const fallbackPresetId = effectivePresets[0]?.id ?? DEFAULT_QA_PRESET_ID;
    const nextTranslationPresetId =
      resolveModelPreset(effectivePresets, settings.translationModelPresetId)?.id ?? fallbackPresetId;
    const nextSelectionTranslationPresetId =
      resolveModelPreset(effectivePresets, settings.selectionTranslationModelPresetId)?.id ??
      nextTranslationPresetId;
    const nextSummaryPresetId =
      resolveModelPreset(effectivePresets, settings.summaryModelPresetId)?.id ?? fallbackPresetId;
    const nextReviewPresetId =
      resolveModelPreset(effectivePresets, settings.reviewModelPresetId)?.id ?? nextSummaryPresetId;
    const nextAgentPresetId =
      resolveModelPreset(effectivePresets, settings.agentModelPresetId)?.id ?? fallbackPresetId;
    const nextHeyPresetId =
      resolveModelPreset(effectivePresets, settings.heyModelPresetId || nextAgentPresetId)?.id ??
      nextAgentPresetId;
    const nextQaPresetId =
      resolveModelPreset(effectivePresets, settings.qaActivePresetId)?.id ?? fallbackPresetId;
    const nextTranslationPreset =
      resolveModelPreset(effectivePresets, nextTranslationPresetId) ?? DEFAULT_QA_PRESET;
    const nextSummaryPreset =
      resolveModelPreset(effectivePresets, nextSummaryPresetId) ?? DEFAULT_QA_PRESET;
    const nextEmbeddingPreset =
      resolveModelPreset(effectivePresets, settings.ragEmbeddingModelPresetId) ?? DEFAULT_QA_PRESET;

    if (hasPresetMismatch) {
      setReaderSecrets((current) => ({
        ...current,
        modelProviders: nextProviders,
        qaModelPresets: effectivePresets,
        translationApiKey: nextTranslationPreset.apiKey,
        summaryApiKey: nextSummaryPreset.apiKey,
        embeddingApiKey: current.embeddingApiKey || nextEmbeddingPreset.apiKey,
      }));
    } else if (
      readerSecrets.translationApiKey !== nextTranslationPreset.apiKey ||
      readerSecrets.summaryApiKey !== nextSummaryPreset.apiKey ||
      (!readerSecrets.embeddingApiKey && nextEmbeddingPreset.apiKey)
    ) {
      setReaderSecrets((current) => ({
        ...current,
        translationApiKey: nextTranslationPreset.apiKey,
        summaryApiKey: nextSummaryPreset.apiKey,
        embeddingApiKey: current.embeddingApiKey || nextEmbeddingPreset.apiKey,
      }));
    }

    if (
      settings.translationModelPresetId !== nextTranslationPresetId ||
      settings.selectionTranslationModelPresetId !== nextSelectionTranslationPresetId ||
      settings.summaryModelPresetId !== nextSummaryPresetId ||
      settings.reviewModelPresetId !== nextReviewPresetId ||
      settings.agentModelPresetId !== nextAgentPresetId ||
      settings.heyModelPresetId !== nextHeyPresetId ||
      settings.qaActivePresetId !== nextQaPresetId ||
      settings.translationBaseUrl !== nextTranslationPreset.baseUrl ||
      settings.translationModel !== nextTranslationPreset.model ||
      settings.summaryBaseUrl !== nextSummaryPreset.baseUrl ||
      settings.summaryModel !== nextSummaryPreset.model ||
      !settings.embeddingBaseUrl ||
      !settings.embeddingModel
    ) {
      setSettings((current) => ({
        ...current,
        translationModelPresetId: nextTranslationPresetId,
        selectionTranslationModelPresetId: nextSelectionTranslationPresetId,
        summaryModelPresetId: nextSummaryPresetId,
        reviewModelPresetId: nextReviewPresetId,
        agentModelPresetId: nextAgentPresetId,
        heyModelPresetId: nextHeyPresetId,
        qaActivePresetId: nextQaPresetId,
        translationBaseUrl: nextTranslationPreset.baseUrl,
        translationModel: nextTranslationPreset.model,
        summaryBaseUrl: nextSummaryPreset.baseUrl,
        summaryModel: nextSummaryPreset.model,
        embeddingBaseUrl: current.embeddingBaseUrl || nextEmbeddingPreset.baseUrl,
        embeddingModel: current.embeddingModel || nextEmbeddingPreset.model,
      }));
    }
  }, [
    configHydrated,
    modelProviders,
    qaModelPresets,
    readerSecrets,
    settings,
  ]);

  useEffect(() => {
    const fallbackPresetId = qaModelPresets[0]?.id ?? DEFAULT_QA_PRESET_ID;
    const nextTranslationPresetId =
      resolveModelPreset(qaModelPresets, settings.translationModelPresetId)?.id ?? fallbackPresetId;
    const nextSelectionTranslationPresetId =
      resolveModelPreset(qaModelPresets, settings.selectionTranslationModelPresetId)?.id ??
      nextTranslationPresetId;
    const nextSummaryPresetId =
      resolveModelPreset(qaModelPresets, settings.summaryModelPresetId)?.id ?? fallbackPresetId;
    const nextReviewPresetId =
      resolveModelPreset(qaModelPresets, settings.reviewModelPresetId)?.id ?? nextSummaryPresetId;
    const nextAgentPresetId =
      resolveModelPreset(qaModelPresets, settings.agentModelPresetId)?.id ?? fallbackPresetId;
    const nextHeyPresetId =
      resolveModelPreset(qaModelPresets, settings.heyModelPresetId || nextAgentPresetId)?.id ??
      nextAgentPresetId;
    const nextQaPresetId =
      resolveModelPreset(qaModelPresets, settings.qaActivePresetId)?.id ?? fallbackPresetId;
    const nextTranslationPreset =
      resolveModelPreset(qaModelPresets, nextTranslationPresetId) ?? DEFAULT_QA_PRESET;
    const nextSummaryPreset =
      resolveModelPreset(qaModelPresets, nextSummaryPresetId) ?? DEFAULT_QA_PRESET;

    if (
      settings.translationModelPresetId !== nextTranslationPresetId ||
      settings.selectionTranslationModelPresetId !== nextSelectionTranslationPresetId ||
      settings.summaryModelPresetId !== nextSummaryPresetId ||
      settings.reviewModelPresetId !== nextReviewPresetId ||
      settings.agentModelPresetId !== nextAgentPresetId ||
      settings.heyModelPresetId !== nextHeyPresetId ||
      settings.qaActivePresetId !== nextQaPresetId ||
      settings.translationBaseUrl !== nextTranslationPreset.baseUrl ||
      settings.translationModel !== nextTranslationPreset.model ||
      settings.summaryBaseUrl !== nextSummaryPreset.baseUrl ||
      settings.summaryModel !== nextSummaryPreset.model
    ) {
      setSettings((current) => ({
        ...current,
        translationModelPresetId: nextTranslationPresetId,
        selectionTranslationModelPresetId: nextSelectionTranslationPresetId,
        summaryModelPresetId: nextSummaryPresetId,
        reviewModelPresetId: nextReviewPresetId,
        agentModelPresetId: nextAgentPresetId,
        heyModelPresetId: nextHeyPresetId,
        qaActivePresetId: nextQaPresetId,
        translationBaseUrl: nextTranslationPreset.baseUrl,
        translationModel: nextTranslationPreset.model,
        summaryBaseUrl: nextSummaryPreset.baseUrl,
        summaryModel: nextSummaryPreset.model,
      }));
    }

    if (
      readerSecrets.translationApiKey !== nextTranslationPreset.apiKey ||
      readerSecrets.summaryApiKey !== nextSummaryPreset.apiKey
    ) {
      setReaderSecrets((current) => ({
        ...current,
        translationApiKey: nextTranslationPreset.apiKey,
        summaryApiKey: nextSummaryPreset.apiKey,
      }));
    }
  }, [
    qaModelPresets,
    readerSecrets.summaryApiKey,
    readerSecrets.translationApiKey,
    settings.agentModelPresetId,
    settings.qaActivePresetId,
    settings.reviewModelPresetId,
    settings.selectionTranslationModelPresetId,
    settings.summaryBaseUrl,
    settings.summaryModel,
    settings.summaryModelPresetId,
    settings.translationBaseUrl,
    settings.translationModel,
    settings.translationModelPresetId,
  ]);

  return {
    appDefaultPaths,
    configHydrated,
    l,
    modelProviders,
    qaModelPresets,
    readerSecrets,
    selectionTranslationModelPreset,
    setReaderSecrets,
    setSettings,
    settings,
    librarySettings,
    setZoteroLocalDataDir,
    summaryConfigured,
    summaryModelPreset,
    syncNativeLibraryZoteroDir,
    translationModelPreset,
    updateNativeLibrarySettings,
    addModelProvider,
    updateModelProvider,
    removeModelProvider,
    addProviderModel,
    removeProviderModel,
    toggleProviderModel,
    updateProviderModel,
    updateQaModelPreset,
    updateReaderSecret,
    updateSetting,
    addQaModelPreset,
    removeQaModelPreset,
    zoteroLocalDataDir,
  };
}
