import type {
  BuddyReadingContext,
  BuddyScope,
  BuddySectionRange,
  DocumentChatAttachment,
  DocumentChatMessage,
} from '../../types/reader';
import { referenceIndex, referenceLabel, referenceTokens, type PaperReference } from '../pdf/pdfReferenceIndex.ts';
import { collectSectionEvidence } from './buddySections.ts';
import { estimateTextTokens, findReadingOffset, findReadingPassage, fragmentAt, guidedSentence, tokenPrefix, type BuddyIndex, type BuddyPassage } from './buddyIndex.ts';

export interface ReadingPosition {
  page: number;
  /** Includes scanned and blank pages missing from the text index. */
  pageCount?: number;
  /** The closest visible line to the reading guide or viewport center. */
  guided?: boolean;
  /** Character under the guide within the measured line. */
  lineChar?: number;
  needle?: string;
  ratio?: number;
  /** Set by a deliberate step to another fragment on the same page. */
  offset?: number;
}

export interface BuddyTurn {
  focusChoice?: 'previous' | 'viewport';
  index: BuddyIndex;
  position: ReadingPosition;
  pinned?: ReadingPosition | null;
  scope: BuddyScope;
  sections?: BuddySectionRange[];
  history: DocumentChatMessage[];
  question: string;
  attachments: DocumentChatAttachment[];
  lens?: string;
  systemPrompt?: string;
  title?: string;
  /** Replaying or editing a message should not silently move it to another page. */
  replay?: BuddyReadingContext;
}

export interface BuddyPlan {
  alternateFocus?: { source: 'previous' | 'viewport'; page: number };
  reading: BuddyReadingContext;
  documentText: string;
  history: DocumentChatMessage[];
  content: string;
  attachments: DocumentChatAttachment[];
  hasSection: boolean;
  /** Local-only targets. Never serialized into a chat message or the request. */
  references: PaperReference[];
  fragment?: ReturnType<typeof fragmentAt>;
  guideQuote?: ReturnType<typeof guidedSentence>;
  issue?: 'too-many-pages' | 'missing-page' | 'no-text' | 'no-attachments' | 'missing-section' | 'missing-material' | 'unavailable-sections';
}

const MAX_REFERENCED_PAGES = 8;

function referencedPages(text: string) {
  // A list is introduced by a page marker. Numbers in equations and table
  // captions ("Table 2", "式 4") must not be interpreted as page requests.
  const pattern = /第\s*(\d{1,5}(?:\s*(?:页\s*)?[、,和与及至到~—–-]\s*(?:第\s*)?\d{1,5})*)\s*页|\b(?:pages?|pp?\.?)\s*(\d{1,5}(?:\s*(?:[,&~—–-]|and|to)\s*(?:(?:pages?|pp?\.?)\s*)?\d{1,5})*)\b/gi;
  const pages = new Set<number>();
  for (const match of text.normalize('NFKC').matchAll(pattern)) {
    const list = match[1] ?? match[2];
    let previous: number | undefined;
    let end = 0;
    for (const token of list.matchAll(/\d+/g)) {
      const n = Number(token[0]);
      const range = previous !== undefined && /[至到~—–-]|to/i.test(list.slice(end, token.index));
      const step = previous !== undefined && n < previous ? -1 : 1;
      for (let page = range ? previous! : n; ; page += step) {
        pages.add(page);
        if (pages.size > MAX_REFERENCED_PAGES) return [...pages];
        if (page === n) break;
      }
      previous = n;
      end = token.index! + token[0].length;
    }
  }
  return [...pages];
}

const followUp = /^(?:那|那么|还|接着|继续|进一步|为什么|举个例子|换个|再|如果|假如|上面|刚才|前面|它|其中|上述|第二|第三|对应|所以|也就是说|有没|能否|是否|how about|what (?:about|if)|why\b|and\b|then\b|so\b|does it|can you|explain further|continue)|(?:这一步|这一项|第[一二三四五\d]+项|上一个|刚刚|previous|your answer|that term)/i;
const deictic = /(?:本页|这一?页|现在这|这里|此处|当前|这些|这几(?:个|行|段|张|句|项|组|列)|这[个一]?(?:图|张图|段|表|节|部分|公式|个符号|行|句话)|\b(?:here|this (?:page|passage|paragraph|formula|equation|section|table|figure|row|line)|these (?:rows|lines|paragraphs|columns|figures|tables)|current page)\b)/i;
const globalQuestion = /全文|整篇|这篇|概要|概述|概括|总结|贡献|审稿|综述|复现|组会|研究问题|核心|创新|有什么局限|主要发现|summary|summari[sz]e|overview|entire paper|contribution|review the paper|reproduc/i;
const sectionQuestion = /这一?节|本节|这一?章|当前章节|this (section|chapter)/i;

