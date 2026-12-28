/** Our GitHub release template is bilingual and includes web-only installation help. */
export function releaseNotes(markdown: string, english: boolean): string {
  const body = markdown.replace(/\r\n/g, '\n').replace(/^#\s+ReadEx\s+v\S+\s*/i, '').trim();
  const headings = [...body.matchAll(/^##[ \t]+(本次更新|What[’']s new)[ \t]*$/gim)];
  const preferred = headings.findIndex(match => (match[1] !== '本次更新') === english);
  const i = Math.max(0, preferred);
  const section = headings.length
    ? body.slice(headings[i].index! + headings[i][0].length, headings[i + 1]?.index) : body;
  return section.replace(/^\*\*Windows x64\*\*[^\n]*$/gim, '').trim();
}
