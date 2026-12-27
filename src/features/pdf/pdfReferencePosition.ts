type Bounds = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>;

/** Constrain a hover preview to the actual reading pane, including split layouts. */
export function referencePopupPosition(anchor: Bounds, panel: Bounds) {
  const margin = 10;
  const gap = 9;
  const left = panel.left + margin;
  const top = panel.top + margin;
  const right = panel.right - margin;
  const bottom = panel.bottom - margin;
  const width = Math.max(1, Math.min(510, right - left));
  const height = Math.max(1, Math.min(356, bottom - top));
  const after = anchor.right + gap;
  const before = anchor.left - gap - width;
  const canFitRight = after + width <= right;
  const canFitLeft = before >= left;
  const clampX = (x: number) => Math.max(left, Math.min(x, right - width));
  if (canFitRight || canFitLeft) {
    return {
      width, maxHeight: height,
      left: clampX(canFitRight ? after : before),
      top: Math.max(top, Math.min(anchor.top - 45, bottom - height)),
    };
  }
  const spaceAbove = anchor.top - gap - top;
  const spaceBelow = bottom - anchor.bottom - gap;
  const above = spaceAbove > spaceBelow;
  return {
    width,
    left: clampX((anchor.left + anchor.right - width) / 2),
    top: above ? anchor.top - gap : anchor.bottom + gap,
    maxHeight: Math.max(1, Math.min(height, above ? spaceAbove : spaceBelow)),
    transform: above ? 'translateY(-100%)' : undefined,
  };
}
