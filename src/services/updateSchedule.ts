const NORMAL = 12 * 60 * 60 * 1000;
const STARTUP = 4000;
export type CheckRecord = { version: string; checkedAt: number; latest: string };

export function startupCheckDelay(now: number, version: string, record: CheckRecord | null): number {
  // Re-check a known upgrade to recover the verified installer path after a restart.
  if (!record || record.version !== version || record.latest !== version ||
      !Number.isFinite(record.checkedAt) || record.checkedAt <= 0 || record.checkedAt > now) return STARTUP;
  return Math.max(STARTUP, NORMAL - (now - record.checkedAt));
}

export function createUpdateSchedule(env: {
  arm: (run: () => Promise<void>, delay: number) => () => void;
  check: () => Promise<boolean>;
}) {
  let failures = 0;
  let cancel: (() => void) | undefined;
  let ticket = 0;
  let disposed = false;
  function plan(delay: number) {
    if (disposed) return;
    cancel?.();
    const id = ++ticket;
    cancel = env.arm(async () => {
      if (id !== ticket) return;
      const ok = await env.check().catch(() => false);
      if (id === ticket) result(ok);
    }, delay);
  }
  function result(success: boolean) {
    failures = success ? 0 : Math.min(3, failures + 1);
    plan(success ? NORMAL : [60_000, 5 * 60_000, 30 * 60_000][failures - 1]);
  }
  return {
    start: plan,
    result,
    reconnect() { if (failures) plan(1000); },
    dispose() {
      ticket++;
      disposed = true;
      cancel?.();
    },
  };
}
