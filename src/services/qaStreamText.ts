import { cleanQaAssistantOutput } from '../utils/qaOutput.ts';

interface QaTextHandlers {
  onDelta?: (delta: string, fullText: string) => void;
  onReasoningDelta?: (delta: string, fullReasoning: string) => void;
}

/** Keep the first text immediate. Coalesce bursts before cleaning and rendering
 * the entire Markdown answer. Flush before every exit, including cancellation. */
export function createQaStreamText(handlers: QaTextHandlers) {
  let raw = '';
  let answer = '';
  let reasoning = '';
  let pending = '';
  let pendingReasoning = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = -Infinity;

  const flush = () => {
    clearTimeout(timer);
    timer = undefined;
    last = performance.now();
    if (pendingReasoning) {
      const delta = pendingReasoning;
      pendingReasoning = '';
      reasoning += delta;
      handlers.onReasoningDelta?.(delta, reasoning);
    }
    if (pending) {
      const delta = pending;
      pending = '';
      raw += delta;
      answer = cleanQaAssistantOutput(raw);
      handlers.onDelta?.(delta, answer);
    }
    return answer;
  };
  return {
    append(kind: 'delta' | 'reasoning_delta', text: string) {
      if (!text) return;
      if (kind === 'delta') pending += text;
      else pendingReasoning += text;
      const delay = 40 - (performance.now() - last);
      if (delay <= 0 || (kind === 'delta' && !raw)) flush();
      else timer ??= setTimeout(flush, delay);
    },
    flush,
  };
}
