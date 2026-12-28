/// <reference lib="es2022.intl" />
// Shared by the high-resolution canvas and the editor. Do not split emoji,
// combining characters, decimal values, or ordinary words between lines.
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });
const closing = /^[，、。：！？；）》】」』”’.,;:?!%)\]}]/;
const opening = /[（《【「『“‘(\[{]$/;

export const MAX_QUOTE = 480;
export const MAX_REFLECTION = 140;

export function postcardText(input: string) {
  return input.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
}

export function postcardTitle(input: string) {
  const text = postcardText(input);
  // Standalone documents can fall back to a path. Never stamp the folder.
  return (/^(?:file:|[a-z]:[\\/]|[\\/]|~\/)/i.test(text) ? text.split(/[\\/]/).pop() || '' : text)
    .replace(/\.pdf$/i, '');
}

export function wrapPostcard(text: string, max: number, measure: (line: string) => number) {
  const parts: string[] = [];
  for (const { segment } of words.segment(postcardText(text))) {
    const last = parts.length - 1;
    if (last >= 0 && (closing.test(segment) || opening.test(parts[last]))) parts[last] += segment;
    else parts.push(segment);
  }
  const lines: string[] = [];
  let line = '';
  const push = () => {
    if (line.trimEnd()) lines.push(line.trimEnd());
    line = '';
  };
  for (const part of parts) {
    if (part === ' ') {
      if (line) line += part;
      continue;
    }
    if (line && measure(line + part) > max) push();
    if (measure(part) <= max) line += part;
    else {
      for (const { segment } of graphemes.segment(part)) {
        if (line && measure(line + segment) > max) push();
        line += segment;
      }
    }
  }
  push();
  return lines;
}

// Only the citation may be abbreviated. The excerpt and personal note must
// always be fully visible, including in the saved PNG.
export function captionLines(text: string, width: number, limit: number, measure: (line: string) => number) {
  const lines = wrapPostcard(text, width, measure);
  if (lines.length <= limit) return lines;
  const chars = Array.from(graphemes.segment(lines[limit - 1]), item => item.segment);
  while (chars.length && measure(chars.join('') + '…') > width) chars.pop();
  return [...lines.slice(0, limit - 1), chars.join('').trimEnd() + '…'];
}
