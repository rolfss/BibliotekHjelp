// Optional, bounded link check, never invoked by the hosted Worker.
// Run `node scripts/verify-karmoy-listings.mjs` to inspect or append `--write`
// to atomically replace the saved mappings. No third-party calendar data is imported.
import {pathToFileURL} from 'node:url';
import {readFile, writeFile, rename, rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {loadCalendar} from '../src/karmoy-events.js';
import {isListingUrl,sameTitle,sameStart,verifiedListing} from '../src/karmoy-listings.js';

const origin = 'https://altskjer.no';
const firstPage = origin + '/karmoy';
const official = 'https://bibliotek.karmoy.kommune.no';
const mapping = new URL('../src/karmoy-listings.json',import.meta.url);
const MAX_INDEX = 4, MAX_CANDIDATES = 36, MAX_BYTES = 1_000_000;

function jsonLd(html) {
  const result = [];
  for (const match of html.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    try {
      const root = JSON.parse(match[1]);
      for (const entry of Array.isArray(root) ? root : [root]) {
        if (entry && typeof entry === 'object') result.push(entry,...(Array.isArray(entry['@graph']) ? entry['@graph'] : []));
      }
    } catch { /* A malformed block cannot verify a candidate. */ }
  }
  return result;
}
function slug(name) {
  return String(name || '').toLowerCase().normalize('NFD').replace(/\p{Mark}/gu,'').replaceAll('æ','ae').replaceAll('ø','o').replace(/[^a-z0-9]+/g,' ').trim();
}
function branch(name) {
  const normalized = slug(name);
  if (/\bskudenes(?:havn)?\b/.test(normalized)) return 'skudeneshavn';
  if (/\bakrehamn\b|\bakra\b/.test(normalized)) return 'akrehamn';
  return normalized.match(/\b(kopervik|norheim)\b/)?.[1];
}

export function indexLinks(html, events) {
  const names = events.map(e=>slug(e.title)).filter(Boolean);
  const candidates = new Set();
  function candidate(url,name) {
    if (!isListingUrl(url)) return;
    const title=slug(name);
    // Shorter card titles may be inspected. Detail matching stays exact.
    if (title && names.some(name=>name === title || (title.length >= 8 && name.startsWith(title+' ')))) candidates.add(url);
  }
  for (const list of jsonLd(html)) {
    for (const item of Array.isArray(list.itemListElement) ? list.itemListElement : []) candidate(item?.url,item?.name);
  }
  // The index's JSON-LD stops at 30 items; the visible cards include the rest.
  for (const match of html.matchAll(/<a\b[^>]*\bhref=["'](\/arrangement\/[^"'<>]+)["'][^>]*>([\s\S]*?)<\/a\s*>/gi)) {
    const heading=match[2].match(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]\s*>/i);
    if (!heading) continue;
    const name=heading[1].replace(/<[^>]+>/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"');
    candidate(origin+match[1],name);
  }
  const pagination = [...html.matchAll(/\bhref=["'](\/karmoy\/side-([2-9]|[1-9]\d))["']/g)]
    .map(([,path])=>origin+path);
  return {candidates:[...candidates],pages:[...new Set(pagination)]};
}

function sourcePrefix(raw) {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw);
    if (url.origin !== official || url.username || url.password || url.hash || url.search) return null;
    return url.pathname.match(/^\/nb\/arrangementer\/[a-z0-9-]+_([a-f0-9]{8})$/i)?.[1]?.toLowerCase() || null;
  } catch { return null; }
}

export function identifyListing(html, url, events, now) {
  if (!isListingUrl(url)) return null;
  const entries = jsonLd(html).filter(item=>item['@type']==='Event' && item.url===url);
  if (entries.length !== 1) return null;
  const entry = entries[0];
  const offers = Array.isArray(entry.offers) ? entry.offers : [entry.offers];
  const prefixes = new Set(offers.map(offer=>sourcePrefix(offer?.url)).filter(Boolean));
  if (prefixes.size !== 1) return null;
  const [prefix] = prefixes;
  const matches = events.filter(event=>event.id?.toLowerCase().startsWith(prefix));
  if (matches.length !== 1) return null;
  const [event] = matches;
  if (!sameTitle(event.title,entry.name) || !sameStart(event.start,entry.startDate)) return null;
  const linkedBranch = branch(entry.location?.name);
  const allowed = event.branchIds?.length ? event.branchIds : [event.branch].filter(Boolean);
  if (linkedBranch && allowed.length && !allowed.includes(linkedBranch)) return null;
  if (Boolean(entry.eventStatus?.endsWith('/EventCancelled')) !== (event.status === 'cancelled')) return null;
  return {id:event.id,title:event.title,start:event.start,status:event.status,url,verifiedAt:now.toISOString()};
}

async function boundedRead(url, format, signal) {
  const address = new URL(url);
  const source = address.origin === 'https://v0tvkqmw.apicdn.sanity.io' && /^\/v[\d-]+\/data\/query\/production$/.test(address.pathname);
  const index = address.origin === origin && /^\/karmoy(?:\/side-\d{1,2})?$/.test(address.pathname);
  if (!source && !index && !isListingUrl(url)) throw Error('Uventet nettsted eller adresse.');
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(14_000)]);
  const response = await fetch(url, {redirect:'manual',signal:timeout,headers:{Accept:format}});
  if (!response.ok || !response.headers.get('content-type')?.toLowerCase().startsWith(format)) throw Error('Ugyldig svar '+response.status+' fra '+address.pathname);
  const reader = response.body.getReader(), decoder = new TextDecoder();
  const bytes = source ? 4_200_000 : MAX_BYTES;
  let text='',length=0;
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    length+=value.byteLength;
    if (length>bytes) {await reader.cancel();throw Error('Kildesiden er for stor.');}
    text+=decoder.decode(value,{stream:true});
  }
  return text+decoder.decode();
}

