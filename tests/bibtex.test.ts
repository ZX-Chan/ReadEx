import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBibtexFileContent, formatBibtexCitation, sanitizeBibFilename } from '../src/utils/bibtex.ts';
import type { LiteraturePaper } from '../src/types/library';

function makePaper(overrides: Partial<LiteraturePaper> = {}): LiteraturePaper {
  return {
    id: 'p1',
    title: 'Towards Reliable Neural Search',
    translatedTitle: null,
    authors: [{ id: 'a1', name: 'Alice Smith' }],
    year: '2025',
    publication: 'Proceedings of the IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR)',
    doi: '10.1109/CVPR.2025.00123',
    url: 'https://openalex.org/W123456789',
    abstractText: null,
    keywords: [],
    tags: [],
    categoryIds: [],
    isFavorite: false,
    pdfPath: null,
    managedPdfPath: null,
    source: 'local',
    userNote: null,
    aiSummary: null,
    citation: null,
    readingProgress: 0,
    lastReadAt: null,
    importedAt: 0,
    updatedAt: 0,
    ...overrides,
  } as LiteraturePaper;
}

test('formatBibtexCitation generates @inproceedings for conference venues and filters OpenAlex URL', () => {
  const result = formatBibtexCitation(makePaper());
  assert.match(result, /^@inproceedings\{smith2025reliable,/);
  assert.match(result, /booktitle = \{Proceedings of the IEEE\/CVF/);
  assert.doesNotMatch(result, /openalex\.org/);
});

test('formatBibtexCitation generates @article for journals and @misc for arXiv', () => {
  const journal = formatBibtexCitation(makePaper({ publication: 'IEEE Transactions on Software Engineering' }));
  assert.match(journal, /^@article\{/);
  assert.match(journal, /journal = \{IEEE Transactions on Software Engineering\}/);

  const preprint = formatBibtexCitation(makePaper({ publication: 'arXiv:2501.00001' }));
  assert.match(preprint, /^@misc\{/);
  assert.match(preprint, /note = \{arXiv:2501\.00001\}/);
});

test('buildBibtexFileContent deduplicates colliding keys including existing citation entries', () => {
  const existing = '@article{smith2025reliable,\n  title = {A},\n}';
  const content = buildBibtexFileContent([
    makePaper({ id: 'p1', citation: existing }),
    makePaper({ id: 'p2', citation: null }),
  ]);
  assert.match(content, /@article\{smith2025reliable,/);
  assert.match(content, /@inproceedings\{smith2025reliableb,/);
});

test('sanitizeBibFilename strips invalid Windows filename chars', () => {
  assert.equal(sanitizeBibFilename('AI / Security: 2025*'), 'AI-Security-2025.bib');
});
