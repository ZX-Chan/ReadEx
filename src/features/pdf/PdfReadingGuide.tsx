import { useEffect, useRef, useState, type RefObject } from 'react';
import { create } from 'zustand';
import { Check, LampDesk, LockKeyhole, MousePointer2, Rows3, X } from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { usePageCommands } from '../../components/pageCommands';
import { useLocaleText } from '../../i18n/uiLanguage';
import { isEditableTarget } from './pdfPageDomUtils';
import {
  DEFAULT_GUIDE, GUIDE_MOVE, ORIGINAL_PAPER, guideOptions, guidePoint,
  type GuideMode, type GuideOptions, type GuidePoint, type PaperLight,
} from './readingGuide';
import './pdfReadingGuide.css';

const key = 'readex-pdf-appearance-v1';

function readOptions() {
  try {
    return guideOptions(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return DEFAULT_GUIDE;
  }
}

// Paper and slider preferences are shared across tabs. The reading point
// and whether to use a guide belong exclusively to this viewer instance.
const useOptions = create<{ options: GuideOptions; save: (change: Partial<GuideOptions>) => void }>()((set, get) => ({
  options: readOptions(),
  save: change => {
    const options = guideOptions({ ...get().options, ...change });
    set({ options });
    try { localStorage.setItem(key, JSON.stringify(options)); } catch { /* Session only. */ }
  },
}));

function syncPaper(event: StorageEvent) {
  if (event.key === key || event.key === null) useOptions.setState({ options: readOptions() });
}
window.addEventListener('storage', syncPaper);
if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('storage', syncPaper));

type Theme = 'light' | 'dark';

