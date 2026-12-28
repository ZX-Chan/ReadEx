import { create } from 'zustand';
import {
  nextAppearanceChange,
  updateAppearance,
  type Appearance,
  type ResolvedTheme,
  type Scene,
  type ThemeMode,
} from '../features/appearance/appearance';
import {
  APPEARANCE_KEY, MODE_KEY, applyTheme, readAppearance, readMode, system,
} from '../features/appearance/applyTheme';

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Appearance still works for this session if storage is unavailable.
  }
}

interface ThemeState {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  appearance: Appearance;
  scene: Scene;
  preview: Scene | null;
  sceneryOpen: boolean;
  showScenery: (open: boolean) => void;
  setMode: (mode: ThemeMode) => void;
  setAppearance: (changes: Partial<Appearance>) => void;
  previewScene: (preview: Scene | null) => void;
}

let boundaryTimer: number | undefined;
function syncTheme(mode: ThemeMode, appearance: Appearance, preview: Scene | null) {
  const now = new Date();
  const state = applyTheme(mode, appearance, preview, now);
  window.clearTimeout(boundaryTimer);
  const next = nextAppearanceChange(mode, appearance, now);
  if (next != null) boundaryTimer = window.setTimeout(refresh, next - now.getTime() + 20);
  return state;
}

export const useThemeStore = create<ThemeState>()((set, get) => ({
  ...syncTheme(readMode(), readAppearance(), null),
  sceneryOpen: false,
  showScenery: sceneryOpen => set({ sceneryOpen }),
  setMode: (mode) => {
    save(MODE_KEY, mode);
    set(syncTheme(mode, get().appearance, null));
  },
  setAppearance: (changes) => {
    const appearance = updateAppearance(get().appearance, changes);
    save(APPEARANCE_KEY, JSON.stringify(appearance));
    set(syncTheme(get().mode, appearance, null));
  },
  previewScene: (preview) => {
    const state = get();
    if (preview !== state.preview) set(syncTheme(state.mode, state.appearance, preview));
  },
}));

function refresh() {
  const { mode, appearance, preview } = useThemeStore.getState();
  useThemeStore.setState(syncTheme(mode, appearance, document.hidden ? null : preview));
}

function syncWindows(event: StorageEvent) {
  if (event.key === MODE_KEY || event.key === APPEARANCE_KEY || event.key == null) {
    useThemeStore.setState(syncTheme(readMode(), readAppearance(), null));
  }
}

system.addEventListener('change', refresh);
window.addEventListener('focus', refresh);
window.addEventListener('storage', syncWindows);
document.addEventListener('visibilitychange', refresh);
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.clearTimeout(boundaryTimer);
    system.removeEventListener('change', refresh);
    window.removeEventListener('focus', refresh);
    window.removeEventListener('storage', syncWindows);
    document.removeEventListener('visibilitychange', refresh);
  });
}
