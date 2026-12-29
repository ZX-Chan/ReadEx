import { Extension, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import Mathematics from '@tiptap/extension-mathematics';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import type { Note, NoteAnchor } from '../../types/notes';
import { restoreNoteReferences } from './noteAnchorMarkdown.ts';

// Keep image sources when editing without loading remote content on preview.
// Tiptap handles an image on its own line as a block, even for a text fallback.
const noteImage = Extension.create({
  name: 'noteImage',
  markdownTokenName: 'image',
  parseMarkdown: (token, helpers) => {
    const src = String(token.href ?? '');
    if (/^data:image\/(?:png|jpeg|gif|webp|avif);base64,/i.test(src)) {
      return helpers.createNode('image', { src, alt: token.text, title: token.title });
    }
    if (/^https?:\/\//i.test(src)) {
      return helpers.createTextNode(token.text || src, [{ type: 'link', attrs: { href: src, title: token.title } }]);
    }
    return helpers.createTextNode(token.raw || src || token.text || '!');
  },
});

// Notes use explicit formula delimiters. Leave code and ordinary variables alone.
function noteMath(source: string) {
  if (!source.includes('\\(') && !source.includes('\\[')) return source;
  return source.replace(
    /^[ \t]{0,3}(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]{0,3}\1[ \t]*$|(?![\s\S]))|(\x60+)[^\n]*?\2|\\\((.+?)\\\)|\\\[([\s\S]+?)\\\]/gm,
    (whole, _fence, _code, inline, block) =>
      inline ? '$' + inline + '$' : block ? '\n$$\n' + block + '\n$$\n' : whole,
  );
}

let parser: MarkdownManager | undefined;
export function parseNoteMarkdown(source: string, anchors: NoteAnchor[] = []) {
  parser ??= new MarkdownManager({
    extensions: [StarterKit, TableKit, Mathematics, TaskList, TaskItem, noteImage],
    markedOptions: { breaks: true, gfm: true },
  });
  const doc = parser.parse(noteMath(source));
  if (doc.content?.some(node => node.type === 'text')) {
    doc.content = doc.content.map(node => node.type === 'text' ? { type: 'paragraph', content: [node] } : node);
  }
  return restoreNoteReferences(doc, anchors);
}

export function isNoteMarkdown(text: string) {
  const block = /^(?:#{1,6}\s+\S|>\s+\S|[\x60~]{3}|[-*+]\s+\[[ xX]\]\s)/m;
  const table = /^[^\n|]*\|.+\n[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*\|/m;
  const inline = /\*\*[^\n*]+\*\*|\[[^\]\n]+\]\([^\n)]+\)|\$\$|\\\(|\\\[|\$[^$\n]+\$/;
  const list = /^[ \t]*(?:[-+*]|\d+\.) +\S.*\n[ \t]*(?:[-+*]|\d+\.) +\S/m;
  return block.test(text) || table.test(text) || inline.test(text) || list.test(text);
}

// Some older notes contain Markdown as plain paragraph text. Never reinterpret
// marked text, code, anchor nodes, or a rich document with different content.
export function noteMarkdownSource(note: Pick<Note, 'contentJson' | 'content' | 'contentText'>) {
  const source = note.content || note.contentText || '';
  const doc = note.contentJson;
  if (!doc || doc.type !== 'doc' || !doc.content?.length) return source;
  const paragraphs: string[] = [];
  for (const block of doc.content) {
    if (block.type !== 'paragraph' || block.attrs && Object.values(block.attrs).some(Boolean)) return;
    let line = '';
    for (const item of block.content ?? []) {
      if (item.type === 'hardBreak') line += '\n';
      else if (item.type === 'text' && !item.marks?.length) line += item.text;
      else return;
    }
    paragraphs.push(line);
  }
  const literal = paragraphs.join('\n');
  if (!literal.trim()) return source;
  if (!isNoteMarkdown(literal)) return;
  const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
  if (!source.trim()) return literal;
  if (flat(source) === flat(literal)) return source;
  // Markdown exported by the rich editor can escape literal heading markers.
  if (flat(source.replace(/\\([#*~\x60|\[\]<>_])/g, '$1')) === flat(literal) &&
      /^#{1,6}\s+\S/m.test(literal) && /\*\*.+\*\*|^[-*] /m.test(literal)) return literal;
}

export function pasteNoteMarkdown(text: string, inCode: boolean): JSONContent | undefined {
  if (inCode || !isNoteMarkdown(text)) return;
  try {
    const doc = parseNoteMarkdown(text);
    if (doc.content?.length) return doc;
  } catch {
    // The default clipboard handler can still paste the original text.
  }
}
