import { useCallback, useEffect, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FloatingMenuSurface } from '../../components/FloatingMenuSurface';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Download,
  Highlighter,
  Loader2,
  Moon,
  MousePointer2,
  PenTool,
  Pin,
  ScanLine,
  Search,
  Sun,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { cn } from '../../utils/cn';
import { useThemeStore } from '../../stores/useThemeStore';
import { emitTogglePdfDarkInvert } from '../../app/appEvents';
import {
  getPdfAnnotationColorValue,
  PDF_ANNOTATION_COLOR_PRESETS,
  type PdfAnnotationColorTool,
  type PdfAnnotationToolColors,
} from './annotationColors';
import {
  getPdfAnnotationColorLabel,
  getPercentProgress,
} from './pdfViewerUtils';

type Localize = (zh: string, en: string) => string;

export type AnnotationEditorTool = 'none' | 'freetext' | 'ink';

type ToolbarToolKey = 'select' | 'highlight' | 'freetext' | 'ink';
type EditableToolbarToolKey = Extract<ToolbarToolKey, 'freetext' | 'ink'>;

interface ToolbarTool {
  key: ToolbarToolKey;
  label: string;
  icon: ReactNode;
}

interface PdfViewerToolbarProps {
  readingLight?: ReactNode;
  onToggleCrop?: () => void;
  cropRequested?: import('../../types/reader').PdfCropTarget;
  activeColorTool: PdfAnnotationColorTool;
  annotationColors: PdfAnnotationToolColors;
  canShowReadingHeatmapBar: boolean;
  currentPage: number;
  documentError: string;
  editorTool: AnnotationEditorTool;
  enableReadingHeatmap: boolean;
  hasLiveTextSelection: boolean;
  hasSelectedEditor: boolean;
  hideToolbar: boolean;
  l: Localize;
  loading: boolean;
  onActiveColorToolChange: Dispatch<SetStateAction<PdfAnnotationColorTool>>;
  onAnnotationToolColorChange: (tool: PdfAnnotationColorTool, value: string) => void;
  onCreateHighlight: () => void | Promise<void>;
  onDeleteSelected: () => void;
  onEditorToolChange: Dispatch<SetStateAction<AnnotationEditorTool>>;
  onSave: () => void | Promise<void>;
  onScrollToPage: (pageIndex: number) => void;
  onToggleReadingHeatmapBar: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoomValue?: (value: string) => void;
  onOpenFind?: () => void;
  findOpen?: boolean;
  scaleMode?: 'page-width' | 'page-fit' | 'auto' | 'custom';
  invertPdfInDarkMode?: boolean;
  pageCount: number;
  readingHeatmapToggleLabel: string;
  saveMessage: string;
  saving: boolean;
  showReadingHeatmapBar: boolean;
  translating: boolean;
  translationProgressCompleted: number;
  translationProgressTotal: number;
  zoomLabel: string;
}