export function usePdfReadingGuide({
  containerRef, active, theme, inverted, obscured, canDismiss,
}: {
  containerRef: RefObject<HTMLDivElement>;
  active: boolean;
  theme: Theme;
  inverted: boolean;
  obscured: boolean;
  canDismiss: boolean;
}) {
  const [mode, setMode] = useState<GuideMode>('off');
  const options = useOptions(state => state.options);
  const [peeking, setPeeking] = useState(false);
  const paper = inverted || obscured || peeking ? ORIGINAL_PAPER : options[theme];
  useEffect(() => {
    if (!peeking) return;
    const release = () => setPeeking(false);
    if (!active || obscured) release();
    // A native dialog can retarget pointerup if the drag leaves its button.
    const releaseKey = (event: KeyboardEvent) => {
      if (event.key === 'Alt' || event.code === 'KeyO' || event.key === ' ' || event.key === 'Enter') release();
    };
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('keyup', releaseKey, true);
    window.addEventListener('blur', release);
    document.addEventListener('visibilitychange', release);
    return () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('keyup', releaseKey, true);
      window.removeEventListener('blur', release);
      document.removeEventListener('visibilitychange', release);
    };
  }, [active, obscured, peeking]);
  const point = useRef<GuidePoint>({ x: .5, y: .5 });
  const band = useRef<HTMLDivElement>(null);
  const enabled = mode !== 'off' && !obscured && active;

  useEffect(() => {
    if (!active || obscured) return;
    const keys = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat ||
          isEditableTarget(event.target) || document.querySelector('dialog[open]') ||
          event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (event.altKey && event.code === 'KeyO') {
        event.preventDefault();
        setPeeking(true);
      } else if (event.altKey && event.code === 'KeyR') {
        event.preventDefault();
        if (mode === 'off') point.current = { x: .5, y: .5 };
        setMode(value => value === 'off' ? 'follow' : 'off');
      } else if (event.altKey && event.code === 'KeyL' && mode !== 'off') {
        event.preventDefault();
        setMode(value => value === 'fixed' ? 'follow' : 'fixed');
      } else if (!event.altKey && event.key === 'Escape' && mode !== 'off' && canDismiss &&
          !window.getSelection()?.toString() && !document.querySelector('[data-ref-close]')) {
        event.preventDefault();
        setMode('off');
      }
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [active, canDismiss, mode, obscured]);

  useEffect(() => {
    const container = containerRef.current;
    const element = band.current;
    if (!enabled || !container || !element) return;
    let frame = 0;
    let settleTimer = 0;
    let settledPoint = point.current;
    let x = 0;
    let y = 0;
    const draw = () => {
      element.style.top = point.current.y * 100 + '%';
      element.style.setProperty('--rx-guide-x', point.current.x * 100 + '%');
      container.dispatchEvent(new Event(GUIDE_MOVE));
    };
    // Moving across the second column to reach Buddy should not replace a
    // deliberate stop in the first column with the last word passed en route.
    const leave = () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      frame = 0;
      point.current = settledPoint;
      draw();
    };
    const move = (event: PointerEvent) => {
      if (event.buttons || event.altKey || event.pointerType === 'touch' ||
          !(event.target instanceof Element) || !event.target.closest('.page[data-page-number]')) return;
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      // Paint at most once per frame; Buddy samples only after the cursor settles.
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const bounds = container.getBoundingClientRect();
        point.current = guidePoint(x - bounds.left, y - bounds.top, bounds.width, bounds.height);
        window.clearTimeout(settleTimer);
        settleTimer = window.setTimeout(() => { settledPoint = point.current; }, 92);
        draw();
      });
    };
    draw();
    if (mode === 'follow') {
      container.addEventListener('pointermove', move, { passive: true });
      container.addEventListener('pointerleave', leave);
    }
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      container.removeEventListener('pointermove', move);
      container.removeEventListener('pointerleave', leave);
    };
  }, [mode, containerRef, enabled]);

  const choose = (next: GuideMode) => {
    if (mode === 'off') point.current = { x: .5, y: .5 };
    setMode(next);
  };
  return {
    point: enabled ? point : undefined,
    paper,
    peeking,
    inverted: inverted && !peeking,
    controls: <GuideControls active={active} mode={mode} onChange={choose} inverted={inverted} obscured={obscured}
      theme={theme} peek={setPeeking} peeking={peeking} />,
    surface: enabled && (
      <div className="rx-reading-guide" aria-hidden="true" data-guide={mode} hidden={peeking}>
        <div ref={band} style={{
          height: options.height + 'px',
          boxShadow: '0 0 0 150vmax rgba(14, 20, 32, ' + (options.shade / 100) + ')',
        }} />
      </div>
    ),
  };
}

function PaperControls({ theme, inverted }: { theme: Theme; inverted: boolean }) {
  const l = useLocaleText();
  const { options, save } = useOptions();
  const paper = options[theme];
  const adjust = (change: Partial<PaperLight>) => save({ [theme]: { ...paper, ...change } });
  const tints = [
    ['original', l('原纸', 'Original')],
    ['ivory', l('暖纸', 'Ivory')],
    ['sage', l('青瓷', 'Celadon')],
    ['mist', l('雾蓝', 'Mist')],
    ['scene', l('随景', 'Scene')],
  ] as const;
  return (
    <>
    <h3>{l('纸张底色', 'Page tint')}
      <span>{theme === 'light' ? l('浅色模式', 'Light mode') : l('深色模式', 'Dark mode')}</span>
    </h3>
    <div className="rx-paper-tones">
      {tints.map(([value, name]) => (
        <button type="button" key={value} data-tint={value} aria-pressed={value === paper.tint}
          disabled={inverted} onClick={() => adjust({ tint: value })}>
          <i>{value === paper.tint && <Check size={14} />}</i>{name}
        </button>
      ))}
    </div>
    {!inverted && <label>{l('亮度', 'Brightness')}
      <input type="range" data-paper-level min={55} max={100} value={paper.brightness}
        aria-valuetext={paper.brightness + '%'} onChange={event => adjust({ brightness: +event.target.value })} />
      <output>{paper.brightness}%</output>
    </label>}
    <p>{inverted ? l('PDF 反色时暂停纸色和亮度。', 'Tints and brightness pause during inversion.')
      : l('浅色和深色分别记忆，只影响 PDF 显示。', 'PDF display only. Saved separately for light and dark.')}</p>
    </>
  );
}

