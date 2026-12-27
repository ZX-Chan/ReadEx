import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocaleText } from '../../i18n/uiLanguage';

interface GridProps {
  pageCount: number;
  currentPage: number;
  pageThumbnails: Record<number, string>;
  onJump: (page: number) => void;
  onFocusPage: (page: number) => void;
}

// The scroll area represents all pages. Only mount the visible rows and a
// small overscan. Thumbnail rendering follows this viewport, not the PDF's.
export function PdfThumbnailGrid({ pageCount, currentPage, pageThumbnails, onJump, onFocusPage }: GridProps) {
  const l = useLocaleText();
  const root = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 240, height: 660 });
  const [top, setTop] = useState(0);
  const columns = 2;
  const rowHeight = Math.round((size.width - 32) / columns * 1.36) + 28;
  const rows = Math.ceil(pageCount / columns);
  const first = Math.max(0, Math.floor(top / rowHeight) - 2);
  const last = Math.min(rows, Math.ceil((size.height + top) / rowHeight) + 2);

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      setSize({ width: node.clientWidth, height: node.clientHeight });
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const node = root.current;
    if (!node) return;
    const center = (Math.floor((currentPage - 1) / columns) + .5) * rowHeight;
    node.scrollTop = Math.max(0, center - size.height / 2);
    setTop(node.scrollTop);
  }, [currentPage, rowHeight, size.height]);

  useEffect(() => {
    const middle = Math.floor((top + size.height / 2) / rowHeight) * columns + 1;
    const timer = window.setTimeout(() => onFocusPage(Math.min(pageCount, middle)), 110);
    return () => window.clearTimeout(timer);
  }, [onFocusPage, pageCount, rowHeight, size.height, top]);

  return (
    <div ref={root} data-wheel-scroll-target className="pq-navigation-pages"
      onScroll={event => setTop(event.currentTarget.scrollTop)}>
      <div style={{ height: rows * rowHeight, position: 'relative' }}>
        {Array.from({ length: Math.max(0, last - first) }, (_, n) => {
          const row = first + n;
          return (
            <div key={row} style={{ position: 'absolute', top: row * rowHeight, height: rowHeight, width: '100%' }}
              className="flex gap-2">
              {[row * columns, row * columns + 1].map(i => i >= pageCount ? <div key={i} className="flex-1" /> : (
                <button type="button" key={i} data-pdf-thumb={i + 1}
                  aria-label={l('第 ' + (i + 1) + ' 页', 'Page ' + (i + 1))}
                  aria-current={i + 1 === currentPage ? 'page' : undefined}
                  onClick={() => onJump(i + 1)}>
                  <span>{pageThumbnails[i] ? <img src={pageThumbnails[i]} alt="" /> : i + 1}</span>
                  <span>{i + 1}</span>
                </button>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
