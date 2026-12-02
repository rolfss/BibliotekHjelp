import test from 'node:test';
import assert from 'node:assert/strict';
import { renderEventPage } from '../src/karmoy-event-page.js';

const calendar='/l/karmoy#arrangementer';
const official='https://bibliotek.karmoy.kommune.no/nb/arrangementer';
const listing='https://altskjer.no/arrangement/117334-babytreff-pa-biblioteket';
const copyScript='<script defer src="/event-link-actions.js"></script>';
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

test('detail HTML needs no script for event information and shows library-local time',()=>{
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
  assert.doesNotMatch(html,/bibliotek\.karmoy\.kommune\.no|Se på Alt skjer/);
  assert.match(text,/Kilde: Karmøy folkebibliotek/);
  assert.ok(destinations(html).includes('tel:+4752811615'));
});

test('verified alternate listings stay in the same tab and retain publisher credit',()=>{
  const html=page({alternateUrl:listing});
  assert.ok(destinations(html).includes(listing));
  assert.match(html,/>Se på Alt skjer<\/a>/);
  assert.match(visibleText(html),/Kilde: Karmøy folkebibliotek/);
  assert.doesNotMatch(html,/\btarget\s*=|bibliotek\.karmoy\.kommune\.no/i);
  for(const invalid of [
    null,'https://altskjer.no/', 'https://altskjer.no/arrangement/117334',
    listing.replace('/117334-', '/abc-'), listing.replace('/117334-', '/0-'),
    listing.replace('https:', 'http:'), listing.replace('altskjer.no','bruker@altskjer.no'),
    listing.replace('altskjer.no','www.altskjer.no'), listing.replace('altskjer.no','altskjer.no.evil.org'),
    listing.replace('altskjer.no','altskjer.no:443'), listing+'#booking',listing+'?q=2',
    listing+'/', listing.replace('-pa-','%2f'),listing+'\n',upcoming.url
  ]) {
    const invalidPage=page({alternateUrl:invalid});
    assert.doesNotMatch(invalidPage,/altskjer\.no|Se på Alt skjer|bibliotek\.karmoy\.kommune\.no|data-listing-|data-copy-|<script\b/i);
    assert.match(visibleText(invalidPage),/Kilde: Karmøy folkebibliotek/);
  }
});

test('native listing link and selectable address work without the optional copy script',()=>{
  const html=page({alternateUrl:listing});
  assert.deepEqual(html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi),[copyScript]);
  const withoutScript=html.replace(copyScript,'');
  const group=withoutScript.match(/<div\b[^>]*\bdata-listing-actions\b[^>]*>([\s\S]*?)<\/div>/)?.[1];
  assert.ok(group);
  const anchor=group.match(/<a\b[^>]*\bdata-listing-open\b[^>]*>Se på Alt skjer<\/a>/)?.[0];
  assert.deepEqual(destinations(anchor || ''),[listing]);
  assert.doesNotMatch(anchor,/target=|role=|onclick=|tabindex=/i);
  const details=group.match(/<details\b[^>]*\bdata-listing-fallback\b[^>]*>([\s\S]*?)<\/details>/)?.[1];
  assert.ok(details);
  assert.match(details,/<summary>Vis nettadresse<\/summary>/);
  const input=details.match(/<input\b[^>]*\bdata-listing-url\b[^>]*>/)?.[0];
  assert.ok(input);
  assert.equal(input.match(/\bvalue="([^"]*)"/)?.[1],listing);
  assert.match(input,/\breadonly\b/);
  const id=input.match(/\bid="([^"]+)"/)?.[1];
  assert.ok(id);
  assert.ok(details.includes('<label for="'+id+'">Nettadresse til arrangementet</label>'));
  assert.match(details,/<button\b(?=[^>]*\bhidden\b)(?=[^>]*\bdata-copy-listing\b)[^>]*>Kopier adresse<\/button>/);
  assert.match(details,/<span\b(?=[^>]*\brole="status")(?=[^>]*\bdata-copy-status\b)[^>]*><\/span>/);
});

