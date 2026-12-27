import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';

import { build } from 'esbuild';

async function loadQaSourceLinkage() {
  const outdir = await mkdtemp(join(tmpdir(), 'paperquay-qa-linkage-test-'));
  const outfile = join(outdir, 'qaSourceLinkage.mjs');

  await build({
    bundle: true,
    entryPoints: ['src/features/reader/qaSourceLinkage.ts'],
    format: 'esm',
    outfile,
    platform: 'node',
    sourcemap: false,
    write: true,
  });

  const mod = await import(pathToFileURL(outfile).href);
  await rm(outdir, { recursive: true, force: true });
  return mod as typeof import('../src/features/reader/qaSourceLinkage');
}

function makeBlock(
  blockId: string,
  pageIndex: number,
  blockIndex: number,
  content: string,
  type = 'text',
) {
  return {
    blockId,
    pageIndex,
    blockIndex,
    type,
    content,
    bbox: [50, 100 + blockIndex * 80, 500, 160 + blockIndex * 80] as [number, number, number, number],
  };
}

const SAMPLE_BLOCKS = [
  makeBlock(
    'p1-b1',
    0,
    0,
    'We introduce VerifAST, a compositional separation logic framework for verifying concurrent lock-free queues in VST.',
  ),
  makeBlock(
    'p2-b1',
    1,
    0,
    'Figure 3 illustrates the memory ownership transfer protocol across producer and consumer threads.',
  ),
  makeBlock(
    'p3-b1',
    2,
    0,
    'Theorem 1 (Linearizability): Every concurrent execution of enqueue and dequeue refines the sequential queue specification.',
  ),
  makeBlock(
    'p4-b1',
    3,
    0,
    'Table 2 reports the proof effort across 18 benchmark tasks, achieving a 94.4% automated discharge rate with Z3.',
  ),
];

const SAMPLE_TRANSLATIONS: Record<string, string> = {
  'p1-b1': '我们提出了 VerifAST，这是一个用于在 VST 中验证并发无锁队列的组合分离逻辑框架。',
  'p2-b1': '图 3 展示了生产者与消费者线程之间的内存所有权转移协议。',
  'p3-b1': '定理 1（线性一致性）：enqueue 和 dequeue 的每一次并发执行都精化了顺序队列规范。',
  'p4-b1': '表 2 报告了 18 个基准测试任务上的证明工作量，借助 Z3 达到了 94.4% 的自动消解率。',
};

test('resolves direct citation hover and inline citation labels to exact block IDs', async () => {
  const { buildQaSourceBlockIndex, resolveQaPassageToSourceTarget } = await loadQaSourceLinkage();
  const index = buildQaSourceBlockIndex(SAMPLE_BLOCKS as never, SAMPLE_TRANSLATIONS);
  const citations = [
    {
      id: 'cite:1',
      label: '1',
      sourceType: 'block' as const,
      blockId: 'p3-b1',
      pageIndex: 2,
      previewText: 'Theorem 1 (Linearizability)',
    },
    {
      id: 'cite:2',
      label: '2',
      sourceType: 'page' as const,
      pageIndex: 3,
      previewText: 'Table 2 reports the proof effort',
    },
  ];

  const direct = resolveQaPassageToSourceTarget({
    payload: {
      text: 'Theorem 1 (Linearizability)',
      citationLabels: ['1'],
      citations,
      directCitation: citations[0],
    },
    blocks: SAMPLE_BLOCKS as never,
    index,
  });
  assert.ok(direct);
  assert.equal(direct.matchKind, 'citation');
  assert.deepEqual(direct.blockIds, ['p3-b1']);

  const inline = resolveQaPassageToSourceTarget({
    payload: {
      text: '作者在 [1] 和 [2] 中分别给出了线性一致性证明与实验数据。',
      citationLabels: ['1', '2'],
      citations,
    },
    blocks: SAMPLE_BLOCKS as never,
    index,
  });
  assert.ok(inline);
  assert.equal(inline.matchKind, 'citation');
  assert.deepEqual(inline.blockIds, ['p3-b1', 'p4-b1']);
});

test('matches quoted English phrases from the paper', async () => {
  const { buildQaSourceBlockIndex, resolveQaPassageToSourceTarget } = await loadQaSourceLinkage();
  const index = buildQaSourceBlockIndex(SAMPLE_BLOCKS as never, SAMPLE_TRANSLATIONS);
  const result = resolveQaPassageToSourceTarget({
    payload: {
      text: '原文提到 "memory ownership transfer protocol" 用于协调多线程访问。',
    },
    blocks: SAMPLE_BLOCKS as never,
    index,
  });

  assert.ok(result);
  assert.equal(result.matchKind, 'quote');
  assert.deepEqual(result.blockIds, ['p2-b1']);
});

