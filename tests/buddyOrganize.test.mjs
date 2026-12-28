import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAppPaths, createLibraryStore } from '../electron/backend/libraryStore.cjs';
import { createLibraryCommands } from '../electron/backend/libraryCommands.cjs';
import { parseBuddyAction, prepareEdit, resolveFolder, folderChoices, scopedPlan, organizeSuggestions } from '../src/features/agent/buddyActions.ts';

test('research terms in explicit tags and folder names are literal, not model requests', () => {
  assert.deepEqual(parseBuddyAction('给这篇论文打标签 可解释性、自动驾驶、并行计算，归到 研究/自动驾驶'), {
    kind: 'organize', tags: ['可解释性', '自动驾驶', '并行计算'], folder: '研究/自动驾驶',
  });
  assert.deepEqual(parseBuddyAction('标签：并发控制、自动化测试').tags, ['并发控制', '自动化测试']);
  assert.equal(parseBuddyAction('归到 系统/并行计算').folder, '系统/并行计算');
  assert.deepEqual(parseBuddyAction('加上「可解释性」标签').tags, ['可解释性']);
  for (const request of ['打标签并解释', '打标签 RAG 并推荐论文', '打标签 RAG 并且收藏', '打标签 自动生成', '归到自动选择的分类', '打标签 自动驾驶合适吗', '打标签并总结贡献', '打标签 解释一下这篇文章']) {
    assert.equal(parseBuddyAction(request), null, request);
  }
});

test('explicit local commands keep literal terms, while questions and model requests stay in chat', () => {
  assert.deepEqual(parseBuddyAction('请给这篇论文打标签 RAG、复现, rag，归到 检索/重排'), {
    kind: 'organize', tags: ['RAG', '复现'], folder: '检索/重排',
  });
  assert.deepEqual(parseBuddyAction('把选中的论文放进文件夹「机器学习/生成」'), { kind: 'organize', tags: [], folder: '机器学习/生成' });
  assert.deepEqual(parseBuddyAction('tag: #NLP, in context learning'), { kind: 'organize', tags: ['NLP', 'in context learning'], folder: '' });
  assert.equal(parseBuddyAction('收藏这篇').favorite, true);
  assert.deepEqual(parseBuddyAction('给这篇加上「RAG」标签').tags, ['RAG']);
  assert.equal(parseBuddyAction('把本文归类到 检索/重排').folder, '检索/重排');
  assert.equal(parseBuddyAction('加入噪声后的准确率'), null);
  assert.equal(parseBuddyAction('加入稍后读').kind, 'enqueue');
  assert.equal(parseBuddyAction('跳到第 3 页').page, 3);
  assert.equal(parseBuddyAction('记个便签：对照表 2').thought, '对照表 2');
  for (const question of ['给这篇打标签合适吗？', '帮我按主题分类', '帮我打标签并解释原因', '跳到第3页讲了什么', '不要收藏这篇', '给这篇论文打标签', 'tag this paper based on its abstract', '收藏这篇并删除其他分类', '加入稍后读？']) {
    assert.equal(parseBuddyAction(question), null, question);
  }
});

test('proposal review confines edits to current IDs, respects opt-outs and never collapses conflicting destinations', () => {
  const paper = { tool: 'classify', paperId: 'p', updateRequest: { paperId: 'p', tags: ['NLP'] }, targetCategoryName: 'A' };
  const plan = scopedPlan({ tool: 'classify', items: [
    paper, { ...paper, paperId: 'old' }, { ...paper, updateRequest: { paperId: 'old' } },
    { ...paper, deleteCategoryId: 'cat' }, { tool: 'delete-category', deleteCategoryName: 'X' },
  ] }, new Set(['p']));
  assert.deepEqual(plan.items, [paper]);
  assert.equal(organizeSuggestions(plan.items, { applyCategories: false }).get('p').folder, '');
  assert.deepEqual(organizeSuggestions(plan.items, { applyTags: false }).get('p').tags, []);
  assert.equal(organizeSuggestions([paper, { ...paper, targetCategoryName: 'B' }]), null);
});

async function setup(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'readex-buddy-'));
  const appPaths = createAppPaths({ getPath: () => home });
  await fs.mkdir(appPaths.dataDir, { recursive: true });
  const store = createLibraryStore(appPaths);
  t.after(async () => {
    store.close();
    await fs.rm(home, { recursive: true, force: true });
  });
  const commands = createLibraryCommands({ appPaths, store });
  const initial = store.load();
  initial.papers = ['p', 'q'].map(id => ({
    id, title: 'Paper ' + id, importedAt: 400, updatedAt: 500, attachments: [], isFavorite: false,
    tags: [{ id: 'x', name: 'Original', color: '#777' }], categoryIds: [], userNote: 'Preserve',
  }));
  store.save(initial);
  const create = async (name, parentId) => commands.library_create_category({ request: { name, parentId } });
  const first = await create('Vision');
  const second = await create('Audio');
  const a = await create('Shared', first.id);
  const b = await create('Shared', second.id);
  const library = store.load();
  const papers = ['p', 'q'].map(id => library.papers.find(p => p.id === id));
  const choices = folderChoices(library.categories);
  const apply = edits => commands.library_buddy_organize({ edits });
  const undo = token => commands.library_buddy_undo({ token });
  const update = (paperId, changes) => commands.library_update_paper({ request: { paperId, ...changes } });
  return { store, apply, undo, update, a, b, choices, papers, create };
}

