import assert from 'node:assert/strict';
import test from 'node:test';
import { pdfTextWithLayout } from '../src/utils/pdfTextLayout.ts';
import { buildBuddyIndex, readingFragments } from '../src/features/reader/buddyIndex.ts';

const line = (str: string, y: number, x = 30, height = 10) =>
  ({ str, transform: [height, 0, 0, height, x, y], height, hasEOL: true });

test('large vertical gaps separate a numbered equation without splitting the individual sentences of a paragraph', () => {
  const page = pdfTextWithLayout([
    line('2 Method', 860, 30, 16), line('2.1 Prior', 825, 30, 13),
    line('We score the relevance.', 790),
    line('The score uses position and a', 777), line('lexical signal.', 764),
    line('s = q + λ / (1 + d)   (1)', 734, 110), line('Results are shown in the appendix.', 701),
    line('The estimator is fit on a separate set.', 688),
    line('The new paragraph starts with an indent.', 675, 44),
  ]);
  assert.match(page, /signal\.\n\ns =/);
  const doc = buildBuddyIndex('# Page 5\n' + page);
  const chunks = readingFragments(doc, 5);
  assert.deepEqual(chunks.map(c => c.text), [
    '2 Method\n\n2.1 Prior\n\nWe score the relevance.\nThe score uses position and a\nlexical signal.',
    's = q + λ / (1 + d) (1)',
    'Results are shown in the appendix.\nThe estimator is fit on a separate set.',
    'The new paragraph starts with an indent.',
  ]);
  for (const part of chunks) assert.equal(page.slice(part.start, part.start + part.text.length), part.text);
  assert.strictEqual(readingFragments(doc, 5), chunks);
});

test('layout keeps PDF.js order, marked content, split runs and empty pages predictable', () => {
  assert.equal(pdfTextWithLayout([{ type: 'beginMarkedContent' }, line(' ', 640)]), '');
  const words = [
    { type: 'beginMarkedContent' },
    { ...line('The', 720), hasEOL: false }, { ...line('ﬁrst term', 720, 61), hasEOL: false },
    line('', 720), line('is shown here.', 708),
    { type: 'endMarkedContent' }, { ...line('A second column.', 840, 310), hasEOL: false },
  ];
  assert.equal(pdfTextWithLayout(words), 'The ﬁrst term\nis shown here.\n\nA second column.');
  const plain = buildBuddyIndex('# Page 1\n短句与一个公式。\ns = Σ(wᵢ) (2)\nAnother sentence.');
  assert.equal(readingFragments(plain, 1).length, 2);
});
