export const issueVenues: Readonly<Record<string, string>>;
export function issueCodes(value: unknown): readonly string[] | null;
export function issueVenue(container: unknown, issue: unknown): string | null;
export function bareVenue(value: unknown): string;
export function needsFullVenue(value: unknown): boolean;
export function expandsVenue(short: unknown, full: string | null | undefined): boolean;
export function confirmsVenue(short: unknown, full: unknown, kind?: 'journal' | 'conference' | null): boolean;
export interface VenueEvidence {
  venueKind?: 'journal' | 'conference' | null;
  doi?: string | null;
  url?: string | null;
  title?: string | null;
  year?: string | null;
  authors?: ReadonlyArray<string | { name: string }> | null;
}
export function fseVenue(value: unknown, evidence?: VenueEvidence): {
  name: string;
  id: 52 | 1475;
  basis: 'title' | 'series';
} | null;
