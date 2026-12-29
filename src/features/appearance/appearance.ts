// Scenes live on this device and do not replace the user's saved plain palette.
export const SCENES = ['pine', 'coast', 'sakura', 'orbit', 'rain', 'snow', 'whale', 'cloud'] as const;
export const COMPANIONS = ['cat', 'rabbit', 'panda', 'penguin'] as const;
export type Companion = typeof COMPANIONS[number];
export const companionNames: Record<Companion, [string,string]> = {
  cat: ['橘猫', 'Tabby'], rabbit: ['垂耳兔', 'Bunny'],
  panda: ['小熊猫', 'Red panda'], penguin: ['企鹅', 'Penguin'],
};
export type Illustration = typeof SCENES[number];
export type Scene = Illustration | 'classic';
export type ThemeMode = 'light' | 'dark' | 'system' | 'clock';
export type ResolvedTheme = 'light' | 'dark';

interface SceneryPlan {
  scene: Illustration;
  nightScene: Illustration | null;
  daily: boolean;
}

export interface Appearance {
  readerLayout: 'classic' | 'page';
  scene: Scene;
  previousScenery: SceneryPlan | null;
  nightScene: Illustration | null;
  nickname: string;
  showCat: boolean;
  companion: Companion;
  companionName: string;
  daily: boolean;
  rotation: readonly Illustration[];
  cycleOffset: number;
  motion: boolean;
  compact: boolean;
  dayAt: string;
  nightAt: string;
}

export const sceneNames: Record<Scene, [string, string]> = {
  pine: ['松湖小筑', 'Pine Lake'],
  coast: ['海岬灯塔', 'Cape Light'],
  sakura: ['花见电车', 'Blossom Line'],
  orbit: ['星野天文台', 'Stargazer'],
  rain: ['雨巷书店', 'Rainy Books'],
  snow: ['雪岭缆车', 'Snowbound'],
  whale: ['海底书房', 'Whale Room'],
  cloud: ['云上邮局', 'Cloud Post'],
  classic: ['纯色', 'Classic'],
};

export const DEFAULT_APPEARANCE: Appearance = {
  readerLayout: 'classic',
  scene: 'pine', previousScenery: null, nightScene: null, nickname: '', showCat: true, companion: 'cat', companionName: '',
  daily: false, rotation: SCENES, cycleOffset: 0,
  motion: true, compact: false,
  dayAt: '07:00', nightAt: '19:00',
};

export function normalizeMode(value: unknown): ThemeMode {
  return value === 'light' || value === 'dark' || value === 'clock' ? value : 'system';
}

function validTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function validRotation(input: unknown): readonly Illustration[] {
  if (!Array.isArray(input)) return SCENES;
  const selected = SCENES.filter(item => input.includes(item));
  return selected.length >= 2 ? selected : SCENES;
}

function dateIndex(date: Date, length: number) {
  // Count local dates, not elapsed hours, across daylight saving changes.
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);
  return ((day % length) + length) % length;
}

// Rebase the cycle on the chosen scene so editing tomorrow's list never
// changes today's view. If removed, advance to the next included scene.
export function rotateFrom(choices: readonly Illustration[], preferred: Scene, date: Date) {
  const rotation = validRotation(choices);
  const first = preferred === 'classic' ? 0 : SCENES.indexOf(preferred);
  const scene = rotation.find(item => SCENES.indexOf(item) >= first) ?? rotation[0];
  const cycleOffset = (rotation.indexOf(scene) - dateIndex(date, rotation.length) + rotation.length) % rotation.length;
  return { scene, rotation, cycleOffset, daily: true, nightScene: null };
}

