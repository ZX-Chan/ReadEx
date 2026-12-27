import test from 'node:test';
import assert from 'node:assert/strict';
import { measureGraphCard, spaceGraphCards } from '../src/features/graph/graphCards.ts';
import {
  buildCardNodeLabel,
  buildFallbackRelatedWorkOutline,
  buildMatrixMarkdown,
  matrixEvidence,
  buildRelatedWorkPrompt,
  buildTimelineData,
  computeEgoNeighborhood,
  extractMatrixRow,
  formatVenueBadge,
  parseMatrixAiResponse,
} from '../src/features/graph/graphUtils.ts';
import type { KnowledgeGraphSnapshot } from '../src/types/knowledgeGraph.ts';
import type { LiteratureCategory, LiteraturePaper } from '../src/types/library.ts';

test('measured labels keep CJK, words, metadata and surrogate pairs inside their cards', () => {
  const label = '2025 · SIGIR\n多模态文献的检索与核验 🧪 Research with VeryLongUnbrokenIdentifiers';
  const width = (line: string) => Array.from(line).reduce((n, c) => n + (c.charCodeAt(0) > 127 ? 12 : 6), 0);
  const card = measureGraphCard(label, width, 88);
  const lines = card.cardLabel.split('\n');
  assert.equal(lines[0], '2025 · SIGIR');
  assert.equal(card.cardLabel.replace(/\s/g, ''), label.replace(/\s/g, ''));
  assert.ok(lines.every(line => width(line) <= 88 && width(line) <= card.cardWidth));
  assert.equal(card.cardHeight, lines.length * 16);
  assert.ok(measureGraphCard('', width, 100).cardHeight > 0);
});

test('small graph layout separates overlapping cards without mutating the source', () => {
  for (const count of [0, 1, 12, 64]) {
    const cards = Array.from({ length: count }, (_, i) => ({
      x: count < 20 ? 0 : i % 6, y: count < 20 ? 0 : i % 3,
      width: 120 + (i % 7) * 14, height: i % 2 ? 64 : 42,
    }));
    const initial = structuredClone(cards);
    const placed = spaceGraphCards(cards, count < 20 ? 0 : 1.8);
    assert.deepEqual(cards, initial);
    assert.equal(placed.length, count);
    for (const [i, a] of placed.entries()) {
      for (const b of placed.slice(0, i)) {
        assert.ok(Math.abs(a.x - b.x) >= (a.width + b.width) / 2 ||
          Math.abs(a.y - b.y) >= (a.height + b.height) / 2);
      }
    }
  }
});

test('matrix results are tied to the selected papers, order, locale and input excerpts', () => {
  const a = makePaper({ id: 'a' });
  const b = makePaper({ id: 'b', abstractText: '' });
  const c = makePaper({ id: 'c' });
  const evidence = matrixEvidence([a, b], 'zh-CN');
  assert.equal(evidence.metadataOnly, 1);
  assert.notEqual(evidence.key, matrixEvidence([a, c], 'zh-CN').key);
  assert.notEqual(evidence.key, matrixEvidence([b, a], 'zh-CN').key);
  assert.notEqual(evidence.key, matrixEvidence([a, b], 'en-US').key);
  assert.notEqual(evidence.key, matrixEvidence([a, { ...b, userNote: 'new evidence' }], 'zh-CN').key);
  assert.equal(evidence.key, matrixEvidence([{ ...a, isFavorite: true }, b], 'zh-CN').key);
  assert.equal(matrixEvidence(Array.from({ length: 15 }, (_, i) => makePaper({ id: String(i) })), 'zh-CN').count, 12);
});

function makePaper(overrides: Partial<LiteraturePaper>): LiteraturePaper {
  return {
    id: overrides.id ?? 'p1',
    title: overrides.title ?? 'Verified Software Toolchain for C',
    year: overrides.year ?? '2024',
    publication: overrides.publication ?? 'CAV',
    doi: null,
    url: null,
    abstractText:
      overrides.abstractText ??
      'Existing verification tools suffer from high proof effort. We propose an automated tactic synthesis framework. Experiments on 120 C benchmarks achieve 89% automation. However, pointer aliasing overhead remains a limitation.',
    keywords: overrides.keywords ?? ['formal verification', 'Coq'],
    importedAt: 1,
    updatedAt: 1,
    lastReadAt: null,
    readingProgress: 0,
    isFavorite: false,
    userNote: null,
    aiSummary: overrides.aiSummary ?? null,
    citation: null,
    source: 'local',
    sortOrder: 0,
    authors: overrides.authors ?? [
      { id: 'a1', name: 'Alice Chen', givenName: 'Alice', familyName: 'Chen', sortOrder: 0 },
    ],
    tags: overrides.tags ?? [{ id: 't1', name: 'Proof Automation', color: null }],
    categoryIds: overrides.categoryIds ?? ['cat1'],
    attachments: [],
  };
}

