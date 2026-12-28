import { useEffect, useState } from 'react';
import { listen } from './event';

type WindowMode = 'normal' | 'maximized' | 'fullscreen';

const fallbackWindow = {
  async getMode(): Promise<WindowMode> { return 'normal'; },
  async minimize() {},
  async toggleMaximize() {},
  async close() {},
};

export function useWindowMode() {
  const [mode, setMode] = useState<WindowMode>('normal');
  useEffect(() => {
    let disposed = false;
    let received = false;
    const ready = listen<WindowMode>('readex:window-mode', ({ payload }) => {
      received = true;
      if (!disposed) setMode(payload);
    });
    void getCurrentWindow().getMode().then(initial => {
      if (!disposed && !received) setMode(initial);
    }).catch(() => {});
    return () => {
      disposed = true;
      void ready.then(dispose => dispose());
    };
  }, []);
  return mode;
}

export function getCurrentWindow() {
  return window.paperquay?.window ?? fallbackWindow;
}
