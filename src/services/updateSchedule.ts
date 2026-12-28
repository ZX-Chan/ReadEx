const NORMAL = 12 * 60 * 60 * 1000;
const STARTUP = 2400;

// Process state survives a renderer reload, but not a fresh app launch.
export function startupCheckDelay(now: number, checkedAt: number): number {
  if (!Number.isFinite(checkedAt) || checkedAt <= 0 || checkedAt > now) return STARTUP;
  return Math.max(STARTUP, NORMAL - (now - checkedAt));
}

export function createUpdateSchedule(env: {
  arm: (run: () => Promise<void>, delay: number) => () => void;
  check: () => Promise<boolean>;
}) {
  let failures = 0;
  let retryAt = 0;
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
  function result(success: boolean, retryAtMs = 0) {
    retryAt = success ? 0 : retryAtMs;
    failures = success ? 0 : Math.min(3, failures + 1);
    const retry = retryAt - Date.now();
    plan(success ? NORMAL : retry > 0 ? retry : [60_000, 5 * 60_000, 30 * 60_000][failures - 1]);
  }
  return {
    start: plan,
    result,
    reconnect() { if (failures && retryAt <= Date.now()) plan(1000); },
    dispose() {
      ticket++;
      disposed = true;
      cancel?.();
    },
  };
}
