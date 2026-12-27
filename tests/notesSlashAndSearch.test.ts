import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeSuggestionQuery,
  slashCommandItems,
} from '../src/features/notes/noteEditorUtils.ts';

test('normalizeSuggestionQuery strips trigger prefixes and zero-width characters', () => {
  assert.equal(normalizeSuggestionQuery('/\u200b标题', ['/']), '标题');
  assert.equal(normalizeSuggestionQuery('[[论文', ['[[']), '论文');
  assert.equal(normalizeSuggestionQuery('/H2', ['/']), 'h2');
});

test('slashCommandItems matches both Chinese and English queries', () => {
  assert.ok(slashCommandItems('/标题').some((i) => i.id === 'heading-1'));
  assert.ok(slashCommandItems('/标题').some((i) => i.id === 'heading-2'));
  assert.ok(slashCommandItems('/公式').some((i) => i.id === 'math'));
  assert.ok(slashCommandItems('/待办').some((i) => i.id === 'task-list'));
  assert.ok(slashCommandItems('/表格').some((i) => i.id === 'table'));
  assert.ok(slashCommandItems('/引用').some((i) => i.id === 'quote'));
  assert.ok(slashCommandItems('/代码').some((i) => i.id === 'code-block'));
  assert.ok(slashCommandItems('/模板').some((i) => i.id.startsWith('template:')));
  assert.ok(slashCommandItems('/math').some((i) => i.id === 'math'));
  assert.ok(slashCommandItems('/h2').some((i) => i.id === 'heading-2'));
});
