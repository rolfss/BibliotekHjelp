// Exercise the public API with the actual seed, D1 and no model credentials.
import assert from 'node:assert/strict';
import {before, after, test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

const origin = 'https://pilot.example';
const root = fileURLToPath(new URL('../',import.meta.url));
const seed = JSON.parse(await readFile(new URL('../src/seed.json',import.meta.url)));
let runtime;
before(async () => {
  const bundle = await build({entryPoints:[root+'/src/worker.js'],bundle:true,format:'esm',platform:'browser',write:false,
    plugins:[{name:'test-assets',setup(builder){
      builder.onResolve({filter:/\.build\/assets\.json$/},()=>({path:'assets',namespace:'fixture'}));
      builder.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default {"/index.html":{type:"text/html",etag:"test",body:"<h1>Karmøy</h1>"}};'}));
    }}]});
  runtime = new Miniflare({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2025-09-01',d1Databases:['DB']});
  const db = await runtime.getD1Database('DB');
  for (const file of ['auth','data']) {
    const sql = await readFile(new URL('../schema/' + file + '.sql',import.meta.url),'utf8');
    await db.batch(sql.split(';').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)));
  }
});
after(async () => { await runtime?.dispose(); });

async function ask(library,question,extra={}) {
  const res = await runtime.dispatchFetch(origin+'/api/ask',{
    method:'POST',headers:{'Content-Type':'application/json',Origin:origin},
    body:JSON.stringify({library,question,...extra})
  });
  const reply = await res.json();
  assert.equal(res.status,200,JSON.stringify(reply));
  return reply;
}

test('all pilot guides have stable local routes, attributable sources and an explicit review state',async () => {
  const libraries = (await (await runtime.dispatchFetch(origin+'/api/libraries')).json()).libraries;
  assert.deepEqual(libraries.map(l=>l.id).sort(),['karmoy']);
  for (const initial of seed.libraries.filter(l=>l.id==='karmoy')) {
    const res = await runtime.dispatchFetch(origin+'/api/libraries/'+initial.id);
    assert.equal(res.status,200);
    const {categories,guides} = await res.json();
    assert.deepEqual(guides.map(g=>g.id).sort(),initial.guides.map(g=>g.id).sort());
    for(const g of guides) {
      assert.match(g.id,/^[a-z0-9-]+$/);
      assert.equal(g.reviewed,false);
      assert.ok(categories.some(c=>c.id===g.category),g.id);
      assert.equal(new URL(g.sourceUrl).protocol,'https:');
      assert.ok(g.sourceTitle.length>5 && g.answer.trim().length>0 && g.steps.length>=2,g.id);
      assert.ok(g.steps.every(s=>s.title && s.text),g.id);
    }
  }
});

test('archived public links lead to Karmøy without reusing foreign IDs, while other tenants have no public API',async()=>{
  for(const path of ['/l/baerum','/l/asker/c/appar','/l/drammen/g/arrangementer','/l/nytt/arrangement/dato','/?bibliotek=b-sandvika']){
    const r=await runtime.dispatchFetch(origin+path,{redirect:'manual'});
    assert.equal(r.status,302,path);assert.equal(r.headers.get('location'),origin+'/l/karmoy');
  }
  for(const path of ['/api/libraries/asker','/api/libraries/baerum','/api/libraries/drammen']){
    assert.equal((await runtime.dispatchFetch(origin+path)).status,404);
    for(const action of ['events','feedback']){
      assert.equal((await runtime.dispatchFetch(origin+path+'/'+action,{method:'POST',headers:{Origin:origin}})).status,404);
    }
  }
  const foreign=await runtime.dispatchFetch(origin+'/api/ask',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({library:'baerum',question:'Hvordan skriver jeg ut?'})});
  assert.equal(foreign.status,404);
  assert.equal((await runtime.dispatchFetch(origin+'/l/karmoy/g/arrangementer')).status,200);
});

test('Karmøy visitors get their own calendar, branch details and local service guides',async () => {
  const guide=await ask('karmoy','Hvor finner jeg programmet for arrangementer?');
  assert.equal(guide.guides[0]?.id,'arrangementer');
  assert.deepEqual(guide.sources.map(s=>s.url),[origin+'/l/karmoy#arrangementer']);
  const locations=await ask('karmoy','Hvilke avdelinger har dere på Karmøy?');
  assert.match(locations.answer,/Kopervik/);
  assert.match(locations.answer,/Norheim/);
  const computer=await ask('karmoy','Can I use a computer?',{language:'en'});
  assert.match(computer.answer,/computer/);
  assert.doesNotMatch(computer.answer,/PIN|BK-Gjest/i);
  const mismatch=await ask('karmoy','Hvilke arrangementer har Bærum?');
  assert.equal(mismatch.mode,'staff');
  assert.deepEqual(mismatch.guides,[]);
});

