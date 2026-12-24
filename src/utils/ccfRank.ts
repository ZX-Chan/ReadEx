import { CCF_2026_DATA } from './ccf2026Data.ts';

export type CcfTier = 'A' | 'B' | 'C';

export interface CcfMatch {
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
  ['ieee sp', 'S&P'],
  ['oakland', 'S&P'],
  ['usenix sec', 'USENIX Security'],
  ['usenix annual technical conference', 'ATC'],
  ['usenix atc', 'ATC'],
  ['acm sigops atc', 'ATC'],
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
  ['software engineering principles', 'FSE'],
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

const NON_MAIN_VENUE_PATTERN =
  /\b(?:workshops?|companion|extended\s+abstracts|doctoral\s+consortium|poster\s+session|demo\s+track|findings(?:\s+of|\s+@|\s*:)|seip|seet|nier|industry\s+track|industrial\s+track|adjunct|late[- ]breaking|short\s+papers?|tutorial\s+summary)\b/i;

// Umbrella journal-proceedings titles whose real conference lives in the Crossref issue field.
const UMBRELLA_VENUE_PATTERN =
  /^(?:proceedings of the acm on (?:software engineering|programming languages|management of data|networking)|proc\.\s*acm\s*(?:softw\.\s*eng|program\.\s*lang)\.?|pacmse|pacmpl|pacm\s*pl|pacm\s*se)$/i;

// Guard against broad phrase prefixes swallowing distinct conferences.
const FORBIDDEN_NEXT_WORD_BY_SHORT: Record<string, RegExp> = {
  'ACM MM': /^\s*(?:retrieval|and\s+expo|expo|systems?|modeling|computing|communications?|applications?|tools?|workshops?|security|signal|processing|journal|transactions|asia)\b/i,
  'CCS': /^\s*(?:workshops?|asia)\b/i,
  'SOSP': /^\s*(?:workshops?)\b/i,
  'ICSE': /^\s*(?:companion|workshops?|nier|seip|seet|industry)\b/i,
  'ASE': /^\s*(?:workshops?|companion|nier|demo)\b/i,
  'FSE': /^\s*(?:workshops?|companion|industry)\b/i,
  'ISSTA': /^\s*(?:workshops?|companion|demo)\b/i,
  'PLDI': /^\s*(?:workshops?|companion)\b/i,
  'POPL': /^\s*(?:workshops?|companion)\b/i,
  'OOPSLA': /^\s*(?:workshops?|companion)\b/i,
  'CVPR': /^\s*(?:workshops?|findings)\b/i,
  'ICCV': /^\s*(?:workshops?|findings)\b/i,
  'ACL': /^\s*(?:workshops?|findings|demo|student|tutorial)\b/i,
  'EMNLP': /^\s*(?:workshops?|findings|demo|industry|system)\b/i,
  'NeurIPS': /^\s*(?:workshops?|datasets\s+and\s+benchmarks)\b/i,
  'CHI': /^\s*(?:extended\s+abstracts|companion|workshops?|late[- ]breaking)\b/i,
  'S&P': /^\s*(?:workshops?)\b/i,
  'IEEE S&P': /^\s*(?:workshops?)\b/i,
  'SIGMOD': /^\s*(?:companion|workshops?|record)\b/i,
  'KDD': /^\s*(?:workshops?|companion)\b/i,
  'SIGIR': /^\s*(?:workshops?|companion)\b/i,
  'WWW': /^\s*(?:companion|workshops?)\b/i,
  'DAC': /^\s*(?:workshops?)\b/i,
  'MS': /^\s*(?:conference|symposium|workshop|mmsys)\b/i,
};

// Ambiguous short acronyms that must only match as standalone venue tokens (never inside long unknown titles).
const STRICT_ACRONYM_ONLY = new Set([
  'ai', 'cc', 'cf', 'cl', 'cn', 'cp', 'dc', 'er', 'fc', 'fg', 'fm', 'gi', 'im', 'ir', 'is',
  'kr', 'mm', 'ms', 'pg', 'pr', 're', 'rv', 'sc', 'sp', 'tc', 'tg', 'tr', 'vi', 'vr', 'wi',
  'sec', 'ase', 'fse', 'www', 'tcc', 'cscw',
]);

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
    .replace(/&amp;/g, '&')
    .replace(/\b(?:19|20)\d{2}\b/g, ' ')
    .replace(/\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth|eighteenth|nineteenth|twentieth|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninetieth)(?:[- ]?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth))?\b/g, ' ')
    .replace(/\b\d+(?:st|nd|rd|th)\b/g, ' ')
    .replace(/\b(?:volume|vol\.?|part|issue|no\.?)\s*\d+\b/g, ' ')
    .replace(/\b(?:proceedings|proc\.?|conference|conf\.?|symposium|symp\.?|international|intl\.?|annual|meeting|on|of|the|for|in|and|long|short|papers?)\b/g, ' ')
    .replace(/[()[\]{}:;,._/\\|'’"-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function makeMatch(tier: CcfTier, abbr: string, fullName: string): CcfMatch {
  const overrideShort = DISPLAY_SHORT_NAME_OVERRIDES[fullName.toLowerCase()] || DISPLAY_SHORT_NAME_OVERRIDES[abbr.toLowerCase()];
  const shortName = overrideShort || abbr || fullName;
  const coreRank = tier === 'B' && CORE_A_STAR_CCF_B_SHORT_NAMES.has(abbr.toUpperCase()) ? 'A*' : undefined;
  return {
    tier,
    ...(coreRank ? { coreRank } : {}),
    shortName,
    fullName,
  };
}

const EXACT_FULL_NAME_MAP = new Map<string, CcfMatch>();
const EXACT_ABBR_MAP = new Map<string, CcfMatch>();
const FULL_NAME_PHRASE_MATCHERS: Array<{ pattern: RegExp; match: CcfMatch; length: number; kind: 'c' | 'j' }> = [];
const ACRONYM_PHRASE_MATCHERS: Array<{ pattern: RegExp; match: CcfMatch; length: number }> = [];
const MATCH_BY_SHORT = new Map<string, CcfMatch>();

const TIER_PRIORITY: Record<CcfTier, number> = { A: 3, B: 2, C: 1 };

// When duplicate abbreviations exist (e.g. FSE = SE conf A vs crypto conf B; ASE/WWW/CSCW = conf A vs journal B),
// bare abbreviations resolve to the higher-tier venue while full names always disambiguate accurately.
for (const [tier, rawAbbr, fullName, kind] of CCF_2026_DATA) {
  const match = makeMatch(tier, rawAbbr, fullName);
  const fullLower = fullName.toLowerCase().trim();
  const fullNorm = normalizeVenue(fullLower);

  EXACT_FULL_NAME_MAP.set(fullLower, match);
  if (fullNorm) {
    EXACT_FULL_NAME_MAP.set(fullNorm, match);
  }

  if (rawAbbr) {
    const abbrLower = rawAbbr.toLowerCase().trim();
    const existingAbbr = EXACT_ABBR_MAP.get(abbrLower);
    if (!existingAbbr || TIER_PRIORITY[match.tier] > TIER_PRIORITY[existingAbbr.tier]) {
      EXACT_ABBR_MAP.set(abbrLower, match);
    }
    const existingShort = MATCH_BY_SHORT.get(rawAbbr.toUpperCase());
    if (!existingShort || TIER_PRIORITY[match.tier] > TIER_PRIORITY[existingShort.tier]) {
      MATCH_BY_SHORT.set(rawAbbr.toUpperCase(), match);
    }
    const existingDisplay = MATCH_BY_SHORT.get(match.shortName.toUpperCase());
    if (!existingDisplay || TIER_PRIORITY[match.tier] > TIER_PRIORITY[existingDisplay.tier]) {
      MATCH_BY_SHORT.set(match.shortName.toUpperCase(), match);
    }

    if (abbrLower.length >= 3 && !STRICT_ACRONYM_ONLY.has(abbrLower)) {
      ACRONYM_PHRASE_MATCHERS.push({
        pattern: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(abbrLower)}(?:$|[^a-z0-9])`, 'i'),
        match,
        length: abbrLower.length,
      });
    }
  }

  if (fullLower.length >= 10) {
    FULL_NAME_PHRASE_MATCHERS.push({
      pattern: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(fullLower)}(?:$|[^a-z0-9])`, 'i'),
      match,
      length: fullLower.length,
      kind,
    });
  }
}

