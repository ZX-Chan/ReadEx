type Rect = { left: number; top: number; right: number; bottom: number };
type Size = { width: number; height: number };
type Point = { x: number; y: number };

/** Use the measured card after layout. Prefer leaving every marked line visible. */
export function annotationPosition(view: Size, card: Size, anchor?: Rect, dragged?: Point): Point {
  const margin = 8;
  const gap = 10;
  const maxX = view.width - card.width - margin;
  const maxY = view.height - card.height - margin;
  const within = (x: number, y: number) => ({
    x: Math.max(margin, Math.min(maxX, x)),
    y: Math.max(margin, Math.min(maxY, y)),
  });
  if (dragged) return within(dragged.x, dragged.y);
  if (!anchor) return within((view.width - card.width) / 2, (view.height - card.height) / 3);

  const above = anchor.top - gap - card.height;
  const below = anchor.bottom + gap;
  const right = anchor.right + gap;
  const left = anchor.left - gap - card.width;
  // Set wider selections above/below their lines. Small margin pins can
  // sit beside a note with its first line aligned to the pin.
  if (anchor.right - anchor.left > 32) {
    if (below <= maxY) return within(anchor.left, below);
    if (above >= margin) return within(anchor.left, above);
  }
  if (right <= maxX) return within(right, anchor.top - 8);
  if (left >= margin) return within(left, anchor.top - 8);
  return within(anchor.left, anchor.top > view.height - anchor.bottom ? above : below);
}
