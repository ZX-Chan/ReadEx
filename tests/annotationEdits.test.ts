import test from 'node:test';
import assert from 'node:assert/strict';
import type { PaperAnnotation } from '../src/types/reader.ts';
import { annotationPosition } from '../src/features/pdf/annotationPosition.ts';
import { markColor, pdfMarks } from '../src/features/pdf/pdfMarkGeometry.ts';
import { recolorMark, rememberRemoval, restoreAnnotation } from '../src/features/reader/annotationEdits.ts';
import { highlightClips } from '../src/features/reader/highlightClips.ts';

const original: PaperAnnotation = {
  id: 'a', blockId: 'user-hl:#eab308:1600', blockType: 'user-highlight', pageIndex: 2,
  bbox: [20, 80, 110, 140], lineBboxes: [[40,80,110,104],[20,114,100,140]],
  note: 'private thoughts', quote: 'What does the author say?', createdAt: 1600, updatedAt: 1650,
};

test('changing the pen retains anchors and only changes kind and ink in exported geometry', async () => {
  const underline = recolorMark(original,'underline');
  const green = recolorMark(underline,'#22c55e');
  assert.deepEqual(green, {...original, markInk: '#22c55e'});
  assert.deepEqual(highlightClips([underline])[0].pens, ['underline']);
  assert.deepEqual(highlightClips([green])[0].pens, ['#22c55e']);
  const [a, b, c] = await pdfMarks([original,underline,green],3,async () => ({
    width: 400, height: 500, convertToPdfPoint: (x,y) => [x,500-y],
  }));
  assert.equal(a.kind, 'Highlight');
  assert.deepEqual(b,{...a,kind:'Underline',color:[59/255,130/255,246/255]});
  assert.deepEqual(c,{...a,color:[34/255,197/255,94/255]});
});

test('legacy marks, broken local values, and Buddy pins never receive an arbitrary color', () => {
  const annotation = {...original, blockId:'user-ul:#Ba336A:12'};
  assert.equal(markColor({...annotation,markInk:'red;display:none'}),'#Ba336A');
  assert.equal(markColor({blockId:'invalid',markInk:'#333'}),'#eab308');
  assert.equal(recolorMark(annotation, 'red'), annotation);
  const pin = {...annotation,blockType:'buddy-note'};
  assert.equal(recolorMark(pin, '#ef4444'), pin);
});

test('undo restores the saved draft at its old position, retaining newer edits and insertions', () => {
  const second = {...original,id:'b'};
  const third = {...original,id:'c'};
  const newer = {...original,id:'d'};
  const removed = rememberRemoval([original,second,third], 'b', 'final thought')!;
  assert.equal(rememberRemoval([second], 'not present'), undefined);
  const edited = recolorMark(original,'underline');
  const restored = restoreAnnotation([newer,edited,third], removed);
  assert.ok(removed.mark.updatedAt > second.updatedAt);
  assert.deepEqual(restored, [newer,edited,{...second,note:'final thought',updatedAt:removed.mark.updatedAt},third]);
  assert.equal(restoreAnnotation(restored,removed),restored);
  assert.deepEqual(restoreAnnotation([newer,edited],removed).map(a=>a.id),['d','a','b']);
  assert.deepEqual(restoreAnnotation([newer],rememberRemoval([original], 'a')!), [newer,original]);
});

test('the floating editor avoids whole multi-line quotes unless there is no room', () => {
  const view = { width: 1480, height: 940 };
  const card = { width: 460, height: 190 };
  for (const anchor of [
    {left:354,right:901,top:650,bottom:681},
    {left:22,right:910,top:700,bottom:870},
    {left:50,right:640,top:103,bottom:840},
    {left:960,right:1450,top:90,bottom:915},
    {left:1300,right:1312,top:123,bottom:133},
  ]) {
    const { x, y } = annotationPosition(view,card,anchor);
    assert.ok(y+card.height < anchor.top || y > anchor.bottom || x+card.width < anchor.left || x > anchor.right);
    assert.ok(y >= 8 && x >= 8 && x+card.width <= 1472 && y+card.height <= 932);
  }
  assert.deepEqual(annotationPosition({width:640,height:480},{width:460,height:464},undefined,{x:601,y:450}), {x:172,y:8});
});
