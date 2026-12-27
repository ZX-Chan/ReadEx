import test from 'node:test';
import assert from 'node:assert/strict';
import { formatVenueShortName, lookupCcfRank } from '../src/utils/ccfRank.ts';

test('CCF 2026 7th edition key upgrades and downgrades are accurate', () => {
  assert.equal(lookupCcfRank('ICLR 2026')?.tier, 'A');
  assert.equal(lookupCcfRank('IJCAI')?.tier, 'B');
  assert.equal(lookupCcfRank('Proceedings of the Thirty-Fourth International Joint Conference on Artificial Intelligence')?.tier, 'B');
  assert.equal(lookupCcfRank('Proceedings of the 61st ACM/IEEE Design Automation Conference')?.tier, 'A');
  assert.equal(lookupCcfRank('CAV')?.tier, 'A');
  assert.equal(lookupCcfRank('Proceedings of CAV 2025')?.tier, 'A');
  assert.equal(lookupCcfRank('Proceedings of the 37th CAV 2025')?.tier, 'A');
  assert.equal(lookupCcfRank('Proceedings of CAV Workshop 2025'), null);
  assert.equal(lookupCcfRank('Proceedings of FSE 2025'), null);
  assert.equal(lookupCcfRank('ISSTA')?.tier, 'A');
  assert.equal(lookupCcfRank('FSE'), null);
  assert.equal(lookupCcfRank('ACM FSE')?.tier, 'A');
  assert.equal(lookupCcfRank('ACM Transactions on Design Automation of Electronic Systems')?.tier, 'B');
  assert.equal(lookupCcfRank('Pattern Recognition')?.tier, 'B');
  assert.equal(lookupCcfRank('IEEE Transactions on Mobile Computing')?.tier, 'A');
  assert.equal(lookupCcfRank('USENIX Security Symposium')?.tier, 'A');
  assert.equal(lookupCcfRank('ACM SIGOPS Annual Technical Conference')?.tier, 'A');
});

test('CORE A* complements only CCF B venues', () => {
  const emnlp = lookupCcfRank('Proceedings of the 2025 Conference on Empirical Methods in Natural Language Processing');
  assert.equal(emnlp?.tier, 'B');
  assert.equal(emnlp?.coreRank, 'A*');

  const eccv = lookupCcfRank('ECCV');
  assert.equal(eccv?.tier, 'B');
  assert.equal(eccv?.coreRank, 'A*');

  // DAC and CAV are now CCF A, so no B* marker.
  assert.equal(lookupCcfRank('DAC')?.coreRank, undefined);
  assert.equal(lookupCcfRank('CAV')?.coreRank, undefined);
});

test('Distinguishes conference vs journal homonyms (ASE / FSE / WWW)', () => {
  assert.equal(
    lookupCcfRank('2025 40th IEEE/ACM International Conference on Automated Software Engineering (ASE)')?.tier,
    'A',
  );
  assert.equal(lookupCcfRank('Automated Software Engineering')?.tier, 'B');
  assert.equal(lookupCcfRank('Fast Software Encryption')?.tier, 'B');
  assert.equal(lookupCcfRank('The Web Conference')?.tier, 'A');
  assert.equal(lookupCcfRank('World Wide Web')?.tier, 'B');
});

test('Guards against distinct conferences, non-main tracks, and umbrella journals', () => {
  assert.equal(lookupCcfRank('Proceedings of the 2026 International Conference on Multimedia Retrieval')?.shortName, 'ICMR');
  assert.equal(lookupCcfRank('Proceedings of the 2026 International Conference on Multimedia Retrieval')?.tier, 'B');
  assert.equal(lookupCcfRank('IEEE International Conference on Multimedia and Expo')?.shortName, 'ICME');
  assert.equal(lookupCcfRank('ACM Multimedia Systems Conference (MMSys)'), null);
  assert.equal(lookupCcfRank('Findings of the Association for Computational Linguistics: EMNLP 2025'), null);
  assert.equal(lookupCcfRank('SEIP@ICSE 2025'), null);
  assert.equal(lookupCcfRank('Extended Abstracts of the CHI Conference on Human Factors in Computing Systems'), null);
  assert.equal(lookupCcfRank('Proceedings of the ACM on Software Engineering'), null);
  assert.equal(lookupCcfRank('Proceedings of the ACM on Programming Languages'), null);
  assert.equal(lookupCcfRank('2005 IEEE International Conference on Services Computing (SCC\'05) Vol-1'), null);
  assert.equal(lookupCcfRank('Proceedings of the 15th ACM SIGPLAN International Conference on Certified Programs and Proofs'), null);
  assert.equal(lookupCcfRank('Electronics'), null);
  assert.equal(lookupCcfRank('Innovations in Systems and Software Engineering'), null);
});

test('formatVenueShortName preserves non-main track identifiers and decodes HTML entities', () => {
  assert.equal(
    formatVenueShortName('Findings of the Association for Computational Linguistics: EMNLP 2025', null),
    'Findings · EMNLP',
  );
  assert.equal(formatVenueShortName('SEIP@ICSE 2025', null), 'SEIP@ICSE');
  assert.equal(formatVenueShortName('Computer Standards &amp; Interfaces', null), 'Computer Standards & Interfaces');
});
