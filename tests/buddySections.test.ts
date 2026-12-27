import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBuddyIndex } from '../src/features/reader/buddyIndex.ts';
import { planBuddyTurn, type BuddyTurn } from '../src/features/reader/buddyContext.ts';
import { inferPdfSections, type PdfSection } from '../src/features/pdf/pdfNavigation.ts';
import { collectSectionEvidence, overlappingSections, sectionRanges } from '../src/features/reader/buddySections.ts';

const index = buildBuddyIndex([
  '# Page 1\nAbstract\nOutside the selected sections.\n1 Introduction\nDo not send this paragraph.',
  '# Page 2\n2 Method\n2.1 Prior\nThe score has a position prior. ' + 'A long background sentence. '.repeat(420),
  '# Page 3\n2.2 Inference\nWe estimate coefficients with isotonic calibration.\n3 Experiments\nUnrelated benchmark.',
  '# Page 5\n4 Ablation study\nRemoving this term lowers recall by twelve points.\n5 Limitations\nPrivate placeholder.',
].join('\n'));
const outline = inferPdfSections(index);
const ranges = sectionRanges(index, outline);
const byTitle = (title: string) => ranges.get(outline.find(section => section.title === title)!)!;
const comparison = [byTitle('2 Method'), byTitle('4 Ablation study')];
const base: BuddyTurn = {
  index, sections: comparison, position: { page: 1 }, pinned: { page: 3 },
  scope: 'sections', history: [], question: 'How is isotonic calibration used?', attachments: [],
};

test('two selected sections share a bounded text budget with physical page markers and no history', () => {
  const plan = planBuddyTurn({ ...base, history: [
    { id: 'one', role: 'user', createdAt: 1, content: 'History 1' },
    { id: 'two', role: 'assistant', createdAt: 2, content: 'History 2' },
  ] });
  assert.equal(plan.issue, undefined);
  assert.equal(plan.reading.scope, 'sections');
  assert.equal(plan.reading.page, 2);
  assert.deepEqual(plan.reading.pages, [2, 3, 5]);
  assert.equal(plan.reading.truncated, true);
  assert.ok(plan.reading.paperTokens <= 1800);
  assert.equal(plan.reading.historyTokens, 0);
  assert.deepEqual(plan.history, []);
  assert.match(plan.documentText, /# Page 2\n2 Method/);
  assert.match(plan.documentText, /isotonic calibration/);
  assert.match(plan.documentText, /# Page 5\n4 Ablation study\nRemoving this term/);
  assert.doesNotMatch(plan.documentText, /Outside|Unrelated|Experiments|Limitations|Private placeholder/);
  const replay = planBuddyTurn({ ...base, scope: 'auto', sections: undefined, replay: plan.reading, position: { page: 5 } });
  assert.equal(replay.documentText, plan.documentText);
  assert.equal(planBuddyTurn({ ...base, scope: 'page' }).reading.sections, undefined);
});

test('narrow subsections exclude parents, children cannot be double-counted, invalid selections fail closed', () => {
  const child = byTitle('2.1 Prior');
  const next = byTitle('2.2 Inference');
  assert.equal(overlappingSections(child, comparison[0]), true);
  assert.equal(overlappingSections(child, next), false);
  const single = planBuddyTurn({ ...base, sections: [child] });
  assert.ok(single.reading.paperTokens <= 1200);
  assert.match(single.documentText, /The score/);
  assert.doesNotMatch(single.documentText, /2 Method|isotonic|Experiments/);
  for (const sections of [[], [comparison[0], child], [...comparison, next], [{ ...child, start: 700000 }],
    [{ ...child, title: 'Mismatched PDF' }], [{ ...child, end: -1 }]]) {
    const plan = planBuddyTurn({ ...base, sections });
    assert.equal(plan.issue, 'unavailable-sections');
    assert.equal(plan.documentText, '');
  }
});

test('malformed saved comparisons do not crash, include history or widen the scope', () => {
  const reading = planBuddyTurn(base).reading;
  for (const invalid of ['oops', [null], 42, [{...comparison[0], title: ''}], Array(1)]) {
    const replay = { ...reading, sections: invalid as unknown as BuddyTurn['sections'] };
    const result = planBuddyTurn({ ...base, replay });
    assert.equal(result.issue, 'unavailable-sections');
    assert.deepEqual(result.reading.sections, []);
    assert.equal(result.documentText, '');
    assert.deepEqual(result.history, []);
  }
});

test('native heading offsets account for a missing number and never substitute an entire page', () => {
  const native: PdfSection[] = [
    { page: 3, depth: 0, title: 'Inference' }, { page: 3, depth: 0, title: 'Experiments' },
    { page: 5, depth: 0, title: 'No corresponding text' },
  ];
  const selected = sectionRanges(index, native);
  assert.equal(selected.has(native[2]), false);
  const result = collectSectionEvidence(index, [selected.get(native[0])!], '')!;
  assert.match(result.text, /2.2 Inference/);
  assert.doesNotMatch(result.text, /3 Experiments/);
});
