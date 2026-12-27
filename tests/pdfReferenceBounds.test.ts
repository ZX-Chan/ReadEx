import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaBetween, fullPage, referenceBounds, type PageLine } from '../src/features/pdf/pdfReferenceBounds.ts';

const row = (top: number, text: string, left = .11, width = .78): PageLine => ({ text, top, left, width, height: .018 });
const paragraph = 'The collections were evaluated for precision and recall.';

test('figure and its caption stay together between paragraphs, including small plot labels', () => {
  const caption = 'Figure 2. Recall by context length.';
  const result = referenceBounds([row(.15, paragraph), row(.27, 'Accuracy', .22, .12), row(.53, caption), row(.57, paragraph)],
    { kind: 'figure', text: caption });
  assert.equal(result.caption?.top, .53);
  assert.ok(result.preview.top > .16 && result.preview.top < .2);
  assert.ok(result.preview.top + result.preview.height > .548 && result.preview.top + result.preview.height < .57);
});

test('table above or below the title keeps the neighboring table rows', () => {
  const text = 'Table 1: Results.';
  for (const pos of [.2, .52]) {
    const { preview } = referenceBounds([row(.15, paragraph), row(pos, text), row(.24, 'k = 0'), row(.5, 'k = 5'), row(.56, paragraph)],
      { kind: 'table', text });
    assert.ok(preview.top < .24);
    assert.ok(preview.top + preview.height > .51);
  }
});

test('two-column equations keep the formula and number together, without a neighboring paragraph', () => {
  const rows = [row(.1, paragraph, .08, .4), row(.12, paragraph, .08, .4),
    row(.1, paragraph, .52, .4), row(.12, paragraph, .52, .4), row(.25, 'y = x', .6, .12), row(.25, '(3)', .88, .05)];
  const result = referenceBounds(rows, { kind: 'equation', text: 'y = x  (3)' });
  assert.ok(result.preview.left >= .49 && result.preview.left < .6);
  assert.ok(result.preview.left + result.preview.width >= .93);
  assert.ok(result.preview.height < .15);
});

test('unmatched labels show the page rather than guessing, and manual selections are clamped on reverse drags', () => {
  const result = referenceBounds([row(.67, 'Figure 21. Notes')], { kind: 'figure', text: 'Figure 2. Notes' });
  assert.equal(result.preview, fullPage);
  assert.equal(result.caption, undefined);
  assert.deepEqual(areaBetween(1.2, .75, .25, -1), { left: .25, top: 0, width: .75, height: .75 });
});