export function PdfZoomControl({
  zoomLabel,
  scaleMode,
  onSetZoomValue,
  l,
}: {
  zoomLabel: string;
  scaleMode?: 'page-width' | 'page-fit' | 'auto' | 'custom';
  onSetZoomValue?: (value: string) => void;
  l: Localize;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const updateMenuPosition = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }

    if (rect.width === 0 || rect.height === 0) {
      setOpen(false);
      return;
    }

    const margin = 8;
    const gap = 6;
    const below = window.innerHeight - rect.bottom - gap - margin;
    const above = rect.top - gap - margin;
    const aboveButton = above > below;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const width = Math.min(window.innerWidth - 2 * margin, Math.max(136, rem * 9));
    setMenuStyle({
      width,
      left: Math.max(margin, Math.min(window.innerWidth - width - margin, rect.right - width)),
      maxHeight: Math.max(above, below),
      ...(aboveButton ? { bottom: window.innerHeight - rect.top + gap } : { top: rect.bottom + gap }),
    });
  }, []);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    updateMenuPosition();
    const numericMatch = zoomLabel.match(/^(\d+)%$/);
    setDraft(numericMatch ? numericMatch[1] : '');
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        (buttonRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.isComposing && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus({ preventScroll: true });
      }
    };

    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', updateMenuPosition, true);
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', updateMenuPosition, true);
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open, updateMenuPosition, zoomLabel]);

  const applyZoom = (value: string) => {
    onSetZoomValue?.(value);
    setOpen(false);
    buttonRef.current?.focus({ preventScroll: true });
  };

  if (!onSetZoomValue) {
    return (
      <div className="pq-chip h-7 px-2.5 text-pq-sm font-medium tabular-nums">
        {zoomLabel}
      </div>
    );
  }

  const presets: Array<{ value: string; label: string }> = [
    { value: 'page-width', label: l('适应宽度', 'Fit Width') },
    { value: 'page-fit', label: l('适应整页', 'Fit Page') },
    { value: '50', label: '50%' },
    { value: '75', label: '75%' },
    { value: '100', label: '100%' },
    { value: '125', label: '125%' },
    { value: '150', label: '150%' },
    { value: '200', label: '200%' },
  ];

  const menu = open ? (
    <div
      ref={menuRef}
      style={menuStyle}
      data-pdf-zoom-menu
      role="group"
      aria-label={l('调整 PDF 缩放比例', 'Adjust PDF zoom')}
      className="pq-popover-in fixed z-[10000] overflow-y-auto overscroll-contain rounded-[var(--pq-radius-md)] border border-[var(--pq-border-strong)] bg-[var(--pq-surface-1)] p-1.5 shadow-[var(--pq-shadow-dialog)]"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.trim()) {
            applyZoom(draft.trim());
          }
        }}
        className="mb-1 flex items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] px-2 py-1"
      >
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          value={draft}
          onChange={(event) => setDraft(event.target.value.replace(/[^\d]/g, '').slice(0, 3))}
          placeholder="25-400"
          aria-label={l('自定义缩放百分比', 'Custom zoom percentage')}
          className="w-full min-w-0 bg-transparent text-pq-sm tabular-nums text-[var(--pq-text)] outline-none placeholder:text-[var(--pq-text-faint)]"
        />
        <span className="shrink-0 text-pq-xs text-[var(--pq-text-faint)]">%</span>
      </form>

      <div className="flex flex-col">
        {presets.map((preset) => {
          const active =
            scaleMode && scaleMode !== 'custom'
              ? preset.value === scaleMode
              : zoomLabel === preset.label;

          return (
            <button
              key={preset.value}
              type="button"
              data-zoom={preset.value}
              aria-pressed={active}
              onClick={() => applyZoom(preset.value)}
              className={cn(
                'flex h-7 w-full items-center justify-between rounded-[var(--pq-radius-sm)] bg-transparent px-2 text-left text-pq-sm tabular-nums transition-colors hover:bg-[var(--pq-hover)]',
                active ? 'font-medium text-[var(--pq-accent)]' : 'text-[var(--pq-text)]',
              )}
            >
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  ) : null;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="pq-chip h-7 cursor-pointer px-2 text-pq-sm font-medium tabular-nums transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
        title={l('调整 PDF 缩放比例', 'Adjust PDF zoom')}
        aria-expanded={open}
      >
        {zoomLabel}
      </button>

      {typeof document === 'undefined' || !menu ? null : createPortal(menu, document.body)}
    </div>
  );
}

export function PdfPageControl({
  currentPage, pageCount, onScrollToPage, l,
}: Pick<PdfViewerToolbarProps, 'currentPage' | 'pageCount' | 'onScrollToPage' | 'l'>) {
  return (
    <div className="inline-flex items-center gap-0.5 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-0.5">
      <button
        type="button"
        onClick={() => onScrollToPage(Math.max(0, currentPage - 2))}
        disabled={!pageCount || currentPage <= 1}
        className="pq-icon-button h-6 w-6 disabled:opacity-40"
        title={l('上一页', 'Previous page')}
        aria-label={l('上一页', 'Previous page')}
      >
        <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.9} />
      </button>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!pageCount) return;
          const input = event.currentTarget.elements.namedItem('pqPageJump') as HTMLInputElement | null;
          const parsed = Number(input?.value ?? '');
          if (Number.isFinite(parsed) && parsed >= 1) {
            const clamped = Math.min(Math.max(pageCount, 1), Math.max(1, Math.round(parsed)));
            onScrollToPage(clamped - 1);
            if (input) input.value = String(clamped);
          } else if (input) {
            input.value = String(currentPage);
          }
          input?.blur();
        }}
        className="inline-flex items-center gap-1 px-1 text-pq-sm tabular-nums text-[var(--pq-text-muted)]"
      >
        <input
          key={currentPage}
          name="pqPageJump"
          disabled={!pageCount}
          type="text"
          inputMode="numeric"
          defaultValue={String(currentPage)}
          aria-label={l('跳转页码', 'Jump to page')}
          title={l('输入页码后按回车跳转', 'Type page number and press Enter')}
          onFocus={(event) => event.currentTarget.select()}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.currentTarget.value = String(currentPage);
              event.currentTarget.blur();
            }
          }}
          onBlur={(event) => {
            event.currentTarget.value = String(currentPage);
          }}
          className="h-6 w-9 rounded-[var(--pq-radius-sm)] bg-transparent text-center text-pq-sm font-medium text-[var(--pq-text)] outline-none focus:bg-[var(--pq-surface-2)] focus:ring-1 focus:ring-[var(--pq-accent)]"
        />
        <span className="select-none text-[var(--pq-text-faint)]">/ {pageCount || '–'}</span>
      </form>
      <button
        type="button"
        onClick={() => onScrollToPage(Math.min(Math.max(pageCount - 1, 0), currentPage))}
        disabled={currentPage >= Math.max(pageCount, 1)}
        className="pq-icon-button h-6 w-6 disabled:opacity-40"
        title={l('下一页', 'Next page')}
        aria-label={l('下一页', 'Next page')}
      >
        <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.9} />
      </button>
    </div>
  );
}

