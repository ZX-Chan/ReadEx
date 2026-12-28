export interface PublicationLookup {
  kind: 'DOI' | 'arXiv' | 'ACL Anthology';
  key: string;
  needle: string;
}

export function publicationSearch(input?: string | null): PublicationLookup | null;
export function matchesPublication(paper: { doi?: string | null; url?: string | null }, lookup: PublicationLookup | null): boolean;