async function main() {
  if (process.argv.slice(2).some(arg=>arg!=='--write'))throw Error('Bruk eventuelt --write for å lagre.');
  const write = process.argv.includes('--write');
  const now = new Date();
  const deadline = AbortSignal.timeout(160_000);
  const {events,hasMore} = await loadCalendar(async url=>new Response(await boundedRead(url,'application/json',deadline),
    {headers:{'Content-Type':'application/json'}}), now);
  if (hasMore) throw Error('Bibliotekets program er avkortet. Tidligere lenker beholdes.');
  const queue=[firstPage], visited=new Set(), links=new Set();
  for(let i=0;i<queue.length && visited.size<MAX_INDEX;i++){
    const page = queue[i];
    if(visited.has(page))continue;
    visited.add(page);
    const result = indexLinks(await boundedRead(page,'text/html',deadline),events);
    for(const candidate of result.candidates)links.add(candidate);
    queue.push(...result.pages.filter(next=>!queue.includes(next)));
  }
  if (queue.some(url=>!visited.has(url)) || links.size>MAX_CANDIDATES) throw Error('Antallet sider er over kontrollgrensen.');
  const pending=[...links], matches=new Map();
  async function worker() {
    while(pending.length){
      const url=pending.shift();
      const row=identifyListing(await boundedRead(url,'text/html',deadline),url,events,now);
      // Duplicate pages for an occurrence are ambiguous. Discard both.
      if(row)matches.set(row.id,matches.has(row.id)?null:row);
    }
  }
  await Promise.all([worker(),worker()]);
  const output={};
  for(const [id,row] of matches) if(row) output[id]=row;

  // Retain a recently finished event-specific reading link as long as its own
  // expiry still permits it. Never retain an obsolete match for a future date.
  const previous=JSON.parse(await readFile(mapping,'utf8'));
  for(const [id,entry] of Object.entries(previous)){
    if (!Object.hasOwn(output,id) && !events.some(event=>event.id===id) && Date.parse(entry.start)<now.getTime() &&
        verifiedListing(entry,entry,now.getTime())) output[id]=entry;
  }
  if(write){
    const temp=new URL(mapping.href+'.'+randomUUID()+'.tmp');
    try {
      const sorted=Object.fromEntries(Object.entries(output).sort(([a],[b])=>a.localeCompare(b)));
      await writeFile(temp,JSON.stringify(sorted,null,2)+'\n',{flag:'wx'});
      await rename(temp,mapping);
    } finally {await rm(temp,{force:true});}
  }
  for(const event of events) console.log((output[event.id]?.url || 'Ingen bekreftet tilleggsside')+' | '+event.start+' | '+event.title);
  console.log('Bekreftet '+events.filter(e=>output[e.id]).length+' av '+events.length+' arrangementer.');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