function GuideSliders() {
  const l = useLocaleText();
  const { options, save } = useOptions();
  return (
    <>
      <label>{l('高度', 'Height')}
        <input type="range" min={38} max={260} step={2} value={options.height} onChange={event => save({ height: +event.target.value })} />
        <output>{options.height} px</output>
      </label>
      <label>{l('遮光', 'Shade')}
        <input type="range" min={8} max={65} value={options.shade} onChange={event => save({ shade: +event.target.value })} />
        <output>{options.shade}%</output>
      </label>
    </>
  );
}

export function ReadingGuidePreferences({ theme, inverted }: { theme: Theme; inverted: boolean }) {
  const l = useLocaleText();
  const { options, save } = useOptions();
  const paper = options[theme];
  const original = paper.tint === 'original' && paper.brightness === 100;
  return (
    <div className="rx-guide-dialog grid items-start gap-x-6 gap-y-3 py-3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(min(285px,100%),1fr))' }}>
      <div id="pref-paper-light">
        <div className="flex items-center justify-between font-medium">
          <span className="inline-flex items-center gap-1.5"><LampDesk size={15} />{l('阅读灯', 'Reading light')}</span>
          <button type="button" className="text-pq-sm text-[var(--pq-accent)] disabled:opacity-50" disabled={original || inverted}
            onClick={() => save({ [theme]: ORIGINAL_PAPER })}>{l('恢复原纸', 'Reset tint')}</button>
        </div>
        <PaperControls theme={theme} inverted={inverted} />
      </div>
      <div id="pref-reading-guide">
        <div className="flex items-center justify-between font-medium">
          <span className="inline-flex items-center gap-1.5"><Rows3 size={15} />{l('阅读尺', 'Reading guide')}</span>
          <kbd>Alt + R</kbd>
        </div>
        <div className="rx-ruler-sample" aria-hidden="true" data-tint={inverted ? 'original' : paper.tint}
          style={{ filter: 'brightness(' + (inverted ? 100 : paper.brightness) + '%)' }}>
          <span style={{ height: (options.height / 5 + 3) + 'px', boxShadow: '0 0 0 90px rgb(19 24 30 / ' + options.shade + '%)' }} />
        </div>
        <GuideSliders />
        <p>{l('在 PDF 上按 Alt + R 开关，Alt + L 固定或松开。Buddy 会参考尺内原文。', 'Use Alt + R in the PDF. Alt + L locks the guide. Buddy follows the text inside it.')}</p>
      </div>
    </div>
  );
}

