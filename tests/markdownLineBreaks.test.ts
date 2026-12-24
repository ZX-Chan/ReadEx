import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { normalizeMarkdownMath } from '../src/utils/markdown.ts';
import { remarkPreserveLineBreaks } from '../src/utils/remarkPreserveLineBreaks.ts';

function render(md: string): string {
  return renderToStaticMarkup(
    React.createElement(
      ReactMarkdown,
      {
        remarkPlugins: [remarkGfm, remarkMath, remarkPreserveLineBreaks],
        rehypePlugins: [[rehypeKatex, { strict: 'ignore', throwOnError: false }]],
      },
      normalizeMarkdownMath(md),
    ),
  );
}

test('single newlines become <br> breaks in prose, headings, bold, and inline math', () => {
  assert.equal((render('第一行\n第二行\n第三行').match(/<br\s*\/>/g) ?? []).length, 2);
  const withHeading = render('# 标题\n第一行\n第二行');
  assert.match(withHeading, /<h1>标题<\/h1>/);
  assert.match(withHeading, /第一行<br\s*\/>\s*第二行/);
  assert.match(render('**粗体1**\n**粗体2**'), /<\/strong><br\s*\/>\s*<strong>/);
  const withMath = render('公式 $E=mc^2$\n下一行 $x^2$');
  assert.match(withMath, /<br\s*\/>/);
  assert.match(withMath, /katex/);
});

test('double newlines create separate paragraphs and lists/tables/code/display-math stay intact', () => {
  assert.match(render('第一段\n\n第二段'), /<p>第一段<\/p>\s*<p>第二段<\/p>/);
  const code = render('```ts\nconst a = 1;\nconst b = 2;\n```');
  assert.doesNotMatch(code, /<br\s*\/>/);
  assert.match(code, /const a = 1;\nconst b = 2;/);
  const displayMath = render('$$\na + b\n= c\n$$');
  assert.doesNotMatch(displayMath, /<br\s*\/>/);
  assert.match(displayMath, /katex-display/);
  const align = render('\\begin{align}\nx &= 1 \\\\\ny &= 2\n\\end{align}');
  assert.doesNotMatch(align, /<br\s*\/>/);
  assert.match(align, /katex-display/);
  const table = render('| A | B |\n|---|---|\n| 1 | 2 |');
  assert.doesNotMatch(table, /<br\s*\/>/);
  assert.match(table, /<td>1<\/td>/);
  const list = render('- 第一项\n- 第二项');
  assert.match(list, /<li>第一项<\/li>\s*<li>第二项<\/li>/);
});
