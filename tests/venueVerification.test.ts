import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { issueVenues } from '../electron/backend/venueIdentity.mjs';
import { series } from '../electron/backend/venueHomonyms.mjs';
import { CCF_2026_DATA } from '../src/utils/ccf2026Data.ts';
import { ICORE_2026_DATA } from '../src/utils/icore2026Data.ts';
import { createVenueVerificationStore, verifiedVenues } from '../src/utils/venueVerification.ts';
import { lookupVenueRankings, displayVenueName, formatVenueRanks } from '../src/utils/venueRankings.ts';
import type { MetadataLookupRequest, MetadataLookupResult } from '../src/types/metadata.ts';
const require = createRequire(import.meta.url);
const {createMetadataResolver} = require('../electron/backend/metadataResolver.cjs');

const paper = {title:'A Method for Predicting Source Edits', authors:['Dana Lee'], year:'2025', doi:'10.1145/1234567'};
const primary = {DOI:paper.doi,title:[paper.title],author:[{given:'Dana',family:'Lee'}],
  'container-title':['Proceedings of the ACM on Software Engineering'],issue:'FSE',type:'journal-article',
  issued:{'date-parts':[[2025]]}};
const confirmed: MetadataLookupResult = {...paper, publication:issueVenues.FSE,source:'crossref',kind:'published',
  match:{doi:true,title:'exact',arxiv:false,author:true,year:true},url:null,abstractText:null};

test('a legacy FSE receives its grade only after a direct DOI, exact title, author and issue match',async()=>{
  const calls:string[] = [];
  const resolver = createMetadataResolver({fetch:async(url:string)=>{
    calls.push(url);
    return Response.json({message:primary});
  }});
  const lookup = (req:MetadataLookupRequest)=>resolver.lookup(req);
  const rank = () => lookupVenueRankings('FSE', paper);
  assert.equal(rank().reason,'ambiguous');
  assert.equal(formatVenueRanks(rank()),'');
  const first = verifiedVenues.verify('FSE',paper,lookup);
  assert.equal(rank().reason,'checking');
  assert.equal(verifiedVenues.verify('FSE',paper,lookup),first);
  assert.equal(await first,true);
  assert.equal(rank().basis,'doi');
  const proof = verifiedVenues.read('FSE',paper);
  assert.equal(proof?.authorMatched,true);
  assert.equal(proof?.source,'crossref');
  assert.deepEqual(proof?.registeredVenue,{container:primary['container-title'][0],issue:'FSE'});
  assert.equal(displayVenueName(rank().shortName,'zh-CN'),'FSE · 软件工程');
  assert.equal(formatVenueRanks(rank()),'CCF A · ICORE A*');
  assert.equal(verifiedVenues.verify('FSE',paper,lookup),null);
  assert.deepEqual(calls,['https://api.crossref.org/works/10.1145%2F1234567']);
  assert.equal(lookupVenueRankings('FSE', {...paper, title:'Completely different paper'}).reason,'ambiguous');
  const other = {...paper,doi:'10.1007/978-3-662-48116-5_1'};
  assert.equal(lookupVenueRankings('FSE',other).reason,'ambiguous');
  await verifiedVenues.verify('FSE',other,async()=>({...confirmed,doi:other.doi,publication:'Fast Software Encryption'}));
  const second=lookupVenueRankings('FSE',other);
  assert.equal(displayVenueName(second.shortName,'zh-CN'),'FSE · 密码学');
  assert.equal(formatVenueRanks(second),'CCF B · ICORE B');
  assert.equal(rank().icore?.id,52);
});

test('DOI-only checks reject conflicting records and never fall through to text search',async()=>{
  for (const delta of [
    {DOI:'10.1145/7654321'}, {title:['A Method for Predicting Source Edits II']},
    {author:[]},{author:[{given:'Pat',family:'Watts'}]}, {issue:'ISSTA'}, {issue:'FSE Companion'}, {issue:''},
    {'container-title':['FSE']}, {'container-title':['FSE Workshop']}, {issued:{'date-parts':[[2017]]}},
  ]) {
    const calls:string[]=[];
    const resolver=createMetadataResolver({fetch:async(url:string)=>{
      calls.push(url);return Response.json({message:{...primary,...delta}});
    }});
    const hit=await resolver.lookup({...paper,publication:'FSE',venueByDoiOnly:true},{openAlexEnabled:false});
    assert.equal(hit,null, JSON.stringify(delta));
    assert.deepEqual(calls,['https://api.crossref.org/works/10.1145%2F1234567']);
  }
});

