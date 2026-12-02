import {test} from 'node:test';
import assert from 'node:assert/strict';
import {eventInfo} from '../src/karmoy-event-info.js';

const span = (text, ...marks) => ({_type:'span',text,marks});
const block = (...children) => ({_type:'block',children,markDefs:[]});
const link = (_key, href) => ({_type:'link',_key,href});
const nb = (...blocks) => ({nb:blocks});

test('separates the published teaser from admission and practical details', () => {
  const row = {
    teaser:{_type:'teaser',nb:' Velkommen til biblioteket i Kopervik! '},
    body:nb(block(span('Tirsdag kl. 14.00 holder vi foredrag.')),
      block(span('Historiske illustrasjoner i flotte farger.')),
      block(span('Arrangementet er gratis - velkommen!')),
      block(span('Ta med lånekort.\nDet blir servert kaffe og te!')))
  };
  const data=eventInfo(row);
  assert.equal(data.summary,'Velkommen til biblioteket i Kopervik!');
  assert.deepEqual(data.practicalInfo,['Tirsdag kl. 14.00 holder vi foredrag.','Arrangementet er gratis - velkommen!','Ta med lånekort.']);
  assert.deepEqual(data.infoLinks,[]);
});

test('respects occurrence overrides including deliberately empty Norwegian body', () => {
  const row={teaser:{nb:'Felles program'},body:nb(block(span('Billetter koster 100 kroner.')))};
  assert.deepEqual(eventInfo(row,{body:nb(block(span('Gratis inngang til denne visningen.')))}),
    {summary:'Felles program',practicalInfo:['Gratis inngang til denne visningen.'],infoLinks:[]});
  assert.deepEqual(eventInfo(row,{teaser:{nn:'Eige program'},body:{nb:[]}}),
    {summary:'Eige program',practicalInfo:[],infoLinks:[]});
  assert.deepEqual(eventInfo({body:{nb:'bad data'}}),{summary:'',practicalInfo:[],infoLinks:[]});
});

test('publishes marked registration links, rejects dangling marks and unrelated genuine links',()=>{
  const booking = {
    ...block(span('Du kan melde deg på her. '),span('Bestill billetter','a'),span(' eller betal i døra. '),span('Les anmeldelsen','b')),
    markDefs:[link('a','https://karmoy.ticketco.events/no/e/program'),link('b','https://www.nrk.no/anmeldelse'),link('unused','https://karmoy.ticketco.events/no/e/noe-annet')]
  };
  const plain = block(span('For påmelding: https://kurs.example.org/skjema. Urelatert informasjon på kommunens nettsted.'));
  const navigation={...block(span('Hele oversikten finner du her: '),span('her','c')),
    markDefs:[link('c','https://senioruni.no/program/')]};
  const result=eventInfo({body:nb(booking,plain,navigation)});
  assert.deepEqual(result.infoLinks,[{label:'Bestill billetter',href:'https://karmoy.ticketco.events/no/e/program'},
    {label:'Påmelding',href:'https://kurs.example.org/skjema'}]);
  assert.ok(result.practicalInfo.every(p=>!p.includes('https://')));
});

test('rejects unsafe destinations and controls, caps output without fetching URLs',()=>{
  const invalid=['https://bibliotek.karmoy.kommune.no/nb/arrangementer/billett','javascript:alert(1)','data:text/html,hi','http://external.example.org/',
    'https://kurs.example.org@localhost/','https://127.0.0.1/','https://kurs.example.org:9911/',
    'https://kurs.example.org/\nmal','mailto:test@example.org?subject=injected'];
  const blocks=invalid.map((url,index)=>({...block(span('Billetter','a'+index)),markDefs:[link('a'+index,url)]}));
  const result=eventInfo({teaser:{nb:'X'.repeat(900)},body:nb(...blocks,block(span('Ta med ' + 'utstyr '.repeat(150))))});
  assert.deepEqual(result.infoLinks,[]);
  assert.ok(result.summary.length<=260 && result.practicalInfo.every(s=>s.length<=440));
});
