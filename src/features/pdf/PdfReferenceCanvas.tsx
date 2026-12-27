import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { areaBetween } from './pdfReferenceBounds';
import type { PdfArea } from './pdfCanvasAttachment';

function draw(target: HTMLCanvasElement, source: HTMLCanvasElement, area: PdfArea) {
  target.width = Math.max(1, Math.round(area.width * source.width));
  target.height = Math.max(1, Math.round(area.height * source.height));
  target.getContext('2d')?.drawImage(source, area.left * source.width, area.top * source.height,
    area.width * source.width, area.height * source.height, 0, 0, target.width, target.height);
}

export function ReferenceBitmap({ page, area, label }: {
  page: HTMLCanvasElement; area: PdfArea; label: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    if (canvas.current) draw(canvas.current, page, area);
  }, [area, page]);
  return <canvas ref={canvas} role="img" aria-label={label} />;
}

interface CanvasProps {
  page: HTMLCanvasElement;
  area: PdfArea;
  marker?: PdfArea;
  label: string;
  zoom: number;
  crop: boolean;
  selection?: PdfArea;
  onSelect: (area?: PdfArea) => void;
}

function rectangle(rect: PdfArea, view: PdfArea) {
  return {
    left: (rect.left - view.left) / view.width * 100 + '%',
    top: (rect.top - view.top) / view.height * 100 + '%',
    width: rect.width / view.width * 100 + '%',
    height: rect.height / view.height * 100 + '%',
  };
}

interface Pointer {
  x: number; y: number;
  move?: PdfArea;
  original?: PdfArea;
}

export function PdfReferenceCanvas({ page, area, marker, label, zoom, crop, selection, onSelect }: CanvasProps) {
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<Pointer>();
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = host.current!;
    const update = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const aspect = area.width * page.width / (area.height * page.height);
  const width = Math.max(1, Math.floor(Math.min(size.width - 36, (size.height - 36) * aspect) * zoom));
  useLayoutEffect(() => {
    const el = host.current!;
    el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
    el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
  }, [area, page, zoom]);

  const point = (event: PointerEvent<HTMLDivElement>) => {
    const r = event.currentTarget.getBoundingClientRect();
    return {
      x: area.left + area.width * Math.min(1, Math.max(0, (event.clientX - r.left) / r.width)),
      y: area.top + area.height * Math.min(1, Math.max(0, (event.clientY - r.top) / r.height)),
    };
  };
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (!crop || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const edge = (event.target as HTMLElement).dataset.edge;
    const anchor: Pointer = { ...point(event), original: selection };
    if (edge && selection) {
      if (edge === 'move') anchor.move = selection;
      else {
        anchor.x = selection.left + (edge.includes('w') ? selection.width : 0);
        anchor.y = selection.top + (edge.includes('n') ? selection.height : 0);
      }
    } else onSelect();
    drag.current = anchor;
  };
  const track = (event: PointerEvent<HTMLDivElement>) => {
    const anchor = drag.current;
    if (!crop || !anchor || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const { x, y } = point(event);
    const { move } = anchor;
    if (!move) return onSelect(areaBetween(anchor.x, anchor.y, x, y));
    onSelect({
      ...move,
      left: Math.max(area.left, Math.min(area.left + area.width - move.width, move.left + x - anchor.x)),
      top: Math.max(area.top, Math.min(area.top + area.height - move.height, move.top + y - anchor.y)),
    });
  };

  return (
    <div className="pq-ref-stage" ref={host}>
      <div className="pq-ref-centre">
        <div className="pq-ref-paper" style={{ width }} data-crop={crop || undefined}
          onPointerDown={start} onPointerMove={track} onPointerUp={event => { track(event); drag.current = undefined; }}
          onPointerCancel={() => { onSelect(drag.current?.original); drag.current = undefined; }}
          onLostPointerCapture={() => { drag.current = undefined; }}>
          <ReferenceBitmap page={page} area={area} label={label} />
          {marker && !crop && <div className="pq-ref-marker" style={rectangle(marker, area)} />}
          {selection && crop && (
            <div className="pq-ref-selection" data-edge="move" style={rectangle(selection, area)}>
              {['nw', 'ne', 'se', 'sw'].map(side => <i key={side} data-edge={side} />)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
