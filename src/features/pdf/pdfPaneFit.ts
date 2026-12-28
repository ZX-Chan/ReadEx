export type PdfScaleMode = 'page-width' | 'page-fit' | 'auto' | 'custom';

// PDF.js uses integer viewport sizes. A drag can briefly change clientWidth
// between two frames, so ResizeObserver might never report that intermediate
// size. Never commit a scale based solely on the timer's last measurement.
export function createPdfPaneFit(
  pane: Pick<HTMLElement, 'clientWidth' | 'clientHeight'>,
  getMode: () => PdfScaleMode | null,
  fit: () => void,
) {
  let lastWidth = 0;
  let lastHeight = 0;
  let lastMode: PdfScaleMode | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    lastMode = null;
  }

  function measure(settling: boolean) {
    const mode = getMode();
    if (!mode || mode === 'custom') return cancel();

    const width = pane.clientWidth;
    const height = pane.clientHeight;
    if (!width || !height) return cancel();

    if (mode === lastMode && width === lastWidth && (mode === 'page-width' || height === lastHeight)) {
      if (settling) fit();
      return;
    }

    lastWidth = width;
    lastHeight = height;
    lastMode = mode;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      measure(true);
    }, 90);
  }

  return { resize: () => measure(false), cancel };
}
