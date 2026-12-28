import { useCallback, useLayoutEffect, useMemo, useState, type SetStateAction } from 'react';
import type { AssistantPanelKey } from '../../types/reader';

export interface ImmersiveControls {
  panelOpen: boolean;
  toggleBuddy: () => void;
  exit: () => void;
}

interface Panels {
  panel: AssistantPanelKey;
  detached: boolean;
}

interface Layout extends Panels {
  previous?: Panels & { owner: string };
}

// The document itself (including the draft and any in-flight answer) stays
// mounted. Immersion owns only the temporary arrangement of the side panel.
export function useReaderPanels(focusedTab: string) {
  const [layout, setLayout] = useState<Layout>({ panel: 'chat', detached: false });
  const setPanel = useCallback((change: SetStateAction<AssistantPanelKey>) => {
    setLayout(old => {
      const panel = typeof change === 'function' ? change(old.panel) : change;
      return panel === old.panel ? old : { ...old, panel };
    });
  }, []);
  const setDetached = useCallback((change: SetStateAction<boolean>) => {
    setLayout(old => {
      const detached = typeof change === 'function' ? change(old.detached) : change;
      return detached === old.detached ? old : { ...old, detached };
    });
  }, []);
  const enter = useCallback(() => {
    setLayout(old => old.previous ? old : {
      panel: null, detached: false, previous: { ...old, owner: focusedTab },
    });
  }, [focusedTab]);
  const exit = useCallback(() => {
    setLayout(old => old.previous ? { panel: old.previous.panel, detached: old.previous.detached } : old);
  }, []);
  const toggleBuddy = useCallback(() => {
    setLayout(old => ({ ...old, detached: false, panel: old.panel || old.detached ? null : 'chat' }));
  }, []);
  const owner = layout.previous?.owner;
  useLayoutEffect(() => {
    if (owner && owner !== focusedTab) exit();
  }, [exit, owner, focusedTab]);
  const panelOpen = Boolean(layout.panel || layout.detached);
  const room = useMemo(() => owner && owner === focusedTab ? { panelOpen, toggleBuddy, exit } : undefined,
    [exit, focusedTab, owner, panelOpen, toggleBuddy]);
  return { panel: layout.panel, setPanel, detached: layout.detached, setDetached, room, enter };
}
