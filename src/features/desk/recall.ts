import type { PaperHistoryRecord } from '../../types/reader';
import { cleanQaAssistantOutput } from '../../utils/qaOutput.ts';
import type { DiscussionLink } from '../literature/readingResume';

export type RecallSource = Pick<DiscussionLink, 'workspaceId' | 'sessionId' | 'messageId'>;

export interface RecallCard extends RecallSource {
  added: number;
  stage: number;
  due: number;
}

export interface RecallContent extends DiscussionLink {
  title: string;
  heading?: string;
  answer: string;
}

// The stored record is just a pointer and a schedule. No copied messages,
// files, chat reasoning or generated prompts.
const intervals = [1, 3, 7, 14, 30];

export function recallKey({ workspaceId, sessionId, messageId }: RecallSource) {
  return JSON.stringify([workspaceId, sessionId, messageId]);
}

export function resetCard({ workspaceId, sessionId, messageId }: RecallSource, now: number): RecallCard {
  return { workspaceId, sessionId, messageId, added: now, stage: 0, due: now };
}

function validTimestamp(value: number) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 8.64e15;
}

export function normalizeRecall(data: unknown): RecallCard[] {
  const result = new Map<string, RecallCard>();
  if (Array.isArray(data)) {
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const { workspaceId, sessionId, messageId, stage, added, due } = item as RecallCard;
      if (![workspaceId, sessionId, messageId].every(id => typeof id === 'string' && id.trim() && id.length <= 4096) ||
          !Number.isInteger(stage) || stage < 0 || stage >= intervals.length || !validTimestamp(added) ||
          !validTimestamp(due)) continue;
      result.set(recallKey(item), { workspaceId, sessionId, messageId, stage, added, due });
    }
  }
  return [...result.values()];
}

export function reviewDays(card: RecallCard) {
  return intervals[card.stage];
}

export function nextRecall(card: RecallCard, remembered: boolean, now: number): RecallCard {
  if (!remembered) return { ...card, stage: 0, due: now + 10 * 60_000 };
  const due = new Date(now);
  due.setDate(due.getDate() + reviewDays(card));
  due.setHours(0, 0, 0, 0);
  return { ...card, stage: Math.min(card.stage + 1, intervals.length - 1), due: due.getTime() };
}

export function changeCard(cards: RecallCard[], source: RecallSource, card: RecallCard | null) {
  const id = recallKey(source);
  if (card && recallKey(card) !== id) return cards;
  const index = cards.findIndex(existing => recallKey(existing) === id);
  if (index < 0) return card ? [...cards, card] : cards;
  return card ? cards.map((existing, i) => i === index ? card : existing) : cards.filter((_, i) => i !== index);
}

// Read just the requested workspaces on opening the deck. An edited/deleted
// session must never silently retarget a card to a different answer.
export function collectRecall(cards: RecallCard[], history: Record<string, PaperHistoryRecord>) {
  const wanted = new Set(cards.map(recallKey));
  const content = new Map<string, RecallContent>();
  for (const workspaceId of new Set(cards.map(card => card.workspaceId))) {
    const record = history[workspaceId];
    if (!record || record.workspaceId !== workspaceId) continue;
    for (const { id: sessionId, messages } of record.qaSessions) {
      for (let i = 1; i < messages.length; i++) {
        const message = messages[i];
        const previous = messages[i - 1];
        if (previous.role !== 'user' || message.role !== 'assistant' || message.renderMode === 'html') continue;
        const address = { workspaceId, sessionId, messageId: message.id };
        const key = recallKey(address);
        if (!wanted.has(key)) continue;
        const question = previous.content?.trim();
        const answer = cleanQaAssistantOutput(message.content);
        if (!question || !answer) continue;
        const reading = message.qaContext?.reading;
        const page = reading && Number.isSafeInteger(reading.page) && reading.page > 0 ? reading.page : undefined;
        content.set(key, {
          ...address, question, answer, page, title: record.document?.title || '', heading: reading?.heading,
        });
      }
    }
  }
  return content;
}
