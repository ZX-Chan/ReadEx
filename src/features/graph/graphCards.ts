interface GraphCard {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Preserve the relative layout computed by CoSE, but use available screen
 * space and keep rectangular labels clear of one another in small graphs. */
export function spaceGraphCards(cards: GraphCard[], aspectRatio: number) {
  if (cards.length < 2) return cards;
  const xs = cards.map(c => c.x);
  const ys = cards.map(c => c.y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const dx = Math.max(1, Math.max(...xs) - left);
  const dy = Math.max(1, Math.max(...ys) - top);
  const ratio = Math.max(.65, Math.min(2.5, aspectRatio));
  const area = cards.length * 36500;
  const width = Math.sqrt(area * ratio);
  const height = Math.sqrt(area / ratio);
  const placed: GraphCard[] = [];
  for (const card of cards) {
    const target = { ...card, x: (card.x - left) * width / dx, y: (card.y - top) * height / dy };
    const xGap = (c: GraphCard) => (card.width + c.width) / 2 + 36;
    const yGap = (c: GraphCard) => (card.height + c.height) / 2 + 28;
    const free = (x: number, y: number) => placed.every(c =>
      Math.abs(x - c.x) >= xGap(c) - .01 || Math.abs(y - c.y) >= yGap(c) - .01);
    if (free(target.x, target.y)) {
      placed.push(target);
      continue;
    }
    let best = target;
    let distance = Infinity;
    const consider = (x: number, y: number) => {
      const cost = (x - target.x) ** 2 + (y - target.y) ** 2;
      if (cost < distance && free(x, y)) {
        best = { ...card, x, y };
        distance = cost;
      }
    };
    for (const other of placed) {
      consider(other.x - xGap(other), target.y);
      consider(other.x + xGap(other), target.y);
      consider(target.x, other.y - yGap(other));
      consider(target.x, other.y + yGap(other));
    }
    placed.push(best);
  }
  return placed;
}

/** Cytoscape no longer recommends using the special "label" dimension.
 * Wrap explicitly so CJK titles and long unbroken tokens also fit. */
export function measureGraphCard(label: string, measure: (text: string) => number, maxWidth: number) {
  const lines: string[] = [];
  for (const line of label.split('\n')) {
    let rest = line.trim();
    while (rest && measure(rest) > maxWidth) {
      const chars = Array.from(rest);
      let lo = 1;
      let hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (measure(chars.slice(0, mid).join('')) <= maxWidth) lo = mid;
        else hi = mid - 1;
      }
      const part = chars.slice(0, lo).join('');
      const space = part.lastIndexOf(' ');
      const head = space >= part.length * .6 && !chars[lo]?.match(/\s/) ? part.slice(0, space) : part;
      lines.push(head);
      rest = rest.slice(head.length).trimStart();
    }
    if (rest) lines.push(rest);
  }
  return {
    cardLabel: lines.join('\n'),
    cardWidth: Math.ceil(Math.max(24, ...lines.map(measure))) + 4,
    cardHeight: Math.max(1, lines.length) * 16,
  };
}
