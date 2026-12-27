import assert from 'node:assert/strict';
import test from 'node:test';
import { lookupCcfRank } from '../src/utils/ccfRank.ts';
import { displayVenueName, formatVenueRanks, lookupVenueRankings } from '../src/utils/venueRankings.ts';
import { CCF_2026_DATA } from '../src/utils/ccf2026Data.ts';

const generic = 'Proceedings of the conference - Association for Computational Linguistics. Meeting';
const annual = 'Proceedings of the 64th Annual Meeting of the Association for Computational Linguistics';
const long = annual + ' (Volume 1: Long Papers)';
const short = annual + ' (Volume 2: Short Papers)';
const doi = '10.18653/v1/2026.acl-long.164';
const grades = (name: string, id?: string) => formatVenueRanks(lookupVenueRankings(name,{doi:id}));

test('the ACL Anthology volume disambiguates the OpenAlex source even when list rows share a name',()=>{
  for (const name of [generic, long, 'ACL', 'ACL 2026', 'ACL (Long Papers)', 'ACL 2026: Main Conference', '']) {
    const ranks = lookupVenueRankings(name, {doi});
    assert.equal(ranks.shortName, 'ACL', name);
    assert.equal(formatVenueRanks(ranks), 'CCF A · ICORE A*', name);
    assert.equal(ranks.proceedings?.track, 'long');
    assert.equal(ranks.proceedings?.anthologyId, '2026.acl-long.164');
    const other = lookupVenueRankings(name === long ? short : generic, {doi:'10.18653/v1/2026.acl-short.164'});
    assert.equal(other.reason, 'track');
    assert.equal(formatVenueRanks(other),'');
    assert.equal(displayVenueName(other.shortName,'zh-CN'),'ACL · 短文');
  }
  for (const name of [generic, long, 'ACL', 'Proceedings of ACL 2025','ACL 2025 (Long Papers)']) {
    assert.equal(lookupCcfRank(name)?.tier,'A',name);
  }
  assert.equal(lookupVenueRankings(generic,{url:'https://aclanthology.org/2025.acl-short.1.pdf'}).reason,'track');
  assert.equal(grades(generic,doi),'CCF A · ICORE A*');
});

test('Findings, short, demo, industry, student, workshop and other tracks never inherit a conference grade',()=>{
  for (const name of [short,'Findings of the Association for Computational Linguistics: ACL 2025',
    'ACL Findings', 'ACL 2025 Short', 'ACL (Short Papers)', 'ACL Workshop', 'ACL Industry Track',
    'ACL System Demonstrations', 'ACL 2026 (Technical Brief)', 'ACL (Summary)', 'EMNLP 2025 Findings',
    'Proceedings of the Student Research Workshop at ACL 2025','ICSE 2025 (Short Papers)']) {
    assert.equal(grades(name),'',name);
    assert.equal(lookupCcfRank(name),null,name);
  }
  for (const suffix of ['acl-short','acl-srw','acl-demo','acl-industry','acl-tutorials','findings-acl','acl-other']) {
    assert.equal(grades('ACL','10.18653/v1/2025.'+suffix+'.1'),'',suffix);
  }
  assert.equal(lookupVenueRankings('ACL',{doi:'10.18653/v1/2025.findings-acl.2'}).shortName,'Findings · ACL');
  assert.equal(lookupVenueRankings('EMNLP',{doi:'10.18653/v1/2025.findings-emnlp.4'}).shortName,'Findings · EMNLP');
  assert.equal(grades('EMNLP','10.18653/v1/2025.emnlp-main.907'),'CCF B · ICORE A*');
});

