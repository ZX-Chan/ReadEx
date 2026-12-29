import test from 'node:test';
import assert from 'node:assert/strict';
import { readHeading, buildBuddyIndex, estimateTextTokens, excerptAttachedPdf, findReadingPassage, findTermOccurrences, readingFragments, tokenPrefix } from '../src/features/reader/buddyIndex.ts';
import { planBuddyTurn, type BuddyTurn } from '../src/features/reader/buddyContext.ts';
import { previousPageAnswer, searchBuddyChats } from '../src/features/reader/buddyHistory.ts';
import { loadStoredNumber } from '../src/features/reader/readerWorkspaceShared.ts';
import type { DocumentChatAttachment, DocumentChatMessage, DocumentChatSession } from '../src/types/reader.ts';

const fixture = [
  '# Page 1\nA Small Memory for Research\nAbstract\nWe present a local index.\n1 Introduction\nOur goal is to save context.',
  '# Page 2\n2 Method\n2.1 Focus score\nWe define the focus score as lexical relevance plus a position prior. The second term retains the reading position.',
  '# Page 3\nThe number of neighbors is seven for each collection.\n3 Evaluation\nWe use two datasets. Corpus A is public.',
  '# Page 5\n4 Ablation study\nRemoving the position prior decreases recall from 81% to 69%.',
  '# Page 6\n5 Conclusion\nThe proposed model works well on both tasks.',
  '# Page 7\nReferences\nPrior work in experimental retrieval.',
].join('\n\n');
const index = buildBuddyIndex(fixture);
const question = '这里的第二项有什么用？';
const turn = (changes: Partial<BuddyTurn> = {}) => planBuddyTurn({
  index, question, history: [], attachments: [], scope: 'auto',
  position: { page: 2, needle: 'We define the focus score' }, ...changes,
});
const first = turn();
const quote: DocumentChatAttachment = {
  id: 'q', name: 'quote', kind: 'quote', mimeType: 'text/plain', size: 10,
  textContent: 'Removing the position prior', summary: 'Duplicate caption', pdfLocation: { pageNumber: 5 },
};
const image: DocumentChatAttachment = {
  id: 'i', name: 'crop', kind: 'screenshot', mimeType: 'image/png', size: 40,
  dataUrl: 'data:image/png;base64,AA==', pdfLocation: { pageNumber: 4 },
};
const history: DocumentChatMessage[] = [
  { id: 'm1', role: 'user', content: question, createdAt: 1, attachments: [image] },
  { id: 'm2', role: 'assistant', content: '位置先验。[[p.2|the second term]]', createdAt: 2,
    qaContext: { origin: 'pdf-text', retrievalState: 'disabled', reading: first.reading },
    reasoningContent: 'private scratch text' },
];

test('initials in a byline are not appendix headings', () => {
  assert.equal(readHeading('A. Lin · S. Chen · M. Zhou'), undefined);
  assert.equal(readHeading('A. Lin, S. Chen and M. Zhou'), undefined);
  assert.equal(readHeading('A. Experimental Setup'), 'A. Experimental Setup');
});

test('PDF gaps stay intact and article titles are not lettered headings', () => {
  assert.deepEqual([...index.pages.keys()], [1, 2, 3, 5, 6, 7]);
  assert.equal(index.passages[0].heading, undefined);
  assert.equal(index.passages[1].heading, 'Abstract');
  assert.equal(findReadingPassage(index, 3, 'The number of neighbors')?.heading, '2.1 Focus score');
  assert.equal(findReadingPassage(index, 3, 'Corpus A')?.heading, '3 Evaluation');
  assert.equal(findReadingPassage(index, 4), undefined);
  assert.equal(findReadingPassage(index, 3, 'no match', .96)?.heading, '3 Evaluation');
});

test('nearby repetitive headers follow the current position instead of the first hit', () => {
  const doc = buildBuddyIndex('# Page 1\n1 Overview\nRepeated text\n2 Method\nRepeated text');
  assert.equal(findReadingPassage(doc, 1, 'Repeated text', .85)?.heading, '2 Method');
  assert.equal(findReadingPassage(doc, 1, 'Repeated text', .1)?.heading, '1 Overview');
});

