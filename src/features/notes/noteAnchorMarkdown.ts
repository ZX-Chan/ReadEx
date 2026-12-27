import type { JSONContent } from '@tiptap/core';
import type { NoteAnchor } from '../../types/notes';

const prefix = '#readex-source-';

/** The visible Markdown is still useful outside ReadEx. The fragment lets
 * the source editor restore links to anchors already belonging to the note. */
export function noteAnchorMarkdown(anchorId: string, label: string, block = false) {
  const id = encodeURIComponent(anchorId).replace(/\(/g, '%28').replace(/\)/g, '%29');
  return '[' + label.replace(/[[\]\n]/g, ' ') + '](' + prefix + (block ? 'b-' : 'i-') + id + ')';
}

export function restoreNoteReferences(doc: JSONContent, anchors: NoteAnchor[]): JSONContent {
  const byId = new Map(anchors.map(anchor => [anchor.id, anchor]));
  if (!byId.size) return doc;
  const source = (node: JSONContent, kind: string) => {
    const href = node.marks?.find(mark => mark.type === 'link')?.attrs?.href;
    const head = prefix + kind + '-';
    if (typeof href !== 'string' || !href.startsWith(head)) return;
    try { return byId.get(decodeURIComponent(href.slice(head.length))); } catch { return; }
  };
  const visit = (node: JSONContent): JSONContent => {
    if (node.type === 'text') {
      const anchor = source(node, 'i');
      if (anchor) return {
        type: 'noteAnchorLink',
        attrs: { anchorId: anchor.id, label: node.text || anchor.label },
      };
    }
    if (node.type === 'paragraph' && node.content?.length === 1) {
      const anchor = source(node.content[0], 'b');
      if (anchor) return {
        type: 'noteAnchorBlock',
        attrs: {
          anchorId: anchor.id, label: node.content[0].text || anchor.label,
          sourceLabel: anchor.label, sourceTitle: anchor.sourceTitle,
          excerpt: anchor.excerpt,
        },
      };
    }
    return node.content ? { ...node, content: node.content.map(visit) } : node;
  };
  return visit(doc);
}
