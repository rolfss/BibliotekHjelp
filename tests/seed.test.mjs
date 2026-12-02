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
  const entry = `
    import {dataRoute} from './src/data.js';
    import {aiRoute} from './src/assistant.js';
    export default { async fetch(request,env) {
      const path = new URL(request.url).pathname;
      try {
        return await (path === '/api/ask' ? aiRoute(request,env,path) : dataRoute(request,env,path));
      } catch(error) {
        if(error instanceof Response) return error;
        throw error;
      }
    } };
  `;
  const bundle = await build({stdin:{contents:entry,resolveDir:root},bundle:true,format:'esm',platform:'browser',write:false,logLevel:'silent'});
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
  assert.deepEqual(libraries.map(l=>l.id).sort(),['asker','baerum','drammen','karmoy']);
  for (const initial of seed.libraries) {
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

test('the assistant uses each library’s printing procedure and does not invent an Asker network', async () => {
  const receipt = await ask('drammen','Jeg har betalt for utskriften. Hvordan henter jeg arkene?');
  assert.equal(receipt.guides[0]?.id,'hent-utskrift',JSON.stringify(receipt));
  assert.match(receipt.answer,/24 timer|firesifret|fire sifre/);
  const mobile = await ask('baerum','Min telefon er på WiFi, hvordan skriver jeg ut?');
  assert.equal(mobile.guides[0]?.id,'skriv-ut-mobil',JSON.stringify(mobile));
  assert.doesNotMatch(mobile.answer,/24 timer|103859/);
  const printer = await ask('baerum','Hvilket nummer skal jeg taste inn for skriveren på Høvik?');
  assert.equal(printer.guides[0]?.id,'finn-skriver',JSON.stringify(printer));
  assert.match(printer.answer,/100921/);
  const unknown = await ask('asker','Hva heter bibliotekets trådløse nettverk?');
  assert.equal(unknown.mode,'staff',JSON.stringify(unknown));
  assert.doesNotMatch(unknown.answer,/BK-Gjest/i);
});

test('renewal and printing work in English, and short Norwegian follow-ups keep context',async () => {
  const renewal = await ask('asker','How can I renew my loan?',{language:'en'});
  assert.equal(renewal.guides[0]?.id,'forny-lan',JSON.stringify(renewal));
  assert.match(renewal.answer,/renew/i);
  const pc = await ask('baerum','How do I print from my computer?',{language:'en'});
  assert.equal(pc.guides[0]?.id,'skriv-ut-pc',JSON.stringify(pc));
  const follow = await ask('drammen','Fra mobilen',{previous:'Hvordan kan jeg skrive ut?'});
  assert.equal(follow.guides[0]?.id,'skriv-ut-mobil',JSON.stringify(follow));
});


test('Karmøy visitors get their own calendar, branch details and local service guides',async () => {
  const guide=await ask('karmoy','Hvor finner jeg programmet for arrangementer?');
  assert.equal(guide.guides[0]?.id,'arrangementer');
  assert.deepEqual(guide.sources.map(s=>s.url),['https://bibliotek.karmoy.kommune.no/nb/arrangementer']);
  const locations=await ask('karmoy','Hvilke avdelinger har dere på Karmøy?');
  assert.match(locations.answer,/Kopervik/);
  assert.match(locations.answer,/Norheim/);
  const computer=await ask('karmoy','Can I use a computer?',{language:'en'});
  assert.match(computer.answer,/computer/);
  assert.doesNotMatch(computer.answer,/PIN|BK-Gjest/i);
  const mismatch=await ask('baerum','Hvilke arrangementer har Karmøy?');
  assert.equal(mismatch.mode,'staff');
  assert.deepEqual(mismatch.guides,[]);
});
