export interface Point { x: number; y: number }
export interface Size { width: number; height: number }
const unit = (v: number) => Math.min(1, Math.max(0, v));

// Ratios refer to the space left over after the panel has been placed.
// A panel parked at the right edge stays there as the sidebar opens.
export function comparisonFrame(bounds: Size, anchor: Point, aspect: number, large: boolean, folded: boolean) {
  const margin = Math.min(12, Math.floor(Math.min(bounds.width, bounds.height) * .04));
  const w = Math.max(0, bounds.width - margin * 2);
  const h = Math.max(0, bounds.height - margin * 2);
  const compact = folded || h < 140 || w < 132;
  const width = Math.min(w, compact ? 190 : large ? Math.max(445, Math.round(w * .81)) :
    Math.max(310, Math.min(534, Math.round(w * .47))));
  const view = Math.max(64, Math.round((width - 2) / (aspect > 0 ? aspect : 1.7)));
  const height = compact ? Math.min(36, h) :
    Math.min(view + 72, Math.max(Math.min(158, h), Math.round(h * (large ? .81 : .53))));
  const dx = w - width, dy = h - height;
  return {
    width, height, compact, dx, dy,
    left: margin + Math.round(dx * unit(anchor.x)),
    top: margin + Math.round(dy * unit(anchor.y)),
  };
}

export function moveComparison(anchor: Point, scale: { dx: number; dy: number }, x: number, y: number) {
  return {
    x: scale.dx ? unit(anchor.x + x / scale.dx) : anchor.x,
    y: scale.dy ? unit(anchor.y + y / scale.dy) : anchor.y,
  };
}