// Register curated extra aliases.
for (const [rawAlias, targetShort] of EXTRA_ALIASES) {
  const target = MATCH_BY_SHORT.get(targetShort.toUpperCase());
  if (!target) continue;
  const aliasLower = rawAlias.toLowerCase().trim();
  EXACT_FULL_NAME_MAP.set(aliasLower, target);
  const aliasNorm = normalizeVenue(aliasLower);
  if (aliasNorm && !EXACT_FULL_NAME_MAP.has(aliasNorm)) {
    EXACT_FULL_NAME_MAP.set(aliasNorm, target);
  }
  if (aliasLower.length >= 10) {
    FULL_NAME_PHRASE_MATCHERS.push({
      pattern: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(aliasLower)}(?:$|[^a-z0-9])`, 'i'),
      match: target,
      length: aliasLower.length,
      kind: 'c',
    });
  } else if (aliasLower.length >= 3 && !STRICT_ACRONYM_ONLY.has(aliasLower)) {
    ACRONYM_PHRASE_MATCHERS.push({
      pattern: new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(aliasLower)}(?:$|[^a-z0-9])`, 'i'),
      match: target,
      length: aliasLower.length,
    });
  }
}

// Sort longest first so specific full names (e.g. "International Conference on Automated Software Engineering")
// beat shorter journal names (e.g. "Automated Software Engineering").
FULL_NAME_PHRASE_MATCHERS.sort((a, b) => b.length - a.length || (a.kind === 'c' ? -1 : 1));
ACRONYM_PHRASE_MATCHERS.sort((a, b) => b.length - a.length);