test('matches Chinese structural anchors (图 3 / 表 2) to corresponding blocks', async () => {
  const { buildQaSourceBlockIndex, resolveQaPassageToSourceTarget } = await loadQaSourceLinkage();
  const index = buildQaSourceBlockIndex(SAMPLE_BLOCKS as never, SAMPLE_TRANSLATIONS);

  const figMatch = resolveQaPassageToSourceTarget({
    payload: {
      text: '从图 3 可以看出，所有权在生产者和消费者之间安全移交。',
    },
    blocks: SAMPLE_BLOCKS as never,
    index,
  });
  assert.ok(figMatch);
  assert.equal(figMatch.matchKind, 'anchor');
  assert.deepEqual(figMatch.blockIds, ['p2-b1']);

  const tableMatch = resolveQaPassageToSourceTarget({
    payload: {
      text: '表 2 汇总了 18 个基准任务的结果，自动化率达到 94.4%。',
    },
    blocks: SAMPLE_BLOCKS as never,
    index,
  });
  assert.ok(tableMatch);
  assert.equal(tableMatch.matchKind, 'anchor');
  assert.deepEqual(tableMatch.blockIds, ['p4-b1']);
});

test('matches Chinese paraphrase against translated blocks via lexical overlap', async () => {
  const { buildQaSourceBlockIndex, resolveQaPassageToSourceTarget } = await loadQaSourceLinkage();
  const index = buildQaSourceBlockIndex(SAMPLE_BLOCKS as never, SAMPLE_TRANSLATIONS);
  const result = resolveQaPassageToSourceTarget({
    payload: {
      text: '该框架通过组合分离逻辑来验证并发无锁队列的正确性。',
    },
    blocks: SAMPLE_BLOCKS as never,
    index,
  });

  assert.ok(result);
  assert.equal(result.matchKind, 'lexical');
  assert.deepEqual(result.blockIds, ['p1-b1']);
});

test('suppresses false positives on generic AI conversational filler', async () => {
  const { buildQaSourceBlockIndex, resolveQaPassageToSourceTarget } = await loadQaSourceLinkage();
  const index = buildQaSourceBlockIndex(SAMPLE_BLOCKS as never, SAMPLE_TRANSLATIONS);
  const result = resolveQaPassageToSourceTarget({
    payload: {
      text: '总的来说，这篇论文的整体结构非常清晰，如果你需要进一步了解，我可以继续补充。',
    },
    blocks: SAMPLE_BLOCKS as never,
    index,
  });

  assert.equal(result, null);
});

test('falls back to pageNumber and excerptText on raw PDFs without MinerU blocks', async () => {
  const { buildQaSourceBlockIndex, resolveQaPassageToSourceTarget } = await loadQaSourceLinkage();
  const emptyIndex = buildQaSourceBlockIndex([], {});
  const citation = {
    id: 'cite:1',
    label: '1',
    sourceType: 'page' as const,
    pageIndex: 4,
    previewText: 'Every concurrent execution refines the sequential specification.',
  };

  const fromCitation = resolveQaPassageToSourceTarget({
    payload: {
      text: '见第 5 页说明 [1]。',
      citationLabels: ['1'],
      citations: [citation],
      directCitation: citation,
    },
    blocks: [],
    index: emptyIndex,
  });
  assert.ok(fromCitation);
  assert.equal(fromCitation.matchKind, 'citation');
  assert.deepEqual(fromCitation.blockIds, []);
  assert.equal(fromCitation.pageNumber, 5);
  assert.match(fromCitation.excerptText ?? '', /concurrent execution/);

  const fromQuote = resolveQaPassageToSourceTarget({
    payload: {
      text: '第 2 页中提到 "memory ownership transfer protocol" 非常关键。',
    },
    blocks: [],
    index: emptyIndex,
  });
  assert.ok(fromQuote);
  assert.equal(fromQuote.matchKind, 'quote');
  assert.equal(fromQuote.pageNumber, 2);
  assert.equal(fromQuote.excerptText, 'memory ownership transfer protocol');

  const fromChineseAnchor = resolveQaPassageToSourceTarget({
    payload: {
      text: '从图 3 可以看出，生产者和消费者之间的内存所有权转移非常清晰。',
    },
    blocks: [],
    index: emptyIndex,
  });
  assert.ok(fromChineseAnchor);
  assert.equal(fromChineseAnchor.matchKind, 'anchor');
  assert.ok(fromChineseAnchor.anchorPhrases?.includes('figure 3'));
  assert.ok(fromChineseAnchor.anchorPhrases?.includes('fig. 3'));

  const fromCrossLingualTerms = resolveQaPassageToSourceTarget({
    payload: {
      text: '作者提出使用 VerifAST 框架来验证并发队列，自动化率达到 94.4%。',
    },
    blocks: [],
    index: emptyIndex,
  });
  assert.ok(fromCrossLingualTerms);
  assert.equal(fromCrossLingualTerms.matchKind, 'lexical');
  assert.ok(fromCrossLingualTerms.searchTerms?.includes('verifast'));
  assert.ok(fromCrossLingualTerms.searchTerms?.includes('94.4%'));
});

