import { memo, type ReactNode } from 'react';
import { ArrowUpRight, Bookmark, Brush, Check, ChevronLeft, ChevronRight, LayoutGrid, List, Star } from 'lucide-react';
import { useLocaleText } from '../../../i18n/uiLanguage';
import { coverDesign, type paperPage } from '../paperShelf';
import { SceneArt } from '../../appearance/SceneArt';
import { useThemeStore } from '../../../stores/useThemeStore';
import { sceneDye, type Jacket as JacketArt } from '../bookJacket';
import { editJacket, useBookJacket } from '../useBookJacket';
import '../paperShelf.css';

export function PaperPager({ page, total, onChange }: {
  page: ReturnType<typeof paperPage>;
  total: number;
  onChange: (index: number) => void;
}) {
  const l = useLocaleText();
  if (page.count <= 1) return null;
  const prev = l('上一页', 'Previous page');
  const next = l('下一页', 'Next page');
  const range = l(`第 ${page.start + 1} 到 ${page.end} 篇`, `Papers ${page.start + 1}–${page.end}`);
  return (
    <nav className="rx-paper-pager" aria-label={l('文献分页', 'Library pages')}>
      <button type="button" data-page-prev disabled={page.index === 0} title={prev} aria-label={prev}
        onClick={() => onChange(page.index - 1)}><ChevronLeft size={14} /></button>
      <select value={page.index} aria-label={l('跳到第几页', 'Jump to page')} title={range}
        onChange={event => onChange(Number(event.target.value))}>
        {Array.from({ length: page.count }, (_, index) => (
          <option key={index} value={index}>{index + 1} / {page.count}</option>
        ))}
      </select>
      <button type="button" data-page-next disabled={page.index === page.count - 1} title={next} aria-label={next}
        onClick={() => onChange(page.index + 1)}><ChevronRight size={14} /></button>
      <span aria-live="polite" className="sr-only">{range} / {total}</span>
    </nav>
  );
}

export function PaperLayout({ shelf, onChange }: { shelf: boolean; onChange: (shelf: boolean) => void }) {
  const l = useLocaleText();
  const listLabel = l('列表', 'List');
  const shelfLabel = l('书架', 'Shelf');
  return (
    <div className="rx-library-layout" role="group" aria-label={l('文献视图', 'Library view')}>
      <button type="button" data-library-layout="list" title={listLabel} aria-label={listLabel} aria-pressed={!shelf}
        onClick={() => onChange(false)}><List size={14} /><span>{listLabel}</span></button>
      <button type="button" data-library-layout="shelf" title={shelfLabel} aria-label={shelfLabel} aria-pressed={shelf}
        onClick={() => onChange(true)}><LayoutGrid size={14} /><span>{shelfLabel}</span></button>
    </div>
  );
}

// Reuse a small set of paths. Even a large collection needs just a handful of
// SVG nodes per cover and no image, font or network requests.
const lines = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');
const plates = [
  {
    ink: 'M0 43Q52 1 114 32T240 28V80H0Z',
    fine: lines(13, i => `M-4 ${21 + i * 4}Q50 ${-12 + i * 4} 112 ${15 + i * 4}T245 ${11 + i * 4}`),
    sun: [182, 20, 16],
  },
  {
    ink: 'M-10 79L49 14 67 33 103 4 172 74ZM122 72L192 23 255 70Z',
    fine: lines(16, i => `M${9 * i} 72l73 -67`),
    sun: [152, 21, 11],
  },
  {
    ink: 'M4 69a53 53 0 1 1 106 0Zm135 0a34 34 0 1 1 68 0z',
    fine: lines(10, i => `M${60 + i * 5} 71a${64 - i * 5} ${64 - i * 5} 0 1 1 ${128 - i * 10} 0Z`),
    sun: [218, 23, 11],
  },
  {
    ink: 'M0 62L120 28 240 62V74H0ZM60 70L115 14 158 70Z',
    fine: lines(20, i => `M${i * 13} 74 130 2`),
    sun: [63, 26, 16],
  },
  {
    ink: 'M164 0a35 35 0 1 0 .1 0Zm-126 57a23 23 0 1 0 .1 0Z',
    fine: lines(10, i => `M-15 ${48 + i * 4}C95 ${23 - i * 2} 142 ${97 - i * 5} 259 ${35 - i * 4}`),
    sun: [93, 15, 10],
  },
  {
    ink: 'M0 68V43H34V32H69V21H103V10H137V68H0ZM150 68V49H191V36H240V68Z',
    fine: lines(16, i => `M${i * 11 - 7} 78l72 -65`),
    sun: [189, 16, 13],
  },
];

