import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEventPage } from '../src/karmoy-event-page.js';

const calendar='/l/karmoy#arrangementer';
const official='https://bibliotek.karmoy.kommune.no/nb/arrangementer';
const now=new Date('2026-07-01T08:00:00Z');
const upcoming={
  id:'e7fb1234',title:'Sommerverksted',venue:'Kopervik · Stua',
  start:'2026-07-07T23:15:00Z',end:'2026-07-08T00:30:00Z',dateOnly:false,
  status:'available',url:official+'/sommerverksted-08-jul_e7fb1234',
  summary:'Vi lager lesemerker.',practicalInfo:['Ta med papir.']
};
function page(overrides={}, options={}) {
  return renderEventPage({event:{...upcoming,...overrides},now,...options});
}
function destinations(html) {
  return [...html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(["'])(.*?)\1/gi)].map(match=>match[2]);
}
function visibleText(html) {
  return html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
}

test('detail HTML works without scripts and uses the date and time at the library',()=>{
  const html=page();
  const text=visibleText(html);
  assert.match(html,/<html\b[^>]*lang=["']nb["']/i);
  assert.match(html,/<h1\b[^>]*>[\s\S]*?Sommerverksted[\s\S]*?<\/h1>/i);
  assert.doesNotMatch(html,/<script\b/i);
  assert.match(text,/8\.\s*juli\s*2026/i);
  assert.match(text,/01[:.]15/);
  assert.match(text,/02[:.]30/);
  for(const detail of [upcoming.venue,upcoming.summary,...upcoming.practicalInfo])assert.ok(text.includes(detail));
  assert.ok(destinations(html).includes(calendar));
  assert.ok(destinations(html).includes(upcoming.url));
});

test('actions use the structured registration destination for web, email and telephone',()=>{
  for(const booking of [
    {kind:'web',href:'https://booking.example.org/verksted'},
    {kind:'email',href:'mailto:verksted@example.org'},
    {kind:'phone',href:'tel:+4752811615'}
  ]){
    const html=page({registrationRequired:true,registrationType:'registration',booking});
    assert.ok(destinations(html).includes(booking.href),booking.kind);
    assert.match(visibleText(html),/påmelding|meld (?:deg )?på/i);
  }
  const tickets='https://booking.example.org/billetter';
  const html=page({registrationRequired:true,registrationType:'ticket',booking:{kind:'web',href:tickets}});
  assert.ok(destinations(html).includes(tickets));
  assert.match(visibleText(html),/billett/i);
});

test('admission text distinguishes known open admission, unknown terms and required registration',()=>{
  const open=/ingen påmelding|uten påmelding|trenger ikke (?:å )?melde|ikke nødvendig med påmelding/i;
  assert.match(visibleText(page({registrationOpen:true,registrationRequired:false})),open);
  assert.doesNotMatch(visibleText(page({registrationRequired:false})),open);
  const required=page({registrationRequired:true,registrationType:'registration'});
  assert.doesNotMatch(visibleText(required),open);
  assert.match(visibleText(required),/påmeld/i);
  assert.ok(destinations(required).includes(upcoming.url));
  const bodyUrl='https://billetter.example.org/workshop';
  const fromBody=page({registrationOpen:true,registrationRequired:false,
    practicalInfo:['Bestill billett før oppmøte.'],infoLinks:[{label:'Bestill billett',href:bodyUrl}]});
  assert.doesNotMatch(visibleText(fromBody),open);
  assert.ok(destinations(fromBody).includes(bodyUrl));
});

test('closed occurrences suppress direct and rich-text booking destinations',()=>{
  const signup='https://booking.example.org/registrer';
  const extra='https://booking.example.org/flere-billetter';
  const invitation={registrationRequired:true,registrationType:'registration',booking:{kind:'web',href:signup},
    practicalInfo:['Ta med legitimasjon.'],infoLinks:[{label:'Flere billetter',href:extra}]};
  for(const overrides of [
    {status:'cancelled'},{status:'soldOut'},
    {start:'2026-06-30T12:00:00Z',end:'2026-06-30T13:00:00Z'},
    {start:'2026-06-30',end:'2026-06-30',dateOnly:true}
  ]){
    const html=page({...invitation,...overrides});
    const links=destinations(html);
    assert.ok(!links.includes(signup));
    assert.ok(!links.includes(extra));
    assert.ok(links.includes(calendar));
    assert.ok(links.includes(upcoming.url));
  }
});

test('all-day booking ends at local midnight and stale data is marked',()=>{
  const signup='https://booking.example.org/dagen';
  const allDay={start:'2026-07-01',end:'2026-07-01',dateOnly:true,registrationRequired:true,
    registrationType:'registration',booking:{kind:'web',href:signup}};
  const before=page(allDay,{now:new Date('2026-07-01T21:59:00Z')});
  const after=page(allDay,{now:new Date('2026-07-01T22:00:00Z')});
  assert.ok(destinations(before).includes(signup));
  assert.ok(!destinations(after).includes(signup));
  const normal=visibleText(page());
  const stale=visibleText(page({},{stale:true}));
  assert.notEqual(stale,normal);
  assert.ok(destinations(page({},{stale:true})).includes(upcoming.url));
});

test('publisher text is escaped, and unsafe source, registration and editorial URLs stay inactive',()=>{
  const html=page({
    title:'Tittel <x-bh> & mer',venue:'Rom <x-bh>',
    summary:'Tekst <script>alert(1)</script>',practicalInfo:['<x-bh>husk</x-bh>'],
    url:'javascript:alert(1)',registrationRequired:true,
    booking:{kind:'web',href:'https://secrets@booking.example.org/a'},
    infoLinks:[{label:'<x-bh>',href:'javascript:alert(2)'},{label:'Påmelding',href:'mailto:hei@example.org?bcc=fremmed@example.org'}]
  });
  assert.doesNotMatch(html,/<(?:script|x-bh)\b/i);
  assert.match(html,/Tittel &lt;x-bh&gt; &amp; mer/);
  assert.ok(destinations(html).includes(official));
  assert.ok(!destinations(html).some(h=>/javascript:|secrets@|bcc=/i.test(h)));
});

test('a missing event and an unavailable source have distinct headings and a way back',()=>{
  const heading=html=>visibleText(html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0]??'');
  const missing=renderEventPage({status:404,now});
  const unavailable=renderEventPage({status:503,now});
  assert.ok(heading(missing));
  assert.ok(heading(unavailable));
  assert.notEqual(heading(missing),heading(unavailable));
  for(const html of [missing,unavailable]){
    assert.ok(destinations(html).includes(calendar));
    assert.ok(destinations(html).includes(official));
    assert.doesNotMatch(html,/<script\b/i);
  }
});
