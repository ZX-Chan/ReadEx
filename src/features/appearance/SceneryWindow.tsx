import { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Coffee, Moon, Pause, Play, Sparkles, Square, Sun, X } from 'lucide-react';
import { LocalDialog } from '../../components/LocalDialog';
import { useLocaleText } from '../../i18n/uiLanguage';
import { useThemeStore } from '../../stores/useThemeStore';
import { BREAK_MINUTES, formatClock } from '../desk/focusTimer';
import { useCountdown, useFocusClock } from '../desk/useFocusClock';
import { SCENES, sceneChoice, sceneNames, type Illustration } from './appearance';
import { SceneArt } from './SceneArt';
import { SceneMoment } from './SceneMoments';
import { ScenePlayer } from './ScenePlayer';
import { useSceneSound } from './useSceneSound';
import './sceneryWindow.css';

type Caption = [string, string];
const postcards: Record<Illustration, { day: Caption; night: Caption; action: Caption }> = {
  pine: {
    day: ['给刚才读到的那句话，留一点水面。', 'Let that last sentence drift for a while.'],
    night: ['湖对岸，有一盏灯还亮着。', 'One light is still on across the lake.'],
    action: ['放一只纸船', 'Float a paper boat'],
  },
  coast: {
    day: ['让视线跟着那面白帆，远一点，再远一点。', 'Follow the white sail out to the horizon.'],
    night: ['灯塔又转了一圈，海面亮了一小会儿。', 'The beam sweeps by, lighting the sea for a moment.'],
    action: ['找找海豚', 'Spot a dolphin'],
  },
  sakura: {
    day: ['这一站的花开得正好。', 'The blossoms are out at this stop.'],
    night: ['夜班电车驶过，花瓣慢慢落下来。', 'The late train rolls by. Petals settle in its wake.'],
    action: ['吹一阵花雨', 'Scatter petals'],
  },
  orbit: {
    day: ['望远镜已经架好，等第一颗星。', 'The telescope is ready for the first star.'],
    night: ['今晚的星图，缺一颗你的愿望。', 'There’s room for a wish in tonight’s sky.'],
    action: ['许个愿', 'Make a wish'],
  },
  rain: {
    day: ['书店门口的猫，已经挑好了今天的书。', 'The bookshop cat has picked a book for today.'],
    night: ['雨还在下，书店给你留了个靠窗的位置。', 'It’s still raining. The bookshop saved you a window seat.'],
    action: ['接猫咪回家', 'Walk the cat home'],
  },
  snow: {
    day: ['缆车越过山脊，下一站是云。', 'Over the ridge, the next stop is a cloud.'],
    night: ['山顶安静得能听见雪落下。', 'Up here you can almost hear the snow fall.'],
    action: ['放飞热气球', 'Launch a balloon'],
  },
  whale: {
    day: ['鲸游过这扇窗，刚好够你喝一口茶。', 'A whale drifts by. There’s time for a sip of tea.'],
    night: ['灯光落在书页上，窗外的星星会游泳。', 'Lamplight on the page. Outside, the stars can swim.'],
    action: ['唤醒水母', 'Wake the jellyfish'],
  },
  cloud: {
    day: ['邮差刚刚出发，今天的信要经过三朵云。', 'Today’s mail will pass through three clouds.'],
    night: ['晚班飞艇还在等最后一封信。', 'The night airship is waiting for one last letter.'],
    action: ['放飞纸飞机', 'Fly a paper plane'],
  },
};

function WindowClock() {
  const l = useLocaleText();
  const { clock, dispatch } = useFocusClock();
  const remaining = useCountdown(clock);
  const { session } = clock;
  if (!session || session.status === 'done') {
    return (
      <div className="rx-window-clock">
        {session && <span role="status">{session.phase === 'break' ? l('小憩结束', 'Break over') : l('专注结束', 'Session complete')}</span>}
        <button type="button" data-window-break onClick={() => dispatch({ type: 'break' })}>
          <Coffee size={16} />{l('小憩 ' + BREAK_MINUTES + ' 分钟', BREAK_MINUTES + ' min break')}
        </button>
      </div>
    );
  }
  const paused = session.status === 'paused';
  const toggle = paused ? l('继续', 'Resume') : l('暂停', 'Pause');
  return (
    <div className="rx-window-clock">
      <span>{session.phase === 'break' ? l('小憩', 'Break') : l('专注', 'Focus')}</span>
      <time role="timer">{formatClock(remaining)}</time>
      <button type="button" aria-label={toggle} title={toggle} onClick={() => dispatch({ type: paused ? 'resume' : 'pause' })}>
        {paused ? <Play size={15} /> : <Pause size={15} />}
      </button>
      {session.phase === 'break' && (
        <button type="button" title={l('结束小憩', 'End break')} aria-label={l('结束小憩', 'End break')}
          onClick={() => dispatch({ type: 'stop' })}><Square size={13} /></button>
      )}
    </div>
  );
}