const Jacket = memo(function Jacket({ pattern, reverse }: ReturnType<typeof coverDesign>) {
  const { ink, fine, sun: [x, y, r] } = plates[pattern];
  return (
    <svg aria-hidden="true" viewBox="0 0 240 68" preserveAspectRatio="none" className="rx-jacket-art">
      <g transform={reverse ? 'translate(240 0) scale(-1 1)' : undefined}>
        <circle fill="var(--rx-stamp)" cx={x} cy={y} r={r} />
        <path fill="currentColor" opacity=".32" d={ink} />
        <path d={fine} stroke="currentColor" strokeWidth="1.1" opacity=".8" fill="none" />
      </g>
    </svg>
  );
});

interface CoverText {
  title: string;
  subtitle?: string | null;
  authors: string;
  imprint: string;
  favorite: boolean;
}

function ScenicCover({ scene }: Extract<JacketArt, { scene: string }>) {
  const night = useThemeStore(state => state.resolved === 'dark');
  return <div className="rx-jacket-scene"><SceneArt scene={scene} night={night} /></div>;
}

export function JacketFace({ title, subtitle, authors, imprint, favorite, art, children, onJump, active }: CoverText & {
  art: JacketArt | null;
  onJump?: (page: number) => void;
  active?: boolean;
  children?: ReactNode;
}) {
  const l = useLocaleText();
  const design = coverDesign(title);
  const scene = art && 'scene' in art ? art.scene : null;
  const figure = art && 'image' in art ? art : null;
  return (
    <div className="rx-jacket" data-hue={scene ? sceneDye[scene] : design.hue}
      data-jacket={scene || (figure ? 'figure' : 'auto')} title={[title, subtitle, authors].filter(Boolean).join('\n')}>
      <div className="rx-imprint">
        <span>{imprint}</span>
        {favorite && <Star size={13} fill="currentColor" aria-label={l('收藏', 'Favorite')} />}
        {children}
      </div>
      <div className="rx-jacket-title">
        <strong>{title}</strong>
        {subtitle && <span>{subtitle}</span>}
      </div>
      {figure ? (
        <div className="rx-figure-byline">
          <span>{authors}</span>
          {onJump ? (
            <button type="button" data-jacket-source={figure.page} tabIndex={active ? 0 : -1}
              title={l('查看封面原图所在页', 'Open the page on the cover')}
              aria-label={l('查看封面原图 · 第 ' + figure.page + ' 页', 'Open source image on page ' + figure.page)}
              onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
              onClick={event => { event.stopPropagation(); onJump(figure.page); }}>
              p.{figure.page}<ArrowUpRight size={12} />
            </button>
          ) : <span>p.{figure.page}</span>}
        </div>
      ) : <div className="rx-byline">{authors}</div>}
      {scene ? <ScenicCover scene={scene} /> : figure ? (
        <div className="rx-jacket-figure">
          <img draggable={false} alt={l('第 ' + figure.page + ' 页图像', 'Image from p.' + figure.page)}
            src={figure.image} />
        </div>
      ) : <Jacket {...design} />}
    </div>
  );
}

interface PaperCoverProps extends CoverText {
  paperId: string;
  onJump: (page: number) => void;
  snippet?: string;
  unread: boolean;
  page?: number;
  active: boolean;
  selectable: boolean;
  checked: boolean;
  selecting: boolean;
  onCheck: (shift: boolean) => void;
  children: ReactNode;
}

export function PaperCover({ paperId, onJump, snippet, unread, page, active, selectable, checked, selecting, onCheck, children,
  ...copy }: PaperCoverProps) {
  const l = useLocaleText();
  const art = useBookJacket(paperId);
  const change = l('换书衣', 'Change cover');
  return (
    <>
      <JacketFace {...copy} art={art} onJump={selecting ? undefined : onJump} active={active}>
        {selectable && (
          <button type="button" tabIndex={active ? 0 : -1} className="rx-jacket-select" aria-pressed={checked} data-visible={checked || selecting}
            aria-label={l('选择文献', 'Select paper')} onPointerDown={event => event.stopPropagation()}
            onClick={event => { event.stopPropagation(); onCheck(event.shiftKey); }}
            onDoubleClick={event => event.stopPropagation()}>
            {checked && <Check size={12} strokeWidth={2.5} />}
          </button>
        )}
        {!selecting && <button type="button" className="rx-jacket-edit" tabIndex={active ? 0 : -1} title={change} aria-label={change}
          onPointerDown={event => event.stopPropagation()} onDoubleClick={event => event.stopPropagation()}
          onKeyDown={event => event.stopPropagation()}
          onClick={event => { event.stopPropagation(); editJacket(paperId); }}>
          <Brush size={14} />
        </button>}
      </JacketFace>
      <div className="rx-shelf-details">
        <div>{children}</div>
        {page ? <span><Bookmark size={12} />p.{page}</span>
          : unread ? <span className="rx-shelf-new">{l('未读', 'New')}</span> : null}
      </div>
      {snippet && <p className="rx-shelf-match" title={snippet}>{snippet}</p>}
    </>
  );
}
