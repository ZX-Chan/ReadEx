import { displayDoi, extractArxivId } from '../../electron/backend/publicationIdentifiers.mjs';
import { anthologyUrlId } from '../../electron/backend/proceedings.mjs';

export type ParsedPaperIdentifier =
  | { kind: 'arxiv'; id: string; pdfUrl: string; absUrl: string }
  | { kind: 'anthology'; id: string }
  | { kind: 'doi'; id: string; doiUrl: string };

export function parseQuickAddIdentifier(input: string): ParsedPaperIdentifier | null {
  const doi = displayDoi(input);
  if (doi) return {kind:'doi', id:doi, doiUrl:`https://doi.org/${doi}`};
  const anthology = anthologyUrlId(input);
  if (anthology) return {kind:'anthology', id:anthology};
  const id = extractArxivId(input);
  if (!id) return null;
  return {
    kind: 'arxiv',
    id,
    pdfUrl: `https://arxiv.org/pdf/${id}.pdf`,
    absUrl: `https://arxiv.org/abs/${id}`,
  };
}
