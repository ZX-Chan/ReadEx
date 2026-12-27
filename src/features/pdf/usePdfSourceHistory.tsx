import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { PdfScrollPosition } from '../../types/reader';
import { useLocaleText } from '../../i18n/uiLanguage';

interface Visits {
  back: PdfScrollPosition[];
  forward: PdfScrollPosition[];
}

const empty: Visits = { back: [], forward: [] };

function push(stack: PdfScrollPosition[], position: PdfScrollPosition) {
  const last = stack[stack.length - 1];
  if (last?.page === position.page && Math.abs(last.top - position.top) < 4 && Math.abs(last.left - position.left) < 4) {
    return stack;
  }
  return [...stack.slice(-11), position];
}

/** A per-PDF trail for explicit jumps. Passive scrolling and hovering never add stops. */
export function usePdfSourceHistory(
  active: boolean,
  source: string | null,
  capture: () => PdfScrollPosition | null,
  restore: (position: PdfScrollPosition) => boolean,
) {
  const l = useLocaleText();
  const [visits, setVisits] = useState<Visits>(empty);
  const back = visits.back[visits.back.length - 1];
  const forward = visits.forward[visits.forward.length - 1];
  const backPage = back?.readingPage ?? back?.page;
  const forwardPage = forward?.readingPage ?? forward?.page;
  useEffect(() => setVisits(empty), [source]);

  const remember = useCallback(() => {
    const position = capture();
    if (position) setVisits(current => ({ back: push(current.back, position), forward: [] }));
  }, [capture]);

  const go = useCallback((direction: 'back' | 'forward') => {
    const target = visits[direction][visits[direction].length - 1];
    const current = capture();
    if (!target || !current || current.sourceKey !== target.sourceKey || !restore(target)) return;
    const other = direction === 'back' ? 'forward' : 'back';
    setVisits({ ...visits, [direction]: visits[direction].slice(0, -1), [other]: push(visits[other], current) });
  }, [capture, restore, visits]);

  useEffect(() => {
    if (!active || (!back && !forward)) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.isComposing || event.repeat) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable ||
        event.target.closest('input, select, textarea, [role="dialog"], dialog'))) return;
      if ((event.key === 'ArrowLeft' && back) || (event.key === 'ArrowRight' && forward)) {
        event.preventDefault();
        go(event.key === 'ArrowLeft' ? 'back' : 'forward');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, back, forward, go]);

  const controls = (back || forward) && (
    <div role="group" aria-label={l('阅读位置', 'Reading positions')}
      className="pq-source-history flex items-center text-pq-xs font-medium text-[var(--pq-accent)]">
      {back && <button type="button" data-pdf-back onClick={() => go('back')}
        title={l('回到刚才的阅读位置', 'Return to your reading position') + ' (Alt + ←)'}>
        <ArrowLeft size={14} />{l('返回第 ' + backPage + ' 页', 'Back to p.' + backPage)}
      </button>}
      {forward && <button type="button" data-pdf-forward onClick={() => go('forward')}
        title={l('前进到第 ' + forwardPage + ' 页', 'Forward to p.' + forwardPage) + ' (Alt + →)'}
        aria-label={l('前进', 'Forward')}>
        {!back && l('前往第 ' + forwardPage + ' 页', 'Forward to p.' + forwardPage)}<ArrowRight size={14} />
      </button>}
      <button type="button" onClick={() => setVisits(empty)}
        aria-label={l('清除跳转记录', 'Clear jump history')} title={l('清除跳转记录', 'Clear jump history')}>
        <X size={13} />
      </button>
    </div>
  );

  return { remember, controls };
}
