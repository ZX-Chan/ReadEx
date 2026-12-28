import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookHeart, BookOpen, Bot, Check, FilePlus2, FileText, GitBranch, Images, Library, ListChecks, Moon,
  NotebookText, PaintBucket, Palette, RotateCcw, Search, Settings2, SquareStack, Sun, Timer,
  Undo2, X, type LucideIcon,
} from 'lucide-react';
import { useReadingDesk } from '../features/desk/useReadingDesk';
import { useFocusClock } from '../features/desk/useFocusClock';
import { SCENES, resolveScene, sceneChoice, sceneNames, type Scene } from '../features/appearance/appearance';
import { SceneArt } from '../features/appearance/SceneArt';
import { listLibraryPapers } from '../services/library';
import { listNotes } from '../services/notes';
import { HOME_TAB_ID, useTabsStore, type AppTab } from '../stores/useTabsStore';
import { useThemeStore } from '../stores/useThemeStore';
import type { LiteraturePaper } from '../types/library';
import type { Note } from '../types/notes';
import { paperPdfPath } from '../utils/libraryPaper';
import { LocalDialog } from './LocalDialog';
import { collectPageCommands, type PageCommand } from './pageCommands';
import { filterPalette, type PaletteGroup, type PaletteScope } from './paletteSearch';
import './commandPalette.css';

interface CommandPaletteModalProps {
  initialScope: 'all' | 'actions';
  isEnglish: boolean;
  tabs: AppTab[];
  onOpenGallery: () => void;
  onClose: () => void;
  onSelectTab: (tabId: string) => void;
  onOpenPaper: (paperId: string, locate?: boolean) => void;
  onOpenNote: (noteId: string) => void;
  onOpenWorkspace: (workspace: 'library' | 'agent' | 'graph' | 'notes') => void;
  onOpenPreferences: () => void;
  onOpenStandalonePdf: () => void;
  onToggleTheme: () => void;
}

interface PaletteItem extends PageCommand {
  group: PaletteGroup;
  paper?: LiteraturePaper;
  scene?: Scene;
  body?: string;
  local?: boolean;
}

const sceneKeywords: Record<Scene, string> = {
  pine: '松林 湖边 小屋 山水 木屋 森林 lake cabin forest',
  coast: '海边 帆船 海岸 灯塔 日出 coast ocean lighthouse sea',
  sakura: '春天 樱花 列车 火车 sakura cherry train spring',
  orbit: '星空 银河 宇宙 星球 太空 orbit space stars sky',
  rain: '雨天 下雨 雨夜 书屋 书店 猫 rain bookshop library',
  snow: '冬天 雪山 山谷 雪景 snow winter mountain cable car',
  whale: '鲸鱼 座头鲸 海底 深海 海洋 水母 台灯 书房 underwater whale ocean deep sea jellyfish',
  cloud: '云朵 云端 天空 邮局 邮差 信封 飞艇 浮岛 云海 cloud sky mail airship island',
  classic: '还原 默认 原来 无图 极简 plain restore default classic',
};
const batch = 36;
const scopeOrder: PaletteScope[] = ['all', 'papers', 'notes', 'tabs', 'actions', 'scenes'];

