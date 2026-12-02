// Cache only normalized, public CMS data. An inaccessible source and a verified
// missing event have separate records so a network failure never becomes a 404.
import { loadEventDetail, sourceUrl } from './karmoy-events.js';
import { rateLimit } from './auth.js';

const MINUTE = 60_000;
const FRESH_FOR = 2 * MINUTE;
const KEEP_FOR = 6 * 60 * MINUTE;
const MISSING_FOR = MINUTE;
const RETRY_AFTER = 30_000;
const ID = /^[a-z0-9_][a-z0-9._-]{0,127}$/i;

function hasSnapshot(record, now) {
  return Boolean(record?.event && Number.isFinite(record.confirmed) &&
    record.confirmed <= now && now - record.confirmed < KEEP_FOR);
}

function current(record, now) {
  if (!record || record.attempted > now) return false;
  const limit = { found: FRESH_FOR, missing: MISSING_FOR, down: RETRY_AFTER }[record.state];
  return Number.isFinite(limit) && now - record.attempted < limit;
}

function reply(method, status, body, extra = {}) {
  const headers = { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff', ...extra };
  return new Response(method === 'HEAD' ? null : JSON.stringify(body), { status, headers });
}

function missing(method) {
  return reply(method, 404, {error:'Vi fant ikke dette arrangementet hos Karmøy folkebibliotek.', sourceUrl});
}

function unavailable(method, retrySeconds) {
  return reply(method, 503, {error:'Vi får ikke hentet arrangementet akkurat nå. Prøv igjen litt senere.', sourceUrl},
    {'Retry-After':String(Math.max(1, Math.ceil(retrySeconds)))});
}

function render(method, record, now) {
  if (record.state === 'missing' && current(record, now)) return missing(method);
  if (hasSnapshot(record, now)) {
    return reply(method, 200, {event:record.event, sourceUrl, updatedAt:new Date(record.confirmed).toISOString(),
      stale:record.state === 'down' || !current(record, now)});
  }
  return unavailable(method, (record.attempted + RETRY_AFTER - now) / 1000);
}

async function limitMiss(request, env) {
  if (env.DB) await rateLimit(request, env, 'karmoy-event-detail-miss', 45, 60);
}

// Adapter, clock and edge cache can be supplied by tests without an external account.
export function createEventDetailResponse({
  load = loadEventDetail, fetcher = fetch, clock = Date.now,
  edgeCache = () => globalThis.caches?.default, limit = limitMiss
} = {}) {
  const recent = new Map();
  const pending = new Map();

  function remember(key, record) {
    recent.delete(key);
    recent.set(key, record);
    if (recent.size > 128) recent.delete(recent.keys().next().value);
  }

  async function cached(key, cache, id) {
    const previous = recent.get(key);
    if (!cache || current(previous, clock())) return previous;
    try {
      const shared = await (await cache.match(key))?.json();
      if (shared && ['found','missing','down'].includes(shared.state) &&
          Number.isFinite(shared.attempted) && shared.attempted <= clock() &&
          (!shared.event || shared.event.id === id) && (!previous || shared.attempted >= previous.attempted)) {
        remember(key, shared);
        return shared;
      }
    } catch { /* A missing or evicted edge entry can be fetched from the CMS. */ }
    return previous;
  }

  async function refresh(key, cache, eventId, previous) {
    let record;
    try {
      const deadline = AbortSignal.timeout(9000);
      const read = (input, init = {}) => {
        const existing = init.signal || (input instanceof Request ? input.signal : null);
        return fetcher(input, {...init, signal:existing ? AbortSignal.any([existing, deadline]) : deadline});
      };
      const event = await load(read, eventId);
      if (event !== null && (!event?.title || event.id !== eventId)) throw Error('Invalid event detail');
      const now = clock();
      record = {state:event === null ? 'missing' : 'found', event, confirmed:now, attempted:now};
    } catch {
      const now = clock();
      record = {state:'down', event:hasSnapshot(previous, now) ? previous.event : null,
        confirmed:previous?.confirmed ?? null, attempted:now};
    }
    remember(key, record);
    if (cache) {
      const remaining = record.event ? record.confirmed + KEEP_FOR - clock() :
        record.state === 'missing' ? MISSING_FOR : RETRY_AFTER;
      try {
        await cache.put(key, Response.json(record, {headers:{
          'Cache-Control':'public, max-age=' + Math.max(1, Math.ceil(remaining / 1000))
        }}));
      } catch { /* The bounded memory cache also works when the edge cache is unavailable. */ }
    }
    return record;
  }

  return async function eventDetailResponse(request, eventId, env = {}) {
    const method = request.method;
    if (method !== 'GET' && method !== 'HEAD') {
      return reply(method, 405, {error:'Bruk GET eller HEAD for å hente arrangementet.'}, {Allow:'GET, HEAD'});
    }
    if (typeof eventId !== 'string' || !ID.test(eventId)) return missing(method);

    // Drop query strings, cookies, authorization and visitor-specific headers from cache keys.
    const key = new URL('/.calendar-cache/v2/karmoy/' + eventId, request.url).href;
    const cache = edgeCache();
    const previous = await cached(key, cache, eventId);
    if (current(previous, clock())) return render(method, previous, clock());
    try {
      await limit(request, env);
    } catch (error) {
      if (hasSnapshot(previous, clock())) return render(method, previous, clock());
      if (error instanceof Response && error.status === 429) {
        return reply(method, 429, {error:'Mange oppslag på kort tid. Vent litt og prøv igjen.', sourceUrl},
          {'Retry-After':error.headers.get('Retry-After') || '60'});
      }
      return unavailable(method, RETRY_AFTER / 1000);
    }

    let work = pending.get(key);
    if (!work) {
      if (pending.size >= 64) return hasSnapshot(previous, clock())
        ? render(method, previous, clock()) : unavailable(method, RETRY_AFTER / 1000);
      const newest = recent.get(key);
      if (current(newest, clock())) return render(method, newest, clock());
      work = refresh(key, cache, eventId, previous).finally(() => pending.delete(key));
      pending.set(key, work);
    }
    return render(method, await work, clock());
  };
}

export const eventDetailResponse = createEventDetailResponse();