test('same leaf requires a path, exact ID and parent win, duplicate and empty changes are skipped', async t => {
  const { choices, a, b, papers: [p], apply, store } = await setup(t);
  assert.equal(resolveFolder('Shared', choices).error, 'ambiguous');
  assert.equal(resolveFolder('Vision//Shared', choices).error, 'invalid');
  const target = resolveFolder('audio / Shared', choices).path;
  assert.equal(target.at(-1).id, b.id);
  assert.equal(prepareEdit(p, ['original'], [], undefined), null);
  const edit = prepareEdit(p, ['Original', 'LLM', 'llm'], target, true);
  const receipt = await apply([{ ...edit, title: 'Injected', doi: 'no', userNote: 'no' }]);
  assert.equal(receipt.count, 1);
  const row = store.load().papers.find(row => row.id === p.id);
  assert.deepEqual(row.categoryIds, [b.id]);
  assert.ok(!row.categoryIds.includes(a.id));
  assert.deepEqual(row.tags.map(t => t.name), ['Original', 'LLM']);
  assert.equal(row.tags[0].color, '#777');
  assert.equal(row.userNote, 'Preserve');
  assert.equal(row.title, 'Paper p');
  assert.equal(row.isFavorite, true);
});

test('folder removal binds the full path to an exact ID and checks again inside the write', async t => {
  const { store, a, b } = await setup(t);
  const categories = store.load().categories;
  const item = { tool: 'delete-category', deleteCategoryName: 'Shared' };
  const plan = { tool: 'delete-category', items: [item] };
  assert.equal(scopedPlan(plan, new Set(), categories).items.length, 0);
  const bound = scopedPlan({ ...plan, items: [{ ...item, deleteCategoryId: b.id }] }, new Set(), categories);
  assert.equal(bound.items[0].paperTitle, 'Audio / Shared');
  const { library_delete_category } = createLibraryCommands({ store });
  const expectedPath = bound.items[0].deleteCategoryPath;
  await assert.rejects(library_delete_category({ categoryId: a.id, expectedPath }), /BUDDY_STALE/);
  const changed = store.load();
  changed.categories.find(c => c.id === b.parentId).name = 'Renamed';
  store.save(changed);
  await assert.rejects(library_delete_category({ categoryId: b.id, expectedPath }), /BUDDY_STALE/);
  assert.equal(store.load().categories.filter(c => c.name === 'Shared').length, 2);
});

test('one batch and inverse preserve unrelated edits, pre-existing folders, and reused new folders', async t => {
  const { choices, papers, apply, store, undo, update } = await setup(t);
  const target = resolveFolder('Vision/New/Bench', choices).path;
  const edits = papers.map(p => prepareEdit(p, ['LLM'], target, true));
  const { token, count, created } = await apply(edits);
  assert.equal(count, 2);
  assert.equal(created, 2);
  await update('p', { userNote: 'Edited later' });
  await undo(token);
  const restored = store.load();
  assert.ok(restored.categories.every(c => !['New','Bench'].includes(c.name)));
  assert.ok(restored.categories.some(c => c.name === 'Vision'));
  assert.equal(restored.papers.find(p => p.id === 'p').userNote, 'Edited later');
  assert.ok(restored.papers.every(p => !p.isFavorite && !p.categoryIds.length && p.tags.length === 1));
  await assert.rejects(undo(token), /BUDDY_EXPIRED/);
  const second = await apply([edits[0]]);
  const leaf = store.load().categories.find(c => c.name === 'Bench');
  await update('q', { categoryIds: [leaf.id] });
  await undo(second.token);
  assert.ok(store.load().categories.some(c => c.id === leaf.id));
});

test('stale preview, moved folder, malformed or repeated ID and conflicting undo fail without partial writes', async t => {
  const { choices, papers, apply, store, undo, update, b } = await setup(t);
  const edits = papers.map(p => prepareEdit(p, ['new tag'], resolveFolder('Brand/New', choices).path));
  await assert.rejects(apply([edits[0], edits[0]]), /BUDDY_INVALID/);
  await assert.rejects(apply([{ ...edits[0], tags: ['  '] }]), /BUDDY_INVALID/);
  const lib = store.load();
  lib.categories.find(c => c.id === b.id).name = 'Moved';
  store.save(lib);
  await assert.rejects(apply([prepareEdit(papers[0], [], resolveFolder('Audio/Shared', choices).path)]), /BUDDY_STALE/);
  await update('q', { tags: ['manual'] });
  await assert.rejects(apply(edits), /BUDDY_STALE/);
  assert.ok(!store.load().categories.some(c => c.name === 'Brand'));
  assert.equal(store.load().papers.find(p => p.id === 'p').tags.length, 1);
  const { token } = await apply([edits[0]]);
  await update('p', { tags: ['later'] });
  await assert.rejects(undo(token), /BUDDY_STALE/);
  assert.equal(store.load().papers.find(p => p.id === 'p').tags[0].name, 'later');
  assert.ok(store.load().categories.some(c => c.name === 'Brand'));
});
