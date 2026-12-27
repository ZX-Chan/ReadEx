import { venueSeries, type VenueKind } from '../../electron/backend/venueHomonyms.mjs';
import { isMainTrack, proceedings, separateTrack } from '../../electron/backend/proceedings.mjs';
import { CCF_2026_DATA } from './ccf2026Data.ts';

export type CcfTier = 'A' | 'B' | 'C';

export interface CcfMatch {
  kind: 'c' | 'j';
  tier: CcfTier;
  coreRank?: 'A*';
  shortName: string;
  fullName: string;
}

// Verified CORE A* conferences that are CCF B in the 2026 (7th edition) directory.
// Note: DAC and CAV are CCF A in the 7th edition so they render as plain "A".
const CORE_A_STAR_CCF_B_SHORT_NAMES = new Set(['EMNLP', 'ECCV', 'PODS', 'ICDM']);

// Additional publisher / proceedings phrasing aliases mapped to canonical CCF 2026 entries.
const EXTRA_ALIASES: ReadonlyArray<[string, string]> = [
  ['advances in neural information processing systems', 'NeurIPS'],
  ['nips', 'NeurIPS'],
  ['ieee/cvf conference on computer vision and pattern recognition', 'CVPR'],
  ['computer vision and pattern recognition', 'CVPR'],
  ['ieee/cvf international conference on computer vision', 'ICCV'],
  ['international conference on computer vision', 'ICCV'],
  ['acm sigsac conference on computer and communications security', 'CCS'],
  ['acm sigsac', 'CCS'],
  ['ieee s&p', 'S&P'],
  ['acm special interest group on management of data conference', 'SIGMOD'],
  ['acm sigmod international conference on management of data', 'SIGMOD'],
  ['acm sigmod-sigact-sigart conference on principles of database systems', 'PODS'],
  ['acm sigmod-sigact-sigai symposium on principles of database systems', 'PODS'],
  ['acm foundations of software engineering', 'FSE'],
  ['acm conference on computer supported cooperative work', 'CSCW'],
  ['real time systems symposium', 'RTSS'],
  ['international symposium on distributed computing', 'DISC'],
  ['international conference on multimedia', 'ACM MM'],
  ['acm fse', 'FSE'],
  ['acm sigplan international conference on functional programming', 'ICFP'],
  ['ieee/acm international conference on computer-aided design', 'ICCAD'],
  ['international conference on very large databases', 'VLDB'],
  ['ieee sp', 'S&P'],
  ['oakland', 'S&P'],
  ['usenix sec', 'USENIX Security'],
  ['proceedings of the vldb endowment', 'VLDB'],
  ['proc. vldb endow.', 'VLDB'],
  ['proc. vldb endow', 'VLDB'],
  ['pvldb', 'VLDB'],
  ['the vldb journal', 'VLDBJ'],
  ['vldb journal', 'VLDBJ'],
  ['the acm web conference', 'WWW'],
  ['the web conference', 'WWW'],
  ['acm multimedia', 'ACM MM'],
  ['acm chi', 'CHI'],
  ['chi conference on human factors in computing systems', 'CHI'],
  ['esec/fse', 'FSE'],
  ['foundations of software engineering', 'FSE'],
  ['imwut', 'UbiComp'],
  ['popets', 'PETS'],
  ['supercomputing', 'SC'],
  ['usenix fast', 'FAST'],
  ['ieee tdsc', 'TDSC'],
  ['ieee tifs', 'TIFS'],
  ['ieee tse', 'TSE'],
  ['ieee tkde', 'TKDE'],
  ['ieee tpds', 'TPDS'],
  ['ieee tip', 'TIP'],
  ['ieee tpami', 'TPAMI'],
  ['ieee tnnls', 'TNNLS'],
  ['ieee transactions on neural networks and learning systems', 'TNNLS'],
  ['ieee transactions on image processing', 'TIP'],
  ['ieee transactions on mobile computing', 'TMC'],
  ['ieee transactions on pattern analysis and machine intelligence', 'TPAMI'],
  ['ieee transactions on knowledge and data engineering', 'TKDE'],
  ['ieee transactions on dependability and security', 'TDSC'],
  ['acm tops', 'TOPS'],
  ['tissec', 'TOPS'],
  ['artificial intelligence journal', 'AIJ'],
  ['journal of the acm', 'JACM'],
  ['acm transactions on multimedia computing, communications and applications', 'TOMM'],
  ['acm transactions on multimedia computing communications and applications', 'TOMM'],
  ['international conference on multimedia and expo', 'ICME'],
  ['international conference on multimedia retrieval', 'ICMR'],
  ['ieee international conference on multimedia and expo', 'ICME'],
  ['interspeech', 'INTER-SPEECH'],
  ['ieee/acm international conference on automated software engineering', 'ASE'],
  ['ieee/acm international conference on software engineering', 'ICSE'],
  ['ieee/acm international symposium on microarchitecture', 'MICRO'],
  ['ieee/acm transactions on networking', 'TON'],
  ['ieee/acm transactions on audio, speech and language processing', 'TASLP'],
  ['information retrieval journal', 'Discover Computing'],
  ['ir', 'Discover Computing'],
  ['ieee virtual reality', 'VR'],
  ['casa', 'CASAXR'],
  ['international conference on computer animation and social agents', 'CASAXR'],
  ['fitee', 'EITEE'],
  ['frontiers of information technology & electronic engineering', 'EITEE'],
  ['rta', 'FSCD'],
  ['ieee/ifip international conference on dependable systems and networks', 'DSN'],
  ['acm/ieee design automation conference', 'DAC'],
  ['ieee/acm design automation conference', 'DAC'],
  ['international cryptology conference', 'CRYPTO'],
  ['advances in cryptology - crypto', 'CRYPTO'],
  ['advances in cryptology crypto', 'CRYPTO'],
  ['advances in cryptology - eurocrypt', 'EUROCRYPT'],
  ['advances in cryptology eurocrypt', 'EUROCRYPT'],
  ['advances in cryptology - asiacrypt', 'ASIACRYPT'],
  ['advances in cryptology asiacrypt', 'ASIACRYPT'],
  ['neural information processing systems', 'NeurIPS'],
  ['ieee international conference on acoustics speech and signal processing', 'ICASSP'],
  ['sigkdd conference on knowledge discovery and data mining', 'KDD'],
  ['acm sigkdd', 'KDD'],
  ['kdd', 'KDD'],
  ['sigir conference on research and development in information retrieval', 'SIGIR'],
  ['acm sigir', 'SIGIR'],
  ['emnlp', 'EMNLP'],
  ['pattern recognition', 'PR'],
  ['computers and security', 'Computers & Security'],
  ['computers & security', 'Computers & Security'],
  ['journal of cryptology', 'J. Cryptol.'],
  ['proceedings of the ieee', 'Proc. IEEE'],
];

