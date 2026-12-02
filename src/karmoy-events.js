// Published LibryContent records belonging to Karmøy's official website.
export const sourceUrl = 'https://bibliotek.karmoy.kommune.no/nb/arrangementer';
const dataset = 'https://v0tvkqmw.apicdn.sanity.io/v2025-02-19/data/query/production';
const siteId = '8e6455f1-49cd-43ce-9f60-eb8a8d2b743a';
export const branches = [
  {id:'norheim', name:'Norheim'}, {id:'kopervik', name:'Kopervik'},
  {id:'akrehamn', name:'Åkrehamn'}, {id:'skudeneshavn', name:'Skudeneshavn'}
];
const zone = 'Europe/Oslo';
const dayFormat = new Intl.DateTimeFormat('sv-SE', {timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit'});
const localMidnight = new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const monthNames = ['jan','feb','mar','apr','mai','jun','jul','aug','sep','okt','nov','des'];
const pageSize = 40;
const maxPages = 20;
const maxEvents = 1000;
const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
const documentId = /^[a-z0-9_][a-z0-9._-]{0,127}$/i;
const upcomingSchedule = 'dateTime(coalesce(eventSchedule.endsAt,eventSchedule.startsAt)) >= dateTime($from)';
const cardFields = 'eventSchedule{startsAt,endsAt,allDay},eventStatus,title,location,externalLocation,"library":library->{name,slug}';
const query = `*[_type == "event" && site._ref == $site && isPublished == true && _id > $after &&
  (${upcomingSchedule} || (repeated == true && count(repeatedEventOccurrences[${upcomingSchedule}]) > 0))]
  | order(_id asc)[0...${pageSize}] {
    _id,repeated,${cardFields},
    "occurrences":repeatedEventOccurrences[${upcomingSchedule}]{_key,${cardFields}}
  }`.replace(/\s+/g, ' ');

function clean(value, max) {
  const str = typeof value === 'string' ? value : value?.nb || value?.nn || value?.en;
  return typeof str === 'string' ? str.trim().replace(/\s+/g,' ').slice(0,max) : '';
}
function ascii(value) {
  return value.toLowerCase().replace(/ø/g,'o').replace(/æ/g,'ae').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
}
function normalizedBranch(value) {
  const id = ascii(clean(value,180));
  if (/\b(norheim|nordheim)\b/.test(id)) return 'norheim';
  if (/\bkopervik\b/.test(id)) return 'kopervik';
  if (/\b(a?akrehamn|akra)\b/.test(id)) return 'akrehamn';
  if (/\bskudenes(havn)?\b/.test(id)) return 'skudeneshavn';
  return null;
}
function locationInfo(record, occurrence) {
  const loc = clean(occurrence.location ?? record.location,200);
  const library = occurrence.library || record.library;
  const label = clean(library?.name,120);
  const external = occurrence.externalLocation ?? record.externalLocation;
  const venueBranch = normalizedBranch(loc);
  const assigned = normalizedBranch(library?.slug) || normalizedBranch(label);
  if (/(?:alle|samtlige) (?:våre |bibliotekets )?(?:avdelinger|filialer|bibliotek)/i.test(loc)) {
    return {branch:null, branchIds:branches.map(branch=>branch.id), venue:loc};
  }
  const branch = venueBranch || assigned;
  const libraryName = branches.find(item=>item.id===branch)?.name || label;
  const venue = loc && (external || venueBranch || !libraryName) ? loc : [libraryName,loc].filter(Boolean).join(' · ');
  return {branch, branchIds:branch ? [branch] : [], venue};
}
function validTimestamp(value) {
  if (typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return null;
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) ? instant : null;
}
function localDay(value) {
  if (dateOnlyPattern.test(value)) return value;
  return dayFormat.format(new Date(value));
}
export function isUpcoming(event,now) {
  const stop = event.end || event.start;
  if (!validTimestamp(stop)) return false;
  if (event.dateOnly || dateOnlyPattern.test(stop)) return localDay(stop) >= dayFormat.format(now);
  return new Date(stop).getTime() >= now.getTime();
}
function linkFor(title, key, start) {
  const suffix = key?.slice(0,8);
  if (!/^[0-9a-f]{8}$/i.test(suffix || '')) return sourceUrl;
  const slug = ascii(title).replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,30).replace(/-+$/,'');
  const [,month,day] = localDay(start).split('-');
  return sourceUrl+'/'+slug+'-'+day+'-'+monthNames[Number(month)-1]+'_'+suffix;
}
function asEvent(record, occurrence, key) {
  const title = clean(occurrence.title,250) || clean(record.title,250);
  const schedule = occurrence.eventSchedule;
  if (!title || !key || !schedule || !validTimestamp(schedule.startsAt)) return null;
  // Some occurrences in an all-day series have explicitly changed opening hours.
  const inheritsAllDay = record.eventSchedule?.allDay === true && localMidnight.format(new Date(schedule.startsAt)) === '00:00';
  const dayOnly = (schedule.allDay ?? inheritsAllDay) === true || dateOnlyPattern.test(schedule.startsAt);
  const start = dayOnly ? localDay(schedule.startsAt) : new Date(schedule.startsAt).toISOString();
  const end = validTimestamp(schedule.endsAt) ? (dayOnly ? localDay(schedule.endsAt) : new Date(schedule.endsAt).toISOString()) : undefined;
  const rawStatus = occurrence.eventStatus ?? record.eventStatus;
  const status = /cancel/i.test(rawStatus || '') ? 'cancelled' : /sold.?out|fully.?booked/i.test(rawStatus || '') ? 'soldOut' : 'available';
  return {id:key,title,start,...(end && end>=start ? {end}:{}),dateOnly:dayOnly,status,
    ...locationInfo(record,occurrence),
    url:linkFor(title,key,start)};
}
export function flattenCalendar(records, now) {
  const events = new Map();
  for (const record of records) {
    if (!documentId.test(record?._id || '')) continue;
    const children = record.repeated === true && Array.isArray(record.occurrences) ? record.occurrences : [];
    const covered = new Set();
    for (const occurrence of children) {
      if (!occurrence || typeof occurrence._key !== 'string') continue;
      const event = asEvent(record,occurrence,occurrence._key);
      if (event) {
        covered.add(event.start);
        if (isUpcoming(event,now)) events.set(record._id+'/'+event.id,event);
      }
    }
    const parent = asEvent(record,record,record._id);
    if (parent && !covered.has(parent.start) && isUpcoming(parent,now)) events.set(record._id,parent);
  }
  return [...events.values()].sort((a,b)=>localDay(a.start).localeCompare(localDay(b.start)) ||
    Number(b.dateOnly)-Number(a.dateOnly) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title,'nb') || a.id.localeCompare(b.id));
}
async function readPage(response) {
  if (!response.ok || !/^application\/json\b/i.test(response.headers.get('content-type') || '')) throw Error('Programkilden svarte ikke med data.');
  const reader = response.body?.getReader();
  if (!reader) throw Error('Programkilden sendte en tom respons.');
  const limit = 4*1024*1024;
  let length=0, text='';
  const decoder = new TextDecoder();
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    length+=value.byteLength;
    if (length>limit) {await reader.cancel(); throw Error('Programsvaret er for stort.');}
    text+=decoder.decode(value,{stream:true});
  }
  const data = JSON.parse(text+decoder.decode());
  if (!Array.isArray(data.result) || data.result.length>pageSize || data.result.some(row=>!documentId.test(row?._id || ''))) throw Error('Uventet format fra programkilden.');
  return data.result;
}
export async function loadCalendar(fetcher,now) {
  // Use a common cutoff per day so the public CDN can reuse the query. Exact
  // filtering takes place locally and keeps ongoing all-day events in Oslo.
  const since = new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-1)).toISOString();
  const records = [];
  let after='',hasMore=false;
  for (let page=0;page<maxPages;page++) {
    const url = new URL(dataset);
    Object.entries({query,perspective:'published','$site':JSON.stringify(siteId),'$from':JSON.stringify(since),'$after':JSON.stringify(after)})
      .forEach(([name,value])=>url.searchParams.set(name,value));
    const response = await fetcher(url.href,{headers:{Accept:'application/json'},redirect:'manual'});
    const rows = await readPage(response);
    records.push(...rows);
    if (rows.length<pageSize) break;
    const last = rows.at(-1)._id;
    if (last<=after) throw Error('Programkilden gjentok samme side.');
    after=last;
    hasMore=page+1===maxPages;
  }
  const sorted = flattenCalendar(records,now);
  const limited = hasMore || sorted.length>maxEvents;
  return {events:sorted.slice(0,maxEvents), hasMore:limited, ...(limited ? {moreUrl:sourceUrl} : {})};
}
