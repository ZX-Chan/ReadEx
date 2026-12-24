import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findDuplicatePaperMatch,
  groupDuplicatePapers,
  normalizeDuplicateDoi,
} from '../src/utils/paperDuplicates.ts';
import type { LiteraturePaper } from '../src/types/library';

function makePaper(id: string, overrides: Partial<LiteraturePaper> = {}): LiteraturePaper {
  return {
    id,
    title: 'EmbedAgent: Benchmarking Large Language Models in Embedded Systems',
    translatedTitle: null,
    authors: [],
    year: '2026',
    publication: null,
    doi: null,
    url: null,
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

test('normalizeDuplicateDoi strips URL prefixes and lowercases', () => {
  assert.equal(normalizeDuplicateDoi('https://doi.org/10.1145/3744916.3787788'), '10.1145/3744916.3787788');
  assert.equal(normalizeDuplicateDoi('DOI: 10.1145/3744916.3787788'), '10.1145/3744916.3787788');
});

test('groupDuplicatePapers merges by DOI and case-insensitive title and puts richest copy first', () => {
  const papers = [
    makePaper('old', { doi: '10.1145/3744916.3787788', updatedAt: 100 }),
    makePaper('best', {
      doi: 'https://doi.org/10.1145/3744916.3787788',
      publication: 'ICSE 2026',
      aiSummary: 'summary',
      isFavorite: true,
      updatedAt: 200,
    }),
    makePaper('title-dup', { title: 'EMBEDAGENT: BENCHMARKING LARGE LANGUAGE MODELS IN EMBEDDED SYSTEMS' }),
    makePaper('unique', { title: 'Completely Different Paper About Compilers' }),
  ];

  const groups = groupDuplicatePapers(papers);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].length, 3);
  assert.equal(groups[0][0].id, 'best');
});

test('findDuplicatePaperMatch detects DOI or normalized title match', () => {
  const existing = [makePaper('p1', { doi: '10.1145/1234', title: 'VideoAgent: Personalized Synthesis' })];
  assert.equal(findDuplicatePaperMatch({ doi: 'https://doi.org/10.1145/1234' }, existing)?.id, 'p1');
  assert.equal(findDuplicatePaperMatch({ title: 'VIDEOAGENT: PERSONALIZED SYNTHESIS' }, existing)?.id, 'p1');
  assert.equal(findDuplicatePaperMatch({ title: 'Short' }, existing), null);
});
