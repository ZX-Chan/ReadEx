import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Coffee, Maximize2, Pause, Play, Timer, X } from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { SceneArt } from '../appearance/SceneArt';
import { ScenePlayer, SoundStop } from '../appearance/ScenePlayer';
import { BREAK_MINUTES, MAX_FOCUS, formatClock, sessionLength } from './focusTimer';
import { useFocusClock, useRemaining } from './useFocusClock';
import './focusClock.css';

export function FocusClockButton() {
  const l = useLocaleText();
  const anchor = useRef<HTMLButtonElement>(null);
  const { clock, open, show } = useFocusClock();
  const left = useRemaining(clock);
  const { session } = clock;
  const done = session?.status === 'done';
  const resting = session?.phase === 'break';
  const paused = session?.status === 'paused';
  const label = l('专注钟', 'Focus timer');
  const Icon = paused ? Pause : (done ? !resting : resting) ? Coffee : Timer;
  const time = formatClock(left);
  const message = done
    ? resting ? l('小憩结束', 'Break over') : l('休息一下', 'Take a break')
    : paused ? l('已暂停', 'Paused') : resting ? l('休息中', 'Break') : label;
  return (
    <>
      <SoundStop />
      <button type="button" className="pq-icon-button rx-clock-button h-7" ref={anchor}
        title={session ? message + ' · ' + time : label}
        data-status={session?.status} aria-label={label} aria-expanded={open} aria-haspopup="dialog"
        onClick={() => show(true)}>
        <Icon size={16} strokeWidth={1.8} />
        {session && <span>{done ? message : time}</span>}
      </button>
      <span className="sr-only" role="status">{done ? message : ''}</span>
      {open && createPortal(
        <LocalDialog label={label} anchor={anchor} className="rx-desk-dialog rx-clock-dialog" onDismiss={() => show(false)}>
          <ClockPanel left={left} />
        </LocalDialog>, document.body,
      )}
    </>
  );
}

function ClockPanel({ left }: { left: number }) {
  const l = useLocaleText();
  const { clock, dispatch, show, volatile } = useFocusClock();
  const { session, minutes } = clock;
  const [draft, setDraft] = useState(String(minutes));
  const scene = useThemeStore(state => state.scene);
  const night = useThemeStore(state => state.resolved === 'dark');
  const friend = useThemeStore(({ appearance }) =>
    appearance.showCat && !appearance.compact && scene !== 'classic' ? appearance.companionName.trim() : '');
  const valid = Number.isInteger(+draft) && +draft > 0 && +draft <= MAX_FOCUS;
  const paused = session?.status === 'paused';
  const done = session?.status === 'done';
  const resting = session?.phase === 'break';
  const start = () => {
    if (!valid) return;
    dispatch({ type: 'start', minutes: Number(draft) });
    show(false);
  };
  const heading = done
    ? resting ? l('歇好啦', 'Break complete') : l('读完一段了', 'Session complete')
    : resting ? l('小憩', 'Taking a break') : l('专注阅读', 'Focus timer');
  const duration = !session && valid ? Number(draft) * 60000 : left;
  return (
    <div className="rx-clock-panel">
      <div className="rx-clock-scene">
        <div className="rx-clock-art"><SceneArt scene={scene} night={night} /></div>
        <div className="rx-desk-title">
          <h2>{heading}</h2>
          <button type="button" className="pq-icon-button h-7 w-7" onClick={() => show(false)} aria-label={l('关闭', 'Close')}><X size={15} /></button>
        </div>
        <span className="rx-clock-face" role="timer">{formatClock(duration)}</span>
        {session && !done && (
          <div className="rx-clock-track" aria-hidden="true">
            <span style={{ width: ((1 - left / sessionLength(clock)) * 100) + '%' }} />
          </div>
        )}
      </div>
      <div className="rx-clock-content">
        {!session ? (
          <form onSubmit={event => { event.preventDefault(); start(); }}>
            <div className="rx-clock-presets">
              {[15, 25, 45].map(value => (
                <button key={value} type="button" aria-pressed={Number(draft) === value} onClick={() => setDraft(String(value))}>
                  {value} {l('分', 'min')}
                </button>
              ))}
              <label>
                <input value={draft} type="number" name="focusMinutes" min={1} max={MAX_FOCUS} required
                  step={1} onChange={event => setDraft(event.target.value)} onFocus={event => event.currentTarget.select()}
                  aria-label={l('自定义分钟数', 'Custom minutes')} />
                {l('分钟', 'min')}
              </label>
            </div>
            <p>{!valid ? l('请输入 1 到 180 之间的整数。', 'Enter a whole number from 1 to 180.')
              : friend ? l(friend + '会陪你读，到点只在顶栏提醒。', friend + ' will keep you company. A quiet reminder appears in the top bar.')
                : l('到点只在顶栏轻轻提醒。', 'A quiet reminder in the top bar when time is up.')}</p>
            <button type="submit" className="rx-desk-action" disabled={!valid} data-clock-start><Play size={14} />{l('开始专注', 'Start focusing')}</button>
          </form>
        ) : (
          <>
            <p>{done
              ? resting ? l('准备好了，就开始下一段吧。', 'Start another session when you’re ready.')
                : l('松松肩，看看远处，给眼睛放个小假。', 'Relax your shoulders and look into the distance for a moment.')
              : paused ? l('时间停在这里，等你回来。', 'Your timer is paused.')
                : resting ? l('起来走走，或者喝口水。', 'Take a stroll or a sip of water.')
                  : l('关掉这个小窗，计时会继续。', 'The timer keeps running when you close this panel.')}</p>
            <div className="rx-clock-controls">
              <button className="pq-button" type="button" data-clock-stop onClick={() => dispatch({ type: 'stop' })}>
                {done ? l('完成', 'Done') : l('结束', 'Stop')}
              </button>
              {done ? (
                <>
                  <button type="button" className={resting ? 'rx-desk-action' : 'pq-button'} onClick={start}>{l('再读一轮', 'Focus again')}</button>
                  {!resting && (
                    <button type="button" data-clock-break className="rx-desk-action" onClick={() => { dispatch({ type: 'break' }); show(false); }}>
                      <Coffee size={14} />{l('小憩 ' + BREAK_MINUTES + ' 分钟', 'Break · ' + BREAK_MINUTES + ' min')}
                    </button>
                  )}
                </>
              ) : (
                <button type="button" data-clock-toggle className="rx-desk-action"
                  onClick={() => dispatch({ type: paused ? 'resume' : 'pause' })}>
                  {paused ? <Play size={14} /> : <Pause size={14} />}
                  {paused ? l('继续', 'Resume') : l('暂停', 'Pause')}
                </button>
              )}
            </div>
          </>
        )}
        {(resting || done) && (
          <button className="rx-panorama-link" type="button" data-open-scenery aria-haspopup="dialog"
            onClick={() => { show(false); useThemeStore.getState().showScenery(true); }}>
            <Maximize2 size={14} />{l('去风景窗坐一会儿', 'Open scenery window')}
          </button>
        )}
        <ScenePlayer clock scene={scene} />
        {volatile && <p role="alert">{l('本机存储不可用，关闭应用后将不保留计时。', 'Storage unavailable. This timer will reset when the app closes.')}</p>}
      </div>
    </div>
  );
}
