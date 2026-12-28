import { Suspense, useEffect, useState, type ReactNode } from 'react';

// Notes keep their editor, undo history and pending saves when the reader
// switches panels. Only defer the first mount, never unmount on hide.
export function OnFirstUse({ active, children, fallback = null }: {
  active: boolean;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const [opened, setOpened] = useState(active);
  useEffect(() => {
    if (active) setOpened(true);
  }, [active]);
  return active || opened ? <Suspense fallback={fallback}>{children}</Suspense> : null;
}
