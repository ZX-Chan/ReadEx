import { captionLines, wrapPostcard } from './postcardText';

export interface PostcardSource {
  title: string;
  creators: string;
  year: string;
  page?: number;
  excerpt: string;
}

export interface Panorama {
  image: HTMLImageElement;
  paper: string;
  ink: string;
  accent: string;
  detail: string;
}

const width = 600;
const pictureHeight = width / 3;
const ratio = 2;
const margin = 36;
const content = width - margin * 2;
const serif = 'Georgia, "Noto Serif CJK SC", "Songti SC", SimSun, serif';
const sans = '"Segoe UI", "Microsoft YaHei", system-ui, sans-serif';

// Only serialize our own local illustration. User-provided content goes
// straight to fillText, never into SVG markup or a remote rendering service.
export async function loadPanorama(container: HTMLElement): Promise<Panorama> {
  const svg = container.querySelector('svg')!.cloneNode(true) as SVGSVGElement;
  svg.setAttribute('width', String(width * ratio));
  svg.setAttribute('height', String(pictureHeight * ratio));
  svg.querySelectorAll('.rx-meteor').forEach(element => element.remove());
  const markup = new XMLSerializer().serializeToString(svg);
  const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
  const { backgroundColor: paper, color: ink, borderTopColor: accent, outlineColor: detail } = getComputedStyle(container);
  const image = new Image();
  try {
    image.src = url;
    await image.decode();
    return { image, paper, ink, accent, detail };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function paintPostcard(canvas: HTMLCanvasElement, art: Panorama, source: PostcardSource, note: string, revision = '') {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const measure = (line: string) => ctx.measureText(line).width;
  const large = '25px ' + serif;
  const small = '20px ' + serif;
  const noteFont = '16px ' + sans;
  const titleFont = '600 15px ' + sans;
  const bylineFont = '13px ' + sans;
  ctx.font = large;
  let quote = wrapPostcard(source.excerpt, content, measure);
  const shrink = quote.length > 6;
  if (shrink) {
    ctx.font = small;
    quote = wrapPostcard(source.excerpt, content, measure);
  }
  const leading = shrink ? 31 : 37;
  ctx.font = noteFont;
  const reflection = wrapPostcard(note, content - 17, measure);
  const page = source.page && source.page > 0 ? String(source.page) : '';
  const sourceWidth = page ? content - 85 : content;
  ctx.font = titleFont;
  const title = captionLines(source.title, sourceWidth, 3, measure);
  ctx.font = bylineFont;
  const byline = captionLines([revision, source.creators, source.year].filter(Boolean).join('  ·  '), sourceWidth, 1, measure);
  const quoteTop = pictureHeight + 50;
  const noteTop = quoteTop + leading * quote.length + 18;
  const rule = noteTop + (reflection.length ? reflection.length * 26 + 21 : 4);
  const sourceHeight = Math.max(52, title.length * 22 + byline.length * 22);
  const height = rule + sourceHeight + 53;

  canvas.width = width * ratio;
  canvas.height = height * ratio;
  ctx.scale(ratio, ratio);
  ctx.fillStyle = art.paper;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(art.image, 0, 0, width, pictureHeight);
  ctx.fillStyle = art.accent;
  ctx.font = 'bold 62px Georgia, serif';
  ctx.fillText('“', margin - 2, pictureHeight + 62);
  ctx.fillStyle = art.ink;
  ctx.font = shrink ? small : large;
  quote.forEach((line, index) => ctx.fillText(line, margin, quoteTop + 26 + index * leading));
  if (reflection.length) {
    ctx.fillStyle = art.detail;
    ctx.fillRect(margin, noteTop + 3, 2, reflection.length * 26 - 5);
    ctx.font = noteFont;
    reflection.forEach((line, index) => ctx.fillText(line, margin + 16, noteTop + 19 + index * 26));
  }

  ctx.fillStyle = art.ink;
  ctx.globalAlpha = .22;
  ctx.fillRect(margin, rule, content, .8);
  ctx.globalAlpha = 1;
  ctx.font = titleFont;
  const baseline = rule + 39;
  title.forEach((line, index) => ctx.fillText(line, margin, baseline + 22 * index));
  ctx.fillStyle = art.accent;
  ctx.font = bylineFont;
  if (byline.length) ctx.fillText(byline[0], margin, baseline + 22 * title.length + 3);
  if (page) {
    ctx.save();
    ctx.translate(width - margin - 31, rule + sourceHeight / 2 + 24);
    ctx.rotate(-.13);
    ctx.strokeStyle = art.accent;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 30, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.setLineDash([1, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 26.5, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = '600 9px ' + sans;
    ctx.fillText('P A G E', 0, -6);
    ctx.font = 'bold 21px ' + serif;
    ctx.fillText(page, 0, 14, 43);
    ctx.restore();
  }
}

export function postcardPng(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG unavailable')), 'image/png');
  });
}