function matchesWithGuard(matcher: { pattern: RegExp; match: CcfMatch }, text: string): boolean {
  const exec = matcher.pattern.exec(text);
  if (!exec) return false;
  const forbidden = FORBIDDEN_NEXT_WORD_BY_SHORT[matcher.match.shortName];
  if (forbidden) {
    const trailing = text.slice(exec.index + exec[0].length).trimStart();
    if (forbidden.test(trailing)) return false;
  }
  return true;
}

export function lookupCcfRank(venue: string | null | undefined): CcfMatch | null {
  const raw = String(venue ?? '')
    .replace(/&amp;/g, '&')
    .trim();
  if (!raw) return null;
  if (UMBRELLA_VENUE_PATTERN.test(raw)) return null;
  if (NON_MAIN_VENUE_PATTERN.test(raw)) return null;

  const lower = raw.toLowerCase();
  const normalized = normalizeVenue(raw);

  // 1. Exact full-name or normalized full-name match.
  const exactFull = EXACT_FULL_NAME_MAP.get(lower);
  if (exactFull) return exactFull;
  if (normalized) {
    const exactNorm = EXACT_FULL_NAME_MAP.get(normalized);
    if (exactNorm) return exactNorm;
  }

  // 2. Exact abbreviation match (with optional year/ACM/IEEE prefix, e.g. "ICLR 2026", "IEEE S&P").
  const strippedAbbr = lower
    .replace(/\b(?:19|20)\d{2}\b/g, '')
    .replace(/'\d{2}\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const exactAbbr = EXACT_ABBR_MAP.get(lower) ?? EXACT_ABBR_MAP.get(strippedAbbr);
  if (exactAbbr) return exactAbbr;

  // 3. Full-name phrase match (longest first, respects non-main-conference trailing guards).
  for (const matcher of FULL_NAME_PHRASE_MATCHERS) {
    if (matchesWithGuard(matcher, lower)) {
      return matcher.match;
    }
  }
  if (normalized) {
    for (const matcher of FULL_NAME_PHRASE_MATCHERS) {
      if (matchesWithGuard(matcher, normalized)) {
        return matcher.match;
      }
    }
  }

  // 4. Explicit parenthetical or standalone unambiguous acronym (length >= 3).
  for (const matcher of ACRONYM_PHRASE_MATCHERS) {
    if (matchesWithGuard(matcher, raw)) {
      return matcher.match;
    }
  }

  // 5. Strict 2-letter acronyms only when explicitly tagged (e.g., "(SC)", "IEEE S&P", "USENIX ...").
  const parenAcronym = raw.match(/\(([A-Za-z&]{2,6})(?:\s*'?\d{2,4})?\)\s*$/);
  if (parenAcronym) {
    const token = parenAcronym[1].toLowerCase();
    const match = EXACT_ABBR_MAP.get(token);
    if (match && !['cc', 'pr', 'ai', 'ir', 'is', 'ms', 're'].includes(token)) {
      return match;
    }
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
