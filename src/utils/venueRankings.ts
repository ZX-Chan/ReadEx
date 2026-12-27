import { formatVenueShortName, isNonMainVenue, lookupCcfRank, type CcfMatch } from './ccfRank.ts';
import { isMainTrack, proceedings, type Proceedings } from '../../electron/backend/proceedings.mjs';
import { ICORE_2026_DATA } from './icore2026Data.ts';
import { localizedVenue, venueSeries, type VenueKind } from '../../electron/backend/venueHomonyms.mjs';
import { verifiedVenues } from './venueVerification.ts';
import { fseVenue, issueCodes, needsFullVenue, type VenueEvidence } from '../../electron/backend/venueIdentity.mjs';

export type IcoreTier = 'A*' | 'A' | 'B' | 'C';

export interface IcoreMatch {
  id: number;
  shortName: string;
  fullName: string;
  tier: IcoreTier | null;
  classification: string;
}

export interface VenueRankings {
  basis?: 'doi' | 'series' | 'title';
  proceedings?: Proceedings;
  ccf: CcfMatch | null;
  icore: IcoreMatch | null;
  shortName: string;
  reason: 'checking' | 'ambiguous' | 'conflict' | 'track' | 'preprint' | 'unmatched' | null;
}

const byOfficialName = new Map<string, IcoreMatch | null>();
const byShortName = new Map<string, IcoreMatch | null>();
const byTitle = new Map<string, IcoreMatch | null>();
const byId = new Map<number, IcoreMatch>();

function index(map: Map<string, IcoreMatch | null>, key: string, record: IcoreMatch) {
  if (!key) return;
  if (!map.has(key)) map.set(key, record);
  else if (map.get(key)?.id !== record.id) map.set(key, null);
}

