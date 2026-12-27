import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import type { Editor } from '@tiptap/core';
import { useEditorState } from '@tiptap/react';
import {
  Bold,
  ChevronDown,
  ChevronUp,
  Ellipsis,
  Code,
  Code2,
  FileText,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  ImageIcon,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  Redo2,
  RemoveFormatting,
  Sigma,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { focusTextPosition } from './noteEditorBlockUtils.ts';
import {
  componentBlockNode,
  insertImageFilesIntoView,
  NOTE_TEMPLATES,
  paragraphNode,
  type NoteTemplate,
} from './noteEditorUtils';

import { useLocaleText } from '../../i18n/uiLanguage';

const TOOLBAR_TEXT = {
  editorLoading: 'Loading editor...',
  linkPrompt: '\u8f93\u5165\u94fe\u63a5\u5730\u5740',
  imagePrompt: '\u8f93\u5165\u56fe\u7247\u5730\u5740\u6216\u672c\u5730 data URL',
  mathPrompt: '\u8f93\u5165 LaTeX \u516c\u5f0f',
};

const TABLE_MENU_WIDTH = 208;
const TABLE_MENU_HEIGHT = 230;
const FLOATING_MENU_GAP = 8;
const FLOATING_MENU_PADDING = 12;

function getFloatingMenuPosition(anchor: HTMLElement, width: number, height: number) {
  const rect = anchor.getBoundingClientRect();
  const left = Math.max(
    FLOATING_MENU_PADDING,
    Math.min(rect.left, window.innerWidth - width - FLOATING_MENU_PADDING),
  );
  const bottomTop = rect.bottom + FLOATING_MENU_GAP;
  const top = bottomTop + height <= window.innerHeight - FLOATING_MENU_PADDING
    ? bottomTop
    : Math.max(FLOATING_MENU_PADDING, rect.top - height - FLOATING_MENU_GAP);

  return { left, top };
}

interface ToolbarButtonProps {
  primary?: boolean;
  active?: boolean;
  buttonRef?: React.Ref<HTMLButtonElement>;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolbarButton({ primary, active, buttonRef, disabled, title, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      ref={buttonRef}
      data-primary-tool={primary || undefined}
      aria-label={title}
      aria-pressed={active}
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'pq-icon-button h-7 w-7 shrink-0',
        active ? 'bg-[var(--pq-accent-bg)] text-[var(--pq-accent)]' : '',
      )}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div className="mx-1 h-4 w-px shrink-0 bg-[var(--pq-border)]" />;
}

interface ToolbarEditorState {
  isParagraph: boolean;
  isHeading1: boolean;
  isHeading2: boolean;
  isHeading3: boolean;
  isBold: boolean;
  isItalic: boolean;
  isUnderline: boolean;
  isStrike: boolean;
  isInlineCode: boolean;
  isHighlight: boolean;
  highlightColor: string;
  textColor: string;
  isBulletList: boolean;
  isOrderedList: boolean;
  isTaskList: boolean;
  isBlockquote: boolean;
  isCodeBlock: boolean;
  isLink: boolean;
  canUndo: boolean;
  canRedo: boolean;
}

const EMPTY_TOOLBAR_STATE: ToolbarEditorState = {
  isParagraph: false,
  isHeading1: false,
  isHeading2: false,
  isHeading3: false,
  isBold: false,
  isItalic: false,
  isUnderline: false,
  isStrike: false,
  isInlineCode: false,
  isHighlight: false,
  highlightColor: '',
  textColor: '',
  isBulletList: false,
  isOrderedList: false,
  isTaskList: false,
  isBlockquote: false,
  isCodeBlock: false,
  isLink: false,
  canUndo: false,
  canRedo: false,
};

const TEXT_COLOR_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: '主题红', value: '#b91c1c' },
  { label: '珊瑚橙', value: '#c2410c' },
  { label: '琥珀黄', value: '#b45309' },
  { label: '松叶绿', value: '#15803d' },
  { label: '青碧色', value: '#0f766e' },
  { label: '钢蓝色', value: '#1d4ed8' },
  { label: '靛紫色', value: '#6d28d9' },
  { label: '玫瑰粉', value: '#be185d' },
  { label: '中性灰', value: '#6b7280' },
];

