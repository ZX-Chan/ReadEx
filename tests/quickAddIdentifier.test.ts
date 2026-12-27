import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuickAddIdentifier } from '../src/utils/quickAddIdentifier.ts';

test('parseQuickAddIdentifier handles arXiv URLs, PDF links, prefixes, and bare IDs', () => {
  assert.deepEqual(parseQuickAddIdentifier('https://arxiv.org/abs/2501.12345v2'), {
    kind: 'arxiv',
    id: '2501.12345',
    pdfUrl: 'https://arxiv.org/pdf/2501.12345.pdf',
    absUrl: 'https://arxiv.org/abs/2501.12345',
  });
  assert.equal(parseQuickAddIdentifier('https://arxiv.org/pdf/2409.00012.pdf')?.id, '2409.00012');
  assert.equal(parseQuickAddIdentifier('arXiv:2305.10403')?.kind, 'arxiv');
  assert.equal(parseQuickAddIdentifier('2305.10403v1')?.id, '2305.10403');
});

test('parseQuickAddIdentifier handles DOI links, prefixes, and bare DOIs', () => {
  assert.deepEqual(parseQuickAddIdentifier('https://doi.org/10.1145/3744916.3787788.'), {
    kind: 'doi',
    id: '10.1145/3744916.3787788',
    doiUrl: 'https://doi.org/10.1145/3744916.3787788',
  });
  assert.equal(parseQuickAddIdentifier('DOI: 10.1109/ICSE55347.2025.00138')?.id, '10.1109/ICSE55347.2025.00138');
  assert.equal(parseQuickAddIdentifier('10.52202/085713-0530')?.kind, 'doi');
  assert.equal(parseQuickAddIdentifier('just some random text'), null);
});

test('quick add uses the same URL and suffix rules as the main process',()=>{
  assert.equal(parseQuickAddIdentifier('https://doi.org/10.1000/Name(A)?download=1#p2')?.id,'10.1000/Name(A)');
  assert.deepEqual(parseQuickAddIdentifier('https://aclanthology.org/2026.acl-long.164.pdf'),{
    kind:'anthology',id:'2026.acl-long.164',
  });
  for(const raw of ['https://aclanthology.org/2026.acl-long.0/','https://aclanthology.org.example/2026.acl-long.164/',
    'https://other.example/10.1000/abc','https://notarxiv.org/abs/2501.12345','https://aclanthology.org/volumes/2025.acl-short/']) {
    assert.equal(parseQuickAddIdentifier(raw),null,raw);
  }
});
