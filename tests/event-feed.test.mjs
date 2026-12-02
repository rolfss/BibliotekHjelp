import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Miniflare } from 'miniflare';
import { build } from 'esbuild';
import { createEventsRoute } from '../src/karmoy-event-feed.js';

const beginning = Date.parse('2027-01-04T08:00:00Z');
const MINUTE = 60_000;
const request = (method = 'GET') => new Request('https://pilot.example/events', { method });
const iso = millis => new Date(millis).toISOString();

class Bucket {
  row = null;
  version = 0;
  reads = 0;
  async get() {
    this.reads++;
    if (!this.row) return null;
    const data = this.row;
    return { etag: String(this.version), json: async () => JSON.parse(data) };
  }
  async put(_key, value, { onlyIf }) {
    if (onlyIf.etagDoesNotMatch === '*' && this.row) return null;
    if (onlyIf.etagMatches && String(this.version) !== onlyIf.etagMatches) return null;
    this.row = value;
    return { etag: String(++this.version) };
  }
}

function scenario(load, bucket = new Bucket()) {
  let time = beginning;
  const make = () => createEventsRoute({ load, clock: () => time, sleep: () => Promise.resolve() });
  const route = make();
  return {
    request: (method) => route(request(method), { BUCKET: bucket }),
    otherIsolate: () => make()(request(), { BUCKET: bucket }),
    advance: value => { time += value; }
  };
}
const later = { id: 'tba', start: iso(beginning + 7 * 24 * 60 * MINUTE), end: null };
const soon = { id: 'soon', start: iso(beginning - MINUTE), end: iso(beginning + MINUTE) };
const empty = { events: [], hasMore: false };

