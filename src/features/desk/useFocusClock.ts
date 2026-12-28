import { useEffect } from 'react';
import { create } from 'zustand';
import { normalizeClock, remainingTime, updateClock, type ClockAction, type FocusClock } from './focusTimer';

const key = 'readex-focus-clock-v1';

interface ClockState {
  clock: FocusClock;
  open: boolean;
  volatile: boolean;
  show: (show: boolean) => void;
  dispatch: (action: ClockAction) => void;
}

function restore() {
  try {
    return normalizeClock(JSON.parse(localStorage.getItem(key) ?? 'null'), Date.now());
  } catch {
    return normalizeClock(null, Date.now());
  }
}

export const useFocusClock = create<ClockState>()((set, get) => ({
  clock: restore(),
  open: false,
  volatile: false,
  show: open => set({ open }),
  dispatch: action => {
    const previous = get().clock;
    const clock = updateClock(previous, action, Date.now());
    if (clock === previous) return;
    try {
      localStorage.setItem(key, JSON.stringify(clock));
      set({ clock, volatile: false });
    } catch {
      set({ clock, volatile: true });
    }
  },
}));

const useClockTick = create<{ now: number }>(() => ({ now: Date.now() }));

export function useCountdown(clock: FocusClock) {
  const now = useClockTick(state => state.now);
  return remainingTime(clock, now);
}

// The top-bar host is the only ticker. No intervals when idle, paused, done
// or in the background, and no per-second writes to storage.
export function useRemaining(clock: FocusClock) {
  useEffect(() => {
    if (clock.session?.status !== 'running') return;
    let timer = 0;
    const tick = () => {
      window.clearTimeout(timer);
      const time = Date.now();
      const left = remainingTime(clock, time);
      if (left === 0) {
        useFocusClock.getState().dispatch({ type: 'tick' });
        return;
      }
      if (document.hidden) return;
      useClockTick.setState({ now: time });
      timer = window.setTimeout(tick, (left % 1000 || 1000) + 8);
    };
    tick();
    window.addEventListener('focus', tick);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', tick);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [clock]);
  return useCountdown(clock);
}

function syncClock(event: StorageEvent) {
  if (event.key === key || event.key === null) useFocusClock.setState({ clock: restore(), volatile: false });
}
window.addEventListener('storage', syncClock);
if (import.meta.hot) import.meta.hot.dispose(() => window.removeEventListener('storage', syncClock));
