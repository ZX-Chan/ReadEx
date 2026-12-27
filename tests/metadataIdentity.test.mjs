import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  normalizeDoi, extractArxivId, chooseMetadata, planMetadataUpdate, normalizeTitleForMatching,
} = require('../electron/backend/metadataIdentity.cjs');

const query = {
  title: 'Language Models for Code Optimization: Survey, Challenges and Future Directions',
  authors: [{ name: 'Gong, Jingzhi' }], year: '2025',
};
const preprint = {
  title: query.title, authors: ['Jingzhi Gong'], doi: '10.48550/arXiv.2501.01277',
  publication: 'arXiv', year: '2025', source: 'datacite', url: 'https://arxiv.org/abs/2501.01277',
};
const animal = {
  title: 'Large Language Models in Animal Healthcare: Survey, Challenges, and Future Directions',
  authors: ['Ruparel'], publication: '2025 International Conference on Computer and Applications (ICCA)',
  year: '2025', source: 'crossref', doi: '10.1109/icca66035.2025.11431034',
};
const synthetic = {
  title: 'Measuring the Effect of Context on Passage Retrieval', authors: ['A. Martín'],
  year: '2025', source: 'crossref', doi: '10.1234/example', publication: 'Example Symposium',
};

test('DOIs retain balanced suffixes, lose URL tracking and reject non-identifiers', () => {
  assert.equal(normalizeDoi('DOI: 10.1234/Ab(c).'), '10.1234/ab(c)');
  assert.equal(normalizeDoi(' https://dx.doi.org/10.1234%2FAb(c)?source=pdf#x '), '10.1234/ab(c)');
  assert.equal(normalizeDoi('(10.1234/Ab(c)).'), '10.1234/ab(c)');
  for (const id of ['https://example.org/10.1234/test', 'arXiv:2501.01277', 'Title', '10.1234/a b']) {
    assert.equal(normalizeDoi(id), '');
  }
  assert.equal(extractArxivId('10.48550/arXiv.2501.01277'), '2501.01277');
  assert.equal(extractArxivId('', 'https://arxiv.org/pdf/cs.LG/0301001v2.pdf'), 'cs.LG/0301001');
});

test('the Animal Healthcare ICCA record never supplies the Code Optimization paper with a venue or DOI', () => {
  assert.equal(chooseMetadata(query, [animal]), null);
  const hit = chooseMetadata(query, [animal, preprint]);
  assert.equal(hit.publication, 'arXiv');
  assert.equal(hit.kind, 'preprint');
  assert.equal(hit.doi, '10.48550/arxiv.2501.01277');
  assert.equal(hit.source, 'datacite');
  assert.equal(hit.match.author, true);
  assert.ok(!hit.reviewReason);
  const existing = { ...query, publication: animal.publication };
  const review = chooseMetadata(existing, [animal, preprint]);
  assert.equal(review.reviewReason, 'venue');
  assert.deepEqual(planMetadataUpdate(existing, review), {});
});

test('author corroboration handles accents, initials, East Asian names and DBLP suffixes, not just a shared surname', () => {
  const find = (local, incoming) => chooseMetadata({title: synthetic.title, authors: [local]}, [{...synthetic, authors: [incoming]}]);
  for (const [a,b] of [['Martín, Alexandra', 'A. Martin'], ['Alexandra Martín', 'Alexandra Martin 0001'], ['张三','张三']]) {
    assert.equal(find(a,b).match.author, true);
  }
  for (const [a,b] of [['Alexandra Wang', 'Bao Wang'], ['张三', '李四'], ['Alexandra Wang', 'Ann Wang']]) {
    assert.equal(find(a,b), null);
  }
});

test('same words, different numbers, negation, content and year cannot silently cross-match', () => {
  const lookup = (title, year = 2025) => chooseMetadata({title, authors: ['Alexandra Martin'], year}, [synthetic]);
  assert.equal(normalizeTitleForMatching('R&amp;D: naïve—Bayes'), normalizeTitleForMatching('R & D naive Bayes'));
  assert.notEqual(normalizeTitleForMatching('C++'), normalizeTitleForMatching('C#'));
  for (const title of [synthetic.title + ' 2', synthetic.title.replace('Context', 'No Context'), synthetic.title.replace('Context', 'Privacy'), synthetic.title.replace('Passage Retrieval', 'Retrieval Passage')]) {
    assert.ok(lookup(title) == null || lookup(title).reviewReason);
  }
  assert.equal(lookup(synthetic.title, '2016'), null);
  assert.ok(!lookup(synthetic.title.replace('Context', 'CONTEXT:')).reviewReason);
  assert.equal(chooseMetadata({title:'Introduction'}, [{...synthetic, title:'Introduction'}]).reviewReason, 'weak');
});

test('existing identifier wins only when consistent, competing DOIs require review, and no fields cross records', () => {
  const byTitle = { title: synthetic.title, authors: synthetic.authors, year: 2025 };
  const other = { ...synthetic, doi: '10.1234/other', abstractText: 'Another version', source: 'openalex' };
  const exact = chooseMetadata({ ...byTitle, doi: synthetic.doi }, [other, synthetic]);
  assert.equal(exact.doi, synthetic.doi);
  assert.equal(exact.abstractText, null);
  assert.ok(!exact.reviewReason);
  const tie = chooseMetadata(byTitle, [synthetic, other]);
  assert.equal(tie.reviewReason, 'multiple');
  assert.equal(tie.alternatives[0].doi, other.doi);
  assert.deepEqual(planMetadataUpdate(byTitle, tie), {});
  const wrong = { ...byTitle, doi: animal.doi, url: 'https://example.org/user-link' };
  const corrected = chooseMetadata(wrong, [animal, synthetic]);
  assert.equal(corrected.reviewReason, 'doi');
  assert.deepEqual(planMetadataUpdate(wrong, corrected), {});
  const combined = chooseMetadata(byTitle, [synthetic, { ...other, doi: synthetic.doi }]);
  assert.equal(combined.abstractText, other.abstractText);
  assert.equal(combined.source, 'crossref+openalex');
});

test('a verified publication can upgrade an arXiv entry while preserving user fields and a custom link', () => {
  const paper = { ...synthetic, publication: 'arXiv', doi: preprint.doi, year: '2024',
    url: 'https://example.org/my-notes', abstractText:'Annotated by me', authors: [{name:'Alexandra Martin'}] };
  const peer = { ...synthetic, abstractText: 'abstract' };
  const win = chooseMetadata(paper, [peer, { ...preprint, title: paper.title, authors: peer.authors }]);
  assert.equal(win.kind, 'published');
  assert.equal(win.doi, peer.doi);
  assert.deepEqual(planMetadataUpdate(paper, win), {publication: peer.publication, doi: peer.doi, year:'2025'});
  assert.deepEqual(planMetadataUpdate({...paper, publication:'User venue',doi:peer.doi}, win), {});
  const initial = { ...paper, doi:'', publication:'', year:'2025', url:'' };
  const patch = planMetadataUpdate(initial, win);
  assert.equal(patch.doi, peer.doi);
  assert.equal(patch.publication, peer.publication);
  assert.equal(patch.url, 'https://doi.org/10.1234/example');
  assert.ok(!patch.authors && !patch.abstractText);
});