/** Reuse the local navigation index. Resolve cross-language labels first,
 * and never read a bitmap, change an explicit selection or increase the budget. */
function namedReferences(turn: BuddyTurn, scope: BuddyScope, explicit: number[]) {
  if (scope !== 'auto' || explicit.length || turn.attachments.length || turn.pinned ||
      turn.replay?.source === 'pinned') return [];
  const labels = referenceTokens(turn.question.normalize('NFKC'));
  if (!labels.length) return [];
  const { resolve } = referenceIndex(turn.index);
  const refs = new Set<PaperReference>();
  for (const token of labels) {
    const ref = resolve(token, turn.replay?.page ?? turn.position.page);
    if (ref) refs.add(ref);
    if (refs.size === 4) break;
  }
  return [...refs];
}

function referencePassages({ index, position }: BuddyTurn, refs: PaperReference[]) {
  const candidates: BuddyPassage[] = [];
  const details: BuddyPassage[] = [];
  const mentions: BuddyPassage[][] = [];
  // Reserve space for every requested caption before adding surrounding text.
  for (const ref of refs) {
    const hit = findReadingPassage(index, ref.page, '', 0, ref.offset);
    if (!hit) continue;
    candidates.push(hit);
    const i = index.passages.indexOf(hit);
    const next = index.passages[i + 1], prev = index.passages[i - 1];
    if (next?.page === ref.page && (ref.kind === 'table' || ref.offset + ref.text.length > hit.start + hit.text.length)) {
      details.push(next);
    }
    if (prev?.page === ref.page && (ref.kind === 'table' || ref.kind === 'equation')) details.push(prev);
    const passages: BuddyPassage[] = [];
    const nearest = [...ref.mentions].sort((a, b) => Math.abs(a.page - position.page) - Math.abs(b.page - position.page));
    for (const place of nearest.slice(0, 2)) {
      const match = findReadingPassage(index, place.page, '', 0, place.offset);
      if (match) passages.push(match);
    }
    mentions.push(passages);
  }
  return { candidates: [...candidates, ...details, ...mentions.map(m => m[0]).filter(Boolean),
    ...mentions.map(m => m[1]).filter(Boolean)], budget: 1700 };
}

function getFocus(turn: BuddyTurn) {
  const { index, position, question, history, attachments, pinned, replay } = turn;
  const scope = replay?.scope ?? turn.scope;
  const explicit = scope === 'auto' ? referencedPages(question) : [];
  const references = namedReferences(turn, scope, explicit);
  const quote = attachments.find(a => a.pdfLocation?.pageNumber && (a.kind === 'quote' || a.kind === 'screenshot'));
  const lastReading = history[history.length - 1]?.qaContext?.reading;
  let focus = position;
  let source: BuddyReadingContext['source'] = 'viewport';
  let offset: number | undefined;
  let alternateFocus: BuddyPlan['alternateFocus'];
  if (references.length) {
    focus = { page: references[0].page, offset: references[0].offset };
    source = 'explicit';
  } else if (replay && !(scope === 'auto' && explicit.length && explicit[0] !== replay.page)) {
    focus = { page: replay.page };
    offset = replay.offset;
    source = replay.source;
  } else if (scope === 'auto' && explicit.length) {
    focus = { page: explicit[0] };
    source = 'explicit';
  } else if ((scope === 'auto' || scope === 'attachments') && quote?.pdfLocation?.pageNumber) {
    focus = { page: quote.pdfLocation.pageNumber, needle: quote.textContent, ratio: position.ratio };
    source = 'attachment';
  } else if (pinned) {
    focus = pinned;
    source = 'pinned';
  } else if (scope === 'auto' && !attachments.length && lastReading && lastReading.scope !== 'attachments' &&
      (deictic.test(question) || followUp.test(question.trim()))) {
    const canSwitch = lastReading.page !== position.page && index.pages.has(lastReading.page) && index.pages.has(position.page);
    const usePrevious = turn.focusChoice ? turn.focusChoice === 'previous' : !deictic.test(question);
    if (usePrevious) {
      focus = { page: lastReading.page };
      offset = lastReading.offset;
      source = 'previous';
    }
    if (canSwitch) alternateFocus = usePrevious
      ? { source: 'viewport', page: position.page }
      : { source: 'previous', page: lastReading.page };
  }
  const guideQuote = focus.guided && focus.needle && (scope === 'auto' || scope === 'passage')
    ? guidedSentence(index, focus.page, focus.needle, focus.lineChar ?? 0)
    : undefined;
  const positionOffset = offset ?? focus.offset ?? guideQuote?.start ?? findReadingOffset(index, focus.page, focus.needle, focus.ratio);
  const passage = findReadingPassage(index, focus.page, focus.needle, focus.ratio, positionOffset);
  const fragment = scope === 'passage' && positionOffset !== undefined
    ? fragmentAt(index, focus.page, positionOffset, !!replay || focus.offset !== undefined) : undefined;
  const needle = focus.needle?.trim().slice(0, 96);
  // Reuse the short location hint. Never duplicate a long sentence in the prompt.
  const anchor = guideQuote ? Array.from(guideQuote.text).slice(0, 96).join('')
    : needle && passage?.text.includes(needle) ? needle : passage?.text.split('\n').find(line => line.length > 30)?.slice(0, 80);
  return { page: focus.page, source, passage, scope, explicit, anchor, fragment, references, guideQuote, alternateFocus };
}

