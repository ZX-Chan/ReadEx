import type { DocumentChatAttachment } from '../../types/reader';
import { referenceIndex, referenceTokens } from '../pdf/pdfReferenceIndex.ts';
import { planBuddyTurn, type ReadingPosition } from './buddyContext.ts';
import { buildBuddyIndex, guidedSentence, type BuddyIndex } from './buddyIndex.ts';

export interface QuestionQuote { page: number; text: string }
export interface ReadingQuestion {
  id: string;
  question: string;
  source: QuestionQuote;
  clue?: QuestionQuote;
  solved?: boolean;
  createdAt: number;
}
export interface QuestionClue {
  id: string;
  quote: QuestionQuote;
  reason: 'reference' | 'term';
}

export const MAX_QUESTION_LENGTH = 600;
export const MAX_QUESTION_QUOTE = 1800;
export const questionStorageKey = (workspaceId: string) => 'readex:reading-questions:v1:' + workspaceId;

function validText(value: unknown, max: number) {
  return typeof value === 'string' && value.length <= max && !!value.trim();
}
export function validQuestionQuote(quote?: QuestionQuote): quote is QuestionQuote {
  return !!quote && Number.isSafeInteger(quote.page) && quote.page > 0 && validText(quote.text, MAX_QUESTION_QUOTE);
}

export function parseReadingQuestions(raw: string | null): ReadingQuestion[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const ids = new Set<string>();
    return parsed.filter(q => {
      if (!q || !validText(q.id, 100) || ids.has(q.id) || !Number.isFinite(q.createdAt)
          || !validText(q.question, MAX_QUESTION_LENGTH) || !validQuestionQuote(q.source)
          || (q.clue !== undefined && !validQuestionQuote(q.clue))) return false;
      ids.add(q.id);
      return true;
    });
  } catch {
    return [];
  }
}

const flat = (text: string) => text.replace(/\s+/g, ' ').trim();
const normalize = (s: string) => flat(s).normalize('NFKC').toLowerCase().replace(/[‐‑‒–—-]/g, ' ');
export const sameQuote = (a: QuestionQuote, b: QuestionQuote) =>
  a.page === b.page && flat(a.text) === flat(b.text);

const generic = new Set(('into with from have using used how what which when where that this those these than between '
  + 'figure table model models approach method proposed experiment experiments results study using their under data '
  + 'training setting settings based show shows does paper over improve improves performance different').split(' '));

function terms(text: string) {
  const found = new Set<string>();
  for (const match of normalize(text).matchAll(/[a-z][a-z0-9]{3,}|\p{Script=Han}{3,}/gu)) {
    const term = match[0];
    if (generic.has(term)) continue;
    if (!/^\p{Script=Han}/u.test(term)) found.add(term);
    else for (let i = 0; i + 2 < term.length; i++) {
      const key = term.slice(i, i + 3);
      if (!/[的了是及和在有为与这那该个于将本文研究提出方法结果实验模型如何什么]/.test(key)) found.add(key);
    }
  }
  return found;
}

function matchesTerms(q: ReadingQuestion, text: string) {
  const signal = q.question + ' ' + q.source.text;
  const here = terms(text);
  const query = terms(signal);
  const overlap = [...query].filter(word => here.has(word));
  if (overlap.length >= 2) return true;
  if (!/\d/.test(text)) return false;
  // Permit a single quantitative anchor only for a typed term, acronym or compound.
  if (overlap.length && terms(q.question).has(overlap[0])) return true;
  const acronym = new Set(text.match(/\b[A-Z][A-Z0-9]{2,10}\b/g));
  if (signal.match(/\b[A-Z][A-Z0-9]{2,10}\b/g)?.some(word => acronym.has(word))) return true;
  return signal.match(/[a-z]{2,}[-‐‑][a-z]{3,}/gi)?.some(term => normalize(text).includes(normalize(term))) ?? false;
}

/** Only inspect the visible line (or its sentence) and explicit targets on the current page.
 * A possible clue is transient until the reader decides to keep it. */
export function findQuestionClues(
  questions: ReadingQuestion[],
  index: BuddyIndex | undefined,
  position: ReadingPosition,
): QuestionClue[] {
  const page = position.page;
  if (!index?.pages.has(page)) return [];
  const pending = questions.filter(q => !q.solved && q.source.page !== page && q.clue?.page !== page);
  if (!pending.length) return [];
  const line = position.needle?.trim() ?? '';
  const sentence = line && guidedSentence(index, page, line, position.lineChar ?? 0);
  const text = sentence && sentence.text.length <= MAX_QUESTION_QUOTE ? sentence.text : line;
  const matches: QuestionClue[] = [];
  for (const q of pending) {
    const named = referenceTokens(q.question.normalize('NFKC'));
    const tokens = named.length ? named : referenceTokens(q.source.text.normalize('NFKC'));
    const hit = tokens.map(t => referenceIndex(index).resolve(t, q.source.page))
      .find(ref => ref && ref.page === page && (!position.guided || !line || normalize(ref.text).includes(normalize(line))));
    if (hit && validText(hit.text, MAX_QUESTION_QUOTE)) {
      matches.push({ id: q.id, quote: { page, text: hit.text.trim() }, reason: 'reference' });
    } else if (!named.length && text.length >= 6 && text.length <= MAX_QUESTION_QUOTE && matchesTerms(q, text)) {
      matches.push({ id: q.id, quote: { page, text }, reason: 'term' });
    }
  }
  return matches.sort((a, b) => Number(b.reason === 'reference') - Number(a.reason === 'reference'));
}

export function questionAttachment(quote: QuestionQuote, id: string): DocumentChatAttachment {
  return {
    id: 'question-' + id, name: 'PDF · p.' + quote.page, kind: 'quote', mimeType: 'text/plain',
    pdfLocation: { pageNumber: quote.page }, size: quote.text.length, textContent: quote.text,
  };
}

const emptyIndex = buildBuddyIndex('');

export function planQuestionPair(
  item: ReadingQuestion, clue: QuestionQuote, question: string,
  options: { systemPrompt?: string; lens?: string } = {},
) {
  if (!validQuestionQuote(item.source) || !validQuestionQuote(clue) || sameQuote(item.source, clue)
      || !validText(question, MAX_QUESTION_LENGTH)) throw new Error('Invalid question or excerpts');
  const attachments = [
    questionAttachment(item.source, item.id + '-source'),
    questionAttachment(clue, item.id + '-clue'),
  ];
  const plan = planBuddyTurn({
    index: emptyIndex, position: { page: item.source.page }, question: question.trim(),
    systemPrompt: options.systemPrompt, lens: options.lens, history: [], scope: 'attachments', attachments,
  });
  return { ...plan, question: question.trim() };
}
