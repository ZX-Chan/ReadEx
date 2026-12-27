import test from 'node:test';
import assert from 'node:assert/strict';

import {
  importLookupRequest,
  sameImportIdentity,
  mergeLocalPdfMetadataIntoDraft,
  mergeRemoteMetadataIntoDraft,
  titleFromPdfPath,
} from '../src/features/literature/importMetadata.ts';
import type { ImportDraftItem } from '../src/features/literature/importTypes.ts';
import type {
  LocalPdfMetadataPreview,
  MetadataLookupResult,
} from '../src/types/metadata.ts';

function createDraft(overrides: Partial<ImportDraftItem> = {}): ImportDraftItem {
  return {
    path: 'D:/papers/uav-review.pdf',
    title: titleFromPdfPath('D:/papers/uav-review.pdf'),
    authors: '',
    year: '',
    publication: '',
    doi: '',
    categoryId: '',
    ...overrides,
  };
}

test('mergeLocalPdfMetadataIntoDraft replaces filename title and fills empty fields', () => {
  const draft = createDraft();
  const preview: LocalPdfMetadataPreview = {
    title: 'A Review of Task Allocation Methods for UAVs',
    authors: ['George Marios Skaltsis', 'Hyo-Sang Shin'],
    year: '2023',
    publication: 'Journal of Intelligent & Robotic Systems',
    doi: '10.1007/s10846-023-01898-8',
    firstPageText: null,
  };

  const merged = mergeLocalPdfMetadataIntoDraft(draft, preview);

  assert.equal(merged.title, preview.title);
  assert.equal(merged.authors, 'George Marios Skaltsis, Hyo-Sang Shin');
  assert.equal(merged.year, '2023');
  assert.equal(merged.publication, 'Journal of Intelligent & Robotic Systems');
  assert.equal(merged.doi, '10.1007/s10846-023-01898-8');
});

test('mergeRemoteMetadataIntoDraft keeps a locally extracted title and only fills missing fields', () => {
  const draft = createDraft({
    title: 'ChatGLM驱动的医学知识问答研究',
  });
  const remote: MetadataLookupResult = {
    source: 'crossref',
    title: 'A Fast Learning Algorithm for Deep Belief Nets',
    authors: ['Geoffrey Hinton'],
    year: '2006',
    publication: 'Neural Computation',
    doi: '10.1162/neco.2006.18.7.1527',
    url: 'https://doi.org/10.1162/neco.2006.18.7.1527',
    abstractText: null,
  };

  const merged = mergeRemoteMetadataIntoDraft(draft, remote);

  assert.equal(merged.title, 'ChatGLM驱动的医学知识问答研究');
  assert.equal(merged.authors, 'Geoffrey Hinton');
  assert.equal(merged.year, '2006');
  assert.equal(merged.publication, 'Neural Computation');
  assert.equal(merged.doi, '10.1162/neco.2006.18.7.1527');
});

test('mergeRemoteMetadataIntoDraft can replace a filename-derived title', () => {
  const draft = createDraft();
  const remote: MetadataLookupResult = {
    source: 'crossref',
    title: 'A Review of Task Allocation Methods for UAVs',
    authors: [],
    year: null,
    publication: null,
    doi: null,
    url: null,
    abstractText: null,
  };

  const merged = mergeRemoteMetadataIntoDraft(draft, remote);

  assert.equal(merged.title, 'A Review of Task Allocation Methods for UAVs');
});

test('imports use an arXiv URL for verification and never synthesize an identifier', () => {
  const draft = mergeLocalPdfMetadataIntoDraft(createDraft(),{
    title:null,authors:[],year:null,publication:null,doi:null,firstPageText:null,
    url:'https://arxiv.org/abs/2501.12345',
  });
  const lookup = importLookupRequest(draft);
  assert.equal(lookup.url,draft.url);
  assert.equal(lookup.title,null);
  assert.equal(lookup.doi,null);
  assert.ok(!JSON.stringify(lookup).includes('uav-review'));
  const corrected = {...draft,title:'A Study of Paper Search in Digital Libraries'};
  assert.equal(importLookupRequest(corrected).title,corrected.title);
  assert.ok(!sameImportIdentity(draft, corrected));
  assert.ok(!sameImportIdentity(draft, {...draft,doi:'10.1234/manual'}));
  assert.ok(sameImportIdentity(draft, {...draft,categoryId:'favorite'}));
});

test('upgrading a verified preprint keeps the formal venue and DOI together', () => {
  const draft=createDraft({title:'A Study of Paper Search in Digital Libraries',year:'2024',
    doi:'10.48550/arxiv.2405.00001',url:'https://arxiv.org/abs/2405.00001',publication:'arXiv'});
  const remote:MetadataLookupResult={kind:'published',title:draft.title,authors:['Casey Blake'],year:'2025',
    publication:'Example Symposium',doi:'10.1234/record',url:'https://doi.org/10.1234/record',
    abstractText:null,source:'crossref'};
  const result=mergeRemoteMetadataIntoDraft(draft,remote);
  assert.equal(result.publication,remote.publication);
  assert.equal(result.year,remote.year);
  assert.equal(result.doi,remote.doi);
  assert.equal(result.url,remote.url);
  const custom={...draft,url:'https://example.org/custom'};
  assert.equal(mergeRemoteMetadataIntoDraft(custom,remote).url,custom.url);
  assert.equal(mergeRemoteMetadataIntoDraft(draft,{...remote,reviewReason:'venue'}),draft);
  const formal={...draft,doi:'10.1234/other'};
  assert.equal(mergeRemoteMetadataIntoDraft(formal,remote),formal);
});

test('imports expand a verified legacy venue and keep explicitly chosen titles', () => {
  const draft=createDraft({title:'How to Find a Paper in a Library',publication:'FSE',doi:'10.1145/1234567'});
  const remote:MetadataLookupResult={kind:'published',title:'Unwanted new title',authors:[],year:'2025',
    publication:'ACM International Conference on the Foundations of Software Engineering (FSE)',
    doi:draft.doi,url:null,abstractText:null,source:'crossref',match:{doi:true,arxiv:false,title:'exact',author:null,year:true}};
  const result=mergeRemoteMetadataIntoDraft(draft,remote);
  assert.equal(result.publication,remote.publication);
  assert.equal(result.title,draft.title);
});
