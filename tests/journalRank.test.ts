import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createJournalIndex, lookupJournalRank} from '../src/utils/journalRank.ts';
import {lookupVenueRankings} from '../src/utils/venueRankings.ts';

const index = createJournalIndex(readFileSync(new URL('../src/utils/norwegianJournals2026.tsv',import.meta.url),'utf8'));
const find = (v:string) => lookupJournalRank(index,v,lookupVenueRankings(v));

test('HK-dir 2026 matches journal titles and CCF journal aliases, including non-CCF titles', () => {
  assert.ok(index.size >= 24000);
  for (const raw of ['TSE','IEEE Transactions on Software Engineering','TOSEM','JMLR','Nature','Science','Journal of Systems and Software']) {
    assert.equal(find(raw)?.level,'2',raw);
  }
  assert.equal(find('IEEE Access')?.level,'1');
  assert.equal(find('TSE')?.id,441443);
});
test('the journal index drops ambiguous titles, approves no side tracks or fuzzy prefixes', () => {
  for (const raw of ['ICSE','IEEE Access Extra','IEEE Access Workshop','ICCA','TSE Supplemental','arXiv']) {
    assert.equal(find(raw),null,raw);
  }
  const dual = createJournalIndex('11\t1\tOne\tSame Title\n22\t2\tSame Title\n33\t0\tNot in snapshot');
  assert.equal(dual.get('same title'),null);
  assert.equal(dual.get('one')?.id,11);
  assert.equal(dual.has('not in snapshot'),false);
});
