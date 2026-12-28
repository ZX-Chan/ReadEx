import { SCENES, sceneNames, type Illustration } from './appearance.ts';
import { MAX_QUOTE, MAX_REFLECTION, postcardText, postcardTitle } from './postcardText.ts';
import type { PostcardSource } from './paintPostcard.ts';

export interface AlbumCard extends PostcardSource {
  id: string;
  workspaceId: string;
  scene: Illustration;
  night: boolean;
  note: string;
  edited: boolean;
  createdAt: number;
  updatedAt: number;
}

interface Draft {
  source: PostcardSource;
  workspaceId: string;
  scene: Illustration;
  night: boolean;
  excerpt: string;
  note: string;
}

const shortString = (value: unknown, length: number): value is string =>
  typeof value === 'string' && value.length <= length * 2 && Array.from(value).length <= length;

export function readPostcard(value: unknown): AlbumCard | null {
  if (!value || typeof value !== 'object') return null;
  const { id, workspaceId, scene, night, title, creators, year, page, excerpt, note,
    edited, createdAt, updatedAt } = value as AlbumCard;
  if (!shortString(id,128) || !id.trim() || !shortString(workspaceId,4096) || !workspaceId.trim() ||
      !SCENES.includes(scene) || typeof night !== 'boolean' || typeof edited !== 'boolean' ||
      !shortString(title,4096) || !shortString(creators,32768) || !shortString(year,80) ||
      (page !== undefined && (!Number.isSafeInteger(page) || page < 1)) ||
      !shortString(excerpt,MAX_QUOTE) || !postcardText(excerpt) || !shortString(note,MAX_REFLECTION) ||
      !Number.isSafeInteger(createdAt) || !Number.isSafeInteger(updatedAt) ||
      createdAt < 1 || updatedAt < createdAt || updatedAt > 8640000000000000) return null;
  return { id, workspaceId, scene, night, title: postcardTitle(title), creators, year,
    page, excerpt, note, edited, createdAt, updatedAt };
}

export function editedExcerpt(source: PostcardSource, excerpt: string) {
  return ('edited' in source && source.edited === true) || postcardText(source.excerpt) !== postcardText(excerpt);
}

// Keep a self-contained, editable snapshot. Never save the pre-edit selection,
// the rest of the page, canvas data, or the surrounding document object.
export function cardRecord(draft: Draft, previous?: AlbumCard): AlbumCard {
  const { title, creators, year, page } = draft.source;
  const now = Math.max(Date.now(), (previous?.updatedAt ?? 0) + 1);
  const record = readPostcard({
    id: previous?.id ?? crypto.randomUUID(),
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    workspaceId: draft.workspaceId,
    title, creators, year, page,
    excerpt: draft.excerpt.trim(), note: draft.note.trim(), scene: draft.scene, night: draft.night,
    edited: editedExcerpt(draft.source, draft.excerpt),
  });
  if (!record) throw new Error('Invalid postcard');
  return record;
}

function fold(value: string) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g,' ').trim();
}

export function albumMatches(card: AlbumCard, search: string) {
  const query = fold(search);
  if (!query) return true;
  const page = /^(?:p\s*\.?\s*(\d+)|第\s*(\d+)\s*页)$/.exec(query);
  if (page) return card.page === Number(page[1] || page[2]);
  return [card.title, card.creators, card.year, card.excerpt, card.note, ...sceneNames[card.scene]]
    .some(field => fold(field).includes(query));
}

export function shuffledCard(cards: AlbumCard[], lastId?: string) {
  const pool = cards.length > 1 && lastId ? cards.filter(card => card.id !== lastId) : cards;
  return pool[Math.floor(Math.random() * pool.length)];
}

// Copy the excerpt and its attribution. Notes may be private.
export function postcardCopy(card: AlbumCard, chinese: boolean) {
  const page = card.page ? 'PDF p.' + card.page : '';
  const edit = card.edited ? chinese ? '摘录有改动' : 'Edited excerpt' : '';
  const source = [card.title, card.creators, card.year, page, edit].filter(Boolean).join(' · ');
  return [postcardText(card.excerpt),source].filter(Boolean).join('\n');
}