function selectPassages(turn: BuddyTurn, focus: ReturnType<typeof getFocus>) {
  const { index, question, history, attachments } = turn;
  const { page, source, scope, explicit, passage } = focus;
  if (focus.references.length) return referencePassages(turn, focus.references);
  const pagePassages = index.passages.filter(p => p.page === page);
  const section = passage?.sectionId ? index.passages.filter(p => p.sectionId === passage.sectionId) : [];
  const around = (pool: BuddyPassage[]) => [...pool].sort((a, b) =>
    Math.abs(a.page - page) - Math.abs(b.page - page) ||
    Math.abs(a.start - (passage?.start ?? 0)) - Math.abs(b.start - (passage?.start ?? 0)));
  if (scope === 'attachments' || explicit.length > MAX_REFERENCED_PAGES) return { candidates: [], budget: 0 };
  if (scope === 'page') return { candidates: around(pagePassages), budget: 4000 };
  if (scope === 'section') return { candidates: around(section), budget: 4500 };

  if (!passage && (source === 'attachment' || attachments.length && !index.pages.size)) {
    return { candidates: [], budget: 0 };
  }
  const overview = globalQuestion.test(question) && !deictic.test(question);
  const previous = source === 'previous' ? [...history].reverse().find(m => m.role === 'user')?.content : '';
  const hits = index.search([question, previous?.slice(0, 100)].filter(Boolean).join(' '), overview ? 6 : 4);
  const near = around(pagePassages);
  const candidates: BuddyPassage[] = [];
  if (explicit.length > 1) {
    // Interleave excerpts so the first long page cannot crowd out its
    // comparison partner. Keep a named comparison within its page list.
    const groups = explicit.map(number => [...new Set([
      ...hits.filter(hit => hit.page === number),
      ...index.passages.filter(part => part.page === number),
    ])]);
    const max = Math.max(...groups.map(group => group.length));
    for (let i = 0; i < max; i++) {
      for (const group of groups) if (group[i]) candidates.push(group[i]);
    }
    return { candidates, budget: Math.max(1700, explicit.length * 328) };
  }
  if (passage) candidates.push(passage);
  if (overview) {
    const paper = index.passages;
    // Cover the beginning, results and conclusion, not just the first N characters.
    const abstract = paper.find(p => /abstract|摘要/i.test(p.headings ?? '')) ?? paper[0];
    if (abstract) candidates.push(abstract);
    for (const pattern of [/conclusion|结论/i, /method|approach|方法/i, /experiment|result|实验|结果/i, /limitation|局限/i]) {
      const match = paper.find(p => pattern.test(p.headings ?? ''));
      if (match) candidates.push(match);
    }
    candidates.push(...hits.slice(0, 3));
    const main = paper.filter(p => !/references|bibliography|参考文献/i.test(p.heading ?? ''));
    if (main.length) {
      for (const fraction of [.92, .25, .5, .75, .1]) candidates.push(main[Math.floor(main.length * fraction)]);
    }
  } else if (sectionQuestion.test(question)) {
    candidates.push(...around(section.length ? section : pagePassages));
  } else if (deictic.test(question) || source === 'explicit') {
    candidates.push(...near.slice(0, 3));
  }
  candidates.push(...hits, ...near);
  if (question.trim() && !hits.length && !overview && source === 'viewport' && !deictic.test(question)) {
    const intro = index.passages[0];
    if (intro) candidates.splice(1, 0, intro);
  }
  const budget = overview ? 2900 : source === 'attachment' ? 780 :
    sectionQuestion.test(question) ? 2100 : deictic.test(question) && !hits.length ? 1000 : 1700;
  return { candidates, budget };
}