export function PdfViewerToolbar({
  readingLight,
  onToggleCrop,
  cropRequested,
  activeColorTool,
  annotationColors,
  canShowReadingHeatmapBar,
  currentPage,
  documentError,
  editorTool,
  enableReadingHeatmap,
  hasLiveTextSelection,
  hasSelectedEditor,
  hideToolbar,
  l,
  loading,
  onActiveColorToolChange,
  onAnnotationToolColorChange,
  onCreateHighlight,
  onDeleteSelected,
  onEditorToolChange,
  onSave,
  onScrollToPage,
  onToggleReadingHeatmapBar,
  onZoomIn,
  onZoomOut,
  onSetZoomValue,
  onOpenFind,
  findOpen = false,
  scaleMode,
  invertPdfInDarkMode = false,
  pageCount,
  readingHeatmapToggleLabel,
  saveMessage,
  saving,
  showReadingHeatmapBar,
  translating,
  translationProgressCompleted,
  translationProgressTotal,
  zoomLabel,
}: PdfViewerToolbarProps) {
  const resolvedTheme = useThemeStore((state) => state.resolved);
  const activeToolColor = annotationColors[activeColorTool];
  const [colorMenu, setColorMenu] = useState<{ x: number; y: number } | null>(null);
  const colors = (
    <>
      <div className="flex items-center gap-1.5">
        {PDF_ANNOTATION_COLOR_PRESETS.map((preset) => {
          const colorValue = getPdfAnnotationColorValue(preset, activeColorTool);
          const active = colorValue.toLowerCase() === activeToolColor.toLowerCase();
          const colorLabel = getPdfAnnotationColorLabel(preset.id, l);

          return (
            <button
              key={`${activeColorTool}-${preset.id}`}
              data-annotation-color
              type="button"
              aria-pressed={active}
              onClick={() => {
                onAnnotationToolColorChange(activeColorTool, colorValue);
                setColorMenu(null);
              }}
              className={cn(
                'h-5 w-5 rounded-full border-2 transition-colors',
                active
                  ? 'border-[var(--pq-text)] ring-2 ring-[var(--pq-surface-1)]'
                  : 'border-[var(--pq-surface-1)] hover:border-[var(--pq-border-strong)]',
              )}
              style={{ backgroundColor: colorValue }}
              title={colorLabel}
              aria-label={colorLabel}
            />
          );
        })}
      </div>
      <label
        className="inline-flex items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 py-0.5 text-pq-xs font-medium text-[var(--pq-text-muted)] transition-colors hover:border-[var(--pq-border-strong)] hover:text-[var(--pq-text)]"
        title={l('自定义颜色', 'Custom color')}
      >
        <input
          type="color"
          value={activeToolColor}
          aria-label={l('自定义颜色', 'Custom color')}
          onChange={(event) => onAnnotationToolColorChange(activeColorTool, event.target.value)}
          className="sr-only"
        />
        <span
          className="h-3.5 w-3.5 rounded-full border border-[var(--pq-border)]"
          style={{ backgroundColor: activeToolColor }}
        />
        <span className="hidden sm:inline">{l('自定义', 'Custom')}</span>
      </label>
    </>
  );
  const translationProgressRatio = getPercentProgress(
    translationProgressCompleted,
    translationProgressTotal,
  );
  const toolbarTools: ToolbarTool[] = [
    {
      key: 'select',
      label: l('选择', 'Select'),
      icon: <MousePointer2 className="h-4 w-4" strokeWidth={1.75} />,
    },
    {
      key: 'highlight',
      label: l('高亮', 'Highlight'),
      icon: <Highlighter className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      key: 'freetext',
      label: l('文本', 'Text'),
      icon: <Type className="h-4 w-4" strokeWidth={1.8} />,
    },
    {
      key: 'ink',
      label: l('手写', 'Ink'),
      icon: <PenTool className="h-4 w-4" strokeWidth={1.8} />,
    },
  ];

  const getToolLabel = (key: ToolbarToolKey) => {
    if (key === 'select') return l('选择文本', 'Select Text');
    if (key === 'highlight') return l('高亮', 'Highlight');
    if (key === 'freetext') return l('文本批注', 'Text Annotation');
    return l('手写批注', 'Ink Annotation');
  };

  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]',
        hideToolbar ? 'invisible pointer-events-none grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
      )}
      aria-hidden={hideToolbar}
    >
      <div className="min-h-0 overflow-hidden">
        <div className="pq-pdf-toolbar border-b border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 py-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[var(--pq-radius-sm)] border border-[var(--pq-border)] bg-[var(--pq-surface-2)] p-0.5">
          {toolbarTools.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                if (cropRequested) onToggleCrop?.();
                if (item.key === 'highlight') {
                  onActiveColorToolChange('highlight');
                  void onCreateHighlight();
                  return;
                }

                if (item.key === 'select') {
                  onEditorToolChange('none');
                  return;
                }

                const editableTool = item.key as EditableToolbarToolKey;
                onActiveColorToolChange(editableTool);
                onEditorToolChange((current) => (current === editableTool ? 'none' : editableTool));
              }}
              disabled={
                item.key === 'highlight'
                  ? !hasLiveTextSelection || editorTool !== 'none' || loading || saving
                  : loading || saving
              }
              title={getToolLabel(item.key)}
              aria-label={getToolLabel(item.key)}
              className={cn(
                'inline-flex h-7 w-7 items-center justify-center rounded-[var(--pq-radius-sm)] border text-[var(--pq-text-muted)] transition-colors disabled:opacity-45',
                ((item.key === 'select' && editorTool === 'none' && !cropRequested) ||
                  (item.key !== 'select' &&
                    item.key !== 'highlight' &&
                    editorTool === item.key))
                  ? 'border-[var(--pq-accent-border)] bg-[var(--pq-surface-1)] text-[var(--pq-accent)]'
                  : 'border-transparent bg-transparent hover:border-[var(--pq-border)] hover:bg-[var(--pq-surface-1)] hover:text-[var(--pq-text)]',
              )}
            >
              {item.icon}
            </button>
          ))}
          {onToggleCrop && (
            <button
              type="button"
              onClick={onToggleCrop}
              disabled={loading || saving}
              title={cropRequested === 'pin' ? l('取消对照框选', 'Cancel pinning') + ' (Esc)' :
                l('框选提问 (Alt + 拖动) 或钉在旁边 (Alt+P)', 'Ask Buddy (Alt + drag) or pin for comparison (Alt+P)')}
              aria-label={cropRequested === 'pin' ? l('取消对照框选', 'Cancel pinning') : l('框选问 Buddy', 'Ask about a PDF region')}
              aria-pressed={Boolean(cropRequested)}
              className="pq-icon-button pq-crop-trigger h-7 gap-1.5 px-2 text-pq-sm"
            >
              {cropRequested === 'pin' ? <Pin size={16} strokeWidth={1.8} /> : <ScanLine size={16} strokeWidth={1.8} />}
              <span>{cropRequested === 'pin' ? l('对照窗', 'Pin crop') : l('框选提问', 'Ask Buddy')}</span>
            </button>
          )}
        </div>

        <div className="pq-pdf-colors">
          {colors}
          <button type="button" className="pq-icon-button pq-pdf-color-menu"
            title={l('批注颜色', 'Annotation colors')} aria-label={l('批注颜色', 'Annotation colors')}
            aria-expanded={Boolean(colorMenu)}
            onClick={event => {
              const rect = event.currentTarget.getBoundingClientRect();
              setColorMenu({ x: rect.left, y: rect.bottom + 5 });
            }}>
            <span key={activeToolColor} className="h-4 w-4 rounded-full border border-[var(--pq-border)]" style={{ backgroundColor: activeToolColor }} />
          </button>
          {colorMenu && (
            <FloatingMenuSurface x={colorMenu.x} y={colorMenu.y} onClose={() => setColorMenu(null)}
              className="pq-acrylic flex items-center gap-2 p-2">
              {colors}
            </FloatingMenuSurface>
          )}
        </div>

        <div className="pq-page-tools flex flex-wrap items-center gap-1.5">
          <PdfPageControl currentPage={currentPage} pageCount={pageCount} onScrollToPage={onScrollToPage} l={l} />
          <div className="inline-flex items-center gap-0.5">
            <button
              type="button"
              onClick={onZoomOut}
              className="pq-icon-button h-7 w-7 border border-[var(--pq-border)] bg-[var(--pq-surface-1)]"
              title={l('缩小 (Ctrl+-)', 'Zoom out (Ctrl+-)')}
              aria-label={l('缩小', 'Zoom out')}
            >
              <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
            <PdfZoomControl
              zoomLabel={zoomLabel}
              scaleMode={scaleMode}
              onSetZoomValue={onSetZoomValue}
              l={l}
            />
            <button
              type="button"
              onClick={onZoomIn}
              className="pq-icon-button h-7 w-7 border border-[var(--pq-border)] bg-[var(--pq-surface-1)]"
              title={l('放大 (Ctrl+=)', 'Zoom in (Ctrl+=)')}
              aria-label={l('放大', 'Zoom in')}
            >
              <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          </div>
          {readingLight}
          {onOpenFind ? (
            <button
              type="button"
              onClick={onOpenFind}
              className={cn(
                'pq-icon-button h-7 w-7 border',
                findOpen
                  ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)]',
              )}
              title={l('查找 (Ctrl+F)', 'Find (Ctrl+F)')}
              aria-label={l('在 PDF 中查找', 'Find in PDF')}
              aria-pressed={findOpen}
            >
              <Search className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          ) : null}
          {resolvedTheme === 'dark' ? (
            <button
              type="button"
              onClick={emitTogglePdfDarkInvert}
              className={cn(
                'pq-icon-button h-7 w-7 border',
                invertPdfInDarkMode
                  ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] text-[var(--pq-accent)]'
                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-muted)]',
              )}
              title={
                invertPdfInDarkMode
                  ? l('恢复 PDF 白底显示', 'Show original white PDF')
                  : l('反色暗黑模式阅读 PDF', 'Invert PDF for dark mode')
              }
              aria-label={l('切换 PDF 暗黑反色', 'Toggle PDF dark inversion')}
              aria-pressed={invertPdfInDarkMode}
            >
              {invertPdfInDarkMode ? (
                <Sun className="h-3.5 w-3.5" strokeWidth={1.8} />
              ) : (
                <Moon className="h-3.5 w-3.5" strokeWidth={1.8} />
              )}
            </button>
          ) : null}
          {enableReadingHeatmap ? (
            <button
              type="button"
              onClick={onToggleReadingHeatmapBar}
              disabled={!canShowReadingHeatmapBar}
              className={cn(
                'pq-icon-button h-7 w-7 border disabled:cursor-not-allowed disabled:opacity-45',
                showReadingHeatmapBar
                  ? 'border-[var(--pq-accent-border)] bg-[var(--pq-accent-bg)] text-[var(--pq-accent)]'
                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)]',
              )}
              title={readingHeatmapToggleLabel}
              aria-label={readingHeatmapToggleLabel}
            >
              <Activity className="h-3.5 w-3.5" strokeWidth={1.8} />
            </button>
          ) : null}
          {hasSelectedEditor && <button
            type="button"
            onClick={onDeleteSelected}
            disabled={!hasSelectedEditor || loading || saving}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-[var(--pq-radius-sm)] border px-2.5 text-pq-sm font-medium transition-colors disabled:opacity-45',
              hasSelectedEditor && !loading && !saving
                ? 'border-[var(--pq-border)] bg-[var(--pq-error-bg)] text-[var(--pq-error)]'
                : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-text-faint)]',
            )}
            title={l('删除当前选中的 PDF 批注', 'Delete the selected PDF annotation')}
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden xl:inline">{l('删除批注', 'Delete')}</span>
          </button>}
          <button
            type="button"
            data-export-pdf
            onClick={() => void onSave()}
            disabled={saving || loading}
            className="pq-button h-7 gap-1.5 px-2.5 text-pq-sm disabled:opacity-55"
            title={l('导出批注 PDF', 'Export Annotated PDF')}
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.8} />
            ) : (
              <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
            )}
            <span className="hidden sm:inline">
              {saving ? l('导出中...', 'Exporting...') : l('导出 PDF', 'Export PDF')}
            </span>
          </button>
        </div>
      </div>

      {saveMessage ? <div className="mt-1.5 text-xs text-[var(--pq-success)]">{saveMessage}</div> : null}
      {documentError ? <div className="mt-1.5 text-xs text-[var(--pq-error)]">{documentError}</div> : null}
      {translating && translationProgressTotal > 0 ? (
        <div className="mt-2 rounded-[var(--pq-radius-sm)] border border-[var(--pq-accent-border)] bg-[var(--pq-accent-soft)] px-3 py-2">
          <div className="flex items-center justify-between gap-3 text-xs font-medium text-[var(--pq-accent)]">
            <span>{l('文档翻译进度', 'Document translation progress')}</span>
            <span className="tabular-nums">
              {translationProgressCompleted}/{translationProgressTotal}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--pq-surface-3)]">
            <div
              className="h-full rounded-full bg-[var(--pq-accent)] transition-[width] duration-300"
              style={{ width: `${translationProgressRatio}%` }}
            />
          </div>
        </div>
      ) : null}
        </div>
      </div>
    </div>
  );
}
