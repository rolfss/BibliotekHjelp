import seed from './seed.json' with { type: 'json' };
import { assertSameOrigin, rateLimit, requireAdmin, requireOwner } from './auth.js';

export const publicLibraryId = 'karmoy';
const publicSeed = seed.libraries.find(library=>library.id===publicLibraryId);
const calendarGuide = publicSeed.guides.find(guide=>guide.id==='arrangementer');
const loanGuide = publicSeed.guides.find(guide=>guide.id==='fjernlan');
const oldLoanAnswer = 'Karmøy samarbeider med Haugesund, Tysvær og Vindafjord om fjernlån. Du kan bestille bøker fra disse bibliotekene og levere dem på ditt lokale bibliotek.';
const oldPartnerKeywords = new Set(['Haugesund','Tysvær','Vindafjord']);
const oldSite = 'https://bibliotek.karmoy.kommune.no/';
const oldCalendar = oldSite+'nb/arrangementer';
const oldCalendarAnswer = 'I programmet til Karmøy folkebibliotek kan du åpne hvert arrangement og se dato, klokkeslett og sted.';

function currentSettings(library) {
  if (library.id !== publicLibraryId) return library;
  const result = {...library};
  if (result.website === oldSite) result.website = publicSeed.website;
  if (result.hoursUrl === oldSite) result.hoursUrl = publicSeed.hoursUrl;
  if (result.hours === 'Velg avdeling hos Karmøy folkebibliotek for å se når den er betjent.') result.hours = publicSeed.hours;
  return result;
}
// A pilot already seeded into D1 can contain published content, custom drafts,
// translations and version history. Upgrade only retired stock values on read.
function currentGuide(guide,library,origin) {
  if (library !== publicLibraryId) return guide;
  if (guide.id===loanGuide.id || guide.sourceUrl===loanGuide.sourceUrl) {
    if (guide.answer===oldLoanAnswer) guide.answer=loanGuide.answer;
    if (guide.sourceTitle==='Karmøy kommune – fjernlån mellom bibliotekene på Haugalandet') guide.sourceTitle=loanGuide.sourceTitle;
    guide.keywords=guide.keywords.filter(word=>!oldPartnerKeywords.has(word));
  }
  const isRetiredSource = guide.sourceUrl === oldCalendar || guide.sourceUrl === oldCalendar+'/';
  if (isRetiredSource || guide.sourceUrl === calendarGuide.sourceUrl) {
    guide.sourceUrl = origin ? new URL('/l/karmoy#arrangementer',origin).href : calendarGuide.sourceUrl;
    if (guide.sourceTitle === 'Karmøy folkebibliotek – arrangementskalender') guide.sourceTitle = calendarGuide.sourceTitle;
  }
  if (guide.id === calendarGuide.id || isRetiredSource) {
    if (guide.answer === oldCalendarAnswer) guide.answer = calendarGuide.answer;
    for (const step of guide.steps) {
      if (step.text === 'Følg lenken til bibliotekets arrangementskalender under veiledningen.') step.text = calendarGuide.steps[0].text;
    }
  }
  return guide;
}

