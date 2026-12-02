import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../public/event-link-actions.js', import.meta.url), 'utf8');
const url = 'https://altskjer.no/arrangement/117334-babytreff-pa-biblioteket';

function setup(clipboard) {
  const handlers = {}, windowHandlers = {};
  let timer, selected = false;
  const field = {value:url, focus(){}, select(){selected=true;}, setSelectionRange(){}};
  const status = {textContent:''};
  const details = {open:false, matches:()=>true, querySelector(selector) {
    return {'[data-copy-listing]':copy,'[data-listing-url]':field,'[data-copy-status]':status}[selector];
  }};
  const copy = {hidden:true, closest:selector=>selector==='[data-copy-listing]' ? copy : details};
  const group = {querySelector:()=>details};
  const link = {isConnected:true, closest:selector=>selector==='a[data-listing-open]' ? link : selector==='[data-listing-actions]' ? group : null};
  const document = {hidden:false, addEventListener:(name, fn)=>{handlers[name]=fn;}, execCommand:()=>false};
  runInNewContext(script,{document,navigator:{clipboard},window:{addEventListener:(name, fn)=>{windowHandlers[name]=fn;}},
    setTimeout:fn=>{timer=fn;return 1;},clearTimeout:()=>{timer=null;}});
  return {link,copy,status,details,handlers,windowHandlers, selected:()=>selected,waitForHint:()=>timer?.()};
}

test('a plain link keeps native navigation, and a tap that stays on the page reveals the literal address',()=>{
  const s=setup();
  s.handlers.click({target:s.link,button:0,preventDefault(){assert.fail('link navigation intercepted');}});
  assert.equal(s.details.open,false);
  s.waitForHint();
  assert.equal(s.details.open,true);
  assert.match(s.status.textContent,/kopiere adressen/);
  s.handlers.toggle({target:s.details});
  assert.equal(s.copy.hidden,false);
  const leaves=setup();
  leaves.handlers.click({target:leaves.link,button:0});
  leaves.windowHandlers.pagehide();
  leaves.waitForHint();
  assert.equal(leaves.details.open,false);
});

test('clipboard gets the precise occurrence URL, with selectable text if the mobile viewer denies copying',async()=>{
  let copied;
  const allowed=setup({writeText:async value=>{copied=value;}});
  allowed.handlers.click({target:allowed.copy});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(copied,url);
  assert.match(allowed.status.textContent,/Adressen er kopiert/);
  const denied=setup({writeText:async()=>{throw Error('denied');}});
  denied.handlers.click({target:denied.copy});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(denied.selected(),true);
  assert.match(denied.status.textContent,/Hold inne den markerte adressen/);
});