test('repeated headers do not extend one section onto the next page', () => {
  const source = [1, 2, 3, 4].map(n =>
    '# Page ' + n + '\nRESEARCH NOTE ' + n + '\n' + n + ' Overview\nThis is section ' + n + '.\n' + n,
  ).join('\n\n');
  const doc = buildBuddyIndex(source);
  assert.deepEqual(turn({ index: doc, scope: 'section' }).reading.pages, [2]);
  assert.equal(doc.fullText, source);
  assert.doesNotMatch(doc.pages.get(2)!.text, /RESEARCH NOTE/);
});

test('local ranking expands Chinese queries on an English paper', () => {
  assert.equal(index.search('消融，去掉之后呢？')[0]?.page, 5);
  assert.equal(index.search('数据集')[0]?.page, 3);
  assert.equal(index.search('position prior', 1).length, 1);
  assert.deepEqual(index.search(''), []);
  const zh = buildBuddyIndex('# Page 1\n引言\n简单的背景概念。\n# Page 2\n第二章 实验\n消融实验对照结果。');
  assert.equal(zh.search('消融实验')[0]?.page, 2);
  assert.equal(findReadingPassage(zh, 2)?.heading, '第二章 实验');
});

test('parent headings retrieve the first subsection with evidence instead of a bare title', () => {
  const source = '# Page 1\nAbstract\nA controlled study.\n# Page 2\n3 Experiments\n\n3.1 Setup\nWe sample forty pairs.\n3.2 Analysis\nTwo pairs differ.';
  const doc = buildBuddyIndex(source);
  const hit = doc.search('Experiments', 1)[0];
  assert.equal(hit.heading, '3.1 Setup');
  assert.match(hit.text, /3 Experiments[\s\S]+forty pairs/);
  assert.doesNotMatch(hit.text, /Two pairs/);
  const result = turn({ index: doc, question: 'Compare p.1 and p.2' });
  assert.match(result.documentText, /forty pairs/);
  assert.equal(findReadingPassage(doc, 2, 'Two pairs')?.heading, '3.2 Analysis');
  assert.match(excerptAttachedPdf(source).text, /forty pairs/);
});

test('direct reading questions include an exact reading line and the correct section', () => {
  assert.equal(first.reading.source, 'viewport');
  assert.equal(first.reading.heading, '2.1 Focus score');
  assert.deepEqual(first.reading.pages, [2]);
  assert.match(first.content, /PDF page 2.*We define the focus score/);
  assert.match(first.documentText, /second term/);
  assert.ok(first.reading.estimatedInput > first.reading.paperTokens);
  assert.ok(first.reading.paperTokens < index.fullTokens);
});

test('follow-up keeps earlier focus while adding relevant ablation evidence', () => {
  const next = turn({ history, position: { page: 3 }, question: '那去掉第二项的消融结果呢？' });
  assert.equal(next.reading.page, 2);
  assert.equal(next.reading.source, 'previous');
  assert.ok(next.reading.pages.includes(5));
  assert.match(next.documentText, /81% to 69%/);
  assert.doesNotMatch(JSON.stringify(next.history), /base64|private scratch text/);
  assert.equal(turn({ history, position: { page: 3 }, question: '那这一页呢？' }).reading.page, 3);
  assert.equal(turn({ history, position: { page: 3 }, question: 'What about this formula?' }).reading.page, 3);
});

test('explicit pages and new selections take precedence over conversational heuristics', () => {
  const pinned = { page: 1 };
  assert.equal(turn({ pinned }).reading.source, 'pinned');
  assert.equal(turn({ pinned, history, attachments: [quote] }).reading.page, 5);
  assert.equal(turn({ pinned, attachments: [quote], question: '请解释第 3 页' }).reading.page, 3);
  const compare = turn({ question: 'Compare p.2 and page 5' });
  assert.equal(compare.reading.source, 'explicit');
  assert.ok(compare.reading.pages.includes(2));
  assert.ok(compare.reading.pages.includes(5));
  assert.equal(turn({ question: '第4页讲了什么' }).issue, 'missing-page');
});

