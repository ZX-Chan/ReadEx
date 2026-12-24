import test from 'node:test';
import assert from 'node:assert/strict';
import { extractNoteOutline, extractOutlineFromMarkdown } from '../src/features/notes/notesTiptap.ts';

test('extractOutlineFromMarkdown parses headings, strips inline formatting, and ignores code comments', () => {
  const md = [
    '# 一级标题',
    '',
    '```python',
    '# 这不是标题',
    'print("hi")',
    '```',
    '',
    '## **二级** [链接](https://example.com)',
    '### 三级 `代码` ###',
  ].join('\n');

  const outline = extractOutlineFromMarkdown(md);
  assert.deepEqual(
    outline.map((h) => [h.level, h.text]),
    [
      [1, '一级标题'],
      [2, '二级 链接'],
      [3, '三级 代码'],
    ],
  );
});

test('extractNoteOutline falls back to markdown when contentJson is null', () => {
  const outline = extractNoteOutline({
    contentJson: null,
    content: '# 核心方法\n\n正文\n\n## 实验结果',
    contentText: '',
  });
  assert.equal(outline.length, 2);
  assert.equal(outline[0].text, '核心方法');
  assert.equal(outline[1].level, 2);
});
