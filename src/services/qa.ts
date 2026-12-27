import { invoke } from '../platform/electron/core';
import { listen } from '../platform/electron/event';
import type {
  OpenAICompatibleQaOptions,
  ChatTokenUsage,
} from '../types/reader';
import { cleanQaAssistantOutput } from '../utils/qaOutput';
import { createQaStreamText } from './qaStreamText';

const QA_STREAM_EVENT = 'paperquay://qa-stream';

interface QaStreamEventPayload {
  requestId: string;
  kind: 'delta' | 'reasoning_delta' | 'aborted' | 'done' | 'error' | 'usage';
  usage?: ChatTokenUsage;
  text?: string | null;
  error?: string | null;
}

interface QaStreamHandlers {
  signal?: AbortSignal;
  onUsage?: (usage: ChatTokenUsage) => void;
  onRequestId?: (requestId: string) => void;
  onDelta?: (text: string, fullText: string) => void;
  onReasoningDelta?: (delta: string, fullReasoning: string) => void;
  onAborted?: (fullText: string) => void;
  onDone?: (fullText: string) => void;
  onError?: (message: string) => void;
}

export async function cancelDocumentQaStream(requestId: string): Promise<void> {
  if (!requestId) return;
  try {
    await invoke<void>('cancel_document_qa_stream', { requestId });
  } catch {
    // Ignore cancel errors if stream already finished.
  }
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === 'string') {
    return error;
  }

  return fallback;
}

export async function askDocumentOpenAICompatible(
  options: OpenAICompatibleQaOptions,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted();
  const requestId = signal ? crypto.randomUUID() : undefined;
  const cancel = () => { if (requestId) void cancelDocumentQaStream(requestId); };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    return cleanQaAssistantOutput(await invoke<string>('ask_document_openai_compatible', { requestId, options }));
  } catch (error) {
    signal?.throwIfAborted();
    throw new Error(toErrorMessage(error, '调用论文问答接口失败'));
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
}

export async function askDocumentOpenAICompatibleStream(
  options: OpenAICompatibleQaOptions,
  handlers: QaStreamHandlers = {},
): Promise<string> {
  const requestId = crypto.randomUUID();
  handlers.onRequestId?.(requestId);
  const text = createQaStreamText(handlers);
  let streamError = '';
  let aborted = false;
  // Electron's invoke reply and the queued webContents.send events travel
  // separately. Only the terminal event guarantees delivery of the last delta.
  let finish!: () => void;
  const terminal = new Promise<void>(resolve => { finish = resolve; });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const unlisten = await listen<QaStreamEventPayload>(QA_STREAM_EVENT, (event) => {
    const payload = event.payload;

    if (!payload || payload.requestId !== requestId) {
      return;
    }

    if (payload.kind === 'usage') {
      if (payload.usage) handlers.onUsage?.(payload.usage);
      return;
    }

    if (payload.kind === 'reasoning_delta' || payload.kind === 'delta') {
      text.append(payload.kind, payload.text ?? '');
      return;
    }

    const answer = text.flush();
    if (payload.kind === 'aborted') {
      aborted = true;
      finish();
      handlers.onAborted?.(answer);
      return;
    }

    if (payload.kind === 'error') {
      streamError = payload.error || '论文问答流式输出失败';
      finish();
      return;
    }

    if (payload.kind === 'done') {
      finish();
      handlers.onDone?.(answer);
    }
  });

  try {
    if (handlers.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    await invoke<void>('ask_document_openai_compatible_stream', {
      requestId,
      options,
    });

    await Promise.race([
      terminal,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('未收到完整的回答结束信号，请检查已返回的内容。')), 5000);
      }),
    ]);

    if (!aborted && streamError) throw new Error(streamError);
    return text.flush();
  } catch (error) {
    const message = toErrorMessage(error, streamError || '调用论文问答流式接口失败');
    handlers.onError?.(message);
    throw new Error(message);
  } finally {
    clearTimeout(timeout);
    unlisten();
    text.flush();
  }
}