test('auto follows cross-language identifiers to the actual target and its mentions without adding images', () => {
  const index = buildBuddyIndex([
    '# Page 1\nSee Fig. 1 for the overall trend. Table 2 shows the baseline.',
    '# Page 2\nIntroduction\nAn unrelated introduction.',
    '# Page 3\nFigure 1. Accuracy grows with context.',
    '# Page 4\nTable 2: Recall by model.\nBaseline 69\nFull 81',
    '# Page 7\ns = a + bx (3)',
    '# Page 85\nReferences\n[12] Facts and figures. 2024.',
  ].join('\n\n'));
  const plan = turn({ index, question: '对比图１和表 2 的结果，式（3）与文献 [12] 有什么关系？' });
  assert.deepEqual(plan.references.map(r => r.page), [3, 4, 7, 85]);
  assert.deepEqual(plan.reading.pages, [1, 3, 4, 7, 85]);
  assert.equal(plan.reading.page, 3);
  assert.match(plan.content, /Figure 1 \(p.3\).*Table 2 \(p.4\)/);
  assert.match(plan.documentText, /Full 81/);
  assert.doesNotMatch(plan.documentText, /unrelated introduction/);
  assert.ok(plan.reading.paperTokens <= 1700);
  assert.equal(plan.reading.imageCount, 0);
  assert.deepEqual(plan.attachments, []);
  assert.deepEqual(turn({ index, question: '图 99' }).references, []);
});

test('named references respect explicit user choices, resolve nearby duplicates and stay within the auto budget', () => {
  const index = buildBuddyIndex([
    '# Page 1\nFigure 1. First diagram.',
    '# Page 5\nEarlier material.',
    '# Page 20\nMethod\nOur experiment.',
    '# Page 21\nFigure 1. Another diagram.\n' + 'Description '.repeat(500),
    '# Page 22\nTable 2: Scores.\n' + 'Full 95 '.repeat(1000),
  ].join('\n\n'));
  const question = '解释图 1 和表 2';
  const task = { index, question, position: { page: 20 } };
  const plan = turn(task);
  assert.equal(plan.reading.page, 21);
  assert.ok(plan.reading.pages.includes(22));
  assert.ok(!plan.reading.pages.includes(1));
  assert.ok(plan.reading.paperTokens <= 1700);
  assert.equal(turn({ ...task, pinned: { page: 5 } }).reading.page, 5);
  assert.equal(turn({ ...task, attachments: [quote] }).reading.page, 5);
  assert.equal(turn({ ...task, question: '第1页的图1' }).reading.page, 1);
  for (const scope of ['page','section','passage','attachments','full'] as const) {
    assert.deepEqual(turn({ ...task, scope }).references, []);
  }
});

test('Chinese and English lists, ranges and spaced references select each named PDF page', () => {
  for (const question of ['第 2、3 页', '第２页和第３页', '第 2 至 3 页', '第 2 页到第 3 页', 'pp. 2–3', 'pages 2 and 3']) {
    const plan = turn({ position: { page: 7 }, question });
    assert.equal(plan.reading.page, 2, question);
    assert.deepEqual(plan.reading.pages, [2, 3], question);
  }
  assert.deepEqual(turn({ question: '对比第 2、5 页' }).reading.pages, [2, 5]);
  assert.equal(turn({ question: 'Compare pages 3 to 5' }).issue, 'missing-page');
  assert.equal(turn({ question: '对比第 5-2 页' }).issue, 'missing-page');
  assert.equal(turn({ question: '表 2 里第 3 项比第 1 项强吗？' }).reading.source, 'viewport');
});