export function CommandPaletteModal({
  initialScope, isEnglish, tabs, onClose, onSelectTab, onOpenPaper, onOpenNote, onOpenWorkspace,
  onOpenPreferences, onOpenStandalonePdf, onToggleTheme, onOpenGallery,
}: CommandPaletteModalProps) {
  const l = useCallback((zh: string, en: string) => isEnglish ? en : zh, [isEnglish]);
  const mac = window.paperquay?.platform === 'darwin';
  const lastClosed = useTabsStore(state => state.closedPapers[0]?.tab);
  const resolved = useThemeStore(state => state.resolved);
  const appearance = useThemeStore(state => state.appearance);
  const current = resolveScene(appearance, new Date(), resolved);
  const [commands] = useState(collectPageCommands);
  const [scope, setScope] = useState<PaletteScope>(initialScope);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [limit, setLimit] = useState(batch);
  const [papers, setPapers] = useState<LiteraturePaper[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [loading, setLoading] = useState(initialScope === 'all');
  const [attempt, setAttempt] = useState(initialScope === 'all' ? 1 : 0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // F1 works immediately without fetching every paper and note. The first
  // visit to a data scope shares its catalog with subsequent searches.
  useEffect(() => {
    if (!attempt) return;
    let cancelled = false;
    setLoading(true);
    setMissing([]);
    void Promise.allSettled([listLibraryPapers({ allMatches: true }), listNotes({})]).then(([a, b]) => {
      if (cancelled) return;
      const errors: string[] = [];
      if (a.status === 'fulfilled' && Array.isArray(a.value)) setPapers(a.value);
      else errors.push(l('论文', 'Papers'));
      if (b.status === 'fulfilled' && Array.isArray(b.value)) setNotes(b.value);
      else errors.push(l('笔记', 'Notes'));
      setMissing(errors);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [attempt, l]);

  const items = useMemo(() => {
    const result: PaletteItem[] = [];
    for (const tab of tabs) {
      if (tab.id === HOME_TAB_ID || !['reader', 'note'].includes(tab.type)) continue;
      result.push({
        id: 'tab:' + tab.id, group: 'tabs', title: tab.title,
        keywords: 'tab 标签', Icon: FileText, run: () => onSelectTab(tab.id),
      });
    }
    for (const paper of papers) {
      const authors = paper.authors?.map(a => a.name).filter(Boolean).join(', ') ?? '';
      const tags = paper.tags?.map(t => t.name).filter(Boolean).join(' ') ?? '';
      const file = paper.attachments?.[0]?.fileName;
      result.push({
        id: 'paper:' + paper.id, group: 'papers', paper, Icon: BookOpen,
        title: paper.title || file || l('未命名论文', 'Untitled paper'),
        subtitle: [authors, paper.year, paper.publication].filter(Boolean).join(' · '),
        keywords: [paper.translatedTitle, paper.doi, paper.url, file, tags, ...(paper.keywords ?? [])].filter(Boolean).join(' '),
        run: () => onOpenPaper(paper.id),
      });
    }
    for (const note of notes) {
      const body = (note.contentText || note.content || '').replace(/[#*`>\n]+/g, ' ').trim();
      result.push({
        id: 'note:' + note.id, group: 'notes', Icon: NotebookText,
        title: note.title || l('未命名笔记', 'Untitled note'), subtitle: body.slice(0, 78), body,
        keywords: note.tags?.join(' ') ?? '', run: () => onOpenNote(note.id),
      });
    }
    const add = (id: string, Icon: LucideIcon, title: string, keywords: string, run: () => void, subtitle?: string) =>
      result.push({ id, group: 'actions', Icon, title, keywords, run, subtitle });
    for (const command of commands) result.push({ ...command, group: 'actions', local: true });
    if (lastClosed) add('reopen', Undo2, l('恢复刚关闭的论文', 'Reopen last closed paper'),
      '恢复 刚刚关闭 重新打开 误关 撤销 undo reopen closed tab restore ' + lastClosed.title,
      () => useTabsStore.getState().reopenPaper(), 'Ctrl+Shift+T');
    add('gallery', Palette, l('打开主题画廊', 'Open theme gallery'),
      'theme gallery appearance landscape companion pet nickname cat rabbit panda penguin 主题 外观 场景 画廊 换景 昼夜 定时 纯色 陪读 伙伴 昵称 橘猫 垂耳兔 小熊猫 企鹅 名字', onOpenGallery);
    const previous = appearance.previousScenery;
    if (previous) add('resume-scenery', Images, l('恢复风景', 'Restore scenery'),
      '恢复风景 上次 之前 昼夜搭配 每日换景 restore resume previous scenery landscape rotation pair',
      () => useThemeStore.getState().setAppearance(previous),
      previous.daily ? l('每日换景', 'Daily rotation') : previous.nightScene ? l('昼夜搭配', 'Scene pair') : l(...sceneNames[previous.scene]));
    add('scenery', Images, l('风景窗', 'Scenery window'),
      '风景窗 风景 大图 小憩 休息 彩蛋 声音 环境声 白噪音 scenery window gallery panorama break sound',
      () => useThemeStore.getState().showScenery(true), l('小憩与环境声', 'Breaks and sound'));
    add('timer', Timer, l('专注钟', 'Focus timer'),
      '专注 休息 番茄钟 计时器 小憩 环境声 白噪音 focus timer break clock ambient sound',
      () => useFocusClock.getState().show(true));
    add('desk', ListChecks, l('阅读清单', 'Reading list'), '清单 稍后读 便签 待办 提醒 书签 reading later bookmarks reminders queue',
      () => {
        const desk = useReadingDesk.getState();
        desk.open(!desk.queue.length && desk.slips.length ? 'slips' : 'queue');
      }, l('稍后读和续读便签', 'Read later and reminders'));
    add('recall', SquareStack, l('回想卡', 'Recall cards'), '回顾 复习 卡片 闪卡 回想卡 记忆 问答 recall review flashcards study buddy',
      () => useReadingDesk.getState().open('recall'), l('复习 Buddy 问答', 'Review Buddy answers'));
    add('postcards', BookHeart, l('摘录卡册', 'Postcard album'),
      '卡册 明信片 摘录 手记 收藏 回顾 书摘 句子 album postcards saved quotes collection',
      () => useReadingDesk.getState().open('album'), l('重读摘录和手记', 'Revisit excerpts and notes'));
    add('pdf', FilePlus2, l('打开本地 PDF 文件', 'Open local PDF file'), 'open pdf 打开 本地 文件', onOpenStandalonePdf);
    add('library', Library, l('切换到文库', 'Go to Library'), 'library 文库 首页 home', () => onOpenWorkspace('library'));
    add('agent', Bot, l('打开 Buddy 智能助手', 'Open Buddy workspace'), 'buddy agent ai chat 助手', () => onOpenWorkspace('agent'));
    add('graph', GitBranch, l('打开知识图谱', 'Open knowledge graph'), 'graph 图谱 关系', () => onOpenWorkspace('graph'));
    add('notes', NotebookText, l('打开笔记工作区', 'Open notes workspace'), 'notes 笔记', () => onOpenWorkspace('notes'));
    add('theme', resolved === 'dark' ? Sun : Moon, resolved === 'dark' ? l('切换到浅色', 'Switch to light mode') : l('切换到深色', 'Switch to dark mode'),
      'theme dark light 主题 深色 浅色 外观', onToggleTheme);
    add('settings', Settings2, l('打开设置', 'Open settings'), 'settings preferences 设置 偏好 模型', onOpenPreferences, 'Ctrl+,');
    const modeLabel = appearance.daily ? l('选用后暂停每日换景', 'Pauses daily changes')
      : appearance.nightScene ? resolved === 'dark' ? l('更改深色场景', 'Edit dark scene') : l('更改浅色场景', 'Edit light scene')
        : undefined;
    for (const scene of [...SCENES, 'classic'] as const) {
      const plain = scene === 'classic';
      result.push({
        id: 'scene:' + scene, group: 'scenes', scene, Icon: plain ? PaintBucket : Images,
        title: plain ? l('还原纯色', 'Use classic') : l(...sceneNames[scene]),
        subtitle: plain && appearance.nightScene ? l('暂停昼夜搭配', 'Pauses scene pairing') : modeLabel,
        keywords: sceneNames[scene].join(' ') + ' ' + sceneKeywords[scene] + ' 风景 主题 scene theme',
        run: () => {
          const store = useThemeStore.getState();
          store.setAppearance(sceneChoice(store.appearance, scene, store.resolved));
        },
      });
    }
    return result;
  }, [appearance, commands, l, lastClosed, notes, onOpenGallery, onOpenNote, onOpenPaper, onOpenPreferences,
    onOpenStandalonePdf, onOpenWorkspace, onSelectTab, onToggleTheme, papers, resolved, tabs]);

  const matches = useMemo(() => filterPalette(items, scope, query), [items, scope, query]);
  const shown = matches.slice(0, limit);
  const selected = shown[activeIndex];
  const scene = selected?.scene;
  const pending = loading && (scope === 'papers' || scope === 'notes' || scope === 'all');
  const canRead = selected?.paper && !!paperPdfPath(selected.paper);
  const updateSearch = (group: PaletteScope, text: string) => {
    if (!attempt && (group === 'papers' || group === 'notes' || group === 'all')) {
      setLoading(true);
      setAttempt(1);
    }
    setScope(group);
    setActiveIndex(group === 'scenes' && !text.trim() ? [...SCENES, 'classic'].indexOf(current) : 0);
    setLimit(batch);
    setQuery(text);
    if (list.current) list.current.scrollTop = 0;
  };
  const selectScope = (group: PaletteScope) => {
    updateSearch(group, query);
    input.current?.focus();
  };
  const choose = (item: PaletteItem, locate = false) => {
    onClose();
    if (item.paper && locate) onOpenPaper(item.paper.id, true);
    else item.run();
  };

  useEffect(() => {
    if (scope !== 'scenes' || !scene || scene === current) return;
    const store = useThemeStore.getState();
    const timer = window.setTimeout(() => store.previewScene(scene), 120);
    return () => {
      window.clearTimeout(timer);
      store.previewScene(null);
    };
  }, [scene, current, scope]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>('[data-palette-index="' + activeIndex + '"]')?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, scope, query]);

  const labels: Record<PaletteScope, string> = {
    all: l('全部', 'All'), papers: l('论文', 'Papers'), notes: l('笔记', 'Notes'), tabs: l('标签页', 'Tabs'),
    actions: l('快捷操作', 'Commands'), scenes: l('风景', 'Scenes'),
  };
  const hint: Record<PaletteScope, string> = {
    all: l('搜索论文、笔记、标签页或快捷操作…', 'Search papers, notes, tabs, or commands…'),
    papers: l('标题、作者、标签、会议或 DOI…', 'Title, author, tag, venue, or DOI…'),
    notes: l('搜索笔记标题、标签或正文…', 'Search note titles, tags, or contents…'),
    tabs: l('切换到已打开的标签页…', 'Switch to an open tab…'),
    actions: l('找一个操作…', 'Find a command…'),
    scenes: l('按名称找风景，方向键预览…', 'Find a scene and preview with arrow keys…'),
  };
  const failed = (scope === 'all' ? missing : missing.filter(group => group === labels[scope])).join(' · ');
  const actionLabel = selected?.scene ? l('选用', 'Apply') : selected?.paper
    ? canRead ? l('阅读', 'Read') : l('查看题录', 'View record')
    : selected?.group === 'actions' ? l('执行', 'Run') : l('打开', 'Open');
  return (
    <LocalDialog className="rx-palette pq-popover-in" label={l('快捷搜索', 'Quick search')} onDismiss={onClose}>
      <div onKeyDown={event => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
          event.preventDefault();
          onClose();
        } else if (event.key === 'F1') {
          event.preventDefault();
          if (!event.repeat) selectScope(scope === 'actions' ? 'all' : 'actions');
        } else if (event.target === input.current) {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            if (!shown.length) return;
            const delta = event.key === 'ArrowDown' ? 1 : -1;
            if (delta === 1 && activeIndex + 1 === shown.length && matches.length > shown.length) {
              setLimit(limit + batch);
              setActiveIndex(activeIndex + 1);
            } else setActiveIndex((activeIndex + delta + shown.length) % shown.length);
          } else if (event.key === 'Enter' && selected) {
            event.preventDefault();
            if (!event.repeat && !(pending && query.trim())) choose(selected, event.shiftKey);
          }
        }
      }}>
        <div className="rx-palette-input">
          <Search size={17} />
          <input ref={input} data-dialog-focus role="combobox" aria-label={l('快捷搜索', 'Quick search')}
            aria-expanded="true" aria-controls="rx-palette-results" aria-autocomplete="list"
            aria-activedescendant={selected ? 'rx-palette-option-' + activeIndex : undefined}
            type="text" value={query} autoComplete="off" spellCheck={false}
            onChange={event => updateSearch(scope, event.target.value)} placeholder={hint[scope]} />
          {query ? (
            <button type="button" aria-label={l('清空搜索', 'Clear search')}
              onClick={() => { updateSearch(scope, ''); input.current?.focus(); }}><X size={16} /></button>
          ) : <kbd>Esc</kbd>}
        </div>
        <div className="rx-palette-scopes" role="group" aria-label={l('搜索范围', 'Search in')}>
          {scopeOrder.map(id => (
            <button type="button" key={id} data-palette-scope={id} aria-pressed={scope === id} onClick={() => selectScope(id)}>
              {labels[id]}{id === 'actions' && <kbd>F1</kbd>}
            </button>
          ))}
        </div>
        {failed && <div className="rx-palette-retry" role="alert">{failed} · {l('加载失败', 'Could not load')}
          <button type="button" onClick={() => setAttempt(attempt + 1)}><RotateCcw size={13} />{l('重试', 'Retry')}</button>
        </div>}
        <div ref={list} id="rx-palette-results" role="listbox" aria-label={l('搜索结果', 'Search results')} aria-busy={pending}>
          {!shown.length && !failed && <p role="status">{pending ? l('加载中…', 'Loading…') :
            !query && scope === 'tabs' ? l('还没打开论文或笔记', 'No open papers or notes') :
              l('没有找到匹配项', 'No matching results')}</p>}
          {shown.map((item, index) => {
            const prev = shown[index - 1];
            const heading = scope === 'all' || scope === 'actions';
            const active = activeIndex === index;
            const caption = (item.paper || item.group === 'notes') && item.subtitle;
            const suffix = item.paper ? paperPdfPath(item.paper) ? 'PDF' : l('仅题录', 'Record only')
              : caption ? null : item.subtitle;
            return (
              <div key={item.group + ':' + item.id}>
                {heading && (!prev || prev.group !== item.group || !!prev.local !== !!item.local) && (
                  <div className="rx-palette-group">{item.local ? l('当前页面', 'On this page') : labels[item.group]}</div>
                )}
                <button type="button" role="option" id={'rx-palette-option-' + index}
                  aria-selected={active} tabIndex={-1} data-palette-index={index} data-command-id={item.id}
                  onPointerMove={event => { if (event.pointerType === 'mouse' && !active) setActiveIndex(index); }}
                  onClick={() => choose(item)}>
                  {item.scene && item.scene !== 'classic'
                    ? <span className="rx-palette-scene"><SceneArt scene={item.scene} night={resolved === 'dark'} /></span>
                    : <item.Icon size={16} strokeWidth={1.75} />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{item.title}</span>
                    {caption && <small className="block truncate">{caption}</small>}
                  </span>
                  {suffix && <small className="max-w-[40%] truncate">{mac ? suffix.replace(/^Ctrl\+/, '⌘ ') : suffix}</small>}
                  {item.scene === current && <Check size={16} aria-label={l('当前风景', 'Current scene')} />}
                </button>
              </div>
            );
          })}
        </div>
        <footer>
          <span><kbd>↑</kbd><kbd>↓</kbd> {scope === 'scenes' ? l('预览', 'Preview') : l('选择', 'Select')}</span>
          {selected && <span><kbd>Enter</kbd> {actionLabel}</span>}
          {shown.length < matches.length && (
            <button type="button" data-palette-more onClick={() => {
              setActiveIndex(shown.length);
              setLimit(limit + batch);
              input.current?.focus();
            }}>{l('更多', 'More')} · {shown.length}/{matches.length}</button>
          )}
          {canRead && (
            <button type="button" data-palette-locate onClick={() => choose(selected, true)}>
              <kbd>Shift + Enter</kbd> {l('在文库定位', 'Show in library')}
            </button>
          )}
        </footer>
      </div>
    </LocalDialog>
  );
}
