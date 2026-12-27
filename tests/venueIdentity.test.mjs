import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fseVenue, issueVenues, expandsVenue} from '../electron/backend/venueIdentity.mjs';
const require = createRequire(import.meta.url);
const {createMetadataResolver} = require('../electron/backend/metadataResolver.cjs');
const {createLibraryCommands} = require('../electron/backend/libraryCommands.cjs');

test('an old SIGSOFT title, ESEC/FSE and Fast Software Encryption are separate identities', () => {
  assert.equal(fseVenue('Proceedings of the 4th ACM SIGSOFT symposium on Foundations of software engineering').id,52);
  assert.equal(fseVenue('ESEC/FSE 2023').id,52);
  assert.equal(fseVenue('Fast Software Encryption: 22nd International Workshop, FSE 2015').id,1475);
  assert.equal(fseVenue('FSE', {url:'https://dblp.org/db/conf/fse/fse2015.html'}).id,1475);
  assert.equal(fseVenue('FSE', {url:'https://dblp.org/db/conf/sigsoft/'}).id,52);
  assert.equal(fseVenue('FSE', {doi:'10.1145/1234567'}),null);
  assert.equal(fseVenue('FSE', {doi:'10.1007/978-3-662-48116-5_1'}),null);
  assert.equal(fseVenue('FSE', {doi:'10.1007/other'}),null);
  assert.equal(fseVenue('IEEE Transactions on Software Engineering', {doi:'10.1145/1234567'}),null);
  assert.equal(fseVenue('Foundations of Software Engineering Companion'),null);
  assert.equal(fseVenue('Workshop at ACM FSE'),null);
  assert.equal(expandsVenue('FSE', 'ACM Foundations of Software Engineering (FSE)'),true);
  assert.equal(expandsVenue('FSE', 'Unrelated Conference (FSE)'),false);
});

test('normal refresh resolves a legacy FSE against the matching PACMSE issue and writes its full name only once', async () => {
  const title = 'An Evaluation of Program Editing in Student Projects';
  const DOI = '10.1145/1234567';
  const source = {
    title:[title], author:[{given:'Jamie',family:'River'}], DOI, type:'journal-article',
    issued:{'date-parts':[[2025]]}, 'container-title':['Proceedings of the ACM on Software Engineering'],issue:'FSE',
  };
  const current = {settings:{openAlexEnabled:false},papers:[{
    id:'p1', title, publication:'FSE', doi:DOI, year:'2025', authors:[{name:'Jamie River'}], url:'https://doi.org/'+DOI,
  }]};
  const resolver = createMetadataResolver({fetch:async () => Response.json({message:source})});
  const commands = createLibraryCommands({metadataResolver:resolver,
    store:{load:()=>structuredClone(current),save:(updated)=>Object.assign(current,updated)}});
  const first = await commands.library_resolve_venues({});
  assert.equal(first.checked,1);
  assert.equal(first.venuesUpdated,1);
  assert.equal(current.papers[0].publication,issueVenues.FSE);
  assert.equal(current.papers[0].doi,DOI);
  assert.equal((await commands.library_resolve_venues({})).checked,0);
});

test('Crossref event or book titles outrank the short acronym, and a publisher guess is never saved as fact', async () => {
  const title = 'A Sample Paper with Complete Author Metadata';
  const doi = '10.1007/978-3-662-48116-5_1';
  const record = { title:[title], DOI:doi,type:'book-chapter','container-title':['FSE'],event:{name:'Fast Software Encryption'} };
  const metadata = createMetadataResolver({workCacheMs:0,fetch:async (url) => url.includes('/works/') ? Response.json({message:record}) : new Response('', {status:404})});
  const paper = {title,doi,publication:'FSE'};
  const result = await metadata.lookup(paper,{openAlexEnabled:false});
  assert.equal(result.publication,'Fast Software Encryption');
  assert.ok(!result.reviewReason);
  delete record.event;
  assert.equal((await metadata.lookup(paper,{openAlexEnabled:false})).publication,'FSE');
});
