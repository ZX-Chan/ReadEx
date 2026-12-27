import test from 'node:test';
import assert from 'node:assert/strict';
import type {LiteraturePaper} from '../src/types/library.ts';
import type {MetadataLookupResult} from '../src/types/metadata.ts';
import {metadataRows, reviewPatch, preprintDoi} from '../src/features/literature/metadataReview.ts';

const paper = {id:'p1',title:'A Case Study',authors:[{name:'E. Young'}],updatedAt:12, publication:'ICCA', year:'2025'} as LiteraturePaper;
const match: MetadataLookupResult = {
  title:'A Case Study', year:'2025', authors:['Elise Young'], publication:'arXiv', doi:'10.48550/arxiv.2501.00001',
  url:'https://arxiv.org/abs/2501.00001', source:'datacite', abstractText:null, kind:'preprint', reviewReason:'venue',
};

test('metadata review shows only changed fields and requires deliberate choices on conflict', () => {
  const rows = metadataRows(paper,match);
  assert.deepEqual(rows.map((row) => row.key),['publication','doi','authors','url']);
  assert.ok(rows.every((row) => !row.suggested));
  assert.deepEqual(reviewPatch(paper,match,new Set(['publication','doi'])),
    {paperId:'p1',expectedUpdatedAt:12,publication:'arXiv',doi:match.doi});
  assert.ok(preprintDoi(match.doi));
  assert.ok(!preprintDoi('10.1234/article'));
});

test('ordinary suggestions preserve existing authors and venue, confirmed preprint upgrade includes journal and year', () => {
  const published: MetadataLookupResult = {...match,publication:'Example Journal', doi:'10.1234/article',year:'2026',kind:'published', reviewReason:undefined};
  assert.deepEqual(metadataRows(paper,published).filter(r=>r.suggested).map(r=>r.key),['doi','url']);
  const preprint = {...paper,doi:match.doi,publication:'arXiv',url:match.url};
  const updated = {...published,url:'https://doi.org/10.1234/article'};
  assert.deepEqual(metadataRows(preprint,updated).filter(r=>r.suggested).map(r=>r.key),['publication','doi','year','url']);
});
