import type { OpenAICompatibleSummaryOptions as Options } from '../types/reader.ts';

export interface SummaryJob {
  documentId: string;
  promptVersion: string;
  presetId: string;
  force?: boolean;
}

function requestSignature(options: Options, job: SummaryJob) {
  return JSON.stringify([
    job.documentId, job.promptVersion, job.presetId, options.baseUrl, options.model,
    options.apiMode, options.cliKind, options.cliPath, options.temperature,
    options.reasoningEffort, options.reasoningMode, options.reasoningMeta,
    options.outputLanguage, options.responseLanguage, options.blocks,
    // Compare the exact text used by the model, including same-size revisions.
    options.documentText,
  ]);
}

// Durable identity for the local cache. Never write the full request into
// a filename or history, and allow credential rotation on the same preset.
export async function summaryCacheKey(options: Options, job: SummaryJob): Promise<string> {
  const bytes = new TextEncoder().encode(requestSignature(options, job));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'summary-v2-' + Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
}

// Keep a short bridge between the first response and the two independent
// cache writers. No credentials, document text or responses go to storage here.
const BRIDGE_MS = 20_000;

export function createSummaryJobs<T>(request: (options: Options) => Promise<T>, now = Date.now) {
  type Entry = { result: Promise<T>; expires: number };
  const jobs = new Map<string, Entry>();
  return (options: Options, job: SummaryJob): Promise<T> => {
    const key = requestSignature(options, job);
    const pending = jobs.get(key);
    if (pending && (pending.expires === Infinity || (!job.force && pending.expires > now()))) {
      return pending.result;
    }

    const forget = () => { if (jobs.get(key) === entry) jobs.delete(key); };
    const result = Promise.resolve().then(() => request(options));
    const entry: Entry = { result, expires: Infinity };
    jobs.set(key, entry);
    void result.then(() => {
      entry.expires = now() + BRIDGE_MS;
      if (typeof window !== 'undefined') window.setTimeout(forget, BRIDGE_MS);
    }, forget);
    return result;
  };
}
