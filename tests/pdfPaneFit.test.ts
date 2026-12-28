import assert from 'node:assert/strict';
import test from 'node:test';
import { createPdfPaneFit, type PdfScaleMode } from '../src/features/pdf/pdfPaneFit.ts';

function paneFixture() {
  const pane = { clientWidth: 720, clientHeight: 660 };
  const mode: { value: PdfScaleMode | null } = { value: 'page-width' };
  const fitted: number[] = [];
  const fit = createPdfPaneFit(pane, () => mode.value, () => fitted.push(pane.clientWidth));
  return { ...fit, fitted, pane, mode };
}

test('a width that changes only between observer frames cannot leave the paper at a stale scale', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pane, resize, fitted } = paneFixture();
  resize();
  pane.clientWidth = 718;
  t.mock.timers.tick(90);
  // Back to 720 before the next observer frame. No second notification.
  pane.clientWidth = 720;
  assert.deepEqual(fitted, []);
  t.mock.timers.tick(90);
  t.mock.timers.tick(90);
  assert.deepEqual(fitted, [720]);
});

test('a one-pixel drag resizes the page once and height alone does not restart page-width fitting', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pane, resize, fitted, mode } = paneFixture();
  resize();
  t.mock.timers.tick(60);
  pane.clientWidth--;
  resize();
  t.mock.timers.tick(60);
  assert.deepEqual(fitted, []);
  pane.clientHeight++;
  resize();
  t.mock.timers.tick(30);
  assert.deepEqual(fitted, [719]);
  mode.value = 'page-fit';
  resize();
  t.mock.timers.tick(90);
  pane.clientHeight--;
  resize();
  t.mock.timers.tick(90);
  assert.deepEqual(fitted, [719, 719, 719]);
});

test('switching to manual zoom, hiding a tab or disposing a pane cancels a pending fit', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { pane, resize, fitted, mode, cancel } = paneFixture();
  resize();
  mode.value = 'custom';
  t.mock.timers.tick(90);
  mode.value = 'page-width';
  resize();
  mode.value = null;
  t.mock.timers.tick(90);
  mode.value = 'page-width';
  resize();
  pane.clientHeight = 0;
  t.mock.timers.tick(90);
  pane.clientHeight = 660;
  resize();
  cancel();
  t.mock.timers.tick(300);
  assert.deepEqual(fitted, []);
});
