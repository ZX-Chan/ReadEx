type AutoSyncSettings = {
  enabled: boolean;
  owner: string;
  repo: string;
  tokenConfigured: boolean;
  autoSyncOnStartup: boolean;
  autoSyncIntervalMinutes: number;
  autoSyncPaused?: boolean;
};

export type SyncPlan = { nextAt: number; offline: boolean };

export function createSyncSchedule(env: {
  now: () => number;
  online: () => boolean;
  busy: () => boolean;
  arm: (run: () => void, delay: number) => () => void;
  sync: () => void;
  publish: (plan: SyncPlan) => void;
}) {
  let cancel: (() => void) | undefined;
  let period = 0;
  let offline = false;
  let generation = 0;
  function plan(delay: number) {
    cancel?.();
    const ticket = ++generation;
    cancel = delay > 0 ? env.arm(() => { if (ticket === generation) run(); }, delay) : undefined;
    env.publish({ nextAt: delay ? env.now() + delay : 0, offline });
  }
  function run() {
    offline = !env.online();
    plan(offline ? 0 : period);
    if (!offline && !env.busy()) env.sync();
  }
  return {
    configure(settings: AutoSyncSettings, startup = false) {
      offline = false;
      const enabled = settings.enabled && settings.tokenConfigured && settings.owner &&
        settings.repo && !settings.autoSyncPaused;
      period = enabled ? Math.max(0, settings.autoSyncIntervalMinutes || 0) * 60_000 : 0;
      plan(enabled && startup && settings.autoSyncOnStartup ? 2500 : period);
    },
    reconnect() { if (offline && env.online()) run(); },
    dispose() {
      generation++;
      offline = false;
      cancel?.();
    },
  };
}