test('formatVenueBadge and buildCardNodeLabel format year, venue, and CCF tier cleanly', () => {
  const paper = makePaper({ year: '2025', publication: 'Proceedings of CAV 2025' });
  const badge = formatVenueBadge(paper);
  assert.equal(badge.year, '2025');
  assert.equal(badge.venue, 'CAV');
  assert.equal(badge.ccfTier, 'A');
  assert.equal(badge.compactBadge, '2025 · CAV · CCF-A');

  const cardLabel = buildCardNodeLabel(
    { id: 'paper:p1', type: 'paper', label: 'Verified Software Toolchain for C', paperId: 'p1' },
    paper,
  );
  assert.ok(cardLabel.startsWith('2025 · CAV · CCF-A\n'));
  assert.ok(cardLabel.includes('Verified Software Toolchain'));
});

test('computeEgoNeighborhood accurately separates 1-hop and 2-hop neighbors with reasons', () => {
  const snapshot: KnowledgeGraphSnapshot = {
    generatedAt: 1,
    nodes: [
      { id: 'paper:p1', type: 'paper', label: 'Center Paper', paperId: 'p1' },
      { id: 'paper:p2', type: 'paper', label: 'Direct Citation', paperId: 'p2' },
      { id: 'paper:p3', type: 'paper', label: 'Second Hop Paper', paperId: 'p3' },
      { id: 'paper:p4', type: 'paper', label: 'Unrelated Paper', paperId: 'p4' },
    ],
    edges: [
      {
        id: 'e1',
        source: 'paper:p1',
        target: 'paper:p2',
        type: 'paper_cites_paper',
        label: 'cites',
        description: 'Extends separation logic rules',
      },
      {
        id: 'e2',
        source: 'paper:p2',
        target: 'paper:p3',
        type: 'co_author',
        label: 'Alice Chen',
      },
    ],
  };

  const ego1 = computeEgoNeighborhood(snapshot, 'paper:p1', 1, 'zh-CN');
  assert.ok(ego1);
  assert.deepEqual([...ego1.hop1NodeIds], ['paper:p2']);
  assert.equal(ego1.hop2NodeIds.size, 0);
  assert.equal(ego1.neighbors.length, 1);
  assert.equal(ego1.neighbors[0].edges[0].reason, 'Extends separation logic rules');

  const ego2 = computeEgoNeighborhood(snapshot, 'paper:p1', 2, 'zh-CN');
  assert.ok(ego2);
  assert.deepEqual([...ego2.hop1NodeIds], ['paper:p2']);
  assert.deepEqual([...ego2.hop2NodeIds], ['paper:p3']);
  assert.equal(ego2.egoNodeIds.has('paper:p4'), false);
  const hop2Neighbor = ego2.neighbors.find((n) => n.node.id === 'paper:p3');
  assert.ok(hop2Neighbor);
  assert.equal(hop2Neighbor.hop, 2);
  assert.equal(hop2Neighbor.viaNodeLabel, 'Direct Citation');
});

test('buildTimelineData groups papers into chronological swimlanes and preserves links', () => {
  const categories: LiteratureCategory[] = [
    {
      id: 'cat1',
      name: 'Proof Assistants',
      parentId: null,
      sortOrder: 0,
      isSystem: false,
      systemKey: null,
      createdAt: 1,
      updatedAt: 1,
      paperCount: 2,
    },
    {
      id: 'cat2',
      name: 'LLM Synthesis',
      parentId: null,
      sortOrder: 1,
      isSystem: false,
      systemKey: null,
      createdAt: 1,
      updatedAt: 1,
      paperCount: 1,
    },
  ];
  const papers = [
    makePaper({ id: 'p1', title: 'VST 2021', year: '2021', categoryIds: ['cat1'] }),
    makePaper({ id: 'p2', title: 'VST 2024', year: '2024', categoryIds: ['cat1'] }),
    makePaper({ id: 'p3', title: 'AI4Formal 2025', year: '2025', categoryIds: ['cat2'] }),
  ];
  const edges = [
    {
      id: 'e1',
      source: 'paper:p2',
      target: 'paper:p1',
      type: 'paper_cites_paper' as const,
      label: 'cites',
    },
  ];

  const data = buildTimelineData(papers, categories, edges, 'category', false, '', 'zh-CN');
  assert.deepEqual(data.years, ['2021', '2024', '2025']);
  assert.equal(data.lanes.length, 2);
  assert.equal(data.lanes[0].name, 'Proof Assistants');
  assert.equal(data.lanes[0].totalCount, 2);
  assert.equal(data.links.length, 1);
  assert.equal(data.itemsById.get('p2')?.relationCount, 1);
});

