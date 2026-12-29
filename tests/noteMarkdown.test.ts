import assert from 'node:assert/strict';
import test from 'node:test';
import { pasteNoteMarkdown } from '../src/features/notes/noteMarkdown.ts';
import type { Note } from '../src/types/notes.ts';
import { noteContentToTiptap } from '../src/features/notes/notesTiptap.ts';

const md = '# Study\n\n**effect**\n\n| Baseline | New |\n| --- | --- |\n| 1 | 2 |\n\n$x_i$';
const plain = (text: string) => ({ type: 'doc', content: [
  { type: 'paragraph', content: [{ type: 'text', text }] },
] });
const make = (args: Partial<Note>) => ({ anchors: [], contentText: '', ...args } as Note);

test('Markdown without JSON, with a blank JSON placeholder or stored as literal paragraphs uses the same document', () => {
  for (const contentJson of [null, { type: 'doc', content: [{type:'paragraph'}] }, plain(md)]) {
    const note = make({ content: md, contentText: md, contentJson });
    const before = JSON.stringify(note);
    const doc = noteContentToTiptap(note);
    assert.equal(doc.content?.[0].type, 'heading');
    assert.match(JSON.stringify(doc), /"type":"bold"/);
    assert.match(JSON.stringify(doc), /"type":"table"/);
    assert.match(JSON.stringify(doc), /"type":"inlineMath"/);
    assert.equal(JSON.stringify(note), before);
  }
});

test('literal Markdown does not replace real rich text, inline code, a different body or a formula', () => {
  const rich = {type:'doc',content:[{type:'paragraph',content:[{type:'text',text:md,marks:[{type:'code'}]}]}]};
  for (const contentJson of [rich, plain('keep this manual draft'), {type:'doc',content:[{type:'blockMath',attrs:{latex:'x_i'}}]}]) {
    assert.deepEqual(noteContentToTiptap(make({content:md, contentJson})),contentJson);
  }
  const literal = plain('foo_bar * item_count * z_max');
  assert.deepEqual(noteContentToTiptap(make({contentJson:literal})), literal);
});

test('Markdown source links rejoin anchors and fenced code remains literal', () => {
  const note = make({content:'[p.4](#readex-source-i-anchor)\n\n```txt\n# heading\n```',
    anchors:[{id:'anchor',excerpt:'test',pdfLocation:{pageNumber:4}}] as Note['anchors']});
  const doc = noteContentToTiptap(note);
  assert.equal(doc.content?.[0].content?.[0].type,'noteAnchorLink');
  assert.equal(doc.content?.[1].type,'codeBlock');
  assert.equal(doc.content?.[1].content?.[0].text,'# heading');
});

test('ordinary variable names, code and paths stay literal alongside explicit equations', () => {
  const code = 'and x_y * z';
  const doc = noteContentToTiptap(make({content: '# Study\n\n' + code + '\n\n`\\(x\\)`\n\n\\(q_i\\)'}));
  assert.equal(doc.content?.[1].content?.[0].text, code);
  assert.equal(doc.content?.[2].content?.[0].text, '\\(x\\)');
  assert.equal(doc.content?.[3].content?.[0].type, 'inlineMath');
});
test('an image source survives Markdown editing and never becomes a remote image request', () => {
  const doc = noteContentToTiptap(make({content: '# Lab\n\n![plot](https://example.invalid/chart.png)'}));
  assert.equal(doc.content?.[1].type, 'paragraph');
  assert.doesNotMatch(JSON.stringify(doc), /"type":"image"/);
  assert.match(JSON.stringify(doc), /chart\.png/);
});

test('pasting Markdown is opt-in by content and skips code editors', () => {
  assert.equal(pasteNoteMarkdown(md, true), undefined);
  assert.equal(pasteNoteMarkdown('item_count * z_max', false), undefined);
  assert.equal(pasteNoteMarkdown(md, false)?.content?.[0].type, 'heading');
});

test('escaped legacy headings and emphasis render without rewriting the source', () => {
  const note = make({ content: '\\# Study\n\n\\*\\*effect\\*\\*', contentJson: plain('# Study\n**effect**') });
  assert.equal(noteContentToTiptap(note).content?.[0].type, 'heading');
  assert.ok(note.content.startsWith('\\#'));
});

test('embedded image data and explicit block equations survive old notes', () => {
  const doc = noteContentToTiptap(make({ content: '![plot](data:image/png;base64,eA==)\n\n\\[x_i = 1\\]' }));
  assert.equal(doc.content?.[0].type, 'image');
  assert.equal(doc.content?.[1].type, 'blockMath');
});
