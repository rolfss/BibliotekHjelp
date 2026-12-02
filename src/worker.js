import assets from '../.build/assets.json';
import { authRoute } from './auth.js';
import { dataRoute } from './data.js';
import { aiRoute } from './assistant.js';
import { qrResponse } from './qr.js';
import { eventsRoute } from './karmoy-event-feed.js';
import { eventDetailResponse } from './karmoy-event-detail.js';
import { renderEventPage } from './karmoy-event-page.js';

const headers = {
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
  'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; worker-src 'self'; frame-src 'none'; object-src 'none'; form-action 'self'; base-uri 'none'",
};
function failure(message, status) {
  return Response.json({error:message},{status,headers:{'Cache-Control':'no-store'}});
}
function asset(request,key) {
  const item = Object.hasOwn(assets,key) ? assets[key] : null;
  if(!item) return failure('Siden finnes ikke.',404);
  const responseHeaders = {'Content-Type':item.type,ETag:item.etag,'Cache-Control':item.type.startsWith('text/html')?'no-store':'public, max-age=0, must-revalidate'};
  if(request.headers.get('If-None-Match')===item.etag) return new Response(null,{status:304,headers:responseHeaders});
  const body = request.method==='HEAD' ? null : item.binary ? Uint8Array.from(atob(item.body),c=>c.charCodeAt(0)) : item.body;
  return new Response(body,{headers:responseHeaders});
}
async function dispatch(request,env,ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  if(!['GET','HEAD','POST','PUT','DELETE','PATCH'].includes(request.method)) return failure('Denne handlingen er ikke tilgjengelig.',405);
  if(!['GET','HEAD'].includes(request.method)){
    if(request.headers.get('Origin')!==url.origin) return failure('Åpne siden på nytt og prøv igjen.',403);
    const length = Number(request.headers.get('Content-Length')||0);
    if(length>26*1024*1024 || (!path.endsWith('/media') && length>256*1024)) return failure('Innholdet er for stort.',413);
  }
  if(path.startsWith('/api/auth/')) return authRoute(request,env,path);
  if(path==='/api/ask' || path==='/api/compose') return aiRoute(request,env,path);
  if(path==='/api/libraries/karmoy/events' && ['GET','HEAD'].includes(request.method)) return eventsRoute(request,env,ctx);
  const eventApi = /^\/api\/libraries\/karmoy\/events\/([^/]+)\/?$/.exec(path);
  if(eventApi) return eventDetailResponse(request,eventApi[1],env);
  if(path==='/api/libraries' || path.startsWith('/api/libraries/')) return dataRoute(request,env,path,ctx);
  if(path.startsWith('/api/')) return failure('Ukjent tjeneste.',404);
  if(!['GET','HEAD'].includes(request.method)) return failure('Denne handlingen er ikke tilgjengelig.',405);
  const eventPage = /^\/l\/karmoy\/arrangement\/([^/]+)\/?$/.exec(path);
  if(eventPage) {
    const detail = await eventDetailResponse(new Request(request.url,{headers:request.headers}),eventPage[1],env);
    const data = await detail.json();
    const pageHeaders = {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'};
    if(detail.headers.has('Retry-After')) pageHeaders['Retry-After'] = detail.headers.get('Retry-After');
    return new Response(request.method === 'HEAD' ? null : renderEventPage({...data,status:detail.status}), {
      status:detail.status, headers:pageHeaders
    });
  }
  if(path==='/qr.svg') return qrResponse(request,env);
  if(path==='/' && url.searchParams.has('bibliotek')) {
    const legacy = url.searchParams.get('bibliotek');
    const lib = legacy.startsWith('b-')?'baerum':legacy.startsWith('d-')?'drammen':null;
    if(lib) return Response.redirect(new URL('/l/'+lib,url).href,302);
  }
  if(path==='/' || /^\/l\/[a-zA-Z0-9_-]+(?:\/[cg]\/[a-zA-Z0-9_-]+)?\/?$/.test(path)) return asset(request,'/index.html');
  if(path==='/admin' || path==='/admin/') return asset(request,'/admin.html');
  if(path==='/adminveiledning') return asset(request,'/manual.html');
  if(path==='/brukertest') return asset(request,'/pilot.html');
  if(path==='/personvern') return asset(request,'/privacy.html');
  if(path==='/for-implementering' || path==='/for-implementering/') return asset(request,'/implementation.html');
  return asset(request,path);
}
export default {
  async fetch(request,env,ctx) {
    let response;
    try {response=await dispatch(request,env,ctx);}
    catch(err){response=err instanceof Response?err:failure('Tjenesten kunne ikke fullføre. Prøv igjen om litt.',500);}
    if(!(response instanceof Response)) response=failure('Siden finnes ikke.',404);
    const out=new Response(request.method==='HEAD'?null:response.body,response);
    for(const [k,v] of Object.entries(headers)) out.headers.set(k,v);
    if(new URL(request.url).pathname.startsWith('/api/') && !out.headers.has('Cache-Control')) out.headers.set('Cache-Control','no-store');
    return out;
  }
};
