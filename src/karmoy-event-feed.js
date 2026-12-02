// The entire cached snapshot and its refresh lease are committed under one R2 ETag.
// A slow refresh cannot overwrite the output of a later lease holder.
import { branches, isUpcoming, loadCalendar, sourceUrl } from './karmoy-events.js';

const KEY = 'feeds/karmoy/calendar-v1.json';
const MINUTE = 60_000;
const FRESH = 5 * MINUTE;
const MAX_AGE = 24 * 60 * MINUTE;
const BACKOFF = MINUTE;
const NETWORK_TIMEOUT = 12_000;
const LEASE = 25_000;
const wait = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function usable(snapshot, now, maxAge) {
  return snapshot && Number.isFinite(snapshot.savedAt) && Array.isArray(snapshot.events) &&
    snapshot.savedAt <= now && now - snapshot.savedAt < maxAge;
}

async function read(bucket) {
  const obj = await bucket.get(KEY);
  if (!obj) return { etag: null, snapshot: null };
  let data;
  try { data = await obj.json(); } catch { data = {}; }
  return {
    etag: obj.etag, snapshot: data?.snapshot || null,
    leaseUntil: Number(data?.leaseUntil) || 0, retryAt: Number(data?.retryAt) || 0
  };
}

async function commit(bucket, previousEtag, data) {
  const written = await bucket.put(KEY, JSON.stringify(data), {
    onlyIf: previousEtag ? { etagMatches: previousEtag } : { etagDoesNotMatch: '*' },
    httpMetadata: { contentType: 'application/json' }
  });
  return written?.etag || null;
}

function payload(record, now) {
  if (!usable(record?.snapshot, now, MAX_AGE)) return null;
  const { events, savedAt, hasMore, moreUrl } = record.snapshot;
  const current = new Date(now);
  return {
    events: events.filter(event => isUpcoming(event, current)), branches, sourceUrl,
    updatedAt: new Date(savedAt).toISOString(),
    stale: !usable(record.snapshot, now, FRESH), hasMore,
    ...(moreUrl ? { moreUrl } : {})
  };
}

function response(method, record, now) {
  const data = payload(record, now);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    // Each response rechecks the time against the end of every event.
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  };
  if (!data) headers['Retry-After'] = String(Math.max(1, Math.ceil(((record?.retryAt || record?.leaseUntil || now + BACKOFF) - now) / 1000)));
  const body = data || {
    error: 'Vi får ikke hentet arrangementene akkurat nå. Prøv igjen litt senere eller åpne bibliotekets kalender.',
    sourceUrl, branches
  };
  return new Response(method === 'HEAD' ? null : JSON.stringify(body), { status: data ? 200 : 503, headers });
}

async function loadWithDeadline(load, clock) {
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), NETWORK_TIMEOUT);
  const fetcher = (input, init = {}) => {
    const previous = init.signal || (input instanceof Request ? input.signal : null);
    const signal = previous ? AbortSignal.any([previous, deadline.signal]) : deadline.signal;
    return fetch(input, { ...init, signal });
  };
  try { return await load(fetcher, new Date(clock())); }
  finally { clearTimeout(timer); }
}

export function createEventsRoute({ load = loadCalendar, clock = Date.now, sleep = wait } = {}) {
  const records = new WeakMap();

  async function follower(bucket, memory, waited) {
    // A cold first visitor waits briefly for the worker already fetching the feed.
    // Other visitors can immediately use the last verified list.
    const record = await read(bucket);
    if (usable(record.snapshot, clock(), MAX_AGE) || record.retryAt > clock() || !record.leaseUntil || waited) return record;
    for (const delay of [180, 350, 600, 900]) {
      await sleep(delay);
      const latest = await read(bucket);
      if (!latest.leaseUntil || usable(latest.snapshot, clock(), MAX_AGE)) return latest;
    }
    return record.snapshot ? record : { ...record, snapshot: memory?.snapshot };
  }

  async function refresh(bucket, memory) {
    const now = clock();
    const current = await read(bucket);
    if (usable(current.snapshot, now, FRESH) || current.retryAt > now) return current;
    if (current.leaseUntil > now) {
      if (usable(current.snapshot, now, MAX_AGE)) return current;
      return follower(bucket, memory, false);
    }
    const snapshot = usable(current.snapshot, now, MAX_AGE) ? current.snapshot : null;
    const claim = { snapshot, leaseUntil: now + LEASE, leaseId: crypto.randomUUID() };
    const leaseTag = await commit(bucket, current.etag, claim);
    if (!leaseTag) return follower(bucket, memory, false);
    // Publish the claim locally so concurrent visitors with a cached list do no I/O.
    records.set(bucket, claim);
    let result;
    try {
      const data = await loadWithDeadline(load, clock);
      if (!Array.isArray(data?.events) || typeof data.hasMore !== 'boolean') throw new Error('Invalid calendar response');
      result = { snapshot: { savedAt: clock(), events: data.events, hasMore: data.hasMore, ...(data.moreUrl ? { moreUrl: data.moreUrl } : {}) } };
    } catch {
      result = { snapshot, retryAt: clock() + BACKOFF };
    }
    try {
      if (!await commit(bucket, leaseTag, result)) return follower(bucket, memory, true);
    } catch {
      // The request owned the lease and already fetched the source. Keep the
      // successful result or failure backoff locally if final persistence fails.
    }
    return result;
  }

  return async function eventsRoute(request, env) {
    const method = request.method;
    if (method !== 'GET' && method !== 'HEAD') {
      return Response.json({ error: 'Bruk GET eller HEAD for å hente kalenderen.' }, {
        status: 405, headers: { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' }
      });
    }
    const bucket = env.BUCKET;
    if (!bucket) return response(method, null, clock());
    const memory = records.get(bucket);
    const now = clock();
    if (usable(memory?.snapshot, now, FRESH) || memory?.retryAt > now ||
        (memory?.leaseUntil > now && usable(memory.snapshot, now, MAX_AGE))) {
      return response(method, memory, now);
    }
    let latest;
    try { latest = await refresh(bucket, memory); }
    catch {
      // Do not trigger parallel upstream requests when the shared lease service is down.
      latest = { snapshot: memory?.snapshot, retryAt: clock() + BACKOFF };
    }
    records.set(bucket, latest);
    return response(method, latest, clock());
  };
}

export const eventsRoute = createEventsRoute();
