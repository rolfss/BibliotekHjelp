import { Miniflare } from 'miniflare';
import {readFile, readdir} from 'node:fs/promises';
import {previewAuth} from './preview-auth.mjs';
import './build.mjs';
const argIndex=process.argv.indexOf('--port');
const port=Number(argIndex>0 ? process.argv[argIndex+1] : process.env.PORT || 3000);
const mf=new Miniflare({
  modules:[{type:'ESModule',path:'index.js',contents:await readFile('dist/server/index.js','utf8')}],
  compatibilityDate:'2025-09-01',
  host:'127.0.0.1',port,logRequests:false,
  d1Databases:['DB'],r2Buckets:['BUCKET'],
  d1Persist:'.wrangler/preview-d1',r2Persist:'.wrangler/preview-r2',
  ...previewAuth(process.env,port)
});
const db=await mf.getD1Database('DB');
const migrations=(await readdir('drizzle')).filter(name=>name.endsWith('.sql')).sort();
await db.prepare('CREATE TABLE IF NOT EXISTS local_migrations(name TEXT PRIMARY KEY)').run();
for(const name of migrations){
  if(await db.prepare('SELECT name FROM local_migrations WHERE name=?').bind(name).first()) continue;
  const sql=await readFile('drizzle/'+name,'utf8');
  await db.batch([...sql.split('--> statement-breakpoint').map(s=>s.trim()).filter(Boolean).map(s=>db.prepare(s)),db.prepare('INSERT INTO local_migrations(name) VALUES(?)').bind(name)]);
}
console.log('BibliotekHjelp',String(await mf.ready));