test('GET and HEAD use one R2 snapshot but apply event expiry on every request', async () => {
  let loads = 0;
  const s = scenario(async (_fetcher, now) => {
    loads++;
    assert.ok(now instanceof Date);
    return { events: [soon,later], hasMore: true, moreUrl: 'https://karmoybibliotekene.no/' };
  });
  const notAllowed = await s.request('POST');
  assert.equal(notAllowed.status,405);
  assert.equal(notAllowed.headers.get('Allow'),'GET, HEAD');
  assert.equal(loads,0);
  const initial = await (await s.request()).json();
  assert.deepEqual(initial.events.map(e=>e.id),['soon','tba']);
  assert.equal(initial.stale,false);
  assert.equal(initial.updatedAt,iso(beginning));
  assert.equal(initial.hasMore,true);
  assert.match(initial.moreUrl,/^https:\/\//);
  assert.ok(initial.branches && initial.sourceUrl);
  s.advance(2*MINUTE);
  assert.deepEqual((await (await s.otherIsolate()).json()).events.map(e=>e.id), ['tba']);
  const head = await s.request('HEAD');
  assert.equal(head.status,200);
  assert.equal(await head.text(),'');
  assert.equal(loads,1);
});

test('authoritative empty replaces old events and survives isolate restart', async () => {
  let loads = 0;
  const s = scenario(async () => ++loads === 1 ? {events:[later],hasMore:false} : empty);
  assert.equal((await (await s.request()).json()).events.length,1);
  s.advance(5*MINUTE);
  const result = await (await s.request()).json();
  assert.deepEqual(result.events,[]);
  assert.equal(result.stale,false);
  assert.deepEqual((await (await s.otherIsolate()).json()).events,[]);
  assert.equal(loads,2);
});

test('outage serves timestamped stale data, backs off across requests, and enforces age cutoff', async () => {
  let loads = 0, offline = false;
  const s = scenario(async () => {
    loads++;
    if (offline) throw new Error('simulated source outage');
    return { events:[soon,later], hasMore:false };
  });
  await s.request();
  offline = true;
  s.advance(5*MINUTE);
  const degraded = await (await s.request()).json();
  assert.equal(degraded.stale,true);
  assert.equal(degraded.updatedAt,iso(beginning));
  assert.deepEqual(degraded.events.map(e=>e.id),['tba']);
  s.advance(30_000);
  assert.equal((await (await s.otherIsolate()).json()).stale,true);
  assert.equal(loads,2);
  s.advance(24*60*MINUTE);
  const unavailable = await s.request();
  assert.equal(unavailable.status,503);
  assert.equal(unavailable.headers.get('Retry-After'),'60');
  assert.equal((await unavailable.json()).events,undefined);
  const head = await s.request('HEAD');
  assert.equal(head.status,503);
  assert.equal(await head.text(),'');
  assert.equal(loads,3);
  offline = false;
  s.advance(MINUTE);
  assert.equal((await (await s.otherIsolate()).json()).stale,false);
});

test('cold failure never looks like an empty calendar and retries after backoff', async () => {
  let loads = 0;
  const s=scenario(async () => { if (++loads===1) throw Error('offline'); return empty; });
  const cold=await s.request();
  assert.equal(cold.status,503);
  const problem=await cold.json();
  assert.ok(problem.error && problem.sourceUrl);
  assert.equal(Object.hasOwn(problem,'events'),false);
  assert.equal((await s.otherIsolate()).status,503);
  assert.equal(loads,1);
  s.advance(MINUTE);
  const recovered=await s.otherIsolate();
  assert.equal(recovered.status,200);
  assert.deepEqual((await recovered.json()).events,[]);
});

test('parallel isolates coordinate leases through actual R2 conditional writes', async () => {
  const runtime = new Miniflare({modules:true, script:'export default {fetch(){return new Response()}}', r2Buckets:['BUCKET'], compatibilityDate:'2025-09-01'});
  try {
    const bucket=await runtime.getR2Bucket('BUCKET');
    let current = beginning, loads=0, started, release;
    const claimed = new Promise(resolve => {started=resolve});
    const finished = new Promise(resolve => {release=resolve});
    const load = async () => {
      const call = ++loads;
      if (call===2) {started();await finished;}
      return call===1 ? {events:[later],hasMore:false} : empty;
    };
    const make = () => {
      const fn=createEventsRoute({load,clock:()=>current});
      return () => fn(request(),{BUCKET:bucket});
    };
    assert.equal((await make()()).status,200);
    current+=6*MINUTE;
    const producer=make()();
    await claimed;
    const followers=await Promise.all(Array.from({length:5},()=>make()()));
    for (const result of followers) assert.equal((await result.json()).stale,true);
    release();
    assert.deepEqual((await (await producer).json()).events,[]);
    assert.deepEqual((await (await make()()).json()).events,[]);
    assert.equal(loads,2);
  } finally {await runtime.dispose();}
});

test('a superseded refresh cannot overwrite a newer authoritative result', async () => {
  const bucket = new Bucket();
  let now = beginning, release, claimed;
  const started = new Promise(resolve => { claimed=resolve; });
  const firstMayFinish = new Promise(resolve => { release=resolve; });
  const old = createEventsRoute({ clock:()=>now, load:async () => {
    claimed();
    await firstMayFinish;
    return { events:[later], hasMore:false };
  }});
  const newer = createEventsRoute({ clock:()=>now, load:async () => empty });
  const oldRequest = old(request(),{ BUCKET:bucket });
  await started;
  // Simulate a suspended worker outliving its 25-second R2 lease.
  now += MINUTE;
  assert.deepEqual((await (await newer(request(),{BUCKET:bucket})).json()).events,[]);
  release();
  assert.deepEqual((await (await oldRequest).json()).events,[]);
  const persisted = JSON.parse(bucket.row);
  assert.equal(persisted.snapshot.savedAt,now);
  assert.deepEqual(persisted.snapshot.events,[]);
});

test('production adapter and route ingest the official API response inside workerd', async () => {
  const bundle = await build({
    stdin: { contents: "import {eventsRoute} from './src/karmoy-event-feed.js'; export default {fetch:eventsRoute};", resolveDir: process.cwd() },
    format:'esm', bundle:true, write:false
  });
  let calls=0;
  const runtime = new Miniflare({
    modules:true, script:bundle.outputFiles[0].text, r2Buckets:['BUCKET'], compatibilityDate:'2025-09-01',
    outboundService: async request => {
      calls++;
      const url = new URL(request.url);
      assert.equal(url.hostname,'v0tvkqmw.apicdn.sanity.io');
      assert.equal(url.searchParams.get('perspective'),'published');
      return Response.json({result:[{
        _id:'385b14b0-abd5-4f8a-bdae-d900f5f1650e',title:'Testarrangement',eventSchedule:{startsAt:'2099-08-20T15:00:00Z'},
        library:{name:'Norheim bibliotek'}
      }]});
    }
  });
  try {
    const response = await runtime.dispatchFetch('https://pilot.example/api/libraries/karmoy/events');
    assert.equal(response.status,200);
    const calendar = await response.json();
    assert.equal(calendar.events[0].title,'Testarrangement');
    assert.equal(calendar.events[0].branch,'norheim');
    assert.equal(calendar.stale,false);
    assert.equal(calendar.hasMore,false);
    assert.equal((await runtime.dispatchFetch('https://pilot.example/api/libraries/karmoy/events',{method:'HEAD'})).status,200);
    assert.equal(calls,1);
  } finally { await runtime.dispose(); }
});
