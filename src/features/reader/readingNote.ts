import type { JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import Mathematics from '@tiptap/extension-mathematics';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import type { CreateNoteRequest, Note, NoteAnchor, NotePdfLocation, UpdateNoteRequest } from '../../types/notes';
import type { DocumentChatMessage, DocumentChatSession, PaperAnnotation } from '../../types/reader';
import { cleanQaAssistantOutput } from '../../utils/qaOutput.ts';
import { normalizeMarkdownMath } from '../../utils/markdown.ts';
import { collectText } from '../notes/notesTiptap.ts';
import { noteAnchorMarkdown, restoreNoteReferences } from '../notes/noteAnchorMarkdown.ts';
import { inspectBuddyEvidence } from './buddyEvidence.ts';
import { isSectionSelection } from './buddySections.ts';
import { fragmentAt, type BuddyIndex } from './buddyIndex.ts';
import { SOURCE_ANCHOR_PATTERN } from './qaPdfMatchEngine.ts';

interface ReadingPaper {
  paperId: string;
  title: string;
  index?: BuddyIndex;
  english: boolean;
}
export type ReadingMaterial =
  | { session: DocumentChatSession; answer?: DocumentChatMessage }
  | { marks: PaperAnnotation[] };

const markdown = new MarkdownManager({
  extensions: [StarterKit, TableKit, Mathematics, TaskList, TaskItem],
  markedOptions: { breaks: true, gfm: true },
});

function documentBlocks(content: string, anchors: NoteAnchor[]) {
  if (!content.trim()) return [];
  const doc = markdown.parse(normalizeMarkdownMath(content));
  return restoreNoteReferences(doc, anchors).content ?? [];
}

function literal(value: string) {
  return value.replace(/\s+/g, ' ').replace(/([\\*_[\]<>~#|])/g, '\\$1').trim();
}

function promptLocation(prompt: DocumentChatMessage | undefined, answer: DocumentChatMessage, index?: BuddyIndex) {
  const reading = answer.qaContext?.reading;
  const selection = prompt?.attachments?.find(item => item.pdfLocation?.pageNumber);
  const page = reading && reading.scope !== 'attachments' ? reading.page : selection?.pdfLocation?.pageNumber;
  if (!page) return;
  if (reading?.scope === 'passage' && index) {
    const fragment = fragmentAt(index, page, reading.offset, true);
    return { location: { pageNumber: page }, excerpt: fragment?.current.text ?? '' };
  }
  if (selection?.pdfLocation?.pageNumber === page) {
    return { location: { ...selection.pdfLocation, pageNumber: page }, excerpt: selection.kind === 'quote' ? selection.textContent ?? '' : '' };
  }
  const passage = index?.passages.find(part => part.page === page && part.start === reading?.offset);
  const line = passage?.text.split('\n').find(text => text.length > 24);
  return { location: { pageNumber: page }, excerpt: line?.slice(0, 100) ?? '' };
}

function noteFields(blocks: JSONContent[], body: string, anchors: NoteAnchor[]) {
  const contentJson = { type: 'doc', content: blocks };
  const contentText = collectText(contentJson);
  const wordCount = contentText.match(/[a-zA-Z0-9_]+|[\u3400-\u9fff]/g)?.length ?? 0;
  return { contentJson, content: body, contentText, contentHtml: null, anchors, wordCount };
}

/** Build a note from the saved turn, never the page that happens to be visible now. */
export function buildReadingNote(paper: ReadingPaper, material: ReadingMaterial, previous?: Note | null): CreateNoteRequest | null {
  const en = paper.english;
  const lines: string[] = [];
  const anchors: NoteAnchor[] = [];
  const messageIds: string[] = [];
  const timestamp = Date.now();
  let excerpt = '';
  function reference(location: NotePdfLocation, text: string, label: string, source: NoteAnchor['source']) {
    const anchor: NoteAnchor = {
      id: crypto.randomUUID(), label, paperId: paper.paperId,
      sourceTitle: paper.title, source, excerpt: text,
      pdfLocation: location, pageIndex: location.pageNumber - 1, createdAt: timestamp,
    };
    anchors.push(anchor);
    return noteAnchorMarkdown(anchor.id, label);
  }
  if ('session' in material) {
    let prompt: DocumentChatMessage | undefined;
    const saved = new Set(previous?.aiChatMessageIds);
    for (const message of material.session.messages) {
      if (message.role === 'user') { prompt = message; continue; }
      if (saved.has(message.id) || (material.answer && message.id !== material.answer.id)) continue;
      const answer = material.answer ?? message;
      const text = cleanQaAssistantOutput(answer.content).trim();
      if (!text) continue;
      const question = prompt?.content.trim() || (en ? 'Reading note' : '阅读要点');
      excerpt ||= question;
      const reading = answer.qaContext?.reading;
      const sections = reading?.scope === 'sections' && isSectionSelection(reading.sections)
        ? reading.sections : undefined;
      const focus = sections ? undefined : promptLocation(prompt, answer, paper.index);
      const label = focus ? reference(focus.location, focus.excerpt,
        (en ? 'Question p.' : '提问 p.') + focus.location.pageNumber, 'ai-chat') : '';
      const heading = literal(question);
      const title = heading.length > 90
        ? literal(question.match(/^[^？?。\n]{5,84}[？?。]/u)?.[0] ?? question.slice(0, 52).trimEnd() + '…')
        : heading;
      lines.push('### ' + title + (label ? ' ' + label : ''));
      if (sections) {
        const links = sections.map(({ title, startPage }) => {
          // Keep the complete heading for navigation even when the chip is short.
          const name = title.replace(/[\\[\]*_`<>|~$]/g, ' ').replace(/\s+/g, ' ').trim();
          const short = name.length > 24 ? name.slice(0, 23).trimEnd() + '…' : name;
          return reference({ pageNumber: startPage }, title, short + ' · p.' + startPage, 'ai-chat');
        });
        lines.push(links.join(' '));
      }
      if (heading.length > 90) {
        const detail = heading.startsWith(title) ? heading.slice(title.length).trim() : heading;
        if (detail) lines.push('> ' + detail);
      }
      const links = new Map<string, string>();
      lines.push(text.replace(new RegExp(SOURCE_ANCHOR_PATTERN.source, 'gi'), marker => {
        const item = inspectBuddyEvidence(paper.index, marker)[0];
        if (!item) return '';
        const { pageNumber, quote } = item.anchor;
        if (item.status !== 'matched' || !item.excerpt) {
          return ' (p.' + pageNumber + (en ? ', check source' : ' 待核对') + ')';
        }
        const key = pageNumber + ':' + quote;
        if (!links.has(key)) {
          links.set(key, reference({ pageNumber: item.excerpt.page }, item.excerpt.match, 'p.' + pageNumber, 'ai-chat'));
        }
        return ' ' + links.get(key);
      }));
      messageIds.push(message.id);
      saved.add(message.id);
    }
    if (!messageIds.length) return null;
  } else {
    if (!material.marks.length) return null;
    lines.push('### ' + (en ? 'Highlights & annotations' : '高亮与批注') + ' · ' + material.marks.length);
    for (const mark of material.marks) {
      const pageNumber = mark.pageIndex + 1;
      const label = mark.blockType === 'user-highlight' ? (en ? 'Highlight' : '高亮')
        : mark.blockType === 'user-underline' ? (en ? 'Underline' : '下划线') : (en ? 'Annotation' : '批注');
      const link = reference({
        pageNumber, bbox: mark.bbox, bboxPageSize: mark.bboxPageSize,
        bboxCoordinateSystem: mark.bboxCoordinateSystem,
      }, mark.quote || '', label + ' p.' + pageNumber, 'pdf');
      lines.push([link, mark.quote && literal(mark.quote), mark.note && literal(mark.note)].filter(Boolean).join('  \n'));
    }
  }

  const body = lines.join('\n\n');
  const blocks = documentBlocks(body, anchors);
  const short = paper.title.length > 36 ? paper.title.slice(0, 36) + '…' : paper.title;
  return {
    paperId: paper.paperId, type: 'session' in material ? 'ai-chat' : 'standalone',
    title: en ? short + ' — Reading Note' : '《' + short + '》精读笔记',
    ...noteFields(blocks, body, anchors),
    pdfLocation: anchors[0]?.pdfLocation ?? null,
    aiChatId: 'session' in material ? material.session.id : null,
    aiChatMessageIds: messageIds, excerpt: excerpt || undefined,
    tags: ['Buddy'], color: '#dbeafe',
  };
}

/** Never round-trip existing rich nodes (tables, images, math, user anchors)
 * through Markdown when adding a new turn to an existing reading note. */
export function appendReadingNote(note: Note, addition: CreateNoteRequest): UpdateNoteRequest {
  const oldText = (note.content || note.contentText || '').trimEnd();
  const original = note.contentJson?.content ?? documentBlocks(oldText, note.anchors);
  const hasContent = original.some(node => node.type !== 'paragraph' || node.content?.length);
  const blocks = [
    ...(hasContent ? [...original, { type: 'horizontalRule' }] : []),
    ...(addition.contentJson?.content ?? []),
  ];
  const body = [oldText, addition.content].filter(Boolean).join('\n\n---\n\n');
  const anchors = [...note.anchors, ...addition.anchors ?? []];
  return {
    ...noteFields(blocks, body, anchors),
    expectedUpdatedAt: note.updatedAt,
    pdfLocation: note.pdfLocation ?? anchors[0]?.pdfLocation ?? null,
    aiChatMessageIds: [...new Set([...note.aiChatMessageIds, ...addition.aiChatMessageIds ?? []])],
    aiChatId: note.aiChatId || addition.aiChatId,
  };
}
