import type { CSSProperties } from 'react';

const BASE_TAG_HUES = [
  4, 214, 146, 274, 26, 186, 330, 86, 240, 166, 40, 298, 16, 198, 346, 120, 258, 56,
];

function circularHueDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function buildTagHueMap(names: string[]): Map<string, number> {
  const uniqueSorted = Array.from(
    new Set(names.map((name) => name.trim()).filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const map = new Map<string, number>();
  const used: number[] = [];

  for (let index = 0; index < uniqueSorted.length; index += 1) {
    const name = uniqueSorted[index];
    let hue: number;
    if (index < BASE_TAG_HUES.length) {
      hue = BASE_TAG_HUES[index];
    } else {
      const minGap = Math.max(2, Math.min(12, Math.floor(300 / uniqueSorted.length)));
      hue = Math.round((index * 137.508 + 11) % 360);
      for (let attempt = 0; attempt < 180; attempt += 1) {
        const candidate = (hue + attempt * 2) % 360;
        if (used.every((existing) => circularHueDistance(existing, candidate) >= minGap)) {
          hue = candidate;
          break;
        }
      }
    }
    used.push(hue);
    map.set(name, hue);
  }

  return map;
}

export function tagBadgeStyle(hue: number): CSSProperties {
  return { '--tag-hue': String(hue) } as CSSProperties;
}
