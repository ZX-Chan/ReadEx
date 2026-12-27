import { referenceTokens, type ReferenceToken } from './pdfReferenceIndex';

interface HoverMatch { token: ReferenceToken; from: number; to: number }
const matches = new WeakMap<HTMLElement, { text: string; offset: number; hits: HoverMatch[] }>();

// PDF.js may give the number its own span, with intervening space spans. Do
// not join unrelated lines at a column break or use a range for the whole run.
function context(span: HTMLElement, direction: 'previousElementSibling' | 'nextElementSibling') {
  let value = '';
  let node = span[direction];
  for (let i = 0; i < 5 && node && value.length < 32; i++, node = node[direction]) {
    if (!node.matches('span:not(.markedContent)')) break;
    const part = node.textContent ?? '';
    value = direction === 'previousElementSibling' ? part + value : value + part;
  }
  return direction === 'previousElementSibling' ? value.slice(-32) : value.slice(0, 32);
}

function ranges(span: HTMLElement, raw: string) {
  const prev = context(span, 'previousElementSibling');
  const source = prev + raw + context(span, 'nextElementSibling');
  const saved = matches.get(span);
  if (saved && saved.text === source && saved.offset === prev.length) return saved.hits;
  const hits = referenceTokens(source).map(token => ({
    token, from: Math.max(token.start - prev.length, 0), to: Math.min(token.end - prev.length, raw.length),
  })).filter(item => item.from < item.to);
  matches.set(span, { text: source, offset: prev.length, hits });
  return hits;
}

export function referenceAtPoint(target: EventTarget | null, x: number, y: number) {
  if (!(target instanceof Element)) return;
  let span = target.closest<HTMLElement>('.textLayer span');
  // PDF link annotations can lie over the actual text. Do not intercept links.
  if (!span && target.closest('.linkAnnotation')) {
    span = document.elementsFromPoint(x, y).find((el): el is HTMLElement => el.matches('.textLayer span')) ?? null;
  }
  if (!span || span.classList.contains('markedContent')) return;
  // PDF.js Find wraps matches in its own spans.
  if (span.classList.contains('highlight')) span = span.parentElement;
  const raw = span?.textContent;
  if (!span || !raw?.trim() || !/[0-9IVX]|fig|tab|eq|图|表|式|\[|\]/i.test(raw)) return;
  const page = Number(span.closest('.page[data-page-number]')?.getAttribute('data-page-number'));
  if (!page) return;
  const hits = ranges(span, raw);
  if (!hits.length) return;
  const walker = document.createTreeWalker(span, NodeFilter.SHOW_TEXT);
  let offset = 0;
  const range = document.createRange();
  for (let child = walker.nextNode(); child; child = walker.nextNode()) {
    const end = offset + (child.textContent?.length ?? 0);
    for (const { from, to, token } of hits) {
      if (to <= offset || from >= end) continue;
      range.setStart(child, Math.max(from, offset) - offset);
      range.setEnd(child, Math.min(to, end) - offset);
      for (const rect of Array.from(range.getClientRects())) {
        if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return { token, page, rect };
      }
    }
    offset = end;
  }
}
