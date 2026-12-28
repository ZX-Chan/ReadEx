// Keep the cursor stable even when a drag crosses selectable text or a button.
let finishPrevious: (() => void) | undefined;

export function trackColumnResize(onMove: (event: PointerEvent) => void, onEnd?: () => void, pointerId?: number) {
  finishPrevious?.();
  const root = document.documentElement;
  root.setAttribute('data-resizing-columns', '');

  function move(event: PointerEvent) {
    if (pointerId === undefined || event.pointerId === pointerId) onMove(event);
  }

  function release(event: PointerEvent) {
    if (pointerId === undefined || event.pointerId === pointerId) finish();
  }

  function stop() {
    if (finishPrevious !== finish) return;
    finishPrevious = undefined;
    root.removeAttribute('data-resizing-columns');
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', release);
    window.removeEventListener('pointercancel', release);
    window.removeEventListener('blur', finish);
  }

  function finish() {
    stop();
    onEnd?.();
  }

  finishPrevious = finish;
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  window.addEventListener('blur', finish);
  return stop;
}