test('extractMatrixRow, parseMatrixAiResponse, and buildMatrixMarkdown work end-to-end', () => {
  const p1 = makePaper({ id: 'p1', title: 'Paper A', year: '2023', publication: 'ICSE' });
  const p2 = makePaper({ id: 'p2', title: 'Paper B | Extended', year: '2025', publication: 'PLDI' });

  const baseRow = extractMatrixRow(p1, undefined, 'en-US');
  assert.ok(baseRow.problem.toLowerCase().includes('verification'));
  assert.ok(baseRow.method.toLowerCase().includes('propose'));
  assert.ok(baseRow.benchmark.toLowerCase().includes('benchmark'));
  assert.ok(baseRow.limitations.toLowerCase().includes('limitation'));

  const aiRaw = [
    '```json',
    JSON.stringify({
      rows: [
        {
          paperId: 'p1',
          problem: 'High manual proof effort',
          method: 'Symbolic tactic synthesis',
          benchmark: '120 C programs (89%)',
          limitations: 'Pointer aliasing cost',
        },
      ],
      synthesis: 'Both papers advance automated verification, with Paper B scaling further.',
    }),
    '```',
  ].join('\n');

  const parsed = parseMatrixAiResponse(aiRaw, new Set(['p1', 'p2']));
  assert.equal(parsed.rows.p1?.method, 'Symbolic tactic synthesis');
  assert.ok(parsed.synthesis.includes('Paper B'));

  const row1 = extractMatrixRow(p1, { ...parsed.rows.p1, aiEnhanced: true }, 'zh-CN');
  const row2 = extractMatrixRow(p2, undefined, 'zh-CN');
  const md = buildMatrixMarkdown([row1, row2], parsed.synthesis, 'zh-CN');
  assert.ok(md.includes('# 文献对比矩阵'));
  assert.ok(md.includes('Paper B \\| Extended'));
  assert.ok(md.includes('Symbolic tactic synthesis'));
  assert.ok(md.includes('## AI 综合对比与研究空白'));
});

test('buildRelatedWorkPrompt and fallback outline include center and hop neighbors', () => {
  const p1 = makePaper({ id: 'p1', title: 'Main Paper' });
  const p2 = makePaper({ id: 'p2', title: 'Prior Work' });
  const snapshot: KnowledgeGraphSnapshot = {
    generatedAt: 1,
    nodes: [
      { id: 'paper:p1', type: 'paper', label: 'Main Paper', paperId: 'p1' },
      { id: 'paper:p2', type: 'paper', label: 'Prior Work', paperId: 'p2' },
    ],
    edges: [
      { id: 'e1', source: 'paper:p1', target: 'paper:p2', type: 'paper_cites_paper', label: 'cites' },
    ],
  };
  const ego = computeEgoNeighborhood(snapshot, 'paper:p1', 1, 'zh-CN')!;
  const paperMap = new Map([
    ['p1', p1],
    ['p2', p2],
  ]);

  const prompt = buildRelatedWorkPrompt({
    centerNode: snapshot.nodes[0],
    centerPaper: p1,
    ego,
    paperById: paperMap,
    locale: 'zh-CN',
  });
  assert.ok(prompt.systemContext.includes('Main Paper'));
  assert.ok(prompt.systemContext.includes('Prior Work'));
  assert.ok(prompt.userPrompt.includes('Related Work'));

  const fallback = buildFallbackRelatedWorkOutline({
    centerNode: snapshot.nodes[0],
    centerPaper: p1,
    ego,
    paperById: paperMap,
    locale: 'zh-CN',
  });
  assert.ok(fallback.includes('# Related Work 提纲：Main Paper'));
  assert.ok(fallback.includes('Prior Work'));
});
