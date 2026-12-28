import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPdfIdentifiers, pdfPublication, attachmentTitleDiffers } from '../src/utils/pdfIdentifiers.ts';

test('front matter keeps labelled DOI lines, URLs and balanced suffixes even after 32 lines', () => {
  for (const line of [
    'DOI：10.1234/Answer(A).',
    'Digital Object Identifier 10.1234/ANSWER(A)',
    'https://doi.org/10.1234/answer(A)?download=1',
    '(10.1234/Answer(A)).',
    'doi: https://dx.doi.org/10.1234%2Fanswer(A)',
  ]) {
    assert.equal(extractPdfIdentifiers([...Array(48).fill('body'), line]).doi, '10.1234/answer(a)', line);
  }
  assert.equal(extractPdfIdentifiers(['DOI: 10.2345/', 'test.456']).doi, '10.2345/test.456');
  assert.equal(extractPdfIdentifiers(['https://doi.org/', '10.2345/test.456']).doi, '10.2345/test.456');
});

test('a citation, a dataset, an external URL or a footnote never becomes the article DOI', () => {
  for (const lines of [
    ['[4] R. Patel, 2021. doi:10.1234/oops'],
    ['We use the data from https://doi.org/10.1234/oops.'],
    ['Supplementary data: DOI: 10.1234/oops'],
    ['1. Doe, J. See also 10.1234/oops.'],
    ['References', 'DOI:10.1234/oops'],
    ['6. 参考文献', 'https://doi.org/10.1234/oops'],
    ['https://other.example/10.1234/oops'],
    ['Previous work [2]', 'References', 'arXiv:2501.00001'],
  ]) assert.deepEqual(extractPdfIdentifiers(lines), {doi:null,url:null}, lines.join(' / '));
});

test('repeated IDs agree, conflicting candidates abstain, and XMP is read without text', () => {
  const doi = '10.2345/abc';
  assert.equal(extractPdfIdentifiers([], ['doi: 10.2345/ABC']).doi, doi);
  assert.equal(extractPdfIdentifiers(['https://doi.org/' + doi], [doi,doi]).doi, doi);
  assert.equal(extractPdfIdentifiers(['DOI:10.2222/other'], [doi]).doi, null);
  assert.equal(extractPdfIdentifiers(['DOI:10.2222/other DOI:10.1234/third']).doi, null);
  assert.equal(extractPdfIdentifiers(['DOI:10.2345/abc', 'Bibliography', 'DOI:10.8888/ref']).doi, doi);
});

test('an arXiv header supplies a verification URL, never a fabricated DOI', () => {
  assert.deepEqual(extractPdfIdentifiers(['arXiv:2501.00001v3 [cs.IR]  16 Jan 2025']), {
    doi:null, url:'https://arxiv.org/abs/2501.00001',
  });
  assert.equal(extractPdfIdentifiers(['Related work arXiv:2501.00001v3']).url, null);
  assert.equal(extractPdfIdentifiers(['arXiv:2501.00001','arXiv:2501.00002']).url, null);
  assert.equal(extractPdfIdentifiers(['DOI:10.2345/abc','arXiv:2501.00001']).url, null);
});

test('use structured journal names or clear venue subjects instead of arbitrary PDF subjects', () => {
  assert.equal(pdfPublication('Journal of Studies','Subject'), 'Journal of Studies');
  assert.equal(pdfPublication('', 'International Conference on Learning Representations'), 'International Conference on Learning Representations');
  assert.equal(pdfPublication('', 'IEEE Transactions on Software Engineering'), 'IEEE Transactions on Software Engineering');
  for (const value of ['This work introduces a new technique.', 'Abstract: a conference on learning',
    '10.1234/xyz', 'Computer Science', 'Software and its engineering; Methods', 'arXiv:2501.00001']) {
    assert.equal(pdfPublication('',value),null);
  }
});

test('ACL Anthology links are catalog hints only, never unregistered DOIs or reference identifiers',()=>{
  const url = 'https://aclanthology.org/2026.acl-long.164/';
  assert.deepEqual(extractPdfIdentifiers([url]),{doi:null,url});
  assert.deepEqual(extractPdfIdentifiers([url,'https://aclanthology.org/2026.acl-short.4/']),{doi:null,url:null});
  assert.deepEqual(extractPdfIdentifiers(['DOI: 10.1000/unrelated',url]),{doi:'10.1000/unrelated',url:null});
  assert.deepEqual(extractPdfIdentifiers(['References',url]),{doi:null,url:null});
});

test('attachment preview compares titles without treating a file name as evidence', () => {
  assert.equal(attachmentTitleDiffers('词语 1', '词语 １。', 'demo.pdf'), false);
  assert.equal(attachmentTitleDiffers('Word-level Retrieval', 'word level retrieval', 'sample.pdf'), false);
  assert.equal(attachmentTitleDiffers('Word-level Retrieval', 'Some Result', 'Some_Result.PDF'), false);
  assert.equal(attachmentTitleDiffers('Word-level Retrieval', null, 'Other.pdf'), false);
  assert.equal(attachmentTitleDiffers('Context-aware Retrieval', 'Word-level retrieval', 'demo.pdf'), true);
});
