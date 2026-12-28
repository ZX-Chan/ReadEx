import { invokeBrowserPreviewCommand } from './browserPreviewBridge';

/** Drop Electron's transport prefix without losing the reason supplied by the command. */
export function desktopErrorMessage(reason: unknown): string {
  const message = reason instanceof Error ? reason.message : String(reason);
  return message.replace(/^(?:Error:\s*)?(?:Error invoking remote method 'paperquay:invoke':\s*)?(?:Error:\s*)?/i, '').trim();
}

export function isElectronBridgeAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.paperquay?.invoke === 'function';
}

export async function invoke<T = unknown>(
  command: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  if (isElectronBridgeAvailable()) {
    return window.paperquay!.invoke<T>(command, args);
  }

  if (typeof window !== 'undefined') {
    return invokeBrowserPreviewCommand<T>(command, args);
  }

  throw new Error('ReadEx Electron bridge is not available');
}