test('publisher names, journals, unrelated identifiers, preprints and conflicts do not silently become ACL A',()=>{
  for (const name of ['Association for Computational Linguistics','ACL Anthology','ACL Press','ACL Workshop on Other Topics']) {
    assert.equal(grades(name),'',name);
  }
  assert.equal(lookupCcfRank('Transactions of the Association for Computational Linguistics')?.tier,'B');
  assert.equal(lookupCcfRank('Computational Linguistics')?.kind,'j');
  assert.equal(grades('NAACL','10.18653/v1/2025.naacl-long.1'),'CCF B · ICORE A');
  for(const [name, id] of [[short,doi],[long,'10.18653/v1/2026.acl-short.1'],['EMNLP',doi]]) {
    assert.equal(lookupVenueRankings(name,{doi:id}).reason,'conflict',name);
    assert.equal(grades(name,id),'',name);
  }
  assert.equal(lookupVenueRankings('ACL',{doi,url:'https://aclanthology.org/2026.acl-short.164/'}).reason,'conflict');
  assert.equal(grades('arXiv',doi),'');
  assert.equal(grades('','10.18653/v1/2025.acl-long.0'),'');
  assert.equal(grades('','10.18653/v1/2025.acl-long.1.suffix'),'');
  assert.equal(grades('','10.1234/2025.acl-long.1'),'');
  assert.equal(formatVenueRanks(lookupVenueRankings('',{url:'https://aclanthology.org.example/2025.acl-long.1/'})),'');
});

test('numbered NeurIPS proceedings use the canonical venue without absorbing side events',()=>{
  for (const venue of ['Advances in Neural Information Processing Systems 38',
    'Advances in Neural Information Processing Systems 37 (NeurIPS 2024)',
    'Advances in Neural Information Processing Systems, Vol. 36', 'Neural Information Processing Systems']) {
    assert.equal(grades(venue),'CCF A · ICORE A*',venue);
  }
  assert.equal(grades('Advances in Neural Information Processing Systems 38 Workshops'),'');
});

test('seventh edition rows, renamed journals and non-interchangeable abbreviations',()=>{
  const counts: Record<string,number>={};
  for (const [tier,,,kind] of CCF_2026_DATA) counts[tier+kind]=(counts[tier+kind]||0)+1;
  assert.deepEqual(counts,{Ac:58,Bc:132,Cc:196,Aj:37,Bj:111,Cj:143});
  for(const title of ['Expert Systems','Engineering Applications of Artificial Intelligence',
    'Journal of Biomedical Informatics','Discover Computing','Information Retrieval Journal','CASA','CASAXR','EITEE','FITEE']) {
    assert.equal(lookupCcfRank(title)?.tier,'C',title);
  }
  for (const title of ['IEEE Transactions on Networking','IEEE/ACM Transactions on Networking',
    'IEEE Virtual Reality','IEEE Conference on Virtual Reality and 3D User Interfaces']) {
    assert.equal(lookupCcfRank(title)?.tier,'A',title);
  }
  assert.equal(lookupCcfRank('ICVRV'),null);
  assert.equal(lookupCcfRank('PACMPL','journal')?.tier,'C');
  assert.equal(lookupCcfRank('PACMPL'),null);
  for (const code of ['AI','ATC','DC','HCI','NCA','SCN','TAP','WI']) assert.equal(grades(code),'',code);
  assert.equal(grades('USENIX ATC'),'CCF A · ICORE A');
  assert.equal(grades('International Conference on Advanced and Trusted Computing'),'ICORE C');
});

test('an umbrella journal without its issue cannot inherit ICSE via title word overlap',()=>{
  for(const venue of ['Proceedings of the ACM on Software Engineering','PACMSE',
    'Proceedings of the ACM on Programming Languages','PACMPL','Proceedings of the ACM on Management of Data']) {
    assert.equal(lookupVenueRankings(venue).reason,'ambiguous',venue);
    assert.equal(grades(venue),'',venue);
  }
});

test('a suffix naming a side event survives abbreviation removal for every CCF conference',()=>{
  const rows = CCF_2026_DATA.filter(row=>row[3]==='c');
  assert.equal(rows.length,386);
  for (const [,,name] of rows) {
    for (const suffix of [' (Short Papers)',' (Companion)',' Workshop',' (Findings)',' (Technical Brief)',' (Demo Papers)']) {
      assert.equal(lookupCcfRank(name+suffix),null,name+suffix);
      assert.equal(grades(name+suffix),'',name+suffix);
    }
  }
  assert.equal(lookupCcfRank('International Workshop on Fast Software Encryption')?.tier,'B');
  assert.equal(grades('ACL','10.18653/v1/2025.other-1.4'),'');
});
