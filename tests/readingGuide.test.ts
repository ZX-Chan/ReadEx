import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_GUIDE, guideOptions, guidePoint, guidedHit, readingLineDistance } from '../src/features/pdf/readingGuide.ts';

test('guide settings bound the shade and band and never start a guide by restoring preferences', () => {
  assert.deepEqual(guideOptions({ mode: 'follow', height: NaN, tint: 'bad', shade: Infinity }), DEFAULT_GUIDE);
  assert.deepEqual(guideOptions({ height: 320, tint: 'sage', shade: -1 }), {
    height: 260, shade: 8, light: { tint: 'sage', brightness: 100 }, dark: { tint: 'sage', brightness: 100 },
  });
  assert.equal(guideOptions({ tint: 'scene' }).light.tint, 'scene');
  assert.deepEqual(guidePoint(620, 350, 800, 700), { x: .775, y: .5 });
  assert.deepEqual(guidePoint(-60, 850, 800, 700), { x: 0, y: 1 });
  assert.deepEqual(guidePoint(0, 0, 0, 0), { x: .5, y: .5 });
});

test('day and night paper levels persist independently and never turn a page black', () => {
  const pair = guideOptions({ light: { tint: 'ivory', brightness: 98.7 }, dark: { tint: 'mist', brightness: 71 } });
  assert.deepEqual(pair.light, { tint: 'ivory', brightness: 99 });
  assert.deepEqual(pair.dark, { tint: 'mist', brightness: 71 });
  assert.deepEqual(guideOptions(JSON.parse(JSON.stringify(pair))), pair);
  const dim = guideOptions({ ...pair, dark: { tint: 'bad', brightness: -5 } });
  assert.deepEqual(dim.light, pair.light);
  assert.deepEqual(dim.dark, { tint: 'original', brightness: 55 });
  assert.deepEqual(guideOptions({ light: { brightness: Infinity }, dark: { brightness: 500 } }), DEFAULT_GUIDE);
});

test('the guide picks the pointed column without making unrelated distant paragraphs win', () => {
  const left = { top: 100, height: 16, left: 80, right: 380 };
  const right = { top: 106, height: 16, left: 440, right: 710 };
  const distance = (line: typeof left, x?: number) => readingLineDistance(line, 'A sentence long enough to be a target', 108, x);
  assert.ok(distance(left) < distance(right));
  assert.ok(distance(left, 160) < distance(right, 160));
  assert.ok(distance(left, 520) > distance(right, 520));
  assert.ok(distance(left, 520) < distance({ ...right, top: 340 }, 520));
  assert.equal(readingLineDistance(left, 'p.1', 108), 24);
  assert.equal(readingLineDistance(left, '模型结构', 108), 0);
});

test('the line below the cursor combines split words and characters without crossing gutters or wrapping into the next row', () => {
  const guidedLine = (...args: Parameters<typeof guidedHit>) => guidedHit(...args).needle;
  const word = (text: string, left: number, right: number, top = 30) =>
    ({ text, rect: { top, height: 20, left, right } });
  const a = word('Left', 12, 79);
  const b = word('column', 85, 142);
  const c = word('Cali', 176, 206);
  const d = word('bration', 207, 274, 31);
  const e = word('adjusts', 287, 347);
  const row = [a, b, c, d, e, word('the next line', 178, 322, 60)];
  assert.equal(guidedLine(row, a), 'Left column');
  assert.equal(guidedLine(row, d), 'Calibration adjusts');
  assert.deepEqual(guidedHit(row, e, 2), { needle: 'Calibration adjusts', lineChar: 14 });
  const cn = [word('读', 0, 20), word('论', 23, 43), word('文', 44, 64)];
  assert.equal(guidedLine(cn, cn[1]), '读论文');
  const long = Array.from({length: 120}, (_, i) => word(String.fromCharCode(65 + i % 26), 10 * i, 10 * i + 10));
  assert.ok(guidedLine(long, long[117]).endsWith('MNOP'));
  assert.equal(guidedLine(long, long[117]).length, 100);
});
