import test from 'node:test';
import assert from 'node:assert/strict';
import { filterPalette, type PaletteGroup } from '../src/components/paletteSearch.ts';
import type { LiteraturePaper } from '../src/types/library.ts';

function entry(group: PaletteGroup, title: string, keywords = '', subtitle = '') {
  return { group, title, keywords, subtitle };
}
const paper = (title: string, doi: string) => ({
  ...entry('papers', title, '', 'J. Lévy · 2026 · ACL'),
  paper: { doi } as LiteraturePaper,
});

test('palette prioritises titles while matching multilingual author, tag, venue and keywords', () => {
  const exact = entry('actions', 'READ–EX');
  const prefix = entry('notes', 'Read-Ex notebook');
  const middle = entry('tabs', 'The Read-Ex guide');
  const other = entry('scenes', '星野', 'Read-Ex stars');
  const rows = [other, middle, prefix, exact, paper('语言Ａ模型', '10.5555/1')];
  assert.deepEqual(filterPalette(rows, 'all', 'Ｒead-ex'), [exact, prefix, middle, other]);
  assert.deepEqual(filterPalette(rows, 'all', '语言A acl levy'), [rows.at(-1)]);
  assert.deepEqual(filterPalette(rows, 'scenes', 'stars'), [other]);
  assert.deepEqual(filterPalette(rows, 'actions', 'stars'), []);
});

test('full identifiers select a paper by its exact ID and the notes scope still finds mentions', () => {
  const exact = paper('Full article', '10.5555/E.82');
  const wrong = paper('Cites 10.5555/e.82', '10.5555/e.820');
  const note = entry('notes', 'See 10.5555/e.82');
  const rows = [note, wrong, exact];
  assert.deepEqual(filterPalette(rows, 'all', 'https://doi.org/10.5555/e.82'), [exact]);
  assert.deepEqual(filterPalette(rows, 'papers', 'doi: 10.5555/E.82'), [exact]);
  assert.deepEqual(filterPalette(rows, 'notes', '10.5555/e.82'), [note]);
  assert.deepEqual(filterPalette(rows, 'all', '10.5555/E.8'), []);
});

test('a match deep in a note returns a readable excerpt without mutating the note', () => {
  const start = 'Long introductory paragraph. '.repeat(120);
  const note = { ...entry('notes', '课题记录', '实验', start.slice(0, 78)), body: start + 'Ablation 结果很意外。' };
  const found = filterPalette([note], 'all', '实验 结果 ablation');
  assert.equal(found.length, 1);
  assert.match(found[0].subtitle, /….*Ablation 结果/);
  assert.equal(note.subtitle, start.slice(0, 78));
  assert.deepEqual(filterPalette([note], 'notes', 'missing ablation'), []);
});

test('empty dashboard stays short but every matching entry is accessible in its scope', () => {
  const groups: PaletteGroup[] = ['tabs', 'papers', 'notes', 'actions', 'scenes'];
  const rows = groups.flatMap(g => Array.from({ length: 54 }, (_, i) => entry(g, g + i, 'catalog')));
  const home = filterPalette(rows, 'all', ' ');
  assert.equal(home.length, 5 + 6 + 4 + 54);
  assert.equal(filterPalette(rows, 'all', 'catalog').length, rows.length);
  for (const group of groups) assert.equal(filterPalette(rows, group, '').length, 54);
});
