import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import {
  activeSection, bookmarkKey, bookmarkTitle, inferPdfSections,
  loadPdfOutline, matchesNavigation, parseBookmarks, type OutlineDocument,
} from '../src/features/pdf/pdfNavigation.ts';

test('PDF destinations resolve zero-based, named and indirect links safely in order', async () => {
  let calls = 0;
  const pdf: OutlineDocument = {
    numPages: 7,
    async getOutline() {
      calls++;
      return [
        { title: ' One ', dest: [0], items: [
          { title: 'nested', dest: 'intro' }, { title: 'missing', dest: 'bad' },
        ] },
        { title: 'bad page', dest: [7] }, { title: 'Web', dest: [0], url: 'https://example.org' },
        { title: 'broken', dest: [{ num: 4 }] }, { title: 'action', action: 'Print', dest: [0] },
        { title: 'Last', dest: [6, { name: 'Fit' }] },
      ];
    },
    async getPageIndex(ref) { return ref.num === 8 ? 2 : -1; },
    async getDestination(name) {
      if (name !== 'intro') throw Error('bad destination');
      return [{ num: 8, gen: 0 }, { name: 'XYZ' }, 12, 100, null];
    },
  };
  const a = await loadPdfOutline(pdf);
  assert.deepEqual(a.map(x => [x.title, x.page, x.depth]), [['One', 1, 0], ['nested', 3, 1], ['Last', 7, 0]]);
  assert.equal(a[1].destination?.[3], 100);
  assert.equal(await loadPdfOutline(pdf), a);
  assert.equal(calls, 1);
  assert.deepEqual(await loadPdfOutline({ ...pdf, async getOutline() { throw Error('scanned'); } }), []);
});

const index = buildBuddyIndex([
  '# Page 1\nAbstract\nThis is an abstract.\n1 Introduction\nFirst page.',
  '# Page 3\n2 Method\nShort start.\n2.1 Local context\nThe score combines multiple sources.',
  '# Page 5\n2 Method\n3 实验结果\n对比实验。\n3.1消融实验\n没有位置先验的效果。',
  '# Page 6\nReferences\n1. John Smith et al. Example reference\n2. John Smith. Second reference',
  '# Page 8\nAppendix A\nExtra data.',
].join('\n'));
test('inferred navigation retains adjacent and Chinese subsections, gaps and valid appendix headings', () => {
  const entries = inferPdfSections(index);
  assert.deepEqual(entries.map(s => [s.page, s.depth, s.title]), [
    [1, 0, 'Abstract'], [1, 0, '1 Introduction'], [3, 0, '2 Method'], [3, 1, '2.1 Local context'],
    [5, 0, '3 实验结果'], [5, 1, '3.1消融实验'], [6, 0, 'References'], [8, 0, 'Appendix A'],
  ]);
  const page = index.pages.get(3)!.text;
  assert.equal(activeSection(entries, 3, page, 'The score')?.title, '2.1 Local context');
  assert.equal(activeSection(entries, 3, page, 'Short start')?.title, '2 Method');
  assert.equal(activeSection(entries, 4)?.title, '2.1 Local context');
  assert.equal(activeSection(entries, 8)?.title, 'Appendix A');
});

test('outline, mark and bookmark search supports words, compact Chinese and physical pages', () => {
  assert.equal(matchesNavigation('p. 3', 3, 'Introduction'), true);
  assert.equal(matchesNavigation('第3页', 13, '3'), false);
  assert.equal(matchesNavigation('消融', 5, '3.1 消 融实验'), true);
  assert.equal(matchesNavigation('2.1 CONTEXT', 3, '2.1 Local context'), true);
  assert.equal(matchesNavigation('context prior', 3, '2.1 Local context'), false);
});

test('bookmarks remain document specific, restore position by ratio and omit stale or malformed fields', () => {
  assert.notEqual(bookmarkKey('pdf:one'), bookmarkKey('pdf:two'));
  assert.deepEqual(parseBookmarks('{bad'), []);
  assert.deepEqual(parseBookmarks('{}'), []);
  const items = parseBookmarks(JSON.stringify([
    null, {}, { page: 0 }, { page: 1.5 }, { page: 3, label: '  公式  ', ratio: .4, text: 'hidden' },
    { page: 2, ratio: -1 }, { page: 3, label: 'duplicate' }, { page: '3' },
  ]));
  assert.deepEqual(items, [{ page: 2 }, { page: 3, label: '公式', ratio: .4 }]);
  const outline = inferPdfSections(index);
  assert.equal(bookmarkTitle(items[1], outline, index), '公式');
  assert.equal(bookmarkTitle({ page: 3, ratio: .8 }, outline, index), '2.1 Local context');
});
