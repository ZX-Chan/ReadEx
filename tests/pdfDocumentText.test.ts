import assert from 'node:assert/strict';
import test from 'node:test';
import { createReaderTextSource, pdfDocumentText } from '../src/services/pdfDocumentText.ts';

function fixture(lines: string[][]) {
  const cleaned: number[] = [];
  const reads: number[] = [];
  return {
    cleaned, reads,
    numPages: lines.length,
    async getPage(page: number) {
      reads.push(page);
      return {
        async getTextContent() {
          return { items: lines[page - 1].map((str, i) => ({
            str, height: 10, hasEOL: true, transform: [10, 0, 0, 10, 20, 100 - i * 12],
          })) };
        },
        cleanup() { cleaned.push(page); },
      };
    },
  };
}

test('reader and standalone text have identical page numbers, line breaks and blank pages', async () => {
  const pages = [['One  result', 'on two lines.'], [], ['小结']];
  const visible = fixture(pages);
  const separate = fixture(pages);
  const expected = '# Page 1\nOne result\non two lines.\n\n# Page 3\n小结';
  assert.equal(await pdfDocumentText(visible, { preserveLines: true }), expected);
  assert.equal(await pdfDocumentText(separate, { preserveLines: true, cleanupPages: true }), expected);
  assert.deepEqual(visible.cleaned, []);
  assert.deepEqual(separate.cleaned, [1, 2, 3]);
  assert.equal(await pdfDocumentText(separate), expected.replace('result\n', 'result '));
});

test('simultaneous questions and summary share the opening document and publish the index once', async () => {
  const doc = fixture([['Only one read']]);
  const indexed: string[] = [];
  let rereads = 0;
  const source = createReaderTextSource(async () => { rereads++; return 'duplicate'; }, text => indexed.push(text));
  const detach = source.attach(Promise.resolve(doc));
  const first = source.read();
  assert.equal(source.read(), first);
  assert.equal(await first, '# Page 1\nOnly one read');
  detach();
  assert.equal(await source.read(), await first);
  assert.equal(rereads, 0);
  assert.deepEqual(indexed, [await first]);
  assert.deepEqual(doc.reads, [1]);
  assert.deepEqual(doc.cleaned, []);
});

test('a stale unmount cannot detach a replacement viewer or leak text to a different paper', async () => {
  const a = createReaderTextSource(async () => 'A fallback', () => {});
  const b = createReaderTextSource(async () => 'B fallback', () => {});
  const release = a.attach(Promise.resolve(fixture([['Earlier']])));
  a.attach(Promise.resolve(fixture([['New A']])));
  release();
  const removeB = b.attach(Promise.resolve(fixture([['B']])));
  removeB();
  assert.deepEqual(await Promise.all([a.read(), b.read()]), ['# Page 1\nNew A', 'B fallback']);
});

test('closing a viewer during opening does not bind a pending request to a new document', async () => {
  const source = createReaderTextSource(async () => 'Same file', () => {});
  const doc = fixture([['Late']]);
  const detach = source.attach(Promise.resolve(doc));
  const text = source.read();
  detach();
  source.attach(Promise.resolve(fixture([['Other']])));
  assert.equal(await text, 'Same file');
  assert.deepEqual(doc.reads, []);
});

test('a failed page falls back as a whole and a failed file read can be retried', async () => {
  const indexed: string[] = [];
  let calls = 0;
  const source = createReaderTextSource(async () => {
    if (++calls === 1) throw new Error('offline');
    return 'Recovered';
  }, text => indexed.push(text));
  const doc = fixture([['Partial']]);
  doc.numPages = 2;
  const detach = source.attach(Promise.resolve(doc));
  await assert.rejects(source.read(), /offline/);
  assert.deepEqual(indexed, []);
  detach();
  assert.equal(await source.read(), 'Recovered');
  assert.deepEqual(indexed, ['Recovered']);
  assert.deepEqual(doc.cleaned, []);
});

test('a scan with no text is valid and never starts a second full-file read', async () => {
  const source = createReaderTextSource(async () => 'unexpected', () => assert.fail('indexed an empty scan'));
  source.attach(Promise.resolve(fixture([[], []])));
  assert.equal(await source.read(), '');
});
