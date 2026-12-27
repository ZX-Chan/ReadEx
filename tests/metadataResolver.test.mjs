import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createMetadataResolver } = require('../electron/backend/metadataResolver.cjs');
const { createLibraryCommands } = require('../electron/backend/libraryCommands.cjs');

const title = 'Measuring the Effect of Context on Passage Retrieval';
const paper = { id:'p1', title, year:'2024', authors:[{ name: 'River Bell' }], publication:null, doi:null };
const doi = '10.1234/example';
const cr = {
  title: [title], DOI: doi, type:'proceedings-article', author: [{given:'River', family:'Bell'}],
  'container-title':['Example Symposium'], issued: {'date-parts': [[2024]]},
};
const oa = { title, doi, publication_year:2024, cited_by_count:12,
  authorships: [{author: {display_name:'River Bell'}}],
  primary_location: {source: {display_name:'Example Symposium'}},
};
const dc = {
  id:'10.48550/arxiv.2501.00001', attributes:{
    titles:[{title}], creators:[{givenName:'River', familyName:'Bell'}],
    publicationYear:2024, types:{resourceTypeGeneral:'Preprint'}, url:'https://arxiv.org/abs/2501.00001',
  },
};
function mock(routes) {
  const calls = [];
  const resolver = createMetadataResolver({fetch: async (url) => {
    const {hostname, pathname} = new URL(url);
    calls.push(url);
    const data = routes[hostname];
    const result = typeof data === 'function' ? await data(pathname) : data;
    if (result instanceof Response) return result;
    return result ? Response.json(result) : new Response('', {status:404});
  }});
  return { ...resolver, calls };
}
function libraryCommands(resolver, papers = [paper]) {
  const current = {papers:structuredClone(papers), settings:{}};
  const saves = [];
  const store = { load: () => structuredClone(current), save(value) { saves.push(value); Object.assign(current,value); } };
  return {current, saves, commands:createLibraryCommands({store, metadataResolver:resolver})};
}

test('direct identifier lookup never sends local paths or abstracts, and disabling OpenAlex is respected', async () => {
  const r = mock({'api.crossref.org': {message:cr}});
  const result = await r.lookup({...paper, doi, path:'private.pdf', abstractText:'private-notes'}, {openAlexEnabled:false});
  assert.equal(result.doi, doi);
  assert.equal(result.publication, 'Example Symposium');
  assert.equal(r.calls.length, 1);
  assert.ok(!/private|openalex|Measuring/.test(r.calls.join(' ')));
});

test('a partial Crossref record never crashes and a workshop cannot borrow its main venue from OpenAlex locations', async () => {
  const r = mock({
    'api.crossref.org': {message:{items:[{...cr,'container-title':undefined}]}},
    'api.openalex.org': {results:[{...oa, primary_location:{source:{type:'repository',display_name:'Archive'}},
      locations:[{source:{display_name:'Main Conference'}}]}]},
  });
  const result = await r.lookup(paper);
  assert.equal(result.publication, null);
  assert.equal(result.doi, doi);
});

test('the DataCite fallback verifies a preprint from a title; interstitials and 429 responses trigger cooldown', async () => {
  const r = mock({
    'api.datacite.org': {data:[dc]},
    'api.openalex.org': () => new Response('',{status:429}),
    'dblp.org': () => new Response('<html>please wait</html>',{status:202}),
    'api2.openreview.net': { notes: [{content:{title,venue:'Submitted to ICLR 2024'}}] },
  });
  for (let i = 0; i < 2; i++) {
    const result = await r.lookup(paper);
    assert.equal(result.doi,dc.id);
    assert.equal(result.kind,'preprint');
    assert.equal(result.publication,'arXiv');
  }
  for (const host of ['api.openalex.org','dblp.org']) assert.equal(r.calls.filter((url) => url.includes(host)).length,1);
});

test('arXiv quick add can discover an exact published record by title; an unverified comment is never a venue', async () => {
  const xml = '<feed><entry><id>http://arxiv.org/abs/2501.00001v1</id><title>'+title+
    '</title><author><name>River Bell</name></author><published>2024-01-01</published><arxiv:comment>Accepted at ICSE (workshop)</arxiv:comment></entry></feed>';
  const lookup = async (hasPublication) => mock({
    'export.arxiv.org': () => new Response(xml),
    'api.datacite.org':{data:dc},
    'api.crossref.org':{message:{items:hasPublication?[cr]:[]}},
  }).lookup({url:'https://arxiv.org/pdf/2501.00001v2.pdf'});
  assert.equal((await lookup(false)).publication,'arXiv');
  const upgraded = await lookup(true);
  assert.equal(upgraded.doi,doi);
  assert.equal(upgraded.publication,'Example Symposium');
});

