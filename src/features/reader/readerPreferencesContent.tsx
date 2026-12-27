import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Cloud,
  Cpu,
  FolderOpen,
  GripVertical,
  Languages,
  Library,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import clsx from 'clsx';

import { useThemeStore } from '../../stores/useThemeStore';
import { Segmented, Switch } from '../../components/ui';
import { loadPdfBinary, listSystemFonts } from '../../services/desktop';
import {
  getIndexedLibraryPaperIds,
  indexLibraryPaperText,
  listLibraryPapers,
} from '../../services/library';
import { extractPdfTextByPdfJs } from '../../services/summarySource';
import {
  applyPortableLibraryMetaBackup,
  buildPortableLibraryMetaBackup,
  downloadPortableLibraryMetaBackup,
} from '../../utils/portableDataBackup';
import { resolveSummaryOutputLanguage } from '../../services/summarySource';
import { translateTextMicrosoftFree } from '../../services/translation';
import type { LibraryImportMode, LibrarySettings } from '../../types/library';
import type { ReaderSettings, TranslationProvider } from '../../types/reader';
import {
  buildLanguageOptions,
  buildQaSourceOptions,
  buildRagSourceOptions,
  buildSummaryLanguageOptions,
  buildSummarySourceOptions,
  DEFAULT_BUDDY_PROMPTS,
  resolveModelPreset,
  type PreferencesSectionKey,
} from './readerShared';
import LibraryConfirmDialog from '../literature/components/LibraryConfirmDialog';
import {
  BatchProgressCard,
  SettingsInput,
  SettingsSelect,
} from './readerPreferencesPrimitives';
import {
  countCustomizedBuddyPrompts,
  ReaderPreferencesBuddyPrompts,
} from './readerPreferencesBuddyPrompts';
import { ReaderPreferencesModelsSection } from './readerPreferencesModelsSection';
import { ReaderPreferencesSyncSection } from './readerPreferencesSyncSection';
import { ReaderPreferencesUpdateCard } from './readerPreferencesUpdateCard';
import type {
  ReaderPreferencesLocalizer,
  ReaderPreferencesSectionDescriptor,
  ReaderPreferencesWindowProps,
} from './readerPreferencesTypes';

interface ReaderPreferencesContentProps
  extends Pick<
    ReaderPreferencesWindowProps,
    | 'settings'
    | 'librarySettings'
    | 'zoteroLocalDataDir'
    | 'mineruApiToken'
    | 'embeddingApiKey'
    | 'modelProviders'
    | 'qaModelPresets'
    | 'zoteroApiKey'
    | 'zoteroUserId'
    | 'libraryLoading'
    | 'translating'
    | 'onSettingChange'
    | 'onNativeLibrarySettingsChange'
    | 'onSelectLibraryStorageDir'
    | 'onZoteroLocalDataDirChange'
    | 'onMineruApiTokenChange'
    | 'onEmbeddingApiKeyChange'
    | 'onZoteroApiKeyChange'
    | 'onZoteroUserIdChange'
    | 'onDetectLocalZotero'
    | 'onSelectLocalZoteroDir'
    | 'onReloadLocalZotero'
    | 'onImportLocalZotero'
    | 'onEnrichAllLibraryMetadata'
    | 'onSelectMineruCacheDir'
    | 'onSelectRemotePdfDownloadDir'
    | 'onListLlmModels'
    | 'onTestLlmConnection'
    | 'onModelProviderAdd'
    | 'onModelProviderRemove'
    | 'onModelProviderChange'
    | 'onProviderModelAdd'
    | 'onProviderModelRemove'
    | 'onProviderModelToggle'
    | 'onProviderModelUpdate'
    | 'onTranslate'
    | 'onCancelTranslate'
    | 'onClearTranslations'
    | 'onBatchMineruParse'
    | 'onBatchGenerateSummaries'
    | 'onToggleBatchMineruPause'
    | 'onCancelBatchMineru'
    | 'onToggleBatchSummaryPause'
    | 'onCancelBatchSummary'
    | 'batchMineruRunning'
    | 'batchSummaryRunning'
    | 'batchMineruPaused'
    | 'batchSummaryPaused'
    | 'batchMineruProgress'
    | 'batchSummaryProgress'
  > {
  activeSection: PreferencesSectionKey;
  l: ReaderPreferencesLocalizer;
}

const DEFAULT_LIBRARY_SETTINGS: LibrarySettings = {
  storageDir: '',
  zoteroLocalDataDir: '',
  importMode: 'copy',
  autoRenameFiles: true,
  fileNamingRule: '{author}_{year}_{title}',
  createCategoryFolders: false,
  folderWatchEnabled: false,
  backupEnabled: false,
  preserveOriginalPath: true,
  openAlexEnabled: true,
  openAlexApiKey: '',
  openAlexMailto: '',
};

export function buildReaderPreferencesSections(
  l: ReaderPreferencesLocalizer,
): ReaderPreferencesSectionDescriptor[] {
  return [
    {
      key: 'general',
      title: l('通用与外观', 'General & Appearance'),
      description: l(
        '主题、字体、字号与语言设置',
        'Theme, font family, font size, and language',
      ),
      icon: <Settings2 className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      key: 'library',
      title: l('文库与 Zotero', 'Library & Zotero'),
      description: l('Zotero、本地路径和 PDF 来源', 'Zotero, local paths, and PDF sources'),
      icon: <Library className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      key: 'sync',
      title: l('云同步 (GitHub)', 'Cloud Sync (GitHub)'),
      description: l('多机同步文献、笔记、图谱与 PDF', 'Multi-device sync via GitHub private repo'),
      icon: <Cloud className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      key: 'translation',
      title: l('翻译', 'Translation'),
      description: l(
        '标题与划词翻译',
        'Title and selection translation',
      ),
      icon: <Languages className="h-4 w-4" strokeWidth={1.75} />,
    },
    {
      key: 'models',
      title: l('AI 模型', 'AI Models'),
      description: l(
        '模型预设与功能绑定',
        'Model presets and role bindings',
      ),
      icon: <Cpu className="h-4 w-4" strokeWidth={1.75} />,
    },
    {
      key: 'summaryQa',
      title: l('概览与问答', 'Overview & QA'),
      description: l(
        '概览语言与批量生成',
        'Overview language and batch generation',
      ),
      icon: <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />,
    },
    {
      key: 'updates',
      title: l('版本与更新', 'Version & Updates'),
      description: l(
        '检查 GitHub Releases 新版本与安装更新',
        'Check GitHub Releases and install updates',
      ),
      icon: <RefreshCw className="h-4 w-4" strokeWidth={1.8} />,
    },
  ];
}

