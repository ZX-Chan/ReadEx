export function displayDoi(value?: string | null): string;
export function normalizeDoi(value?: string | null): string;
export function citationIdentity(paper: {
  title: string;
  doi?: string | null;
  year?: string | null;
  authors?: ReadonlyArray<string | { name: string }>;
}): string;
export function extractArxivId(doi?: string | null, url?: string | null): string;
export function isPreprintVenue(value?: string | null): boolean;
export function isPreprintDoi(value?: string | null): boolean;
