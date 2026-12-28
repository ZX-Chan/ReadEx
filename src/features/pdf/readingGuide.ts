export type PaperTint = 'original' | 'scene' | 'ivory' | 'sage' | 'mist';
export type GuideMode = 'off' | 'follow' | 'fixed';
export interface PaperLight {
  tint: PaperTint;
  brightness: number;
}
export interface GuideOptions {
  height: number;
  shade: number;
  light: PaperLight;
  dark: PaperLight;
}
export interface GuidePoint {
  x: number;
  y: number;
}

export const GUIDE_MOVE = 'readex:guide-move';
export const ORIGINAL_PAPER: PaperLight = { tint: 'original', brightness: 100 };
export const DEFAULT_GUIDE: GuideOptions = {
  height: 112, shade: 28, light: ORIGINAL_PAPER, dark: ORIGINAL_PAPER,
};

function bounded(value: unknown, min: number, max: number, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
}

function paperLight(value: unknown): PaperLight {
  const data = value && typeof value === 'object' ? value as Partial<PaperLight> : {};
  const { tint } = data;
  return {
    tint: tint === 'ivory' || tint === 'scene' || tint === 'sage' || tint === 'mist' ? tint : 'original',
    brightness: bounded(data.brightness, 55, 100, 100),
  };
}

export function guideOptions(value: unknown): GuideOptions {
  const data = value && typeof value === 'object' ? value as Partial<GuideOptions> : {};
  return {
    height: bounded(data.height, 38, 260, DEFAULT_GUIDE.height),
    shade: bounded(data.shade, 8, 65, DEFAULT_GUIDE.shade),
    // Reuse the earlier single tint for both until the reader changes one.
    light: paperLight(data.light ?? data),
    dark: paperLight(data.dark ?? data),
  };
}

// Fractional coordinates keep the reading point stable across resizes.
// The window clips at page edges so even the first line can be targeted.
export function guidePoint(x: number, y: number, width: number, height: number): GuidePoint {
  const fraction = (pixel: number, total: number) =>
    total > 0 && Number.isFinite(pixel) ? Math.max(0, Math.min(1, pixel / total)) : .5;
  return { x: fraction(x, width), y: fraction(y, height) };
}

export function readingLineDistance(
  line: Pick<DOMRect, 'top' | 'left' | 'right' | 'height'>,
  label: string, y: number, x?: number,
) {
  const vertical = Math.abs(line.top + line.height / 2 - y);
  const short = label.length < 12 && !/[=\u3400-\u9fff]/.test(label);
  // Preserve the usual viewport-centre heuristic until the user turns on
  // the guide. In follow mode prefer the pointed column across small gaps.
  if (x === undefined) return vertical + (short ? line.height * 1.5 : 0);
  const horizontal = Math.max(line.left - x, x - line.right, 0);
  return vertical + Math.min(horizontal * .7, Math.max(52, line.height * 4)) + (short ? line.height * .35 : 0);
}

export interface VisibleSegment {
  text: string;
  rect: Pick<DOMRect, 'top' | 'height' | 'left' | 'right'>;
}

// PDF.js may lay out a single printed line as several spans, down to one per
// letter. Join neighbours on the same baseline, stopping at the column gutter.
export function guidedHit(segments: VisibleSegment[], target: VisibleSegment, offset = 0) {
  const character = Math.max(0, Math.min(target.text.length - 1, offset));
  const middle = target.rect.top + target.rect.height / 2;
  const row = segments
    .filter(({ rect }) => Math.abs(rect.top + rect.height / 2 - middle) <= Math.max(2, target.rect.height * .38))
    .sort((a, b) => a.rect.left - b.rect.left);
  let start = row.indexOf(target);
  if (start < 0) return { needle: target.text.slice(0, 100), lineChar: Math.min(character, 99) };
  let end = start;
  const separated = (i: number) => row[i].rect.left - row[i - 1].rect.right >
    Math.max(5, Math.min(row[i].rect.height, row[i - 1].rect.height) * .98);
  while (start > 0 && !separated(start)) start--;
  while (end < row.length - 1 && !separated(end + 1)) end++;
  let text = '';
  let focus = 0;
  for (let i = start; i <= end; i++) {
    const { rect, text: chunk } = row[i];
    const gap = i > start ? rect.left - row[i - 1].rect.right : 0;
    if (gap > rect.height * .115 && !/^[,.;:!?，。；：！？、）]/.test(chunk) &&
        !(/[\u3400-\u9fff]$/.test(text) && /^[\u3400-\u9fff]/.test(chunk))) text += ' ';
    if (row[i] === target) focus = text.length + character;
    text += chunk;
  }
  const from = Math.max(0, Math.min(text.length - 100, focus - 42));
  return { needle: text.slice(from, from + 100), lineChar: focus - from };
}
