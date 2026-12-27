import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import {
  filterReferences, referenceIndex, referenceLabel, referenceTokens,
} from '../src/features/pdf/pdfReferenceIndex.ts';

const sample = buildBuddyIndex(
  '# Page 1\nIntroduction\nSee Figure 1(a), Table II, Eq. (3) and [2, 12]. Also see Figure 1.\n' +
  'Table II shows the results on the test set.\n图 3.1 中可见整体趋势。\n' +
  '# Page 2\nFigure 10: Unrelated.\n\nFigure 1. Recall by context length. This description\n' +
  'continues on the next line.\nWe compare its scores with the baseline.\n' +
  '# Page 3\nTable II\nRecall at ten results on the held-out collections.\nModel  News  Reports\n' +
  'Full model  81.0  79.0\n\ns(q,p) = x + log(1 + r)    (3)\n\nSee Fig. 1.\n' +
  '# Page 5\nReferences\n[2] J. Example. On measuring retrieval. 2020.\n' +
  '[12] R. Evans and K. Liu. 2024. Position and context\nfor passage search. Journal of Retrieval, 19(3), 32–57.\n' +
  '# Page 85\nAppendix\n图 3.1：不同条件下的实验结果。\nFig. S2. Additional results.',
);
const all = referenceIndex(sample);

test('labels retain UTF-16 positions for the actual hit, including citation groups', () => {
  const line = '📖 Figure 1(a), Table II, Eq. (3) and [2, 12]. 《图 3.1》见式（12）。';
  const tokens = referenceTokens(line);
  assert.deepEqual(tokens.map(x => line.slice(x.start, x.end)), ['Figure 1(a)', 'Table II', 'Eq. (3)', '[2', '12]', '图 3.1', '式（12）']);
  assert.deepEqual(tokens.map(x => x.number), ['1a', 'II', '3', '2', '12', '3.1', '12']);
  assert.deepEqual(referenceTokens('Fig. 2024, [2024], [0], table in text, tests (3) and life').map(t => t.kind), []);
  assert.equal(referenceTokens('...'.repeat(200) + 'Tab. 1').length, 1);
});

test('index preserves physical gaps, groups by page and shares results across repeated lookups', () => {
  assert.equal(referenceIndex(sample), all);
  assert.deepEqual(all.entries.map(r => [r.kind, r.number, r.page]), [
    ['figure', '10', 2], ['figure', '1', 2], ['table', 'II', 3], ['equation', '3', 3],
    ['citation', '2', 5], ['citation', '12', 5], ['figure', '3.1', 85], ['figure', 'S2', 85],
  ]);
  const figure = all.resolve({ kind: 'figure', number: '1a' }, 1)!;
  assert.equal(figure.number, '1');
  assert.deepEqual(figure.mentions.map(x => x.page), [1, 3]);
  assert.equal(figure.text, 'Figure 1. Recall by context length. This description\ncontinues on the next line.');
  assert.ok(sample.pages.get(figure.page)?.text.slice(figure.offset).startsWith(figure.text));
  assert.equal(all.resolve({ kind: 'figure', number: '12' }, 1), undefined);
  assert.equal(all.entries[2].text, 'Table II\nRecall at ten results on the held-out collections.');
  assert.match(all.entries[5].text, /Journal of Retrieval/);
  assert.deepEqual(all.entries[5].mentions.map(x => x.page), [1]);
  assert.equal(all.entries[6].page, 85);
});

test('supplements, decimal labels, equations and references can be looked up by title, alias and page', () => {
  assert.deepEqual(filterReferences(all.entries, 'p.85').map(i => i.number), ['3.1', 'S2']);
  assert.equal(filterReferences(all.entries, '第 2 页').length, 2);
  assert.equal(filterReferences(all.entries, '第 2 页', 'table').length, 0);
  assert.equal(filterReferences(all.entries, 'Fig. s2')[0]?.page, 85);
  assert.equal(filterReferences(all.entries, '图 3.1')[0]?.page, 85);
  assert.equal(filterReferences(all.entries, 'context for')[0]?.number, '12');
  assert.equal(filterReferences(all.entries, '公式 3')[0]?.kind, 'equation');
  assert.equal(referenceLabel(all.entries[3], true), 'Eq. (3)');
});

test('does not mistake references in prose, display years or a stand-alone list counter for a target', () => {
  const source = buildBuddyIndex('# Page 1\nFigure 1 shows a trend.\n表 1 给出具体结果。\nEq. (4) and Figure 2\n' +
    'Equation (5)\n(3) One optional stage\nObserved E = 0.3 in Eq. (5)\nA = b (2024)\n[12] found no difference.\n\n' +
    'The score is given below.\nφ(x) = max(x, 0)\n(2.2)\n\nNew paragraph.\n');
  const entries = referenceIndex(source).entries;
  assert.deepEqual(entries.map(item => item.number), ['2.2']);
  assert.equal(entries[0].text, 'φ(x) = max(x, 0)\n(2.2)');
  assert.equal(referenceIndex(buildBuddyIndex('')).entries.length, 0);
});

test('a long Chinese paragraph keeps its reference visible and preserves the original offset', () => {
  const paragraph = '上下文'.repeat(110) + '见图 3。' + '分析结果'.repeat(80);
  const paper = buildBuddyIndex('# Page 2\n' + paragraph + '\n# Page 9\n图 3：分组统计结果。');
  const [mention] = referenceIndex(paper).entries[0].mentions;
  assert.equal(mention.text.slice(...mention.emphasis!), '图 3');
  assert.equal(mention.text, paragraph.slice(mention.offset, mention.offset + mention.text.length));
  assert.ok(mention.text.length < 130);
});

test('multiple strong captions with the same number resolve to the closest physical page', () => {
  const labels = referenceIndex(buildBuddyIndex(
    '# Page 1\nFigure 2: Output.\n# Page 20\nFigure 2: Reprinted plot.\n# Page 22\nFigure 2 shows a pattern.'));
  assert.equal(labels.resolve({ kind: 'figure', number: '2' }, 21)?.page, 20);
  assert.equal(labels.resolve({ kind: 'figure', number: '2' }, 4)?.page, 1);
  assert.deepEqual(labels.entries[1].mentions.map(m => m.page), [22]);
});