function collectEvidence(turn: BuddyTurn, focus: ReturnType<typeof getFocus>) {
  const { index } = turn;
  if (focus.scope === 'passage') {
    const fragment = focus.fragment?.current;
    const text = fragment ? '# Page ' + fragment.page + '\n' + fragment.text : '';
    return { text, pages: fragment ? [fragment.page] : [], tokens: estimateTextTokens(text), truncated: false };
  }
  if (focus.scope === 'full') {
    return { text: index.fullText, pages: [...index.pages.keys()], tokens: index.fullTokens, truncated: false };
  }
  const { candidates, budget } = selectPassages(turn, focus);
  const chosen = new Set<BuddyPassage>();
  let cost = 0;
  let truncated = false;
  for (const passage of candidates) {
    if (chosen.has(passage)) continue;
    const extra = estimateTextTokens(passage.text) + 8;
    if (extra + cost > budget) {
      truncated = true;
      continue;
    }
    chosen.add(passage);
    cost += extra;
  }
  const pages = new Map<number, string>();
  let previous: BuddyPassage | undefined;
  for (const passage of [...chosen].sort((a,b) => a.page - b.page || a.start - b.start)) {
    const current = pages.get(passage.page);
    const gap = previous && previous.start + previous.text.length + 3 < passage.start;
    pages.set(passage.page, current ? current + (gap ? '\n[…]\n' : '\n') + passage.text : passage.text);
    previous = passage;
  }
  const text = [...pages].map(([page, body]) => '# Page ' + page + '\n' + body).join('\n\n');
  return { text, pages: [...pages.keys()], tokens: estimateTextTokens(text), truncated };
}

function compactHistory(messages: DocumentChatMessage[]) {
  // Keep complete recent pairs. Large earlier attachments are represented by
  // captions only; the full scrollback remains available on the device.
  let tokens = 0;
  const history: DocumentChatMessage[] = [];
  for (let i = messages.length - 1; i > 0 && history.length < 6; i -= 2) {
    const reply = messages[i];
    const prompt = messages[i - 1];
    if (reply.role !== 'assistant' || prompt.role !== 'user' || !reply.content.trim()) break;
    const captions = (prompt.attachments ?? []).map(a =>
      [a.name, a.summary || a.textContent].filter(Boolean).join(' ').slice(0, 150)).join('\n').slice(0, 400);
    const question = [prompt.content.slice(0, 750), captions].filter(Boolean).join('\n');
    const remaining = 1600 - tokens - estimateTextTokens(question) - 12;
    if (remaining < 80) break;
    let content = tokenPrefix(reply.content, remaining);
    if (content.length < reply.content.length) {
      if (history.length > 0) break;
      content = tokenPrefix(content, remaining - 1) + '…';
    }
    tokens += estimateTextTokens(question) + estimateTextTokens(content) + 12;
    history.unshift(
      { id: prompt.id, createdAt: prompt.createdAt, role: 'user', content: question },
      { id: reply.id, createdAt: reply.createdAt, role: 'assistant', content },
    );
  }
  return { history, tokens };
}

