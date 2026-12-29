import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { planBuddyTurn, type BuddyTurn } from '../src/features/reader/buddyContext.ts';
import { extractPdfReferenceEntry, resolveLocalReference } from '../src/features/reader/readerBuddyTools.ts';
import type { LiteraturePaper } from '../src/types/library.ts';
import { inlineAcronyms } from '../src/features/reader/paperAcronyms.ts';

const short = {
  id: 'wrong', title: 'Evaluating Language Models for Automated Test Generation',
  year: 2024, doi: '10.1234/alpha',
} as LiteraturePaper;
const right = { ...short, id: 'right', title: short.title + ' in Java', year: 2025, doi: '10.1234/beta' };
const entry = extractPdfReferenceEntry(
  'Text\nReferences\n[12] A. Author and B. Author. ' + right.title + '. Example Conf. 2025. https://doi.org/10.1234/BETA.',
  '12',
)!;

test('a full DOI beats title prefixes and is independent of list order', () => {
  for (const rows of [[short, right], [right, short]]) {
    assert.equal(resolveLocalReference(entry, rows).paper?.id, 'right');
  }
  assert.equal(resolveLocalReference(entry, [short]).paper, null);
  assert.equal(resolveLocalReference(entry, [{ ...right, doi: '10.1234/beta2' }]).candidates.length, 0);
  const duplicate = resolveLocalReference(entry, [right, { ...right, id: 'duplicate' }]);
  assert.equal(duplicate.paper, null);
  assert.deepEqual(duplicate.candidates.map(row => row.id), ['duplicate', 'right']);
  const mixed = resolveLocalReference({ ...entry, rawText: entry.rawText + ' doi:10.1234/alpha' }, [right, short]);
  assert.equal(mixed.conflictingIds, true);
  assert.equal(mixed.paper, null);
});

test('without a DOI prefer the exact title, never a tie or a prefix alone', () => {
  const ref = { ...entry, rawText: right.title };
  assert.equal(resolveLocalReference(ref, [short, right]).paper?.id, 'right');
  assert.equal(resolveLocalReference(ref, [short]).paper, null);
  assert.equal(resolveLocalReference(ref, [right, { ...right, id: 'other' }]).paper, null);
  assert.equal(resolveLocalReference(ref, [{ ...right, year: 2024 }]).paper, null);
  const differentAuthor = { ...right, authors: [{ name: 'John Doe' }] } as LiteraturePaper;
  assert.equal(resolveLocalReference({ ...ref, rawText: 'J. Chen. ' + right.title }, [differentAuthor]).paper, null);
});

const index = buildBuddyIndex('# Page 3\nMethods\nA project split.\n\n# Page 8\nResults\nThe current experiment shows mixed results.');
const prior = planBuddyTurn({ index, position: { page: 3 }, question: '方法是什么？', history: [], attachments: [], scope: 'auto' });
const ask = (question: string, extra: Partial<BuddyTurn> = {}) => planBuddyTurn({
  index, position: { page: 8 }, question, scope: 'auto', attachments: [],
  history: [
    { role: 'user', id: 'u', createdAt: 1, content: '方法是什么？' },
    { role: 'assistant', id: 'a', createdAt: 2, content: 'A',
      qaContext: { origin: 'pdf-text', retrievalState: 'disabled', reading: prior.reading } },
  ],
  ...extra,
});

test('a follow-up can switch between the current page and the last turn', () => {
  assert.equal(ask('为什么这几行差这么多？').reading.page, 8);
  assert.equal(ask('Why do these rows differ?').reading.page, 8);
  assert.equal(ask('为什么刚才的结果不同？').reading.page, 3);
  assert.equal(ask('为什么这几行差这么多？', { focusChoice: 'previous' }).reading.page, 3);
  assert.equal(ask('那为什么？', { focusChoice: 'viewport' }).reading.page, 8);
  assert.equal(ask('为什么这几行？').alternateFocus?.page, 3);
  assert.equal(ask('为什么第 8 页？', { focusChoice: 'previous' }).reading.page, 8);
  assert.equal(ask('为什么这里？', { focusChoice: 'viewport', pinned: { page: 3 } }).reading.page, 3);
  assert.equal(ask('为什么这里？', { scope: 'page' }).alternateFocus, undefined);
});

test('inline abbreviations come from the body and preserve distinct meanings', () => {
  const source = buildBuddyIndex([
    '# Page 1\nWe use Mean Reciprocal Rank (MRR). We use Continuous Integration (CI).',
    '# Page 2\nWe report the Confidence Interval (CI).',
    '# Page 3\nReferences\n[8] Graphics Processing Unit (GPU). 2024.',
    '# Page 4\nAppendix A\nMean Average Precision (MAP).',
  ].join('\n\n'));
  assert.equal(inlineAcronyms(source, 'MRR')[0]?.long, 'Mean Reciprocal Rank');
  assert.equal(inlineAcronyms(source, 'CI').length, 2);
  assert.equal(inlineAcronyms(source, 'MAP')[0]?.page, 4);
  for (const text of ['ci', 'GPU', 'MRR and CI', '']) assert.deepEqual(inlineAcronyms(source, text), []);
});
