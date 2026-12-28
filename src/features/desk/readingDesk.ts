// Small local records, separate from notes, AI history and synced library data.
export const SLIP_LIMIT = 320;
export const LIBRARY_PREFIX = 'native-library:';

export interface ReadingSlip {
  workspaceId: string;
  page: number;
  thought: string;
  updatedAt: number;
  /** A display name for stand-alone documents only. Never used to open a file. */
  label?: string;
}

export interface ReadingDesk {
  queue: string[];
  slips: ReadingSlip[];
}

export type DeskChange =
  | { kind: 'enqueue'; ids: string[] }
  | { kind: 'insert'; id: string; at: number }
  | { kind: 'move'; id: string; step: -1 | 1 }
  | { kind: 'dequeue'; id: string }
  | { kind: 'dequeueMany'; ids: string[] }
  | { kind: 'write'; slip: ReadingSlip }
  | { kind: 'erase'; workspaceId: string }
  | { kind: 'forget'; ids: string[] };

function validId(value: unknown): value is string {
  return typeof value === 'string' && !!value.trim() && value.length <= 4096;
}

function normalizeSlip(value: unknown): ReadingSlip | null {
  if (!value || typeof value !== 'object') return null;
  const { workspaceId, page, thought, updatedAt, label } = value as ReadingSlip;
  if (!validId(workspaceId) || !Number.isSafeInteger(page) || page < 1 || !Number.isFinite(updatedAt) ||
      typeof thought !== 'string') return null;
  const slip: ReadingSlip = { workspaceId, page, updatedAt, thought: thought.trim().slice(0, SLIP_LIMIT) };
  if (!workspaceId.startsWith(LIBRARY_PREFIX) && typeof label === 'string') slip.label = label.trim().slice(0, 240);
  return slip;
}

export function normalizeDesk(value: unknown): ReadingDesk {
  const data = value && typeof value === 'object' ? value as Partial<ReadingDesk> : {};
  const slips = new Map<string, ReadingSlip>();
  if (Array.isArray(data.slips)) {
    for (const item of data.slips) {
      const slip = normalizeSlip(item);
      if (slip && (slips.get(slip.workspaceId)?.updatedAt ?? -Infinity) < slip.updatedAt) {
        slips.set(slip.workspaceId, slip);
      }
    }
  }
  return {
    queue: Array.isArray(data.queue) ? Array.from(new Set(data.queue.filter(validId))) : [],
    slips: Array.from(slips.values()).sort((a, b) => b.updatedAt - a.updatedAt),
  };
}

export function changeDesk(desk: ReadingDesk, change: DeskChange): ReadingDesk {
  switch (change.kind) {
    case 'enqueue': {
      const queue = Array.from(new Set([...desk.queue, ...change.ids.filter(validId)]));
      return queue.length === desk.queue.length ? desk : { ...desk, queue };
    }
    case 'dequeue':
      return { ...desk, queue: desk.queue.filter(id => id !== change.id) };
    case 'dequeueMany': {
      const remove = new Set(change.ids);
      return { ...desk, queue: desk.queue.filter(id => !remove.has(id)) };
    }
    case 'insert': {
      if (!validId(change.id) || desk.queue.includes(change.id)) return desk;
      const queue = [...desk.queue];
      queue.splice(Math.max(0, change.at), 0, change.id);
      return { ...desk, queue };
    }
    case 'move': {
      const from = desk.queue.indexOf(change.id);
      const to = from + change.step;
      if (from < 0 || to < 0 || to >= desk.queue.length) return desk;
      const queue = [...desk.queue];
      [queue[from], queue[to]] = [queue[to], queue[from]];
      return { ...desk, queue };
    }
    case 'write': {
      const slip = normalizeSlip(change.slip);
      if (!slip) return desk;
      const slips = [slip, ...desk.slips.filter(item => item.workspaceId !== slip.workspaceId)];
      return { ...desk, slips: slips.sort((a, b) => b.updatedAt - a.updatedAt) };
    }
    case 'erase':
      return { ...desk, slips: desk.slips.filter(slip => slip.workspaceId !== change.workspaceId) };
    case 'forget': {
      const ids = new Set(change.ids);
      return {
        queue: desk.queue.filter(id => !ids.has(id)),
        slips: desk.slips.filter(({ workspaceId }) =>
          !workspaceId.startsWith(LIBRARY_PREFIX) || !ids.has(workspaceId.slice(LIBRARY_PREFIX.length))),
      };
    }
  }
}
