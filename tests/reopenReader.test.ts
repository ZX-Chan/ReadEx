import test from 'node:test';
import assert from 'node:assert/strict';
import { useTabsStore } from '../src/stores/useTabsStore.ts';

const state = useTabsStore.getState;
const original = state();
test.beforeEach(() => { useTabsStore.setState(original, true); });

test('restore papers in reverse close order at their old positions and keep other tabs', () => {
  const a = state().openTab('paper A', 'A');
  const b = state().openTab('paper B', 'B');
  const c = state().openTab('paper C', 'C');
  state().closeTab(b);
  state().closeTab(a);
  state().openGraphTab();
  state().reopenPaper();
  assert.equal(state().activeTabId, a);
  state().reopenPaper();
  assert.equal(state().activeTabId, b);
  assert.deepEqual(state().tabs.map(tab => tab.id), ['home', a, b, c, 'graph']);
  const before = state();
  state().reopenPaper();
  assert.equal(state(), before);
});

test('manual reopen consumes a closed entry and removed records cannot come back', () => {
  const a = state().openTab('A', 'A');
  const b = state().openTab('B', 'B');
  state().closeTab(a);
  state().openTab('A', 'Renamed');
  assert.equal(state().closedPapers.length, 0);
  const c = state().openTab('C', 'C');
  state().closeTab(c);
  state().closeTab(a);
  state().forgetPapers(['A', 'B']);
  state().closeTab(b);
  state().reopenPaper();
  assert.equal(state().activeTabId, c);
  assert.equal(state().closedPapers.length, 0);
  state().closeTab(state().openNoteTab('note', 'untitled'));
  state().closeTab(state().openGraphTab());
  assert.equal(state().closedPapers.length, 0);
});

test('undo does not duplicate a split pane or store unbounded history', () => {
  for (let i = 0; i < 30; i++) state().closeTab(state().openTab('doc-' + i, String(i)));
  assert.equal(state().closedPapers.length, 12);
  const a = state().openTab('A', 'A');
  const b = state().openTab('B', 'B');
  state().setSplitTab(a);
  state().closeTab(a);
  state().reopenPaper();
  assert.equal(state().splitTabId, null);
  assert.equal(state().activeTabId, a);
  assert.equal(state().tabs.filter(tab => tab.id === b).length, 1);
});