test('ambiguous Crossref matches survive mapping and a mismatched ID is never written or deleted', async () => {
  const r = mock({'api.crossref.org': (path) => ({message: path.endsWith('works')
    ? {items:[cr,{...cr,DOI:'10.1234/other'}]} : {...cr, title:['Completely unrelated work']}})});
  const {commands,saves} = libraryCommands(r, [{...paper,doi:'10.1234/wrong'}]);
  const hit = await commands.lookup_literature_metadata({ request:paper });
  assert.equal(hit.reviewReason,'multiple');
  const batch = await commands.library_resolve_venues({});
  assert.deepEqual(batch.reviewPaperIds,['p1']);
  assert.equal(saves.length,0);
});

test('batch refresh includes missing DOIs, preserves simultaneous edits and never resurrects deleted papers', async () => {
  const papers = [paper,{...paper,id:'p2'}].map((p) => ({...p,publication:'Example Symposium'}));
  const {commands,current,saves} = libraryCommands({lookup:async (p) => {
    current.papers[0].userNote = 'Saved while looking up';
    if (p.id === 'p2') current.papers.pop();
    return {doi,publication:'Example Symposium',kind:'published'};
  }},papers);
  const result = await commands.library_resolve_venues({});
  assert.equal(result.checked,2);
  assert.equal(result.doisUpdated,1);
  assert.equal(saves.length,1);
  assert.equal(current.papers.length,1);
  assert.equal(current.papers[0].userNote,'Saved while looking up');
  assert.equal(current.papers[0].doi,doi);
});

test('changed identities are skipped and an explicit empty selection checks nothing', async () => {
  const {commands,current,saves} = libraryCommands({lookup:async () => {
    current.papers[0].title = 'User corrected this';
    return {doi};
  }});
  assert.equal((await commands.library_resolve_venues({request:{paperIds:[]}})).checked,0);
  assert.deepEqual((await commands.library_resolve_venues({})).reviewPaperIds,['p1']);
  assert.equal(saves.length,0);
});

test('citation results require author and DOI consistency, never mutate library even after mismatch', async () => {
  const r = mock({'api.openalex.org': () => oa});
  const {commands,saves} = libraryCommands(r,[{...paper,doi},{...paper,id:'p2',doi:'10.1234/wrong'},
    {...paper,id:'p3',doi,authors:[{name:'Other Author'}]}]);
  assert.deepEqual(await commands.library_fetch_citations({request:{paperIds:[]}}),{});
  assert.equal(r.calls.length,0);
  assert.deepEqual(await commands.library_fetch_citations({}),{p1:{count:12,identity:'doi:'+doi,url:'https://doi.org/'+doi}});
  assert.equal(saves.length,0);
});

test('metadata and reference list share an exact DOI response, force refreshes and malformed records are discarded', async () => {
  let payload = {...cr,reference:[{DOI:'10.1234/cited'}]};
  const r=mock({'api.crossref.org':()=>({message:payload})});
  const hit=await r.lookup({...paper,doi},{openAlexEnabled:false});
  assert.equal(hit.doi,doi);
  assert.deepEqual(await r.references(doi),payload.reference);
  assert.equal(r.calls.length,1);
  payload={...cr,reference:[{DOI:'10.1234/corrected'}]};
  assert.deepEqual(await r.references(doi,true),payload.reference);
  assert.equal(r.calls.length,2);
  await assert.rejects(()=>r.references('10.1234/unrelated'),/Crossref record unavailable/);
});

test('in-flight DOI fetches are shared and queued tasks honor provider cooldowns', async () => {
  let calls=0;
  const r=createMetadataResolver({crossrefIntervalMs:15,fetch:async()=>{
    calls++;
    return new Response(null,{status:429,headers:{'retry-after':'20'}});
  }});
  const results=await Promise.allSettled([r.references(doi),r.references(doi),r.references(doi+'2')]);
  assert.equal(calls,1);
  assert.ok(results.every(item=>item.status==='rejected'));
});

test('the registered ACL volume upgrades a legacy generic source only after matching the paper',async()=>{
  const id='10.18653/v1/2024.acl-long.1';
  const full='Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (Volume 1: Long Papers)';
  const generic='Proceedings of the conference - Association for Computational Linguistics. Meeting';
  const r=mock({
    'api.crossref.org':{message:{...cr,DOI:id,'container-title':[full]}},
    'api.openalex.org':{...oa,doi:id,primary_location:{source:{display_name:generic,type:'conference'}}},
  });
  const {commands,current}=libraryCommands(r,[{...paper,publication:generic,doi:id}]);
  const result=await commands.library_resolve_venues({});
  assert.equal(result.venuesUpdated,1);
  assert.deepEqual(result.reviewPaperIds,[]);
  assert.equal(current.papers[0].publication,full);
  assert.equal((await commands.library_resolve_venues({})).checked,0);
  assert.equal(r.calls.length,2);
  assert.ok(r.calls.every(url=>!url.includes('Measuring')));
});

