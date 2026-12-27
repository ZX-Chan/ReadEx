import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BUDDY_SYSTEM_PROMPT, DEFAULT_BUDDY_SYSTEM_PROMPT_EN,
  DEFAULT_MARGIN_ANNOTATION_PROMPT_EN, DEFAULT_MARGIN_ANNOTATION_PROMPT_ZH,
  DEFAULT_READER_QA_PROMPT_ZH, DEFAULT_READER_QA_PROMPT_EN, readerPrompt,
} from '../src/features/reader/buddyPrompts.ts';
import { READER_LENSES, resolveReaderLensPrompt, buildAnnotationSummaryPrompt } from '../src/features/reader/readerBuddyTools.ts';

test('reader defaults answer locally, retain mathematical context and avoid conflating rates with percentage points', () => {
  assert.equal(readerPrompt('auto', 'zh-CN'), DEFAULT_READER_QA_PROMPT_ZH);
  assert.equal(readerPrompt('page', 'en-US'), DEFAULT_READER_QA_PROMPT_EN);
  assert.match(DEFAULT_READER_QA_PROMPT_ZH, /百分点/);
  assert.match(DEFAULT_READER_QA_PROMPT_EN, /percentage points/);
  assert.ok(DEFAULT_READER_QA_PROMPT_ZH.length < 250);
  assert.match(DEFAULT_BUDDY_SYSTEM_PROMPT, /数据集/);
  assert.match(DEFAULT_BUDDY_SYSTEM_PROMPT_EN, /splits/);
  for (const locale of ['zh-CN', 'en-US'] as const) {
    const text = readerPrompt('passage', locale);
    assert.match(text, /LaTeX/);
    assert.ok(text.length < readerPrompt('auto', locale).length);
    assert.equal(readerPrompt('passage', locale, '  Original custom prompt  '), 'Original custom prompt');
  }
});

test('only the active lens is sent and manual preferences take precedence', () => {
  assert.equal(READER_LENSES.length, 7);
  for (const lens of READER_LENSES) {
    assert.equal(resolveReaderLensPrompt(lens.key, 'en-US'), lens.promptHintEn);
    assert.equal(resolveReaderLensPrompt(lens.key, 'zh-CN'), lens.promptHintZh);
    if (lens.key === 'default') continue;
    assert.ok(lens.promptHintEn && lens.promptHintZh);
    assert.equal(resolveReaderLensPrompt(lens.key, 'zh-CN', { [lens.key]: 'keep me' }), 'keep me');
  }
  assert.equal(resolveReaderLensPrompt('default', 'en-US'), '');
});

test('the margin instruction in Settings is the one actually used, with no embedded jump markers', () => {
  const input = { question: 'why?', answer: 'grounded [[p.3|the exact words]]', quote: 'evidence' };
  for (const locale of ['zh-CN', 'en-US'] as const) {
    const text = buildAnnotationSummaryPrompt({ ...input, locale });
    assert.ok(text.startsWith(locale === 'zh-CN' ? DEFAULT_MARGIN_ANNOTATION_PROMPT_ZH : DEFAULT_MARGIN_ANNOTATION_PROMPT_EN));
    assert.doesNotMatch(text, /\[\[p\./);
    assert.match(text, /evidence[\s\S]*why\?[\s\S]*grounded/);
    const customized = buildAnnotationSummaryPrompt({ ...input, locale, customInstruction: 'my own format' });
    assert.ok(customized.startsWith('my own format'));
    assert.doesNotMatch(customized, /两行页边笔记|two lines/);
  }
});