export function normalizeAppearance(value: unknown): Appearance {
  const data = value && typeof value === 'object' ? value as Partial<Appearance> : {};
  const dayAt = validTime(data.dayAt) ? data.dayAt : DEFAULT_APPEARANCE.dayAt;
  const nightAt = validTime(data.nightAt) ? data.nightAt : DEFAULT_APPEARANCE.nightAt;
  const scene = data.scene === 'classic' || SCENES.includes(data.scene as Illustration)
    ? data.scene! : DEFAULT_APPEARANCE.scene;
  const rotation = validRotation(data.rotation);
  const offset = data.cycleOffset;
  const previous = data.previousScenery;
  return {
    // Keep only scene choices. Restoring a plan must never apply arbitrary
    // preferences copied from storage over the current ones.
    previousScenery: scene === 'classic' && previous && SCENES.includes(previous.scene) ? {
      scene: previous.scene,
      daily: previous.daily === true,
      nightScene: previous.daily !== true && previous.nightScene && SCENES.includes(previous.nightScene)
        ? previous.nightScene : null,
    } : null,
    readerLayout: data.readerLayout === 'page' ? 'page' : 'classic',
    scene, daily: data.daily === true && scene !== 'classic', rotation,
    cycleOffset: typeof offset === 'number' && Number.isInteger(offset) && offset >= 0 && offset < rotation.length ? offset : 0,
    nightScene: scene !== 'classic' && !data.daily && SCENES.includes(data.nightScene as Illustration) ? data.nightScene! : null,
    nickname: typeof data.nickname === 'string' ? Array.from(data.nickname.replace(/\s+/g, ' ')).slice(0, 16).join('') : '',
    showCat: data.showCat !== false,
    companion: COMPANIONS.includes(data.companion as Companion) ? data.companion! : 'cat',
    companionName: typeof data.companionName === 'string'
      ? Array.from(data.companionName.replace(/\s+/g, ' ')).slice(0, 12).join('') : '',
    motion: data.motion !== false, compact: data.compact === true,
    dayAt: dayAt === nightAt ? DEFAULT_APPEARANCE.dayAt : dayAt,
    nightAt: dayAt === nightAt ? DEFAULT_APPEARANCE.nightAt : nightAt,
  };
}

// Switching from any entry point (gallery, settings or palette) preserves
// one plan. The rotation and calendar offset are already kept in classic.
export function updateAppearance(current: Appearance, patch: Partial<Appearance>): Appearance {
  const { scene, nightScene, daily } = current;
  const previousScenery = patch.scene === 'classic' && scene !== 'classic'
    ? { scene, nightScene, daily } : current.previousScenery;
  return normalizeAppearance({ ...current, ...patch, previousScenery });
}

// In a pair, changing the displayed scene edits just that side of the pair.
export function sceneChoice(settings: Appearance, scene: Scene, mode: ResolvedTheme): Partial<Appearance> {
  if (scene === 'classic') return { scene, daily: false, nightScene: null };
  if (settings.nightScene && mode === 'dark') return { nightScene: scene };
  return { scene, daily: false };
}

export function resolveScene(settings: Appearance, date: Date, mode: ResolvedTheme = 'light'): Scene {
  if (settings.nightScene && mode === 'dark') return settings.nightScene;
  if (!settings.daily || settings.scene === 'classic') return settings.scene;
  const { rotation, cycleOffset } = settings;
  return rotation[(dateIndex(date, rotation.length) + cycleOffset) % rotation.length];
}

function minutes(time: string) {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function resolveTheme(mode: ThemeMode, settings: Appearance, systemDark: boolean, date: Date): ResolvedTheme {
  if (mode === 'system') return systemDark ? 'dark' : 'light';
  if (mode !== 'clock') return mode;
  const now = date.getHours() * 60 + date.getMinutes();
  const start = minutes(settings.dayAt);
  const end = minutes(settings.nightAt);
  const light = start < end ? now >= start && now < end : now >= start || now < end;
  return light ? 'light' : 'dark';
}

// No interval is needed for a static theme. A sleeping computer re-evaluates
// the schedule on focus/visibility change, not by replaying missed ticks.
export function nextAppearanceChange(mode: ThemeMode, settings: Appearance, now: Date) {
  const times: number[] = [];
  if (settings.daily) times.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime());
  if (mode === 'clock') {
    for (const time of [settings.dayAt, settings.nightAt]) {
      const target = new Date(now);
      target.setHours(0, minutes(time), 0, 0);
      if (target <= now) target.setDate(target.getDate() + 1);
      times.push(target.getTime());
    }
  }
  return times.length ? Math.min(...times) : null;
}