test('existing D1 pilot content upgrades retired links, keeps local edits and supports translated answers',async()=>{
  const source='/api/libraries/karmoy';
  const read=async()=>(await runtime.dispatchFetch(origin+source)).json();
  const initial=await read();
  const db=await runtime.getD1Database('DB');
  const oldSite='https://bibliotek.karmoy.kommune.no/';
  const guide=structuredClone(initial.guides.find(g=>g.id==='arrangementer'));
  guide.answer='I programmet til Karmøy folkebibliotek kan du åpne hvert arrangement og se dato, klokkeslett og sted.';
  guide.steps[0].text='Følg lenken til bibliotekets arrangementskalender under veiledningen.';
  guide.sourceUrl=oldSite+'nb/arrangementer';guide.sourceTitle='Karmøy folkebibliotek – arrangementskalender';
  guide.steps[1].text='Behold denne lokale presiseringen.';
  await db.batch([
    db.prepare("UPDATE bh_guide SET published=? WHERE library_id='karmoy' AND id='arrangementer'").bind(JSON.stringify(guide)),
    db.prepare("UPDATE bh_library SET website=?, hours_url=?, hours='Lokal beskjed.' WHERE id='karmoy'").bind(oldSite,oldSite)
  ]);
  const oldLoan=structuredClone(initial.guides.find(g=>g.id==='fjernlan'));
  oldLoan.answer='Karmøy samarbeider med Haugesund, Tysvær og Vindafjord om fjernlån. Du kan bestille bøker fra disse bibliotekene og levere dem på ditt lokale bibliotek.';
  oldLoan.sourceTitle='Karmøy kommune – fjernlån mellom bibliotekene på Haugalandet';
  oldLoan.keywords.push('Haugesund','Tysvær','Vindafjord','eget søkeord');
  await db.prepare("UPDATE bh_guide SET published=? WHERE library_id='karmoy' AND id='fjernlan'").bind(JSON.stringify(oldLoan)).run();
  const updated=await read(), published=updated.guides.find(g=>g.id==='arrangementer');
  const loan=updated.guides.find(g=>g.id==='fjernlan');
  assert.equal(loan.keywords.includes('eget søkeord'),true);
  assert.doesNotMatch(JSON.stringify(updated),/Haugesund|Tysvær|Vindafjord|Haugalandet/);
  const foreignLoans=await ask('karmoy','How do I request an interlibrary loan?',{language:'en'});
  assert.match(foreignLoans.answer,/partner libraries/);
  assert.equal(updated.library.website,'');assert.equal(updated.library.hours,'Lokal beskjed.');
  assert.equal(updated.library.hoursUrl,'https://karmoy.bib.no/cgi-bin/m2?mode=kontaktdetaljer');
  assert.equal(published.steps[1].text,guide.steps[1].text);assert.notEqual(published.steps[0].text,guide.steps[0].text);
  assert.equal(published.sourceUrl,origin+'/l/karmoy#arrangementer');
  assert.ok(!JSON.stringify(updated).includes(oldSite));
  for(const [language,question,pattern] of [['nb','Hvor finner jeg arrangementer?',/Velg/],['en','Where can I find events?',/Select/],['pl','Gdzie znajdę wydarzenia?',/Wybierz/]]){
    const reply=await ask(undefined,question,{language});
    assert.match(reply.answer,pattern);assert.equal(reply.sources[0].url,published.sourceUrl);
  }
  guide.answer='Lokalt redigert svar';guide.sourceUrl='https://www.karmoy.kommune.no/';guide.sourceTitle='Min kilde';
  await db.prepare("UPDATE bh_guide SET published=? WHERE library_id='karmoy' AND id='arrangementer'").bind(JSON.stringify(guide)).run();
  const edited=(await read()).guides.find(g=>g.id==='arrangementer');
  assert.equal(edited.answer,guide.answer);assert.equal(edited.sourceTitle,guide.sourceTitle);assert.equal(edited.sourceUrl,guide.sourceUrl);
});
