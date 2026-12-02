import { bookingDestination, branches, isUpcoming } from './karmoy-events.js';
import { isListingUrl } from './karmoy-listings.js';

const library = '/l/karmoy';
const calendar = library + '#arrangementer';
const zone = 'Europe/Oslo';
const longDate = new Intl.DateTimeFormat('nb-NO', {timeZone:zone,weekday:'long',day:'numeric',month:'long',year:'numeric'});
const clock = new Intl.DateTimeFormat('nb-NO', {timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const registrationWords = /påmeld|meld.{0,16}\bpå\b|billett|bestill|registr(?:er|ering|ation)|ticket|sign[ -]?up|booking/iu;
const escapes = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => escapes[ch]);
}

function destination(label, href, cls='') {
  return '<a class="'+html(cls)+'" href="'+html(href)+'">'+html(label)+'</a>';
}

function sourceDetails(listingUrl) {
  const credit = '<p>Kilde: Karmøy folkebibliotek</p>';
  if(!listingUrl)return '<div class="detail-source-row">'+credit+'</div>';
  const url = html(listingUrl);
  return `<div class="detail-source-row">
    ${credit}
    <div data-listing-actions>
      <a href="${url}" data-listing-open>Se på Alt skjer</a>
      <details data-listing-fallback>
        <summary>Vis nettadresse</summary>
        <label for="listing-url">Nettadresse til arrangementet</label>
        <input id="listing-url" type="url" value="${url}" readonly spellcheck="false" data-listing-url>
        <button type="button" hidden data-copy-listing>Kopier adresse</button>
        <span role="status" data-copy-status></span>
      </details>
    </div>
  </div>`;
}

function visitorContact() {
  return '<p>Spørsmål? Ring hovedbiblioteket på '+destination('52 81 16 15','tel:+4752811615','detail-source')+'.</p>';
}

function directBooking(raw) {
  const action = bookingDestination(raw);
  if(action?.kind==='web') {
    const host = new URL(action.href).hostname.replace(/\.$/,'');
    if(host==='bibliotek.karmoy.kommune.no' || host==='karmoey-folkebibliotek.bibliotek.io')return null;
  }
  return action;
}

function instant(value) {
  if(typeof value!=='string' || !value)return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? value+'T12:00:00Z' : value);
  return Number.isFinite(date.getTime()) ? date : null;
}

function schedule(event,start) {
  const dayOnly = event.dateOnly===true || /^\d{4}-\d{2}-\d{2}$/.test(event.start);
  const end = instant(event.end);
  const day = longDate.format(start);
  const dateText = day[0].toLocaleUpperCase('nb-NO')+day.slice(1);
  const startText = dateText + (dayOnly ? '' : ' kl. '+clock.format(start));
  const from = '<time datetime="'+html(event.start)+'">'+html(startText)+'</time>';
  if(!end || end<=start)return from;
  const sameDate = day===longDate.format(end);
  if(sameDate && dayOnly)return from;
  const toText = sameDate ? clock.format(end) : longDate.format(end)+(dayOnly ? '' : ' kl. '+clock.format(end));
  return from+(sameDate?'–':' til ')+'<time datetime="'+html(event.end)+'">'+html(toText)+'</time>';
}

function admission(event, allowed, practical) {
  if(!allowed)return '';
  const normalized = directBooking(event.booking?.href);
  const direct = event.registrationRequired===true && normalized?.kind && normalized.kind===event.booking?.kind ? normalized : null;
  const actions = [];
  const used = new Set();
  if(direct) {
    const webLabel = event.registrationType==='ticket' ? 'Hent billetter' : 'Til påmelding';
    const label = direct.kind==='email' ? 'Meld deg på via e-post' : direct.kind==='phone' ? 'Ring for påmelding' : webLabel;
    actions.push(destination(label,direct.href,'primary'));
    used.add(direct.href);
  }
  for(const item of Array.isArray(event.infoLinks)?event.infoLinks:[]) {
    if(typeof item?.href!=='string' || !/^(?:https:\/\/|mailto:|tel:)/i.test(item.href))continue;
    const safe = directBooking(item.href);
    if(!safe || used.has(safe.href))continue;
    const label = typeof item.label==='string' && item.label.trim() ? item.label.trim() : 'Påmelding';
    actions.push(destination(label,safe.href,actions.length?'secondary':'primary'));
    used.add(safe.href);
  }
  if(actions.length)return '<section class="detail-admission"><h2>'+ (event.registrationType==='ticket'?'Billetter':'Påmelding') +'</h2><div class="detail-actions">'+actions.join('')+'</div></section>';
  const hasInstructions = practical.some(line=>registrationWords.test(line)) || registrationWords.test(event.summary || '');
  if(event.registrationRequired===true) {
    const ticket = event.registrationType==='ticket';
    const hint = hasInstructions ? '' : '<p>'+ (ticket?'Kontakt hovedbiblioteket for informasjon om billetter.':'Kontakt hovedbiblioteket for informasjon om påmelding.') +'</p>';
    return '<section class="detail-admission"><h2>'+ (ticket?'Billetter kreves':'Påmelding kreves') +'</h2>'+hint+'</section>';
  }
  if(event.registrationOpen===true && !hasInstructions)return '<p class="detail-open">Ingen påmelding</p>';
  return '';
}

