import test from 'node:test';
import assert from 'node:assert/strict';
import {alternateListing,verifiedListing} from '../src/karmoy-listings.js';
import {identifyListing,indexLinks} from '../scripts/verify-karmoy-listings.mjs';
import mappings from '../src/karmoy-listings.json' with {type:'json'};

const verified = new Date('2026-12-02T09:00:00Z');
const link = 'https://altskjer.no/arrangement/117334-babytreff-pa-biblioteket';
const origin = 'https://bibliotek.karmoy.kommune.no';
const source = origin+'/nb/arrangementer/babytreff-pa-biblioteket-02-des_fa9f37cf';
const event = {id:'fa9f37cf-92fe-4b33-a9fe-da59e87090d5',title:'Babytreff på biblioteket',start:'2026-12-02T10:00:00.000Z',
  end:'2026-12-02T11:00:00.000Z',branch:'kopervik',status:'available',url:'/l/karmoy/arrangement/fa9f37cf-92fe-4b33-a9fe-da59e87090d5'};
const listing = {'@type':'Event',url:link,name:event.title,startDate:'2026-12-02T11:00:00+01:00',location:{name:'Kopervik (hovedbiblioteket)'},
  eventStatus:'https://schema.org/EventScheduled',offers:{url:source}};
const mark = entry=>'<script type="application/ld+json">'+JSON.stringify(entry)+'</script>';
const match = (patch={},events=[event])=>identifyListing(mark({...listing,...patch}),link,events,verified);

test('matches one exact official occurrence and Oslo time across offsets; never needs a municipal frontend URL',()=>{
  const row=match();
  assert.equal(row.id,event.id);assert.equal(row.url,link);
  assert.equal(verifiedListing(event,row,verified.getTime()),link);
  assert.equal(identifyListing(mark({'@graph':[listing]}),link,[event],verified)?.url,link);
  assert.equal(verifiedListing({...event,title:'Ny tittel'},row,verified.getTime()),null);
  assert.equal(verifiedListing({...event,status:'cancelled'},row,verified.getTime()),null);
  assert.equal(verifiedListing({...event,id:'fa9f37cf-something-else'},row,verified.getTime()),null);
  assert.equal(alternateListing(undefined),null);
});

test('rejects look-alike titles, neighboring dates and branches, unsafe destinations, ambiguous organizer identities',()=>{
  for(const patch of [{name:'Babytreff'},{startDate:'2026-12-16T11:00:00+01:00'},{startDate:'2026-12-02T11:00:00'},
    {location:{name:'Norheim'}},{eventStatus:'https://schema.org/EventCancelled'},{offers:{url:source.replace('kommune.no','kommune.no.invalid')}},
    {url:link+'?redirect=1'},{offers:{url:origin+'/nb/arrangementer'}},{offers:{url:source.replace('fa9f37cf','ba9f37cf')}}]){
    assert.equal(match(patch),null);
  }
  assert.equal(match({},[event,{...event,id:'fa9f37cf-aaaa-4444-bbbb-0123456789ab'}]),null);
  assert.equal(identifyListing(mark(listing)+mark(listing),link,[event],verified),null);
});

test('reading links survive the event day but expire, and stale verification is suppressed',()=>{
  const row=match(), hour=3_600_000;
  assert.equal(verifiedListing(event,row,Date.parse(event.end)+hour),link);
  assert.equal(verifiedListing(event,row,Date.parse(event.end)+7*24*hour+1),null);
  assert.equal(verifiedListing({...event,end:'2027-05-01T10:00:00Z'},row,verified.getTime()+31*24*hour),null);
  assert.equal(verifiedListing(event,{...row,url:'https://altskjer.no.evil.test/arrangement/12-v'},verified.getTime()),null);
});

test('bounded candidate discovery reads JSON-LD and additional visible region cards, ignoring unrelated URLs',()=>{
  const next='https://altskjer.no/arrangement/10002-babytreff';
  const index = mark({'@type':'ItemList',itemListElement:[{name:event.title,url:link},{name:event.title,url:'https://evil.invalid/arrangement/100-x'}]})+
    '<a href="/arrangement/10002-babytreff"><img alt=""><h3 class="title">Babytreff på biblioteket</h3></a>'+
    '<a href="/karmoy/side-2">Neste</a><a href="/admin">Annen side</a>';
  assert.deepEqual(indexLinks(index,[event]),{candidates:[link,next],pages:['https://altskjer.no/karmoy/side-2']});
});

test('committed links store the full occurrence key and are reachable only through matching event data',()=>{
  for(const [id,row] of Object.entries(mappings)){
    assert.equal(row.id,id);
    assert.equal(verifiedListing(row,row,Date.parse(row.verifiedAt)),row.url);
  }
});
