export type VenueKind = 'journal' | 'conference';
export interface VenueSeries {
  code: string;
  kind: VenueKind;
  icoreId: number | null;
  en: string;
  zh: string;
  ccfName: string | null;
  titles: string[];
}
export const series: VenueSeries[];
export function venueSeries(name: unknown, kind?: VenueKind | null): VenueSeries | null | undefined;
export function sameVenueSeries(short: unknown, full: unknown, kind?: VenueKind | null): boolean;
export function localizedVenue(name: string, locale: string): string;
