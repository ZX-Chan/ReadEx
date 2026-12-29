import { useLayoutEffect, useState, type RefObject } from 'react';

// Use the actual buttons, so localization, zoom, font changes and hidden
// labels don't make the indicator drift. The host is the offset parent.
export function useTabMarker(ref: RefObject<HTMLElement>, selection: string | null) {
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    const item = selection && host.querySelector<HTMLElement>(
      'button[aria-current="page"], button[aria-current="true"], button[aria-pressed="true"]',
    );
    if (!item) {
      delete host.dataset.marker;
      return;
    }
    const place = () => {
      const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = item;
      if (!w || !h) return;
      host.style.setProperty('--rx-x', x + 'px');
      host.style.setProperty('--rx-y', y + 'px');
      host.style.setProperty('--rx-w', w + 'px');
      host.style.setProperty('--rx-h', h + 'px');
      host.dataset.marker = '';
    };
    place();
    const resize = new ResizeObserver(place);
    resize.observe(host);
    host.querySelectorAll('button').forEach(button => resize.observe(button));
    return () => resize.disconnect();
  }, [ref, selection]);
}

// Retain the outgoing panel only while *its own* CSS transition is running.
// Inert immediately releases interaction. A rapid reopen cancels the old
// cleanup. Reduced motion and already hidden panels require no delay.
export function useClosingPanel<T extends string>(ref: RefObject<HTMLElement>, active: T | null) {
  const [last, setLast] = useState(active);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) {
      // A responsive breakpoint can unmount a docked panel mid-transition.
      if (last !== null && active === null) setLast(null);
      return;
    }
    node.inert = active === null;
    if (active !== null) {
      if (last !== active) setLast(active);
      return;
    }
    if (last === null) return;
    const exits = node.getAnimations().filter(a => a instanceof CSSTransition &&
      ['width', 'opacity', 'grid-template-rows'].includes(a.transitionProperty));
    if (!exits.length) {
      setLast(null);
      return;
    }
    let abandoned = false;
    void Promise.allSettled(exits.map(a => a.finished)).then(() => {
      if (!abandoned) setLast(null);
    });
    return () => { abandoned = true; };
  }, [ref, active, last]);
  return active ?? last;
}