test('matches Chinese AI explanation against untranslated English MinerU blocks via technical terms', async () => {
  const { buildQaSourceBlockIndex, resolveQaPassageToSourceTarget } = await loadQaSourceLinkage();
  const englishOnlyIndex = buildQaSourceBlockIndex(SAMPLE_BLOCKS as never, {});

  const result = resolveQaPassageToSourceTarget({
    payload: {
      text: '这篇论文的核心贡献是提出了 VerifAST 这样一个组合验证框架，专门用来处理 VST 里的并发无锁队列。',
    },
    blocks: SAMPLE_BLOCKS as never,
    index: englishOnlyIndex,
  });
  assert.ok(result);
  assert.deepEqual(result.blockIds, ['p1-b1']);
});

test('parses [[p.N|quote]] anchors and maps Chinese Introduction summary to exact PDF spans', async () => {
  const {
    injectQaSourceAnchorLinks,
    parseQaSourceAnchorHref,
    stripQaSourceAnchors,
    resolveQaPassageToSourceTarget,
    matchPdfTextSpansForQaTarget,
  } = await loadQaSourceLinkage();

  const rawAi =
    '论文在引言中指出，现有自动化验证工具在处理复杂指针别名时经常超时 [[p.1|existing verification tools frequently time out]]。';
  const injected = injectQaSourceAnchorLinks(rawAi);
  assert.match(injected, /\[p\.1\]\(#pq-src-1-/);
  assert.equal(
    stripQaSourceAnchors(rawAi),
    '论文在引言中指出，现有自动化验证工具在处理复杂指针别名时经常超时。',
  );

  const hrefMatch = injected.match(/\((#pq-src-[^)]+)\)/);
  assert.ok(hrefMatch?.[1]);
  const parsed = parseQaSourceAnchorHref(hrefMatch[1]);
  assert.deepEqual(parsed, {
    pageNumber: 1,
    quote: 'existing verification tools frequently time out',
    anchorKey: '1:existing verification tools frequently time out',
  });

  const target = resolveQaPassageToSourceTarget({
    payload: {
      text: '论文在引言中指出，现有自动化验证工具在处理复杂指针别名时经常超时',
      sourceAnchors: parsed ? [parsed] : [],
    },
    blocks: [],
    index: null,
  });
  assert.ok(target);
  assert.equal(target.pageNumber, 1);

  const pdfPages = [
    {
      pageNumber: 1,
      visible: true,
      spans: [
        '1 Introduction',
        'Formal verification of systems code remains challenging.',
        'In practice, existing verification tools frequently time out',
        'when reasoning about complex pointer aliasing in C.',
        'To address this limitation, we introduce VerifAST.',
      ],
    },
    {
      pageNumber: 2,
      visible: false,
      spans: [
        '2 Background',
        'Separation logic provides local reasoning about heap ownership.',
        'Figure 3: Memory ownership transfer protocol.',
      ],
    },
  ];

  const spanMatch = matchPdfTextSpansForQaTarget(pdfPages, target);
  assert.ok(spanMatch);
  assert.equal(spanMatch.pageNumber, 1);
  assert.deepEqual(spanMatch.spanIndexes, [2]);

  // Verify ubiquitous/generic terms do NOT falsely highlight random lines on raw PDFs
  const noisyTarget = resolveQaPassageToSourceTarget({
    payload: {
      text: '这段内容只是泛泛讨论 in the model data and set of results 的一般性结论。',
    },
    blocks: [],
    index: null,
  });
  assert.equal(matchPdfTextSpansForQaTarget(pdfPages, noisyTarget), null);
});
