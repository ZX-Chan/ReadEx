import type { BuddyReadingContext, DocumentChatMessage, DocumentChatSession } from '../../types/reader';
import type { Draft } from './buddyDrafts';
import { isSectionSelection } from './buddySections.ts';

interface ChatMatch {
  session: DocumentChatSession;
  messageId?: string;
  draft?: boolean;
  editId?: string;
  savedIndex?: number;
  page?: number;
  snippet?: string;
}

const normalizedQuestion = (text: string) => text.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/[?。]$/, '');

/** Ordered sessions are local to this document. Offer an existing answer
 * without silently reusing it or submitting a different question. */
export function previousPageAnswer(
  sessions: DocumentChatSession[], page: number, question?: string, context?: BuddyReadingContext,
) {
  const wanted = question === undefined ? undefined : normalizedQuestion(question);
  if (wanted !== undefined && wanted.length < 3) return;
  let best: { session: string; message: string; title: string; at: number } | undefined;
  for (const session of sessions) {
    for (let i = session.messages.length - 1; i > 0; i--) {
      const answer = session.messages[i];
      const reading = answer.qaContext?.reading;
      if (answer.role !== 'assistant' || !answer.content.trim() || !reading || reading.page !== page ||
          reading.scope === 'attachments') continue;
      if (context) {
        if (context.scope !== reading.scope) continue;
        if (context.scope === 'passage' && context.offset !== reading.offset) continue;
        if (context.scope === 'sections') {
          const before = reading.sections;
          if (!isSectionSelection(before) || !isSectionSelection(context.sections) ||
            before.length !== context.sections.length || context.sections.some((section, at) =>
              section.startPage !== before[at].startPage || section.start !== before[at].start ||
              section.endPage !== before[at].endPage || section.end !== before[at].end ||
              section.title !== before[at].title)) continue;
        }
      }
      const prompt = session.messages[i - 1];
      if (prompt.role !== 'user') continue;
      if (wanted !== undefined && (prompt.attachments?.length || normalizedQuestion(prompt.content) !== wanted)) continue;
      if (!best || best.at < answer.createdAt) {
        best = { session: session.id, message: answer.id, title: prompt.content, at: answer.createdAt };
      }
      break;
    }
  }
  return best;
}

function messagePages(message: DocumentChatMessage): number[] {
  const reading = message.qaContext?.reading;
  const selected = isSectionSelection(reading?.sections) ? reading.sections.map(item => item.startPage) : [];
  const cited = [...message.content.matchAll(/\[\[?p\.(\d+)(?:\||\])/gi)].map(match => Number(match[1]));
  const quotes = (message.attachments ?? []).map(item => item.pdfLocation?.pageNumber);
  return [reading?.page, ...selected, ...cited, ...quotes].filter((page): page is number => !!page);
}

/** Search visible text and quoted sources locally. Never search hidden reasoning. */
export function searchBuddyChats(
  sessions: DocumentChatSession[], query: string, drafts?: ReadonlyMap<string, Draft>, draftsOnly = false,
): ChatMatch[] {
  const pageMatch = query.trim().match(/^(?:第\s*(\d+)\s*页|(?:p\.?|page)\s*(\d+)\b)\s*/i);
  const page = pageMatch ? Number(pageMatch[1] || pageMatch[2]) : undefined;
  const term = query.trim().slice(pageMatch?.[0].length ?? 0).trim().toLowerCase();
  const matches: ChatMatch[] = [];
  for (const session of sessions) {
    const draft = drafts?.get(session.id);
    let matched = false;
    if (draft) {
      // Inline edits and the next question are independent drafts. In the
      // unfiltered list, still show only one row for this conversation.
      const edit = draft.edit;
      const question = edit && session.messages.find(message => message.role === 'user' && message.id === edit.id);
      if (edit && question) {
        const pages = messagePages(question);
        const text = edit.text.trim().replace(/\s+/g, ' ');
        const offset = text.toLowerCase().indexOf(term);
        if (offset >= 0 && (!page || pages.includes(page))) {
          const start = Math.max(0, offset - 16);
          matches.push({ session, draft: true, editId: question.id, page: page || pages[0],
            snippet: (start ? '…' : '') + text.slice(start, start + 85) });
          matched = true;
          if (!draftsOnly && !term && !page) continue;
        }
      }
      const entries = [draft, ...draft.saved];
      for (const [i, entry] of entries.entries()) {
        const files = entry.attachments;
        if (!entry.input.trim() && !files.length) continue;
        const pages = files.map(file => file.pdfLocation?.pageNumber).filter(Boolean);
        if (entry.pinned && entry.scope !== 'attachments' && entry.scope !== 'sections') pages.push(entry.pinned.page);
        if (entry.scope === 'sections') pages.push(...entry.sections.map(section => section.startPage));
        if (page && !pages.includes(page)) continue;
        // Only names, visible draft text and page references. Do not search file payloads.
        const content = [entry.input, ...files.map(file => file.name)].join(' ').replace(/\s+/g, ' ').trim();
        const offset = content.toLowerCase().indexOf(term);
        if (offset < 0) continue;
        const start = Math.max(0, offset - 16);
        matches.push({ session, draft: true, savedIndex: i ? i - 1 : undefined, page: page || pages[0],
          snippet: (start ? '…' : '') + content.slice(start, start + 85) });
        matched = true;
        if (!draftsOnly && !term && !page) break;
      }
    }
    if (draftsOnly) continue;
    if (!term && !page) {
      if (matched) continue;
      const last = session.messages[session.messages.length - 1];
      matches.push({ session, page: last?.qaContext?.reading?.page });
      continue;
    }
    for (let i = session.messages.length - 1; i >= 0; i--) {
      const message = session.messages[i];
      const pages = messagePages(message);
      if (page && !pages.includes(page)) continue;
      const quotes = message.attachments?.map(item => item.kind === 'quote' ? item.textContent || item.summary : item.name) ?? [];
      const visible = message.content.replace(/\[\[p\.(\d+)\|([^\]]+)\]\]/gi, 'p.$1 “$2”').replace(/\*\*/g, '');
      const content = [visible, ...quotes, message.qaContext?.reading?.heading].filter(Boolean).join(' ').replace(/\s+/g, ' ');
      const offset = content.toLowerCase().indexOf(term);
      if (offset === -1) continue;
      matched = true;
      const start = Math.max(0, offset - 16);
      matches.push({
        session, page: page || pages[0], messageId: message.id,
        snippet: (start ? '…' : '') + content.slice(start, start + 85),
      });
      if (matches.length >= 60) return matches;
    }
    if (!matched && !page && session.title.toLowerCase().includes(term)) matches.push({ session });
  }
  return matches;
}
