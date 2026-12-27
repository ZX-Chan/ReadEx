import assert from 'node:assert/strict';
import test from 'node:test';

import {
  buildBuddyPageLinkIndex,
  buildQaAnchorKey,
  extractAllQaSourceAnchors,
  findBuddyMatchesForPdfSelection,
  injectQaSourceAnchorLinks,
  matchPdfTextSpansForQaTarget,
  normalizePdfMatchText,
  parseQaSourceAnchorHref,
  stripQaSourceAnchors,
} from '../src/features/reader/qaPdfMatchEngine.ts';
import type { DocumentChatMessage } from '../src/types/reader.ts';

test('normalizes hyphenated line breaks, NFKC ligatures, and curly quotes across 12 fragmented spans', () => {
  assert.equal(
    normalizePdfMatchText('e\ufb03cient   multi-\n modal “veri\ufb01cation”'),
    'efficient multimodal "verification"',
  );

  const pages = [
    {
      pageNumber: 2,
      spans: [
        'Intro',
        'line',
        'Existing',
        'auto-',
        'mated',
        'veri\ufb01-',
        'cation',
        'tools',
        'struggle',
        'with',
        '“complex',
        'pointer',
        'aliasing”',
        'patterns',
        'trailing',
        'noise',
      ],
    },
  ];

  const matched = matchPdfTextSpansForQaTarget(pages, {
    blockIds: [],
    pageNumber: 2,
    excerptText: 'automated verification tools struggle with "complex pointer aliasing"',
    matchKind: 'quote',
  });

  assert.ok(matched);
  assert.equal(matched.pageNumber, 2);
  assert.equal(matched.matchStrength, 'exact');
  assert.equal(matched.pageOffset, 0);
  // Leading ("Intro", "line", "Existing") and trailing ("patterns", "trailing", "noise") spans trimmed
  assert.deepEqual(matched.spanIndexes, [3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test('supports off-by-one page fallback with pageOffset while respecting allowPageFallback=false', () => {
  const pages = [
    { pageNumber: 1, spans: ['unrelated opening paragraph about datasets'] },
    { pageNumber: 4, spans: ['We prove', 'soundness', 'of the', 'ownership transfer', 'protocol here.'] },
  ];

  const blocked = matchPdfTextSpansForQaTarget(
    pages,
    {
      blockIds: [],
      pageNumber: 3,
      excerptText: 'soundness of the ownership transfer protocol',
      matchKind: 'quote',
    },
    { allowPageFallback: false },
  );
  assert.equal(blocked, null);

  const fallback = matchPdfTextSpansForQaTarget(pages, {
    blockIds: [],
    pageNumber: 3,
    excerptText: 'soundness of the ownership transfer protocol',
    matchKind: 'quote',
  });
  assert.ok(fallback);
  assert.equal(fallback.pageNumber, 4);
  assert.equal(fallback.matchStrength, 'exact');
  assert.equal(fallback.pageOffset, 1);

  const unrelated = matchPdfTextSpansForQaTarget(pages, {
    blockIds: [],
    pageNumber: 3,
    searchTerms: ['completely', 'missing', 'tokens'],
    matchKind: 'lexical',
  });
  assert.equal(unrelated, null);
});

test('parses both [[p.N|quote]] and [[第 N 页|quote]] anchors and generates stable anchorKeys', () => {
  const raw =
    '结论见 [[p.2|existing approaches struggle with]] 以及 [[第 5 页|memory ownership transfer]]。';
  const anchors = extractAllQaSourceAnchors(raw);
  assert.equal(anchors.length, 2);
  assert.equal(anchors[0].pageNumber, 2);
  assert.equal(anchors[0].anchorKey, buildQaAnchorKey(2, 'existing approaches struggle with'));
  assert.equal(anchors[1].pageNumber, 5);
  assert.equal(anchors[1].anchorKey, buildQaAnchorKey(5, 'memory ownership transfer'));

  const injected = injectQaSourceAnchorLinks(raw);
  assert.match(injected, /\[p\.2\]\(#pq-src-2-/);
  assert.match(injected, /\[p\.5\]\(#pq-src-5-/);
  assert.equal(stripQaSourceAnchors(raw), '结论见 以及。');

  const hrefMatch = injected.match(/\((#pq-src-5-[^)]+)\)/);
  assert.ok(hrefMatch?.[1]);
  const parsed = parseQaSourceAnchorHref(hrefMatch[1]);
  assert.deepEqual(parsed, {
    pageNumber: 5,
    quote: 'memory ownership transfer',
    anchorKey: buildQaAnchorKey(5, 'memory ownership transfer'),
  });
});

test('buildBuddyPageLinkIndex and findBuddyMatchesForPdfSelection index anchors, citations, page mentions, and user quotes', () => {
  const messages: DocumentChatMessage[] = [
    {
      id: 'u1',
      role: 'user',
      content: '解释一下这段',
      createdAt: 1,
      attachments: [
        {
          id: 'att-q1',
          kind: 'quote',
          name: '摘录',
          size: 40,
          textContent: 'Every concurrent execution refines the sequential specification.',
          pdfLocation: { pageNumber: 3 },
        },
      ],
    },
    {
      id: 'a1',
      role: 'assistant',
      content:
        '这段证明线性一致性 [[p.3|concurrent execution refines the sequential]]，也参考了第 6 页的实验表。',
      createdAt: 2,
      citations: [
        {
          id: 'cite:1',
          label: '1',
          sourceType: 'page',
          pageIndex: 4,
          previewText: 'Table 2 reports 94.4% automated discharge rate with Z3.',
        },
      ],
    },
    {
      id: 'a2',
      role: 'assistant',
      content: '引言提出 VerifAST 来验证无锁队列 [[第 1 页|compositional separation logic framework]]。',
      createdAt: 3,
    },
  ];

  const byPage = buildBuddyPageLinkIndex(messages);
  assert.equal(byPage.get(1)?.length, 1);
  assert.equal(byPage.get(1)?.[0].kind, 'anchor');
  assert.equal(byPage.get(3)?.length, 2); // user-quote + anchor (different kinds/anchorKeys)
  assert.equal(byPage.get(5)?.[0].kind, 'citation');
  assert.equal(byPage.get(6)?.[0].kind, 'page-mention');

  // Exact anchor quote match
  const m1 = findBuddyMatchesForPdfSelection(
    messages,
    1,
    'We introduce a compositional separation logic framework for queues.',
  );
  assert.ok(m1);
  assert.equal(m1.messageId, 'a2');
  assert.equal(m1.anchorKey, buildQaAnchorKey(1, 'compositional separation logic framework'));

  // Citation preview match
  const m2 = findBuddyMatchesForPdfSelection(
    messages,
    5,
    'Table 2 reports 94.4% automated discharge rate with Z3.',
  );
  assert.ok(m2);
  assert.equal(m2.messageId, 'a1');

  // User quote attachment match
  const m3 = findBuddyMatchesForPdfSelection(
    messages,
    3,
    'Every concurrent execution refines the sequential specification.',
  );
  assert.ok(m3);
  assert.equal(m3.messageId, 'a1');

  // Very short selection rejected
  assert.equal(findBuddyMatchesForPdfSelection(messages, 1, 'hi'), null);
});