function SystemFontPicker({
  value,
  onChange,
  placeholder,
  defaultLabel,
}: {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder: string;
  defaultLabel: string;
}) {
  const [fonts, setFonts] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void listSystemFonts().then((list) => {
      if (active) setFonts(list);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event: PointerEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    return () => window.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const filteredFonts = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return fonts.slice(0, 180);
    return fonts.filter((name) => name.toLowerCase().includes(keyword)).slice(0, 180);
  }, [fonts, query]);

  return (
    <div ref={wrapperRef} className="relative w-72 max-w-[60%]">
      <div className="relative flex items-center">
        <input
          id="pref-font-family"
          type="text"
          value={open ? query : value}
          onFocus={() => {
            setQuery('');
            setOpen(true);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              onChange(query.trim());
              setOpen(false);
            } else if (event.key === 'Escape') {
              event.preventDefault();
              setQuery('');
              setOpen(false);
            }
          }}
          placeholder={value || placeholder}
          className="pq-input h-8 w-full pl-2.5 pr-12 text-pq-base"
        />
        <div className="absolute right-1 flex items-center">
          {value ? (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setQuery('');
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--pq-text-faint)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
              aria-label="Reset font"
            >
              <X className="h-3 w-3" strokeWidth={2} />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setOpen((prev) => !prev);
            }}
            className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--pq-text-faint)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
            aria-label="Toggle fonts list"
          >
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.8} />
          </button>
        </div>
      </div>

      {open ? (
        <div className="pq-acrylic absolute right-0 top-[calc(100%+4px)] z-50 max-h-64 w-full overflow-y-auto p-1">
          <button
            type="button"
            onClick={() => {
              onChange('');
              setQuery('');
              setOpen(false);
            }}
            className={clsx(
              'flex w-full items-center justify-between rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base transition-colors',
              !value
                ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
            )}
          >
            <span>{defaultLabel}</span>
            {!value ? <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} /> : null}
          </button>
          {filteredFonts.map((fontName) => {
            const active = value === fontName;
            return (
              <button
                key={fontName}
                type="button"
                onClick={() => {
                  onChange(fontName);
                  setQuery('');
                  setOpen(false);
                }}
                style={{ fontFamily: `"${fontName}", system-ui, sans-serif` }}
                className={clsx(
                  'flex w-full items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] px-2.5 py-1.5 text-left text-pq-base transition-colors',
                  active
                    ? 'bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                    : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
                )}
              >
                <span className="truncate">{fontName}</span>
                {active ? <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} /> : null}
              </button>
            );
          })}
          {filteredFonts.length === 0 ? (
            <div className="px-2.5 py-2 text-pq-sm text-[var(--pq-text-faint)]">
              {fonts.length === 0 ? '...' : query}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function FulltextIndexPrefsGroup({ l }: { l: (zh: string, en: string) => string }) {
  const [total, setTotal] = useState(0);
  const [indexed, setIndexed] = useState(0);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [statusText, setStatusText] = useState('');
  const cancelRef = useRef(false);

  const refreshCounts = async () => {
    const [papers, ids] = await Promise.all([
      listLibraryPapers({ sortBy: 'manual', sortDirection: 'asc', limit: 5000 }),
      getIndexedLibraryPaperIds(),
    ]);
    const pdfPapers = papers.filter((paper) =>
      paper.attachments.some((att) => att.kind === 'pdf' && att.storedPath && !att.missing),
    );
    const idSet = new Set(ids);
    setTotal(pdfPapers.length);
    setIndexed(pdfPapers.filter((paper) => idSet.has(paper.id)).length);
    return { pdfPapers, idSet };
  };

  useEffect(() => {
    void refreshCounts();
  }, []);

  const handleBuildIndex = async () => {
    if (running) return;
    cancelRef.current = false;
    setRunning(true);
    setStatusText('');
    try {
      const { pdfPapers, idSet } = await refreshCounts();
      const pending = pdfPapers.filter((paper) => !idSet.has(paper.id));
      if (pending.length === 0) {
        setStatusText(l('全部 PDF 已建立正文索引。', 'All PDFs are already indexed.'));
        return;
      }
      setProgress({ done: 0, total: pending.length });
      let okCount = 0;
      for (let i = 0; i < pending.length; i += 1) {
        if (cancelRef.current) break;
        const paper = pending[i];
        const att = paper.attachments.find((item) => item.kind === 'pdf' && item.storedPath && !item.missing);
        if (att?.storedPath) {
          try {
            const bytes = await loadPdfBinary({ kind: 'local-path', path: att.storedPath });
            if (bytes) {
              const text = await extractPdfTextByPdfJs(bytes);
              if (text.trim()) {
                const res = await indexLibraryPaperText(paper.id, text);
                if (res.ok) okCount += 1;
              }
            }
          } catch {
            // Skip unreadable PDF without stopping the batch.
          }
        }
        setProgress({ done: i + 1, total: pending.length });
      }
      await refreshCounts();
      setStatusText(
        cancelRef.current
          ? l(`已停止，本次新增 ${okCount} 篇索引。`, `Stopped after indexing ${okCount} PDF(s).`)
          : l(`已完成，本次新增 ${okCount} 篇索引。`, `Done. Indexed ${okCount} PDF(s).`),
      );
    } finally {
      setRunning(false);
      setProgress(null);
    }
  };

  return (
    <CollapsiblePrefsGroup title={l('PDF 正文离线索引（免 API）', 'Offline PDF Full-Text Index')}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-pq-sm text-[var(--pq-text-muted)]">
            {l(`已索引 ${indexed} / ${total} 篇 PDF`, `${indexed} / ${total} PDFs indexed`)}
          </span>
          <div className="flex items-center gap-2">
            {running ? (
              <button
                type="button"
                onClick={() => {
                  cancelRef.current = true;
                }}
                className="pq-button h-7 px-2.5 text-pq-sm"
              >
                {l('停止', 'Stop')}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleBuildIndex()}
                className="pq-button h-7 px-2.5 text-pq-sm"
              >
                {l('建立缺失索引', 'Index Unindexed PDFs')}
              </button>
            )}
          </div>
        </div>
        {progress ? (
          <div className="text-pq-sm text-[var(--pq-text-faint)]">
            {l(`索引中 ${progress.done} / ${progress.total}…`, `Indexing ${progress.done} / ${progress.total}…`)}
          </div>
        ) : statusText ? (
          <div className="text-pq-sm text-[var(--pq-success)]">{statusText}</div>
        ) : null}
        <div className="text-pq-xs text-[var(--pq-text-faint)]">
          {l(
            '打开 PDF 时也会自动后台写入本地 SQLite FTS5，搜索栏 / 可直接检索正文片段。',
            'Opened PDFs are also indexed automatically into local SQLite FTS5 for instant / body search.',
          )}
        </div>
      </div>
    </CollapsiblePrefsGroup>
  );
}

function CollapsiblePrefsGroup({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string;
  summary?: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-t border-[var(--pq-border-subtle)] pt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-9 w-full items-center justify-between gap-2 rounded-[var(--pq-radius-sm)] px-1.5 text-left transition-colors hover:bg-[var(--pq-hover)]"
      >
        <span className="flex min-w-0 items-center gap-1.5 text-pq-base font-medium text-[var(--pq-text)]">
          <ChevronRight
            className={clsx(
              'h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)] transition-transform duration-150',
              open && 'rotate-90',
            )}
            strokeWidth={2}
          />
          <span className="truncate">{title}</span>
        </span>
        {summary ? (
          <span className="shrink-0 truncate text-pq-sm text-[var(--pq-text-faint)]">{summary}</span>
        ) : null}
      </button>
      {open ? <div className="pq-fade-in mt-2 space-y-3 pl-5 pr-1 pb-2">{children}</div> : null}
    </div>
  );
}

function LibraryColumnsEditor({
  columns,
  customColumns,
  onChangeColumns,
  onChangeCustomColumns,
  l,
}: {
  columns: ReaderSettings['libraryVisibleColumns'];
  customColumns: ReaderSettings['libraryCustomColumns'];
  onChangeColumns: (next: ReaderSettings['libraryVisibleColumns']) => void;
  onChangeCustomColumns: (next: ReaderSettings['libraryCustomColumns']) => void;
  l: ReaderPreferencesLocalizer;
}) {
  const [dragKey, setDragKey] = useState<ReaderSettings['libraryVisibleColumns'][number] | null>(null);
  const [dropState, setDropState] = useState<{
    key: ReaderSettings['libraryVisibleColumns'][number];
    position: 'before' | 'after';
  } | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<ReaderSettings['libraryCustomColumns'][number]['type']>('select');
  const [newOptionsText, setNewOptionsText] = useState('');
  const [newFilterable, setNewFilterable] = useState(true);
  const [editingOptionsId, setEditingOptionsId] = useState<string | null>(null);
  const [editingOptionsText, setEditingOptionsText] = useState('');

  const typeLabel = (type: ReaderSettings['libraryCustomColumns'][number]['type']) => {
    if (type === 'number') return l('数字', 'Number');
    if (type === 'select') return l('单选', 'Select');
    if (type === 'tags') return l('多选', 'Tags');
    if (type === 'checkbox') return l('勾选', 'Check');
    return l('文本', 'Text');
  };

  const builtinColCatalog: Array<{ key: ReaderSettings['libraryVisibleColumns'][number]; label: string }> = [
    { key: 'authors', label: l('作者', 'Authors') },
    { key: 'venue', label: l('会议 / 期刊', 'Venue') },
    { key: 'tags', label: l('标签', 'Tags') },
    { key: 'citations', label: l('引用数', 'Citations') },
    { key: 'year', label: l('年份', 'Year') },
    { key: 'doi', label: 'DOI' },
    { key: 'keywords', label: l('关键词', 'Keywords') },
    { key: 'importedAt', label: l('添加时间', 'Added') },
    { key: 'lastReadAt', label: l('最近阅读', 'Last Read') },
    { key: 'readingProgress', label: l('阅读进度', 'Progress') },
    { key: 'source', label: l('来源', 'Source') },
    { key: 'abstract', label: l('摘要', 'Abstract') },
    { key: 'userNote', label: l('备注', 'Note') },
  ];
  const customColCatalog = customColumns.map((col) => ({
    key: `custom:${col.id}` as ReaderSettings['libraryVisibleColumns'][number],
    label: col.name,
    custom: col,
  }));
  const tableColCatalog = [
    ...builtinColCatalog,
    ...customColCatalog.map(({ key, label }) => ({ key, label })),
  ];
  const customByKey = new Map(customColCatalog.map((item) => [item.key, item.custom]));
  const inlineFlagCatalog: Array<{ key: ReaderSettings['libraryVisibleColumns'][number]; label: string }> = [
    { key: 'ccf', label: l('会议与期刊分级', 'Venue rankings') },
    { key: 'overview', label: l('概览标记', 'Overview') },
    { key: 'readStatus', label: l('阅读状态', 'Read Status') },
  ];
  const labelByKey = new Map(tableColCatalog.map((item) => [item.key, item.label]));
  const activeTableCols = columns.filter((key) => labelByKey.has(key));
  const activeFlags = columns.filter((key) => inlineFlagCatalog.some((f) => f.key === key));
  const inactiveTableCols = tableColCatalog.filter((item) => !activeTableCols.includes(item.key));

  const commitOrder = (nextTableCols: typeof activeTableCols, nextFlags = activeFlags) => {
    onChangeColumns(['title', ...nextTableCols, ...nextFlags]);
  };

  const handleCreateCustomColumn = () => {
    const trimmedName = newName.trim();
    if (!trimmedName) return;
    const id = `col-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const options =
      newType === 'select' || newType === 'tags'
        ? Array.from(
            new Set(
              newOptionsText
                .split(/[,，、\n]/)
                .map((s) => s.trim())
                .filter(Boolean),
            ),
          )
        : undefined;
    const nextCol: ReaderSettings['libraryCustomColumns'][number] = {
      id,
      name: trimmedName,
      type: newType,
      options: options && options.length > 0 ? options : undefined,
      filterable:
        (newType === 'select' || newType === 'tags' || newType === 'checkbox') && newFilterable,
    };
    onChangeCustomColumns([...customColumns, nextCol]);
    commitOrder([...activeTableCols, `custom:${id}`]);
    setNewName('');
    setNewOptionsText('');
    setCreating(false);
  };

  const handleDeleteCustomColumn = (colId: string) => {
    const colKey = `custom:${colId}` as ReaderSettings['libraryVisibleColumns'][number];
    onChangeCustomColumns(customColumns.filter((c) => c.id !== colId));
    commitOrder(activeTableCols.filter((k) => k !== colKey));
  };

  const handleDrop = (targetKey: ReaderSettings['libraryVisibleColumns'][number], position: 'before' | 'after') => {
    if (!dragKey || dragKey === targetKey) {
      setDragKey(null);
      setDropState(null);
      return;
    }
    const withoutDragged = activeTableCols.filter((k) => k !== dragKey);
    const targetIdx = withoutDragged.indexOf(targetKey);
    if (targetIdx < 0) {
      setDragKey(null);
      setDropState(null);
      return;
    }
    const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx;
    withoutDragged.splice(insertIdx, 0, dragKey);
    commitOrder(withoutDragged);
    setDragKey(null);
    setDropState(null);
  };

  return (
    <div className="space-y-3">
      <div className="divide-y divide-[var(--pq-border-subtle)] overflow-hidden rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)]">
        <div className="flex h-8 items-center px-2.5 text-pq-sm text-[var(--pq-text-muted)]">
          <span className="font-medium text-[var(--pq-text)]">{l('标题（固定首列）', 'Title (fixed)')}</span>
        </div>
        {activeTableCols.map((key) => {
          const isDragging = dragKey === key;
          const showBefore = dropState?.key === key && dropState.position === 'before';
          const showAfter = dropState?.key === key && dropState.position === 'after';
          const customCol = customByKey.get(key);
          const canFilter =
            customCol && (customCol.type === 'select' || customCol.type === 'tags' || customCol.type === 'checkbox');
          const hasOptions = customCol && (customCol.type === 'select' || customCol.type === 'tags');

          return (
            <div key={key} className="relative">
              <div
                draggable
                onDragStart={(event) => {
                  setDragKey(key);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', key);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  event.dataTransfer.dropEffect = 'move';
                  const rect = event.currentTarget.getBoundingClientRect();
                  const position = event.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
                  setDropState({ key, position });
                }}
                onDragLeave={() => {
                  setDropState((current) => (current?.key === key ? null : current));
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const rect = event.currentTarget.getBoundingClientRect();
                  const position = event.clientY - rect.top < rect.height / 2 ? 'before' : 'after';
                  handleDrop(key, position);
                }}
                onDragEnd={() => {
                  setDragKey(null);
                  setDropState(null);
                }}
                className={clsx(
                  'relative flex h-8 items-center justify-between gap-2 px-2.5 text-pq-sm transition-opacity select-none hover:bg-[var(--pq-hover)]',
                  isDragging && 'opacity-40',
                )}
              >
                {showBefore ? (
                  <div className="pointer-events-none absolute -top-[1px] left-0 right-0 z-10 h-[2px] bg-[var(--pq-accent)]" />
                ) : null}
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <GripVertical className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
                  <span className="truncate font-medium text-[var(--pq-text)]">
                    {labelByKey.get(key)}
                  </span>
                  {customCol ? (
                    <span className="shrink-0 rounded-[var(--pq-radius-sm)] bg-[var(--pq-surface-2)] px-1 text-pq-xs text-[var(--pq-text-faint)]">
                      {typeLabel(customCol.type)}
                    </span>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {hasOptions ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (editingOptionsId === customCol.id) {
                          setEditingOptionsId(null);
                        } else {
                          setEditingOptionsId(customCol.id);
                          setEditingOptionsText((customCol.options ?? []).join(', '));
                        }
                      }}
                      className="rounded-[var(--pq-radius-sm)] bg-transparent px-1.5 py-0.5 text-pq-xs text-[var(--pq-text-muted)] hover:bg-[var(--pq-surface-2)] hover:text-[var(--pq-text)]"
                    >
                      {l('选项', 'Opts')}
                    </button>
                  ) : null}
                  {canFilter ? (
                    <button
                      type="button"
                      aria-pressed={Boolean(customCol.filterable)}
                      onClick={() =>
                        onChangeCustomColumns(
                          customColumns.map((c) =>
                            c.id === customCol.id ? { ...c, filterable: !c.filterable } : c,
                          ),
                        )
                      }
                      className={clsx(
                        'rounded-[var(--pq-radius-sm)] border px-1.5 py-0.5 text-pq-xs transition-colors',
                        customCol.filterable
                          ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                          : 'border-[var(--pq-border)] bg-transparent text-[var(--pq-text-faint)] hover:text-[var(--pq-text)]',
                      )}
                    >
                      {l('筛选', 'Filter')}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() =>
                      customCol
                        ? handleDeleteCustomColumn(customCol.id)
                        : commitOrder(activeTableCols.filter((k) => k !== key))
                    }
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--pq-radius-sm)] bg-transparent text-[var(--pq-text-faint)] hover:bg-[var(--pq-surface-2)] hover:text-[var(--pq-danger)]"
                    title={customCol ? l('删除自定义列', 'Delete column') : l('隐藏列', 'Remove')}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                {showAfter ? (
                  <div className="pointer-events-none absolute -bottom-[1px] left-0 right-0 z-10 h-[2px] bg-[var(--pq-accent)]" />
                ) : null}
              </div>

              {customCol && editingOptionsId === customCol.id ? (
                <div className="flex items-center gap-1.5 border-t border-[var(--pq-border-subtle)] bg-[var(--pq-surface-2)] px-2.5 py-1.5">
                  <input
                    value={editingOptionsText}
                    onChange={(event) => setEditingOptionsText(event.target.value)}
                    placeholder={l('预设选项，逗号分隔', 'Options, comma-separated')}
                    className="h-6 min-w-0 flex-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm text-[var(--pq-text)] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const options = Array.from(
                        new Set(
                          editingOptionsText
                            .split(/[,，、\n]/)
                            .map((s) => s.trim())
                            .filter(Boolean),
                        ),
                      );
                      onChangeCustomColumns(
                        customColumns.map((c) =>
                          c.id === customCol.id ? { ...c, options: options.length > 0 ? options : undefined } : c,
                        ),
                      );
                      setEditingOptionsId(null);
                    }}
                    className="h-6 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2 text-pq-xs font-medium text-[var(--pq-accent-text)]"
                  >
                    {l('保存', 'Save')}
                  </button>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {inactiveTableCols.map((col) => (
          <button
            key={col.key}
            type="button"
            onClick={() => commitOrder([...activeTableCols, col.key])}
            className="inline-flex h-7 items-center gap-1 rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border-strong)] bg-transparent px-2 text-pq-sm text-[var(--pq-text-muted)] hover:border-[var(--pq-accent)] hover:text-[var(--pq-accent)]"
          >
            <Plus className="h-3 w-3" />
            <span>{col.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="inline-flex h-7 items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-2.5 text-pq-sm font-medium text-[var(--pq-accent)] hover:opacity-90"
        >
          <Plus className="h-3 w-3" />
          <span>{l('自定义字段', 'Custom Field')}</span>
        </button>
      </div>

      {creating ? (
        <div className="space-y-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-2)] p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder={l('字段名，如：复现状态', 'Field name')}
              className="h-7 min-w-[140px] flex-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm text-[var(--pq-text)] outline-none"
            />
            <select
              value={newType}
              onChange={(event) => setNewType(event.target.value as typeof newType)}
              className="h-7 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm text-[var(--pq-text)] outline-none"
            >
              <option value="select">{l('单选分类', 'Select')}</option>
              <option value="tags">{l('多选标签', 'Tags')}</option>
              <option value="text">{l('文本', 'Text')}</option>
              <option value="number">{l('数字', 'Number')}</option>
              <option value="checkbox">{l('勾选', 'Checkbox')}</option>
            </select>
          </div>
          {newType === 'select' || newType === 'tags' ? (
            <input
              value={newOptionsText}
              onChange={(event) => setNewOptionsText(event.target.value)}
              placeholder={
                newType === 'select'
                  ? l('可选分类（逗号分隔），如：未复现, 复现中, 已复现', 'Options, comma-separated')
                  : l('预设标签（可留空，后续慢慢添加）', 'Optional preset tags, comma-separated')
              }
              className="h-7 w-full rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-pq-sm text-[var(--pq-text)] outline-none"
            />
          ) : null}
          <div className="flex items-center justify-between gap-2">
            {newType === 'select' || newType === 'tags' || newType === 'checkbox' ? (
              <label className="flex items-center gap-1.5 text-pq-sm text-[var(--pq-text-muted)]">
                <input
                  type="checkbox"
                  checked={newFilterable}
                  onChange={(event) => setNewFilterable(event.target.checked)}
                  className="h-3.5 w-3.5 accent-[var(--pq-accent)]"
                />
                <span>{l('加入筛选', 'Add to Filter')}</span>
              </label>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCreating(false)}
                className="h-7 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-pq-sm text-[var(--pq-text-muted)]"
              >
                {l('取消', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={!newName.trim()}
                onClick={handleCreateCustomColumn}
                className="h-7 rounded-[var(--pq-radius-sm)] bg-[var(--pq-accent)] px-2.5 text-pq-sm font-medium text-[var(--pq-accent-text)] disabled:opacity-40"
              >
                {l('添加', 'Add')}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {inlineFlagCatalog.map((flag) => {
          const active = activeFlags.includes(flag.key);
          return (
            <button
              key={flag.key}
              type="button"
              aria-pressed={active}
              onClick={() => {
                const nextFlags = active
                  ? activeFlags.filter((k) => k !== flag.key)
                  : [...activeFlags, flag.key];
                commitOrder(activeTableCols, nextFlags);
              }}
              className={clsx(
                'rounded-[var(--pq-radius-sm)] border px-2.5 py-1 text-pq-sm transition-colors',
                active
                  ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)] font-medium text-[var(--pq-accent)]'
                  : 'border-[var(--pq-border)] bg-transparent text-[var(--pq-text-muted)] hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]',
              )}
            >
              {flag.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PrefSwitch({
  id,
  checked,
  onChange,
}: {
  id?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="pq-switch"
    >
      <span className="pq-switch-thumb" />
    </button>
  );
}

export function ReaderPreferencesContent({
  activeSection,
  l,
  settings,
  librarySettings,
  zoteroLocalDataDir,
  mineruApiToken,
  embeddingApiKey,
  modelProviders,
  qaModelPresets,
  zoteroApiKey,
  zoteroUserId,
  libraryLoading,
  translating = false,
  onSettingChange,
  onNativeLibrarySettingsChange,
  onSelectLibraryStorageDir,
  onZoteroLocalDataDirChange,
  onMineruApiTokenChange,
  onEmbeddingApiKeyChange,
  onZoteroApiKeyChange,
  onZoteroUserIdChange,
  onDetectLocalZotero,
  onSelectLocalZoteroDir,
  onReloadLocalZotero,
  onImportLocalZotero,
  onEnrichAllLibraryMetadata,
  onSelectMineruCacheDir,
  onSelectRemotePdfDownloadDir,
  onListLlmModels,
  onTestLlmConnection,
  onModelProviderAdd,
  onModelProviderRemove,
  onModelProviderChange,
  onProviderModelAdd,
  onProviderModelRemove,
  onProviderModelToggle,
  onProviderModelUpdate,
  onTranslate,
  onCancelTranslate,
  onClearTranslations,
  onBatchMineruParse,
  onBatchGenerateSummaries,
  onToggleBatchMineruPause,
  onCancelBatchMineru,
  onToggleBatchSummaryPause,
  onCancelBatchSummary,
  batchMineruRunning = false,
  batchSummaryRunning = false,
  batchMineruPaused = false,
  batchSummaryPaused = false,
  batchMineruProgress,
  batchSummaryProgress,
}: ReaderPreferencesContentProps) {
  const languageOptions = buildLanguageOptions(settings.uiLanguage);
  const summaryLanguageOptions = buildSummaryLanguageOptions(settings.uiLanguage);
  const summarySourceOptions = buildSummarySourceOptions(settings.uiLanguage);
  const qaSourceOptions = buildQaSourceOptions(settings.uiLanguage);
  const ragSourceOptions = buildRagSourceOptions(settings.uiLanguage);
  const resolvedSummaryLanguage = resolveSummaryOutputLanguage(settings);
  const activeSummaryPreset = resolveModelPreset(
    qaModelPresets,
    settings.summaryModelPresetId,
  );
  const canTriggerTranslate = Boolean(onTranslate);
  const canCancelTranslate = Boolean(onCancelTranslate);
  const canClearTranslations = Boolean(onClearTranslations);
  const [msTestBusy, setMsTestBusy] = useState(false);
  const [msTestResult, setMsTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [backupStatus, setBackupStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const handleTestMicrosoftTranslate = async () => {
    setMsTestBusy(true);
    setMsTestResult(null);
    try {
      const sample = 'ReadEx supports free Microsoft translation with $E = mc^2$.';
      const output = await translateTextMicrosoftFree({
        sourceLanguage: 'English',
        targetLanguage: settings.translationTargetLanguage,
        text: sample,
      });
      setMsTestResult({
        ok: true,
        text: output || l('连接成功，但返回为空', 'Connected, empty output'),
      });
    } catch (error) {
      setMsTestResult({
        ok: false,
        text: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setMsTestBusy(false);
    }
  };

  const translationProviderOptions: Array<{
    value: TranslationProvider;
    title: string;
    description: string;
  }> = [
    {
      value: 'microsoft-free',
      title: l('微软免费翻译（免 Key）', 'Microsoft Free (No Key)'),
      description: l(
        '类似 Zotero 翻译，免配置 API Key、自动保护 LaTeX 公式、快速免费。',
        'Like Zotero Translate: no API key needed, protects LaTeX formulas, fast and free.',
      ),
    },
    {
      value: 'openai',
      title: l('AI 大模型（OpenAI 兼容）', 'AI Model (OpenAI-Compatible)'),
      description: l(
        '使用你在「AI 模型」中配置的模型预设，适合高精度学术润色。',
        'Uses your configured preset in AI Models for high-nuance academic translation.',
      ),
    },
  ];

  const activeLibrarySettings = librarySettings ?? DEFAULT_LIBRARY_SETTINGS;
  const updateLibrarySetting = <Key extends keyof LibrarySettings>(
    key: Key,
    value: LibrarySettings[Key],
  ) => {
    onNativeLibrarySettingsChange({ [key]: value } as Partial<LibrarySettings>);
  };

  const themeMode = useThemeStore((state) => state.mode);
  const resolved = useThemeStore((state) => state.resolved);
  const setThemeMode = useThemeStore((state) => state.setMode);
  const [confirmResetPromptOpen, setConfirmResetPromptOpen] = useState(false);
  const [fontSizeDraft, setFontSizeDraft] = useState(String(settings.uiFontSize));
  const [customOverviewLangOpen, setCustomOverviewLangOpen] = useState(false);
  const [customOverviewLangDraft, setCustomOverviewLangDraft] = useState('');

  useEffect(() => {
    setFontSizeDraft(String(settings.uiFontSize));
  }, [settings.uiFontSize]);

  const commitFontSizeDraft = () => {
    const parsed = Math.round(Number(fontSizeDraft));
    const clamped = Number.isFinite(parsed) && fontSizeDraft.trim() !== ''
      ? Math.min(24, Math.max(11, parsed))
      : 14;
    setFontSizeDraft(String(clamped));
    if (clamped !== settings.uiFontSize) {
      onSettingChange('uiFontSize', clamped);
    }
  };

  const resetAllBuddyPrompts = () => {
    onSettingChange('buddySystemPrompt', '');
    onSettingChange('buddyPrompts', {
      ...DEFAULT_BUDDY_PROMPTS,
      lenses: { ...DEFAULT_BUDDY_PROMPTS.lenses },
    });
  };

  const handleRequestResetBuddyPrompt = () => {
    try {
      const raw = localStorage.getItem('readit-skip-confirm-v1');
      const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
      if (map['reset-buddy-prompt']) {
        resetAllBuddyPrompts();
        return;
      }
    } catch {
      // ignore
    }
    setConfirmResetPromptOpen(true);
  };

  const handleConfirmResetBuddyPrompt = (dontAskAgain: boolean) => {
    if (dontAskAgain) {
      try {
        const raw = localStorage.getItem('readit-skip-confirm-v1');
        const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
        map['reset-buddy-prompt'] = true;
        localStorage.setItem('readit-skip-confirm-v1', JSON.stringify(map));
      } catch {
        // ignore
      }
    }
    resetAllBuddyPrompts();
    setConfirmResetPromptOpen(false);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {activeSection === 'general' ? (
        <div className="space-y-5">
          <div>
            <div className="mb-2 text-pq-sm font-medium text-[var(--pq-text-muted)]">
              {l('界面风格预设', 'Interface Preset')}
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {([
                {
                  id: 'current' as const,
                  title: l('默认', 'Default'),
                  desc: l('纸灰 · 墨蓝', 'Gray · Blue'),
                  shell: resolved === 'dark' ? '#181817' : '#efefec',
                  canvas: resolved === 'dark' ? '#1d1d1b' : '#ffffff',
                  accent: resolved === 'dark' ? '#6ea1ce' : '#275780',
                },
                {
                  id: 'precision' as const,
                  title: l('黑白', 'Mono'),
                  desc: l('冷灰 · 炭黑', 'Cool · Black'),
                  shell: resolved === 'dark' ? '#101114' : '#f0f0f3',
                  canvas: resolved === 'dark' ? '#14161a' : '#ffffff',
                  accent: resolved === 'dark' ? '#f0f2f5' : '#18181b',
                },
                {
                  id: 'editorial' as const,
                  title: l('暖纸', 'Warm'),
                  desc: l('米白 · 砖红', 'Ivory · Red'),
                  shell: resolved === 'dark' ? '#1a1714' : '#efeae0',
                  canvas: resolved === 'dark' ? '#211d18' : '#fdfbf7',
                  accent: resolved === 'dark' ? '#d47c60' : '#9e472d',
                },
                {
                  id: 'forest' as const,
                  title: l('墨绿', 'Green'),
                  desc: l('白底 · 松绿', 'Paper · Green'),
                  shell: resolved === 'dark' ? '#141816' : '#f0f0ed',
                  canvas: resolved === 'dark' ? '#191f1c' : '#ffffff',
                  accent: resolved === 'dark' ? '#6db392' : '#2f6b53',
                },
                {
                  id: 'nord' as const,
                  title: l('雾蓝', 'Slate'),
                  desc: l('浅灰 · 钢蓝', 'Gray · Slate'),
                  shell: resolved === 'dark' ? '#181c24' : '#edeff2',
                  canvas: resolved === 'dark' ? '#1f2530' : '#ffffff',
                  accent: resolved === 'dark' ? '#7aa4d4' : '#3b6790',
                },
                {
                  id: 'plum' as const,
                  title: l('琥珀', 'Amber'),
                  desc: l('暖灰 · 琥珀', 'Stone · Amber'),
                  shell: resolved === 'dark' ? '#191612' : '#efece6',
                  canvas: resolved === 'dark' ? '#211d17' : '#ffffff',
                  accent: resolved === 'dark' ? '#d4a054' : '#9c651c',
                },
              ]).map((styleOpt) => {
                const active = settings.uiStyle === styleOpt.id;
                const lineTone = resolved === 'dark' ? 'bg-white/20' : 'bg-black/15';
                const headingTone = resolved === 'dark' ? 'bg-white/25' : 'bg-black/20';
                const faintTone = resolved === 'dark' ? 'bg-white/10' : 'bg-black/10';
                return (
                  <button
                    key={styleOpt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSettingChange('uiStyle', styleOpt.id)}
                    className={clsx(
                      'group flex flex-col overflow-hidden rounded-[var(--pq-radius-md)] border text-left transition-colors',
                      active
                        ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-soft)]'
                        : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] hover:border-[var(--pq-border-strong)]',
                    )}
                  >
                    <div
                      className="flex h-12 w-full border-b border-[var(--pq-border-subtle)] p-1.5"
                      style={{ backgroundColor: styleOpt.shell }}
                    >
                      <div className="flex w-5 flex-col gap-1 pr-1">
                        <span className="h-1.5 w-full rounded-[var(--pq-radius-sm)]" style={{ backgroundColor: styleOpt.accent }} />
                        <span className={clsx('h-1 w-3 rounded-[var(--pq-radius-sm)]', lineTone)} />
                        <span className={clsx('h-1 w-4 rounded-[var(--pq-radius-sm)]', lineTone)} />
                      </div>
                      <div
                        className="flex-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] p-1"
                        style={{ backgroundColor: styleOpt.canvas }}
                      >
                        <div className={clsx('h-1.5 w-8 rounded-[var(--pq-radius-sm)]', headingTone)} />
                        <div className={clsx('mt-1 h-1 w-12 rounded-[var(--pq-radius-sm)]', faintTone)} />
                        <div className="mt-1.5 h-2 w-6 rounded-[var(--pq-radius-sm)]" style={{ backgroundColor: styleOpt.accent }} />
                      </div>
                    </div>
                    <div className="px-2.5 py-2">
                      <div className="text-pq-sm font-medium text-[var(--pq-text)]">{styleOpt.title}</div>
                      <div className="mt-0.5 text-pq-xs text-[var(--pq-text-faint)]">{styleOpt.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
            <div className="flex items-center justify-between gap-6 py-3">
              <span className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('导航位置', 'Navigation Layout')}
              </span>
              <Segmented
                value={settings.navLayout}
                onChange={(next) => onSettingChange('navLayout', next)}
                options={[
                  { value: 'top', label: l('顶部', 'Top') },
                  { value: 'left', label: l('左侧', 'Left') },
                ]}
              />
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-theme-mode" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('明暗模式', 'Theme')}
              </label>
              <select
                id="pref-theme-mode"
                value={themeMode}
                onChange={(event) =>
                  setThemeMode(event.target.value as 'light' | 'dark' | 'system')
                }
                className="pq-input h-8 w-44 px-2.5 text-pq-base"
              >
                <option value="system">{l('跟随系统', 'System')}</option>
                <option value="light">{l('浅色', 'Light')}</option>
                <option value="dark">{l('深色', 'Dark')}</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-font-family" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('字体', 'Font Family')}
              </label>
              <SystemFontPicker
                value={settings.uiFontFamily}
                onChange={(nextValue) => onSettingChange('uiFontFamily', nextValue)}
                placeholder={l('系统默认（点击选择或搜索）', 'System default (click to pick)')}
                defaultLabel={l('系统默认', 'System default')}
              />
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-font-size" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('字号 (px)', 'Font Size (px)')}
              </label>
              <input
                id="pref-font-size"
                type="number"
                min={11}
                max={24}
                step={1}
                value={fontSizeDraft}
                onChange={(event) => {
                  const raw = event.target.value;
                  setFontSizeDraft(raw);
                  if (raw.trim() === '') return;
                  const parsed = Math.round(Number(raw));
                  if (Number.isFinite(parsed) && parsed >= 11 && parsed <= 24) {
                    onSettingChange('uiFontSize', parsed);
                  }
                }}
                onBlur={commitFontSizeDraft}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.currentTarget.blur();
                  }
                }}
                className="pq-input h-8 w-24 px-2.5 text-pq-base tabular-nums"
              />
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-ui-language" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('语言', 'Language')}
              </label>
              <select
                id="pref-ui-language"
                value={settings.uiLanguage}
                onChange={(event) =>
                  onSettingChange('uiLanguage', event.target.value as ReaderSettings['uiLanguage'])
                }
                className="pq-input h-8 w-44 px-2.5 text-pq-base"
              >
                <option value="zh-CN">简体中文</option>
                <option value="en-US">English</option>
              </select>
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-pdf-shadow" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('PDF 页面阴影', 'PDF Page Shadow')}
              </label>
              <PrefSwitch
                id="pref-pdf-shadow"
                checked={settings.softPageShadow}
                onChange={(next) => onSettingChange('softPageShadow', next)}
              />
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-pdf-dark-invert" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('黑夜模式反色 PDF', 'Invert PDF in Dark Mode')}
              </label>
              <PrefSwitch
                id="pref-pdf-dark-invert"
                checked={settings.invertPdfInDarkMode}
                onChange={(next) => onSettingChange('invertPdfInDarkMode', next)}
              />
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-enable-animations" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('界面动画', 'Interface Animations')}
              </label>
              <PrefSwitch
                id="pref-enable-animations"
                checked={settings.enableAnimations}
                onChange={(next) => onSettingChange('enableAnimations', next)}
              />
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-http-proxy" className="shrink-0 text-pq-base font-medium text-[var(--pq-text)]">
                {l('网络代理', 'HTTP Proxy')}
              </label>
              <div className="flex items-center gap-2">
                {/^:?\d{1,5}$/.test(settings.httpProxyUrl.trim()) ? (
                  <span className="font-mono text-pq-xs text-[var(--pq-text-faint)]">
                    http://127.0.0.1:{settings.httpProxyUrl.trim().replace(/^:/, '')}
                  </span>
                ) : null}
                <input
                  id="pref-http-proxy"
                  value={settings.httpProxyUrl}
                  onChange={(event) => onSettingChange('httpProxyUrl', event.target.value)}
                  placeholder={l('留空跟随系统，填端口如 7897', 'Empty = system, or port e.g. 7897')}
                  title={l(
                    '支持只填端口（如 7897）、host:port 或完整 URL（http:// / socks5://）',
                    'Accepts a port (7897), host:port, or full URL (http:// / socks5://)',
                  )}
                  className="pq-input h-8 w-56 px-2.5 font-mono text-pq-sm"
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {activeSection === 'updates' ? <ReaderPreferencesUpdateCard l={l} /> : null}

      {activeSection === 'library' ? (
        <>
          <div className="border-b border-[var(--pq-border-subtle)] pb-4">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('文献列表显示项', 'Library List Columns')}
              </span>
              <button
                type="button"
                onClick={() =>
                  onSettingChange('libraryVisibleColumns', [
                    'title',
                    'authors',
                    'venue',
                    'ccf',
                    'citations',
                    'year',
                    'tags',
                    'overview',
                    'readStatus',
                  ])
                }
                className="text-pq-sm text-[var(--pq-text-faint)] hover:text-[var(--pq-text)]"
              >
                {l('恢复默认', 'Reset')}
              </button>
            </div>
            <LibraryColumnsEditor
              columns={settings.libraryVisibleColumns}
              customColumns={settings.libraryCustomColumns}
              onChangeColumns={(next) => onSettingChange('libraryVisibleColumns', next)}
              onChangeCustomColumns={(next) => onSettingChange('libraryCustomColumns', next)}
              l={l}
            />

            <div className="mt-3 flex items-center justify-between gap-4 pt-1">
              <label htmlFor="pref-lib-hscroll" className="text-pq-base text-[var(--pq-text)]">
                {l('列表允许横向滚动', 'Allow horizontal scroll')}
              </label>
              <PrefSwitch
                id="pref-lib-hscroll"
                checked={settings.libraryAllowHorizontalScroll}
                onChange={(next) => onSettingChange('libraryAllowHorizontalScroll', next)}
              />
            </div>
          </div>

          <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
            <div className="space-y-2 py-3">
              <div className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('默认文献存储目录', 'Storage Folder')}
              </div>
              <div className="flex items-center gap-2">
                <SettingsInput
                  value={activeLibrarySettings.storageDir}
                  onChange={(event) => updateLibrarySetting('storageDir', event.target.value)}
                  placeholder={l('本地 PDF 存储目录', 'Managed PDF folder')}
                />
                <button
                  type="button"
                  onClick={onSelectLibraryStorageDir}
                  disabled={libraryLoading}
                  className="pq-button h-8 shrink-0 gap-1 px-2.5 text-pq-sm disabled:opacity-50"
                >
                  <FolderOpen className="h-3.5 w-3.5" strokeWidth={1.8} />
                  {l('选择', 'Browse')}
                </button>
                <button
                  type="button"
                  onClick={onEnrichAllLibraryMetadata}
                  disabled={libraryLoading}
                  className="pq-button-primary h-8 shrink-0 px-2.5 text-pq-sm disabled:opacity-50"
                >
                  {l('补全元数据', 'Enrich All')}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <span className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('导入方式', 'Import Mode')}
              </span>
              <SettingsSelect
                value={activeLibrarySettings.importMode}
                onChange={(event) => updateLibrarySetting('importMode', event.target.value as LibraryImportMode)}
                className="w-48"
              >
                <option value="copy">{l('复制到文献库', 'Copy')}</option>
                <option value="move">{l('移动到文献库', 'Move')}</option>
                <option value="keep">{l('保留原路径', 'Keep path')}</option>
              </SettingsSelect>
            </div>
          </div>

          <CollapsiblePrefsGroup
            title={l('OpenAlex 元数据源', 'OpenAlex')}
            summary={activeLibrarySettings.openAlexEnabled ? l('已启用', 'On') : l('已关闭', 'Off')}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-pq-base">
                <span className="text-[var(--pq-text)]">{l('启用 OpenAlex', 'Enable OpenAlex')}</span>
                <Switch
                  checked={activeLibrarySettings.openAlexEnabled}
                  ariaLabel={l('启用 OpenAlex', 'Enable OpenAlex')}
                  onChange={(next) => updateLibrarySetting('openAlexEnabled', next)}
                />
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <label className="space-y-1">
                  <div className="text-pq-xs text-[var(--pq-text-muted)]">API Key</div>
                  <SettingsInput
                    value={activeLibrarySettings.openAlexApiKey}
                    onChange={(event) => updateLibrarySetting('openAlexApiKey', event.target.value)}
                    type="password"
                    placeholder={l('可选', 'Optional')}
                  />
                </label>
                <label className="space-y-1">
                  <div className="text-pq-xs text-[var(--pq-text-muted)]">mailto</div>
                  <SettingsInput
                    value={activeLibrarySettings.openAlexMailto}
                    onChange={(event) => updateLibrarySetting('openAlexMailto', event.target.value)}
                    placeholder="name@example.com"
                  />
                </label>
              </div>
            </div>
          </CollapsiblePrefsGroup>

          <CollapsiblePrefsGroup
            title="Zotero"
            summary={zoteroLocalDataDir ? l('已配置', 'Configured') : undefined}
          >
            <div data-tour="zotero-settings" className="space-y-3">
              <label className="block space-y-1">
                <div className="text-pq-sm text-[var(--pq-text-muted)]">{l('本地数据目录', 'Local Data Dir')}</div>
                <SettingsInput
                  value={zoteroLocalDataDir}
                  onChange={(event) => onZoteroLocalDataDirChange(event.target.value)}
                  placeholder="C:\\Users\\...\\Zotero"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={onDetectLocalZotero} disabled={libraryLoading} className="pq-button h-7 px-2.5 text-pq-sm disabled:opacity-50">
                  {l('自动查找', 'Detect')}
                </button>
                <button type="button" onClick={onSelectLocalZoteroDir} disabled={libraryLoading} className="pq-button h-7 px-2.5 text-pq-sm disabled:opacity-50">
                  {l('选择目录', 'Browse')}
                </button>
                <button type="button" onClick={onReloadLocalZotero} disabled={libraryLoading} className="pq-button h-7 px-2.5 text-pq-sm disabled:opacity-50">
                  {l('重载', 'Reload')}
                </button>
                <button type="button" onClick={onImportLocalZotero} disabled={libraryLoading} className="pq-button-primary h-7 px-2.5 text-pq-sm disabled:opacity-50">
                  {l('导入文库', 'Import')}
                </button>
              </div>
              <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
                <label className="space-y-1">
                  <div className="text-pq-xs text-[var(--pq-text-muted)]">Web API Key</div>
                  <SettingsInput
                    value={zoteroApiKey}
                    onChange={(event) => onZoteroApiKeyChange(event.target.value)}
                    type="password"
                    placeholder={l('可选', 'Optional')}
                  />
                </label>
                <label className="space-y-1">
                  <div className="text-pq-xs text-[var(--pq-text-muted)]">User ID</div>
                  <SettingsInput
                    value={zoteroUserId}
                    onChange={(event) => onZoteroUserIdChange(event.target.value)}
                    placeholder={l('可选', 'Optional')}
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <div className="text-pq-sm text-[var(--pq-text-muted)]">{l('远程 PDF 下载目录', 'Remote PDF Dir')}</div>
                <div className="flex items-center gap-1.5">
                  <SettingsInput
                    value={settings.remotePdfDownloadDir}
                    onChange={(event) => onSettingChange('remotePdfDownloadDir', event.target.value)}
                    placeholder={l('可选', 'Optional')}
                  />
                  <button type="button" onClick={onSelectRemotePdfDownloadDir} className="pq-button h-8 shrink-0 px-2.5 text-pq-sm">
                    {l('选择', 'Browse')}
                  </button>
                </div>
              </label>
            </div>
          </CollapsiblePrefsGroup>

          <FulltextIndexPrefsGroup l={l} />

          <CollapsiblePrefsGroup title={l('数据备份（扩展字段 / 视图 / 引用）', 'Portable Metadata Backup')}>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const backup = buildPortableLibraryMetaBackup({
                      libraryCustomColumns: settings.libraryCustomColumns,
                      libraryVisibleColumns: settings.libraryVisibleColumns,
                      libraryAllowHorizontalScroll: settings.libraryAllowHorizontalScroll,
                    });
                    downloadPortableLibraryMetaBackup(backup);
                  }}
                  className="pq-button h-7 px-2.5 text-pq-sm"
                >
                  {l('导出 JSON 备份', 'Export Backup JSON')}
                </button>
                <label className="pq-button inline-flex h-7 cursor-pointer items-center px-2.5 text-pq-sm">
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      if (!file) return;
                      void file.text().then((raw) => {
                        try {
                          const restored = applyPortableLibraryMetaBackup(raw);
                          if (restored.libraryCustomColumns) {
                            onSettingChange('libraryCustomColumns', restored.libraryCustomColumns);
                          }
                          if (restored.libraryVisibleColumns) {
                            onSettingChange('libraryVisibleColumns', restored.libraryVisibleColumns);
                          }
                          if (typeof restored.libraryAllowHorizontalScroll === 'boolean') {
                            onSettingChange('libraryAllowHorizontalScroll', restored.libraryAllowHorizontalScroll);
                          }
                          setBackupStatus({
                            ok: true,
                            text: l(
                              `已恢复 ${restored.restoredFields} 篇文献的扩展字段、${restored.restoredViews} 个智能视图。`,
                              `Restored fields for ${restored.restoredFields} paper(s) and ${restored.restoredViews} view(s).`,
                            ),
                          });
                        } catch (err) {
                          setBackupStatus({
                            ok: false,
                            text: err instanceof Error ? err.message : l('备份文件格式无效', 'Invalid backup file'),
                          });
                        }
                      });
                    }}
                  />
                  {l('导入备份', 'Import Backup')}
                </label>
              </div>
              {backupStatus ? (
                <div className={clsx('text-pq-sm', backupStatus.ok ? 'text-[var(--pq-success)]' : 'text-[var(--pq-danger)]')}>
                  {backupStatus.text}
                </div>
              ) : null}
              <div className="text-pq-xs text-[var(--pq-text-faint)]">
                {l(
                  '用于换机或备份自定义列定义/值、智能视图和引用数缓存。',
                  'Backs up custom column schemas/values, saved views, and citation cache.',
                )}
              </div>
            </div>
          </CollapsiblePrefsGroup>
        </>
      ) : null}

      {activeSection === 'sync' ? <ReaderPreferencesSyncSection l={l} /> : null}

      <ReaderPreferencesModelsSection
        active={activeSection === 'models'}
        l={l}
        uiLanguage={settings.uiLanguage}
        settings={settings}
        modelProviders={modelProviders}
        qaModelPresets={qaModelPresets}
        onSettingChange={onSettingChange}
        onListLlmModels={onListLlmModels}
        onTestLlmConnection={onTestLlmConnection}
        onModelProviderAdd={onModelProviderAdd}
        onModelProviderRemove={onModelProviderRemove}
        onModelProviderChange={onModelProviderChange}
        onProviderModelAdd={onProviderModelAdd}
        onProviderModelRemove={onProviderModelRemove}
        onProviderModelToggle={onProviderModelToggle}
        onProviderModelUpdate={onProviderModelUpdate}
      />

      {activeSection === 'translation' ? (
        <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
          <div className="flex items-center justify-between gap-6 py-3">
            <span className="text-pq-base font-medium text-[var(--pq-text)]">{l('标题翻译引擎', 'Title Engine')}</span>
            <SettingsSelect
              value={settings.translationProvider}
              onChange={(event) => onSettingChange('translationProvider', event.target.value as TranslationProvider)}
              className="w-52"
            >
              <option value="microsoft-free">{l('微软免费翻译', 'Microsoft Free')}</option>
              <option value="openai">{l('AI 模型', 'AI Model')}</option>
            </SettingsSelect>
          </div>
          <div className="flex items-center justify-between gap-6 py-3">
            <span className="text-pq-base font-medium text-[var(--pq-text)]">{l('划词翻译引擎', 'Selection Engine')}</span>
            <div className="flex items-center gap-2">
              <SettingsSelect
                value={settings.selectionTranslationProvider}
                onChange={(event) => onSettingChange('selectionTranslationProvider', event.target.value as TranslationProvider)}
                className="w-40"
              >
                <option value="microsoft-free">{l('微软免费翻译', 'Microsoft Free')}</option>
                <option value="openai">{l('AI 模型', 'AI Model')}</option>
              </SettingsSelect>
              {settings.translationProvider === 'microsoft-free' || settings.selectionTranslationProvider === 'microsoft-free' ? (
                <button
                  type="button"
                  onClick={() => void handleTestMicrosoftTranslate()}
                  disabled={msTestBusy}
                  className="pq-button h-8 shrink-0 gap-1 px-2.5 text-pq-sm disabled:opacity-50"
                >
                  {msTestBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Languages className="h-3 w-3" />}
                  {l('测试微软翻译', 'Test Microsoft')}
                </button>
              ) : (
                <span className="shrink-0 text-pq-xs text-[var(--pq-text-faint)]">
                  {l('AI 翻译连接请在「模型与平台」中测试', 'Test AI connection under Models')}
                </span>
              )}
            </div>
          </div>
          {msTestResult ? (
            <div className={clsx('py-2 text-pq-sm', msTestResult.ok ? 'text-[var(--pq-success)]' : 'text-[var(--pq-error)]')}>
              {msTestResult.text}
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-6 py-3">
            <span className="text-pq-base font-medium text-[var(--pq-text)]">{l('源语言 / 目标语言', 'Languages')}</span>
            <div className="flex items-center gap-2">
              <SettingsSelect
                value={settings.translationSourceLanguage}
                onChange={(event) => onSettingChange('translationSourceLanguage', event.target.value)}
                className="w-32"
              >
                {languageOptions.map((language) => (
                  <option key={language.value} value={language.value}>{language.label}</option>
                ))}
              </SettingsSelect>
              <span className="text-[var(--pq-text-faint)]">→</span>
              <SettingsSelect
                value={settings.translationTargetLanguage}
                onChange={(event) => onSettingChange('translationTargetLanguage', event.target.value)}
                className="w-32"
              >
                {languageOptions.filter((language) => language.value !== 'auto').map((language) => (
                  <option key={language.value} value={language.value}>{language.label}</option>
                ))}
              </SettingsSelect>
            </div>
          </div>
          {([
            { key: 'autoTranslateImportedTitles' as const, label: l('导入文献自动翻译标题', 'Auto-translate titles on import') },
            { key: 'enableSelectionTranslation' as const, label: l('划词工具栏（翻译、溯源与提问）', 'Selection toolbar (translate, trace and ask)') },
            { key: 'autoTranslateSelection' as const, label: l('选中即自动翻译', 'Auto-translate on select') },
          ]).map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-6 py-3">
              <span className="text-pq-base font-medium text-[var(--pq-text)]">{item.label}</span>
              <PrefSwitch
                checked={settings[item.key]}
                onChange={(next) => onSettingChange(item.key, next)}
              />
            </div>
          ))}
        </div>
      ) : null}

      {activeSection === 'summaryQa' ? (
        <div className="space-y-4">
          <div className="divide-y divide-[var(--pq-border-subtle)] border-t border-b border-[var(--pq-border-subtle)]">
            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-prewarm-reader-cli" className="min-w-0">
                <span className="text-pq-base font-medium text-[var(--pq-text)]">
                  {l('提前启动本地问答', 'Warm up local chat')}
                </span>
                <span className="mt-1 block text-pq-sm text-[var(--pq-text-muted)]">
                  {l('阅读时提前准备所选的 Codex 或 agy，空闲后自动释放。预热不发送问题和论文。',
                    'Prepare the selected Codex or agy process while reading. It expires when idle. No paper or question is sent during warm-up.')}
                </span>
              </label>
              <input type="checkbox" id="pref-prewarm-reader-cli" checked={settings.prewarmReaderCli}
                className="h-4 w-4 shrink-0 accent-[var(--pq-accent)]"
                onChange={event => onSettingChange('prewarmReaderCli', event.target.checked)} />
            </div>
            <div className="flex items-center justify-between gap-6 py-3">
              <label htmlFor="pref-agent-reasoning-display" className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('Buddy 思考过程', 'Buddy Reasoning')}
              </label>
              <SettingsSelect
                id="pref-agent-reasoning-display"
                value={settings.agentReasoningDisplay}
                onChange={(event) =>
                  onSettingChange('agentReasoningDisplay', event.target.value as ReaderSettings['agentReasoningDisplay'])
                }
                className="w-44"
              >
                <option value="summary">{l('摘要预览', 'Preview')}</option>
                <option value="collapsed">{l('仅标题折叠', 'Collapsed')}</option>
                <option value="expanded">{l('完整展开', 'Expanded')}</option>
              </SettingsSelect>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 py-3">
              <span className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('概览输出语言', 'Overview Language')}
              </span>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <SettingsSelect
                  value={
                    !customOverviewLangOpen && summaryLanguageOptions.some((o) => o.value === settings.summaryOutputLanguage)
                      ? settings.summaryOutputLanguage
                      : 'custom'
                  }
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next === 'custom') {
                      setCustomOverviewLangOpen(true);
                      setCustomOverviewLangDraft(
                        summaryLanguageOptions.some((o) => o.value === settings.summaryOutputLanguage)
                          ? ''
                          : settings.summaryOutputLanguage,
                      );
                    } else {
                      setCustomOverviewLangOpen(false);
                      setCustomOverviewLangDraft('');
                      onSettingChange('summaryOutputLanguage', next);
                    }
                  }}
                  className="w-44"
                >
                  {summaryLanguageOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                  <option value="custom">{l('自定义', 'Custom')}</option>
                </SettingsSelect>
                {customOverviewLangOpen || !summaryLanguageOptions.some((o) => o.value === settings.summaryOutputLanguage) ? (
                  <SettingsInput
                    value={customOverviewLangOpen ? customOverviewLangDraft : settings.summaryOutputLanguage}
                    onChange={(event) => {
                      const next = event.target.value;
                      setCustomOverviewLangOpen(true);
                      setCustomOverviewLangDraft(next);
                      const trimmed = next.trim();
                      if (trimmed) {
                        onSettingChange('summaryOutputLanguage', trimmed);
                      }
                    }}
                    onBlur={() => {
                      const trimmed = customOverviewLangDraft.trim();
                      if (trimmed) {
                        onSettingChange('summaryOutputLanguage', trimmed);
                      } else if (summaryLanguageOptions.some((o) => o.value === settings.summaryOutputLanguage)) {
                        setCustomOverviewLangOpen(false);
                      }
                    }}
                    placeholder={l('如：日本語 / Français', 'e.g. Japanese / French')}
                    className="w-44"
                  />
                ) : null}
              </div>
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <span className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('自动生成概览', 'Auto-generate overview')}
              </span>
              <PrefSwitch
                checked={settings.autoGenerateSummary}
                onChange={(next) => onSettingChange('autoGenerateSummary', next)}
              />
            </div>

            <div className="flex items-center justify-between gap-6 py-3">
              <span className="text-pq-base font-medium text-[var(--pq-text)]">
                {l('批量生成概览', 'Batch Overviews')}
              </span>
              <div className="flex items-center gap-2">
                <select
                  value={settings.libraryBatchConcurrency}
                  onChange={(event) =>
                    onSettingChange('libraryBatchConcurrency', Number(event.target.value))
                  }
                  disabled={batchSummaryRunning}
                  aria-label={l('并发数', 'Concurrency')}
                  title={l('并发数（1–8）', 'Concurrency (1–8)')}
                  className="pq-input h-8 w-[84px] px-2 text-pq-sm disabled:opacity-50"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((level) => (
                    <option key={level} value={level}>
                      {l(`并发 ${level}`, `${level}x`)}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onBatchGenerateSummaries}
                  disabled={batchSummaryRunning}
                  className="pq-button inline-flex h-8 items-center gap-1.5 px-3 text-pq-sm disabled:opacity-70"
                >
                  {batchSummaryRunning ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--pq-accent)]" />
                      <span>
                        {batchSummaryProgress.total > 0
                          ? l(
                              `生成中 ${batchSummaryProgress.completed}/${batchSummaryProgress.total}`,
                              `${batchSummaryProgress.completed}/${batchSummaryProgress.total}`,
                            )
                          : l('扫描中…', 'Scanning…')}
                      </span>
                    </>
                  ) : (
                    l('全部生成', 'Generate All')
                  )}
                </button>
                {batchSummaryRunning ? (
                  <>
                    <button type="button" onClick={onToggleBatchSummaryPause} className="pq-button h-8 px-2.5 text-pq-sm">
                      {batchSummaryPaused ? l('继续', 'Resume') : l('暂停', 'Pause')}
                    </button>
                    <button type="button" onClick={onCancelBatchSummary} className="pq-button h-8 px-2.5 text-pq-sm text-[var(--pq-danger)]">
                      {l('取消', 'Cancel')}
                    </button>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          {batchSummaryRunning ||
          batchSummaryProgress.completed > 0 ||
          batchSummaryProgress.total > 0 ||
          Boolean(batchSummaryProgress.currentLabel) ? (
            <BatchProgressCard
              title={l('批量概览进度', 'Batch Progress')}
              progress={batchSummaryProgress}
              tone="emerald"
            />
          ) : null}

          <CollapsiblePrefsGroup
            title={l('Buddy 提示词', 'Buddy Prompts')}
            summary={(() => {
              const customCount = countCustomizedBuddyPrompts(
                settings.buddySystemPrompt,
                settings.buddyPrompts,
              );
              return customCount > 0
                ? l(`已自定义 ${customCount} 项`, `${customCount} Custom`)
                : l('全部默认', 'All Default');
            })()}
          >
            <ReaderPreferencesBuddyPrompts
              l={l}
              uiLanguage={settings.uiLanguage}
              buddySystemPrompt={settings.buddySystemPrompt}
              buddyPrompts={settings.buddyPrompts}
              onBuddySystemPromptChange={(value) => onSettingChange('buddySystemPrompt', value)}
              onBuddyPromptsChange={(next) => onSettingChange('buddyPrompts', next)}
              onRequestResetAll={handleRequestResetBuddyPrompt}
            />
          </CollapsiblePrefsGroup>

          <LibraryConfirmDialog
            open={confirmResetPromptOpen}
            title={l('恢复全部 Buddy 默认提示词？', 'Reset all Buddy prompts to default?')}
            confirmLabel={l('恢复默认', 'Reset')}
            cancelLabel={l('取消', 'Cancel')}
            allowDontAskAgain
            dontAskAgainLabel={l('不再提示', 'Do not ask again')}
            onClose={() => setConfirmResetPromptOpen(false)}
            onConfirm={handleConfirmResetBuddyPrompt}
          />
        </div>
      ) : null}
    </div>
  );
}
