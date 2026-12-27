import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  FilePlus2,
  FileText,
  GitBranch,
  Library,
  Moon,
  NotebookText,
  Search,
  Settings2,
  Sun,
  X,
} from 'lucide-react';
import { listLibraryPapers } from '../services/library';
import { listNotes } from '../services/notes';
import type { LiteraturePaper } from '../types/library';
import type { Note } from '../types/notes';
import { HOME_TAB_ID, type AppTab } from '../stores/useTabsStore';
import { cn } from '../utils/cn';

interface CommandPaletteModalProps {
  open: boolean;
  isEnglish: boolean;
  tabs: AppTab[];
  themeMode: 'light' | 'dark' | 'system';
  onClose: () => void;
  onSelectTab: (tabId: string) => void;
  onOpenPaper: (paperId: string) => void;
  onOpenNote: (noteId: string) => void;
  onOpenWorkspace: (workspace: 'library' | 'agent' | 'graph' | 'notes') => void;
  onOpenPreferences: () => void;
  onOpenStandalonePdf: () => void;
  onToggleTheme: () => void;
}

interface PaletteItem {
  id: string;
  group: 'tabs' | 'papers' | 'notes' | 'actions';
  title: string;
  subtitle?: string;
  keywords: string;
  icon: 'tab' | 'paper' | 'note' | 'action' | 'agent' | 'graph' | 'library' | 'settings' | 'theme' | 'pdf';
  run: () => void;
}

