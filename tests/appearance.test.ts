import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_APPEARANCE as defaults,
  SCENES,
  nextAppearanceChange,
  normalizeAppearance,
  normalizeMode,
  resolveScene,
  resolveTheme,
  rotateFrom,
  sceneChoice,
  updateAppearance,
} from '../src/features/appearance/appearance.ts';

test('reader layout is optional, independent of scenery and safe to revert', () => {
  assert.equal(normalizeAppearance({ scene: 'pine' }).readerLayout, 'classic');
  assert.equal(normalizeAppearance({ readerLayout: 'unknown' }).readerLayout, 'classic');
  const page = updateAppearance(defaults, { readerLayout: 'page' });
  assert.equal(updateAppearance(page, { scene: 'classic' }).readerLayout, 'page');
  assert.deepEqual(updateAppearance(page, { readerLayout: 'classic' }), defaults);
});

const at = (hours: number, minutes = 0, day = 30) => new Date(2026, 11, day, hours, minutes);

test('appearance keeps existing modes and recovers from malformed local preferences', () => {
  for (const mode of ['dark', 'light', 'system', 'clock']) assert.equal(normalizeMode(mode), mode);
  assert.equal(normalizeMode(''), 'system');
  assert.deepEqual(normalizeAppearance(null), defaults);
  assert.deepEqual(normalizeAppearance({ scene: 'zzz', dayAt: '24:00', nightAt: '7:70', motion: 0, compact: 'false' }), defaults);
  assert.deepEqual(normalizeAppearance({ dayAt: '08:22', nightAt: '08:22' }), defaults);
  const classic = normalizeAppearance({ scene: 'classic', daily: true, compact: true });
  assert.equal(classic.daily, false);
  assert.equal(classic.compact, true);
  assert.equal(resolveScene(classic, at(1)), 'classic');
  assert.equal(nextAppearanceChange('system', classic, at(1)), null);
});

test('clock mode includes exact boundaries and supports a night-shift day crossing midnight', () => {
  assert.equal(resolveTheme('system', defaults, false, at(23)), 'light');
  assert.equal(resolveTheme('system', defaults, true, at(12)), 'dark');
  assert.equal(resolveTheme('dark', defaults, false, at(8)), 'dark');
  assert.equal(resolveTheme('clock', defaults, true, at(7)), 'light');
  assert.equal(resolveTheme('clock', defaults, false, at(19)), 'dark');
  const settings = { ...defaults, dayAt: '22:30', nightAt: '06:15' };
  assert.equal(resolveTheme('clock', settings, false, at(22, 29)), 'dark');
  assert.equal(resolveTheme('clock', settings, true, at(22, 30)), 'light');
  assert.equal(resolveTheme('clock', settings, false, at(0)), 'light');
  assert.equal(resolveTheme('clock', settings, false, at(6, 15)), 'dark');
  assert.equal(nextAppearanceChange('clock', settings, at(22, 30)), +at(6, 15, 31));
});

test('daily scenes follow local dates across New Year and wake for the nearest change only', () => {
  const settings = { ...defaults, daily: true };
  assert.equal(resolveScene(settings, at(0)), resolveScene(settings, at(23, 59)));
  const cycle = SCENES.map((_, idx) => resolveScene(settings, at(12, 0, 30 + idx)));
  assert.equal(new Set(cycle).size, SCENES.length);
  assert.equal(resolveScene(settings, at(12, 0, 30 + SCENES.length)), cycle[0]);
  assert.equal(nextAppearanceChange('clock', settings, at(17)), +at(19));
  assert.equal(nextAppearanceChange('clock', settings, at(20, 0, 31)), +at(0, 0, 32));
  assert.equal(nextAppearanceChange('light', settings, at(11)), +at(0, 0, 31));
  assert.equal(nextAppearanceChange('light', defaults, at(11)), null);
});

test('light/dark pairing respects the effective brightness, daily rotation and classic reset', () => {
  const settings = normalizeAppearance({ scene: 'coast', nightScene: 'orbit', nickname: '林\n同学', showCat: false });
  assert.equal(settings.nickname, '林 同学');
  assert.equal(settings.showCat, false);
  assert.equal(resolveScene(settings, at(22), 'light'), 'coast');
  assert.equal(resolveScene(settings, at(7), 'dark'), 'orbit');
  const night = normalizeAppearance({ ...settings, ...sceneChoice(settings, 'rain', 'dark') });
  assert.equal(night.nightScene, 'rain');
  assert.equal(night.scene, 'coast');
  const day = normalizeAppearance({ ...night, ...sceneChoice(night, 'snow', 'light') });
  assert.equal(day.scene, 'snow');
  assert.equal(day.nightScene, 'rain');
  assert.equal(normalizeAppearance({ ...day, daily: true }).nightScene, null);
  assert.equal(normalizeAppearance({ ...day, ...sceneChoice(day, 'classic', 'dark') }).nightScene, null);
  assert.equal(normalizeAppearance({ nightScene: 'fake' }).nightScene, null);
  assert.equal(Array.from(normalizeAppearance({ nickname: '林'.repeat(30) }).nickname).length, 16);
});

