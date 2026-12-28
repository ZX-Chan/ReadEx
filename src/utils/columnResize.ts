// Keep the cursor stable even when a drag crosses selectable text or a button.
let finishPrevious: (() => void) | undefined;

export function trackColumnResize(onMove: (event: PointerEvent) => void, onEnd?: () => void) {
  finishPrevious?.();
  const root = document.documentElement;
  root.setAttribute('data-resizing-columns', '');

  function stop() {
    if (finishPrevious !== finish) return;
    finishPrevious = undefined;
    root.removeAttribute('data-resizing-columns');
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    window.removeEventListener('blur', finish);
  }

  function finish() {
    stop();
    onEnd?.();
  }

  finishPrevious = finish;
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
  window.addEventListener('blur', finish);
  return stop;
}
