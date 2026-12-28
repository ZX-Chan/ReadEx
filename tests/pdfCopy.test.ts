import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PDFDocument, PDFName, PDFString, degrees } from 'pdf-lib';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PaperAnnotation } from '../src/types/reader.ts';
import { pdfMarks } from '../src/features/pdf/pdfMarkGeometry.ts';
import { makePdfCopy } from '../src/features/pdf/pdfCopy.ts';
import { savePdfCopy } from '../electron/backend/pdfCopy.cjs';

function mark(index: number, blockType = 'user-highlight'): PaperAnnotation {
  return {
    id: 'do-not-export', blockId: 'user-hl:#be3280:111', blockType, pageIndex: index, createdAt: 1, updatedAt: 1,
    bbox: [100,100,800,200], bboxCoordinateSystem: 'normalized-1000',
    lineBboxes: [[450,100,800,145], [100,150,600,200]],
    note: 'not for sharing', quote: 'private-quote', sourceMessageId: 'private-message',
  };
}

test('annotated PDF round trip preserves native notes and page rotation with no ReadEx note text', async () => {
  const source = await PDFDocument.create();
  source.setTitle('A study of margins');
  for (const angle of [0,90,180,270]) {
    const page = source.addPage([460,640]);
    page.setCropBox(12,20,420,580);
    page.setRotation(degrees(angle));
    page.drawText('Text must remain selectable', { x: 40, y: 455, size: 15 });
    const ctx = source.context;
    const existing = ctx.obj({ Type:'Annot', Subtype:'Text', Rect:[20,120,46,140], Contents:PDFString.of('native') });
    page.node.addAnnot(ctx.register(existing));
  }
  const original = await source.save();
  const input = await getDocument({data:original.slice(),useSystemFonts:true}).promise;
  const selection = [mark(0),mark(1),mark(2,'user-underline'),mark(3,'user-underline'),mark(0,'buddy-note')];
  const rows = await pdfMarks(selection,4,async n => (await input.getPage(n)).getViewport({scale:1}));
  assert.equal(rows.length,4);
  assert.doesNotMatch(JSON.stringify(rows),/private|sharing|do-not-export/);
  const exported = await makePdfCopy({bytes:original.slice(),marks:rows,pageCount:4});
  const output = await getDocument({data:exported,useSystemFonts:true}).promise;
  try {
    assert.equal(output.numPages,4);
    assert.equal((await output.getMetadata()).info.Title, 'A study of margins');
    for (const n of [1,2,3,4]) {
      const page = await output.getPage(n);
      assert.equal(page.rotate, (n-1)*90);
      const annotations = await page.getAnnotations();
      assert.deepEqual(annotations.map(a=>a.subtype), ['Text',n<=2?'Highlight':'Underline']);
      assert.equal(annotations[0].contentsObj.str,'native');
      assert.equal(annotations[1].contentsObj.str,'');
      assert.equal(annotations[1].hasAppearance,true);
      assert.deepEqual(Array.from(annotations[1].color),[190,50,128]);
      const view = page.getViewport({scale:1});
      const r = view.convertToViewportRectangle(annotations[1].rect);
      assert.deepEqual([Math.min(r[0],r[2]),Math.min(r[1],r[3]),Math.max(r[0],r[2]),Math.max(r[1],r[3])].map(v=>Math.round(v)),
        [.1*view.width,.1*view.height,.8*view.width,.2*view.height].map(v=>Math.round(v)));
      assert.equal(annotations[1].quadPoints.length,16);
      assert.equal((await (await input.getPage(n)).getAnnotations()).length,1);
      assert.ok((await page.getTextContent()).items.some(item => item.str?.includes('remain selectable')));
      assert.ok((await page.getOperatorList()).fnArray.length > 0);
    }
  } finally {
    await output.destroy();
    await input.destroy();
  }
});

test('invalid pages, damaged coordinates and signed documents cannot silently lose marks', async () => {
  const viewport = async () => ({ width: 100, height: 100, convertToPdfPoint: (x:number,y:number)=>[x,y] });
  await assert.rejects(pdfMarks([mark(1)],1,viewport),/page/);
  await assert.rejects(pdfMarks([{...mark(0),bbox:[0,3,12,1010],lineBboxes:[]}],1,viewport),/page/);
  const source = await PDFDocument.create();
  source.addPage();
  source.catalog.set(PDFName.of('Perms'),source.context.obj({}));
  await assert.rejects(makePdfCopy({bytes:await source.save(),marks:await pdfMarks([mark(0)],1,viewport),pageCount:1}),/signed/);
});

test('the native copy path cannot overwrite an original or race another writer', async () => {
  const folder = await mkdtemp(path.join(tmpdir(), 'readex-copy-'));
  try {
    const original = path.join(folder,'study.marked.pdf');
    const bytes = new TextEncoder().encode('%PDF-synthetic');
    await writeFile(original,'original');
    assert.equal((await savePdfCopy(bytes,original,async()=>null)).status,'canceled');
    assert.equal((await savePdfCopy(bytes,original,async()=>original)).status,'exists');
    assert.equal((await savePdfCopy(bytes,original,async()=>original+'.txt')).status,'extension');
    assert.equal(await readFile(original,'utf8'),'original');
    const copied = path.join(folder,'study.marked-2.pdf');
    const results = await Promise.all([1,2].map(()=>savePdfCopy(bytes,original,async()=>copied)));
    assert.deepEqual(results.map(r=>r.status).sort(), ['exists','saved']);
    assert.equal((await savePdfCopy(bytes,original,async p=>p)).path,path.join(folder,'study.marked-3.pdf'));
    assert.equal(await readFile(copied,'utf8'),'%PDF-synthetic');
    assert.equal((await readdir(folder)).length,3);
  } finally {
    await rm(folder,{recursive:true,force:true});
  }
});
