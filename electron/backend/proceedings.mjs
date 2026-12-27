import { normalizeDoi, isPreprintVenue } from './publicationIdentifiers.mjs';

// OpenAlex assigns the same source to long and short papers. A modern
// Anthology paper ID, unlike a publisher prefix, includes the actual volume.
const anthology = /^(20\d\d)\.(acl|naacl|eacl|emnlp|aacl|coling|findings)-([a-z0-9-]+)\.(\d+)$/i;
const genericAcl = /^(?:proceedings of the conference\s*[-–—:]\s*)?association for computational linguistics\.?\s+meeting\.?$/i;
const mainAcl = /^(?:proceedings of (?:the )?)?(?:the )?(?:\d+(?:st|nd|rd|th) )?(?:annual )?meeting of the association for computational linguistics(?: and (?:the )?\d+(?:st|nd|rd|th) international joint conference on natural language processing)?$/i;
const neurips = /^(?:advances in )?neural information processing systems(?:[,\s]+(?:(?:vol(?:ume)?\.?)\s*)?\d{1,2})?(?:\s*[-:(]\s*(?:neurips|nips|main conference)\s*\)?)?$/i;

export function anthologyUrlId(value) {
  const url = String(value || '').trim();
  if (!/^https?:\/\/(?:www\.)?aclanthology\.org\//i.test(url)) return '';
  try {
    const path = new URL(url).pathname.slice(1).replace(/(?:\.pdf|\.bib|\/)$/i, '').toLowerCase();
    const volume = idVolume(path);
    return volume && !/\.0+$/.test(path) ? path : '';
  } catch {
    return '';
  }
}

export function anthologyDoiHint(url) {
  const id = anthologyUrlId(url);
  // Only for a direct registry request. Never store an unverified DOI.
  return id ? '10.18653/v1/' + id : '';
}

export function isGenericAcl(value) {
  return genericAcl.test(String(value || '').trim());
}

function idVolume(id) {
  const match = anthology.exec(id);
  if (!match) return null;
  const [, year, event, volume, number] = match;
  const code = (event === 'findings' ? volume : event).toUpperCase();
  if (!/^(?:ACL|NAACL|EACL|EMNLP|AACL|COLING)$/.test(code)) return null;
  const track = Number(number) === 0 ? 'other' : event === 'findings' ? 'findings'
    : /^(?:long|short|main|industry|demo)$/.test(volume) ? volume
    : volume === 'srw' ? 'workshop' : 'other';
  return { code, track, anthologyId:id, year };
}

export function separateTrack(value) {
  const raw = String(value || '');
  if (/\bfindings\b/i.test(raw)) return 'findings';
  if (/\bworkshops?\b/i.test(raw)) return 'workshop';
  if (/\bshort(?:[- ]papers?)?\b/i.test(raw)) return 'short';
  if (/\b(?:demos?|demonstrations?)\b/i.test(raw)) return 'demo';
  if (/\b(?:industrial|industry)[- ](?:papers?|track)\b/i.test(raw)) return 'industry';
  if (/\b(?:companion|extended abstracts?|technical briefs?|summary|summaries|doctoral (?:consortium|symposium)|poster session|seip|seet|nier|software engineering in practice|student research competition|adjunct|late[- ]breaking|tutorials?)\b/i.test(raw)) return 'other';
  return null;
}

function venueTitle(raw) {
  const plain = raw.replace(/\b(?:19|20)\d{2}\b|['’]\d{2}\b/g, ' ').replace(/\s+/g,' ').trim();
  if (neurips.test(plain)) return {code:'NeurIPS', track:'unspecified'};
  if (isGenericAcl(raw)) return {code:'ACL', track:'unspecified'};
  const alt = separateTrack(raw);
  const track = alt || (/\blong(?: papers?)?\b/i.test(plain) ? 'long'
    : /\b(?:main|regular|full)(?: conference| papers?)?\b/i.test(plain) ? 'main' : 'unspecified');
  const simple = plain
    .replace(/^(?:proceedings of (?:the )?)?(?:findings (?:of (?:the association for computational linguistics[: ]*)?)?)\s*/i, '')
    .replace(/^(?:proceedings of (?:the )?)(?=(?:acl|naacl|eacl|emnlp|aacl|coling)\b)/i, '')
    .replace(/[(,:\s-]+(?:vol(?:ume)?\.? \d+[: ,]*)?(?:long|short|main|regular|full|industry|findings|demo|system demonstrations)(?:[ -](?:conference|track|papers?))?[\s)]*$/i, '')
    .replace(/\s*\((?:acl|emnlp|naacl|eacl|aacl|coling)(?:[-/]ijcnlp)?\s*\)$/i,'').trim();
  if (/^(?:acl|naacl|eacl|emnlp|aacl|coling)$/i.test(simple)) return {code:simple.toUpperCase(),track};
  if (mainAcl.test(simple)) return {code:'ACL',track};
  if (/^(?:proceedings of (?:the )?)?conference on empirical methods in natural language processing$/i.test(simple)) {
    return {code:'EMNLP',track};
  }
  if (alt) {
    const code = raw.match(/\b(NAACL|EACL|EMNLP|AACL|COLING|ACL)\b/i)?.[1]?.toUpperCase();
    if (code) return {code,track};
  }
  return null;
}

export const isMainTrack = track => track === 'long' || track === 'main' || track === 'unspecified';

export function sameProceedings(left, right) {
  if (!left || !right || left.code !== right.code) return false;
  return left.track === right.track || left.track === 'unspecified' || right.track === 'unspecified' ||
    (isMainTrack(left.track) && isMainTrack(right.track));
}

export function proceedings(value, hints = {}) {
  const raw = String(value || '').normalize('NFKC').replace(/\s+/g,' ').trim();
  if (isPreprintVenue(raw)) return null;
  const title = venueTitle(raw);
  const doi = normalizeDoi(hints?.doi);
  const doiId = (doi || normalizeDoi(hints?.url)).match(/^10\.18653\/v1\/(.+)$/)?.[1];
  const urlId = anthologyUrlId(hints?.url);
  const volume = idVolume(doiId || urlId);
  if (!volume) {
    // Modern but unrecognized volumes are not evidence for the parent event.
    if (title && /^20\d\d\.[\w-]+\./.test(doiId || '')) return {...title,track:'conflict'};
    return title;
  }
  const publisher = /^(?:acl anthology|association for computational linguistics)$/i.test(raw);
  // A DOI pasted onto a different journal, workshop, or meeting does not
  // authorize replacing it, even if the DOI itself looks well formed.
  if ((doiId && urlId && doiId !== urlId) || (doi && urlId && !doiId) ||
      (title && (volume.code !== title.code ||
        (title.track !== 'unspecified' && title.track !== volume.track &&
          !(isMainTrack(title.track) && isMainTrack(volume.track))))) ||
      (raw && !title && !publisher && separateTrack(raw) !== volume.track)) {
    return {...volume, track:'conflict'};
  }
  return volume;
}