export function planBuddyTurn(turn: BuddyTurn): BuddyPlan {
  const focus = getFocus(turn);
  const { scope, page, passage, source } = focus;
  const requested = scope === 'sections' ? (turn.replay ? turn.replay.sections : turn.sections) ?? [] : undefined;
  const selected = requested && collectSectionEvidence(turn.index, requested, turn.question);
  // Preserve the explicit scope even if the stored offsets no longer map to
  // this PDF. Never fall back to unrelated paper text or conversational history.
  const sections = scope === 'sections' ? (selected ? requested : []) : undefined;
  const evidence = sections
    ? selected ?? { text: '', pages: [], tokens: 0, truncated: false }
    : collectEvidence(turn, focus);
  const attachments = turn.attachments.map(a => {
    if (a.kind !== 'quote') return a;
    // Older history can retain an exact short quote but never trust an ellipsis as the full text.
    const text = a.textContent || (a.summary && !a.summary.endsWith('…') ? a.summary : undefined);
    return { ...a, textContent: text, summary: undefined };
  });
  const imageCount = attachments.filter(a => a.dataUrl?.startsWith('data:image/')).length;
  const hasPayload = imageCount > 0 || attachments.some(a => a.textContent?.trim());
  let issue: BuddyPlan['issue'];
  const unavailable = attachments.some(a => a.kind === 'screenshot' || a.kind === 'image'
    ? !a.dataUrl?.startsWith('data:image/')
    : !a.textContent?.trim());
  if (sections && !selected) {
    issue = 'unavailable-sections';
  } else if (scope === 'passage' && !focus.fragment) {
    issue = turn.index.pages.size ? 'missing-page' : 'no-text';
  } else if (unavailable) {
    issue = 'missing-material';
  } else if (scope === 'attachments') {
    if (!hasPayload) issue = 'no-attachments';
  } else if (focus.explicit.length > MAX_REFERENCED_PAGES) {
    issue = 'too-many-pages';
  } else if (scope === 'auto' && focus.explicit.some(number =>
    !turn.index.pages.has(number) && !attachments.some(a => a.pdfLocation?.pageNumber === number))) {
    issue = 'missing-page';
  } else if (!turn.index.pages.size) {
    if (!hasPayload) issue = 'no-text';
  } else if (!sections && !passage && scope !== 'full' && !hasPayload && (scope !== 'auto' || deictic.test(turn.question) || source === 'explicit')) {
    issue = 'missing-page';
  } else if (scope === 'section' && !passage?.sectionId) {
    issue = 'missing-section';
  }
  const attachmentOnly = !evidence.text && hasPayload;
  const past = compactHistory(sections || scope === 'passage' || scope === 'attachments' || attachmentOnly ? [] : turn.history);
  const focusHint = sections
    ? 'Selected PDF sections: ' + sections.map(s => JSON.stringify(s.title) + ' (p.' + s.startPage + ')').join(', ') +
      '. Only excerpts from these sections are provided. Distinguish the evidence for each. Cite the physical PDF pages.'
    : scope === 'passage'
    ? 'Only the focused excerpt on PDF page ' + page + ' is supplied. Answer from it briefly. Say when the excerpt lacks evidence.'
    : attachmentOnly
    ? 'Use only the attached material. No other PDF text is included.'
    : focus.references.length
    ? 'PDF text excerpts for ' + focus.references.map(ref => referenceLabel(ref, true) + ' (p.' + ref.page + ')').join(', ') +
      '. Use only the supplied text. No image was sent. Flag unclear rows or symbols.'
    : 'Reader focus: PDF page ' + page + (passage?.heading ? ', ' + passage.heading : '') +
      (source === 'previous' ? ' (follow-up to the previous discussion)' : '') + '.' +
      (focus.anchor && source !== 'explicit' && source !== 'attachment' ? ' Near ' + JSON.stringify(focus.anchor) + '.' : '') +
      (scope === 'full' ? '' : ' Only excerpts are supplied. Missing evidence here does not imply absence from the paper.');
  const attachmentHint = attachments.some(a => a.mimeType === 'application/pdf' || a.kind === 'paper')
    ? 'Additional papers are excerpts. Cite them by attachment name. Reserve [[p.N|...]] for the open PDF only.'
    : '';
  const content = [focusHint, attachmentHint, turn.lens, turn.question.trim()].filter(Boolean).join('\n\n');
  const paperTokens = evidence.tokens;
  const attachmentTokens = attachments.reduce((n, a) =>
    n + estimateTextTokens([a.name, a.summary, a.textContent].filter(Boolean).join('\n')) + 6, 0);
  // The fixed allowance covers the standard backend anchor instructions and message wrappers.
  const estimatedInput = 230 + estimateTextTokens(turn.systemPrompt ?? '') + (attachmentOnly ? 0 : estimateTextTokens(turn.title ?? '')) +
    estimateTextTokens(content) + paperTokens + past.tokens + attachmentTokens;
  return {
    reading: {
      scope: attachmentOnly && !sections ? 'attachments' : scope,
      ...(sections ? { sections } : {}),
      ...(focus.fragment ? { passageNumber: focus.fragment.number } : {}),
      source: sections ? 'explicit' : source,
      page: sections?.[0]?.startPage ?? page,
      offset: sections?.[0]?.start ?? focus.fragment?.current.start ?? passage?.start ?? 0,
      heading: sections?.map(item => item.title).join(' · ') ?? (attachmentOnly ? undefined : passage?.heading),
      pages: evidence.pages,
      paperTokens, estimatedInput, historyTokens: past.tokens, imageCount,
      truncated: evidence.truncated,
    },
    documentText: evidence.text,
    content, attachments, history: past.history, alternateFocus: focus.alternateFocus,
    hasSection: Boolean(passage?.sectionId), fragment: focus.fragment, guideQuote: focus.guideQuote, issue, references: focus.references,
  };
}
