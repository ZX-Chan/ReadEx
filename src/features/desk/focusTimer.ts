export const DEFAULT_FOCUS = 25;
export const MAX_FOCUS = 180;
export const BREAK_MINUTES = 5;
const MINUTE = 60_000;

export type Session = { phase: 'focus' | 'break' } & (
  | { status: 'running'; endsAt: number }
  | { status: 'paused'; remaining: number }
  | { status: 'done'; endsAt: number }
);

export interface FocusClock {
  minutes: number;
  session: Session | null;
}

export type ClockAction =
  | { type: 'start'; minutes: number }
  | { type: 'pause' | 'resume' | 'stop' | 'break' | 'tick' };

function validMinutes(minutes: unknown): minutes is number {
  return typeof minutes === 'number' && Number.isInteger(minutes) && minutes >= 1 && minutes <= MAX_FOCUS;
}

export function sessionLength(state: FocusClock) {
  return (state.session?.phase === 'break' ? BREAK_MINUTES : state.minutes) * MINUTE;
}

export function remainingTime(state: FocusClock, now: number) {
  const { session } = state;
  if (!session) return sessionLength(state);
  if (session.status === 'paused') return session.remaining;
  if (session.status === 'done') return 0;
  return Math.max(0, Math.min(sessionLength(state), session.endsAt - now));
}

// Store a deadline rather than decrementing a counter every second. Renderer
// throttling, sleep and reopening the app do not extend an active session.
export function normalizeClock(value: unknown, now: number): FocusClock {
  const saved = value && typeof value === 'object' ? value as Partial<FocusClock> : {};
  const minutes = validMinutes(saved.minutes) ? saved.minutes : DEFAULT_FOCUS;
  const { session } = saved;
  const idle = { minutes, session: null };
  if (!session || !validMinutes(saved.minutes)) return idle;
  const { phase } = session;
  if (phase !== 'focus' && phase !== 'break') return idle;
  const length = sessionLength({ minutes, session });
  if (session.status === 'paused' && Number.isFinite(session.remaining) && session.remaining > 0 && session.remaining <= length) {
    return { minutes, session: { phase, status: 'paused', remaining: session.remaining } };
  }
  if (session.status === 'running' || session.status === 'done') {
    const { endsAt } = session;
    if (!Number.isFinite(endsAt) || endsAt > now + length || endsAt < now - 8 * 60 * MINUTE) return idle;
    if (endsAt <= now) return { minutes, session: { phase, status: 'done', endsAt } };
    if (session.status === 'running') return { minutes, session: { phase, status: 'running', endsAt } };
  }
  return idle;
}

export function updateClock(clock: FocusClock, action: ClockAction, now: number): FocusClock {
  const { session, minutes } = clock;
  if (action.type === 'stop') return { minutes, session: null };
  if (action.type === 'start' && validMinutes(action.minutes)) {
    return {
      minutes: action.minutes,
      session: { phase: 'focus', status: 'running', endsAt: now + action.minutes * MINUTE },
    };
  }
  if (action.type === 'break') {
    return { minutes, session: { phase: 'break', status: 'running', endsAt: now + BREAK_MINUTES * MINUTE } };
  }
  if (!session) return clock;
  const phase = session.phase;
  if (session.status === 'running' && now >= session.endsAt) {
    return { minutes, session: { phase, status: 'done', endsAt: session.endsAt } };
  }
  if (action.type === 'pause' && session.status === 'running') {
    return { minutes, session: { phase, status: 'paused', remaining: remainingTime(clock, now) } };
  }
  if (action.type === 'resume' && session.status === 'paused') {
    return { minutes, session: { phase, status: 'running', endsAt: now + session.remaining } };
  }
  return clock;
}

export function formatClock(ms: number) {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}
