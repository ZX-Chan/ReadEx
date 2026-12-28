/// <reference types="vite/client" />

interface PaperQuayBridge {
  platform?: NodeJS.Platform;
  invoke<T = unknown>(command: string, args?: Record<string, unknown>): Promise<T>;
  listen<T>(
    eventName: string,
    handler: (event: { event: string; payload: T }) => void,
  ): Promise<() => void>;
  window: {
    minimize(): Promise<void>;
    getMode(): Promise<'normal' | 'maximized' | 'fullscreen'>;
    toggleMaximize(): Promise<void>;
    close(): Promise<void>;
  };
  clipboard?: {
    readText(): string;
    writeText(value: string): void;
  };
  onFileDrop(
    handler: (payload: {
      type: 'enter' | 'over' | 'leave' | 'drop';
      paths: string[];
    }) => void,
  ): () => void;
}

interface Window {
  paperquay?: PaperQuayBridge;
}
