export const metricUnits = ['%', 'score', 'ms', 's', 'MB', 'GB', 'count', '×'] as const;
export type MetricUnit = (typeof metricUnits)[number];
export type Direction = 'higher' | 'lower';
export interface Comparison {
  metric: string;
  baseline: string;
  comparison: string;
  unit: MetricUnit | '';
  direction: Direction | '';
}

export interface Change {
  baseline: number;
  comparison: number;
  absolute: number;
  relative: number | null;
  improved: boolean | null;
}

const clean = (text: string) => text.trim().replace(/％/g, '%').replace(/−/g, '-');
const cell = /^([+-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?)\s*(%|percent|ms|s|GB|MB|×)?$/i;

export function parseMetricCell(text: string) {
  const match = cell.exec(clean(text));
  if (!match) return;
  const raw = match[1].replace(/,/g, '');
  const value = Number(raw);
  if (!Number.isFinite(value) || (!value && /[1-9]/.test(raw.split(/e/i)[0]))) return;
  if (match[2] && /^(?:gb|mb)$/i.test(match[2]) && !/^(?:GB|MB)$/.test(match[2])) return;
  const suffix = match[2]?.toLowerCase();
  const unit = suffix === 'percent' ? '%' : metricUnits.find(unit => unit.toLowerCase() === suffix);
  return { value, unit };
}

// No extraction from sentence text, error bars, table headings or lists of
// three or more values. Leave both inputs editable for ambiguous PDF layouts.
export function extractCellValues(text: string) {
  const raw = clean(text);
  if (parseMetricCell(raw)) return [raw];
  const pair = raw.split(/\s*(?:→|->|\||\t+|\r?\n)\s*|\s+(?=[+-]?(?:\d|\.\d))/);
  return pair.length === 2 && pair.every(parseMetricCell) ? pair : [];
}

export function calculateChange(data: Comparison): Change {
  if (!data.metric.trim() || !data.unit || !metricUnits.includes(data.unit)
      || (data.direction !== 'higher' && data.direction !== 'lower')) throw new Error('settings');
  const a = parseMetricCell(data.baseline);
  const b = parseMetricCell(data.comparison);
  if (!a || !b) throw new Error('number');
  if ((a.unit && a.unit !== data.unit) || (b.unit && b.unit !== data.unit)) throw new Error('unit');
  if (data.unit !== 'score' && data.unit !== '%' && (a.value < 0 || b.value < 0)) throw new Error('negative');
  const absolute = b.value - a.value;
  // For a zero or negative baseline, the conventional ratio is undefined
  // or reverses the interpretation of the sign. Keep the absolute change.
  const relative = a.value > 0 ? absolute / a.value * 100 : null;
  if (!Number.isFinite(absolute) || (relative !== null && !Number.isFinite(relative))) throw new Error('number');
  return {
    baseline: a.value, comparison: b.value, absolute, relative,
    improved: absolute === 0 ? null : (absolute > 0) === (data.direction === 'higher'),
  };
}

export function displayChange(n: number, percent = false) {
  const sign = n > 0 ? '+' : '';
  if (percent && Math.abs(n) >= .005) return sign + Number(n.toFixed(2));
  return sign + Number(n.toPrecision(10));
}

export function changeUnits(unit: Comparison['unit'], english: boolean) {
  const suffix = unit === 'score' || unit === 'count' ? '' : unit;
  const absoluteUnit = unit === '%' ? (english ? ' percentage points' : ' 个百分点')
    : unit === 'score' ? (english ? ' points' : ' 分') : suffix;
  return { suffix, absoluteUnit };
}

export function formatChange(data: Comparison, result: Change, english: boolean) {
  const { suffix, absoluteUnit } = changeUnits(data.unit, english);
  const direction = data.direction === 'higher'
    ? (english ? 'higher is better' : '越高越好') : (english ? 'lower is better' : '越低越好');
  const relative = result.relative == null
    ? (english ? 'Relative change unavailable for a nonpositive baseline' : '基准不大于 0，未计算相对变化')
    : (english ? 'Relative change ' : '相对变化 ') + displayChange(result.relative, true) + '%';
  return [
    data.metric.trim() + ' (' + direction + ')',
    result.baseline + suffix + ' → ' + result.comparison + suffix,
    (english ? 'Change ' : '变化 ') + displayChange(result.absolute) + absoluteUnit,
    relative,
  ].join(' · ');
}

export type Cell = 'baseline' | 'comparison';
export interface ComparisonDraft {
  data: Comparison;
  sources: Partial<Record<Cell, { value: string; page: number }>>;
  picking?: Cell;
  ambiguous?: string;
}

export function startComparison(text = '', page?: number, previous?: ComparisonDraft): ComparisonDraft {
  const cells = extractCellValues(text);
  const data: Comparison = previous?.picking ? { ...previous.data }
    : { baseline: '', comparison: '', unit: '', direction: '', metric: '' };
  const sources = previous?.picking ? { ...previous.sources } : {};
  const picked: Cell[] = previous?.picking ? [previous.picking] : ['baseline', 'comparison'];
  const ambiguous = text.trim() && (!cells.length || cells.length > picked.length);
  for (const [i, cell] of picked.entries()) {
    data[cell] = ambiguous ? '' : cells[i] ?? '';
    if (page && data[cell]) sources[cell] = { value: data[cell], page };
    else delete sources[cell];
  }
  const a = parseMetricCell(data.baseline)?.unit;
  const b = parseMetricCell(data.comparison)?.unit;
  if (a && b) data.unit = a === b ? a : '';
  return { data, sources, ambiguous: ambiguous ? text.trim().slice(0, 180) : undefined };
}