test('actions use the structured registration destination for web, email and telephone',()=>{
  for(const booking of [
    {kind:'web',href:'https://booking.example.org/verksted'},
    {kind:'email',href:'mailto:verksted@example.org'},
    {kind:'phone',href:'tel:+4755555555'}
  ]){
    const html=page({registrationRequired:true,registrationType:'registration',booking});
    assert.ok(destinations(html).includes(booking.href),booking.kind);
    assert.match(visibleText(html),/påmelding|meld (?:deg )?på/i);
    assert.doesNotMatch(html,/\btarget\s*=/i);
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
  assert.ok(destinations(required).includes('tel:+4752811615'));
  const bodyUrl='https://billetter.example.org/workshop';
  const fromBody=page({registrationOpen:true,registrationRequired:false,
    practicalInfo:['Bestill billett før oppmøte.'],infoLinks:[{label:'Bestill billett',href:bodyUrl}]});
  assert.doesNotMatch(visibleText(fromBody),open);
  assert.ok(destinations(fromBody).includes(bodyUrl));
  assert.doesNotMatch(fromBody,/\btarget\s*=/i);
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
    const html=page({...invitation,...overrides,alternateUrl:listing});
    const links=destinations(html);
    assert.ok(!links.includes(signup));
    assert.ok(!links.includes(extra));
    assert.ok(links.includes(calendar));
    assert.ok(links.includes(listing));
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
  assert.ok(destinations(page({alternateUrl:listing},{stale:true})).includes(listing));
});

test('unavailable publisher pages cannot return as booking or body links',()=>{
  const html=page({registrationRequired:true,booking:{kind:'web',href:upcoming.url},
    infoLinks:[{label:'Billetter',href:official},
      {label:'Påmelding',href:'https://karmoey-folkebibliotek.bibliotek.io/nb/arrangementer'}]});
  assert.doesNotMatch(html,/bibliotek\.karmoy\.kommune\.no|bibliotek\.io/);
  assert.match(visibleText(html),/påmelding kreves/i);
});

test('publisher text is escaped, and unsafe source, registration and editorial URLs stay inactive',()=>{
  const html=page({
    title:'Tittel <x-bh> & mer',venue:'Rom <x-bh>',
    summary:'Tekst <script>alert(1)</script>',practicalInfo:['<x-bh>husk</x-bh>'],
    url:'javascript:alert(1)',alternateUrl:listing,registrationRequired:true,
    booking:{kind:'web',href:'https://secrets@booking.example.org/a'},
    infoLinks:[{label:'<x-bh>',href:'javascript:alert(2)'},{label:'Påmelding',href:'mailto:hei@example.org?bcc=fremmed@example.org'}]
  });
  assert.doesNotMatch(html.replace(copyScript,''),/<(?:script|x-bh)\b/i);
  assert.match(html,/Tittel &lt;x-bh&gt; &amp; mer/);
  assert.ok(!destinations(html).includes(official));
  assert.ok(!destinations(html).some(h=>/javascript:|secrets@|bcc=/i.test(h)));
});

test('a missing event and an unavailable source have distinct headings and a way back',()=>{
  const heading=html=>visibleText(html.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/i)?.[0]??'');
  const missing=renderEventPage({status:404,now});
  const unavailable=renderEventPage({status:503,now});
  assert.ok(heading(missing));
  assert.ok(heading(unavailable));
  assert.notEqual(heading(missing),heading(unavailable));
  for(const html of [missing,unavailable,renderEventPage({status:429,now})]){
    assert.ok(destinations(html).includes(calendar));
    assert.ok(destinations(html).includes('tel:+4752811615'));
    assert.doesNotMatch(html,/<script\b|\btarget\s*=|bibliotek\.karmoy\.kommune\.no|Se på Alt skjer|eget program/i);
  }
});
