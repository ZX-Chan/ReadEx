import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateChange, formatChange, extractCellValues, startComparison, type Comparison,
} from '../src/features/reader/buddyCalculation.ts';

const trial: Comparison = { metric: 'Recall', baseline: '69%', comparison: '81%', unit: '%', direction: 'higher' };
test('percentage points and relative percent represent different quantities', () => {
  const result = calculateChange(trial);
  assert.deepEqual(result, { baseline: 69, comparison: 81, absolute: 12, relative: 12 / 69 * 100, improved: true });
  const text = formatChange(trial, result, false);
  assert.match(text, /12 个百分点/);
  assert.match(text, /17\.39%/);
  assert.match(formatChange(trial, result, true), /percentage points/);
});

test('reversing the order recomputes the baseline, not just the sign', () => {
  const result = calculateChange({ ...trial, baseline: '81%', comparison: '69%' });
  assert.equal(result.improved, false);
  assert.equal(result.relative.toFixed(2), '-14.81');
  const lower = calculateChange({ ...trial, metric: 'Latency', baseline: '32 ms', comparison: '24 ms', unit: 'ms', direction: 'lower' });
  assert.equal(lower.absolute, -8);
  assert.equal(lower.relative, -25);
  assert.equal(lower.improved, true);
});

test('invalid, unknown, mixed and ambiguous inputs never silently become a comparison', () => {
  for (const patch of [
    { metric: ' ' }, { direction: '' }, { unit: '' }, { baseline: '' }, { baseline: 'NaN' }, { baseline: '1e999' },
    { comparison: '4 ± 3' }, { comparison: 'p < 0.05' }, { comparison: '8.1.3' }, { comparison: '1,2' }, { comparison: '1 s' },
    { baseline: '20 ms', comparison: '1 s', unit: 'ms' }, { unit: 'score' },
    { baseline: '-4 ms', comparison: '8 ms', unit: 'ms' },
  ]) assert.throws(() => calculateChange({ ...trial, ...patch }));
  assert.deepEqual(extractCellValues('0.69 ± 0.07'), []);
  assert.deepEqual(extractCellValues('Table 2. Results with 100 examples.'), []);
  assert.deepEqual(extractCellValues('69％ → 81%'), ['69%', '81%']);
  assert.deepEqual(extractCellValues(' 1,250.0 ms '), ['1,250.0 ms']);
  assert.deepEqual(extractCellValues('−1.2e-3'), ['-1.2e-3']);
});

test('zero and negative baselines never produce a misleading ratio, ties are neutral', () => {
  for (const n of ['0', '-0', '-2.5']) {
    const result = calculateChange({ ...trial, baseline: n, comparison: '2', unit: 'score' });
    assert.equal(result.relative, null);
    assert.equal(result.improved, true);
  }
  const result = calculateChange({ ...trial, baseline: '81%' });
  assert.equal(result.improved, null);
  assert.equal(result.relative, 0);
});

test('small changes survive formatting, including smaller-is-better fractions', () => {
  const data: Comparison = { ...trial, baseline: '.00125', comparison: '1.20e-3', unit: 'score', direction: 'lower' };
  const change = calculateChange(data);
  assert.equal(change.improved, true);
  assert.match(formatChange(data, change, true), /0\.00005/);
  assert.equal(change.relative.toFixed(2), '-4.00');
});

test('picking values across pages preserves the first cell and ambiguous picks do not set the second', () => {
  const a = startComparison('69%', 4);
  assert.equal(a.data.baseline, '69%');
  const ambiguous = startComparison('81% ± 4%', 6, { ...a, picking: 'comparison' });
  assert.equal(ambiguous.data.comparison, '');
  assert.ok(ambiguous.ambiguous);
  const both = startComparison('81%', 6, { ...a, picking: 'comparison' });
  assert.equal(both.data.baseline, '69%');
  assert.equal(both.data.comparison, '81%');
  assert.equal(both.sources.baseline.page, 4);
  assert.equal(both.sources.comparison.page, 6);
  assert.equal(both.data.unit, '%');
  assert.equal(both.data.direction, '');
});

test('memory sizes and rates are not silently treated as equal, and formula ranges are not samples', () => {
  assert.deepEqual(extractCellValues('40 Mb'), []);
  assert.deepEqual(extractCellValues('0.69 - 0.81'), []);
  assert.equal(startComparison('2.4 ms → 12 s', 2).data.unit, '');
});
