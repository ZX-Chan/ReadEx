import { create } from 'zustand';
import { useFocusClock } from '../desk/useFocusClock';
import type { Illustration } from './appearance';
import { playScenery } from './sceneSound';

const levelKey = 'readex-window-volume-v1';
const halfHour = 30 * 60_000;
let context: AudioContext | null = null;
let voice: ReturnType<typeof playScenery> | null = null;

function volumeSetting() {
  try {
    const value = Number(localStorage.getItem(levelKey));
    if (Number.isInteger(value) && value >= 1 && value <= 100) return value;
  } catch { /* Use the quiet default in memory. */ }
  return 30;
}

interface Listening {
  playing: Illustration | null;
  volume: number;
  until: number;
  timed: boolean;
  unavailable: boolean;
  play: (scene: Illustration) => void;
  stop: () => void;
  setVolume: (level: number) => void;
}

function clockEnd() {
  const session = useFocusClock.getState().clock.session;
  return session?.status === 'running' && session.endsAt > Date.now() ? session.endsAt : 0;
}

function dispose() {
  const audio = context;
  voice = null;
  context = null;
  if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
}

const silent = { playing: null, until: 0, timed: false };

// Permission to listen lasts only for this session. A restored clock,
// midnight theme switch or hover never starts an audio device.
export const useSceneSound = create<Listening>()((set, get) => ({
  ...silent, volume: volumeSetting(), unavailable: false,
  play: scene => {
    const previous = get();
    if (scene === previous.playing) return;
    const now = Date.now();
    const deadline = clockEnd();
    const until = deadline || (previous.until > now ? previous.until : now + halfHour);
    const failed = () => {
      dispose();
      set({ ...silent, unavailable: true });
    };
    try {
      const audio = context ??= new AudioContext({ latencyHint: 'playback' });
      void audio.resume().catch(() => { if (context === audio) failed(); });
      const next = playScenery(audio, scene, previous.volume, (until - now) / 1000, () => {
        if (voice !== next) return;
        dispose();
        set(silent);
      });
      if (previous.playing) voice?.release();
      voice = next;
      set({ playing: scene, until, timed: Boolean(deadline), unavailable: false });
    } catch {
      failed();
    }
  },
  stop: () => {
    if (!get().playing) return;
    voice?.release();
    set(silent);
  },
  setVolume: level => {
    if (!Number.isFinite(level)) return;
    const volume = Math.max(1, Math.min(100, Math.round(level)));
    voice?.setVolume(volume);
    set({ volume });
    try { localStorage.setItem(levelKey, String(volume)); } catch { /* Session only. */ }
  },
}));

const unsubscribe = useFocusClock.subscribe((current, previous) => {
  const listening = useSceneSound.getState();
  if (!listening.playing || current.clock === previous.clock) return;
  const until = clockEnd();
  if (until) {
    voice?.finishIn((until - Date.now()) / 1000);
    useSceneSound.setState({ timed: true, until });
  } else if (listening.timed) listening.stop();
});

function checkTime() {
  const { playing, stop, until } = useSceneSound.getState();
  if (playing && until <= Date.now()) stop();
}

function leave() {
  dispose();
  useSceneSound.setState(silent);
}

window.addEventListener('pagehide', leave);
window.addEventListener('focus', checkTime);
document.addEventListener('visibilitychange', checkTime);
if (import.meta.hot) import.meta.hot.dispose(() => {
  unsubscribe();
  window.removeEventListener('pagehide', leave);
  window.removeEventListener('focus', checkTime);
  document.removeEventListener('visibilitychange', checkTime);
  leave();
});
