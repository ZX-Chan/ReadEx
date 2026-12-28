import { memo, type ReactNode, type RefObject } from 'react';
import { create } from 'zustand';
import { BookOpen, Columns2, Maximize, MessageSquareText, Minimize2 } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { SceneArt } from '../appearance/SceneArt';
import type { Illustration } from '../appearance/appearance';
import type { ImmersiveControls } from '../reader/useReaderPanels';
import { PdfPageControl, PdfZoomControl } from './PdfViewerToolbar';
import './immersiveReader.css';

// Each pair frames a different part of the panorama. Keep movement out of
// the reading area, even with animated scenery enabled elsewhere.
const views: Record<Illustration, [number, number]> = {
  pine: [406, 626], coast: [361, 644], sakura: [380, 625],
  orbit: [394, 636], rain: [300, 638], snow: [274, 585],
  whale: [362, 688], cloud: [350, 650],
};

export const WindowMargins = memo(function WindowMargins({ viewport, beginNavigation }: {
  viewport: RefObject<HTMLDivElement>;
  beginNavigation: () => void;
}) {
  const scene = useThemeStore(state => state.scene);
  const night = useThemeStore(state => state.resolved === 'dark');
  return (
    <div className="rx-window-margins" aria-hidden="true" onWheel={event => {
      const target = viewport.current;
      if (!target || !event.deltaY || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? target.clientHeight
        : event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      beginNavigation();
      target.scrollTop += event.deltaY * unit;
    }}>
      {scene !== 'classic' && views[scene].map(center => (
        <div key={center}><SceneArt scene={scene} night={night} center={center} /></div>
      ))}
    </div>
  );
});

const wideKey = 'readex-wide-reading-v1';
interface RoomWidth { wide: boolean; toggleWidth: () => void }

// Room width is a single reading preference, shared by already open tabs.
export const useRoomWidth = create<RoomWidth>(set => {
  let wide = false;
  try { wide = localStorage.getItem(wideKey) === '1'; } catch { /* session only */ }
  return {
    wide,
    toggleWidth: () => set(state => {
      try { localStorage.setItem(wideKey, state.wide ? '0' : '1'); } catch { /* session only */ }
      return { wide: !state.wide };
    }),
  };
});

type Controls = ImmersiveControls & RoomWidth & {
  light: ReactNode;
  slip: ReactNode;
  currentPage: number;
  pageCount: number;
  onScrollToPage: (index: number) => void;
  zoomLabel: string;
  scaleMode: 'page-width' | 'page-fit' | 'auto' | 'custom';
  onSetZoomValue: (value: string) => void;
};

export function ReadingRail({ panelOpen, toggleBuddy, exit, wide, toggleWidth, light, slip, currentPage,
  pageCount, onScrollToPage, zoomLabel, scaleMode, onSetZoomValue }: Controls) {
  const l = useLocaleText();
  const action = panelOpen ? l('收起侧栏', 'Hide panel') : l('问 Buddy', 'Ask Buddy');
  const label = l('退出沉浸', 'Exit Immersive');
  const widthLabel = wide ? l('居中阅读', 'Center pages') : l('用满页宽', 'Use full width');
  return (
    <div className="rx-reading-rail" role="group" aria-label={l('沉浸阅读工具', 'Immersive controls')}>
      <div aria-hidden="true" className="rx-rail-progress"><div style={{ width: (pageCount ? currentPage / pageCount * 100 : 0) + '%' }} /></div>
      <div className="rx-rail-inner">
        <div className="rx-rail-pages">
          <PdfPageControl {...{ currentPage, pageCount, onScrollToPage, l }} />
          <span className="rx-rail-zoom"><PdfZoomControl {...{ zoomLabel, scaleMode, onSetZoomValue, l }} /></span>
          <button type="button" className="rx-rail-width" data-room-width onClick={toggleWidth} aria-label={widthLabel}
            title={widthLabel}>{wide ? <Columns2 size={15} /> : <Maximize size={15} />}<span>{widthLabel}</span></button>
        </div>
        <div className="rx-rail-tools">
          {light}
          {slip}
          <button type="button" onClick={toggleBuddy} data-room-buddy aria-expanded={panelOpen} aria-label={action} title={action}>
            {panelOpen ? <BookOpen size={16} /> : <MessageSquareText size={16} />}<span>{action}</span>
          </button>
          <button type="button" data-room-exit onClick={exit} aria-keyshortcuts="Alt+I" aria-label={label} title={label + ' · Alt+I'}>
            <Minimize2 size={16} /><span>{label}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
