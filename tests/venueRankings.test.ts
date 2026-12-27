import test from 'node:test';
import assert from 'node:assert/strict';
import { ICORE_2026_DATA } from '../src/utils/icore2026Data.ts';
import { lookupVenueRankings, formatVenueRanks, venueRankTooltip } from '../src/utils/venueRankings.ts';

test('the 2026 ICORE export preserves IDs and non-grade classifications', () => {
  assert.equal(new Set(ICORE_2026_DATA.map(([id]) => id)).size,987);
  assert.deepEqual(['A*','A','B','C'].map((t) => ICORE_2026_DATA.filter((r) => r[3] === t).length),[62,108,249,381]);
  const multi = lookupVenueRankings('ICASSP');
  assert.equal(multi.icore?.classification,'Multiconference');
  assert.equal(multi.icore?.tier,null);
});

test('ICCA variants do not borrow ranks from ICCAD or MICCAI', () => {
  for (const raw of ['ICCA', '2025 International Conference on Computer and Applications (ICCA)',
    'IEEE International Conference on Control and Automation (ICCA)', 'ICCA 2025']) {
    assert.equal(formatVenueRanks(lookupVenueRankings(raw)), '',raw);
  }
  const cad = lookupVenueRankings('2025 IEEE/ACM International Conference on Computer-Aided Design (ICCAD)');
  assert.equal(formatVenueRanks(cad),'CCF B · ICORE A');
  assert.equal(cad.icore?.id,783);
  assert.match(venueRankTooltip(cad), /ICORE 2026/);
});

test('resolves an ICORE-only venue and independent CCF and ICORE ranks without a fictitious B*', () => {
  const cpp = lookupVenueRankings('Proceedings of the 15th ACM SIGPLAN International Conference on Certified Programs and Proofs');
  assert.equal(cpp.ccf,null);
  assert.equal(cpp.shortName,'CPP');
  assert.equal(formatVenueRanks(cpp),'ICORE B');
  for (const venue of ['ICSE','2025 IEEE/ACM 47th International Conference on Software Engineering (ICSE)',
    'CVPR','NeurIPS','NIPS','ICLR','ICML','USENIX Security','S&P','ACM MM']) {
    assert.equal(lookupVenueRankings(venue).icore?.tier,'A*',venue);
  }
  assert.equal(formatVenueRanks(lookupVenueRankings('EMNLP')),'CCF B · ICORE A*');
});

test('homonyms, tracks, side events and preprints never inherit a parent conference grade', () => {
  for (const raw of ['FSE','SAC','ICCP']) assert.equal(lookupVenueRankings(raw).reason,'ambiguous',raw);
  assert.equal(lookupVenueRankings('Fast Software Encryption').icore?.tier,'B');
  assert.equal(lookupVenueRankings('ACM Foundations of Software Engineering (FSE)').icore?.tier,'A*');
  assert.equal(lookupVenueRankings('Automated Software Engineering').icore,null);
  assert.equal(lookupVenueRankings('World Wide Web').icore,null);
  for (const raw of ['ICSE-SEIP', 'ICSE Software Engineering in Practice', 'CHI Extended Abstracts',
    'ACL 2025 Short Papers','CVPR Workshop', 'arXiv: cs. ICML', 'Findings of ACL 2025']) {
    assert.equal(formatVenueRanks(lookupVenueRankings(raw)),'',raw);
  }
});
