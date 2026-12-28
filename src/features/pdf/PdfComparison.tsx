import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import {
  ArrowUpRight, BookImage, ChevronDown, ChevronUp, GripVertical, Maximize2, Minimize2, Minus, Pin, Plus, X,
} from 'lucide-react';
import { editJacket } from '../literature/useBookJacket';
import { LIBRARY_PREFIX } from '../desk/readingDesk';
import { usePageCommands } from '../../components/pageCommands';
import { useLocaleText } from '../../i18n/uiLanguage';
import type { DocumentChatAttachment } from '../../types/reader';
import { isEditableTarget } from './pdfPageDomUtils';
import { comparisonFrame, moveComparison, type Point } from './pdfComparisonFrame';
import './pdfComparison.css';

type Shot = DocumentChatAttachment;
interface Options {
  active: boolean;
  source: string;
  workspaceId?: string;
  taking: boolean;
  onStart?: () => void;
  onJump: (page: number, ratio?: number) => void;
  onAdd?: (attachment: Shot) => void;
}

// The image belongs to the PDF viewer and is intentionally absent from the
// note, history, clipboard and Buddy stores. Keep only the latest frame.
export function usePdfComparison({ active, source, workspaceId, taking, onStart, onJump, onAdd }: Options) {
  const l = useLocaleText();
  const [saved, setSaved] = useState<{ source: string; shot: Shot }>();
  const [folded, setFolded] = useState(false);
  const shot = saved?.source === source ? saved.shot : undefined;
  useEffect(() => { setSaved(prev => prev?.source === source ? prev : undefined); }, [source]);
  const pin = useCallback((shot: Shot) => {
    if (!shot.dataUrl || !shot.pdfLocation?.pageNumber || !source) return;
    setSaved({ source, shot });
    setFolded(false);
  }, [source]);
  const start = useRef(onStart);
  useLayoutEffect(() => { start.current = onStart; });
  const enabled = active && !!onStart;
  useEffect(() => {
    if (!enabled) return;
    const press = (event: KeyboardEvent) => {
      if (!event.altKey || event.code !== 'KeyP' || event.repeat || event.ctrlKey || event.metaKey ||
          event.shiftKey || event.defaultPrevented || event.isComposing || isEditableTarget(event.target) ||
          document.querySelector('dialog[open], [role="menu"]')) return;
      event.preventDefault();
      start.current?.();
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [enabled]);

  const paperId = workspaceId?.startsWith(LIBRARY_PREFIX) ? workspaceId.slice(LIBRARY_PREFIX.length) : undefined;
  const newLabel = shot ? l('重新框选对照图', 'Replace pinned crop') : l('框选到对照窗', 'Pin a PDF region');
  usePageCommands(enabled, () => [
    { id: 'pin-region', title: newLabel, Icon: Pin, subtitle: 'Alt+P',
      keywords: '对照 钉住 小窗 置顶 图片 图表 公式 pin crop compare figure floating', run: () => start.current?.() },
    ...(shot && !taking ? [{
      id: 'pin-fold', Icon: folded ? ChevronUp : ChevronDown,
      title: folded ? l('展开对照窗', 'Show pinned crop') : l('收起对照窗', 'Minimize pinned crop'),
      keywords: 'compare image pin 对照 图表 小窗', run: () => setFolded(!folded),
    }] : []),
  ]);
  return {
    pin, replacing: !!shot,
    surface: shot && <Comparison key={shot.id} paperId={paperId} shot={shot} hidden={!active || taking} folded={folded}
      setFolded={setFolded} onClose={() => setSaved(undefined)} onAdd={onAdd} onJump={onJump} />,
  };
}

interface Props extends Pick<Options, 'onJump' | 'onAdd'> {
  paperId?: string;
  shot: Shot;
  folded: boolean;
  hidden: boolean;
  setFolded: (folded: boolean) => void;
  onClose: () => void;
}

function Comparison({ paperId, shot, folded, hidden, setFolded, onClose, onJump, onAdd }: Props) {
  const l = useLocaleText();
  const host = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [aspect, setAspect] = useState(0);
  const [large, setLarge] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [anchor, setAnchor] = useState<Point>({ x: 1, y: 1 });
  const drag = useRef<{ id: number; x: number; y: number; start: Point }>();
  const frame = comparisonFrame(size, anchor, aspect, large, folded);
  const { left, top, width, height, compact } = frame;
  const page = shot.pdfLocation!.pageNumber!;
  const title = shot.name.replace(/\.png$/i, '');
  const source = l('回到原图', 'Show source');
  const resize = large ? l('恢复小窗', 'Restore size') : l('放大窗口', 'Enlarge window');
  const fold = compact ? l('展开对照窗', 'Show pinned crop') : l('收起对照窗', 'Minimize pinned crop');
  const moveLabel = l('拖动或用方向键移动对照窗', 'Drag or use arrow keys to move');
  const cover = l('用这张图做书衣', 'Use this image on the shelf');
  const closeLabel = l('关闭对照窗', 'Close pinned crop');
  const zoomLabel = l('适应窗口', 'Fit image');
  const add = l('加入草稿', 'Add to draft');
  const imageWidth = aspect > 0 ? Math.min(width - 2, (height - 72) * aspect) : 0;

  useLayoutEffect(() => {
    const el = host.current;
    if (!el || hidden) return;
    const update = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    update();
    return () => observer.disconnect();
  }, [hidden]);
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el || hidden) return;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [zoom, imageWidth, compact, hidden]);
  const startDrag = (event: PointerEvent<HTMLElement>, start: Point) => {
    if (event.button || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, start };
  };
  const stop = () => { drag.current = undefined; };
  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (d?.id === event.pointerId) setAnchor(moveComparison(d.start, frame, event.clientX - d.x, event.clientY - d.y));
  };
  const jump = () => {
    const b = shot.pdfLocation?.bbox;
    onJump(page, b && shot.pdfLocation?.bboxCoordinateSystem === 'normalized-1000' ? (b[1] + b[3]) / 2000 : undefined);
    setFolded(true);
  };
  return (
    <div ref={host} className="rx-pin-shell" hidden={hidden}>
      <section aria-label={l('对照窗', 'Pinned crop')} className="rx-pin-window"
        data-folded={compact || undefined} data-pin-page={page} style={{ left, top, width, height }}
        onKeyDown={event => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing && !compact) {
            event.stopPropagation();
            event.preventDefault();
            setFolded(true);
          }
        }}>
        <header>
          <button type="button" data-pin-drag title={moveLabel} aria-label={moveLabel}
            onPointerDown={event => startDrag(event, anchor)}
            onLostPointerCapture={stop}
            onPointerMove={move} onPointerUp={move}
            onKeyDown={event => {
              if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
              event.preventDefault();
              event.stopPropagation();
              const n = event.shiftKey ? Math.max(size.width, size.height) : 24;
              setAnchor(moveComparison(anchor, frame, event.key === 'ArrowLeft' ? -n : event.key === 'ArrowRight' ? n : 0,
                event.key === 'ArrowUp' ? -n : event.key === 'ArrowDown' ? n : 0));
            }}>
            <GripVertical size={15} />
            <span>{title}</span>
          </button>
          {!compact && paperId && <button type="button" data-pin-cover title={cover} aria-label={cover}
            onClick={() => editJacket(paperId, shot)}>
            <BookImage size={15} />
          </button>}
          {!compact && <button type="button" data-pin-resize title={resize} aria-label={resize} onClick={() => setLarge(!large)}>
            {large ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>}
          <button type="button" data-pin-fold title={fold} aria-label={fold} aria-expanded={!compact} onClick={() => setFolded(!compact)}>
            {compact ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
          <button type="button" data-pin-close title={closeLabel} aria-label={closeLabel} onClick={onClose}><X size={15} /></button>
        </header>
        {!compact && <>
          <div className="rx-pin-image" ref={viewport} data-zoomed={zoom > 1 || undefined}
            title={l('双击缩放，放大后拖动查看', 'Double-click to zoom, then drag to pan')}
            onDoubleClick={() => setZoom(zoom === 1 ? 2 : 1)}
            onPointerDown={event => {
              const el = event.currentTarget;
              if (zoom > 1) startDrag(event, { x: el.scrollLeft, y: el.scrollTop });
            }} onLostPointerCapture={stop}
            onPointerMove={event => {
              const d = drag.current;
              if (d?.id !== event.pointerId) return;
              event.currentTarget.scrollLeft = d.start.x + d.x - event.clientX;
              event.currentTarget.scrollTop = d.start.y + d.y - event.clientY;
            }}>
            <img alt={title} draggable={false} src={shot.dataUrl}
              style={{ width: imageWidth ? imageWidth * zoom : '100%' }}
              onLoad={event => {
                const image = event.currentTarget;
                if (image.naturalHeight) setAspect(image.naturalWidth / image.naturalHeight);
              }} />
          </div>
          <footer>
            <button type="button" data-pin-source onClick={jump} title={source} aria-label={source + ' · p.' + page}>
              p.{page}<ArrowUpRight size={13} />
            </button>
            <div className="rx-pin-zoom">
              <button type="button" data-pin-minus disabled={zoom <= 1} title={l('缩小', 'Zoom out')}
                onClick={() => setZoom(zoom - .5)}><Minus size={14} /></button>
              <button type="button" data-pin-fit title={zoomLabel} onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
              <button type="button" data-pin-plus disabled={zoom >= 4} title={l('放大', 'Zoom in')}
                onClick={() => setZoom(zoom + .5)}><Plus size={14} /></button>
            </div>
            {onAdd && <button type="button" data-pin-add title={add} aria-label={add}
              onClick={() => { onAdd(shot); setFolded(true); }}><Plus size={14} /><span>{add}</span></button>}
          </footer>
        </>}
      </section>
    </div>
  );
}
