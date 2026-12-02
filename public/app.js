'use strict';

const main = document.getElementById('main');
const dialog = document.getElementById('dialog');
const dialogBody = document.getElementById('dialog-body');
const route = location.pathname.split('/').filter(Boolean);
const libraryId = route[0] === 'l' ? route[1] : preference('library', 'karmoy');
const routeKind = route[2];
const routeId = route[3];
const libraryPath = '/l/' + encodeURIComponent(libraryId);
const apiPath = '/api/libraries/' + encodeURIComponent(libraryId);
const state = {libraries: [], library: null, categories: [], guides: [], media: [], pending: false, lastQuestion: '', followup: false, votes: new Set()};
const shapes = {
  book:'<path d="M3 4.7c3.4-.6 6.4.2 9 2.1 2.6-1.9 5.6-2.7 9-2.1v14.6c-3.3-.6-6.4.1-9 2-2.6-1.9-5.7-2.6-9-2Z"/><path d="M12 6.8v14.5"/>',
  print:'<path d="M6 8V3h12v5M6 17H3v-7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7h-3"/><path d="M6 14h12v7H6zM16 11h1"/>',
  wifi:'<path d="M2 8a16.2 16.2 0 0 1 20 0M5.5 12a10.5 10.5 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.4" r=".9"/>',
  card:'<rect x="2.5" y="5" width="19" height="14" rx="2.2"/><circle cx="8" cy="10.5" r="1.7"/><path d="M5.5 15a2.8 2.8 0 0 1 5 0M13 10h5M13 14h4"/>',
  apps:'<rect x="6" y="2.6" width="12" height="18.8" rx="2.3"/><path d="M10 5.6h4M11 18.4h2"/><path d="M9 9c1.2 0 2.2.3 3 .9.8-.6 1.8-.9 3-.9v4c-1.2 0-2.2.3-3 .9-.8-.6-1.8-.9-3-.9Z"/>',
  key:'<circle cx="8" cy="9.2" r="4.8"/><path d="m11.5 12.8 7.5 7.5 2-2-2-2 1.3-1.3-2.7-2.7-1.3 1.3-2.9-2.9"/><circle cx="6.8" cy="8.1" r=".5"/>',
  library:'<path d="m2.5 8 9.5-5 9.5 5ZM3 21h18M5 18h14M6 10v6M10 10v6M14 10v6M18 10v6"/>',
  terminal:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4M8 8h8M8 11h5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l3.7 2.3"/>',
  chat:'<path d="M21 11a8.4 8.4 0 0 1-9 8 10 10 0 0 1-3.7-.6L3 20l1.2-4.5A7.4 7.4 0 0 1 3 11c0-4.4 4-8 9-8s9 3.6 9 8Z"/><path d="M8 10h8M8 13h5"/>',
  spark:'<path d="m10 3 2.1 5.9L18 11l-5.9 2.1L10 19l-2.1-5.9L2 11l5.9-2.1ZM19 2l.8 2.2L22 5l-2.2.8L19 8l-.8-2.2L16 5l2.2-.8Z"/>',
  settings:'<path d="M3 6h6m4 0h8M3 12h12m4 0h2M3 18h4m4 0h10"/><circle cx="11" cy="6" r="2"/><circle cx="17" cy="12" r="2"/><circle cx="9" cy="18" r="2"/>',
  right:'<path d="m9 5 7 7-7 7"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  tick:'<path d="m4 12 5.5 5.5L20 7"/>',
  pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/>',
  source:'<path d="m9.4 14.6 5.2-5.2M13.1 7.2l2.2-2.3a4.1 4.1 0 0 1 5.8 5.8l-2.5 2.5a4.1 4.1 0 0 1-5.8 0m-1.9 3.6-2.2 2.3a4.1 4.1 0 1 1-5.8-5.8l2.5-2.5a4.1 4.1 0 0 1 5.8 0"/>',
  yes:'<path d="M7 10 12 3c2 0 2 2 1.8 3.2l-.5 3H19a2 2 0 0 1 2 2.4l-1.4 7.1a2 2 0 0 1-2 1.6L7 20ZM3 10h4v10H3Z"/>',
  no:'<path d="m7 14 5 7c2 0 2-2 1.8-3.2l-.5-3H19a2 2 0 0 0 2-2.4l-1.4-7.1a2 2 0 0 0-2-1.6L7 4ZM3 4h4v10H3Z"/>'
};
function icon(type, cls='icon') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  for (const [key,value] of Object.entries({viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':'1.65','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true','class':cls})) svg.setAttribute(key,value);
  svg.innerHTML = shapes[type] || shapes.book;
  return svg;
}
function node(tag, cls='', ...children) {
  const el=document.createElement(tag);
  if (cls) el.className=cls;
  el.append(...children.filter(child=>child!==null && child!==undefined));
  return el;
}
function text(tag, value, cls='') {return node(tag, cls, String(value??''));}
function action(label, fn, cls='secondary', glyph) {
  const b=node('button',cls,glyph?icon(glyph):null,label);
  b.type='button'; b.addEventListener('click',fn); return b;
}
function link(label,href,cls='') {
  const el=node('a',cls,label); el.href=href; return el;
}
function external(label,url,cls='') {
  try {
    const parsed=new URL(url);
    if (!['https:','http:'].includes(parsed.protocol)) return null;
    return link(label,parsed.href,cls);
  } catch { return null; }
}
function preference(key,fallback) {try{return sessionStorage.getItem('bh-'+key)||fallback;}catch{return fallback;}}
function remember(key,value) {try{sessionStorage.setItem('bh-'+key,value);}catch{/* storage is optional */}}
async function request(path,body) {
  const res=await fetch(path,body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  let data; try {data=await res.json();} catch {data={};}
  if(!res.ok) throw Error(data.error || 'Vi fikk ikke kontakt med tjenesten. Prøv igjen.');
  return data;
}
const homeURL=()=>libraryPath;
const catURL=id=>libraryPath+'/c/'+encodeURIComponent(id);
const guideURL=id=>libraryPath+'/g/'+encodeURIComponent(id);
const workCount=n=>n+' '+(n===1?'veiledning':'veiledninger');
const categoryOf=id=>state.categories.find(c=>c.id===id);
function pictType(cat={}) {
  const t=(String(cat.id)+' '+String(cat.title)).toLowerCase();
  if(/utskrift|kopier|skann|print/.test(t))return 'print';
  if(/nett|wifi|wi-fi|trådløs/.test(t))return 'wifi';
  if(/meråpent|merapent/.test(t))return 'key';
  if(/automat|selvbetjen/.test(t))return 'terminal';
  if(/lånekort|lån|lanekort|reserv/.test(t))return 'card';
  if(/app|bibliofil/.test(t))return 'apps';
  if(/bok|bøk|lyd|les/.test(t))return 'book';
  if(/tid/.test(t))return 'clock';
  return 'library';
}
function pict(cat) {const type=pictType(cat);return node('span','pict t-'+type,icon(type));}
function showError(message,heading='Vi kunne ikke hente veiledningene') {
  main.replaceChildren(node('section','screen-error',text('h1',heading),text('p',message),link('Til forsiden','/','secondary'),action('Prøv igjen',()=>location.reload())));
}
function libraryName(){return state.library?.name || 'biblioteket';}
function crumb(cat,guide) {
  const c=node('nav','crumb',link('Finn hjelp',homeURL())); c.setAttribute('aria-label','Brødsmulesti');
  if(cat)c.append(icon('right'),guide?link(cat.title,catURL(cat.id)):text('span',cat.title));
  if(guide)c.append(icon('right'),text('span','Veiledning'));
  return c;
}
function delayedStatus(el,message){el.replaceChildren(text('p',message,'inline-error'));}
function helpBox(){
  const contact=external('Kontakt biblioteket',state.library?.contactUrl,'secondary');
  return node('aside','help-box',icon('chat'),node('div','',text('h2','Trenger du mer hjelp?'),text('p','Bibliotekansatte kan hjelpe deg videre hvis du står fast.')),contact||action('Om biblioteket',showAbout));
}
function selectField(label,options,key,defaultValue){
  const sel=node('select'); sel.id='bh-'+key;
  for(const [value,name] of options){const opt=text('option',name);opt.value=value;sel.append(opt);}
  const chosen=preference(key,defaultValue); if(options.some(pair=>pair[0]===chosen))sel.value=chosen;
  sel.addEventListener('change',()=>remember(key,sel.value)); return node('label','',label,sel);
}
function hero(){
  const title=node('h1','', 'Hva trenger du',node('br'),text('em','hjelp med?'));
  const form=node('form','searchbox');form.id='question-form';
  const label=text('label','Spørsmål til BibliotekHjelp','sr');label.htmlFor='question';
  const input=node('input'); input.type='text';input.name='question';input.id='question';input.required=true;input.minLength=2;input.maxLength=500;input.placeholder='Skriv spørsmålet ditt her …';input.autocomplete='off';input.setAttribute('aria-describedby','question-hint');
  const send=node('button','ask-btn',icon('spark'),'Spør');send.type='submit';send.setAttribute('aria-label','Still spørsmål om '+libraryName());
  form.append(label,input,send);
  const hint=text('div','Ikke skriv navn, lånenummer eller andre personopplysninger.','search-hint');hint.id='question-hint';
  const setting=node('details','answer-settings',node('summary','',icon('settings'),'Språk og enhet'),node('div','fields',selectField('Svar på',[['auto','Samme språk som spørsmålet'],['nb','Norsk bokmål'],['nn','Norsk nynorsk'],['en','English'],['pl','Polski']],'language','auto'),selectField('Jeg bruker',[['','Velg ved behov'],['phone','Mobil'],['tablet','Nettbrett'],['computer','Datamaskin']],'device','')));
  const photo=node('div','hero-photo');photo.setAttribute('role','img');photo.setAttribute('aria-label','En rød leselampe over en åpen bok på et bibliotek');
  form.addEventListener('submit',e=>{e.preventDefault();ask(input.value);});
  const examples=node('div','tips');examples.setAttribute('aria-label','Forslag til spørsmål');
  const chosen=[];
  for(const type of ['print','card','apps','key','wifi']){
    const cat=state.categories.find(c=>pictType(c)===type);
    const candidates=cat ? state.guides.filter(x=>x.category===cat.id && x.title.length<=46):[];
    const preferred=type==='print' ? (heuristicDevice()==='computer'?'skriv-ut-pc':'skriv-ut-mobil') : type==='card' ? 'skaff-lanekort' : '';
    const g=candidates.find(x=>x.id===preferred) || candidates.find(x=>x.title.endsWith('?')) || candidates[0];
    if(g&&!chosen.includes(g.title))chosen.push(g.title);
    if(chosen.length===2)break;
  }
  for (const q of chosen)examples.append(action(q,()=>{input.value=q;ask(q,false);},'chip'));
  return node('section','hero',node('div','hero-copy',title,text('p','Spør om lån, apper og praktiske tjenester hos '+libraryName()+'.'),form,hint,examples,setting),photo);
}
function topicSection(){
  const section=node('section','block');section.id='tema';section.setAttribute('aria-labelledby','topics-title');
  const h=text('h2','Utforsk temaer');h.id='topics-title';
  section.append(node('div','block-heading',h,text('span',workCount(state.guides.length),'count')));
  const grid=node('div',state.categories.length===6?'topics six-topics':'topics');
  for (const cat of state.categories){
    const count=state.guides.filter(g=>g.category===cat.id).length;
    const a=link('',catURL(cat.id),'topic');
    a.append(node('span','topic-top',pict(cat),icon('right','chevron topic-open')),text('h3',cat.title),text('small',workCount(count)));
    grid.append(a);
  }
  section.append(grid);
  if(!state.categories.length)section.append(text('p','Biblioteket har foreløpig ingen publiserte temaer.','empty'));
  return section;
}
const programUrl = 'https://bibliotek.karmoy.kommune.no/nb/arrangementer';
const programBranches = [
  {id:'kopervik',name:'Kopervik'}, {id:'norheim',name:'Norheim'},
  {id:'akrehamn',name:'Åkrehamn'}, {id:'skudeneshavn',name:'Skudeneshavn'}
];
const eventFormats = {};
function formatEventDate(date,options){
  const key=JSON.stringify(options);
  eventFormats[key] ||= new Intl.DateTimeFormat('nb-NO',{...options,timeZone:'Europe/Oslo'});
  return eventFormats[key].format(date);
}
function eventDate(value,dateOnly=false){
  if(typeof value!=='string' || !value)return null;
  const date=dateOnly || /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(value.slice(0,10)+'T12:00:00Z') : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}
function isProgramUrl(url){
  return typeof url==='string' && url.split(/[?#]/,1)[0].replace(/\/$/,'')===programUrl;
}
function programLink(){
  return link('Se kommende arrangementer',libraryPath+'#arrangementer','primary event-program');
}
function calendarWebLink(label,href,cls=''){
  let url;
  try{url=new URL(href);}catch{return null;}
  if(!['http:','https:'].includes(url.protocol) || url.username || url.password)return null;
  const a=link(label,url.href,cls);
  if(url.origin!==location.origin){
    a.target='_blank';
    a.rel='noopener noreferrer';
  }
  return a;
}
function registrationLink(event){
  const booking=event.booking;
  if(!booking || typeof booking.href!=='string')return null;
  const href=booking.href.trim();
  if(booking.kind==='web'){
    const label=event.registrationType==='ticket'?'Hent billetter':'Til påmelding';
    return calendarWebLink(label,href,'event-booking');
  }
  if(booking.kind==='email' && /^mailto:[^\s@,;?&#]+@[^\s@,;?&#]+$/i.test(href)){
    return link('Meld deg på via e-post',href,'event-booking');
  }
  if(booking.kind==='phone' && /^tel:\+?[0-9(). -]+$/i.test(href)){
    return link('Ring for påmelding',href,'event-booking');
  }
  return null;
}
function eventCard(event,branchNames,stale){
  const dayOnly=event.dateOnly===true || /^\d{4}-\d{2}-\d{2}$/.test(event.start);
  const start=eventDate(event.start,dayOnly);
  if(!start || !event.title || !event.id)return null;
  const end=eventDate(event.end,dayOnly);
  const fullDate={day:'numeric',month:'long',year:'numeric'};
  const startText=formatEventDate(start,fullDate);
  const time={hour:'2-digit',minute:'2-digit'};
  const timing=[];
  if(!dayOnly)timing.push('kl. '+formatEventDate(start,time));
  if(end && end>start){
    const sameDay=formatEventDate(end,fullDate)===startText;
    if(!sameDay)timing.push('til '+formatEventDate(end,fullDate)+(dayOnly?'':' kl. '+formatEventDate(end,time)));
    else if(!dayOnly)timing[0]+='–'+formatEventDate(end,time);
  }
  const badge=node('span','event-date',text('b',formatEventDate(start,{day:'2-digit'})),text('span',formatEventDate(start,{month:'short'}).replace(/\.$/,'')));
  badge.setAttribute('aria-hidden','true');
  const weekday=text('span',formatEventDate(start,{weekday:'long'}));
  weekday.setAttribute('aria-hidden','true');
  const calendar=node('time','event-when',text('span',startText,'sr'),weekday);
  if(formatEventDate(start,{year:'numeric'})!==formatEventDate(new Date(),{year:'numeric'}))calendar.append(' '+formatEventDate(start,{year:'numeric'}));
  calendar.dateTime=event.start;
  if(timing.length)calendar.append(' · '+timing.join(' '));
  const venue=event.venue || branchNames.get(event.branch);
  const status=event.status==='cancelled'?'Avlyst':event.status==='soldOut'?'Utsolgt':'';
  const eventLink=link('Se arrangement',libraryPath+'/arrangement/'+encodeURIComponent(event.id),'event-link');
  const dateLabel=startText+(dayOnly?'':' kl. '+formatEventDate(start,time));
  eventLink.setAttribute('aria-label','Se arrangement, '+event.title+', '+dateLabel);
  const booking=status || stale ? null : registrationLink(event);
  if(booking)booking.setAttribute('aria-label',booking.textContent+', '+event.title+', '+dateLabel);
  const official=typeof event.url==='string' && event.url.startsWith(programUrl+'/')
    ? calendarWebLink('Bibliotekets side',event.url,'event-official') : null;
  if(official)official.setAttribute('aria-label','Se '+event.title+' på bibliotekets nettsted, '+dateLabel);
  const registrationHint=!status && !stale && event.registrationRequired && !booking;
  const hint=event.registrationType==='ticket'?'Se arrangementsdetaljene for billettinformasjon.':'Se arrangementsdetaljene for informasjon om påmelding.';
  return node('li','event-card',node('div','event-top',badge,calendar),status?text('span',status,'event-status'):null,text('h3',event.title),
    event.summary?text('p',event.summary,'event-summary'):null,
    venue?node('p','event-place',icon('pin'),venue):null,
    registrationHint?text('p',hint,'event-registration-hint'):null,
    node('div','event-actions',eventLink,booking,official));
}
function eventFeed(){
  const section=node('section','block event-feed');section.id='arrangementer';section.setAttribute('aria-labelledby','events-heading');
  const heading=text('h2','Arrangementer');heading.id='events-heading';
  const select=node('select');select.id='event-branch';select.setAttribute('aria-controls','event-results');
  const label=text('label','Avdeling');label.htmlFor=select.id;
  const branches=new Map();
  function setBranches(list,preferred){
    branches.clear();
    const all=text('option','Alle avdelinger');all.value='';
    select.replaceChildren(all);
    for(const branch of list){
      if(!branch?.id || !branch.name || branches.has(branch.id))continue;
      branches.set(branch.id,branch.name);
      const option=text('option',branch.name);option.value=branch.id;select.append(option);
    }
    select.value=branches.has(preferred)?preferred:'';
  }
  const initialBranch=new URL(location.href).searchParams.get('filial');
  setBranches(programBranches,initialBranch);
  const subtitle=text('p','Kommende arrangementer på Karmøy folkebibliotek.','event-subtitle');
  section.append(node('div','event-heading',node('div','',heading,subtitle),node('div','event-filter',label,select)));
  const results=node('div');results.id='event-results';
  const notice=node('p','event-notice');notice.setAttribute('role','status');
  const source=node('div','event-source');
  section.append(notice,results,source);
  let feed=null,limit=3,nearby=!('IntersectionObserver' in window),loading=false,attempted=false;
  const sourceLink=(url)=>calendarWebLink('Hele programmet hos biblioteket',url) || calendarWebLink('Hele programmet hos biblioteket',programUrl);
  const showSource=()=>source.replaceChildren(sourceLink(feed?.moreUrl || feed?.sourceUrl || programUrl));
  function render(){
    if(!feed)return;
    const matching=feed.events.filter(e=>e && (!select.value || e.branch===select.value || (Array.isArray(e.branchIds)&&e.branchIds.includes(select.value))));
    const shown=matching.slice(0,limit).map(e=>eventCard(e,branches,feed.stale));
    const count=matching.length;
    const updated=eventDate(feed.updatedAt);
    const stamp=updated?' '+formatEventDate(updated,{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
    let message=feed.stale?'Viser sist hentede program'+stamp+'. Endringer kan mangle. ':'';
    if(count){
      const totalText = count===1 ? '1 arrangement' : count+' arrangementer';
      message+=(shown.length<count ? 'Viser '+shown.length+' av '+totalText : totalText)+(feed.hasMore?' i utvalget. Hele programmet finnes hos biblioteket.':'.');
    }
    else if(feed.hasMore)message+='Ingen arrangementer for dette valget i utvalget. Se hele programmet hos biblioteket.';
    else if(feed.stale)message+='Det er ingen kommende arrangementer for dette valget i den lagrede oversikten.';
    else message+='Ingen kommende arrangementer er oppført'+(select.value?' for '+branches.get(select.value):'')+'.';
    notice.textContent=message;notice.classList.toggle('stale',Boolean(feed.stale));
    results.replaceChildren();
    if(count){
      const list=node('ul','event-list',...shown);
      results.append(list);
      if(count>limit){
        const more=action('Vis flere arrangementer',()=>{
          const oldLimit=limit;limit+=3;render();
          results.querySelectorAll('.event-link')[oldLimit]?.focus();
        },'secondary event-more');
        results.append(more);
      }
    }
    showSource();
  }
  select.addEventListener('change',()=>{
    limit=3;
    const url=new URL(location.href);
    url.pathname=libraryPath;
    if(select.value)url.searchParams.set('filial',select.value);else url.searchParams.delete('filial');
    url.hash='arrangementer';history.replaceState(history.state,'',url);
    render();
  });
  function cleanup(){
    observer?.disconnect();
    document.removeEventListener('visibilitychange',maybeLoad);
  }
  async function maybeLoad(){
    if(document.hidden || !nearby || loading || attempted || !section.isConnected)return;
    attempted=true;loading=true;results.setAttribute('aria-busy','true');results.replaceChildren();
    notice.textContent='Henter arrangementer …';
    try{
      const next=await request(apiPath+'/events');
      if(!Array.isArray(next.events))throw Error('Ukjent svarformat');
      if(!section.isConnected)return;
      if(Array.isArray(next.branches) && next.branches.length){
        setBranches(next.branches,new URL(location.href).searchParams.get('filial'));
      }
      feed={...next,events:next.events.filter(e=>e?.id && e.title && eventDate(e.start,e.dateOnly===true))};
      render();cleanup();
    }catch{
      if(!section.isConnected)return;
      notice.textContent='Vi kunne ikke hente arrangementene. Prøv igjen eller åpne bibliotekets program.';
      results.replaceChildren(action('Prøv igjen',()=>{attempted=false;maybeLoad();},'secondary'));showSource();
    }finally{
      loading=false;results.removeAttribute('aria-busy');
    }
  }
  const observer='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
    nearby=entries.some(entry=>entry.isIntersecting);
    if(nearby)maybeLoad();
  },{rootMargin:'180px'}) : null;
  notice.textContent='Henter arrangementer …';showSource();
  observer?.observe(section);
  document.addEventListener('visibilitychange',maybeLoad);
  if(!observer)queueMicrotask(maybeLoad);
  return section;
}
function home(){
  const slot=node('div');slot.id='response';slot.setAttribute('aria-live','polite');slot.setAttribute('aria-atomic','false');
  const sections=[hero(),slot];
  if(libraryId==='karmoy')sections.push(eventFeed());
  sections.push(topicSection(),helpBox());main.replaceChildren(...sections);
  document.getElementById('home-nav').setAttribute('aria-current','page');
  document.title='BibliotekHjelp – '+libraryName();
  if(location.hash==='#tema' || (libraryId==='karmoy' && location.hash==='#arrangementer')){
    requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView());
  }
}
function guideLink(g){
  const a=link('',guideURL(g.id),'guide-link');
  const steps=Array.isArray(g.steps)?g.steps.length:0;
  const cat=categoryOf(g.category);
  const meta=[cat?.title,steps?steps+' steg':null].filter(Boolean).join(' · ');
  a.append(pict(cat),node('span','',text('strong',g.title),text('span',meta,'guide-meta')),icon('right','chevron'));return a;
}
function categoryPage(){
  const cat=categoryOf(routeId);
  if(!cat){showError('Temaet kan ha blitt slettet. Du finner gjeldende temaer på forsiden.','Temaet er ikke tilgjengelig');return;}
  const guides=state.guides.filter(g=>g.category===cat.id);
  const list=node('div','guide-list',...guides.map(guideLink));
  main.replaceChildren(crumb(cat),node('section','subpage',node('header','page-head',pict(cat),text('h1',cat.title),cat.description?text('p',cat.description):null),guides.length?list:text('p','Det finnes ingen publiserte veiledninger i dette temaet ennå.','empty')),helpBox());
  document.getElementById('topics-nav').setAttribute('aria-current','page');
  document.title=cat.title+' – '+libraryName()+' – BibliotekHjelp';
}
function mediaFigure(item){
  if(!item?.id)return null;
  const url=apiPath+'/media/'+encodeURIComponent(item.id);
  const name=item.alt || item.name || 'Vedlegg';
  if(String(item.mime).startsWith('image/')){
    const img=node('img');img.alt=name;img.src=url;img.loading='lazy';img.decoding='async';
    return node('figure','guide-media',img,item.alt?text('figcaption',item.alt):null);
  }
  if(String(item.mime).startsWith('video/')){
    const video=node('video');video.src=url;video.controls=true;video.preload='metadata';video.setAttribute('playsinline','');video.setAttribute('aria-label',name);
    return node('figure','guide-media',video,text('figcaption',name));
  }
  return node('p','guide-media',link('Åpne '+name,url,'secondary'));
}
function guideMedia(guide,id){
  return [...(guide.media||[]),...state.media].find(m=>m.id===id);
}
function stepPanel(g){
  const steps=g.steps || [];if(!steps.length)return null;
  const panel=node('section','step-panel');panel.tabIndex=-1;
  let current=0;
  function render(focus=false){
    const step=steps[current], title=text('h3',step.title || 'Steg '+(current+1));
    title.tabIndex=-1;
    const progress=node('progress');progress.max=steps.length;progress.value=current+1;progress.setAttribute('aria-label','Fremdrift i veiledningen');
    const prev=action('Forrige',()=>{if(current>0){current--;render(true);}},'');prev.disabled=current===0;
    const next=action('Neste steg',()=>{if(current<steps.length-1){current++;render(true);}},'next');
    const c=node('div','step-buttons',prev,current<steps.length-1?next:action('Til vurderingen',()=>{const vote=main.querySelector('.vote h2');if(vote){vote.focus();vote.scrollIntoView({block:'center'});}},'next'));
    panel.replaceChildren(node('div','step-head',text('h2','Steg for steg'),text('span',(current+1)+' av '+steps.length)),progress,title,text('p',step.text,'rich'));
    const figure=step.mediaId?mediaFigure(guideMedia(g,step.mediaId)):null;
    if(figure)panel.append(figure);
    panel.append(c);
    if(focus)title.focus({preventScroll:true});
  }
  render();return panel;
}
function voting(gid){
  const key=gid || 'ask-'+state.lastQuestion;
  const panel=node('section','vote');
  const h=text('h2','Fikk du løst det du lurte på?');h.tabIndex=-1;
  const controls=node('div','feedback-actions');
  const status=node('div');status.setAttribute('aria-live','polite');
  async function save(outcome){
    if(state.votes.has(key))return;
    controls.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{
      await request(apiPath+'/feedback',{guideId:gid||undefined,outcome});
      state.votes.add(key);controls.replaceChildren();status.replaceChildren(text('p','Takk! Vurderingen er registrert.','confirmation'));
      if(outcome==='no')status.append(action('Fortell hva som manglet',()=>showFeedback(gid),'textbutton'),external('Kontakt biblioteket',state.library?.contactUrl,'secondary')||'');
    }catch(e){controls.querySelectorAll('button').forEach(b=>b.disabled=false);delayedStatus(status,e.message);}
  }
  if(state.votes.has(key))status.append(text('p','Du har vurdert denne veiledningen.','confirmation'));
  else controls.append(action('Ja',()=>save('yes'),'feedback-btn','yes'),action('Nei',()=>save('no'),'feedback-btn','no'));
  panel.append(h,controls,status);return panel;
}
function guidePage(){
  const g=state.guides.find(guide=>guide.id===routeId);
  if(!g){showError('Veiledningen kan ha blitt avpublisert. Finn en annen veiledning eller kontakt biblioteket.','Veiledningen er ikke tilgjengelig');return;}
  const cat=categoryOf(g.category);
  const side=node('aside','guide-side',icon('source'),text('h2','Om veiledningen'),text('p',libraryName()));
  const source=external(g.sourceTitle || 'Åpne kilden',g.sourceUrl);
  if(source)side.append(node('p','','Kilde: ',source));
  side.append(text('p',g.reviewed?'Kvalitetssikret av biblioteket.':'Pilotinnhold. Denne veiledningen er ennå ikke kvalitetssikret av biblioteket.'));
  const report=action('Meld fra om en feil',()=>showFeedback(g.id),'textbutton');side.append(report);
  const content=node('div','',text('p',g.answer,'guide-body'));
  if(libraryId==='karmoy' && isProgramUrl(g.sourceUrl))content.append(programLink());
  const steps=stepPanel(g);if(steps)content.append(steps);
  const inSteps=new Set((g.steps||[]).map(s=>s.mediaId).filter(Boolean));
  const extra=(g.media||[]).filter(m=>!inSteps.has(m.id)).map(mediaFigure).filter(Boolean);
  if(extra.length)content.append(node('section','guide-section',text('h2','Bilder og vedlegg'),...extra));
  content.append(voting(g.id));
  main.replaceChildren(crumb(cat,g),node('article','subpage',node('header','page-head',pict(cat),text('h1',g.title)),node('div','guide-layout',content,side)),helpBox());
  document.getElementById('topics-nav').setAttribute('aria-current','page');
  document.title=g.title+' – '+libraryName()+' – BibliotekHjelp';
  request(apiPath+'/events',{kind:'view',guideId:g.id,category:g.category}).catch(()=>{});
}
function heuristicDevice(){
  return /iPad|Tablet/i.test(navigator.userAgent)?'tablet':/Mobile|Android|iPhone/i.test(navigator.userAgent)?'phone':'computer';
}
async function ask(question,followup=state.followup){
  const value=String(question||'').trim(),slot=document.getElementById('response');
  if(state.pending || !slot)return;
  if(value.length<2 || value.length>500){const field=document.getElementById('question');field.setCustomValidity('Skriv et spørsmål på mellom 2 og 500 tegn.');field.reportValidity();field.setCustomValidity('');return;}
  const input=document.getElementById('question');
  const previous=followup?state.lastQuestion:'';
  input.value=value;state.pending=true;
  const submit=document.querySelector('#question-form button');submit.disabled=true;submit.textContent='Søker …';
  slot.setAttribute('aria-busy','true');
  slot.replaceChildren(node('div','answer',text('p','Leter i bibliotekets veiledninger …')));
  try{
    const data=await request('/api/ask',{library:libraryId,question:value,device:preference('device','')||heuristicDevice(),language:preference('language','auto'),previous:previous||undefined});
    state.lastQuestion=previous?(previous+' '+value).slice(-500):value;
    state.followup=false;
    const box=node('section','answer',node('div','answer-head',icon('chat'),text('h2','Svar fra BibliotekHjelp')),text('p',value,'repeat-question'),text('div',data.answer,'answer-text'));
    box.tabIndex=-1;box.querySelector('.answer-text').lang=data.language || 'nb';
    const relevant=(data.guides||[]).map(item=>state.guides.find(g=>g.id===item.id)).filter(Boolean);
    if(libraryId==='karmoy' && (relevant.some(g=>isProgramUrl(g.sourceUrl)) || (data.sources||[]).some(s=>isProgramUrl(s.url)))){
      box.append(programLink());
    }
    if (relevant.length){
      const intro=text('h3',relevant.length===1?'Åpne veiledningen':'Relevante veiledninger');intro.lang='nb';intro.className='links-heading';
      const links=node('div','guide-list',...relevant.map(guideLink));links.lang='nb';box.append(intro,links);
      const first=relevant[0];const firstMedia=first.media?.[0]||guideMedia(first,first.steps?.find(s=>s.mediaId)?.mediaId);
      const fig=mediaFigure(firstMedia);if(fig)box.append(fig);
      if(relevant.some(g=>!g.reviewed)){const note=text('p','Pilotinnholdet er ennå ikke kvalitetssikret av biblioteket.','guide-meta');note.lang='nb';box.append(note);}
    }
    const sources=(data.sources||[]).map(s=>external(s.title||'Kilde',s.url)).filter(Boolean);
    if(sources.length){box.append(node('div','source-list',text('strong',sources.length===1?'Kilde':'Kilder'),...sources));}
    if(data.followup||data.choices?.length){
      state.followup=true;
      if(data.followup)box.append(text('p',data.followup,'follow'));
      const choices=node('div','tips',...(data.choices||[]).map(q=>action(q,()=>ask(q,true),'chip')));
      choices.lang=data.language || 'nb';box.append(choices);
      if(!data.choices?.length)box.append(action('Svar på oppfølgingsspørsmålet',()=>{input.value='';input.focus();},'secondary'));
    }
    if(data.mode==='staff'){
      const contact=external('Kontakt biblioteket',state.library?.contactUrl,'secondary');if(contact)box.append(contact);
    }
    if(data.mode!=='clarify')box.append(voting(relevant[0]?.id));
    box.append(action('Still et nytt spørsmål',()=>{state.followup=false;state.lastQuestion='';input.value='';input.focus();},'textbutton'));
    slot.replaceChildren(box); box.focus({preventScroll:true});box.scrollIntoView({block:'start'});
  }catch(e){
    const msg=node('div','answer',text('h2','Spørsmålet kunne ikke besvares'),text('p',e.message,'inline-error'),link('Bla i veiledningene','#tema','secondary'));
    slot.replaceChildren(msg); msg.scrollIntoView({block:'nearest'});
  }finally{
    slot.setAttribute('aria-busy','false');state.pending=false;submit.replaceChildren(icon('spark'),'Spør');
  }
}
function showDialog(title,...children){
  if(dialog.open)dialog.close();
  const heading=text('h2',title);heading.id='dialog-title';
  const close=action('',()=>dialog.close(),'close','close');close.setAttribute('aria-label','Lukk');
  dialogBody.replaceChildren(node('div','dialog-inner',node('div','dialog-head',heading,close),...children));
  dialog.showModal();
}
function showLibraries(){
  if(!state.libraries.length){showDialog('Velg bibliotek',text('p','Vi kunne ikke hente listen over bibliotek.'),action('Prøv igjen',()=>location.reload()));return;}
  const list=node('div','dialog-options');
  for (const lib of state.libraries){
    const b=action(lib.name,()=>{remember('library',lib.id);if(lib.id===libraryId){dialog.close();return;}location.assign('/l/'+encodeURIComponent(lib.id));},'option','pin');
    b.setAttribute('aria-pressed',String(lib.id===libraryId));
    if(lib.id===libraryId)b.append(icon('tick','icon tick'));
    list.append(b);
  }
  showDialog('Velg bibliotek',list,state.library? action('Åpningstider og kontakt for '+libraryName(),showAbout,'textbutton'):null);
}
function showAbout(){
  if(!state.library){showLibraries();return;}
  const l=state.library,details=node('div','');
  if(l.hours)details.append(text('p',l.hours,'rich'));
  if(l.phone)details.append(text('p','Telefon '+l.phone));
  const links=[external('Se åpningstider',l.hoursUrl),external('Kontakt biblioteket',l.contactUrl),external('Bibliotekets nettsted',l.website)].filter(Boolean);
  details.append(node('div','links',...links));
  if(!links.length&&!l.hours)details.append(text('p','Spør i skranken for oppdaterte åpningstider og lokale tjenester.'));
  details.append(text('p','Pilotinnhold er basert på oppgitte kilder. Hver veiledning viser om biblioteket har kvalitetssikret den.','notice'));
  details.append(node('div','links',link('Før implementering','/for-implementering')));
  showDialog(l.name,details);
}
function showFeedback(guideId){
  if(!state.library){showDialog('Gi tilbakemelding',text('p','Åpne et bibliotek for å sende en tilbakemelding.'));return;}
  const form=node('form');
  const type=node('select');for(const label of ['Forslag til forbedring','Feil i en veiledning','Jeg savner en veiledning','Annet'])type.append(text('option',label));
  if(guideId)type.value='Feil i en veiledning';
  const comment=node('textarea');comment.required=true;comment.maxLength=1200;comment.rows=4;comment.placeholder='Hva kan vi gjøre bedre?';comment.setAttribute('aria-describedby','feedback-note');
  const note=text('p','Unngå navn, kontaktopplysninger og lånenummer. Biblioteket kan ikke svare deg her.','muted');note.id='feedback-note';
  const submit=text('button','Send tilbakemelding','primary');submit.type='submit';
  const status=node('div');status.setAttribute('aria-live','polite');
  form.append(node('label','field','Hva gjelder det?',type),node('label','field','Din tilbakemelding',comment),note,submit,status);
  form.addEventListener('submit',async e=>{
    e.preventDefault();if(!comment.value.trim()){comment.setCustomValidity('Skriv en kort tilbakemelding.');comment.reportValidity();comment.setCustomValidity('');return;}
    submit.disabled=true;
    try{
      await request(apiPath+'/feedback',{guideId:guideId||undefined,outcome:'comment',type:type.value,comment:comment.value.trim()});
      form.replaceChildren(text('p','Takk! Tilbakemeldingen er sendt til biblioteket.','confirmation'),action('Lukk',()=>dialog.close()));
    }catch(err){submit.disabled=false;delayedStatus(status,err.message);}
  });
  showDialog('Gi tilbakemelding',form);
}
document.addEventListener('click',e=>{
  const btn=e.target.closest('[data-action]');if(!btn)return;
  if(btn.dataset.action==='libraries')showLibraries();
  else if(btn.dataset.action==='about')showAbout();
  else if(btn.dataset.action==='feedback')showFeedback(routeKind==='g'?routeId:null);
});
dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
async function start(){
  const listPromise=request('/api/libraries').then(d=>state.libraries=Array.isArray(d.libraries)?d.libraries:[]).catch(()=>{});
  try{
    const d=await request(apiPath);
    if(!d.library)throw Error('Biblioteket ble ikke funnet.');
    state.library=d.library;state.categories=(d.categories||[]).slice().sort((a,b)=>(a.position??999)-(b.position??999));state.guides=d.guides||[];state.media=d.media||[];
    remember('library',libraryId);
    document.getElementById('current-library').textContent=libraryName();
    document.querySelector('.library-button').setAttribute('aria-label','Velg bibliotek. Valgt: '+libraryName());
    document.getElementById('brand').href=homeURL();document.getElementById('home-nav').href=homeURL();
    document.getElementById('topics-nav').href=homeURL()+'#tema';
    if(libraryId==='karmoy'){
      const eventsNav=link('Arrangementer',homeURL()+'#arrangementer');
      document.getElementById('topics-nav').after(eventsNav);
    }
    if(routeKind==='c')categoryPage();else if(routeKind==='g')guidePage();else home();
  }catch(err){
    if(route.length===0)remember('library','karmoy');
    showError(err.message);
  }
  await listPromise;
}
start();
