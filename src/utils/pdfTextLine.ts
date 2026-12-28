interface PdfRun {
  text: string;
  x: number;
  width: number;
  height: number;
}

// PDF.js starts a new run at font changes and encoded ligatures. An
// artificial space inside "10.5555/fi" + "rst-page.73" changes the DOI.
// Only join runs whose measured edges touch on this line. Explicit spaces
// in the PDF survive, and unknown widths keep the conservative separator.
export function joinPdfLine(runs: readonly PdfRun[]): string {
  let line = '';
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i];
    const prev = runs[i - 1];
    if (prev) {
      const gap = run.x - (prev.x + prev.width);
      const tolerance = Math.min(1.2, Math.min(prev.height, run.height) * .07);
      const adjacent = prev.width > 0 && run.width > 0 && tolerance > 0 && Math.abs(gap) <= tolerance;
      if (!adjacent) line += ' ';
    }
    line += run.text;
  }
  return line.replace(/[\u00ad\u200b]/g, '').replace(/\s+/g, ' ').trim();
}
