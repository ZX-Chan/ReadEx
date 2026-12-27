import { inspectBuddyEvidence } from './buddyEvidence.ts';
import type { BuddyIndex } from './buddyIndex';
import { SOURCE_ANCHOR_PATTERN, stripQaSourceAnchors } from './qaPdfMatchEngine.ts';

function literal(text: string) {
  return text.replace(/\s+/g, ' ').trim().replace(/([\\\[\]<>|*_$~`])/g, '\\$1');
}

/** Portable Markdown. Use quoted paper text only for verified, same-page
 * matches. Suggested pages stay labelled as candidates, including offline. */
export function formatBuddyAnswerMarkdown(
  index: BuddyIndex | undefined, text: string, english = false, documentTitle = '',
) {
  const references = new Set<string>();
  const pending = english ? 'check source' : '待核对';
  const body = text.replace(new RegExp(SOURCE_ANCHOR_PATTERN.source, 'gi'), marker => {
    const item = inspectBuddyEvidence(index, marker)[0];
    if (!item) return '';
    const page = 'p.' + item.anchor.pageNumber;
    if (item.status === 'matched' && item.excerpt) {
      const sentence = item.excerpt.before + item.excerpt.match + item.excerpt.after;
      references.add('> **' + page + '** · ' + literal(sentence));
      return ' 〔' + page + '〕';
    }
    const alt = item.status === 'elsewhere' && item.excerpt
      ? (english ? ', possible match on p.' : '，候选 p.') + item.excerpt.page : '';
    references.add('> **' + page + ' · ' + pending + alt + '** · ' +
      (english ? 'Quoted in answer' : '回答引用') + ' “' + literal(item.anchor.quote) + '”');
    return ' 〔' + page + ' · ' + pending + '〕';
  }).trim();
  if (!references.size) return stripQaSourceAnchors(text);
  const title = documentTitle ? ' · ' + literal(documentTitle) : '';
  return body + '\n\n**' + (english ? 'PDF sources' : '原文出处') + title + '**\n\n' + [...references].join('\n>\n');
}
