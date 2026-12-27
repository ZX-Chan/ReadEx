import test from 'node:test';
import assert from 'node:assert/strict';
import { referencePopupPosition } from '../src/features/pdf/pdfReferencePosition.ts';

test('right edge of a PDF opens to the left without covering the assistant', () => {
  const pane = {left:0, top:143, right:1030, bottom:920};
  const token = {left:810, top:480, right:896, bottom:498};
  const result = referencePopupPosition(token, pane);
  assert.ok(result.left+result.width < token.left);
  assert.ok(result.top >= pane.top);
  assert.ok(result.top+result.maxHeight <= pane.bottom);
});

test('narrow and offset reading panes keep the preview and trigger separate at any corner', () => {
  for (const w of [292,422,735,1152]) {
    const pane = {left:175, right:175+w, top:130, bottom:730};
    for (const dx of [4,w/2,w-50]) for (const dy of [5,285,569]) {
      const token = {left:175+dx,top:130+dy,right:215+dx,bottom:148+dy};
      const result = referencePopupPosition(token,pane);
      const x = result.left;
      const y = result.top - (result.transform ? result.maxHeight : 0);
      assert.ok(x >= pane.left && x+result.width <= pane.right);
      assert.ok(y >= pane.top && y+result.maxHeight <= pane.bottom);
      assert.ok(x > token.right || x+result.width < token.left || y > token.bottom || y+result.maxHeight < token.top);
    }
  }
});
