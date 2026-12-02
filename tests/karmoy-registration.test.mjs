import test from 'node:test';
import assert from 'node:assert/strict';
import {flattenCalendar,loadCalendar} from '../src/karmoy-events.js';

const id='342fdaf2-c73f-4287-81e5-11d32b0b12ec';
const before=new Date('2026-12-02T00:00:00Z');
const schedule={startsAt:'2026-12-13T12:00:00Z'};
const event=(raw)=>flattenCalendar([{_id:id,title:{nb:'Verksted'},eventSchedule:schedule,...raw}],before)[0];
const destination='registrationUrlOrEmailOrPhone';
function needs(value,mode='registration'){return event({registration:mode,[destination]:value});}

test('explicit signup accepts organizer links, email and phone destinations',()=>{
  const cases=[
    ['https://karmoy.ticketco.events/no/en/m/e/utvandring_en_norskamerikansk_historie','web','https://karmoy.ticketco.events/no/en/m/e/utvandring_en_norskamerikansk_historie'],
    ['mailto:bibliotek+verksted@karmoy.kommune.no','email','mailto:bibliotek+verksted@karmoy.kommune.no'],
    ['norheim.bibliotek@karmoy.kommune.no','email','mailto:norheim.bibliotek@karmoy.kommune.no'],
    ['52 81 16 15','phone','tel:+4752811615'], ['tel:+47 52 81 16 15','phone','tel:+4752811615'],
    ['0047 52 81 16 15','phone','tel:+4752811615']
  ];
  for(const [value,kind,href] of cases){
    const out=needs(value);
    assert.equal(out.registrationRequired,true);
    assert.equal(out.registrationType,'registration');
    assert.deepEqual(out.booking,{kind,href});
  }
  const ticket=needs('https://tix.no/nb/festiviteten/','ticket');
  assert.equal(ticket.registrationType,'ticket');
  assert.equal(ticket.booking.kind,'web');
});

test('open, invalid, cancelled and sold-out records never publish an actionable signup',()=>{
  const url='https://karmoy.ticketco.events/';
  for(const type of ['open','unknown',null]){
    const out=event({registration:type,[destination]:url,digitalTicket:true});
    assert.equal(out.registrationRequired,false);
    assert.equal(out.booking,undefined);
  }
  for(const value of ['https://bibliotek.karmoy.kommune.no/nb/arrangementer/billett','javascript:alert(1)','https://user:pw@example.com/x','http://library.example/register','tel:12345678;ext=22','','https://127.0.0.1/',
       'https://site.example/\nmailto:other@site.no','mailto:contact@example.org?bcc=elsewhere@example.org','mailto:contact@example.org%0d%0aBCC:x@example.org','no@','Be om billett i døra']){
    assert.equal(needs(value).registrationRequired,true);
    assert.equal(needs(value).booking,undefined,value);
  }
  for(const eventStatus of ['cancelled','soldOut']){
    const out=event({eventStatus,registration:'registration',[destination]:url});
    assert.equal(out.status,eventStatus);
    assert.equal(out.booking,undefined);
  }
});

test('series inherit registration and allow each occurrence to change the destination or open access',()=>{
  const raw={_id:id,title:{nb:'Verksted'},repeated:true,registration:'registration',[destination]:'workshop@library.example',
    occurrences:[
      {_key:'one',eventSchedule:schedule},
      {_key:'two',eventSchedule:schedule,registration:'open',[destination]:'stale@library.example'},
      {_key:'three',eventSchedule:schedule,registration:'ticket'},
      {_key:'four',eventSchedule:schedule,registration:'ticket',[destination]:'https://tix.no/example'},
      {_key:'five',eventSchedule:schedule,eventStatus:'cancelled'}
    ]};
  const children=Object.fromEntries(flattenCalendar([raw],before).map(value=>[value.id,value]));
  assert.equal(children.one.booking.href,'mailto:workshop@library.example');
  assert.equal(children.two.registrationRequired,false);assert.equal(children.two.booking,undefined);
  assert.equal(children.three.registrationType,'ticket');assert.equal(children.three.booking,undefined);
  assert.equal(children.four.booking.href,'https://tix.no/example');
  assert.equal(children.five.booking,undefined);
});

test('source adapter requests organizer registration fields on events and occurrences',async()=>{
  let query;
  await loadCalendar(async value=>{
    query=new URL(value).searchParams.get('query');
    return Response.json({result:[]});
  },before);
  assert.equal(query.match(/registration,registrationUrlOrEmailOrPhone/g)?.length,2);
});