test('an explicit request reserves at least one passage per page and checks its range locally', () => {
  const pages = Array.from({ length: 12 }, (_, i) => '# Page ' + (i + 1) + '\n' + ('Observation ' + i + '. ').repeat(200));
  const source = buildBuddyIndex(pages.join('\n\n'));
  const plan = turn({ index: source, question: '对比第2到9页' });
  assert.equal(plan.issue, undefined);
  assert.deepEqual(plan.reading.pages, [2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(plan.reading.paperTokens < 2900);
  const tooMany = turn({ index: source, question: '第1至99999页' });
  assert.equal(tooMany.issue, 'too-many-pages');
  assert.equal(tooMany.documentText, '');
  assert.equal(turn({ index: source, question: '第1至12页', scope: 'full' }).issue, undefined);
});

test('manual page, section and full scopes stay distinct and replay restores original location', () => {
  const page = turn({ question: '第 5 页呢？', scope: 'page' });
  assert.deepEqual(page.reading.pages, [2]);
  assert.doesNotMatch(page.documentText, /neighbors|Ablation/);
  const section = turn({ scope: 'section' });
  assert.deepEqual(section.reading.pages, [2, 3]);
  assert.match(section.documentText, /neighbors/);
  assert.doesNotMatch(section.documentText, /Evaluation|datasets/);
  const replay = turn({ replay: section.reading, position: { page: 6 } });
  assert.equal(replay.documentText, section.documentText);
  const full = turn({ scope: 'full' });
  assert.equal(full.documentText, fixture);
  assert.equal(full.reading.paperTokens, index.fullTokens);
  assert.equal(turn({ scope: 'section', position: { page: 1 } }).issue, 'missing-section');
});

test('attachments-only input excludes PDF text, captions duplicated by quotes and prior messages', () => {
  const only = turn({ scope: 'attachments', history, attachments: [image, quote] });
  assert.equal(only.documentText, '');
  assert.equal(only.reading.paperTokens, 0);
  assert.equal(only.reading.imageCount, 1);
  assert.equal(only.reading.historyTokens, 0);
  assert.deepEqual(only.history, []);
  assert.equal(only.attachments[1].summary, undefined);
  assert.equal(quote.summary, 'Duplicate caption');
  assert.equal(turn({ scope: 'attachments' }).issue, 'no-attachments');
});

test('an edited question can retarget a page while a replay keeps the original location', () => {
  const replay = first.reading;
  assert.equal(turn({ replay, position: { page: 3 } }).reading.page, 2);
  const changed = turn({ replay, question: '第 5 页的结果如何？' });
  assert.equal(changed.reading.page, 5);
  assert.match(changed.documentText, /81% to 69%/);
  assert.equal(turn({ question: 'Compare p.3 and page 99', attachments: [quote] }).issue, 'missing-page');
  assert.equal(turn({ question: '看一下第4页', attachments: [image] }).issue, undefined);
});

test('a replay with an expired image or clipped quote is blocked before paying for an answer', () => {
  const missing = { ...image, dataUrl: undefined };
  assert.equal(turn({ attachments: [missing, quote] }).issue, 'missing-material');
  assert.equal(turn({ scope: 'attachments', attachments: [missing] }).issue, 'missing-material');
  assert.equal(turn({ attachments: [{ ...quote, summary: 'short…', textContent: undefined }] }).issue, 'missing-material');
  const privateTitle = 'Long private title'.repeat(10);
  assert.equal(turn({ scope: 'attachments', attachments: [quote], title: privateTitle }).reading.estimatedInput,
    turn({ scope: 'attachments', attachments: [quote] }).reading.estimatedInput);
});

test('blank and scanned pages request a crop instead of silently using unrelated pages', () => {
  const empty = buildBuddyIndex('');
  assert.equal(turn({ index: empty }).issue, 'no-text');
  assert.equal(turn({ position: { page: 4 } }).issue, 'missing-page');
  for (const source of [empty, index]) {
    const plan = turn({ index: source, question: '消融实验呢？', attachments: [image], history });
    assert.equal(plan.issue, undefined);
    assert.equal(plan.reading.scope, 'attachments');
    assert.equal(plan.documentText, '');
    assert.deepEqual(plan.history, []);
  }
});

test('history is bounded even with mixed scripts, long answers and many turns', () => {
  const longText = '汉字'.repeat(1000) + 'abcd '.repeat(4000);
  const longHistory = [...Array.from({ length: 12 }, () => history).flat(), history[0], { ...history[1], content: longText }];
  const plan = turn({ history: longHistory });
  assert.ok(plan.reading.historyTokens <= 1600);
  assert.equal(plan.history.length, 2);
  assert.match(plan.history[1].content, /…$/);
  assert.equal(turn({ history: longHistory.slice(0, -2) }).history.length, 6);
  assert.equal(longHistory[longHistory.length - 1].content, longText);
  assert.equal(tokenPrefix('a📖中文', 2), 'a📖');
});

test('large papers respect scope budgets and overview coverage includes late conclusions', () => {
  const huge = buildBuddyIndex([
    '# Page 1\nAbstract\nAn initial observation.',
    '# Page 2\n2 Method\n' + '相似性按词频和位置计算。'.repeat(1500),
    '# Page 3\n3 Results\nThe test scores differ by 5%.',
    '# Page 4\n4 Conclusion\nThe approach is useful for a subset of problems.',
  ].join('\n\n'));
  for (const [scope, budget] of [['auto', 1000], ['page', 4000], ['section', 4500]] as const) {
    const result = turn({ index: huge, scope, position: { page: 2, ratio: .5 } });
    assert.ok(result.reading.paperTokens <= budget);
    assert.equal(result.reading.truncated, true);
    assert.equal(estimateTextTokens(result.documentText), result.reading.paperTokens);
  }
  const overview = turn({ index: huge, question: '概括这篇论文的核心贡献' });
  assert.ok(overview.reading.paperTokens <= 2900);
  assert.ok(overview.reading.pages.includes(1));
  assert.ok(overview.reading.pages.includes(4));
});

test('attached PDF excerpts preserve provenance, stay bounded and skip references', () => {
  const appendix = Array.from({ length: 90 }, (_, i) => '# Page ' + (i + 8) + '\nReferences\n' + 'noise '.repeat(600));
  const excerpt = excerptAttachedPdf([fixture, ...appendix].join('\n\n'));
  assert.ok(estimateTextTokens(excerpt.text) <= 1400);
  assert.ok(excerpt.pages.includes(2) && excerpt.pages.includes(5));
  assert.match(excerpt.text, /\[Attached PDF, page 5\]/);
  assert.doesNotMatch(excerpt.text, /# Page|noise/);
  assert.equal(excerptAttachedPdf('   ').text, '');
  const pdf: DocumentChatAttachment = {
    id: 'pdf', kind: 'file', name: 'other.pdf', mimeType: 'application/pdf', size: 1000,
    textContent: excerpt.text, summary: 'PDF excerpts',
  };
  const plan = turn({ attachments: [pdf] });
  assert.match(plan.content, /by attachment name/);
  assert.equal(plan.issue, undefined);
  assert.equal(turn({ attachments: [{ ...pdf, textContent: undefined }] }).issue, 'missing-material');
});

test('term trace preserves word boundaries, symbols and metacharacters', () => {
  const doc = buildBuddyIndex('# Page 1\nThe usual scale and block. f(x) is used here.\n# Page 3\nLet k denote size and λ = 2. We define f(x) = 2x.');
  assert.equal(findTermOccurrences(doc, 'k')[0].page, 3);
  assert.equal(findTermOccurrences(doc, 'λ')[0].definition, true);
  assert.deepEqual(findTermOccurrences(doc, 'f(x)').map(x => x.page), [1, 3]);
  assert.deepEqual(findTermOccurrences(doc, '.*'), []);
  assert.deepEqual(findTermOccurrences(doc, ''), []);
});

test('trace avoids chopped English context, respects acronym case and marks the matching words', () => {
  const doc = buildBuddyIndex('# Page 1\nTitle of the paper\nAbstract\nMOVE is a baseline. Experiments may move on.\n# Page 3\nWe move quickly.\n# Page 4\nFirst sentence. We use MOVE twice. Last sentence.');
  const hits = findTermOccurrences(doc, 'MOVE');
  assert.deepEqual(hits.map(hit => hit.quote), ['MOVE is a baseline.', 'We use MOVE twice.']);
  for (const hit of hits) assert.equal(hit.quote.slice(hit.matchOffset, hit.matchOffset + hit.match.length), 'MOVE');
  assert.equal(findTermOccurrences(buildBuddyIndex('我们研究阅 读 体 验。'), '阅读体验')[0].match, '阅读体验');
});

test('passage scope keeps one short run, supports pinning and replay, never includes an adjacent paragraph or history', () => {
  const source = '# Page 4\n2 Method\nThis is outside the interest area.\n' +
    'The target passage crosses\na real line wrap.\nAnother paragraph about medication.\n' +
    '一个只用于验证长句子分段的中文片段。'.repeat(75) + '\n# Page 5\nOther page.';
  const doc = buildBuddyIndex(source);
  const focus = { page: 4, needle: 'a real line wrap' };
  const settings: Partial<BuddyTurn> = { index: doc, scope: 'passage', position: focus, history };
  const result = turn(settings);
  assert.equal(result.documentText, '# Page 4\nThe target passage crosses\na real line wrap.');
  assert.deepEqual(result.reading.pages, [4]);
  assert.equal(result.reading.passageNumber, 2);
  assert.equal(result.fragment?.number, 2);
  assert.equal(result.fragment?.previous.text, '2 Method\nThis is outside the interest area.');
  assert.equal(result.fragment?.next.text, 'Another paragraph about medication.');
  assert.deepEqual(result.history, []);
  assert.equal(result.reading.historyTokens, 0);
  assert.doesNotMatch(result.content, /target passage|Another paragraph|real line wrap/);
  const fragments = readingFragments(doc, 4);
  assert.ok(fragments.length > 5);
  for (const part of fragments) {
    assert.ok(estimateTextTokens(part.text) <= 320);
    assert.equal(doc.pages.get(4)?.text.slice(part.start, part.start + part.text.length), part.text);
  }
  const pinned = { page: 4, offset: result.fragment!.next.start };
  const moved = turn({ ...settings, pinned, position: { page: 5 } });
  assert.equal(moved.documentText, '# Page 4\nAnother paragraph about medication.');
  assert.equal(moved.reading.source, 'pinned');
  assert.equal(turn({ ...settings, position: { page: 5 }, replay: result.reading }).documentText, result.documentText);
  const stale = turn({ ...settings, replay: { ...result.reading, offset: 1234567 } });
  assert.equal(stale.issue, 'missing-page');
  assert.equal(stale.documentText, '');
  assert.equal(turn({ ...settings, position: { page: 3 }, attachments: [image] }).issue, 'missing-page');
});

test('a repeated prompt on a different passage or selected chapter does not offer an unrelated answer', () => {
  const prompt = { ...history[0], attachments: [] };
  const reading = { ...first.reading, scope: 'passage' as const, offset: 50 };
  const reply = { ...history[1], qaContext: { ...history[1].qaContext!, reading } };
  const session = { id: 'chat', title: 'Q', createdAt: 1, updatedAt: 2, messages: [prompt, reply] };
  assert.equal(previousPageAnswer([session], 2, question, reading)?.message, reply.id);
  assert.equal(previousPageAnswer([session], 2, question, { ...reading, offset: 120 }), undefined);
  assert.equal(previousPageAnswer([session], 2, question, first.reading), undefined);
  const method = { title: 'Method', startPage: 2, endPage: 2, start: 0, end: 50 };
  const study = { ...method, title: 'Ablation', startPage: 5, endPage: 5 };
  const comparison = { ...reading, scope: 'sections' as const, sections: [method, study], heading: 'Method · Ablation' };
  const paired = { ...session, messages: [prompt, { ...reply, qaContext: { ...reply.qaContext, reading: comparison } }] };
  assert.equal(previousPageAnswer([paired], 2, question, comparison)?.message, reply.id);
  assert.equal(previousPageAnswer([paired], 2, question, { ...comparison, sections: [method] }), undefined);
  assert.equal(searchBuddyChats([paired], 'p.5 Ablation')[0]?.messageId, reply.id);
});

test('duplicate question hints stay on the right page, exclude attachments and choose the most recent answer', () => {
  const session = { id: 'chat', messages: [{ ...history[0], attachments: [] }, history[1]] } as DocumentChatSession;
  const later = { ...session, id: 'newer', messages: [session.messages[0], { ...history[1], createdAt: 25, id: 'answer' }] };
  assert.equal(previousPageAnswer([session, later], 2, '这里的第二项有什么用?')?.message, 'answer');
  assert.equal(previousPageAnswer([session, later], 2)?.session, 'newer');
  assert.equal(previousPageAnswer([session], 3, question), undefined);
  assert.equal(previousPageAnswer([{ ...session, messages: history }], 2, question), undefined);
  assert.equal(previousPageAnswer([session], 2, '这里的第二项有什么用吗？'), undefined);
});

test('history search jumps to cited pages, quoted text and messages without searching reasoning', () => {
  const sessions: DocumentChatSession[] = [{
    id: 's', title: 'Prior', createdAt: 1, updatedAt: 2,
    messages: [...history, { id: 'm3', role: 'user', content: 'See this', createdAt: 3, attachments: [quote] }],
  }];
  const find = (q: string) => searchBuddyChats(sessions, q);
  assert.equal(find('p.2 位置')[0].messageId, 'm2');
  assert.equal(find('第 5 页')[0].messageId, 'm3');
  assert.equal(find('REMOVING')[0].messageId, 'm3');
  assert.equal(find('private scratch').length, 0);
  assert.equal(find('').length, 1);
});

test('missing, zero and invalid stored panel widths leave room for chat', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    for (const raw of [null, '0', '-1', 'bad', '380']) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: () => raw } });
      assert.equal(loadStoredNumber('width', 408), raw === '380' ? 380 : 408);
    }
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('guide resolves the pointed sentence across printed lines and keeps the original paper budget', () => {
  const source = '# Page 1\n2 Approach\nCalibration adjusts the score. We\nincorporate a position prior and measure\nhow much recall changes. Fig. 2 shows a 0.7 point gain.\n\nOther work.';
  const index = buildBuddyIndex(source);
  const position = { page: 1, needle: 'Calibration adjusts the score. We', guided: true, lineChar: 4 };
  const first = turn({ index, position });
  const second = turn({ index, position: { ...position, lineChar: 31 } });
  const middle = turn({ index, position: { ...position, needle: 'incorporate a position prior and measure' } });
  assert.equal(first.guideQuote?.text, 'Calibration adjusts the score.');
  assert.equal(second.guideQuote?.text, 'We incorporate a position prior and measure how much recall changes.');
  assert.deepEqual(middle.guideQuote, second.guideQuote);
  assert.match(second.content, /Near "We incorporate/);
  assert.equal(second.reading.paperTokens, first.reading.paperTokens);
  assert.equal(second.documentText, first.documentText);
  const fig = turn({ index, position: { ...position, needle: 'how much recall changes. Fig. 2 shows a 0.7 point gain.', lineChar: 31 } });
  assert.equal(fig.guideQuote?.text, 'Fig. 2 shows a 0.7 point gain.');
  assert.equal(turn({ index, position: { ...position, needle: 'absent' } }).guideQuote, undefined);
  assert.equal(turn({ index, position: { ...position, needle: '2 Approach' } }).guideQuote, undefined);
});

test('guide keeps Chinese punctuation, skips incomplete or uncertain spans, and yields to explicit sources', () => {
  const index = buildBuddyIndex('# Page 1\n前一句。模型的\n效果提高了。下一项呢？\n\n文末还没讲完\n\n# Page 2\nNext page.');
  const position = { page: 1, needle: '效果提高了。下一项呢？', guided: true, lineChar: 1 };
  const guided = turn({ index, position });
  assert.equal(guided.guideQuote?.text, '模型的效果提高了。');
  assert.equal(turn({ index, position: { ...position, lineChar: 8 } }).guideQuote?.text, '下一项呢？');
  assert.equal(turn({ index, position: { ...position, needle: '文末还没讲完' } }).guideQuote, undefined);
  assert.equal(turn({ index, position: { ...position, guided: false } }).guideQuote, undefined);
  assert.equal(turn({ index, position, pinned: { page: 2 } }).guideQuote, undefined);
  assert.equal(turn({ index, position, question: '介绍第2页' }).guideQuote, undefined);
  assert.equal(turn({ index, position, attachments: [quote] }).guideQuote, undefined);
  assert.equal(turn({ index, position, scope: 'attachments', attachments: [quote] }).guideQuote, undefined);
  assert.equal(turn({ index, position, scope: 'passage' }).guideQuote?.text, guided.guideQuote?.text);
});

test('guide matches split Chinese text and keeps the original PDF offsets and numbers', () => {
  const body = '这 是 ⼀ 段 测 试 ⽂ 本 。 指 针 在 第 ⼆ 句 。\n\n实 验 结 果 。 召 回 率 从 72.5% 提 升 ⾄ 81.2% 。';
  const index = buildBuddyIndex('# Page 1\n' + body);
  const position = { page: 1, needle: '这是⼀段测试⽂本。指针在第⼆句。', guided: true, lineChar: 11 };
  const match = turn({ index, position });
  assert.deepEqual(match.guideQuote, { page: 1, start: body.indexOf('指 针'), text: '指针在第二句。' });
  assert.equal(turn({ index, position: { ...position, lineChar: 2 } }).guideQuote?.text, '这是一段测试文本。');
  const needle = '实验结果。召回率从 72.5% 提升至 81.2%。';
  const reading = turn({ index, position: { ...position, needle }, scope: 'passage' });
  assert.equal(reading.guideQuote?.text, '召回率从 72.5% 提升至 81.2%。');
  assert.equal(reading.reading.offset, body.indexOf('实 验'));
  assert.equal(index.pages.get(1)?.text, body);
  for (const wrong of ['72.4', '7 2.5', '−72.5']) {
    assert.equal(turn({ index, position: { ...position, needle: needle.replace('72.5', wrong) } }).guideQuote, undefined);
  }
});

test('guide does not select a duplicated physical line or a clipped sentence at a token boundary', () => {
  const repeated = buildBuddyIndex('# Page 1\n下 ⾬ 天 很 适 合 阅 读 。\n\n下雨天很适合阅读。');
  const position = { page: 1, needle: '下雨天很适合阅读。', guided: true, lineChar: 2 };
  assert.equal(turn({ index: repeated, position }).guideQuote, undefined);
  const sentence = 'The same words on two lines.';
  const duplicate = buildBuddyIndex('# Page 1\n' + sentence + '\n\n' + sentence);
  assert.equal(turn({ index: duplicate, position: { ...position, needle: sentence } }).guideQuote, undefined);

  const needle = 'prior to the experiment. A second sentence starts here.';
  const index = buildBuddyIndex('# Page 1\n' + 'x'.repeat(1234) + ' ' + needle + ' A final line.'.repeat(10));
  assert.equal(index.passages.length, 2);
  const plan = turn({ index, position: { ...position, needle, lineChar: 27 }, scope: 'passage' });
  assert.equal(plan.guideQuote?.text, 'A second sentence starts here.');
  assert.ok(plan.documentText.includes(plan.guideQuote!.text));
  assert.equal(plan.reading.offset, index.passages[1].start);

  const partial = buildBuddyIndex('# Page 1\n' + 'x'.repeat(1260) + ' we discussed the previous paper in detail. Next topic.');
  assert.equal(turn({ index: partial, position: { ...position, needle: 'paper in detail.' } }).guideQuote, undefined);
});
