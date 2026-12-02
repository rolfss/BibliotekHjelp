import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { createEventDetailResponse } from '../src/karmoy-event-detail.js';

const id = 'fa9f37cf-92fe-4b33-a9fe-da59e87090d5';
const entered = Date.parse('2026-12-02T14:00:00Z');
const minute = 60_000;
const event = { id, title:'Prøvearrangement', start:'2026-01-11T11:00:00.000Z', status:'cancelled',
  venue:'Kopervik', booking:{kind:'web',href:'https://tickets.example/program'}, summary:'Første del.',
  practicalInfo:'Oppmøte ved skranken.', infoLinks:[], url:'https://bibliotek.karmoy.kommune.no/nb/arrangementer' };

class EdgeCache {
  entries = new Map();
  async put(key,response) { this.entries.set(key,await response.text()); }
  async match(key) { const value=this.entries.get(key);return value ? new Response(value) : undefined; }
}
const call = (route,eventId=id,method='GET',query='') => route(new Request('https://pilot.example/api/libraries/karmoy/events/'+encodeURIComponent(eventId)+query,{method}),eventId,{});

function setup(load,limit) {
  const cache=new EdgeCache();
  let now=entered;
  const make=()=>createEventDetailResponse({load,limit,clock:()=>now,edgeCache:()=>cache});
  return {route:make(),make,advance:ms=>{now+=ms;},cache};
}

test('GET and HEAD preserve exact past occurrence, cancellation, original URL, and information',async()=>{
  let queries=0;
  const {route,make,cache}=setup(async (_fetcher,key)=>{queries++;assert.equal(key,id);return event;});
  const first=await call(route);
  assert.equal(first.status,200);
  const data=await first.json();assert.deepEqual(data.event,event);
  assert.equal(data.stale,false);assert.equal(data.updatedAt,new Date(entered).toISOString());
  const head=await call(make(),id,'HEAD','?campaign=ignored');
  assert.equal(head.status,200);assert.equal(await head.text(),'');
  assert.equal(queries,1);assert.equal(cache.entries.size,1);
});

test('late source failures serve marked stale data with a hard cutoff; authoritative removal wins',async()=>{
  let mode='online', queries=0;
  const s=setup(async ()=>{
    queries++;
    if(mode==='offline')throw Error('upstream unavailable');
    return mode==='removed'?null:event;
  });
  await call(s.route);
  mode='offline';s.advance(2*minute);
  const previous=await (await call(s.make())).json();
  assert.equal(previous.stale,true);assert.equal(previous.event.status,'cancelled');
  assert.equal(previous.updatedAt,new Date(entered).toISOString());
  s.advance(20_000);
  assert.equal((await (await call(s.make())).json()).stale,true);assert.equal(queries,2);
  s.advance(6*60*minute);
  const unavailable=await call(s.route);
  assert.equal(unavailable.status,503);assert.equal(unavailable.headers.get('retry-after'),'30');
  assert.equal((await unavailable.json()).event,undefined);
  s.advance(minute);mode='online';
  assert.equal((await (await call(s.route)).json()).stale,false);
  s.advance(2*minute);mode='removed';
  assert.equal((await call(s.route)).status,404);
  assert.equal((await call(s.make())).status,404);
});

test('404 requires confirmed absence; expired negative cache and malformed upstream results cannot generate a 404',async()=>{
  let answer=null,count=0;
  const s=setup(async ()=>{count++;return answer;});
  assert.equal((await call(s.route)).status,404);
  s.advance(55_000);assert.equal((await call(s.make())).status,404);assert.equal(count,1);
  s.advance(6_000);answer=undefined;
  assert.equal((await call(s.make())).status,503);assert.equal(count,2);
  s.advance(31_000);answer={...event,id:'other'};
  assert.equal((await call(s.make())).status,503);assert.equal(count,3);
  s.advance(31_000);answer=event;
  assert.equal((await call(s.make())).status,200);
});

test('validation, methods and per-address throttling cannot poison cached results for another visitor',async()=>{
  let count=0,checks=0,block=true;
  const s=setup(async()=>{count++;return event;},async()=>{checks++;if(block)throw new Response('',{status:429,headers:{'Retry-After':'17'}});});
  for(const invalid of ['/','../private','x y','a?b','a'.repeat(129),'é']) assert.equal((await call(s.route,invalid)).status,404);
  const post=await call(s.route,id,'POST');assert.equal(post.status,405);assert.equal(post.headers.get('allow'),'GET, HEAD');
  assert.equal(count,0);assert.equal(checks,0);
  const throttled=await call(s.route);assert.equal(throttled.status,429);assert.equal(throttled.headers.get('retry-after'),'17');
  assert.equal(s.cache.entries.size,0);
  block=false;assert.equal((await call(s.route)).status,200);
  block=true;assert.equal((await call(s.make())).status,200);assert.equal(checks,2);
  s.advance(3*minute);
  assert.equal((await (await call(s.route)).json()).stale,true);assert.equal(count,1);
});

test('concurrent lookups for one uncached occurrence share a single source query',async()=>{
  let queries=0,release,start;
  const started=new Promise(resolve=>{start=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  const s=setup(async()=>{queries++;start();await gate;return event;});
  const responses=[call(s.route)];await started;
  responses.push(...Array.from({length:8},()=>call(s.route)));
  release();
  const codes=await Promise.all(responses.map(async response=>(await response).status));
  assert.deepEqual(codes, Array(9).fill(200));assert.equal(queries,1);
});

test('compiled production detail route loads a CMS document with workerd Fetch and Cache APIs',async()=>{
  const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:
    "import {eventDetailResponse} from './src/karmoy-event-detail.js';export default {fetch(req,env){return eventDetailResponse(req,new URL(req.url).pathname.slice(1),env)}};"},bundle:true,format:'esm',write:false});
  let calls=0;
  const runtime=new Miniflare({modules:true,compatibilityDate:'2025-09-01',script:outputFiles[0].text,
    outboundService: async req=>{
      calls++;assert.equal(new URL(req.url).hostname,'v0tvkqmw.apicdn.sanity.io');
      return Response.json({result:[{_id:id,title:{nb:'Prøvearrangement'},eventStatus:'cancelled',
        eventSchedule:{startsAt:'2026-01-11T11:00:00Z'},library:{name:'Kopervik'}}]});
    }});
  try {
    const response=await runtime.dispatchFetch('https://pilot.example/'+id);
    assert.equal(response.status,200);
    const data=await response.json();assert.equal(data.event.id,id);assert.equal(data.event.title,'Prøvearrangement');
    assert.equal((await runtime.dispatchFetch('https://pilot.example/'+id,{method:'HEAD'})).status,200);
    assert.equal(calls,1);
  } finally { await runtime.dispose(); }
});
