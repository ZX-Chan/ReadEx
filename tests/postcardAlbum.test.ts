import test from 'node:test';
import assert from 'node:assert/strict';
import { albumMatches, cardRecord, postcardCopy, readPostcard, shuffledCard } from '../src/features/appearance/postcardAlbum.ts';

const source = {title:'搜索证据', year:'2026', creators:'José Lee', page:7, excerpt:'The old sentence'};
const draft = {workspaceId:'native-library:33', scene:'whale' as const, night:true,
  excerpt:'The new sentence.', note:'第一张\n想起一个问题', source};

test('a saved postcard contains only the visible excerpt, citation, personal note and navigation data', () => {
  const card = cardRecord({...draft, source:{...source, title:'D:\\Personal\\shelf\\One.pdf'}});
  assert.ok(card.edited);
  assert.equal(card.title, 'One');
  assert.equal(card.note, draft.note);
  assert.doesNotMatch(JSON.stringify(card), /Personal|shelf|old sentence/);
  assert.deepEqual(readPostcard(JSON.parse(JSON.stringify(card))),card);
  const changed = cardRecord({...draft,source:card,note:'A better note'}, card);
  assert.equal(changed.id,card.id);
  assert.equal(changed.createdAt,card.createdAt);
  assert.ok(changed.updatedAt > card.updatedAt);
  assert.ok(changed.edited);
  const reverted = cardRecord({...draft,excerpt:source.excerpt},card);
  assert.equal(reverted.edited,false);
  const copy = postcardCopy(changed,false);
  assert.match(copy, /Edited/);
  assert.match(copy, /One/);
  assert.match(copy, /p\.7/);
  assert.doesNotMatch(copy,/A better note|native-library|Personal|shelf/);
  assert.match(postcardCopy(changed,true), /摘录有改动/);
});

test('album validation refuses incomplete, overlong, incompatible and malformed entries', () => {
  const card = cardRecord({...draft, excerpt:' The  old  sentence  '});
  assert.equal(card.edited,false);
  for (const delta of [{note:1},{note:'a'.repeat(141)},{excerpt:'🐋'.repeat(481)},{excerpt:' '},{page:0},
    {page:3.5},{night:'false'},{scene:'classic'},{id:''},{workspaceId:''},{updatedAt:NaN},{year:null}]) {
    assert.equal(readPostcard({...card,...delta}),null);
  }
  assert.equal(readPostcard(null), null);
  assert.deepEqual(readPostcard({...card,path:'secret',extra:{message:'private'}}), card);
  assert.doesNotMatch(postcardCopy(card,true), /摘录有改动|想起/);
});

test('card album matches multilingual text, pen notes, artwork or exact page labels', () => {
  const card=cardRecord(draft);
  for (const word of ['搜索','jose','new SENTENCE','想起','海底','Whale','2026','p.7','第 7 页']) {
    assert.equal(albumMatches(card,word),true,word);
  }
  for (const word of ['native-library:33','the old sentence','p.70','8','cloud']) assert.equal(albumMatches(card,word),false,word);
  assert.equal(albumMatches({...card,page:72},'p.7'),false);
  assert.equal(albumMatches(card,' '),true);
});

test('drawing a postcard avoids picking the same card again when possible', () => {
  const a=cardRecord(draft), b=cardRecord(draft);
  assert.equal(shuffledCard([]),undefined);
  assert.equal(shuffledCard([a],a.id),a);
  assert.equal(shuffledCard([a,b],b.id),a);
});
