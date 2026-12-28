import type { PaperAnnotation } from '../../types/reader';
import { PENS } from './selectionPens.ts';

// Legacy block ids include the initial ink. References use them as anchors,
// so changing the pen must never regenerate an id.
export function recolorMark(mark: PaperAnnotation, pen: string): PaperAnnotation {
  if ((mark.blockType !== 'user-highlight' && mark.blockType !== 'user-underline') ||
      !PENS.some(item => item.key === pen)) return mark;
  const underline = pen === 'underline';
  return { ...mark, blockType: underline ? 'user-underline' : 'user-highlight', markInk: underline ? '#3b82f6' : pen };
}

export interface AnnotationRemoval {
  mark: PaperAnnotation;
  before?: string;
  after?: string;
}

export function rememberRemoval(marks: PaperAnnotation[], id: string, note?: string): AnnotationRemoval | undefined {
  const index = marks.findIndex(item => item.id === id);
  if (index === -1) return;
  const mark = marks[index];
  return {
    mark: note !== undefined && note !== mark.note ? { ...mark, note, updatedAt: Date.now() } : mark,
    before: marks[index - 1]?.id, after: marks[index + 1]?.id,
  };
}

// New marks go to the front of the list. Reinsert just this mark between
// its neighbours rather than rolling the whole document back.
export function restoreAnnotation(current: PaperAnnotation[], { mark, before, after }: AnnotationRemoval) {
  if (current.some(item => item.id === mark.id)) return current;
  const next = current.findIndex(item => item.id === after);
  const prev = current.findIndex(item => item.id === before);
  const index = next >= 0 ? next : prev >= 0 ? prev + 1 : current.length;
  return [...current.slice(0, index), mark, ...current.slice(index)];
}
