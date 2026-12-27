import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveFallbackTabIdAfterClose } from '../src/stores/tabStateHelpers.ts';

test('closing the last reader tab returns to Library instead of Graph/Buddy/Notes', () => {
  const tabs = [
    { id: 'home', type: 'library' },
    { id: 'graph-1', type: 'graph' },
    { id: 'agent-1', type: 'agent' },
    { id: 'reader-1', type: 'reader' },
  ];

  assert.equal(resolveFallbackTabIdAfterClose(tabs, 'reader-1', 'home'), 'home');
});

test('closing a reader tab prefers previous reader tab, then next reader tab', () => {
  const tabs = [
    { id: 'home', type: 'library' },
    { id: 'reader-1', type: 'reader' },
    { id: 'notes-1', type: 'notes' },
    { id: 'reader-2', type: 'reader' },
    { id: 'reader-3', type: 'reader' },
  ];

  // Closing reader-2 picks reader-1 (skipping notes-1)
  assert.equal(resolveFallbackTabIdAfterClose(tabs, 'reader-2', 'home'), 'reader-1');
  // Closing reader-1 picks next reader tab reader-2
  assert.equal(resolveFallbackTabIdAfterClose(tabs, 'reader-1', 'home'), 'reader-2');
});

test('closing a non-reader workspace tab falls back to adjacent tab', () => {
  const tabs = [
    { id: 'home', type: 'library' },
    { id: 'notes-1', type: 'notes' },
    { id: 'graph-1', type: 'graph' },
  ];

  assert.equal(resolveFallbackTabIdAfterClose(tabs, 'graph-1', 'home'), 'notes-1');
  assert.equal(resolveFallbackTabIdAfterClose(tabs, 'notes-1', 'home'), 'home');
});
