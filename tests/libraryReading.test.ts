import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as settle } from 'node:timers/promises';
import { createQuickNotes } from '../src/features/literature/quickNotes.ts';
import { collectPaperResumes } from '../src/features/literature/readingResume.ts';
import type { PaperHistoryRecord } from '../src/types/reader.ts';

test('quick notes keep edits on the right paper and serialize overlapping saves', async () => {
  const log: string[] = [];
  let release!: () => void;
  const first = new Promise<void>(resolve => { release = resolve; });
  const notes = createQuickNotes(async (id, value) => {
    log.push(id + ':' + value);
    if (value === '1') await first;
  });
  notes.edit('a', 'typing');
  notes.edit('a', '1');
  notes.flush('a');
  notes.edit('a', '2');
  notes.flush('a');
  notes.edit('b', '3');
  notes.flush('b');
  await settle();
  assert.deepEqual(log, ['a:1', 'b:3']);
  assert.equal(notes.get('a')?.value, '2');
  assert.equal(notes.get('b'), undefined);
  release();
  await settle();
  assert.deepEqual(log, ['a:1', 'b:3', 'a:2']);
  assert.equal(notes.get('a'), undefined);
});

test('quick notes compare against the first visible text and advance after our own in-flight save', async () => {
  const baselines: (string | undefined)[] = [];
  let release!: () => void;
  const writing = new Promise<void>(resolve => { release = resolve; });
  const notes = createQuickNotes(async (_id, _text, original) => {
    baselines.push(original);
    if (baselines.length === 1) await writing;
  });
  notes.edit('a', 'early', 'visible');
  notes.edit('a', 'first ', 'cloud update');
  notes.flush('a');
  await settle();
  notes.edit('a', 'second', 'cloud update');
  release();
  assert.equal(await notes.flushAll(), true);
  assert.deepEqual(baselines, ['visible', 'first']);
  notes.edit('a', 'third', 'after reload');
  await notes.flushAll();
  assert.equal(baselines.at(-1), 'after reload');
});

test('a failed save keeps the draft until an explicit retry succeeds', async () => {
  let attempts = 0;
  const notes = createQuickNotes(async () => { if (++attempts === 1) throw new Error('offline'); });
  notes.edit('paper', 'my draft');
  notes.flush('paper');
  await settle();
  assert.deepEqual(notes.get('paper'), { value: 'my draft', failed: true });
  notes.flush('paper');
  assert.equal(attempts, 1);
  notes.retry('paper');
  notes.retry('paper');
  await settle();
  assert.equal(attempts, 2);
  assert.equal(notes.get('paper'), undefined);
});

test('a recent paper can resume on a different page from its last completed discussion', () => {
  const record = {
    workspaceId: 'native-library:example', lastPdfPath: 'paper.pdf', lastOpenedAt: 27,
    pdfScrollPositions: { 'local:paper.pdf': { page: 4, readingPage: 5, updatedAt: 26 }, other: { page: 9, updatedAt: 25 } },
    qaSessions: [
      { id: 'last', messages: [
        { role: 'user', content: 'Where?' },
        { id: 'a', role: 'assistant', content: 'Here', reasoningContent: 'private', createdAt: 22, qaContext: { reading: { page: 3 } } },
      ] },
      { id: 'previous', messages: [
        { role: 'user', content: 'Previous question' },
        { id: 'b', role: 'assistant', content: 'Earlier', createdAt: 20 },
        { role: 'user', content: 'Not answered' },
        { id: 'c', role: 'assistant', content: '', createdAt: 24 },
      ] },
    ],
  } as unknown as PaperHistoryRecord;
  const result = collectPaperResumes({ a: record, b: { ...record, workspaceId: 'temporary:abc' } });
  assert.equal(result.size, 1);
  assert.deepEqual(result.get('example'), {
    page: 5, openedAt: 27, answers: 2,
    discussion: { workspaceId: record.workspaceId, sessionId: 'last', messageId: 'a', page: 3, question: 'Where?' },
  });
});

test('preparing for an update drains the newest drafts and refuses to lose a failed note', async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  const saved: string[] = [];
  const notes = createQuickNotes(async (_id, value) => {
    if (value === 'first') await pending;
    if (value === 'bad') throw Error('storage');
    saved.push(value);
  });
  notes.edit('paper', 'first');
  notes.flush('paper');
  notes.edit('paper', 'last');
  const result = notes.flushAll();
  await settle();
  assert.deepEqual(saved, []);
  release();
  assert.equal(await result, true);
  assert.deepEqual(saved, ['first', 'last']);
  notes.edit('paper', 'bad');
  assert.equal(await notes.flushAll(), false);
  assert.equal(notes.get('paper')?.value, 'bad');
});
