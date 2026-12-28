import test from 'node:test';
import assert from 'node:assert/strict';
import { changeDesk, normalizeDesk, SLIP_LIMIT } from '../src/features/desk/readingDesk.ts';

const first = { workspaceId: 'native-library:one', thought: ' Check figure 1 ', page: 2, updatedAt: 4 };
const second = { ...first, workspaceId: 'native-library:two', updatedAt: 7 };

test('reading desk tolerates malformed storage, drops invalid targets and restores the newest slip per document', () => {
  assert.deepEqual(normalizeDesk({ queue: null, slips: {} }), normalizeDesk(null));
  const data = normalizeDesk({
    queue: ['one', '', 'two', 'one', null, 5],
    slips: [null, { ...first, page: 0 }, { ...second, page: 1.2 }, { ...first, thought: [] }, second,
      { ...first, updatedAt: 22, label: 'no title for native papers', thought: 'x'.repeat(500) }, first],
  });
  assert.deepEqual(data.queue, ['one', 'two']);
  assert.equal(data.slips.length, 2);
  assert.equal(data.slips[0].thought.length, SLIP_LIMIT);
  assert.equal(data.slips[0].label, undefined);
  assert.equal(data.slips[1].thought, 'Check figure 1');
});

test('a queue is ordered and distinct, undo restores only the removed item', () => {
  let data = normalizeDesk({ queue: ['one'] });
  data = changeDesk(data, { kind: 'enqueue', ids: ['two', 'one', 'three', 'two'] });
  assert.deepEqual(data.queue, ['one', 'two', 'three']);
  assert.equal(changeDesk(data, { kind: 'move', id: 'one', step: -1 }), data);
  assert.equal(changeDesk(data, { kind: 'move', id: 'absent', step: 1 }), data);
  data = changeDesk(data, { kind: 'move', id: 'two', step: 1 });
  assert.deepEqual(data.queue, ['one', 'three', 'two']);
  data = changeDesk(data, { kind: 'dequeue', id: 'three' });
  data = changeDesk(data, { kind: 'enqueue', ids: ['four'] });
  data = changeDesk(data, { kind: 'insert', id: 'three', at: 1 });
  assert.deepEqual(data.queue, ['one', 'three', 'two', 'four']);
});

test('saving or erasing a marker is independent from reading later, deleting a paper only forgets its own entries', () => {
  const local = { ...second, workspaceId: 'standalone:one', label: 'sample.pdf' };
  let data = normalizeDesk({ queue: ['one', 'two'], slips: [local, first, second] });
  data = changeDesk(data, { kind: 'write', slip: { ...first, page: 32, thought: '', updatedAt: 17 } });
  assert.equal(data.slips.length, 3);
  assert.equal(data.slips[0].page, 32);
  data = changeDesk(data, { kind: 'erase', workspaceId: second.workspaceId });
  assert.deepEqual(data.queue, ['one', 'two']);
  data = changeDesk(data, { kind: 'forget', ids: ['one'] });
  assert.deepEqual(data.queue, ['two']);
  assert.deepEqual(data.slips, [{ ...local, thought: 'Check figure 1' }]);
});

test('batch undo never removes older queue entries or their slips', () => {
  const original = normalizeDesk({ queue: ['one'], slips: [first, second] });
  const next = changeDesk(original, { kind: 'enqueue', ids: ['one', 'two', 'three'] });
  assert.deepEqual(changeDesk(next, { kind: 'dequeueMany', ids: ['two', 'three'] }), original);
});
