import assert from 'node:assert/strict';
import test from 'node:test';
import { countFolderItems, groupOutline } from '../src/utils/folderTree.ts';

test('folders and PDF outlines retain order and original indices across skipped levels', () => {
  const rows = [0, 1, 3, 3, 1, 0, 2, 1].map((depth, id) => ({ id, depth }));
  const [a, b] = groupOutline(rows);
  assert.deepEqual(a.children.map(node => node.index), [1, 4]);
  assert.deepEqual(a.children[0].children.map(node => node.index), [2, 3]);
  assert.deepEqual(b.children.map(node => node.index), [6, 7]);
  assert.equal(b.children[1].item, rows[7]);
  assert.deepEqual(groupOutline([]), []);
});

test('grouped counts include direct and nested notes but exclude uncategorized and unknown folders', () => {
  const folders = [{ id: 'leaf', parentId: 'mid' }, { id: 'root', parentId: null }, { id: 'mid', parentId: 'root' }];
  const counts = countFolderItems(folders, new Map([
    [null, [4, 5]], ['leaf', [1, 2]], ['root', [3]], ['other', [6]],
  ]));
  assert.deepEqual(Object.fromEntries(counts), { leaf: 2, mid: 2, root: 3 });
});

test('a cyclic imported path counts each group at most once', () => {
  const cycle = [{ id: 'a', parentId: 'b' }, { id: 'b', parentId: 'a' }];
  const counts = countFolderItems(cycle, new Map([['a', [1]], ['b', [2, 3]]]));
  assert.deepEqual(Object.fromEntries(counts), { a: 3, b: 3 });
});
