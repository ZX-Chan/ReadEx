import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHeySearch } from '../src/features/literature/heySearch.ts';

test('library shortcut consumes slash; bare hey and pasted /hey open the same empty dialog', () => {
  for (const input of ['hey', 'Hey', ' HEY ', '/hey', '/HEY ']) assert.equal(parseHeySearch(input), '');
  for (const input of ['hey  找消融实验', '  /hey\t找消融实验 ', 'HEY　找消融实验']) {
    assert.equal(parseHeySearch(input), '找消融实验');
  }
  assert.equal(parseHeySearch('hey  a/b and c'), 'a/b and c');
});

test('unrelated paper searches do not invoke Buddy', () => {
  for (const query of ['/', 'he', '', 'heywood', 'heyday', 'the hey paper', 'hey.org', 'who/hey', '"hey"', '//hey']) {
    assert.equal(parseHeySearch(query), null);
  }
});
