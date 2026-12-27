export interface FloatingMenuPositionInput {
  x: number;
  y: number;
  width: number;
  height: number;
  viewportWidth: number;
  viewportHeight: number;
  placement?: 'down' | 'up';
  margin?: number;
  lockDirection?: boolean;
}

export interface FloatingMenuPositionResult {
  left: number;
  top: number;
  maxHeight: number;
}

const MIN_MENU_HEIGHT = 120;

export function computeFloatingMenuPosition({
  x,
  y,
  width,
  height,
  viewportWidth,
  viewportHeight,
  placement = 'down',
  margin = 8,
  lockDirection = false,
}: FloatingMenuPositionInput): FloatingMenuPositionResult {
  const safeVw = Math.max(width + margin * 2, viewportWidth);
  let left = x;
  if (left + width > safeVw - margin) {
    left = Math.max(margin, safeVw - width - margin);
  }
  left = Math.max(margin, left);

  const spaceBelow = Math.max(MIN_MENU_HEIGHT, viewportHeight - y - margin);
  const spaceAbove = Math.max(MIN_MENU_HEIGHT, y - margin);

  if (placement === 'up') {
    if (height <= spaceAbove || lockDirection || spaceAbove >= spaceBelow) {
      const clampedHeight = Math.min(height, spaceAbove);
      const top = Math.max(margin, y - clampedHeight);
      return { left, top, maxHeight: spaceAbove };
    }
    const top = Math.max(margin, Math.min(y + 12, viewportHeight - margin - MIN_MENU_HEIGHT));
    const maxHeight = Math.max(MIN_MENU_HEIGHT, viewportHeight - top - margin);
    return { left, top, maxHeight };
  }

  // placement === 'down'
  if (height <= spaceBelow || lockDirection || spaceBelow >= spaceAbove) {
    const top = Math.max(margin, Math.min(y, viewportHeight - margin - MIN_MENU_HEIGHT));
    const maxHeight = Math.max(MIN_MENU_HEIGHT, viewportHeight - top - margin);
    return { left, top, maxHeight };
  }

  const clampedHeight = Math.min(height, spaceAbove);
  const top = Math.max(margin, y - clampedHeight);
  return { left, top, maxHeight: spaceAbove };
}