export function CommandPaletteModal({
  open,
  isEnglish,
  tabs,
  themeMode,
  onClose,
  onSelectTab,
  onOpenPaper,
  onOpenNote,
  onOpenWorkspace,
  onOpenPreferences,
  onOpenStandalonePdf,
  onToggleTheme,
}: CommandPaletteModalProps) {
  const l = useCallback((zh: string, en: string) => (isEnglish ? en : zh), [isEnglish]);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [papers, setPapers] = useState<LiteraturePaper[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return;
    }

    let cancelled = false;
    setLoading(true);
    window.requestAnimationFrame(() => inputRef.current?.focus());

    void Promise.all([
      listLibraryPapers().catch(() => [] as LiteraturePaper[]),
      listNotes({}).catch(() => [] as Note[]),
    ]).then(([loadedPapers, loadedNotes]) => {
      if (cancelled) return;
      setPapers(Array.isArray(loadedPapers) ? loadedPapers : []);
      setNotes(Array.isArray(loadedNotes) ? loadedNotes : []);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const items: PaletteItem[] = [];

    for (const tab of tabs) {
      if (tab.id === HOME_TAB_ID || tab.type === 'agent' || tab.type === 'graph' || tab.type === 'notes') {
        continue;
      }
      items.push({
        id: `tab:${tab.id}`,
        group: 'tabs',
        title: tab.title,
        subtitle: l('已打开标签页', 'Open tab'),
        keywords: `${tab.title} tab 标签`,
        icon: 'tab',
        run: () => {
          onSelectTab(tab.id);
          onClose();
        },
      });
    }

    for (const paper of papers) {
      const authorText = paper.authors?.map((a) => a.name).filter(Boolean).join(', ') || '';
      const tagText = paper.tags?.map((t) => t.name).filter(Boolean).join(' ') || '';
      const meta = [authorText, paper.year, paper.publication].filter(Boolean).join(' · ');
      const fallbackFileName = paper.attachments?.[0]?.fileName;
      items.push({
        id: `paper:${paper.id}`,
        group: 'papers',
        title: paper.title || fallbackFileName || l('未命名论文', 'Untitled paper'),
        subtitle: meta || undefined,
        keywords: `${paper.title} ${authorText} ${paper.year ?? ''} ${paper.publication ?? ''} ${tagText}`,
        icon: 'paper',
        run: () => {
          onOpenPaper(paper.id);
          onClose();
        },
      });
    }

    for (const note of notes) {
      const preview = (note.contentText || note.content || '').replace(/[#*`>\n]+/g, ' ').trim().slice(0, 72);
      items.push({
        id: `note:${note.id}`,
        group: 'notes',
        title: note.title || l('未命名笔记', 'Untitled note'),
        subtitle: preview || undefined,
        keywords: `${note.title} ${note.tags?.join(' ') ?? ''} ${preview}`,
        icon: 'note',
        run: () => {
          onOpenNote(note.id);
          onClose();
        },
      });
    }

    items.push(
      {
        id: 'action:library',
        group: 'actions',
        title: l('切换到文库', 'Go to Library'),
        keywords: 'library 文库 首页 home',
        icon: 'library',
        run: () => {
          onOpenWorkspace('library');
          onClose();
        },
      },
      {
        id: 'action:agent',
        group: 'actions',
        title: l('打开 Buddy 智能助手', 'Open Buddy Workspace'),
        keywords: 'buddy agent ai chat 助手',
        icon: 'agent',
        run: () => {
          onOpenWorkspace('agent');
          onClose();
        },
      },
      {
        id: 'action:graph',
        group: 'actions',
        title: l('打开知识图谱', 'Open Knowledge Graph'),
        keywords: 'graph 图谱 关系',
        icon: 'graph',
        run: () => {
          onOpenWorkspace('graph');
          onClose();
        },
      },
      {
        id: 'action:notes',
        group: 'actions',
        title: l('打开笔记工作区', 'Open Notes Workspace'),
        keywords: 'notes 笔记',
        icon: 'note',
        run: () => {
          onOpenWorkspace('notes');
          onClose();
        },
      },
      {
        id: 'action:open-pdf',
        group: 'actions',
        title: l('打开本地 PDF 文件', 'Open local PDF file'),
        keywords: 'open pdf 打开 本地 文件',
        icon: 'pdf',
        run: () => {
          onOpenStandalonePdf();
          onClose();
        },
      },
      {
        id: 'action:theme',
        group: 'actions',
        title: l('切换深色 / 浅色外观', 'Toggle light / dark theme'),
        subtitle: themeMode,
        keywords: 'theme dark light 主题 深色 浅色 外观',
        icon: 'theme',
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'action:settings',
        group: 'actions',
        title: l('打开设置', 'Open Settings'),
        subtitle: 'Ctrl+,',
        keywords: 'settings preferences 设置 偏好 模型',
        icon: 'settings',
        run: () => {
          onOpenPreferences();
          onClose();
        },
      },
    );

    return items;
  }, [
    l,
    notes,
    onClose,
    onOpenNote,
    onOpenPaper,
    onOpenPreferences,
    onOpenStandalonePdf,
    onOpenWorkspace,
    onSelectTab,
    onToggleTheme,
    papers,
    tabs,
    themeMode,
  ]);

  const filteredItems = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) {
      return [
        ...allItems.filter((item) => item.group === 'tabs').slice(0, 5),
        ...allItems.filter((item) => item.group === 'papers').slice(0, 6),
        ...allItems.filter((item) => item.group === 'notes').slice(0, 4),
        ...allItems.filter((item) => item.group === 'actions'),
      ];
    }
    return allItems
      .filter((item) => {
        const haystack = `${item.title} ${item.subtitle ?? ''} ${item.keywords}`.toLowerCase();
        return tokens.every((token) => haystack.includes(token));
      })
      .slice(0, 36);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, filteredItems.length]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector<HTMLElement>(`[data-palette-index="${activeIndex}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) {
    return null;
  }

  const renderIcon = (icon: PaletteItem['icon']) => {
    switch (icon) {
      case 'paper':
        return <BookOpen className="h-3.5 w-3.5 text-[var(--pq-accent)]" strokeWidth={1.9} />;
      case 'note':
        return <NotebookText className="h-3.5 w-3.5 text-amber-500" strokeWidth={1.9} />;
      case 'tab':
        return <FileText className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.9} />;
      case 'agent':
        return <Bot className="h-3.5 w-3.5 text-[var(--pq-accent)]" strokeWidth={1.9} />;
      case 'graph':
        return <GitBranch className="h-3.5 w-3.5 text-emerald-500" strokeWidth={1.9} />;
      case 'library':
        return <Library className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.9} />;
      case 'pdf':
        return <FilePlus2 className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.9} />;
      case 'theme':
        return themeMode === 'dark' ? (
          <Moon className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.9} />
        ) : (
          <Sun className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.9} />
        );
      case 'settings':
        return <Settings2 className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.9} />;
      default:
        return <Search className="h-3.5 w-3.5 text-[var(--pq-text-muted)]" strokeWidth={1.9} />;
    }
  };

  const groupLabel = (group: PaletteItem['group']) => {
    if (group === 'tabs') return l('已打开标签', 'Open Tabs');
    if (group === 'papers') return l('论文库', 'Papers');
    if (group === 'notes') return l('精读笔记', 'Notes');
    return l('快捷操作', 'Commands');
  };

  return (
    <div
      className="pq-fade-in fixed inset-0 z-[70] flex items-start justify-center bg-black/35 px-4 pt-[12vh] dark:bg-black/60"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="pq-popover-in w-full max-w-[560px] overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] shadow-[var(--pq-shadow-dialog)]"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            onClose();
            return;
          }
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex((current) =>
              filteredItems.length === 0 ? 0 : (current + 1) % filteredItems.length,
            );
            return;
          }
          if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex((current) =>
              filteredItems.length === 0
                ? 0
                : (current - 1 + filteredItems.length) % filteredItems.length,
            );
            return;
          }
          if (event.key === 'Enter' && filteredItems[activeIndex]) {
            if (event.nativeEvent.isComposing || event.keyCode === 229) {
              return;
            }
            event.preventDefault();
            filteredItems[activeIndex].run();
          }
        }}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--pq-border)] px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={2} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={l(
              '搜索论文、笔记、已打开标签或快捷指令…',
              'Search papers, notes, open tabs, or commands…',
            )}
            className="min-w-0 flex-1 bg-transparent text-pq-base text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded p-1 text-[var(--pq-text-faint)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : (
            <kbd className="rounded border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-1.5 py-0.5 text-pq-xs font-medium text-[var(--pq-text-faint)]">
              ESC
            </kbd>
          )}
        </div>

        <div ref={listRef} className="max-h-[54vh] overflow-y-auto p-1.5">
          {loading && filteredItems.length === 0 ? (
            <div className="px-3 py-6 text-center text-pq-base text-[var(--pq-text-faint)]">
              {l('加载中…', 'Loading…')}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="px-3 py-6 text-center text-pq-base text-[var(--pq-text-faint)]">
              {l('没有找到匹配项', 'No matching results')}
            </div>
          ) : (
            filteredItems.map((item, index) => {
              const showGroupHeader =
                index === 0 || filteredItems[index - 1].group !== item.group;
              const selected = index === activeIndex;

              return (
                <div key={item.id}>
                  {showGroupHeader ? (
                    <div className="px-2.5 pb-1 pt-2 text-pq-xs font-medium text-[var(--pq-text-muted)]">
                      {groupLabel(item.group)}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    data-palette-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => item.run()}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-[var(--pq-radius-md)] px-2.5 py-1.5 text-left transition-colors',
                      selected
                        ? 'bg-[var(--pq-accent-soft)] text-[var(--pq-text)]'
                        : 'text-[var(--pq-text)] hover:bg-[var(--pq-hover)]',
                    )}
                  >
                    <span className="shrink-0">{renderIcon(item.icon)}</span>
                    <span className="min-w-0 flex-1 truncate text-pq-base font-medium">
                      {item.title}
                    </span>
                    {item.subtitle ? (
                      <span className="max-w-[200px] shrink-0 truncate text-pq-xs text-[var(--pq-text-faint)]">
                        {item.subtitle}
                      </span>
                    ) : null}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