const responseHeaders = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: responseHeaders });
const fail = (status, message) => { throw json({error: message}, status); };
const conflict = () => fail(409, 'Innholdet er endret i en annen fane. Last inn på nytt før du lagrer.');
const notFound = () => fail(404, 'Vi fant ikke innholdet.');
const validId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
const first = (env, sql, ...values) => env.DB.prepare(sql).bind(...values).first();
const stmt = (env, sql, ...values) => env.DB.prepare(sql).bind(...values);
const all = async (env, sql, ...values) => (await stmt(env,sql,...values).all()).results;
const libColumns = 'id,name,hours,hours_url AS hoursUrl,contact_url AS contactUrl,website,phone,minutes_saved AS minutesSaved';
const catColumns = 'id,title,description,position';
const day = () => new Date().toISOString().slice(0,10);
function textValue(value, max, label, required = false) {
  if (value == null) value = '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(400, 'Sjekk feltet «' + label + '».');
  return value.trim();
}
function webUrl(value) {
  const string = textValue(value, 1800, 'Nettadresse');
  if (!string) return '';
  try {
    const url = new URL(string);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch {}
  fail(400, 'Oppgi en fullstendig nettadresse som starter med https://.');
}
function list(value, max, label) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > max) fail(400, 'Sjekk feltet «' + label + '».');
  return value;
}
async function readBytes(request, limit) {
  if (Number(request.headers.get('content-length')) > limit) fail(413, 'Filen eller teksten er for stor.');
  const reader = request.body?.getReader();
  const chunks = [];
  let length = 0;
  if (reader) {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) { await reader.cancel(); fail(413, 'Filen eller teksten er for stor.'); }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
  return bytes;
}
async function bodyJSON(request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) fail(415, 'Send innholdet som JSON.');
  const bytes = await readBytes(request, 128_000);
  let result;
  try { result = JSON.parse(new TextDecoder().decode(bytes)); } catch { fail(400, 'Innholdet kunne ikke leses.'); }
  if (!result || typeof result !== 'object' || Array.isArray(result)) fail(400, 'Innholdet kunne ikke leses.');
  return result;
}
function settings(body, current = {hours:'',hoursUrl:'',contactUrl:'',minutesSaved:4}) {
  const name = textValue(body.name ?? current.name, 120, 'Biblioteknavn', true);
  const hours = textValue(body.hours ?? current.hours, 1500, 'Åpningstider');
  const minutesSaved = Number(body.minutesSaved ?? current.minutesSaved);
  if (!Number.isFinite(minutesSaved) || minutesSaved < 0 || minutesSaved > 120) fail(400,'Velg mellom 0 og 120 minutter.');
  return { name,hours,hoursUrl:webUrl(body.hoursUrl ?? current.hoursUrl),contactUrl:webUrl(body.contactUrl ?? current.contactUrl),website:webUrl(body.website ?? current.website),phone:textValue(body.phone ?? current.phone,70,'Telefon'),minutesSaved };
}
function guideContent(id, guide) {
  if (!guide || typeof guide !== 'object') fail(400,'Veiledningen mangler.');
  const title = textValue(guide.title,220,'Tittel');
  const answer = textValue(guide.answer,18000,'Svar');
  const category = textValue(guide.category,80,'Kategori');
  if (category && !validId(category)) fail(400,'Velg en gyldig kategori.');
  const steps = list(guide.steps,60,'Steg').map(step => {
    if (!step || typeof step !== 'object') fail(400,'Sjekk stegene i veiledningen.');
    const mediaId = textValue(step.mediaId,80,'Vedlegg');
    if (mediaId && !validId(mediaId)) fail(400,'Velg en gyldig fil.');
    return {title:textValue(step.title,220,'Stegtittel'),text:textValue(step.text,6000,'Stegtekst'),...(mediaId ? {mediaId} : {})};
  });
  const media = list(guide.media,30,'Vedlegg').map(item => {
    if (!item || !validId(item.id)) fail(400,'Velg en gyldig fil.');
    return {id:item.id,alt:textValue(item.alt,320,'Bildetekst')};
  });
  const keywords = list(guide.keywords,50,'Søkeord').map(word=>textValue(word,140,'Søkeord')).filter(Boolean);
  return {id,title,answer,category,steps,media,sourceUrl:webUrl(guide.sourceUrl),sourceTitle:textValue(guide.sourceTitle,220,'Kilde'),reviewed:guide.reviewed===true,keywords,...(/^\d{4}-\d{2}-\d{2}$/.test(guide.sourceCheckedAt||'')?{sourceCheckedAt:guide.sourceCheckedAt}:{})};
}
function assetIds(guide) {
  return [...new Set([...guide.media.map(x=>x.id),...guide.steps.map(x=>x.mediaId).filter(Boolean)])];
}
const readySeeds = new WeakMap();
async function ensureLibrary(env, id) {
  if (!validId(id)) notFound();
  const initial = seed.libraries.find(library=>library.id===id);
  if (!initial) {
    if (!await first(env,'SELECT 1 AS found FROM bh_library WHERE id=?',id)) notFound();
    return;
  }
  let ready = readySeeds.get(env.DB);
  if (!ready) { ready = new Set(); readySeeds.set(env.DB, ready); }
  if (ready.has(id)) return;
  if (!await first(env,'SELECT 1 AS done FROM bh_seed WHERE library_id=?',id)) {
    const lib = settings(initial);
    const pending = ' WHERE NOT EXISTS (SELECT 1 FROM bh_seed WHERE library_id=?)';
    const changes = [stmt(env,'INSERT OR IGNORE INTO bh_library(id,name,hours,hours_url,contact_url,website,phone,minutes_saved) SELECT ?,?,?,?,?,?,?,?' + pending,id,lib.name,lib.hours,lib.hoursUrl,lib.contactUrl,lib.website,lib.phone,lib.minutesSaved,id)];
    // One bind per collection keeps bootstrap within the Worker/D1 request budget.
    const categories=JSON.stringify(initial.categories.map((cat,idx)=>({...cat,position:cat.position??idx})));
    const guides=JSON.stringify(initial.guides.map(guide=>guideContent(guide.id,guide)));
    changes.push(
      stmt(env,"INSERT OR IGNORE INTO bh_category(library_id,id,title,description,position) SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.title'),COALESCE(json_extract(value,'$.description'),''),json_extract(value,'$.position') FROM json_each(?)" + pending,id,categories,id),
      stmt(env,"INSERT OR IGNORE INTO bh_guide(library_id,id,draft,published) SELECT ?,json_extract(value,'$.id'),value,value FROM json_each(?)" + pending,id,guides,id),
      stmt(env,"INSERT OR IGNORE INTO bh_version(library_id,guide_id,id,content) SELECT ?,json_extract(value,'$.id'),1,value FROM json_each(?)" + pending,id,guides,id)
    );
    changes.push(stmt(env,'INSERT OR IGNORE INTO bh_seed(library_id) VALUES (?)',id));
    await env.DB.batch(changes);
  }
  ready.add(id);
}
function mediaInfo(library, row) {
  return {id:row.id,name:row.name,mime:row.mime,size:row.size,url:'/api/libraries/' + library + '/media/' + row.id};
}
function hydrated(value, index, library, origin) {
  const guide = currentGuide(JSON.parse(value),library,origin);
  guide.media = guide.media.map(item => ({...index.get(item.id),...item}));
  for (const step of guide.steps) if (step.mediaId && index.has(step.mediaId)) step.attachment = index.get(step.mediaId);
  return guide;
}
async function libraryData(env, id, admin, origin) {
  await ensureLibrary(env,id);
  const queries = [
    stmt(env,'SELECT ' + libColumns + ' FROM bh_library WHERE id=?',id),
    stmt(env,'SELECT ' + catColumns + ' FROM bh_category WHERE library_id=? ORDER BY position,title',id),
    stmt(env, admin ? 'SELECT id,draft,published,revision,archived FROM bh_guide WHERE library_id=? ORDER BY id' : 'SELECT published FROM bh_guide WHERE library_id=? AND published IS NOT NULL AND archived=0 ORDER BY id',id),
    stmt(env,'SELECT id,name,mime,size FROM bh_media WHERE library_id=?',id)
  ];
  const [libRows,catRows,guideRows,mediaRows] = await env.DB.batch(queries);
  const media = mediaRows.results.map(row=>mediaInfo(id,row));
  const index = new Map(media.map(item=>[item.id,item]));
  const result = {library: currentSettings(libRows.results[0]),categories: catRows.results};
  if (admin) {
    const records = guideRows.results.map(row=>({id:row.id,revision:row.revision,archived:!!row.archived,draft:hydrated(row.draft,index,id),published:row.published ? hydrated(row.published,index,id) : null}));
    result.guides = records.filter(row=>!row.archived);
    result.archived = records.filter(row=>row.archived);
    result.media = media;
  } else {
    result.guides = guideRows.results.map(row=>hydrated(row.published,index,id,origin));
    const allowed = new Set(result.guides.flatMap(assetIds));
    result.media = media.filter(item=>allowed.has(item.id));
  }
  return result;
}
export async function publishedLibrary(env,id,origin) {
  if (id !== publicLibraryId) notFound();
  return libraryData(env,id,false,origin);
}
async function libraryList(env) {
  const defaults=seed.libraries.map(lib=>({id:lib.id,...settings(lib)}));
  const rows=await all(env,'SELECT ' + libColumns + ' FROM bh_library');
  const merged=new Map([...defaults,...rows].map(lib=>[lib.id,lib]));
  return [...merged.values()].map(currentSettings).sort((a,b)=>a.name.localeCompare(b.name,'nb'));
}
function countStmt(env,libraryId,guideId,event) {
  return stmt(env,'INSERT INTO bh_counts(library_id,guide_id,event) VALUES (?,?,?) ON CONFLICT(library_id,day,guide_id,event) DO UPDATE SET total=total+1',libraryId,guideId || '',event);
}
const missingTopics = {
  printing:'Hvordan skriver jeg ut?',wifi:'Hvordan kobler jeg til trådløst nett?',card:'Hvordan får jeg lånekort?',
  reservation:'Hvordan reserverer jeg en bok?',renewal:'Hvordan fornyer jeg et lån?',afterhours:'Hvordan bruker jeg meråpent?',
  hours:'Når er biblioteket åpent?',ebook:'Hvordan låner jeg en e-bok?',audio:'Hvordan låner jeg en lydbok?',
  scanning:'Hvordan skanner jeg?',copying:'Hvordan tar jeg en kopi?',pin:'Hvordan får jeg ny PIN-kode?'
};
export async function recordQuestion(env,libraryId,guideId,mode,unansweredTopic) {
  await ensureLibrary(env,libraryId);
  const queries = [countStmt(env, libraryId,guideId,'ask')];
  if (mode==='clarify') queries.push(countStmt(env,libraryId,'','clarify'));
  else if (!guideId) {
    queries.push(countStmt(env,libraryId,'','unanswered'));
    if (Object.hasOwn(missingTopics,unansweredTopic)) queries.push(countStmt(env,libraryId,'','gap-'+unansweredTopic));
  }
  await env.DB.batch(queries);
}
async function stats(env, id) {
  const [totals, ranked, lib] = await env.DB.batch([
    stmt(env,'SELECT event,SUM(total) AS n FROM bh_counts WHERE library_id=? GROUP BY event',id),
    stmt(env,"SELECT g.id,json_extract(COALESCE(g.published,g.draft),'$.title') AS title,SUM(CASE WHEN c.event='ask' THEN total ELSE 0 END) AS count,SUM(CASE WHEN c.event='view' THEN total ELSE 0 END) AS views,SUM(CASE WHEN c.event='no' THEN total ELSE 0 END) AS unsolved,SUM(CASE WHEN c.event='yes' THEN total ELSE 0 END) AS solved FROM bh_counts c JOIN bh_guide g ON g.library_id=c.library_id AND g.id=c.guide_id WHERE c.library_id=? GROUP BY g.id ORDER BY count DESC,views DESC,title LIMIT 100",id),
    stmt(env,'SELECT minutes_saved AS minutesSaved FROM bh_library WHERE id=?',id)
  ]);
  const counts = Object.fromEntries(totals.results.map(row=>[row.event,row.n]));
  const solved = counts.yes || 0, unsolved = counts.no || 0;
  const minutesSaved = lib.results[0].minutesSaved;
  const top = ranked.results;
  const suggestions = [];
  for (const [event,total] of Object.entries(counts).filter(([key])=>key.startsWith('gap-')).sort((a,b)=>b[1]-a[1]).slice(0,4)) {
    const question=missingTopics[event.slice(4)];
    if (question) suggestions.push('Vurder en veiledning om «'+question+'». '+total+' spørsmål om temaet manglet treff.');
  }
  if (counts.unanswered && !suggestions.length) suggestions.push(counts.unanswered + ' spørsmål manglet treff. Be ansatte samle eksempler på spørsmål biblioteket bør besvare.');
  for (const guide of [...top].filter(g=>g.unsolved).sort((a,b)=>b.unsolved-a.unsolved).slice(0,4)) suggestions.push('Se gjennom «' + guide.title + '». ' + guide.unsolved + ' svar tyder på at veiledningen ikke løste oppgaven.');
  return {views:counts.view||0,questions:counts.ask||0,unanswered:counts.unanswered||0,clarifications:counts.clarify||0,solved,unsolved,ratings:solved+unsolved,solvedPercent:solved+unsolved ? Math.round(100*solved/(solved+unsolved)) : null,minutesSaved,estimatedMinutes:Math.round(solved*minutesSaved*10)/10,top,suggestions};
}
const feedbackQuery = "SELECT created_at AS createdAt,kind,type,comment,guide_id AS guideId,outcome FROM bh_feedback WHERE library_id=? AND created_at>=strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days') ORDER BY created_at DESC,id DESC LIMIT 200";
async function adminHome(env,id) {
  const [data,feedback,metrics] = await Promise.all([libraryData(env,id,true),all(env,feedbackQuery,id),stats(env,id)]);
  return {...data,feedback,stats:metrics};
}
function revisionOf(value) {
  if (!Number.isInteger(value) || value < 0) fail(400,'Versjonen mangler. Last inn siden på nytt.');
  return value;
}
async function checkReferences(env, library, guide) {
  const ids = assetIds(guide);
  if (guide.category && !await first(env,'SELECT 1 AS found FROM bh_category WHERE library_id=? AND id=?',library,guide.category)) fail(400,'Denne kategorien finnes ikke lenger.');
  if (ids.length) {
    const found = await all(env,'SELECT id FROM bh_media WHERE library_id=? AND id IN (' + ids.map(()=>'?').join(',') + ')',library,...ids);
    if (found.length !== ids.length) fail(400,'Velg filer som er lastet opp i dette biblioteket.');
  }
}
async function saveDraft(env,library,id,body) {
  const revision = revisionOf(body.revision);
  const draft = guideContent(id,body.draft);
  await checkReferences(env,library,draft);
  const value = JSON.stringify(draft);
  // Repeat category existence inside the write so concurrent deletion cannot orphan a new draft.
  const categoryExists = " AND (?='' OR EXISTS(SELECT 1 FROM bh_category WHERE library_id=? AND id=?))";
  const check = [draft.category,library,draft.category];
  const query = revision === 0 ?
    stmt(env,'INSERT INTO bh_guide(library_id,id,draft) SELECT ?,?,? WHERE 1' + categoryExists + ' ON CONFLICT(library_id,id) DO NOTHING',library,id,value,...check) :
    stmt(env,'UPDATE bh_guide SET draft=?,revision=revision+1 WHERE library_id=? AND id=? AND revision=? AND archived=0' + categoryExists,value,library,id,revision,...check);
  if (!(await query.run()).meta.changes) conflict();
  return {id,revision:revision+1};
}
async function publish(env,library,id,body) {
  const revision = revisionOf(body.revision);
  const row = await first(env,'SELECT draft,revision FROM bh_guide WHERE library_id=? AND id=? AND archived=0',library,id);
  if (!row) notFound();
  if (row.revision !== revision) conflict();
  const guide = JSON.parse(row.draft);
  if (!guide.title || !guide.category || (!guide.answer && !guide.steps.some(step=>step.text))) fail(400,'Legg til tittel, kategori og et svar eller en stegtekst før du publiserer.');
  for (const asset of guide.media) {
    if (asset.alt) continue;
    const file = await first(env,'SELECT mime FROM bh_media WHERE library_id=? AND id=?',library,asset.id);
    if (file?.mime.startsWith('image/')) fail(400,'Beskriv bildet med en kort bildetekst før du publiserer.');
  }
  const results = await env.DB.batch([
    stmt(env,'INSERT INTO bh_version(library_id,guide_id,id,content) SELECT library_id,id,revision+1,draft FROM bh_guide WHERE library_id=? AND id=? AND revision=? AND archived=0',library,id,revision),
    stmt(env,'UPDATE bh_guide SET published=draft,revision=revision+1 WHERE library_id=? AND id=? AND revision=? AND archived=0',library,id,revision)
  ]);
  if (!results[1].meta.changes) conflict();
  return {id,revision:revision+1,published:true};
}
async function versions(env,library,id) {
  const rows = await all(env,'SELECT id,created_at AS createdAt,content FROM bh_version WHERE library_id=? AND guide_id=? ORDER BY id DESC',library,id);
  return {versions:rows.map(row=>({...row,content:JSON.parse(row.content)}))};
}
async function restore(env,library,id,body) {
  const revision = revisionOf(body.revision), version = revisionOf(body.version);
  const saved = await first(env,'SELECT content FROM bh_version WHERE library_id=? AND guide_id=? AND id=?',library,id,version);
  if (!saved) notFound();
  const guide = JSON.parse(saved.content);
  const cat = await first(env,'SELECT 1 AS found FROM bh_category WHERE library_id=? AND id=?',library,guide.category);
  if (!cat) guide.category = '';
  const change = await stmt(env,'UPDATE bh_guide SET draft=?,archived=0,revision=revision+1 WHERE library_id=? AND id=? AND revision=?',JSON.stringify(guide),library,id,revision).run();
  if (!change.meta.changes) conflict();
  return {id,revision:revision+1};
}
async function copyGuide(env,toLib,id,body) {
  const fromLib = body.fromLibrary, source = body.fromGuide, category = body.category;
  if (!validId(fromLib) || !validId(source) || !validId(category)) fail(400,'Velg veiledning og målkategori.');
  await ensureLibrary(env,fromLib);
  const row = await first(env,'SELECT published FROM bh_guide WHERE library_id=? AND id=? AND archived=0 AND published IS NOT NULL',fromLib,source);
  if (!row) notFound();
  const guide = JSON.parse(row.published);
  guide.id=id; guide.category=category; guide.reviewed=false;
  if (fromLib===toLib) return saveDraft(env,toLib,id,{revision:0,draft:guide});
  if (!await first(env,'SELECT 1 AS found FROM bh_category WHERE library_id=? AND id=?',toLib,category)) fail(400,'Velg en kategori i mål-biblioteket.');
  const ids=assetIds(guide);
  const copies=new Map(ids.map(asset=>[asset,crypto.randomUUID()]));
  for (const item of guide.media) item.id=copies.get(item.id);
  for (const step of guide.steps) if (step.mediaId) step.mediaId=copies.get(step.mediaId);
  const content=JSON.stringify(guide);
  // One transaction registers fresh local asset identifiers for immutable R2 objects.
  const changes=[stmt(env,"INSERT INTO bh_guide(library_id,id,draft) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM bh_category WHERE library_id=? AND id=?) ON CONFLICT(library_id,id) DO NOTHING",toLib,id,content,toLib,category)];
  for (const [oldId,newId] of copies) {
    changes.push(stmt(env,'INSERT INTO bh_media(library_id,id,name,mime,size,object_key) SELECT ?,?,name,mime,size,object_key FROM bh_media WHERE library_id=? AND id=? AND EXISTS(SELECT 1 FROM bh_guide WHERE library_id=? AND id=? AND draft=?)',toLib,newId,fromLib,oldId,toLib,id,content));
  }
  const results=await env.DB.batch(changes);
  if (!results[0].meta.changes) conflict();
  return {id,revision:1};
}
async function removeGuide(env,lib,id,revision) {
  revisionOf(revision);
  // Keep a last draft even for a guide that was never published.
  const results=await env.DB.batch([
    stmt(env,'INSERT OR IGNORE INTO bh_version(library_id,guide_id,id,content) SELECT library_id,id,revision+1,draft FROM bh_guide WHERE library_id=? AND id=? AND revision=? AND archived=0',lib,id,revision),
    stmt(env,'UPDATE bh_guide SET published=NULL,archived=1,revision=revision+1 WHERE library_id=? AND id=? AND revision=? AND archived=0',lib,id,revision)
  ]);
  if (!results[1].meta.changes) conflict();
  return {id,revision:revision+1,archived:true};
}
async function category(env,library,id,request) {
  if (request.method === 'PUT') {
    const body=await bodyJSON(request);
    const title=textValue(body.title,120,'Kategorinavn',true), description=textValue(body.description,600,'Beskrivelse');
    const position=Number(body.position??0);
    if (!Number.isInteger(position) || Math.abs(position)>100000) fail(400,'Skriv et helt tall for rekkefølgen.');
    await stmt(env,'INSERT INTO bh_category(library_id,id,title,description,position) VALUES(?,?,?,?,?) ON CONFLICT(library_id,id) DO UPDATE SET title=excluded.title,description=excluded.description,position=excluded.position',library,id,title,description,position).run();
    return {id,title,description,position};
  }
  if (request.method === 'DELETE') {
    const result=await stmt(env,"DELETE FROM bh_category WHERE library_id=? AND id=? AND NOT EXISTS(SELECT 1 FROM bh_guide WHERE library_id=? AND archived=0 AND (json_extract(draft,'$.category')=? OR json_extract(published,'$.category')=?))",library,id,library,id,id).run();
    if (!result.meta.changes) fail(409,'Flytt eller arkiver veiledningene i kategorien før du sletter den.');
    return {id,deleted:true};
  }
  fail(405,'Handlingen er ikke tilgjengelig.');
}
function sniffMime(bytes) {
  const ascii=(offset,end)=>String.fromCharCode(...bytes.slice(offset,end));
  if ([137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)) return 'image/png';
  if (bytes[0]===255 && bytes[1]===216 && bytes[2]===255) return 'image/jpeg';
  if (ascii(0,6)==='GIF87a' || ascii(0,6)==='GIF89a') return 'image/gif';
  if (ascii(0,4)==='RIFF' && ascii(8,12)==='WEBP') return 'image/webp';
  if (ascii(0,5)==='%PDF-') return 'application/pdf';
  if (ascii(4,8)==='ftyp' && ['isom','iso2','mp41','mp42','M4V ','avc1','iso5','iso6'].includes(ascii(8,12))) return 'video/mp4';
  if ([26,69,223,163].every((v,i)=>bytes[i]===v) && ascii(0,128).includes('webm')) return 'video/webm';
  return '';
}
const maxFile=20*1024*1024;
async function upload(request,env,id) {
  if (!env.BUCKET) fail(503,'Filopplasting er midlertidig utilgjengelig.');
  if (!request.headers.get('content-type')?.startsWith('multipart/form-data;')) fail(415,'Velg en fil for opplasting.');
  let bytes=await readBytes(request,maxFile+12000);
  let form;
  try { form=await new Response(bytes,{headers:{'content-type':request.headers.get('content-type')}}).formData(); } catch { fail(400,'Filen kunne ikke åpnes.'); }
  bytes=null;
  const file=form.get('file');
  if (!file || typeof file==='string' || !file.size) fail(400,'Velg en fil.');
  if (file.size>maxFile) fail(413,'Maksimal filstørrelse er 20 MB.');
  const mime=sniffMime(new Uint8Array(await file.slice(0,128).arrayBuffer()));
  if (!mime) fail(415,'Bruk JPG, PNG, GIF, WebP, PDF, MP4 eller WebM.');
  const name=String(file.name||'vedlegg').replace(/[/\\\u0000-\u001f\u007f]/g,'_').slice(0,140);
  const key=crypto.randomUUID(), objectKey='media/'+id+'/'+key;
  await env.BUCKET.put(objectKey,file.stream(),{httpMetadata:{contentType:mime}});
  try {
    await stmt(env,'INSERT INTO bh_media(library_id,id,name,mime,size,object_key) VALUES(?,?,?,?,?,?)',id,key,name,mime,file.size,objectKey).run();
  } catch(error) { await env.BUCKET.delete(objectKey); throw error; }
  return mediaInfo(id,{id:key,name,mime,size:file.size});
}
async function download(request,env,library,id) {
  const item=await first(env,'SELECT * FROM bh_media WHERE library_id=? AND id=?',library,id);
  if (!item) notFound();
  const publicUse=await first(env,"SELECT 1 AS found FROM bh_guide g WHERE g.library_id=? AND g.archived=0 AND g.published IS NOT NULL AND (EXISTS(SELECT 1 FROM json_each(g.published,'$.media') m WHERE json_extract(m.value,'$.id')=?) OR EXISTS(SELECT 1 FROM json_each(g.published,'$.steps') s WHERE json_extract(s.value,'$.mediaId')=?)) LIMIT 1",library,id,id);
  if (!publicUse) await requireAdmin(request,env,library);
  let range;
  const rangeHeader=request.headers.get('range');
  if (rangeHeader) {
    const match=/^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!match || (!match[1] && !match[2])) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+item.size}});
    const start=match[1] ? Number(match[1]) : Math.max(0,item.size-Number(match[2]));
    const end=match[1] && match[2] ? Math.min(Number(match[2]),item.size-1) : item.size-1;
    if (start<0 || end<start || start>=item.size) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+item.size}});
    range={offset:start,length:end-start+1};
  }
  const obj=await env.BUCKET.get(item.object_key,range?{range}:undefined);
  if (!obj) notFound();
  const headers=new Headers({'Content-Type':item.mime,'Content-Length':String(range?.length??item.size),'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"});
  if (item.mime==='application/pdf') headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(item.name).replace(/'/g,'%27'));
  if (range) headers.set('Content-Range','bytes '+range.offset+'-'+(range.offset+range.length-1)+'/'+item.size);
  return new Response(request.method==='HEAD'?null:obj.body,{status:range?206:200,headers});
}
async function publicFeedback(request,env,id,staff) {
  const body=await bodyJSON(request);
  const outcome=staff ? 'comment' : body.outcome;
  if (!['yes','no','comment'].includes(outcome)) fail(400,'Velg en tilbakemelding.');
  const guideId=body.guideId||'';
  if (guideId && (!validId(guideId) || !await first(env,'SELECT 1 AS found FROM bh_guide WHERE library_id=? AND id=? AND published IS NOT NULL AND archived=0',id,guideId))) notFound();
  const type=textValue(body.type,80,'Tema');
  const comment=textValue(body.comment,1200,'Tilbakemelding',outcome==='comment');
  if (comment && /[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b\d{11}\b|\b(?:\+47\s*)?(?:\d[ -]?){8}\b/i.test(comment)) fail(400,'Fjern kontaktopplysninger og personnumre fra tilbakemeldingen.');
  if (staff || comment) {
    await rateLimit(request,env,'bh-feedback-text',12,600);
  } else await rateLimit(request,env,'bh-rating',50,600);
  const ops=[stmt(env,"DELETE FROM bh_feedback WHERE created_at<strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days')")];
  if (comment) ops.push(stmt(env,'INSERT INTO bh_feedback(library_id,guide_id,kind,outcome,type,comment) VALUES(?,?,?,?,?,?)',id,guideId,staff?'staff':'visitor',outcome,type,comment));
  if (outcome!=='comment') ops.push(countStmt(env,id,guideId,outcome));
  await env.DB.batch(ops);
  return {received:true};
}
async function visitorEvent(request,env,id) {
  await rateLimit(request,env,'bh-events',200,600);
  const body=await bodyJSON(request),kind=body.kind,guideId=body.guideId||'';
  if (!['view','ask','unanswered'].includes(kind)) fail(400,'Ukjent hendelse.');
  if (kind==='view' && !guideId) fail(400,'Velg en veiledning.');
  if (guideId && (!validId(guideId) || !await first(env,'SELECT 1 AS found FROM bh_guide WHERE library_id=? AND id=? AND published IS NOT NULL AND archived=0',id,guideId))) notFound();
  await countStmt(env,id,guideId,kind).run();
  return {received:true};
}
const csvCell=value=>{
  let s=String(value??'');
  if (/^\s*[=+@-]/.test(s)) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
};
async function exportStats(env,id) {
  const metrics=await stats(env,id);
  const daily=await all(env,'SELECT day,guide_id,event,total FROM bh_counts WHERE library_id=? ORDER BY day,guide_id,event',id);
  const rows=[['Dato','Veilednings-ID','Måltall','Antall'],['','','Minutter spart per løst tilbakemelding',metrics.minutesSaved],['','','Samlet estimert spart tid i minutter',metrics.estimatedMinutes],...daily.map(r=>[r.day,r.guide_id,({yes:'Løst',no:'Uløst',ask:'Spørsmål',unanswered:'Uten treff',view:'Veiledningsvisning',clarify:'Oppfølgingsspørsmål'})[r.event] || missingTopics[r.event.slice(4)] || r.event,r.total])];
  return new Response('\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n'),{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="bibliotekhjelp-'+id+'.csv"','cache-control':'no-store'}});
}
async function backupData(env,id) {
  const [lib,cats,guides,history,media,counts]=await env.DB.batch([
    stmt(env,'SELECT * FROM bh_library WHERE id=?',id),
    stmt(env,'SELECT * FROM bh_category WHERE library_id=?',id),
    stmt(env,'SELECT * FROM bh_guide WHERE library_id=?',id),
    stmt(env,'SELECT * FROM bh_version WHERE library_id=?',id),
    stmt(env,'SELECT * FROM bh_media WHERE library_id=?',id),
    stmt(env,'SELECT * FROM bh_counts WHERE library_id=?',id)
  ]);
  return {format:'BibliotekHjelp-1',exportedAt:new Date().toISOString(),library:lib.results[0],categories:cats.results,guides:guides.results.map(row=>({...row,draft:JSON.parse(row.draft),published:row.published && JSON.parse(row.published)})),versions:history.results.map(row=>({...row,content:JSON.parse(row.content)})),media:media.results,counts:counts.results};
}
// Save the pre-change state on the first editorial operation each UTC day. Backups contain
// editorial data and anonymous counters only. Uploaded objects use immutable storage keys.
async function dailyBackup(env,id) {
  if (!env.BUCKET) fail(503,'Sikkerhetskopiering er utilgjengelig. Prøv igjen senere.');
  const today=day();
  if (await first(env,'SELECT 1 AS done FROM bh_backup WHERE library_id=? AND day=?',id,today)) return;
  const record=await backupData(env,id);
  await env.BUCKET.put('backups/'+id+'/'+today+'.json',JSON.stringify(record),{onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/json'}});
  await stmt(env,'INSERT OR IGNORE INTO bh_backup(library_id,day) VALUES(?,?)',id,today).run();
}
export async function dataRoute(request,env,path=new URL(request.url).pathname) {
  const parts=path.replace(/\/$/,'').split('/');
  if (parts[1]!=='api' || parts[2]!=='libraries') return null;
  const method=request.method;
  if (method!=='GET' && method!=='HEAD') assertSameOrigin(request);
  if (parts.length===3 && (method==='GET' || method==='HEAD')) {
    const lib=await first(env,'SELECT '+libColumns+' FROM bh_library WHERE id=?',publicLibraryId);
    return json({libraries:[currentSettings(lib || {id:publicLibraryId,...settings(publicSeed)})]});
  }
  if (parts.length===3 && method==='POST') {
    const owner=await requireOwner(request,env);
    const body=await bodyJSON(request),id=body.id;
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(id) || seed.libraries.some(lib=>lib.id===id)) fail(400,'Velg en ny, kort nettadresse med små bokstaver, tall og bindestrek.');
    const lib=settings(body);
    try { await env.DB.batch([
      stmt(env,'INSERT INTO bh_library(id,name,hours,hours_url,contact_url,website,phone,minutes_saved) VALUES(?,?,?,?,?,?,?,?)',id,lib.name,lib.hours,lib.hoursUrl,lib.contactUrl,lib.website,lib.phone,lib.minutesSaved),
      stmt(env,'INSERT OR IGNORE INTO auth_memberships(account_id,library) VALUES(?,?)',owner.id,id),
      stmt(env,"INSERT OR IGNORE INTO bh_category(library_id,id,title,description,position) VALUES(?,'generelt','Generelt','',0)",id)
    ]); } catch (error) {
      if (await first(env,'SELECT 1 AS found FROM bh_library WHERE id=?',id)) fail(409,'Denne nettadressen er allerede i bruk.');
      throw error;
    }
    return json({id,...lib},201);
  }
  const [, , ,id,action,target,verb]=parts;
  if (!validId(id) || parts.length>7) notFound();
  if (parts.length===4 && ['GET','HEAD'].includes(method)) return json(await publishedLibrary(env,id,new URL(request.url).origin));
  if (parts.length===5 && method==='POST' && ['feedback','events'].includes(action)) {
    if (id !== publicLibraryId) notFound();
    await ensureLibrary(env,id);
    return action==='feedback' ? json(await publicFeedback(request,env,id,false),201) : json(await visitorEvent(request,env,id));
  }
  if (parts.length===6 && action==='media' && validId(target) && ['GET','HEAD'].includes(method)) {
    if (id !== publicLibraryId) await requireAdmin(request,env,id);
    return download(request,env,id,target);
  }
  const user = await requireAdmin(request,env,id);
  await ensureLibrary(env,id);
  if (parts.length===5 && action==='workspaces' && method==='GET') {
    return json({libraries:(await libraryList(env)).filter(lib=>user.libraries.includes(lib.id) && (id!==publicLibraryId || lib.id===publicLibraryId))});
  }
  if (parts.length===6 && action==='templates' && method==='GET' && validId(target)) {
    if (target!==publicLibraryId && (id===publicLibraryId || !user.libraries.includes(target))) notFound();
    const catalogue=await libraryData(env,target,false);
    return json({guides:catalogue.guides.map(guide=>({id:guide.id,title:guide.title}))});
  }
  if (parts.length===5 && action==='admin' && method==='GET') return json(await adminHome(env,id));
  if (parts.length===5 && action==='stats' && method==='GET') return json(await stats(env,id));
  if (parts.length===5 && action==='stats.csv' && method==='GET') return exportStats(env,id);
  if (parts.length===5 && action==='backup' && method==='GET') return new Response(JSON.stringify(await backupData(env,id)),{headers:{...responseHeaders,'content-disposition':'attachment; filename="bibliotek-'+id+'.json"'}});
  if (parts.length===5 && action==='staff-feedback' && method==='POST') return json(await publicFeedback(request,env,id,true),201);
  if (['settings','media','categories','guides'].includes(action) && !['GET','HEAD'].includes(method)) await dailyBackup(env,id);
  if (parts.length===5 && action==='settings' && method==='PUT') {
    const current=await first(env,'SELECT '+libColumns+' FROM bh_library WHERE id=?',id);
    const lib=settings(await bodyJSON(request),current);
    await stmt(env,'UPDATE bh_library SET name=?,hours=?,hours_url=?,contact_url=?,website=?,phone=?,minutes_saved=? WHERE id=?',lib.name,lib.hours,lib.hoursUrl,lib.contactUrl,lib.website,lib.phone,lib.minutesSaved,id).run();
    return json({id,...lib});
  }
  if (parts.length===5 && action==='media' && method==='POST') return json(await upload(request,env,id),201);
  if (!validId(target)) notFound();
  if (parts.length===6 && action==='categories') return json(await category(env,id,target,request));
  if (action==='guides') {
    if (parts.length===6 && method==='PUT') return json(await saveDraft(env,id,target,await bodyJSON(request)));
    if (parts.length===6 && method==='DELETE') {
      const param=new URL(request.url).searchParams.get('revision');
      if (!param || !/^\d+$/.test(param)) fail(400,'Versjonen mangler. Last inn siden på nytt.');
      return json(await removeGuide(env,id,target,Number(param)));
    }
    if (parts.length===7 && method==='GET' && verb==='versions') return json(await versions(env,id,target));
    if (parts.length===7 && method==='POST') {
      if (verb==='publish') return json(await publish(env,id,target,await bodyJSON(request)));
      if (verb==='restore') return json(await restore(env,id,target,await bodyJSON(request)));
      if (verb==='copy') {
        const body = await bodyJSON(request);
        if (body.fromLibrary!==publicLibraryId && (id===publicLibraryId || !user.libraries.includes(body.fromLibrary))) notFound();
        return json(await copyGuide(env,id,target,body),201);
      }
    }
  }
  notFound();
}