function GuideControls({ active, mode, onChange, inverted, obscured, theme, peek, peeking }: {
  active: boolean;
  mode: GuideMode; onChange: (mode: GuideMode) => void; inverted: boolean; obscured: boolean;
  theme: Theme; peek: (held: boolean) => void; peeking: boolean;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const { options, save } = useOptions();
  const l = useLocaleText();
  const label = l('阅读灯', 'Reading light');
  usePageCommands(active, () => [
    { id: 'lamp', title: label, subtitle: l('纸色与亮度', 'Tint and brightness'), Icon: LampDesk,
      keywords: '阅读灯 纸色 护眼 暖纸 亮度 夜间 随景 反色 paper tint brightness lamp dim light', run: () => setOpen(true) },
    ...(!obscured ? [{
      id: 'guide', title: mode === 'off' ? l('打开阅读尺', 'Show reading guide') : l('关闭阅读尺', 'Hide reading guide'),
      Icon: Rows3, subtitle: 'Alt+R', keywords: '阅读尺 遮罩 只问这句 指读 ruler guide sentence',
      run: () => onChange(mode === 'off' ? 'follow' : 'off'),
    }] : []),
    ...(!obscured && mode !== 'off' ? [{
      id: 'lock', title: mode === 'fixed' ? l('松开阅读尺', 'Unlock reading guide') : l('固定阅读尺', 'Lock reading guide'),
      Icon: LockKeyhole, subtitle: 'Alt+L', keywords: '阅读尺 定位 锁定 lock ruler guide', run: () => onChange(mode === 'fixed' ? 'follow' : 'fixed'),
    }] : []),
  ]);
  const paper = options[theme];
  const lit = paper.tint !== 'original' || paper.brightness !== 100;
  const adjust = (change: Partial<PaperLight>) => save({ [theme]: { ...paper, ...change } });
  const close = () => { peek(false); setOpen(false); };
  const modes = [
    ['off', Rows3, l('关闭', 'Off')],
    ['follow', MousePointer2, l('跟随鼠标', 'Follow')],
    ['fixed', LockKeyhole, l('固定位置', 'Lock')],
  ] as const;
  return (
    <>
      <button type="button" className="pq-icon-button rx-guide-trigger h-7 w-7" ref={anchor}
        onClick={() => setOpen(true)} title={label + ' · ' + l('阅读尺', 'Guide') + ' (Alt+R)'}
        aria-label={label} aria-haspopup="dialog" aria-expanded={open} aria-keyshortcuts="Alt+R Alt+L Alt+O"
        data-mode={mode} data-lit={mode !== 'off' || (!inverted && lit)}>
        {mode === 'fixed' ? <LockKeyhole size={15} /> : <LampDesk size={16} />}
      </button>
      {open && (
        <LocalDialog className="rx-desk-dialog rx-guide-dialog" label={label} anchor={anchor} onDismiss={close}>
          <div className="rx-desk-title">
            <h2>{label}</h2>
            <button type="button" className="pq-icon-button h-7 w-7" aria-label={l('收起面板', 'Close panel')} onClick={close}><X size={16} /></button>
          </div>
          <PaperControls theme={theme} inverted={inverted} />
          <button type="button" className="rx-paper-compare" aria-pressed={peeking}
            disabled={!inverted && !lit && mode === 'off'}
            onPointerDown={event => {
              if (event.button !== 0) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              peek(true);
            }}
            onPointerUp={() => peek(false)} onLostPointerCapture={() => peek(false)}
            onPointerCancel={() => peek(false)} onBlur={() => peek(false)}
            onKeyDown={event => {
              if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault();
                peek(true);
              }
            }}
            onKeyUp={event => { if (event.key === ' ' || event.key === 'Enter') peek(false); }}>
            {peeking ? l('原纸 · 松开恢复', 'Original · release to restore') : l('按住对照原纸', 'Hold to see original')}
            <kbd>Alt + O</kbd>
          </button>
          <h3>{l('阅读尺', 'Reading guide')}<kbd>Alt + R</kbd></h3>
          <div className="rx-guide-modes">
            {modes.map(([value, Icon, name]) => (
              <button key={value} type="button" data-guide-mode={value} aria-pressed={value === mode} onClick={() => onChange(value)}>
                <Icon size={14} />{name}
              </button>
            ))}
          </div>
          {mode !== 'off' && <GuideSliders />}
          <p>{obscured ? l('批注或框选期间，阅读灯会暂时收起。', 'Reading light pauses during markup and region capture.')
            : l('Buddy 会参考尺内指向的文字。Alt + L 固定或松开，Esc 收起。', 'Buddy follows text under the guide. Alt + L locks or unlocks it. Esc hides it.')}</p>
          <button className="rx-guide-reset" type="button" onClick={() => { if (!inverted) adjust(ORIGINAL_PAPER); onChange('off'); }}>
            {inverted ? l('关闭阅读尺', 'Turn off guide') : l('恢复原纸，关闭阅读尺', 'Restore original and turn off guide')}
          </button>
        </LocalDialog>
      )}
    </>
  );
}
