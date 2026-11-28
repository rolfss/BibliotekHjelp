import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';

await fs.mkdir('.build',{recursive:true});
const assets = {};
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain; charset=utf-8','.json':'application/json'};
async function pack(directory) {
  for (const entry of await fs.readdir(directory,{withFileTypes:true})) {
    const name = path.join(directory,entry.name);
    if(entry.isDirectory()) {await pack(name);continue;}
    const type = mime[path.extname(name)] || (/LICENSE|NOTICE/.test(entry.name) ? 'text/plain; charset=utf-8' : null);
    if(!type) throw Error('Filtype mangler: '+name);
    const bytes = await fs.readFile(name);
    const binary = !type.startsWith('text/') && !['image/svg+xml','application/json'].includes(type);
    assets['/'+path.relative('public',name)] = {type,binary,body:bytes.toString(binary?'base64':'utf8'),etag:'"'+createHash('sha256').update(bytes).digest('hex').slice(0,32)+'"'};
  }
}
await pack('public');
await fs.writeFile('.build/assets.json',JSON.stringify(assets));
await fs.mkdir('dist/server',{recursive:true});
await build({entryPoints:['src/worker.js'],outfile:'dist/server/index.js',bundle:true,format:'esm',platform:'browser',target:'es2022',legalComments:'inline'});
await fs.mkdir('dist/.openai',{recursive:true});
await fs.copyFile('.openai/hosting.json','dist/.openai/hosting.json');
await fs.cp('drizzle','dist/.openai/drizzle',{recursive:true});
console.log('Bygget app og '+Object.keys(assets).length+' nettressurser.');
