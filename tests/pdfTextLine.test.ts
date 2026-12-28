import test from 'node:test';
import assert from 'node:assert/strict';
import { joinPdfLine } from '../src/utils/pdfTextLine.ts';
import { extractPdfIdentifiers } from '../src/utils/pdfIdentifiers.ts';

function run(text: string, x: number, width: number) {
  return { text, x, width, height: 12.75 };
}

test('the first-page DOI survives a real three-run ligature split in PDF.js', () => {
  const line = joinPdfLine([
    run('DOI: 10.5555/', 86.250, 82.349),
    run('fi', 168.580, 8.568),
    run('rst-page.73', 177.148, 67.819),
  ]);
  assert.equal(line, 'DOI: 10.5555/first-page.73');
  assert.equal(extractPdfIdentifiers([line]).doi, '10.5555/first-page.73');
});

test('PDF line reconstruction preserves visible spaces, columns and unknown geometry', () => {
  assert.equal(joinPdfLine([run('Effi', 3, 22), run('cient', 25, 16), run('retrieval', 44, 42)]), 'Efficient retrieval');
  assert.equal(joinPdfLine([run('word ', 0, 21), run('boundary', 21, 40)]), 'word boundary');
  assert.equal(joinPdfLine([run('left', 0, 15), run('right', 230, 25)]), 'left right');
  assert.equal(joinPdfLine([run('two', 0, 0), run('words', 0, 0)]), 'two words');
  assert.equal(joinPdfLine([run('正', 1, 12), run('文', 13, 12)]), '正文');
  assert.equal(joinPdfLine([run('DOI: 10.1234/a', 0, 87), run('next', 91, 20)]), 'DOI: 10.1234/a next');
});
