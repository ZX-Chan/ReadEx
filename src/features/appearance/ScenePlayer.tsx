import { useState } from 'react';
import { AudioLines, Play, Square, Volume2 } from 'lucide-react';
import { useLocaleText } from '../../i18n/uiLanguage';
import { SCENES, type Illustration, type Scene } from './appearance';
import { useSceneSound } from './useSceneSound';
import './scenePlayer.css';

const names: Record<Illustration, [string, string]> = {
  pine: ['松林水声', 'Lake ripples'],
  coast: ['海边潮汐', 'Breaking waves'],
  sakura: ['檐下风铃', 'Wind chimes'],
  orbit: ['星河和弦', 'Star chords'],
  rain: ['雨打窗沿', 'Window rain'],
  snow: ['壁炉木火', 'Log fire'],
  whale: ['深海回声', 'Deep currents'],
  cloud: ['云间微风', 'Cloud breeze'],
};

function stopTime(until: number) {
  const date = new Date(until);
  return [date.getHours(), date.getMinutes()].map(value => String(value).padStart(2, '0')).join(':');
}

export function SoundStop() {
  const l = useLocaleText();
  const playing = useSceneSound(state => state.playing);
  const until = useSceneSound(state => state.until);
  if (!playing) return null;
  const name = l(...names[playing]);
  const label = l('停止播放' + name, 'Stop ' + name);
  return (
    <button className="pq-icon-button rx-listening h-7" type="button" data-stop-sound
      aria-label={label} title={label + ' · ' + stopTime(until) + l(' 自动停止', ' auto-stop')}
      onClick={() => useSceneSound.getState().stop()}>
      <AudioLines size={16} /><Square size={13} fill="currentColor" />
    </button>
  );
}

// Only the play control or an explicit change while listening can make
// sound. Browsing the appearance gallery never calls this component.
export function ScenePlayer({ scene, clock = false }: { scene: Scene; clock?: boolean }) {
  const l = useLocaleText();
  const { playing, volume, until, timed, unavailable, play, stop, setVolume } = useSceneSound();
  const [choice, setChoice] = useState<Illustration | null>(playing);
  const sound = playing ?? (clock ? choice : null) ?? (scene === 'classic' ? 'pine' : scene);
  const name = l(...names[sound]);
  const label = playing ? l('停止播放' + name, 'Stop ' + name) : l('听听' + name, 'Play ' + name);
  const status = timed ? l('随计时结束', 'Ends with timer') :
    l(stopTime(until) + ' 自动停止', 'Stops at ' + stopTime(until));
  const auto = playing ? status : l('跟随计时，未计时播放 30 分钟', 'Plays until the timer ends, or 30 min without a timer');
  const volumeName = l('环境声音量', 'Ambient volume');
  return (
    <div className={clock ? 'rx-sound rx-sound-clock' : 'rx-sound rx-sound-window'}
      data-sound={playing || 'off'} role="group" aria-label={l('环境声', 'Nature and ambient sounds')}>
      <button type="button" data-play-sound onClick={() => playing ? stop() : play(sound)}
        aria-label={label} title={label + ' · ' + auto}>
        {playing ? <Square size={12} fill="currentColor" /> : clock ? <Play size={15} /> : <AudioLines size={17} />}
        {!clock && <span>{playing ? name : l('听听' + name, 'Listen · ' + name)}</span>}
      </button>
      {clock && (
        <select aria-label={l('选择环境声', 'Choose ambient sound')} value={sound}
          onChange={event => {
            const next = event.currentTarget.value as Illustration;
            setChoice(next);
            if (playing) play(next);
          }}>
          {SCENES.map(key => <option key={key} value={key}>{l(...names[key])}</option>)}
        </select>
      )}
      {(playing || clock) && (
        <label className="rx-sound-level" title={volumeName + ' · ' + volume + '%'}>
          <Volume2 size={15} />
          <input type="range" min={1} max={100} value={volume} aria-label={volumeName}
            aria-valuetext={volume + '%'} onChange={event => setVolume(event.currentTarget.valueAsNumber)} />
        </label>
      )}
      {unavailable ? <span role="alert">{l('无法播放，请检查音频输出', 'Check audio output')}</span>
        : playing && <span className="rx-sound-time" role="status">{status}</span>}
    </div>
  );
}