export default function SceneryWindow() {
  const l = useLocaleText();
  const { scene: current, resolved, appearance, setAppearance, showScenery } = useThemeStore();
  const [scene, setScene] = useState<Illustration>(current === 'classic' ? 'pine' : current);
  const [night, setNight] = useState(resolved === 'dark');
  const [moment, setMoment] = useState(0);
  const label = l('风景窗', 'Scenery window');
  const name = l(...sceneNames[scene]);
  const { day, night: evening, action } = postcards[scene];
  const index = SCENES.indexOf(scene);
  const keep = !appearance.daily && current === scene;
  const choose = (next: Illustration) => {
    setScene(next);
    setMoment(0);
    const sound = useSceneSound.getState();
    if (sound.playing) sound.play(next);
  };
  const step = (dir: number) => choose(SCENES[(index + dir + SCENES.length) % SCENES.length]);
  const close = () => showScenery(false);
  const apply = keep ? l('当前场景', 'Current scene') : appearance.daily
    ? l('固定此景', 'Use every day') : appearance.nightScene
      ? resolved === 'dark' ? l('设为深色场景', 'Set dark scene') : l('设为浅色场景', 'Set light scene')
      : l('设为场景', 'Use scene');
  const brightness = night ? l('预览白天', 'Preview day') : l('预览夜晚', 'Preview night');
  const previous = l('上一景', 'Previous scene');
  const next = l('下一景', 'Next scene');
  const exit = l('关闭', 'Close');
  return (
    <LocalDialog className="rx-window-dialog" label={label} onDismiss={close}>
      <div className="rx-window-sheet" data-window-scene={scene} data-landscape-mode={night ? 'dark' : 'light'}
        onKeyDown={event => {
          if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || event.defaultPrevented ||
            (event.target as HTMLElement).closest('input, select')) return;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            step(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}>
        <header>
          <span className="rx-window-edition">{label}<span>{String(index + 1).padStart(2, '0')} / {String(SCENES.length).padStart(2, '0')}</span></span>
          <ScenePlayer scene={scene} />
          <WindowClock />
          <button type="button" data-window-brightness onClick={() => setNight(!night)} title={brightness} aria-label={brightness}>
            {night ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <button type="button" onClick={close} title={exit + ' · Esc'} aria-label={exit}><X size={18} /></button>
        </header>
        <button type="button" className="rx-window-picture" data-dialog-focus aria-label={name + ' · ' + l(...action)}
          title={l(...action)} onClick={() => setMoment(value => value + 1)}>
          <SceneArt scene={scene} night={night} animated />
          {moment > 0 && <SceneMoment key={moment} scene={scene} />}
        </button>
        <div className="rx-window-body">
          <div className="rx-window-caption">
            <div aria-live="polite">
              <h2>{name}</h2>
              <p>{l(...(night ? evening : day))}</p>
            </div>
            <button type="button" data-play-moment onClick={() => setMoment(value => value + 1)}>
              <Sparkles size={16} />{l(...action)}
            </button>
            <button type="button" data-apply-scenery
              title={l('只更换场景，保留明暗设置', 'Apply just the scene and keep your brightness settings')}
              onClick={() => setAppearance(sceneChoice(appearance, scene, resolved))} disabled={keep}>
              {keep && <Check size={15} />}{apply}
            </button>
          </div>
          <nav aria-label={l('浏览风景', 'Browse scenery')}>
            <button type="button" title={previous + ' · ←'} aria-label={previous} onClick={() => step(-1)}><ArrowLeft size={17} /></button>
            {SCENES.map(item => (
              <button type="button" key={item} data-postcard={item} title={l(...sceneNames[item])}
                aria-label={l(...sceneNames[item])} aria-pressed={scene === item} onClick={() => choose(item)}>
                <SceneArt scene={item} night={night} />
              </button>
            ))}
            <button type="button" title={next + ' · →'} aria-label={next} onClick={() => step(1)}><ArrowRight size={17} /></button>
          </nav>
        </div>
      </div>
    </LocalDialog>
  );
}