const HIGHLIGHT_PRESETS: ReadonlyArray<{ label: string; value: string }> = [
  { label: '暖黄', value: '#fef08a' },
  { label: '嫩绿', value: '#bbf7d0' },
  { label: '冰蓝', value: '#bae6fd' },
  { label: '浅粉', value: '#fbcfe8' },
  { label: '淡紫', value: '#ddd6fe' },
  { label: '杏橙', value: '#fed7aa' },
];

export function NoteEditorToolbar({ editor, compact = false }: { editor: Editor | null; compact?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const l = useLocaleText();
  const [tableOpen, setTableOpen] = useState(false);
  const [tableSize, setTableSize] = useState({ rows: 3, cols: 3 });
  const [tableMenuPosition, setTableMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateAnchor, setTemplateAnchor] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [colorMenu, setColorMenu] = useState<null | { kind: 'text' | 'highlight'; x: number; y: number }>(null);
  const [inputMenu, setInputMenu] = useState<null | {
    kind: 'link' | 'image' | 'math';
    value: string;
  }>(null);
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const tableButtonRef = useRef<HTMLButtonElement | null>(null);
  const tableMenuRef = useRef<HTMLDivElement | null>(null);
  const editorState = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => {
      if (!currentEditor || currentEditor.isDestroyed) return EMPTY_TOOLBAR_STATE;

      try {
        return {
          isParagraph: currentEditor.isActive('paragraph'),
          isHeading1: currentEditor.isActive('heading', { level: 1 }),
          isHeading2: currentEditor.isActive('heading', { level: 2 }),
          isHeading3: currentEditor.isActive('heading', { level: 3 }),
          isBold: currentEditor.isActive('bold'),
          isItalic: currentEditor.isActive('italic'),
          isUnderline: currentEditor.isActive('underline'),
          isStrike: currentEditor.isActive('strike'),
          isInlineCode: currentEditor.isActive('code'),
          isHighlight: currentEditor.isActive('highlight'),
          highlightColor: String(currentEditor.getAttributes('highlight')?.color || ''),
          textColor: String(currentEditor.getAttributes('textStyle')?.color || ''),
          isBulletList: currentEditor.isActive('bulletList'),
          isOrderedList: currentEditor.isActive('orderedList'),
          isTaskList: currentEditor.isActive('taskList'),
          isBlockquote: currentEditor.isActive('blockquote'),
          isCodeBlock: currentEditor.isActive('codeBlock'),
          isLink: currentEditor.isActive('link'),
          canUndo: currentEditor.can().undo(),
          canRedo: currentEditor.can().redo(),
        };
      } catch {
        return EMPTY_TOOLBAR_STATE;
      }
    },
  }) ?? EMPTY_TOOLBAR_STATE;

  useEffect(() => {
    if (!tableOpen) {
      setTableMenuPosition(null);
      return undefined;
    }

    const updateTableMenuPosition = () => {
      const anchor = tableButtonRef.current;
      if (!anchor) return;

      setTableMenuPosition(getFloatingMenuPosition(anchor, TABLE_MENU_WIDTH, TABLE_MENU_HEIGHT));
    };

    updateTableMenuPosition();
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (tableButtonRef.current?.contains(target) || tableMenuRef.current?.contains(target)) return;

      setTableOpen(false);
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setTableOpen(false);
    };

    window.addEventListener('resize', updateTableMenuPosition);
    window.addEventListener('scroll', updateTableMenuPosition, true);
    window.addEventListener('pointerdown', closeOnOutsidePointer);
    window.addEventListener('keydown', closeOnEscape);

    return () => {
      window.removeEventListener('resize', updateTableMenuPosition);
      window.removeEventListener('scroll', updateTableMenuPosition, true);
      window.removeEventListener('pointerdown', closeOnOutsidePointer);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [tableOpen]);

  if (!editor) {
    return (
      <div className="flex h-10 items-center border-b border-[var(--pq-border)] px-3 text-xs text-[var(--pq-text-faint)]">
        {TOOLBAR_TEXT.editorLoading}
      </div>
    );
  }

  const chain = () => editor.chain().focus();
  const toggleTableMenu = () => {
    const nextOpen = !tableOpen;

    setInputMenu(null);
    setTemplateOpen(false);
    setTableOpen(nextOpen);
    if (nextOpen && tableButtonRef.current) {
      setTableMenuPosition(getFloatingMenuPosition(tableButtonRef.current, TABLE_MENU_WIDTH, TABLE_MENU_HEIGHT));
    }
  };
  const openInputMenu = (kind: 'link' | 'image' | 'math') => {
    const previousUrl = kind === 'link'
      ? String(editor.getAttributes('link').href ?? '')
      : '';

    setTableOpen(false);
    setTemplateOpen(false);
    setInputMenu({ kind, value: kind === 'math' ? 'E = mc^2' : previousUrl });
  };
  const insertTemplate = (template: NoteTemplate) => {
    chain().insertContent([...template.content, paragraphNode()]).run();
    setTemplateOpen(false);
  };
  const insertComponentBlock = () => {
    const insertAt = editor.state.selection.to;
    chain()
      .insertContent(componentBlockNode('Component'), { updateSelection: false })
      .run();
    focusTextPosition(editor, insertAt + 2);
  };
  const submitInputMenu = () => {
    if (!inputMenu) return;

    const value = inputMenu.value.trim();
    if (inputMenu.kind === 'link') {
      if (!value) {
        chain().unsetLink().run();
      } else {
        chain().extendMarkRange('link').setLink({ href: value }).run();
      }
    } else if (inputMenu.kind === 'image') {
      if (value) chain().setImage({ src: value }).run();
    } else if (value) {
      chain().insertInlineMath({ latex: value }).run();
    }

    setInputMenu(null);
  };

  return (
    <div ref={toolbarRef} data-compact-toolbar={compact && !expanded || undefined}
      className="relative flex min-h-10 flex-wrap items-center gap-x-0.5 gap-y-1 border-b border-[var(--pq-border)] bg-[var(--pq-surface)] px-3 py-1.5">
      <ToolbarButton primary title={l('撤销', 'Undo')} disabled={!editorState.canUndo} onClick={() => chain().undo().run()}>
        <Undo2 className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton primary title={l('重做', 'Redo')} disabled={!editorState.canRedo} onClick={() => chain().redo().run()}>
        <Redo2 className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton title={l('正文', 'Paragraph')} active={editorState.isParagraph} onClick={() => chain().setParagraph().run()}>
        <Pilcrow className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('一级标题', 'Heading 1')} active={editorState.isHeading1} onClick={() => chain().toggleHeading({ level: 1 }).run()}>
        <Heading1 className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton primary title={l('二级标题', 'Heading 2')} active={editorState.isHeading2} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
        <Heading2 className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('三级标题', 'Heading 3')} active={editorState.isHeading3} onClick={() => chain().toggleHeading({ level: 3 }).run()}>
        <Heading3 className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton primary title={l('加粗', 'Bold')} active={editorState.isBold} onClick={() => chain().toggleBold().run()}>
        <Bold className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton primary title={l('斜体', 'Italic')} active={editorState.isItalic} onClick={() => chain().toggleItalic().run()}>
        <Italic className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('下划线', 'Underline')} active={editorState.isUnderline} onClick={() => chain().toggleUnderline().run()}>
        <Underline className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('删除线', 'Strike')} active={editorState.isStrike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('行内代码', 'Inline code')} active={editorState.isInlineCode} onClick={() => chain().toggleCode().run()}>
        <Code className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <button
        type="button"
        title={l('文字颜色', 'Text colour')}
        aria-label={l('文字颜色', 'Text colour')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setTemplateOpen(false);
          setTableOpen(false);
          setInputMenu(null);
          setColorMenu((cur) =>
            cur?.kind === 'text' ? null : { kind: 'text', x: rect.left, y: rect.bottom + 6 },
          );
        }}
        className={cn(
          'pq-icon-button relative flex h-7 w-7 flex-col items-center justify-center rounded-[var(--pq-radius-sm)]',
          colorMenu?.kind === 'text' && 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
        )}
      >
        <span className="text-pq-base font-semibold leading-none text-[var(--pq-text)]">A</span>
        <span
          className="mt-[2px] h-[2.5px] w-3.5 rounded-full"
          style={{ backgroundColor: editorState.textColor || 'var(--pq-accent)' }}
        />
      </button>
      <button
        type="button"
        data-primary-tool
        title={l('高亮背景色', 'Highlight')}
        aria-label={l('高亮背景色', 'Highlight')}
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setTemplateOpen(false);
          setTableOpen(false);
          setInputMenu(null);
          setColorMenu((cur) =>
            cur?.kind === 'highlight' ? null : { kind: 'highlight', x: rect.left, y: rect.bottom + 6 },
          );
        }}
        className={cn(
          'pq-icon-button relative flex h-7 w-7 flex-col items-center justify-center rounded-[var(--pq-radius-sm)]',
          (editorState.isHighlight || colorMenu?.kind === 'highlight') && 'bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]',
        )}
      >
        <Highlighter className="h-3.5 w-3.5" strokeWidth={1.8} />
        <span
          className="absolute bottom-[3px] h-[2px] w-3.5 rounded-full"
          style={{ backgroundColor: editorState.highlightColor || '#fef08a' }}
        />
      </button>
      <ToolbarButton
        title={l('清除格式', 'Clear formatting')}
        onClick={() => chain().unsetAllMarks().run()}
      >
        <RemoveFormatting className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton primary title={l('无序列表', 'Bullet list')} active={editorState.isBulletList} onClick={() => chain().toggleBulletList().run()}>
        <List className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('有序列表', 'Ordered list')} active={editorState.isOrderedList} onClick={() => chain().toggleOrderedList().run()}>
        <ListOrdered className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton primary title={l('任务列表', 'Task list')} active={editorState.isTaskList} onClick={() => chain().toggleTaskList().run()}>
        <ListChecks className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton primary title={l('引用', 'Quote')} active={editorState.isBlockquote} onClick={() => chain().toggleBlockquote().run()}>
        <Quote className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('代码块', 'Code block')} active={editorState.isCodeBlock} onClick={() => chain().toggleCodeBlock().run()}>
        <Code2 className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('分割线', 'Divider')} onClick={() => chain().setHorizontalRule().run()}>
        <Minus className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <Divider />
      <ToolbarButton title={l('插入组件', 'Component')} onClick={insertComponentBlock}>
        <FileText className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <div className="relative">
        <button
          type="button"
          className="pq-button h-7 gap-1 px-2 text-xs"
          onClick={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setTemplateAnchor({ x: rect.left, y: rect.bottom + 6 });
            setInputMenu(null);
            setTableOpen(false);
            setTemplateOpen((open) => !open);
          }}
          title={l('模板', 'Templates')}
        >
          <FileText className="h-3.5 w-3.5" strokeWidth={1.8} />
          <span>{l('模板', 'Template')}</span>
          <ChevronDown className="h-3 w-3" strokeWidth={1.8} />
        </button>
        {templateOpen ? (
          <FloatingMenuSurface
            x={templateAnchor.x}
            y={templateAnchor.y}
            onClose={() => setTemplateOpen(false)}
            className="pq-note-toolbar-menu pq-popover-in w-64"
          >
            {NOTE_TEMPLATES.map((template) => (
              <button key={template.id} type="button" onClick={() => insertTemplate(template)}>
                <FileText className="h-4 w-4" strokeWidth={1.8} />
                <span className="min-w-0">
                  <span className="block truncate">{template.label}</span>
                  <span className="block truncate text-pq-xs font-normal text-[var(--pq-text-faint)]">
                    {template.description}
                  </span>
                </span>
              </button>
            ))}
          </FloatingMenuSurface>
        ) : null}
      </div>
      <div className="relative">
        <ToolbarButton
          buttonRef={tableButtonRef}
          title={l('表格', 'Table')}
          active={tableOpen}
          onClick={toggleTableMenu}
        >
          <Table2 className="h-3.5 w-3.5" strokeWidth={1.8} />
        </ToolbarButton>
        {tableOpen && tableMenuPosition && typeof document !== 'undefined' ? createPortal(
          <div
            ref={tableMenuRef}
            className="fixed z-[10000] rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface)] p-2 shadow-[var(--pq-shadow-dialog)]"
            style={{ left: tableMenuPosition.left, top: tableMenuPosition.top, width: TABLE_MENU_WIDTH }}
          >
            <div className="mb-2 px-1 text-xs text-[var(--pq-text-muted)]">
              {tableSize.rows} x {tableSize.cols}
            </div>
            <div className="grid grid-cols-8 gap-1">
              {Array.from({ length: 64 }, (_, index) => {
                const row = Math.floor(index / 8) + 1;
                const col = (index % 8) + 1;
                const active = row <= tableSize.rows && col <= tableSize.cols;

                return (
                  <button
                    key={`${row}-${col}`}
                    type="button"
                    aria-label={`Insert ${row} by ${col} table`}
                    onMouseEnter={() => setTableSize({ rows: row, cols: col })}
                    onFocus={() => setTableSize({ rows: row, cols: col })}
                    onClick={() => {
                      chain().insertTable({ rows: row, cols: col, withHeaderRow: true }).run();
                      setTableOpen(false);
                    }}
                    className={cn(
                      'h-5 w-5 rounded border transition',
                      active
                        ? 'border-[var(--pq-accent)] bg-[var(--pq-accent-bg)]'
                        : 'border-[var(--pq-border)] bg-[var(--pq-bg-secondary)] hover:border-[var(--pq-border-strong)]',
                    )}
                  />
                );
              })}
            </div>
          </div>,
          document.body,
        ) : null}
      </div>
      <ToolbarButton primary title={l('公式', 'Math')} onClick={() => openInputMenu('math')}>
        <Sigma className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton primary title={l('链接', 'Link')} active={editorState.isLink} onClick={() => openInputMenu('link')}>
        <Link2 className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      <ToolbarButton title={l('图片', 'Image')} onClick={() => openInputMenu('image')}>
        <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.8} />
      </ToolbarButton>
      {compact && (
        <button type="button" className="pq-icon-button ml-auto h-7 w-7" data-primary-tool
          data-note-more-tools aria-expanded={expanded}
          title={expanded ? l('收起格式工具', 'Fewer formatting tools') : l('更多格式工具', 'More formatting tools')}
          onClick={() => {
            setTemplateOpen(false);
            setTableOpen(false);
            setColorMenu(null);
            setInputMenu(null);
            setExpanded(value => !value);
          }}>
          {expanded ? <ChevronUp size={15} /> : <Ellipsis size={16} />}
        </button>
      )}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          insertImageFilesIntoView(editor.view, files);
          event.currentTarget.value = '';
          setInputMenu(null);
        }}
      />
      {colorMenu ? (
        <FloatingMenuSurface
          x={colorMenu.x}
          y={colorMenu.y}
          onClose={() => setColorMenu(null)}
          className="pq-popover-in w-52 rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-2.5 shadow-[var(--pq-shadow-dialog)]"
        >
          <div className="mb-2 flex items-center justify-between text-pq-xs font-medium text-[var(--pq-text-faint)]">
            <span>{colorMenu.kind === 'text' ? '文字颜色' : '高亮背景色'}</span>
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                if (colorMenu.kind === 'text') {
                  chain().unsetColor().run();
                } else {
                  chain().unsetHighlight().run();
                }
                setColorMenu(null);
              }}
              className="bg-transparent text-pq-xs text-[var(--pq-accent)] hover:underline"
            >
              {colorMenu.kind === 'text' ? '恢复默认' : '清除高亮'}
            </button>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {(colorMenu.kind === 'text' ? TEXT_COLOR_PRESETS : HIGHLIGHT_PRESETS).map((swatch) => {
              const active =
                colorMenu.kind === 'text'
                  ? editorState.textColor.toLowerCase() === swatch.value.toLowerCase()
                  : editorState.highlightColor.toLowerCase() === swatch.value.toLowerCase();
              return (
                <button
                  key={swatch.value}
                  type="button"
                  title={swatch.label}
                  aria-label={swatch.label}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => {
                    if (colorMenu.kind === 'text') {
                      chain().setColor(swatch.value).run();
                    } else {
                      chain().toggleHighlight({ color: swatch.value }).run();
                    }
                    setColorMenu(null);
                  }}
                  className={cn(
                    'h-7 w-full rounded-[var(--pq-radius-sm)] border transition-transform hover:scale-105',
                    active ? 'border-[var(--pq-text)] ring-1 ring-[var(--pq-accent)]' : 'border-[var(--pq-border)]',
                  )}
                  style={{ backgroundColor: swatch.value }}
                />
              );
            })}
            <label
              title="自定义颜色"
              className="flex h-7 w-full cursor-pointer items-center justify-center rounded-[var(--pq-radius-sm)] border border-dashed border-[var(--pq-border-strong)] bg-[var(--pq-surface-2)] text-pq-xs font-medium text-[var(--pq-text-muted)] hover:border-[var(--pq-accent)] hover:text-[var(--pq-accent)]"
            >
              <input
                type="color"
                value={
                  colorMenu.kind === 'text'
                    ? /^#[0-9a-f]{6}$/i.test(editorState.textColor)
                      ? editorState.textColor
                      : '#275780'
                    : /^#[0-9a-f]{6}$/i.test(editorState.highlightColor)
                      ? editorState.highlightColor
                      : '#fef08a'
                }
                onChange={(event) => {
                  const nextHex = event.target.value;
                  if (colorMenu.kind === 'text') {
                    chain().setColor(nextHex).run();
                  } else {
                    chain().setHighlight({ color: nextHex }).run();
                  }
                }}
                className="sr-only"
              />
              +
            </label>
          </div>
        </FloatingMenuSurface>
      ) : null}

      {inputMenu ? (() => {
        const barRect = toolbarRef.current?.getBoundingClientRect();
        const anchorX = barRect ? Math.max(8, barRect.right - 332) : 16;
        const anchorY = barRect ? barRect.bottom + 6 : 80;
        return (
          <FloatingMenuSurface
            x={anchorX}
            y={anchorY}
            onClose={() => setInputMenu(null)}
            className="pq-popover-in w-[min(320px,calc(100vw-24px))] rounded-[var(--pq-radius-md)] border border-[var(--pq-border)] bg-[var(--pq-surface)] p-2 shadow-[var(--pq-shadow-dialog)]"
          >
            <form
              className="flex items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                submitInputMenu();
              }}
            >
              <input
                autoFocus
                value={inputMenu.value}
                onChange={(event) => setInputMenu({ ...inputMenu, value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setInputMenu(null);
                }}
                placeholder={
                  inputMenu.kind === 'link'
                    ? TOOLBAR_TEXT.linkPrompt
                    : inputMenu.kind === 'image'
                      ? TOOLBAR_TEXT.imagePrompt
                      : TOOLBAR_TEXT.mathPrompt
                }
                className="pq-input h-8 min-w-0 flex-1 px-2 text-xs"
              />
              <button type="submit" className="pq-button-primary h-8 px-3 text-xs">
                Insert
              </button>
              {inputMenu.kind === 'image' ? (
                <button
                  type="button"
                  className="pq-button h-8 px-3 text-xs"
                  onClick={() => imageInputRef.current?.click()}
                >
                  File
                </button>
              ) : null}
              <button
                type="button"
                className="pq-icon-button h-8 w-8 shrink-0"
                onClick={() => setInputMenu(null)}
                aria-label="Close"
              >
                <X className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </form>
          </FloatingMenuSurface>
        );
      })() : null}
    </div>
  );
}
