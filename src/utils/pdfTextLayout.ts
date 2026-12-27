/** PDF.js provides physical line endings, not paragraphs. Preserve its reading
 * order and infer gaps from this page's own baseline spacing. No OCR or reflow. */
type TextRun = {
  str: string;
  hasEOL?: boolean;
  height: number;
  transform: readonly number[];
};

interface Line {
  text: string;
  x: number;
  y: number;
  size: number;
  horizontal: boolean;
}

function spacing(a: Line, b: Line) {
  return Math.abs(a.y - b.y) / Math.max(a.size, b.size, 1);
}

export function pdfTextWithLayout(items: ReadonlyArray<TextRun | { type: string }>): string {
  const lines: Line[] = [];
  let words: string[] = [];
  let first: TextRun | undefined;
  const endLine = () => {
    if (first) {
      const [a, b, , , x, y] = first.transform;
      lines.push({
        text: words.join(' ').replace(/\s+/g, ' ').trim(),
        x, y, size: first.height || Math.abs(a), horizontal: Math.abs(a) > Math.abs(b),
      });
    }
    words = [];
    first = undefined;
  };
  for (const item of items) {
    if (!('str' in item)) continue;
    if (item.str.trim()) {
      first ??= item;
      words.push(item.str);
    }
    if (item.hasEOL) endLine();
  }
  endLine();

  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1], b = lines[i];
    const gap = spacing(a, b);
    if (a.horizontal && b.horizontal && gap >= .82 && gap <= 2.2 &&
        Math.abs(a.size - b.size) < a.size * .18) gaps.push(gap);
  }
  gaps.sort((a, b) => a - b);
  const typical = gaps.length > 2 ? gaps[Math.floor(gaps.length * .35)] : 1.3;
  let text = '';
  for (const [i, line] of lines.entries()) {
    if (i) {
      const prev = lines[i - 1];
      const gap = spacing(prev, line);
      const shift = (line.x - prev.x) / Math.max(1, line.size);
      const indent = shift > .68 && shift < 4 && /[.?!。！？][”’"')\]]?$/.test(prev.text);
      const paragraph = line.horizontal && prev.horizontal &&
        (gap > Math.max(1.55, typical * 1.21) || (indent && gap >= .88));
      text += paragraph ? '\n\n' : '\n';
    }
    text += line.text;
  }
  return text;
}
