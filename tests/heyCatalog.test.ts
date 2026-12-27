import test from 'node:test';
import assert from 'node:assert/strict';
import { createHeyCatalog, heyPdfExcerpt, CATALOG_TOKENS } from '../src/features/literature/heyCatalog.ts';
import { estimateTextTokens } from '../src/features/reader/buddyIndex.ts';

test('Hey searches a large library locally, including old items, then sends a bounded shortlist', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    id: 'id-' + i, text: 'Study ' + i + ' | ' + 'This research studies datasets. '.repeat(8),
  }));
  rows[4999].text = 'Retrieval with a position prior | ablation analysis';
  const select = createHeyCatalog(rows);
  const result = select('找用位置先验做检索的消融实验', [{ paperId: 'id-4400', snippet: 'additional evidence' }], ['id-3042']);
  assert.match(result.text, /^id-4999 \| Retrieval/);
  assert.match(result.text, /additional evidence/);
  assert.ok(result.validIds.has('id-3042'));
  assert.ok(!result.validIds.has('id-4103'));
  assert.equal(result.total, 5000);
  assert.ok(result.validIds.size <= 24);
  assert.ok(estimateTextTokens(result.text) <= CATALOG_TOKENS);
  assert.ok(estimateTextTokens(select('datasets').text) <= CATALOG_TOKENS);
  assert.ok(select('no_matching_text').validIds.size > 0);
});

test('Hey keeps small collections, accepts only known IDs, and limits individual field lengths', () => {
  const result = createHeyCatalog([{id:'one',text:'文献'.repeat(5000)}, {id:'two',text:'A short title'}])(
    'not in collection', [{paperId:'invented',snippet:'false result'}], ['unknown']);
  assert.deepEqual([...result.validIds].sort(), ['one','two']);
  assert.ok(!result.text.includes('invented'));
  assert.ok(estimateTextTokens(result.text) < 300);
  assert.equal(createHeyCatalog([])('anything').validIds.size, 0);
});

test('instant matches include partial titles and translated clues but never unrelated recent items', () => {
  const select = createHeyCatalog([
    { id: '1', text: 'A study on penguins' },
    { id: '2', text: 'Recent work on passage retrieval' },
    { id: '3', text: 'Retrieving images with a position prior' },
    { id: '4', text: 'Retrieval experiments on medical datasets' },
  ]);
  assert.deepEqual(select.quickMatch('pEngui'), ['1']);
  assert.deepEqual(select.quickMatch('位置先验'), ['3']);
  assert.deepEqual(select.quickMatch('retr'), ['2', '3', '4']);
  assert.deepEqual(select.quickMatch('unrelatedxyz'), []);
  assert.deepEqual(select.quickMatch('  '), []);
});

test('a title hit wins over newer abstract-only mentions', () => {
  const select = createHeyCatalog([
    ...[1,2,3].map(n => ({id:String(n), text:'Another paper | abs:retrieval'})),
    {id:'4', text:'Passage retrieval | by:A. Author'},
  ]);
  assert.deepEqual(select.quickMatch('retrieval'), ['4','1','2']);
});

test('Hey uses bounded, relevant evidence instead of the first pages of a PDF', () => {
  const doc = '# Page 1\nIntroduction\n' + 'Background information. '.repeat(350) +
    '\n# Page 84\nAblation study\nRemoving position information lowers recall to 69 percent.';
  const result = heyPdfExcerpt(doc, '消融实验召回率如何？');
  assert.match(result, /p\.84/);
  assert.match(result, /69 percent/);
  assert.ok(estimateTextTokens(result) <= 420);
});
