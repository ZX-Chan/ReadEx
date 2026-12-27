import clsx from 'clsx';
import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useWheelScrollDelegate } from '../../hooks/useWheelScrollDelegate';
import { pickLocaleText, type PreferencesSectionKey } from './readerShared';
import {
  buildReaderPreferencesSections,
  ReaderPreferencesContent,
} from './readerPreferencesContent';
import type { ReaderPreferencesWindowProps } from './readerPreferencesTypes';

export type { ReaderPreferencesWindowProps } from './readerPreferencesTypes';

function normalizePreferencesSection(section: PreferencesSectionKey | undefined): PreferencesSectionKey | undefined {
  if (section === 'embedding') {
    return 'models';
  }
  if (section === 'mineru' || section === 'reading' || section === 'backup') {
    return 'general';
  }
  return section;
}

const SECTION_KEYWORDS: Partial<Record<PreferencesSectionKey, string>> = {
  general: '风格 主题 深色 浅色 字体 字号 语言 阴影 反色 动画 代理 快捷键 theme style font size language proxy dark invert animation shortcut precision editorial',
  library: '文库 存储 文件夹 pdf zotero openalex 显示项 自定义 列 顺序 横向滚动 筛选 导入 library storage pdf column custom field filter order import',
  sync: '同步 云同步 多机 github 仓库 token pat 备份 webdav release assets sync cloud backup',
  translation: '翻译 划词 标题 微软 openai 并发 translate selection microsoft concurrency',
  models: '模型 api key baseurl preset 预设 cli agy openai deepseek claude gemini embedding rag model',
  summaryQa: '概览 问答 buddy 提示词 prompt 思考 推理 并发 pdf summary qa reasoning concurrency pdf',
  updates: '更新 版本 升级 检查更新 发布 日志 github release update version upgrade changelog',
};

