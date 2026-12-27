export interface MetadataLookupRequest {
  venueByDoiOnly?: boolean;
  doi?: string | null;
  title?: string | null;
  authors?: string[] | null;
  year?: string | null;
  path?: string | null;
  publication?: string | null;
  url?: string | null;
}

export interface MetadataLookupResult {
  venueKind?: 'journal' | 'conference' | null;
  registeredVenue?: { container: string; issue?: string | null };
  kind?: 'preprint' | 'published' | 'unknown';
  match?: {
    doi: boolean;
    arxiv: boolean;
    title: 'exact' | 'close' | null;
    author: boolean | null;
    year: boolean | null;
  };
  reviewReason?: 'weak' | 'venue' | 'doi' | 'multiple' | 'sources';
  alternatives?: MetadataLookupResult[];
  source: string;
  doi: string | null;
  title: string | null;
  authors: string[];
  year: string | null;
  publication: string | null;
  url: string | null;
  abstractText: string | null;
}

export interface LocalPdfMetadataPreview {
  url?: string | null;
  title: string | null;
  authors: string[];
  year: string | null;
  publication: string | null;
  doi: string | null;
  firstPageText: string | null;
}
