import { proceedings, sameProceedings, isGenericAcl, separateTrack } from './proceedings.mjs';
import { sameVenueSeries, venueSeries } from './venueHomonyms.mjs';

// Pure venue identity shared by the Electron resolver and the renderer.
// Keep identifiers and full titles until after directory lookup. Presentation
// abbreviations must never be used as the identity of a meeting.
const fseSoftware = 'ACM International Conference on the Foundations of Software Engineering (FSE)';
const fseEncryption = 'Fast Software Encryption (FSE)';

export const issueVenues = Object.freeze({
  FSE: fseSoftware,
  ISSTA: 'International Symposium on Software Testing and Analysis (ISSTA)',
  PLDI: 'ACM SIGPLAN Conference on Programming Language Design and Implementation (PLDI)',
  POPL: 'ACM SIGPLAN-SIGACT Symposium on Principles of Programming Languages (POPL)',
  ICFP: 'ACM SIGPLAN International Conference on Functional Programming (ICFP)',
  OOPSLA: 'Conference on Object-Oriented Programming Systems, Languages, and Applications (OOPSLA)',
  SIGMOD: 'ACM SIGMOD International Conference on Management of Data (SIGMOD)',
  PODS: 'ACM SIGMOD-SIGACT-SIGAI Symposium on Principles of Database Systems (PODS)',
  CSCW: 'ACM Conference on Computer-Supported Cooperative Work and Social Computing (CSCW)',
});

// A proceedings journal is not the conference with the closest word
// overlap. Only an issue belonging to this particular series qualifies.
const issueSeries = [
  [/^(?:proceedings of the acm on software engineering|proc\. acm softw\. eng\.?|pacm\s*se)$/i, ['FSE','ISSTA']],
  [/^(?:proceedings of the acm on programming languages|proc\. acm program\. lang\.?|pacm\s*pl)$/i, ['POPL','PLDI','ICFP','OOPSLA']],
  [/^(?:proceedings of the acm on management of data|pacmmod)$/i, ['SIGMOD','PODS']],
  [/^(?:proceedings of the acm on networking|pacmnet)$/i, ['CONEXT']],
  [/^(?:proceedings of the acm on human-computer interaction|pacmhci)$/i, ['CSCW','UIST','EICS','GROUP','ISS','DIS','CHI PLAY']],
];

export function issueCodes(value) {
  const title = String(value || '').trim();
  if (!/^p/i.test(title)) return null;
  return issueSeries.find(([pattern]) => pattern.test(title))?.[1] || null;
}

export function issueVenue(container, issue) {
  const code = String(issue || '').trim().toUpperCase().replace(/\d+$/, '');
  return issueCodes(container)?.includes(code) ? issueVenues[code] || code : null;
}

export function bareVenue(value) {
  return String(value || '').replace(/\b(?:19|20)\d{2}\b|['’]\d{2}\b/g, ' ').trim().toUpperCase();
}

export function needsFullVenue(value) {
  const bare = bareVenue(value);
  return Boolean(issueCodes(value)) || /^(?:ISSTA|OOPSLA|POPL|PLDI|ICFP|SIGMOD|PODS|CSCW)$/.test(bare) ||
    (bare.length < 10 || /^(?:intelligent data analysis|computational visual media)$/i.test(bare)) &&
    venueSeries(value) === null;
}

export function fseVenue(value, evidence = {}) {
  const text = String(value || '').trim();
  if (!/\b(?:fse|foundations? of software engineering|fast software encryption)\b/i.test(text)) return null;
  if (/\b(?:companion|posters?|demos?|demonstrations?|student research|doctoral|short papers?|industry|industry track|tool demonstrations?|extended abstracts?)\b/i.test(text)) return null;
  const track = separateTrack(text);
  // The historical name of Fast Software Encryption was itself a workshop.
  if (track && !(track === 'workshop' &&
      /\b(?:workshop on fast software encryption|fast software encryption:\s*\d+(?:st|nd|rd|th) international workshop,?\s*fse)\b/i.test(text))) return null;
  const software = /\bfoundations? of software engineering\b|\besec\s*[-/]\s*fse\b|\b(?:acm|sigsoft)\s+fse\b/i.test(text);
  const encryption = /\bfast software encryption\b|\biacr\s+fse\b/i.test(text);
  if (software && encryption) return null;
  if (software && !/\bworkshops?\b/i.test(text)) return {name: fseSoftware, id: 52, basis: 'title'};
  if (encryption && !/\b(?:co[- ]located|satellite|associated workshops?)\b/i.test(text)) {
    return {name: fseEncryption, id: 1475, basis: 'title'};
  }
  if (bareVenue(text) !== 'FSE') return null;
  // A DBLP series identifies a conference. Publisher prefixes alone never do.
  const url = String(evidence.url || '');
  const dblp = url.match(/^https?:\/\/(?:www\.)?dblp\.org\/(?:rec|db)\/conf\/(sigsoft|fse)(?:\/|$)/i);
  if (dblp) return dblp[1].toLowerCase() === 'sigsoft'
    ? {name: fseSoftware, id: 52, basis: 'series'}
    : {name: fseEncryption, id: 1475, basis: 'series'};
  return null;
}

// A full source name is allowed to replace a legacy abbreviation only when
// it explicitly describes the same series. Different tracks stay separate.
export function confirmsVenue(short, full, kind) {
  if (!full || !needsFullVenue(short)) return false;
  if (bareVenue(short) === 'FSE') return fseVenue(full)?.basis === 'title';
  return sameVenueSeries(short, full, kind) || (venueSeries(short) !== null && expandsVenue(short, full));
}

export function expandsVenue(short, full) {
  if (!short || !full || bareVenue(short) === bareVenue(full)) return false;
  const allowed = issueCodes(short);
  if (allowed) return allowed.some(code => (issueVenues[code] || code).toLowerCase() === full.toLowerCase());
  const before = proceedings(short);
  if (before) {
    const after = proceedings(full);
    if (!sameProceedings(before, after)) return false;
    // Only expand to a more precise registered volume. A generic source
    // must never replace a long/short/Findings volume already on file.
    return (before.track === 'unspecified' && after.track !== 'unspecified') ||
      (isGenericAcl(short) && !isGenericAcl(full) && /annual meeting/i.test(full));
  }
  if (!needsFullVenue(short)) return false;
  const abbr = bareVenue(short);
  if (abbr === 'FSE') return fseVenue(full)?.basis === 'title';
  if (separateTrack(full)) return false;
  if (sameVenueSeries(short, full)) return true;
  return issueVenues[abbr]?.toLowerCase() === full.toLowerCase() ||
    new RegExp('\\(' + abbr + '\\s*(?:\\d{4})?\\)', 'i').test(full);
}