export default function ReaderPreferencesWindow({
  open,
  onClose,
  preferredSection,
  settings,
  translatedCount = 0,
  ...contentProps
}: ReaderPreferencesWindowProps) {
  const l = <T,>(zh: T, en: T) => pickLocaleText(settings.uiLanguage, zh, en);
  const sections = buildReaderPreferencesSections(l);
  const [activeSection, setActiveSection] = useState<PreferencesSectionKey>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const sidebarRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const handleSidebarWheelCapture = useWheelScrollDelegate({ rootRef: sidebarRef });
  const handleContentWheelCapture = useWheelScrollDelegate({ rootRef: contentRef });

  useEffect(() => {
    if (!open) {
      setSearchQuery('');
      return;
    }

    const normalizedSection = normalizePreferencesSection(preferredSection);
    if (normalizedSection) {
      setActiveSection(normalizedSection);
    }
  }, [open, preferredSection]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (searchQuery.trim()) {
          setSearchQuery('');
        } else {
          onClose();
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, open, searchQuery]);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter((section) => {
      const keywords = SECTION_KEYWORDS[section.key] ?? '';
      return `${section.title} ${keywords}`.toLowerCase().includes(q);
    });
  }, [searchQuery, sections]);

  useEffect(() => {
    if (
      searchQuery.trim() &&
      filteredSections.length > 0 &&
      !filteredSections.some((section) => section.key === activeSection)
    ) {
      setActiveSection(filteredSections[0].key);
    }
  }, [activeSection, filteredSections, searchQuery]);

  if (!open) {
    return null;
  }

  const activeSectionMeta = sections.find((section) => section.key === activeSection);
  const groupedSections: Array<{ group: string; keys: PreferencesSectionKey[] }> = [
    { group: l('外观与环境', 'APPEARANCE'), keys: ['general'] },
    { group: l('文库与数据', 'LIBRARY'), keys: ['library', 'sync'] },
    { group: l('AI 与阅读', 'AI & READING'), keys: ['models', 'translation', 'summaryQa'] },
    { group: l('关于与更新', 'ABOUT & UPDATES'), keys: ['updates'] },
  ];

  const dialog = (
    <div className="pq-fade-in fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-2 sm:p-4 dark:bg-black/60">
      <div
        role="presentation"
        aria-label={l('关闭设置窗口', 'Close settings window')}
        className="absolute inset-0"
        onClick={onClose}
      />

      <div className="paperquay-settings pq-dialog-in relative flex h-[min(700px,calc(100vh-36px))] w-[min(980px,calc(100vw-32px))] flex-col overflow-hidden rounded-[var(--pq-radius-lg)] border border-[var(--pq-border-strong)] bg-[var(--pq-bg-primary)] shadow-[var(--pq-shadow-dialog)]">
        {/* VS Code-style unified top command/search header */}
        <header className="flex h-11 shrink-0 items-center gap-3 border-b border-[var(--pq-border)] bg-[var(--pq-sidebar)] px-3.5">
          <div className="flex w-44 shrink-0 items-center gap-2 text-pq-base font-semibold text-[var(--pq-text)]">
            <span>{l('设置', 'Settings')}</span>
          </div>

          <label className="flex h-7 max-w-[440px] flex-1 items-center gap-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-pq-sm text-[var(--pq-text-muted)] focus-within:border-[var(--pq-accent)]">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--pq-text-faint)]" strokeWidth={1.8} />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={l('搜索设置项（如：风格、字体、代理、自定义列）…', 'Search settings…')}
              className="min-w-0 flex-1 bg-transparent text-pq-sm text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-[var(--pq-text-faint)] hover:text-[var(--pq-text)]"
                aria-label={l('清空搜索', 'Clear search')}
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </label>

          <button
            type="button"
            onClick={onClose}
            className="pq-icon-button ml-auto h-7 w-7 shrink-0"
            title={l('关闭 (Esc)', 'Close (Esc)')}
            aria-label={l('关闭', 'Close')}
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          {/* VS Code tree-style left sidebar */}
          <aside
            ref={sidebarRef}
            onWheelCapture={handleSidebarWheelCapture}
            className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-[var(--pq-border)] bg-[var(--pq-sidebar)] px-2 py-2 [scrollbar-width:none] md:w-[196px] md:flex-col md:gap-0 md:overflow-x-visible md:overflow-y-auto md:border-b-0 md:border-r md:px-2 md:py-3 [&::-webkit-scrollbar]:hidden"
          >
            {groupedSections.map((grp, groupIndex) => {
              const items = grp.keys
                .map((key) => filteredSections.find((s) => s.key === key))
                .filter((item): item is NonNullable<typeof item> => Boolean(item));
              if (items.length === 0) return null;

              return (
                <div key={grp.group} className={clsx(groupIndex > 0 && 'md:mt-4')}>
                  <div className="hidden px-2 pb-1 text-pq-xs font-semibold tracking-[0.06em] text-[var(--pq-text-faint)] md:block">
                    {grp.group}
                  </div>
                  <div className="flex flex-row gap-1 md:flex-col md:gap-0.5">
                    {items.map((section) => {
                      const active = activeSection === section.key;
                      return (
                        <button
                          key={section.key}
                          type="button"
                          onClick={() => setActiveSection(section.key)}
                          className={clsx(
                            'relative flex h-8 shrink-0 items-center gap-2 rounded-[var(--pq-radius-sm)] px-2.5 text-left text-pq-base transition-colors md:w-full',
                            active
                              ? 'bg-[var(--pq-active)] font-medium text-[var(--pq-text)]'
                              : 'bg-transparent text-[var(--pq-text-muted)] hover:bg-[var(--pq-hover)] hover:text-[var(--pq-text)]',
                          )}
                        >
                          {active ? (
                            <span className="hidden h-4 w-[2px] rounded-full bg-[var(--pq-accent)] md:block md:absolute md:left-0" />
                          ) : null}
                          <span className={clsx('shrink-0', active ? 'text-[var(--pq-accent)]' : 'text-[var(--pq-text-faint)]')}>
                            {section.icon}
                          </span>
                          <span className="truncate whitespace-nowrap">{section.title}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}

            {filteredSections.length === 0 ? (
              <div className="px-2 py-3 text-pq-sm text-[var(--pq-text-faint)]">
                {l('无匹配分组', 'No matching section')}
              </div>
            ) : null}
          </aside>

          {/* Crisp flat right content pane */}
          <section
            ref={contentRef}
            onWheelCapture={handleContentWheelCapture}
            className="flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--pq-surface-1)]"
          >
            <div
              data-wheel-scroll-target
              className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain px-5 py-5 pb-10 sm:px-7"
            >
              <div className="mx-auto max-w-[680px]">
                <h2 className="mb-4 text-pq-md font-semibold tracking-tight text-[var(--pq-text)]">
                  {activeSectionMeta?.title}
                </h2>
                <ReaderPreferencesContent
                  activeSection={activeSection}
                  l={l}
                  settings={settings}
                  {...contentProps}
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );

  return createPortal(dialog, document.body);
}
