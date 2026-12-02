import test, {after, before} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
import {Miniflare} from 'miniflare';

const origin='https://test.invalid';
let runtime, db, bucket;
const session=randomBytes(32).toString('hex');
const cookie='__Host-bh_session='+session;
before(async()=>{
  const {outputFiles}=await build({stdin:{contents:"import {dataRoute} from './src/data.js';export default {async fetch(req,env){try {return await dataRoute(req,env);} catch(err){if(err instanceof Response)return err;throw err;}}}",resolveDir:process.cwd()},bundle:true,format:'esm',write:false});
  runtime=new Miniflare({modules:true,compatibilityDate:'2025-05-01',script:outputFiles[0].text,d1Databases:['DB'],r2Buckets:['BUCKET']});
  db=await runtime.getD1Database('DB');
  bucket=await runtime.getR2Bucket('BUCKET');
  for (const file of ['auth','data']) {
    const ddl=await readFile(new URL('../schema/'+file+'.sql',import.meta.url),'utf8');
    for (const sql of ddl.split(';').filter(s=>s.trim())) await db.prepare(sql).run();
  }
  await db.batch([
    db.prepare("INSERT INTO auth_accounts(id,email,password_hash) VALUES('test','staff@example.invalid','unused')"),
    db.prepare("INSERT INTO auth_memberships(account_id,library) VALUES('test','karmoy')"),
    db.prepare("INSERT INTO auth_bootstrap(singleton,account_id) VALUES(1,'test')"),
    db.prepare("INSERT INTO auth_sessions(token_hash,account_id,credential_version,expires) VALUES(?,'test',1,?)").bind(createHash('sha256').update(session).digest('hex'), Math.floor(Date.now()/1000)+600)
  ]);
});
after(async()=>{await runtime?.dispose();});
async function request(path,method='GET',body,authorized=false,extra={}) {
  const headers={Origin:origin,...(authorized?{Cookie:cookie}:{}),...extra};
  if (body instanceof FormData) {
    const encoded=new Response(body); headers['Content-Type']=encoded.headers.get('content-type'); body=await encoded.arrayBuffer();
  } else if (body) {headers['Content-Type']='application/json';body=JSON.stringify(body);}
  return runtime.dispatchFetch(origin+'/api/libraries'+path,{method,headers,body});
}
async function expect(r,status=200) {
  const res=await r;
  const data=await res.text();
  assert.equal(res.status,status,data.slice(0,300));
  return JSON.parse(data);
}
test('pilot content seeds once; drafts, access rules, media, publication, restore and copies stay consistent',async()=>{
  const libraries=(await expect(request(''))).libraries;
  assert.deepEqual(libraries.map(library=>library.id).sort(), ['karmoy']);
  let publicData=await expect(request('/karmoy'));
  const category=publicData.categories[0].id;
  const draft={title:'Annonsert veiledning',answer:'Slik går du frem.',category,steps:[],media:[]};
  assert.ok(publicData.guides.length);
  assert.ok(publicData.guides.every(g=>g.reviewed===false && g.sourceUrl));
  await expect(request('/karmoy/admin'),401);
  await expect(request('/drammen/admin','GET',null,true),403);
  const path='/karmoy/guides/ny-guide';
  await expect(request(path,'PUT',{draft,revision:0}),401);
  await expect(request(path,'PUT',{draft,revision:0},true,{Origin:'https://other.invalid'}),403);
  const file=new FormData();
  file.append('file',new Blob([Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3])],{type:'image/png'}),'bilde.png');
  const media=await expect(request('/karmoy/media','POST',file,true),201);
  const mediaPath='/karmoy/media/'+media.id;
  await expect(request(mediaPath),401);
  assert.equal((await request(mediaPath,'GET',null,true)).status,200);
  draft.media=[{id:media.id,alt:'Plassering av knappen'}];
  await expect(request(path,'PUT',{draft,revision:0},true));
  await expect(request(path,'PUT',{draft,revision:0},true),409);
  publicData=await expect(request('/karmoy'));
  assert.ok(!publicData.guides.some(g=>g.id==='ny-guide'));
  await expect(request(path+'/publish','POST',{revision:1},true));
  assert.equal((await request(mediaPath)).status,200);
  assert.equal((await request(mediaPath,'GET',null,false,{Range:'bytes=0-5'})).status,206);
  publicData=await expect(request('/karmoy'));
  const published=publicData.guides.find(g=>g.id==='ny-guide');
  assert.equal(published.media[0].mime,'image/png');
  await expect(request(path,'PUT',{draft:{...draft,title:'Utkast to'},revision:2},true));
  assert.equal((await expect(request('/karmoy'))).guides.find(g=>g.id==='ny-guide').title,draft.title);
  const versions=await expect(request(path+'/versions','GET',null,true));
  assert.equal(versions.versions[0].id,2);
  await expect(request(path+'/restore','POST',{revision:3,version:2},true));
  await expect(request('/karmoy/categories/'+category,'DELETE',null,true),409);
  await expect(request('','POST',{id:'pilot',name:'Pilotbiblioteket'},true),201);
  await expect(request('','POST',{id:'pilot',name:'Forsøk'},true),409);
  assert.equal((await request('/pilot')).status,404);
  assert.equal((await expect(request('/pilot/admin','GET',null,true))).library.name,'Pilotbiblioteket');
  assert.equal((await request('/pilot/workspaces')).status,401);
  assert.deepEqual((await expect(request('/pilot/workspaces','GET',null,true))).libraries.map(l=>l.id).sort(),['karmoy','pilot']);
  assert.deepEqual((await expect(request('/karmoy/workspaces','GET',null,true))).libraries.map(l=>l.id),['karmoy']);
  assert.equal((await request('/karmoy/templates/pilot','GET',null,true)).status,404);
  const templates=await expect(request('/pilot/templates/karmoy','GET',null,true));
  assert.ok(templates.guides.some(g=>g.id==='ny-guide'));
  await expect(request('/pilot/guides/kopi/copy','POST',{fromLibrary:'karmoy',fromGuide:'ny-guide',category:'generelt'},true),201);
  await expect(request('/pilot/guides/kopi/publish','POST',{revision:1},true));
  const copy=(await expect(request('/pilot/admin','GET',null,true))).guides[0].published;
  assert.notEqual(copy.media[0].id,media.id);
  assert.equal((await request('/pilot/media/'+copy.media[0].id)).status,401);
  assert.equal((await request('/pilot/media/'+copy.media[0].id,'GET',null,true)).status,200);
  await expect(request(path+'?revision=4','DELETE',null,true));
  await expect(request(mediaPath),401);
  assert.equal((await request('/pilot/media/'+copy.media[0].id)).status,401);
  assert.equal((await request('/pilot/media/'+copy.media[0].id,'GET',null,true)).status,200);
  await expect(request(path+'/restore','POST',{revision:5,version:5},true));
  assert.ok(!(await expect(request('/karmoy'))).guides.some(g=>g.id==='ny-guide'));
  assert.ok((await expect(request('/karmoy/admin','GET',null,true))).guides.some(g=>g.id==='ny-guide'));
  assert.ok((await bucket.list({prefix:'backups/karmoy/'})).objects.length);
});
test('anonymous counters, ratings, export and input privacy',async()=>{
  const {guides}=await expect(request('/karmoy'));
  const guideId=guides[0].id;
  await expect(request('/karmoy/events','POST',{kind:'view',guideId}));
  await expect(request('/karmoy/feedback','POST',{outcome:'yes',guideId}),201);
  await expect(request('/karmoy/feedback','POST',{outcome:'comment',comment:'Kontakt meg på navn@example.invalid'}),400);
  await expect(request('/karmoy/feedback','POST',{outcome:'comment',comment:'Jeg finner ikke nettverksnavnet.'}),201);
  const metrics=await expect(request('/karmoy/stats','GET',null,true));
  assert.equal(metrics.views,1); assert.equal(metrics.solved,1); assert.equal(metrics.estimatedMinutes,4);
  const csv=await request('/karmoy/stats.csv','GET',null,true);
  assert.equal(csv.status,200); assert.match(await csv.text(),/Veiledningsvisning/);
  await expect(request('/karmoy/backup'),401);
  const backup=await expect(request('/karmoy/backup','GET',null,true));
  assert.ok(backup.versions.length);
  assert.ok(!JSON.stringify(backup).includes('nettverksnavnet'));
});