function base(value: string) {
  return value.normalize('NFKC').trim().toLowerCase().replace(/&amp;/g, '&')
    .replace(/\b(?:19|20)\d{2}\b|['’]\d{2}\b|\b\d+(?:st|nd|rd|th)\b/g, ' ')
    .replace(/\b(?:proceedings of|proceedings|the|annual|international|ieee|acm|cvf|sigplan|sigact|sigart|sigsac)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function acronym(value: string) {
  return base(value).replace(/^[\s/]+|[\s/]+$/g,'').replace(/[\s-]+/g, '');
}

function nameKey(value: string) {
  return base(value)
    .replace(/&/g, ' and ')
    .replace(/\b(?:conference|conf|symposium|symp|meeting|on|of|and|for)\b/g, ' ')
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function asTier(value: string): IcoreTier | null {
  return value === 'A*' || value === 'A' || value === 'B' || value === 'C' ? value : null;
}

for (const [id, shortName, raw, classification] of ICORE_2026_DATA) {
  const fullName = raw.replace(/\s*\((?:was|previously|formerly|prior to|renamed|previous name)\b.*$/i, '');
  const record = { id, fullName, shortName, classification, tier: asTier(classification) };
  byId.set(id, record);
  index(byOfficialName, raw.toLowerCase(), record);
  index(byOfficialName, fullName.toLowerCase(), record);
  index(byShortName, acronym(shortName), record);
  index(byTitle, nameKey(fullName), record);
}

// These aliases use portal IDs, never a rank copied from a different directory.
const aliases: ReadonlyArray<[number, string[]]> = [
  [52, ['ESEC/FSE', 'ACM FSE', 'Foundations of Software Engineering']],
  [1475, ['Fast Software Encryption']],
  [37, ['ACM MM', 'ACM Multimedia']],
  [98, ['NIPS']],
  [750, ['S&P', 'IEEE S&P']],
  [1548, ['The Web Conference', 'The ACM Web Conference']],
  [1261, ['PVLDB', 'Proceedings of the VLDB Endowment', 'Proc. VLDB Endow.']],
  [1629, ['AAAI Conference on Artificial Intelligence']],
  [196, ['Annual Meeting of the Association for Computational Linguistics']],
  [1053, ['CHI Conference on Human Factors in Computing Systems']],
  [56, ['ACM SIGMOD International Conference on Management of Data']],
  [26, ['ACM SIGKDD Conference on Knowledge Discovery and Data Mining']],
  [279, ['International Conference on Automated Software Engineering']],
];
const byAlias = new Map<string, IcoreMatch>();
for (const [id, names] of aliases) {
  for (const name of names) byAlias.set(name.toLowerCase(), byId.get(id)!);
}

const cache = new Map<string, VenueRankings>();

function resolveVenue(raw: string, kind?: VenueKind | null): VenueRankings {
  const empty = (reason: VenueRankings['reason']): VenueRankings => ({
    ccf: null, icore: null, shortName: formatVenueShortName(raw), reason,
  });
  if (!raw) return empty('unmatched');
  if (/^(?:arxiv|biorxiv|medrxiv|corr|ssrn|preprint|chemrxiv)\b/i.test(raw)) return empty('preprint');
  const series = venueSeries(raw, kind);
  if (series === null) return empty('ambiguous');
  if (series) {
    const ccf = series.ccfName ? lookupCcfRank(series.ccfName, series.kind) : null;
    const icore = series.icoreId ? byId.get(series.icoreId) ?? null : null;
    return { ccf, icore, shortName: series.code + ' · ' + series.en, reason: null };
  }
  if (/^association for computational linguistics$/i.test(raw) && kind !== 'conference') return empty('ambiguous');
  const official = byOfficialName.get(raw.toLowerCase());
  const ccf = lookupCcfRank(raw, kind);
  if (issueCodes(raw) && !ccf) return empty('ambiguous');
  if (isNonMainVenue(raw) && !official && !ccf) return empty('track');
  if (kind === 'journal' && ccf?.kind !== 'j') return empty('unmatched');

  const short = acronym(raw);
  const title = raw.replace(/\s*\([a-zA-Z&0-9/'’ -]{2,28}\)\s*$/, '').trim();
  const alias = byAlias.get(title.toLowerCase()) ?? byAlias.get(raw.toLowerCase());
  if (!alias && byShortName.has(short) && !byShortName.get(short)) return empty('ambiguous');

  // A journal must not inherit the conference rank of a namesake (ASE, WWW).
  if (ccf?.kind === 'j' && official) return empty('ambiguous');
  if (ccf?.kind === 'j') return { ccf, icore: null, shortName: ccf.shortName, reason: null };

  const titleMatch = /\b(?:conference|conf|symposium|symp|meeting|congress|workshop|proceedings)\b/i.test(title)
    ? byTitle.get(nameKey(title)) : null;
  const direct = byShortName.get(short);
  const canonical = ccf ? byTitle.get(nameKey(ccf.fullName)) : null;
  const icore = official ?? alias ?? direct ?? titleMatch ?? canonical ?? null;
  const shortName = ccf?.shortName || icore?.shortName || formatVenueShortName(raw);
  return { ccf, icore, shortName, reason: ccf || icore ? null : 'unmatched' };
}

const trackNames: Record<string,string> = {short:'Short',demo:'Demo',industry:'Industry',workshop:'Workshop'};

function rankProceedings(volume: Proceedings, name: string): VenueRankings {
  const {code,track} = volume;
  if (isMainTrack(track)) return {...resolveVenue(code, 'conference'), proceedings:volume};
  const label = track === 'findings' ? 'Findings · ' + code
    : track === 'conflict' ? formatVenueShortName(name) || code
    : code + ' · ' + (trackNames[track] ?? 'Other');
  return {ccf:null, icore:null, shortName:label, reason:track === 'conflict' ? 'conflict' : 'track', proceedings:volume};
}

export function lookupVenueRankings(venue: string | null | undefined, hints?: VenueEvidence): VenueRankings {
  const raw = String(venue ?? '').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim();
  const evidence = needsFullVenue(raw) ? verifiedVenues.read(raw, hints) : null;
  const name = evidence?.name || raw;
  const kind = evidence?.kind || hints?.venueKind;
  // Never cache an Anthology volume under the generic OpenAlex name.
  // Two adjacent rows can have identical venue names and different tracks.
  const volume = proceedings(name, hints);
  if (volume) return rankProceedings(volume, name);
  const fse = fseVenue(name, hints);
  const key = (evidence ? 'verified:' : '') + (kind || 'unknown') + ':' +
    (fse ? 'FSE:' + fse.id + ':' + fse.basis : name);
  if (!evidence && !fse && needsFullVenue(raw) && verifiedVenues.checking(raw, hints)) {
    return { ccf: null, icore: null, shortName: raw, reason: 'checking' };
  }
  const cached = cache.get(key);
  if (cached) return cached;
  const result: VenueRankings = fse ? {
    ccf: lookupCcfRank(fse.name),
    icore: byId.get(fse.id)!,
    shortName: fse.id === 52 ? 'FSE · SE' : 'FSE · Crypto',
    reason: null, basis: fse.basis,
  } : resolveVenue(name, kind);
  if (evidence) result.basis = 'doi';
  if (cache.size >= 2048) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}

const trackLabels: Record<string,string> = {
  Short:'短文', Demo:'演示', Industry:'产业分会', Workshop:'研讨会', Other:'其他分轨',
};

export function displayVenueName(shortName: string, locale: string): string {
  if (locale === 'zh-CN') {
    const label = shortName.match(/^([A-Z]+) · (Short|Demo|Industry|Workshop|Other)$/);
    if (label) return label[1] + ' · ' + trackLabels[label[2]];
  }
  return localizedVenue(shortName, locale);
}

export function formatVenueRanks({ccf, icore}: VenueRankings): string {
  return [ccf && 'CCF ' + ccf.tier, icore?.tier && 'ICORE ' + icore.tier].filter(Boolean).join(' · ');
}

export function venueRankTooltip({ccf, icore}: VenueRankings): string {
  return [
    ccf && 'CCF 2026 · ' + ccf.tier + '\n' + ccf.fullName,
    icore && 'ICORE 2026 · ' + icore.classification + '\n' + icore.fullName,
  ].filter(Boolean).join('\n\n');
}