function frame(title,body,hasListing=false) {
  return `<!doctype html>
<html lang="nb">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#123d32">
  <title>${html(title)} – Karmøy folkebibliotek · BibliotekHjelp</title>
  <link rel="icon" href="/assets/bookmark.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/event-detail.css">
  ${hasListing?'<script defer src="/event-link-actions.js"></script>':''}
</head>
<body class="detail-page">
  <a class="skip" href="#main">Hopp til innhold</a>
  <header class="mast"><div class="wrap detail-mast">
    <a class="brand" href="${library}" aria-label="BibliotekHjelp, forsiden"><img src="/assets/bookmark.svg" width="42" height="42" alt=""><span>Bibliotek<span class="brand-light">Hjelp</span></span></a>
    <a class="detail-library" href="${library}">Karmøy folkebibliotek</a>
  </div></header>
  <main id="main" class="wrap detail-main" tabindex="-1">
    <nav class="detail-crumb" aria-label="Tilbake"><a href="${calendar}">Tilbake til arrangementer</a></nav>
    ${body}
  </main>
  <footer class="footer"><div class="wrap footer-inner"><span class="foot-brand">BibliotekHjelp</span><nav aria-label="Lenker nederst på siden"><a href="${library}">Finn hjelp</a><a href="/personvern">Personvern</a><a href="/admin">For ansatte</a></nav></div></footer>
</body>
</html>`;
}

function unavailable(status) {
  let title='Arrangementet kan ikke lastes akkurat nå';
  let message='Prøv igjen om litt.';
  if(status===404){
    title='Arrangementet finnes ikke';
    message='Arrangementet kan være fjernet, eller lenken kan være feil. Gå til kalenderen for å se kommende arrangementer.';
  }else if(status===429){
    title='Vent litt før du prøver igjen';
    message='Du har åpnet mange arrangementer på kort tid. Prøv igjen om litt.';
  }
  return frame(title,'<section class="detail-unavailable"><h1>'+html(title)+'</h1><p>'+html(message)+'</p><div class="detail-actions"><a class="primary" href="'+calendar+'">Se kommende arrangementer</a></div>'+visitorContact()+'</section>');
}

export function renderEventPage({event,stale=false,status=200,now=new Date()}={}) {
  if(status!==200 || !event)return unavailable(status===200?404:status);
  const start=instant(event.start);
  if(!start || typeof event.title!=='string' || !event.title.trim())return unavailable(503);
  const past=!isUpcoming(event,now);
  const closed=event.status==='cancelled' || event.status==='soldOut';
  const statusText=event.status==='cancelled'?'Avlyst':event.status==='soldOut'?'Utsolgt':past?'Avsluttet':'';
  const staleText=stale?'<p class="detail-notice">Viser sist hentede opplysninger. Sjekk tidspunkt og eventuell påmelding hos biblioteket.</p>':'';
  const venue=event.venue || branches.find(branch=>branch.id===event.branch)?.name || 'Sted er ikke oppgitt.';
  const available=!past && !closed && !stale && event.status==='available';
  const practical=(Array.isArray(event.practicalInfo)?event.practicalInfo:[]).filter(line=>
    typeof line==='string' && line.trim() && (available || !registrationWords.test(line)));
  const info=practical.length?'<section class="detail-practical"><h2>Praktisk informasjon</h2>'+practical.map(line=>'<p>'+html(line)+'</p>').join('')+'</section>':'';
  const summary=typeof event.summary==='string' && event.summary.trim() ? '<p class="detail-summary">'+html(event.summary)+'</p>' : '';
  const listingUrl=isListingUrl(event.alternateUrl)?event.alternateUrl:null;
  return frame(event.title,`<article class="detail-layout">
    <div class="detail-copy">
      ${statusText?'<p class="detail-state">'+statusText+'</p>':''}
      <h1>${html(event.title)}</h1>
      ${summary}
      ${staleText}
      ${info}
    </div>
    <aside class="detail-facts" aria-label="Tid, sted og påmelding">
      <dl><dt>Tid</dt><dd>${schedule(event,start)}</dd><dt>Sted</dt><dd>${html(venue)}</dd></dl>
      ${admission(event,available,practical)}
      ${sourceDetails(listingUrl)}
      ${visitorContact()}
    </aside>
  </article>`,Boolean(listingUrl));
}