test('display cache survives reopening, expires, separates identities and ignores failed checks', async()=>{
  let stored='';
  const storage={getItem:()=>stored,setItem:(_key:string,value:string)=>{stored=value;}};
  const store=createVenueVerificationStore(storage);
  assert.equal(await store.verify('FSE',paper,async()=>confirmed),true);
  const restored=createVenueVerificationStore(storage);
  assert.equal(restored.read('FSE',paper)?.name,confirmed.publication);
  for (const change of [{year:'2020'},{doi:'10.1145/9999'},{authors:[{name:'Another Author'}]}]){
    assert.equal(restored.read('FSE',{...paper,...change}),null);
  }
  stored=JSON.stringify(JSON.parse(stored).map(([key,entry]:[string,object])=>[key,{...entry,time:1}]));
  const old=createVenueVerificationStore(storage);
  assert.equal(old.read('FSE',paper),null);
  assert.equal(await old.verify('FSE',paper,async()=>{throw new Error('offline')}),false);
  assert.equal(old.verify('FSE',paper,async()=>confirmed),null);
  assert.equal(old.verify('FSE',{...paper,doi:'10.48550/arxiv.2501.12345'},async()=>confirmed),null);
  assert.equal(old.verify('FSE',{...paper,doi:''},async()=>confirmed),null);
  assert.equal(createVenueVerificationStore(storage).read('FSE',paper),null);
});

test('each official conference title maps to its own ID or an explicitly unresolved homonym',()=>{
  const unresolved:string[]=[];
  for (const [id,,title] of ICORE_2026_DATA) {
    const rank=lookupVenueRankings(title);
    if(rank.reason==='ambiguous') unresolved.push(title);
    else assert.equal(rank.icore?.id,id,title);
  }
  assert.deepEqual(unresolved,['Association for Computational Linguistics','Intelligent Data Analysis']);
});

test('venue types distinguish identical publication titles and acronyms in the local directories', () => {
  for (const [tier,,title,kind] of CCF_2026_DATA) {
    const rank = lookupVenueRankings(title, {venueKind:kind === 'c' ? 'conference' : 'journal'});
    assert.deepEqual([rank.ccf?.tier,rank.ccf?.fullName,rank.ccf?.kind], [tier,title,kind], title);
    if (kind === 'j') assert.equal(rank.icore,null,title);
  }
  for (const [id,,title] of ICORE_2026_DATA) {
    assert.equal(lookupVenueRankings(title,{venueKind:'conference'}).icore?.id,id,title);
  }
  for (const locale of ['en-US','zh-CN']) {
    const labels=series.map(row => {
      const name=row.ccfName || row.titles[0];
      const ranks=lookupVenueRankings(name,{venueKind:row.kind});
      assert.equal(ranks.ccf?.fullName ?? null, row.ccfName, name);
      assert.equal(ranks.icore?.id ?? null, row.icoreId, name);
      return displayVenueName(ranks.shortName,locale);
    });
    assert.equal(new Set(labels).size,series.length);
  }
  for (const name of ['FSE','CC','ASE','AAMAS','RE','TCC','SEC','WWW','Intelligent Data Analysis','Computational Visual Media']) {
    assert.equal(lookupVenueRankings(name).reason,'ambiguous',name);
  }
});

test('identical titles use registered type, and the display cache preserves it across restarts', async () => {
  for (const [name,conference,journal] of [
    ['Computational Visual Media','CCF C','CCF B'],
    ['Intelligent Data Analysis','ICORE B','CCF C'],
  ]) {
    for (const [type,expected] of [['proceedings-article',conference],['journal-article',journal]]) {
      let saved='';
      const storage={getItem:()=>saved,setItem:(_key:string,value:string)=>{saved=value;}};
      const store=createVenueVerificationStore(storage);
      const resolver=createMetadataResolver({fetch:async()=>Response.json({message:{
        ...primary,type,'container-title':[name],issue:'1',
      }})});
      assert.equal(await store.verify(name,paper,req=>resolver.lookup(req)),true);
      const proof=createVenueVerificationStore(storage).read(name,paper);
      assert.equal(formatVenueRanks(lookupVenueRankings(name,{venueKind:proof?.kind})),expected);
    }
  }
});