test('daily rotation starts with today’s choice and skips only the excluded illustrations', () => {
  const selected = ['pine', 'whale', 'cloud'] as const;
  const start = at(21, 15, 31);
  const options = normalizeAppearance({ ...defaults, nightScene: 'rain', ...rotateFrom(selected, 'whale', start) });
  assert.equal(options.nightScene, null);
  assert.equal(resolveScene(options, start, 'dark'), 'whale');
  assert.equal(resolveScene(options, at(23, 59, 31), 'light'), 'whale');
  assert.equal(resolveScene(options, at(0, 0, 32)), 'cloud');
  assert.equal(resolveScene(options, at(5, 30, 33)), 'pine');
  assert.equal(resolveScene(options, at(8, 20, 37)), 'whale');
  const skip = normalizeAppearance({ ...options, ...rotateFrom(options.rotation, 'cloud', start) });
  assert.equal(resolveScene(skip, start), 'cloud');
  assert.equal(resolveScene(skip, at(12, 0, 32)), 'pine');
  const paused = normalizeAppearance({ ...skip, ...sceneChoice(skip, 'classic', 'dark') });
  assert.equal(resolveScene(paused, start), 'classic');
  assert.deepEqual(paused.rotation, selected);
  assert.equal(nextAppearanceChange('system', paused, start), null);
});

test('subsets ignore duplicates and bad entries and keep a useful rotation when today is removed', () => {
  assert.deepEqual(normalizeAppearance({ rotation: null }).rotation, SCENES);
  assert.deepEqual(normalizeAppearance({ rotation: ['rain', 'rain', 'no', 'classic'] }).rotation, SCENES);
  const checked = normalizeAppearance({ rotation: ['cloud', 'rain', 'classic', 'cloud', 'orbit', null], cycleOffset: -5 });
  assert.deepEqual(checked.rotation, ['orbit', 'rain', 'cloud']);
  assert.equal(checked.cycleOffset, 0);
  const reset = normalizeAppearance(rotateFrom(checked.rotation, 'whale', at(12)));
  assert.equal(resolveScene(reset, at(12)), 'cloud');
  const end = normalizeAppearance(rotateFrom(['sakura', 'pine'], 'cloud', at(12)));
  assert.equal(resolveScene(end, at(12)), 'pine');
  assert.equal(resolveScene(end, at(12, 0, 31)), 'sakura');
  assert.equal(resolveScene(normalizeAppearance(rotateFrom([], 'classic', at(12))), at(12)), 'pine');
});

test('companions live outside scene rotation, keep their own name and respect a hidden desk', () => {
  const options = normalizeAppearance({ nickname: 'Lin', companion: 'rabbit', companionName: 'Snow\nBun', showCat: false });
  assert.equal(options.companion,'rabbit');
  assert.equal(options.companionName,'Snow Bun');
  assert.equal(options.nickname,'Lin');
  assert.equal(options.showCat,false);
  assert.equal(normalizeAppearance({...options,scene:'classic'}).companion,'rabbit');
  assert.equal(normalizeAppearance({companion:'invalid'}).companion,'cat');
  assert.equal(Array.from(normalizeAppearance({companionName:'🌲'.repeat(20)}).companionName).length,12);
});

test('classic can bring back a pair after restart without reverting newer personal choices', () => {
  const scenes = updateAppearance(defaults, { scene: 'whale', nightScene: 'cloud', nickname: 'Lina' });
  const plain = updateAppearance(scenes, sceneChoice(scenes, 'classic', 'dark'));
  assert.equal(resolveScene(plain, at(22), 'dark'), 'classic');
  assert.equal(plain.nightScene, null);
  const reload = normalizeAppearance(JSON.parse(JSON.stringify(plain)));
  const latest = updateAppearance(reload, { scene: 'classic', nickname: 'Miao', dayAt: '08:00', companion: 'penguin' });
  assert.ok(latest.previousScenery);
  const restored = updateAppearance(latest, latest.previousScenery);
  assert.equal(resolveScene(restored, at(10), 'light'), 'whale');
  assert.equal(resolveScene(restored, at(22), 'dark'), 'cloud');
  assert.equal(restored.previousScenery, null);
  assert.equal(restored.nickname, 'Miao');
  assert.equal(restored.companion, 'penguin');
  assert.equal(restored.dayAt, '08:00');
});

test('classic preserves the daily schedule across midnight and drops outdated plans when choosing a new scene', () => {
  const rotating = updateAppearance(defaults, rotateFrom(['pine','coast','snow'], 'coast', at(23)));
  const plain = updateAppearance(rotating, { scene: 'classic', daily: false });
  assert.equal(nextAppearanceChange('light', plain, at(23)), null);
  assert.ok(plain.previousScenery);
  const tomorrow = updateAppearance(plain, plain.previousScenery);
  assert.equal(resolveScene(tomorrow, at(1, 0, 31)), 'snow');
  const direct = updateAppearance(plain, { scene: 'rain' });
  assert.equal(direct.daily, false);
  assert.equal(direct.previousScenery, null);
  assert.deepEqual(updateAppearance(direct, { scene: 'classic' }).previousScenery, {
    scene: 'rain', nightScene: null, daily: false,
  });
});

test('restoring scenery accepts only known scene keys, without other stored fields', () => {
  const plain = normalizeAppearance({ scene: 'classic', previousScenery: {
    scene: 'rain', daily: 'yes', nightScene: 'other', companion: 'penguin', showCat: false, nickname: 'extra',
  } });
  assert.deepEqual(plain.previousScenery, { scene: 'rain', nightScene: null, daily: false });
  for (const previousScenery of [null, {}, 'snow', { scene: 'classic' }, { scene: 'none' }]) {
    assert.equal(normalizeAppearance({ scene: 'classic', previousScenery }).previousScenery, null);
  }
});
