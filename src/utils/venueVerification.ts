import { confirmsVenue, needsFullVenue, type VenueEvidence } from '../../electron/backend/venueIdentity.mjs';
import { isPreprintDoi, normalizeDoi } from '../../electron/backend/publicationIdentifiers.mjs';
import type { MetadataLookupRequest, MetadataLookupResult } from '../types/metadata';

type Lookup = (request: MetadataLookupRequest) => Promise<MetadataLookupResult | null>;
type Confirmation = {
  name: string;
  kind?: MetadataLookupResult['venueKind'];
  time: number;
  source: string;
  registeredVenue?: MetadataLookupResult['registeredVenue'];
  authorMatched: boolean;
};
const storageKey = 'readex.verified-venues.v1';
const lifetime = 180 * 24 * 60 * 60 * 1000;
const limit = 256;

function identity(venue: string, hints?: VenueEvidence) {
  if (!needsFullVenue(venue) || !hints?.title?.trim()) return null;
  const doi = normalizeDoi(hints.doi || hints.url);
  if (!doi || isPreprintDoi(doi)) return null;
  const authors = (hints.authors || []).map(a => typeof a === 'string' ? a : a.name).filter(Boolean);
  const request = {
    doi, title: hints.title.trim(), year: hints.year || '', authors, publication: venue, venueByDoiOnly: true,
  };
  return { request, key: JSON.stringify([venue,doi,request.title,request.year,authors]) };
}

// Separate, bounded display cache. Do not silently edit a user's bibliography,
// and do not reuse a match after they change the paper's DOI, title or authors.
export function createVenueVerificationStore(storage?: Pick<Storage, 'getItem' | 'setItem'>) {
  const confirmed = new Map<string, Confirmation>();
  const pending = new Map<string, Promise<boolean>>();
  const retryAfter = new Map<string, number>();
  try {
    const entries: [string, Confirmation][] = JSON.parse(storage?.getItem(storageKey) || '[]');
    for (const [key, entry] of entries.slice(-limit)) {
      if (typeof entry?.name !== 'string' || typeof entry.source !== 'string' || entry.time <= Date.now() - lifetime) continue;
      if (entry.registeredVenue && (typeof entry.registeredVenue.container !== 'string' ||
          entry.registeredVenue.issue != null && typeof entry.registeredVenue.issue !== 'string')) continue;
      confirmed.set(key, entry);
    }
  } catch { /* An unreadable cache can be repopulated from the registry. */ }

  function read(venue: string, hints?: VenueEvidence) {
    const item = identity(venue, hints);
    if (!item) return null;
    const record = confirmed.get(item.key);
    if (record && record.time > Date.now() - lifetime && confirmsVenue(venue, record.name, record.kind)) return record;
    return null;
  }

  function verify(venue: string, hints: VenueEvidence, lookup: Lookup) {
    const item = identity(venue, hints);
    if (!item || read(venue, hints)) return null;
    const { key, request } = item;
    if (pending.has(key)) return pending.get(key)!;
    if ((retryAfter.get(key) || 0) > Date.now()) return null;
    const work = lookup(request).then(hit => {
      if (!hit?.publication || hit.reviewReason || hit.kind !== 'published' || !hit.match?.doi ||
          hit.match.title !== 'exact' || (request.authors.length && hit.match.author !== true) ||
          request.doi !== normalizeDoi(hit.doi) || !confirmsVenue(venue, hit.publication, hit.venueKind)) return false;
      confirmed.set(key, {
        name: hit.publication, kind: hit.venueKind, time: Date.now(), source: hit.source,
        registeredVenue: hit.registeredVenue, authorMatched: hit.match.author === true,
      });
      if (confirmed.size > limit) confirmed.delete(confirmed.keys().next().value!);
      try { storage?.setItem(storageKey, JSON.stringify([...confirmed])); } catch { /* Keep the in-memory result. */ }
      return true;
    }).catch(() => false).finally(() => {
      pending.delete(key);
      if (!confirmed.has(key)) retryAfter.set(key, Date.now() + 5 * 60_000);
      if (retryAfter.size > limit) retryAfter.delete(retryAfter.keys().next().value!);
    });
    pending.set(key, work);
    return work;
  }
  function checking(venue: string, hints?: VenueEvidence) {
    const item = identity(venue, hints);
    return item != null && pending.has(item.key);
  }
  return {read, verify, checking};
}

function storage() {
  try { return typeof window === 'undefined' ? undefined : window.localStorage; }
  catch { return undefined; }
}

export const verifiedVenues = createVenueVerificationStore(storage());
