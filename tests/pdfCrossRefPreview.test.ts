import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectPdfCrossRefInSpanText,
  resolvePdfCrossRefFromPageTexts,
  resolvePdfCrossRefTarget,
} from '../src/features/pdf/pdfCrossRefPreview.ts';
import type { PositionedMineruBlock } from '../src/types/reader.ts';

test('detectPdfCrossRefInSpanText detects Figure, Table, Equation, and citation references', () => {
  const fig = detectPdfCrossRefInSpanText('As shown in Fig. 3a, the latency drops sharply.');
  assert.ok(fig);
  assert.equal(fig.kind, 'figure');
  assert.equal(fig.number, '3a');

  const fullFig = detectPdfCrossRefInSpanText('See Figure 12 for details.');
  assert.ok(fullFig);
  assert.equal(fullFig.kind, 'figure');
  assert.equal(fullFig.number, '12');

  const tbl = detectPdfCrossRefInSpanText('Results are summarized in Table 2.');
  assert.ok(tbl);
  assert.equal(tbl.kind, 'table');
  assert.equal(tbl.number, '2');

  const eq = detectPdfCrossRefInSpanText('Substituting into Eq. (4) yields the bound.');
  assert.ok(eq);
  assert.equal(eq.kind, 'equation');
  assert.equal(eq.number, '4');

  const cite = detectPdfCrossRefInSpanText('Prior work [14] established this property.');
  assert.ok(cite);
  assert.equal(cite.kind, 'citation');
  assert.equal(cite.number, '14');
});

test('detectPdfCrossRefInSpanText ignores year-like brackets and plain text', () => {
  assert.equal(detectPdfCrossRefInSpanText('Published in [2024] at NeurIPS.'), null);
  assert.equal(detectPdfCrossRefInSpanText('This is an ordinary sentence with no references.'), null);
});

test('resolvePdfCrossRefTarget prefers caption blocks and pairs nearby figure image', () => {
  const blocks: PositionedMineruBlock[] = [
    {
      blockId: 'b1',
      type: 'text',
      pageIndex: 0,
      blockIndex: 0,
      content: 'In Figure 2 we illustrate the architecture.',
    },
    {
      blockId: 'b2',
      type: 'image',
      pageIndex: 2,
      blockIndex: 0,
      content: { image_source: { path: 'data:image/png;base64,abc' } },
    },
    {
      blockId: 'b3',
      type: 'caption',
      pageIndex: 2,
      blockIndex: 1,
      content: 'Figure 2: Overview of the proposed verification pipeline.',
    },
    {
      blockId: 'b4',
      type: 'text',
      pageIndex: 8,
      blockIndex: 0,
      content: '[14] A. Smith et al. Formal Verification of Compilers. POPL 2023.',
    },
  ];

  const figTarget = resolvePdfCrossRefTarget(
    { kind: 'figure', number: '2', label: 'Figure 2', rawMatch: 'Figure 2' },
    blocks,
    0,
  );
  assert.ok(figTarget);
  assert.equal(figTarget.pageNumber, 3);
  assert.equal(figTarget.blockId, 'b3');
  assert.equal(figTarget.imageUrl, 'data:image/png;base64,abc');
  assert.match(figTarget.snippet, /verification pipeline/i);

  const citeTarget = resolvePdfCrossRefTarget(
    { kind: 'citation', number: '14', label: '[14]', rawMatch: '[14]' },
    blocks,
    0,
  );
  assert.ok(citeTarget);
  assert.equal(citeTarget.pageNumber, 9);
  assert.equal(citeTarget.blockId, 'b4');
  assert.match(citeTarget.snippet, /Formal Verification of Compilers/);
});

test('resolvePdfCrossRefFromPageTexts resolves Figure, Table, Equation, and Citation on raw PDFs', () => {
  const pages = [
    { pageIndex: 0, text: 'In this paper we introduce Fig. 2 and Table 1, citing [14].' },
    { pageIndex: 2, text: 'Figure 2: End-to-end architecture of our verifier with symbolic execution.' },
    { pageIndex: 4, text: 'Table 1. Benchmark comparison across 50 verification tasks.' },
    { pageIndex: 5, text: 'We derive the invariant x + y <= z (4) under precondition P.' },
    { pageIndex: 9, text: 'References [14] B. Jones et al. Automated Proofs in Coq. PLDI 2024.' },
  ];

  const fig = resolvePdfCrossRefFromPageTexts(
    { kind: 'figure', number: '2', label: 'Figure 2', rawMatch: 'Fig. 2' },
    pages,
    0,
  );
  assert.ok(fig);
  assert.equal(fig.pageNumber, 3);
  assert.match(fig.snippet, /End-to-end architecture/i);

  const tbl = resolvePdfCrossRefFromPageTexts(
    { kind: 'table', number: '1', label: 'Table 1', rawMatch: 'Table 1' },
    pages,
    0,
  );
  assert.ok(tbl);
  assert.equal(tbl.pageNumber, 5);
  assert.match(tbl.snippet, /Benchmark comparison/i);

  const eq = resolvePdfCrossRefFromPageTexts(
    { kind: 'equation', number: '4', label: 'Eq. (4)', rawMatch: 'Eq. (4)' },
    pages,
    0,
  );
  assert.ok(eq);
  assert.equal(eq.pageNumber, 6);
  assert.match(eq.snippet, /x \+ y <= z \(4\)/);

  const cite = resolvePdfCrossRefFromPageTexts(
    { kind: 'citation', number: '14', label: '[14]', rawMatch: '[14]' },
    pages,
    0,
  );
  assert.ok(cite);
  assert.equal(cite.pageNumber, 10);
  assert.match(cite.snippet, /Automated Proofs in Coq/i);
});
