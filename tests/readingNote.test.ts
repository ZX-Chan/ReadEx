import test from 'node:test';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { appendReadingNote, buildReadingNote } from '../src/features/reader/readingNote.ts';
import { findPaperReadingNote, buildNoteAnchorJumpDetail } from '../src/features/reader/documentReaderNotes.ts';
import { extractNoteAnchorIds } from '../src/features/notes/notesTiptap.ts';
import { noteAnchorMarkdown, restoreNoteReferences } from '../src/features/notes/noteAnchorMarkdown.ts';
import type { DocumentChatSession } from '../src/types/reader.ts';
import type { Note } from '../src/types/notes.ts';

const { createNoteStore } = createRequire(import.meta.url)('../electron/backend/noteStore.cjs');
const paper = {
  paperId: 'native-library:paper', title: 'Research paper', english: false,
  index: buildBuddyIndex('# Page 2\n2 Method\nOur score includes a position prior.\n# Page 4\n4 Evaluation\nWe measured a decrease of twelve points.'),
};
const session: DocumentChatSession = {
  id: 'chat', createdAt: 1, updatedAt: 2, title: 'Method',
  messages: [
    { role: 'user', id: 'q1', createdAt: 1, content: '为什么？' },
    { role: 'assistant', id: 'a1', createdAt: 2, content: '**12** 个百分点 [[p.4|a decrease of twelve points]]',
      reasoningContent: 'Not part of the answer',
      qaContext: { origin: 'pdf-text', retrievalState: 'disabled',
        reading: { scope: 'auto', page: 2, offset: 0, source: 'viewport', pages: [2,4], paperTokens: 20, historyTokens: 0,
          estimatedInput: 300, imageCount: 0, truncated: false } } },
    { role: 'user', id: 'q2', createdAt: 3, content: '另一个问题' },
    { role: 'assistant', id: 'a2', createdAt: 4, content: 'A dubious result [[p.2|a decrease of twelve points]]' },
  ],
};

