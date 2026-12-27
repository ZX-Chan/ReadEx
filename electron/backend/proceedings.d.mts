import type { VenueEvidence } from './venueIdentity.mjs';

export type ProceedingsTrack = 'main' | 'long' | 'unspecified' | 'short' | 'findings' | 'demo'
  | 'industry' | 'workshop' | 'other' | 'conflict';
export interface Proceedings {
  code: string;
  track: ProceedingsTrack;
  anthologyId?: string;
  year?: string;
}

export function proceedings(value: unknown, hints?: VenueEvidence): Proceedings | null;
export function anthologyDoiHint(value: unknown): string;
export function sameProceedings(left: Proceedings | null, right: Proceedings | null): boolean;
export function anthologyUrlId(value: unknown): string;
export function isGenericAcl(value: unknown): boolean;
export function isMainTrack(track: ProceedingsTrack): boolean;
export function separateTrack(value: unknown): ProceedingsTrack | null;
