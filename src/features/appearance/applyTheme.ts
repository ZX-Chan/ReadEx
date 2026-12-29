import {
  normalizeAppearance, normalizeMode, resolveScene, resolveTheme,
  type Appearance, type Scene, type ThemeMode,
} from './appearance';

export const MODE_KEY = 'paperquay-theme-mode';
export const APPEARANCE_KEY = 'readex-appearance-v1';
export const system = window.matchMedia('(prefers-color-scheme: dark)');

export function readAppearance() {
  try {
    return normalizeAppearance(JSON.parse(localStorage.getItem(APPEARANCE_KEY) ?? 'null'));
  } catch {
    return normalizeAppearance(null);
  }
}

export function readMode() {
  try {
    return normalizeMode(localStorage.getItem(MODE_KEY));
  } catch {
    return normalizeMode(null);
  }
}

export function applyTheme(
  mode: ThemeMode,
  appearance: Appearance,
  preview: Scene | null,
  now: Date,
) {
  const resolved = resolveTheme(mode, appearance, system.matches, now);
  const scene = preview ?? resolveScene(appearance, now, resolved);
  const root = document.documentElement;
  root.classList.toggle('dark', resolved === 'dark');
  root.dataset.scene = scene;
  root.dataset.readerLayout = appearance.readerLayout;
  root.dataset.ambient = appearance.motion && !document.hidden ? 'on' : 'off';
  return { mode, resolved, appearance, scene, preview };
}