test('reading notes preserve the question location separately from the supporting citations', () => {
  const note = buildReadingNote(paper, { session, answer: session.messages[1] })!;
  assert.equal(note.pdfLocation?.pageNumber, 2);
  assert.equal(note.anchors!.length, 2);
  assert.equal(note.anchors![1].pdfLocation?.pageNumber, 4);
  assert.equal(note.anchors![1].excerpt, 'a decrease of twelve points');
  assert.equal(note.contentJson?.content?.[0].type, 'heading');
  assert.match(JSON.stringify(note.contentJson), /"bold"/);
  assert.doesNotMatch(note.content!, /\[\[p\.|Not part of the answer/);
  assert.equal(extractNoteAnchorIds(note.contentJson).size, 2);
  const jump = buildNoteAnchorJumpDetail(note as Note, note.anchors![1]);
  assert.equal(jump.previewText, 'a decrease of twelve points');
  assert.equal(jump.pageIndex, 3);
  assert.equal(jump.sourceType, 'ai-chat');
  const next = buildReadingNote(paper, { session }, note as Note)!;
  assert.deepEqual(next.aiChatMessageIds, ['a2']);
  assert.match(next.content!, /待核对/);
  assert.equal(next.anchors?.length, 0);
  assert.equal(buildReadingNote(paper, { session, answer: session.messages[1] }, note as Note), null);
});

test('saving a comparison creates two named section links independent of the answer citations', () => {
  const answer = structuredClone(session.messages[1]);
  const reading = answer.qaContext!.reading!;
  reading.scope = 'sections';
  reading.sections = [
    { title: '2 Method', startPage: 2, start: 0, endPage: 2, end: 41 },
    { title: '4 Evaluation', startPage: 4, start: 0, endPage: 4, end: 46 },
  ];
  const question = '哪些实验验证了方法？' + '详细描述对照组和评价指标。'.repeat(10);
  const chat = { ...session, messages: [{ ...session.messages[0], content: question }, answer] };
  const note = buildReadingNote(paper, { session: chat, answer })!;
  assert.deepEqual(note.anchors!.map(a => a.label), ['2 Method · p.2', '4 Evaluation · p.4', 'p.4']);
  assert.deepEqual(note.anchors!.map(a => a.pdfLocation?.pageNumber), [2, 4, 4]);
  assert.equal(note.anchors![1].excerpt, '4 Evaluation');
  assert.equal(extractNoteAnchorIds(note.contentJson).size, 3);
  assert.ok(note.content!.startsWith('### 哪些实验验证了方法？\n'));
  assert.equal(note.content!.match(/哪些实验验证了方法/g)?.length, 1);
  assert.match(note.content!, /详细描述对照组/);
});

test('the source editor can restore known anchor links but cannot invent an anchor', () => {
  const note = buildReadingNote(paper, { session, answer: session.messages[1] })!;
  const id = note.anchors![0].id;
  const href = noteAnchorMarkdown(id, 'p.2').split('(')[1].slice(0, -1);
  const token = { type: 'text', text: 'p.2', marks: [{ type: 'link', attrs: { href } }] };
  assert.equal(restoreNoteReferences(token, note.anchors!).attrs?.anchorId, id);
  assert.equal(restoreNoteReferences(token, note.anchors!.slice(1)).type, 'text');
  const raw = { ...note, contentJson: null } as Note;
  const second = buildReadingNote(paper, { session }, raw)!;
  assert.equal(extractNoteAnchorIds(appendReadingNote(raw, second).contentJson).size, 2);
});

test('appending protects existing rich nodes, deduplicates replies, and rejects stale database writes', () => {
  const store = createNoteStore({ notesDatabasePath: ':memory:' });
  try {
    const first = buildReadingNote(paper, { session, answer: session.messages[1] })!;
    const rich = [
      { type: 'table', content: [{ type: 'tableRow', content: [] }] },
      { type: 'image', attrs: { src: 'local.png', alt: 'Figure' } },
      { type: 'blockMath', attrs: { latex: 'x^2' } },
    ];
    first.contentJson!.content!.push(...rich);
    const note: Note = store.createNote({ ...first, title: '研究草稿' });
    assert.equal(findPaperReadingNote([note], paper.paperId, 'paper'), note);
    assert.equal(findPaperReadingNote([{ ...note, paperId: 'other', linkedPaperIds: [paper.paperId] }], paper.paperId, 'paper'), null);
    assert.equal(findPaperReadingNote([{ ...note, type: 'standalone', tags: [] }], paper.paperId, 'paper'), null);
    const addition = buildReadingNote(paper, { session }, note)!;
    const patch = appendReadingNote(note, addition);
    const saved = store.updateNote({ id: note.id, patch });
    assert.equal(saved.title, '研究草稿');
    assert.deepEqual(saved.contentJson.content.slice(2, 5), rich);
    assert.deepEqual(saved.aiChatMessageIds, ['a1', 'a2']);
    assert.equal(saved.anchors.length, 2);
    assert.match(saved.contentText, /另一个问题/);
    assert.equal(buildReadingNote(paper, { session }, saved), null);
    assert.throws(() => store.updateNote({ id: note.id, patch }), /其他位置更改/);
    assert.equal(store.getNote({ id: note.id }).updatedAt, saved.updatedAt);
  } finally { store.close(); }
});

test('annotation imports retain actual bounding boxes and support item-level navigation', () => {
  const note = buildReadingNote(paper, { marks: [{
    id: 'm', blockId: 'b', blockType: 'user-highlight', pageIndex: 3, quote: 'source',
    bbox: [8, 12, 100, 146], note: 'detail', updatedAt: 1, createdAt: 1,
  }] })!;
  assert.equal(extractNoteAnchorIds(note.contentJson).size, 1);
  assert.equal(note.anchors![0].pdfLocation?.pageNumber, 4);
  assert.deepEqual(note.anchors![0].pdfLocation?.bbox, [8,12,100,146]);
  assert.match(note.contentText!, /detail/);
});