export function isNonMainVenue(venue: string): boolean {
  return separateTrack(venue) !== null;
}

// Umbrella journal-proceedings titles whose real conference lives in the Crossref issue field.
const UMBRELLA_VENUE_PATTERN =
  /^(?:proceedings of the acm on (?:software engineering|programming languages|management of data|networking)|proc\.\s*acm\s*(?:softw\.\s*eng|program\.\s*lang)\.?|pacmse|pacmpl|pacm\s*pl|pacm\s*se)$/i;

// Preferred display short names for venues with empty abbr in the raw catalog.
const DISPLAY_SHORT_NAME_OVERRIDES: Record<string, string> = {
  'journal of cryptology': 'J. Cryptol.',
  'computers & security': 'Computers & Security',
  'pattern recognition': 'PR',
  'artificial intelligence': 'AIJ',
  'journal of the acm': 'JACM',
  'proceedings of the ieee': 'Proc. IEEE',
  'ieee symposium on security and privacy': 'IEEE S&P',
  'sigkdd': 'KDD',
  'acm sigkdd conference on knowledge discovery and data mining': 'KDD',
};

function normalizeVenue(value: string): string {
  return value
    .toLowerCase()
    .replace(/&(?:amp;)?/g, ' and ')
    .replace(/\bconf\b/g, 'conference').replace(/\bsymp\b/g, 'symposium')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninetieth)(?:[- ]?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth))?\b/g, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\b/g, ' ')
    .replace(/\b(?:volume|vol\.?|part|issue|no\.?)\s*\d+\b/g, ' ')
    .replace(/\b(?:proceedings|proc\.?|international|intl\.?|annual|on|of|the|for|in|long|short|papers?)\b/g, ' ')
    .replace(/[()[\]{}:;,._/\\|'’"-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeMatch(tier: CcfTier, abbr: string, fullName: string, kind: 'c' | 'j'): CcfMatch {
  const overrideShort = DISPLAY_SHORT_NAME_OVERRIDES[fullName.toLowerCase()] || DISPLAY_SHORT_NAME_OVERRIDES[abbr.toLowerCase()];
  const shortName = overrideShort || abbr || fullName;
  const coreRank = tier === 'B' && CORE_A_STAR_CCF_B_SHORT_NAMES.has(abbr.toUpperCase()) ? 'A*' : undefined;
  return {
    kind,
    tier,
    ...(coreRank ? { coreRank } : {}),
    shortName,
    fullName,
  };
}

const typedNames = new Map<string, CcfMatch>();
const exactNames = new Map<string, CcfMatch>();
const normalizedNames = new Map<string, CcfMatch | null>();
const abbreviations = new Map<string, CcfMatch>();
const tierPriority: Record<CcfTier, number> = { A: 3, B: 2, C: 1 };

function registerName(name: string, match: CcfMatch) {
  const full = name.toLowerCase().trim();
  if (!exactNames.has(full)) exactNames.set(full, match);
  const key = normalizeVenue(name);
  if (!key) return;
  if (!normalizedNames.has(key)) normalizedNames.set(key, match);
  else if (normalizedNames.get(key)?.fullName !== match.fullName) normalizedNames.set(key, null);
}

for (const [tier, abbr, fullName, kind] of CCF_2026_DATA) {
  const match = makeMatch(tier, abbr, fullName, kind);
  typedNames.set(kind + ':' + fullName, match);
  registerName(fullName, match);
  for (const label of [abbr, match.shortName]) {
    if (!label) continue;
    const key = label.toLowerCase().trim();
    const old = abbreviations.get(key);
    if (!old || tierPriority[tier] > tierPriority[old.tier]) abbreviations.set(key, match);
  }
}
for (const [alias, label] of EXTRA_ALIASES) {
  const target = abbreviations.get(label.toLowerCase());
  if (target) registerName(alias, target);
}

export function lookupCcfRank(venue: string | null | undefined, kind?: VenueKind | null): CcfMatch | null {
  const raw = String(venue ?? '').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim().toLowerCase();
  // A PACMPL journal record is C. An unspecified volume may represent
  // a separate POPL, PLDI, OOPSLA or ICFP issue. Resolve the issue first.
  if (kind === 'journal' && /^(?:proceedings of the acm on programming languages|proc\. acm program\. lang\.?|pacm\s*pl)$/i.test(raw)) {
    return abbreviations.get('pacmpl') ?? null;
  }
  if (!raw || UMBRELLA_VENUE_PATTERN.test(raw) ||
      /^(?:arxiv|biorxiv|medrxiv|corr|ssrn|preprint|chemrxiv)\b/i.test(raw)) return null;
  const series = venueSeries(raw, kind);
  if (series === null) return null;
  if (series) return series.ccfName ? typedNames.get((series.kind === 'journal' ? 'j:' : 'c:') + series.ccfName) ?? null : null;
  const direct = exactNames.get(raw);
  if (direct) return direct; // Includes workshops listed in their own right.
  if (isNonMainVenue(raw)) return null;
  const volume = proceedings(raw);
  if (volume) return isMainTrack(volume.track) ? abbreviations.get(volume.code.toLowerCase()) ?? null : null;
  const clean = raw.replace(/\b(?:19|20)\d{2}\b|['’]\d{2}\b/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^proceedings of (?:the )?(?:\d+(?:st|nd|rd|th) )?(?=[a-z][a-z0-9&/+.-]{1,15}$)/, '');
  const short = abbreviations.get(clean) ?? exactNames.get(clean);
  if (short) return short;
  const title = clean.replace(/\s*\([a-z&/\d '’-]{2,28}\)\s*$/, '').trim();
  const matched = exactNames.get(title) ?? normalizedNames.get(normalizeVenue(title));
  if (matched) return matched;
  // Strip publisher prefixes only. A word embedded in an unrelated venue
  // (e.g. GROUP in "Special Interest Group") is never an acronym match.
  const withoutPublisher = title.replace(/^(?:(?:ieee|acm|cvf)[/\s]+)+/, '');
  if (withoutPublisher !== title) {
    return exactNames.get(withoutPublisher) ?? abbreviations.get(withoutPublisher) ??
      normalizedNames.get(normalizeVenue(withoutPublisher)) ?? null;
  }
  return null;
}

export function formatCcfLabel(match: CcfMatch): string {
  return match.coreRank ? `${match.tier}*` : match.tier;
}

export function formatCcfTooltip(match: CcfMatch): string {
  const rankLine = match.coreRank ? `CCF ${match.tier} / CORE ${match.coreRank}` : `CCF ${match.tier}`;
  return `${rankLine}\n${match.fullName}`;
}

export function formatVenueShortName(
  venue: string | null | undefined,
  ccfMatch?: CcfMatch | null,
): string {
  if (ccfMatch?.shortName) {
    return ccfMatch.shortName;
  }
  const raw = String(venue ?? '')
    .replace(/&amp;/g, '&')
    .trim();
  if (!raw) return '';

  // Keep Findings / SEIP prefixes visible instead of collapsing to the parent main conference acronym.
  const findingsMatch = raw.match(/findings(?:\s+of(?:\s+the\s+association\s+for\s+computational\s+linguistics)?)?[:\s-]+([A-Za-z]{2,12})/i);
  if (findingsMatch) {
    return `Findings · ${findingsMatch[1].toUpperCase()}`;
  }
  if (/^SEIP@[A-Za-z]+/i.test(raw)) {
    return raw.replace(/\s+(?:19|20)\d{2}\b/, '').trim();
  }

  // Extract explicit parenthetical acronym like "(ICLR)", "(MMSys 2025)", "(ACM SOSP '24)".
  const parenMatch = raw.match(/\(([A-Za-z][A-Za-z0-9&/\s'-]{1,18})\)\s*$/);
  if (parenMatch) {
    const inside = parenMatch[1].replace(/\b(?:19|20)?\d{2}\b/g, '').replace(/['\s]+/g, ' ').trim();
    if (inside.length >= 2 && /[A-Z]{2,}/.test(inside)) {
      return inside;
    }
  }

  // Extract leading acronym before colon like "ICLR 2025: ...".
  const colonMatch = raw.match(/^([A-Z][A-Za-z0-9&/-]{1,14})(?:\s+'?\d{2,4})?\s*:/);
  if (colonMatch) {
    return colonMatch[1];
  }

  // Strip verbose "Proceedings of the Nth YYYY" prefix when no acronym is present.
  const stripped = raw
    .replace(/^proceedings\s+of\s+(?:the\s+)?(?:\d+(?:st|nd|rd|th)\s+)?(?:(?:19|20)\d{2}\s+)?/i, '')
    .trim();

  return stripped || raw;
}

export function ccfBadgeClassName(tier: CcfTier): string {
  switch (tier) {
    case 'A':
      return 'border-[#b91c1c]/30 bg-[#b91c1c]/[0.11] text-[#b91c1c] dark:border-[#f87171]/35 dark:bg-[#f87171]/[0.16] dark:text-[#fca5a5]';
    case 'B':
      return 'border-[#1d4ed8]/30 bg-[#1d4ed8]/[0.10] text-[#1d4ed8] dark:border-[#60a5fa]/35 dark:bg-[#60a5fa]/[0.16] dark:text-[#93c5fd]';
    case 'C':
      return 'border-[#15803d]/30 bg-[#15803d]/[0.10] text-[#15803d] dark:border-[#4ade80]/35 dark:bg-[#4ade80]/[0.16] dark:text-[#86efac]';
  }
}