test('same DOI, different tracks are independent review choices, never merged or written',async()=>{
  const main='2025 IEEE/ACM 47th International Conference on Software Engineering (ICSE)';
  const companion='ACM/IEEE International Conference on Software Engineering: Companion Proceedings (ICSE-Companion)';
  const r=mock({
    'api.crossref.org':{message:{...cr,'container-title':[main]}},
    'api.openalex.org':{...oa,primary_location:{source:{display_name:companion}},abstract_inverted_index:{Other:[0]}},
  });
  const hit=await r.lookup({...paper,doi});
  assert.equal(hit.reviewReason,'sources');
  assert.equal(hit.source,'crossref');
  assert.equal(hit.abstractText,null);
  assert.equal(hit.alternatives[0].source,'openalex');
  assert.equal(hit.alternatives[0].publication,companion);
  const {commands,saves}=libraryCommands(r,[{...paper,doi}]);
  assert.deepEqual((await commands.library_resolve_venues({})).reviewPaperIds,['p1']);
  assert.equal(saves.length,0);
});

test('CHI Extended Abstracts titles agree across providers but remain separate from CHI',async()=>{
  const venue='Extended Abstracts of the CHI Conference on Human Factors in Computing Systems';
  const alt='CHI Conference Extended Abstracts on Human Factors in Computing Systems (CHI EA)';
  const lookup=source=>mock({
    'api.crossref.org':{message:{...cr,'container-title':[venue]}},
    'api.openalex.org':{...oa,primary_location:{source:{display_name:source}}},
  }).lookup({...paper,doi});
  const same=await lookup(alt);
  assert.equal(same.reviewReason,undefined);
  assert.equal(same.publication,venue);
  assert.equal(same.source,'crossref+openalex');
  const main=await lookup('CHI Conference on Human Factors in Computing Systems');
  assert.equal(main.reviewReason,'sources');
});

test('quick lookup validates the ACL paper link and accepts only an exact registry result',async()=>{
  const id='10.18653/v1/2024.acl-short.1';
  const url='https://aclanthology.org/2024.acl-short.1/';
  const good=mock({'api.crossref.org':{message:{...cr,DOI:id,'container-title':['ACL Short Papers']}}});
  assert.equal((await good.lookup({url})).doi,id);
  assert.ok(good.calls.every(address=>decodeURIComponent(address).includes(id)));
  const wrong=mock({'api.crossref.org':{message:cr},'api.openalex.org':oa,'api.datacite.org':{data:dc}});
  assert.equal(await wrong.lookup({url}),null);
  const {commands,saves}=libraryCommands(wrong);
  await assert.rejects(commands.library_quick_add_identifier({request:{input:url}}),/No metadata/);
  assert.equal(saves.length,0);
});

test('quick add reuses only an open PDF for the same DOI and observes the OpenAlex setting',async()=>{
  const urls=[];
  const item={...oa,best_oa_location:{is_oa:true,pdf_url:'https://example.org/open.pdf'}};
  const r=mock({'api.crossref.org':{message:cr},'api.openalex.org':item});
  await r.lookup({doi},{},url=>urls.push(url));
  assert.deepEqual(urls,['https://example.org/open.pdf']);
  assert.equal(r.calls.length,2);
  await r.lookup({doi},{openAlexEnabled:false},url=>urls.push(url));
  await r.lookup({doi:'10.1234/other'},{},url=>urls.push(url));
  assert.equal(urls.length,1);
});

test('PACM venues use the matching series and exact issue, never a generic proceedings title alone',async()=>{
  const container='Proceedings of the ACM on Software Engineering';
  for (const [issue,expected] of [['FSE','Foundations of Software Engineering'],['ISSTA','Software Testing and Analysis'],
    ['FSE-Companion',container],['PLDI',container],['2',container]]) {
    const r=mock({'api.crossref.org':{message:{...cr,type:'journal-article','container-title':[container],issue}}});
    const hit=await r.lookup({...paper,doi,publication:container});
    assert.ok(hit.publication.includes(expected));
    assert.equal(hit.reviewReason,undefined);
    assert.equal(r.calls.length,2);
  }
});
