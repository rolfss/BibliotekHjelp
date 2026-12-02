const $ = (selector, scope = document) => scope.querySelector(selector);
const app = $('#workspace');
const dialog = $('#dialog');
const safe = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const enc = encodeURIComponent;
const selected = (a, b) => a === b ? ' selected' : '';
const stamp = value => {
  if (!value) return '';
  const date = new Date(typeof value === 'number' && value < 1e11 ? value * 1000 : value);
  return isNaN(date) ? '' : date.toLocaleString('nb-NO', {dateStyle:'short',timeStyle:'short'});
};
function httpUrl(raw) {
  try { const u = new URL(raw); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; }
}
const api = async (path, options = {}) => {
  const init = {credentials:'same-origin', method:options.method || 'GET', headers:{Accept:'application/json'}};
  if ('body' in options) {
    if (options.body instanceof FormData) init.body = options.body;
    else { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(options.body); }
  }
  const response = await fetch(path, init);
  let result;
  try { result = await response.json(); } catch { result = {}; }
  if (!response.ok) {
    const err = new Error(result.error || result.message || (response.status === 401 ? 'Logg inn igjen for å fortsette.' : 'Forespørselen kunne ikke fullføres. Prøv igjen.'));
    err.status = response.status; throw err;
  }
  return result;
};
const post = (p,b={}) => api(p,{method:'POST',body:b});
const put = (p,b) => api(p,{method:'PUT',body:b});
const state = {me:null, lib:'', libraries:[], data:null, tab:'guides', edit:null};
const path = () => '/api/libraries/'+enc(state.lib);
const pubPath = (type,id) => '/l/'+enc(state.lib)+(type ? '/'+type+'/'+enc(id) : '');
const button = (action,label,css='',more='') => '<button type="button" data-do="'+action+'" class="'+css+'" '+more+'>'+safe(label)+'</button>';
const idAttr = id => 'data-id="'+safe(id)+'"';
const option = (value,label,match) => '<option value="'+safe(value)+'"'+selected(value,match)+'>'+safe(label)+'</option>';
const local = {get(k){try{return localStorage.getItem(k)}catch{return null}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
function message(text,bad=false) {
  const box = $('#notice'); box.textContent = text; box.hidden = false; box.classList.toggle('bad',bad);
  clearTimeout(message.timer); message.timer = setTimeout(()=>{box.hidden=true}, bad ? 9000 : 4600);
}
function openDialog(title,body) {
  $('#dialog-title').textContent=title; $('#dialog-content').innerHTML=body;
  if (!dialog.open) dialog.showModal();
  const err = document.createElement('p'); err.className='error-box'; err.hidden=true; err.dataset.dialogError='';err.setAttribute('role','alert'); $('#dialog-content').prepend(err);
}
function closeDialog(){if(dialog.open)dialog.close()}
$('#dialog-close').onclick=closeDialog;
function showError(error,within) {
  const text=error.message || 'Noe gikk galt. Prøv igjen.';
  if (dialog.open && dialog.contains(within)) { const target=$('[data-dialog-error]'); if(target){target.hidden=false;target.textContent=text;return;} }
  const inline = within?.closest('form')?.querySelector('[data-error]');
  if(inline){inline.hidden=false;inline.textContent=text} else message(text,true);
}
function bindBusy(el,task){
  if(el?.disabled)return;
  if(el)el.disabled=true;
  return Promise.resolve().then(task).catch(e=>showError(e,el)).finally(()=>{if(el)el.disabled=false});
}
const inlineError='<p class="error-box" role="alert" data-error hidden></p>';
const authLink=(flow,name)=>button('auth-flow',name,'text-btn','data-flow="'+flow+'"');
const searchParams=new URLSearchParams(location.search), secretParams=new URLSearchParams(location.hash.slice(1));
let authFlow=searchParams.get('flow') || 'login';
let mailToken=secretParams.get('token')||searchParams.get('token')||'';
let mailAddress=secretParams.get('email')||searchParams.get('email')||'';
if (mailToken) history.replaceState(null,'',location.pathname);
function authView() {
  state.edit=null;
  const me=state.me||{}, u=me.user;
  $('#signout').hidden=!u;
  if(u?.mustChange)authFlow='change';
  if(u && !u.mustChange && !u.libraries?.length && !['reset','verify','bootstrap'].includes(authFlow))authFlow='pending';
  const map={
    login:['Logg inn','Åpne arbeidsområdet for bibliotekansatte.','Logg inn'],
    register:['Opprett konto','Bruk e-postadressen du vil bruke som bibliotekansatt. En administrator gir deg tilgang til riktig bibliotek.','Opprett konto'],
    forgot:['Glemt passord','Skriv inn e-postadressen du bruker i BibliotekHjelp.','Send lenke'],
    reset:['Velg nytt passord','Skriv inn et nytt passord for kontoen.','Lagre nytt passord'],
    verify:['Bekreft e-postadressen','Skriv passordet du valgte da du opprettet kontoen.','Bekreft adresse'],
    bootstrap:['Start første administratorkonto','Bruk den forhåndsgodkjente e-postadressen og oppstartspassordet fra driftsansvarlig.','Start oppsett'],
    change:['Bytt oppstartspassord','Velg et personlig passord før du åpner arbeidsområdet.','Bytt passord'],
    pending:['Du er registrert','Be bibliotekets administrator gi tilgang til e-postadressen din. Last inn siden på nytt når tilgangen er klar.',''],
    sent:['Sjekk innboksen din','Hvis adressen kan brukes, får du en e-post med neste steg. Se også i søppelpost.','']
  };
  if(!Object.hasOwn(map,authFlow))authFlow='login';
  const [title,desc,label]=map[authFlow]; document.title=title+' · BibliotekHjelp';
  let inputs='';
  const emailValue=mailAddress||me.platformEmail||'';
  if(['login','register','forgot','bootstrap'].includes(authFlow)||(authFlow==='reset'&&!mailToken))inputs+='<label>E-postadresse<input name="email" type="email" autocomplete="username" value="'+safe(emailValue)+'" maxlength="254" required></label>';
  if(authFlow==='change')inputs+='<label>Nåværende passord<input name="currentPassword" type="password" autocomplete="current-password" required></label>';
  if(!['forgot','sent','pending'].includes(authFlow)){
    const fresh=['register','reset','change'].includes(authFlow);
    inputs+='<label>'+ (fresh?'Nytt passord':authFlow==='bootstrap'?'Midlertidig oppstartspassord':'Passord')+'<input name="password" type="password" autocomplete="'+(fresh?'new-password':'current-password')+'" '+(fresh?'minlength="12" ':'')+'maxlength="256" required></label>';
    if(fresh)inputs+='<p class="hint">Bruk minst 12 tegn. Flere ord er lette å huske.</p>';
  }
  let platform='';
  if(me.platformEnabled && ['register','forgot','bootstrap','reset'].includes(authFlow)){
    if(me.platformEmail)platform='<p class="callout">Bekreftet e-postadresse fra ChatGPT<br><strong>'+safe(me.platformEmail)+'</strong></p>';
    else if(!mailToken)platform='<div class="callout"><p>Du kan bekrefte e-postadressen med ChatGPT.</p><a href="/signin-with-chatgpt?return_to='+enc('/admin?flow='+(authFlow==='forgot'?'reset':authFlow))+'" target="_top">Bekreft e-postadresse med ChatGPT</a></div>';
  }
  const availableReset=authFlow==='forgot' && !me.mailEnabled;
  const resetHelp=me.platformEmail?authLink('reset','Velg nytt passord'):'<p class="hint">'+(me.platformEnabled?'Bekreft e-postadressen ovenfor for å velge et nytt passord.':'Kontakt den som drifter BibliotekHjelp. E-posttjenesten for tilbakestilling er utilgjengelig.')+'</p>';
  if(availableReset)inputs='';
  const links=authFlow==='login'?[authLink('forgot','Glemt passord?'),authLink('register','Opprett konto'),...(me.bootstrapAvailable?[authLink('bootstrap','Første oppsett')]:[])]:authFlow==='pending'?[button('reload','Oppdater tilgang','primary')]:authFlow==='change'?[]:[authLink('login','Til innlogging')];
  app.innerHTML='<section class="auth"><h1>'+safe(title)+'</h1><p>'+safe(desc)+'</p>'+platform+(availableReset?resetHelp:'')+(label&&!availableReset?'<form class="stack" data-form="auth">'+inlineError+inputs+'<button class="primary">'+safe(label)+'</button></form>':'')+'<div class="auth-links">'+links.join('')+'</div></section>';
}
async function submitAuth(form){
  const vals=Object.fromEntries(new FormData(form));
  if(mailToken&&['verify','reset','bootstrap'].includes(authFlow))vals.token=mailToken;
  const result=await post('/api/auth/'+authFlow,vals);
  if(authFlow==='forgot'&&result.platformVerified){authFlow='reset';mailAddress=vals.email;authView();return}
  if(['forgot','register','bootstrap'].includes(authFlow) && !result.user){
    if(result.message)message(result.message);
    state.me=await api('/api/auth/me');
    if(!state.me.user){authFlow=(authFlow==='register'&&state.me.platformEmail&&vals.email?.toLowerCase()===state.me.platformEmail.toLowerCase())?'login':'sent';authView();return;}
  }
  mailToken='';mailAddress='';authFlow='login'; if(result.message)message(result.message);
  await initialize();
}
async function initialize() {
  state.me=await api('/api/auth/me');
  const u=state.me.user;
  $('#signout').hidden=!u;
  if(!u||u.mustChange||(!u.libraries?.length&&!u.owner)||['verify','reset','bootstrap'].includes(authFlow)){authView();return}
  const firstLibrary=u.libraries?.includes('karmoy') ? 'karmoy' : u.libraries?.[0];
  state.libraries=firstLibrary ? (await api('/api/libraries/'+enc(firstLibrary)+'/workspaces')).libraries : [];
  const mine=state.libraries.filter(x=>(u.libraries||[]).includes(x.id));
  if(!mine.length){app.innerHTML='<section class="auth"><h1>Ditt bibliotek</h1><p>Kontoen har ingen aktive biblioteker.</p>'+(u.owner?button('new-library','Legg til bibliotek','primary'):'')+'</section>';return}
  const wanted=state.lib||local.get('bh.admin.library');
  state.lib=(mine.find(x=>x.id===wanted)||mine[0]).id;
  await refresh();
}
async function refresh(){
  const id=state.lib;const data=await api(path()+'/admin'); if(id!==state.lib)return;
  state.data=data; dashboard();
}
function dashboard(){
  state.edit=null; const d=state.data,l=d.library,u=state.me.user;
  const guideCount=d.guides.length;
  document.title=l.name+' · For ansatte · BibliotekHjelp';
  const introKey='bh.admin.intro.'+u.id;
  const tabs=[['guides','Veiledninger'],['qr','QR-koder'],['stats','Statistikk og innspill'],['settings','Biblioteket']];
  app.innerHTML='<div class="hero"><div><h1>Arbeidsområdet</h1><p>'+safe(l.name)+' · <a href="'+pubPath()+'">Åpne publikumssiden</a></p></div><label>Velg bibliotek<select id="library-select">'+state.libraries.filter(x=>u.libraries.includes(x.id)).map(x=>option(x.id,x.name,state.lib)).join('')+'</select></label></div>'+
    (!local.get(introKey)?'<div class="intro"><div><strong>Velkommen til arbeidsområdet</strong><p>Åpne en veiledning, rediger svaret og velg «Publiser». Utkast lagres mens du skriver. <a href="/adminveiledning">Se hurtigguiden</a>.</p></div>'+button('hide-intro','Lukk','','aria-label="Lukk introduksjonen"')+'</div>':'')+
    '<nav class="tabs" aria-label="Arbeidsområdet">'+tabs.map(([id,title])=>button('tab',title,'','data-tab="'+id+'"'+(id===state.tab?' aria-current="page"':''))).join('')+'</nav><section id="tab-content"></section>';
  $('#library-select').onchange=async e=>{const old=state.lib;state.lib=e.target.value;local.set('bh.admin.library',state.lib);try{await refresh()}catch(err){state.lib=old;dashboard();message(err.message,true)}};
  if(state.tab==='guides')guideTab(guideCount);
  else if(state.tab==='qr')qrTab();
  else if(state.tab==='stats')statsTab();
  else settingsTab();
}
const guideDraft=g=>g.draft||g.published||{};
const categoryName=id=>state.data.categories.find(c=>c.id===id)?.title||'Uten kategori';
function guideTab(n){
  const area=$('#tab-content');area.innerHTML='<div class="section-head"><div><h2>Veiledninger</h2><p>'+n+' '+(n===1?'veiledning':'veiledninger')+' i biblioteket</p></div><div class="actions">'+button('new-guide','Ny veiledning','primary')+button('import-guide','Hent fra dokument')+button('shared-guides','Gjenbruk veiledning')+'</div></div><div class="panel"><div class="tool-row"><label>Søk i veiledningene<input id="guide-search" type="search" placeholder="Søk etter tittel eller svar"></label><label>Kategori<select id="guide-category">'+option('','Alle kategorier','')+state.data.categories.map(c=>option(c.id,c.title)).join('')+'</select></label></div><ul class="list" id="guide-list"></ul></div>'+
    (state.data.archived?.length?'<details class="simple-details"><summary>Arkiverte veiledninger ('+state.data.archived.length+')</summary><ul class="list">'+state.data.archived.map(g=>'<li class="item"><span>'+safe(guideDraft(g).title||'Uten tittel')+'</span>'+button('archive-history','Se versjoner','',idAttr(g.id))+'</li>').join('')+'</ul></details>':'');
  function list(){
    const q=$('#guide-search').value.trim().toLocaleLowerCase('nb'), cat=$('#guide-category').value;
    const guides=state.data.guides.filter(g=>{const v=guideDraft(g);return (!cat||v.category===cat)&&(!q||(v.title+' '+v.answer).toLocaleLowerCase('nb').includes(q))});
    $('#guide-list').innerHTML=guides.length?guides.map(g=>{
      const v=guideDraft(g),draft= !g.published || JSON.stringify(v)!==JSON.stringify(g.published);
      return '<li class="item"><div>'+button('edit',v.title||'Uten tittel','guide-name',idAttr(g.id))+'<small>'+safe(categoryName(v.category))+'</small></div><div class="row-tail"><span class="pill '+(draft?'draft':'')+'">'+(draft?(g.published?'Endret utkast':'Utkast'):'Publisert')+'</span>'+button('edit','Rediger','',idAttr(g.id))+'</div></li>'}).join(''):'<li class="empty">Ingen veiledninger passer til søket.</li>';
  }
  $('#guide-search').oninput=list;$('#guide-category').onchange=list;list();
}
function freshGuide(title='',answer='',steps=[]) {
  return {title,answer,category:state.data.categories[0]?.id||'',steps,media:[],sourceUrl:'',sourceTitle:'',reviewed:false,keywords:[]};
}
const stepText=s=>typeof s==='string'?s:s.text||'';
const clone=obj=>JSON.parse(JSON.stringify(obj));
function startEditor(row,initial) {
  const draft=clone(row?guideDraft(row):initial||freshGuide());
  draft.steps=(draft.steps||[]).map(s=>typeof s==='string'?{title:'',text:s}:s);draft.media=draft.media||[];
  state.edit={id:row?.id||crypto.randomUUID(),revision:row?.revision||0,published:row?.published||null,draft,dirty:false,seq:0,queue:Promise.resolve(),timer:null,failed:false,saving:false};
  editorView();window.scrollTo({top:0});$('#guide-title')?.focus();
}
function touch() {
  const e=state.edit;if(!e)return;
  e.dirty=true;e.failed=false;e.seq++;clearTimeout(e.timer);setSaveState('Ulagrede endringer');
  if(e.draft.title.trim()&&e.draft.category)e.timer=setTimeout(()=>saveNow().catch(err=>setSaveState(err.message,true)),780);
}
function setSaveState(text,fail=false){const el=$('#save-state');if(el){el.textContent=text;el.classList.toggle('failed',fail)}}
function saveNow() {
  const e=state.edit;if(!e)return Promise.resolve();
  clearTimeout(e.timer);
  e.queue=e.queue.catch(()=>{}).then(async()=>{
    if(!e.dirty)return;
    if(!e.draft.title.trim()||!e.draft.category)throw new Error('Gi veiledningen en tittel og velg kategori før du lagrer.');
    const seq=e.seq, body=clone(e.draft);e.saving=true;setSaveState('Lagrer utkast …');
    try{
      const res=await put(path()+'/guides/'+enc(e.id),{draft:body,revision:e.revision});
      e.revision=res.revision;if(e.seq===seq)e.dirty=false;e.failed=false;
      setSaveState(e.dirty?'Lagrer siste endring …':'Utkast lagret');
    }catch(err){e.failed=true;setSaveState(err.status===409?'En kollega har lagret en nyere versjon. Kopier teksten din før du åpner veiledningen på nytt.':err.message,true);throw err}
    finally{e.saving=false}
  });
  return e.queue;
}
function guideMediaUrl(mid){return path()+'/media/'+enc(mid)}
function mediaView(ref){
  const file=state.data.media?.find(m=>m.id===ref.id)||ref;
  const link=guideMediaUrl(ref.id), type=file.mime||'';
  if(type.startsWith('image/'))return '<img class="attach-img" loading="lazy" src="'+link+'" alt="'+safe(ref.alt||file.name||'Illustrasjon')+'">';
  if(type.startsWith('video/'))return '<video controls preload="metadata" aria-label="'+safe(ref.alt||file.name||'Video')+'" src="'+link+'"></video>';
  return '<a href="'+link+'" target="_blank" rel="noopener">'+safe(ref.alt||file.name||'Åpne vedlegg')+'</a>';
}
function preview(){
  const d=state.edit?.draft,box=$('#guide-preview');if(!d||!box)return;
  const steps=d.steps.filter(s=>s.title||stepText(s)||s.mediaId);
  box.innerHTML='<p class="preview-label">'+safe(categoryName(d.category))+'</p><h2>'+safe(d.title||'Tittelen din')+'</h2><p>'+safe(d.answer||'Svaret ditt vises her mens du skriver.')+'</p>'+
    (steps.length?'<ol>'+steps.map(s=>'<li>'+(s.title?'<strong>'+safe(s.title)+'</strong>':'')+'<p>'+safe(stepText(s))+'</p>'+(s.mediaId?mediaView(d.media.find(m=>m.id===s.mediaId)||{id:s.mediaId}):'')+'</li>').join('')+'</ol>':'')+
    d.media.filter(m=>!steps.some(s=>s.mediaId===m.id)).map(mediaView).join('')+
    (httpUrl(d.sourceUrl)?'<p><a href="'+safe(httpUrl(d.sourceUrl))+'" target="_blank" rel="noopener">'+safe(d.sourceTitle||'Åpne kilden')+'</a></p>':'')+
    (!d.reviewed?'<small>Venter på bibliotekets kvalitetssikring.</small>':'');
}
function renderSteps() {
  const list=$('#steps'),e=state.edit;
  list.innerHTML=e.draft.steps.map((s,i)=>'<div class="step stack"><div class="title-row"><h3>Steg '+(i+1)+'</h3><div class="actions">'+(i>0?button('up-step','Flytt opp','','data-i="'+i+'" aria-label="Flytt steg '+(i+1)+' opp"'):'')+button('remove-step','Fjern','','data-i="'+i+'" aria-label="Fjern steg '+(i+1)+'"')+'</div></div><label>Stegtittel<input data-step="'+i+'" data-key="title" maxlength="180" value="'+safe(s.title)+'"></label><label>Instruksjon<textarea data-step="'+i+'" data-key="text" maxlength="5000">'+safe(stepText(s))+'</textarea></label>'+
    (e.draft.media.length?'<label>Vedlegg for dette steget<select data-step="'+i+'" data-key="mediaId">'+option('','Ingen',s.mediaId)+e.draft.media.map(m=>option(m.id,m.alt||state.data.media?.find(x=>x.id===m.id)?.name||'Vedlegg',s.mediaId)).join('')+'</select></label>':'')+'</div>').join('');
}
function renderMedia(){
  $('#media-list').innerHTML=state.edit.draft.media.map((m,i)=>'<div class="attachment">'+mediaView(m)+'<label>Beskriv bildet eller vedlegget<input data-media="'+i+'" value="'+safe(m.alt)+'" maxlength="320"></label><div class="actions"><label>Erstatt fil<input type="file" data-replace="'+i+'"></label>'+button('remove-media','Fjern vedlegg','', 'data-i="'+i+'"')+'</div></div>').join('');
}
function editorView(){
  const e=state.edit,d=e.draft;
  app.innerHTML=button('back','Til veiledningene','text-btn back')+'<div class="hero"><div><h1>'+ (e.revision?'Rediger veiledning':'Ny veiledning')+'</h1><p>'+safe(state.data.library.name)+'</p></div><div class="actions">'+(e.revision?button('versions','Versjoner')+button('duplicate','Lag en kopi'):'')+(e.published?button('editor-qr','QR-kode'):'')+'</div></div><div class="editor"><section class="panel pad editor-form"><form id="editor-form" class="stack">'+
    '<label>Tittel eller spørsmål<input id="guide-title" data-field="title" maxlength="180" required value="'+safe(d.title)+'" placeholder="F.eks. Hvordan skriver jeg ut fra mobilen?"></label>'+
    '<label>Kategori<select data-field="category" required><option value="">Velg kategori</option>'+state.data.categories.map(c=>option(c.id,c.title,d.category)).join('')+'</select></label>'+
    '<label>Svar<textarea data-field="answer" maxlength="16000" placeholder="Skriv et kort og tydelig svar.">'+safe(d.answer)+'</textarea></label>'+
    '<details id="steps-details" '+(d.steps.length?'open':'')+'><summary>Steg-for-steg</summary><div id="steps"></div>'+button('add-step','Legg til steg')+'</details>'+
    '<details id="media-details" '+(d.media.length?'open':'')+'><summary>Bilder, video og dokumenter</summary><div id="media-list" class="stack"></div><div class="drop" id="media-drop"><label>Dra filer hit eller velg fra enheten<input id="media-input" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf"></label><p class="hint">Beskriv hvert vedlegg slik at flere kan bruke det.</p></div></details>'+
    '<details><summary>Kilde og søkeord</summary><div class="stack"><label>Navn på kilde<input data-field="sourceTitle" maxlength="180" value="'+safe(d.sourceTitle)+'"></label><label>Lenke til kilden<input data-field="sourceUrl" type="url" value="'+safe(d.sourceUrl)+'" placeholder="https://"></label><label>Alternative spørsmål og søkeord<input data-field="keywords" value="'+safe((d.keywords||[]).join(', '))+'" placeholder="Skill med komma"></label></div></details>'+
    '<label class="check"><input type="checkbox" data-field="reviewed" '+(d.reviewed?'checked':'')+'>Kvalitetssikret av biblioteket</label>'+
    '<div class="form-foot"><span id="save-state" class="saved" role="status">'+(e.revision?'Siste lagrede versjon':'Utkast lagres når du har skrevet en tittel og valgt kategori.')+'</span><div class="actions">'+button('publish','Publiser','primary')+button('save','Lagre utkast')+(e.revision?button('delete-guide','Arkiver','danger'):'')+'</div></div></form></section>'+
    '<aside class="editor-side"><p class="preview-label">Forhåndsvisning</p><div class="preview panel pad" id="guide-preview"></div></aside></div>';
  renderSteps();renderMedia();preview();
  $('#editor-form').onsubmit=ev=>ev.preventDefault();
  $('#editor-form').oninput=ev=>{
    const el=ev.target, key=el.dataset.field;
    if(key) d[key]=el.type==='checkbox'?el.checked:key==='keywords'?el.value.split(',').map(s=>s.trim()).filter(Boolean):el.value;
    else if(el.dataset.step!=null)d.steps[Number(el.dataset.step)][el.dataset.key]=el.value;
    else if(el.dataset.media!=null)d.media[Number(el.dataset.media)].alt=el.value;
    else return;
    touch();preview();
  };
  $('#media-input').onchange=async ev=>{await uploadFiles([...ev.target.files]);ev.target.value=''};
  $('#media-list').onchange=async ev=>{if(ev.target.dataset.replace!=null&&ev.target.files?.length)await uploadFiles([ev.target.files[0]],Number(ev.target.dataset.replace))};
  const drop=$('#media-drop');for(const type of ['dragover','dragenter'])drop.addEventListener(type,ev=>{ev.preventDefault();drop.classList.add('drag')});
  drop.ondragleave=()=>drop.classList.remove('drag');drop.ondrop=async ev=>{ev.preventDefault();drop.classList.remove('drag');await uploadFiles([...ev.dataTransfer.files])};
}
async function uploadFiles(files,replace) {
  const e=state.edit;
  for(const f of files){
    try{
      const form=new FormData();form.set('file',f);const record=await post(path()+'/media',form);
      if(state.edit!==e)return;
      state.data.media ||= [];state.data.media.push(record);
      const ref={id:record.id,alt:f.name.replace(/\.[^.]+$/,'')};
      if(replace!=null){const prev=e.draft.media[replace];ref.alt=prev.alt||ref.alt;e.draft.media[replace]=ref;for(const step of e.draft.steps){if(step.mediaId===prev.id)step.mediaId=ref.id}}
      else e.draft.media.push(ref);
      renderMedia();renderSteps();preview();touch();message('Filen er lagt til i utkastet.');
    }catch(err){message(err.message,true)}
  }
}
function newGuideDialog(){
  openDialog('Ny veiledning','<p>Start med et spørsmål eller en redigerbar mal.</p><div class="stack">'+[
    ['blank','Tom veiledning'],['qa','Spørsmål og svar'],['steps','Steg-for-steg'],['tech','Teknisk hjelp']
  ].map(([id,title])=>'<div>'+button('template',title,id==='blank'?'primary':'',idAttr(id))+'</div>').join('')+'</div>');
}
const templates={blank:['','',[]],qa:['','',[]],steps:['','',[{title:'Før du begynner',text:''},{title:'Slik gjør du',text:''}]],tech:['','',[{title:'Sjekk først',text:''},{title:'Prøv dette',text:''},{title:'Hvis du fortsatt trenger hjelp',text:''}]]};
function importDialog(){
  openDialog('Lag utkast fra en kilde','<p>Velg et dokument, lim inn tekst eller oppgi en offisiell nettside. Se gjennom forslaget før publisering.</p><form data-form="compose" class="stack">'+inlineError+
    '<label>Velg dokument<input id="source-doc" type="file" accept=".docx,.pdf,.txt,.md,.html,text/plain"></label><div class="hint">Word, PDF med tekst, tekstfil eller HTML. Du kan også dra filen hit.</div><label>Kildetekst<textarea name="text" id="source-text" placeholder="Lim inn teksten du ønsker å bruke."></textarea></label>'+
    '<label>Offisiell nettside<input name="url" type="url" placeholder="https://"></label><label>Ønsket tittel (valgfritt)<input name="title" maxlength="180"></label><p class="hint">Bruk kun innhold som kan publiseres. Fjern navn, lånernummer og andre personopplysninger.</p><button class="primary">Lag utkast</button></form>');
  const read=async file=>{if(!file)return;const submit=$('button.primary',dialog);submit.disabled=true;try{const {readDocument}=await import('/documents.js');$('#source-text').value=await readDocument(file);message('Teksten er hentet fra dokumentet.')}catch(e){showError(e,$('#source-doc'))}finally{submit.disabled=false}};
  $('#source-doc').onchange=e=>read(e.target.files[0]);
  const area=$('form',dialog);area.ondragover=e=>{e.preventDefault()};area.ondrop=e=>{e.preventDefault();read(e.dataTransfer.files[0])};
}
async function sharedDialog(){
  const libs=state.libraries;openDialog('Gjenbruk en veiledning','<p>Velg en publisert veiledning og tilpass kopien til ditt bibliotek.</p><form data-form="share" class="stack">'+inlineError+'<label>Hent fra bibliotek<select name="fromLibrary" id="source-library">'+libs.map(l=>option(l.id,l.name,state.lib)).join('')+'</select></label><label>Veiledning<select name="fromGuide" id="source-guide" required></select></label><label>Plasser kopien i kategori<select name="category" required>'+state.data.categories.map(c=>option(c.id,c.title)).join('')+'</select></label><button class="primary">Lag lokal kopi</button></form>');
  async function load(){
    const select=$('#source-library'),id=select.value,dst=$('#source-guide'),submit=$('button.primary',dialog);dst.innerHTML=option('','Henter veiledninger …');submit.disabled=true;
    try{const lib=await api(path()+'/templates/'+enc(id));if(!dialog.open||select.value!==id)return;dst.innerHTML=lib.guides.length?lib.guides.map(g=>option(g.id,g.title)).join(''):option('','Ingen publiserte veiledninger');submit.disabled=!lib.guides.length}catch(e){showError(e,select)}
  }
  $('#source-library').onchange=load;await load();
}
function qrDialog(p,title) {
  const url=new URL(p,location.origin).href,img='/qr.svg?path='+enc(p);
  openDialog('QR-kode','<div class="qr-card"><strong>BibliotekHjelp</strong><h2>'+safe(title)+'</h2><img alt="QR-kode til '+safe(title)+'" src="'+img+'"><p>Skann med mobilkameraet</p><p>'+safe(url)+'</p></div><p class="hint">Koden beholder samme adresse når du oppdaterer innholdet.</p><div class="actions"><a class="button primary" href="'+img+'" download="bibliotekhjelp-qr.svg">Last ned QR-kode</a>'+button('print','Skriv ut')+button('copy-url','Kopier lenke','','data-url="'+safe(url)+'"')+'</div>');
}
function qrTab(){
  const d=state.data, publicGuides=d.guides.filter(g=>g.published);
  $('#tab-content').innerHTML='<div class="section-head"><div><h2>QR-koder</h2><p>Velg hvor publikum skal lande når de skanner koden.</p></div></div><div class="panel pad"><form data-form="qr" class="stack"><label>Åpne<select id="qr-kind" name="kind">'+option('app','Hele BibliotekHjelp')+option('library','Ditt bibliotek','library')+option('category','En kategori')+option('guide','En veiledning')+'</select></label><label id="qr-which" hidden>Velg innhold<select name="id" id="qr-target"></select></label><button class="primary">Vis QR-kode</button></form></div>';
  $('#qr-kind').onchange=e=>{const k=e.target.value;$('#qr-which').hidden=!['category','guide'].includes(k);const opts=k==='category'?d.categories:publicGuides.map(g=>({id:g.id,title:g.published.title}));$('#qr-target').innerHTML=opts.length?opts.map(o=>option(o.id,o.title)).join(''):option('','Ingen publisert innhold')};
}
function statsTab(){
  const stats=state.data.stats||{},feedback=state.data.feedback||[],nf=n=>new Intl.NumberFormat('nb-NO').format(Number(n)||0), positive=stats.solvedPercent==null?'–':nf(stats.solvedPercent)+' %';
  const metrics=[['Spørsmål til assistenten',nf(stats.questions)],['Åpnede veiledninger',nf(stats.views)],['Løste blant vurderte',positive],['Anslått spart tid',nf(stats.estimatedMinutes)+' min']];
  const top=(stats.top||[]).filter(x=>x.count>0).slice(0,10),max=Math.max(1,...top.map(x=>x.count));
  $('#tab-content').innerHTML='<div class="section-head"><div><h2>Statistikk og innspill</h2><p>Samlede tall for '+safe(state.data.library.name)+'.</p></div><a class="button" download href="'+path()+'/stats.csv">Last ned CSV</a></div><div class="stack"><div class="stats">'+metrics.map(([label,n])=>'<div class="metric"><strong>'+safe(n)+'</strong><span>'+safe(label)+'</span></div>').join('')+'</div>'+
    '<div class="columns"><section class="panel pad"><h3>Hyppigste spørsmål</h3>'+(top.length?'<ol class="bar-list">'+top.map(g=>'<li><div><span>'+safe(g.title)+'</span><strong>'+nf(g.count)+'</strong></div><meter min="0" max="'+max+'" value="'+g.count+'" aria-label="Antall spørsmål"></meter></li>').join('')+'</ol>':'<p>Ingen spørsmål er knyttet til en veiledning ennå.</p>')+'</section>'+
    '<section class="panel pad"><h3>Løste henvendelser</h3><p>'+nf(stats.solved)+' løst · '+nf(stats.unsolved)+' uløst. Andelene gjelder de '+nf(stats.ratings)+' svarene der publikum har gitt en vurdering.</p><p>'+nf(stats.unanswered)+' spørsmål manglet et treff.</p><details class="simple-details"><summary>Slik beregnes spart tid</summary><p>Antall tilbakemeldinger merket løst × antatt tidsbruk hos en ansatt. Resultatet er et anslag.</p><form data-form="minutes" class="stack"><label>Minutter per løst henvendelse<input required type="number" min="0" max="120" step=".1" name="minutesSaved" value="'+safe(stats.minutesSaved)+'"></label><button>Lagre forutsetning</button></form></details></section></div>'+
    '<section class="panel pad"><h3>Forslag til forbedring</h3>'+((stats.suggestions||[]).length?'<ul>'+stats.suggestions.map(s=>'<li>'+safe(s)+'</li>').join('')+'</ul>':'<p>Forslag vises når biblioteket får tilbakemeldinger eller spørsmål uten treff.</p>')+'</section>'+
    '<section class="panel pad"><div class="section-head"><h3>Innspill fra ansatte og publikum</h3>'+button('staff-feedback','Gi innspill')+'</div>'+
    (feedback.length?'<ul class="list">'+feedback.map(r=>'<li class="item"><div><strong>'+safe(r.kind==='staff'?'Ansatt':'Publikum')+'</strong> · '+safe(feedbackLabel(r.type)||'Tilbakemelding')+'<p class="preserve">'+safe(r.comment||r.outcome||'')+'</p><small>'+safe(stamp(r.createdAt))+'</small></div></li>').join('')+'</ul>':'<p>Ingen innspill ennå.</p>')+'</section></div>';
}
const feedbackTypes=[['complex','Vanskelig å bruke'],['missing','Manglende funksjon'],['incorrect','Feil i svar eller veiledning'],['automation','Tidkrevende oppgave'],['suggestion','Forslag til forbedring']];
const feedbackLabel=x=>feedbackTypes.find(a=>a[0]===x)?.[1]||x;
function staffDialog(){openDialog('Gi innspill','<p>Hva kan gjøre bibliotekarbeidet lettere? Unngå personopplysninger.</p><form data-form="staff" class="stack"><label>Hva gjelder det?<select name="type">'+feedbackTypes.map(([v,l])=>option(v,l)).join('')+'</select></label><label>Beskriv innspillet<textarea name="comment" required maxlength="800"></textarea></label><button class="primary">Send innspill</button></form>')}
function settingsTab(){
  const l=state.data.library;
  $('#tab-content').innerHTML='<div class="section-head"><div><h2>Biblioteket</h2><p>Oppdater lokal informasjon og organiser innholdet.</p></div></div><div class="columns"><div class="stack"><section class="panel pad"><h3>Bibliotekinformasjon</h3><form data-form="settings" class="stack"><label>Bibliotekets navn<input name="name" maxlength="120" required value="'+safe(l.name)+'"></label><label>Åpningstider eller kort beskjed<textarea name="hours" maxlength="1500">'+safe(l.hours)+'</textarea></label><label>Lenke til åpningstider<input name="hoursUrl" type="url" value="'+safe(l.hoursUrl)+'" placeholder="https://"></label><label>Bibliotekets nettside<input name="website" type="url" value="'+safe(l.website)+'" placeholder="https://"></label><label>Telefon<input name="phone" type="tel" maxlength="70" value="'+safe(l.phone)+'"></label><label>Kontakt biblioteket (nettadresse)<input name="contactUrl" type="url" value="'+safe(l.contactUrl)+'" placeholder="https://"></label><button class="primary">Lagre bibliotekinformasjon</button></form></section></div>'+
    '<div class="stack"><section class="panel pad"><div class="section-head"><h3>Kategorier</h3>'+button('category','Ny kategori')+'</div><ul class="list">'+state.data.categories.map(c=>'<li class="item"><span>'+safe(c.title)+'</span>'+button('category','Rediger','',idAttr(c.id))+'</li>').join('')+'</ul></section>'+
    '<section class="panel pad"><h3>Tilgang for ansatte</h3><p>Gi en registrert ansatt rett til å redigere dette biblioteket.</p>'+button('members','Administrer tilgang')+'</section><section class="panel pad"><h3>Hjelp og innspill</h3><p><a href="/adminveiledning">Åpne hurtigguiden</a></p>'+button('staff-feedback','Gi innspill om løsningen')+'</section>'+
    '<details class="simple-details"><summary>Avanserte innstillinger</summary><div class="stack"><p><a href="'+path()+'/backup" download>Eksporter sikkerhetskopi av innhold</a></p>'+(state.me.user.owner?button('new-library','Opprett et nytt bibliotek'):'')+'</div></details></div></div>';
}
function categoryDialog(id){
  const c=state.data.categories.find(x=>x.id===id)||{title:'',description:'',position:state.data.categories.length};
  openDialog(id?'Rediger kategori':'Ny kategori','<form data-form="category" '+idAttr(id||crypto.randomUUID())+' class="stack"><label>Navn<input name="title" required maxlength="120" value="'+safe(c.title)+'"></label><label>Kort beskrivelse<textarea name="description" maxlength="500">'+safe(c.description)+'</textarea></label><label>Plassering i listen<input name="position" type="number" min="0" max="999" step="1" value="'+safe(c.position)+'" required></label><div class="actions"><button class="primary">Lagre kategori</button>'+(id?button('delete-category','Slett kategori','danger',idAttr(id)):'')+'</div></form>');
}
async function membersDialog(){
  const {members}=await api('/api/auth/members?library='+enc(state.lib));
  openDialog('Tilgang for ansatte','<p>Administratorer for '+safe(state.data.library.name)+'. Nye ansatte må først registrere og bekrefte e-postadressen sin.</p><ul class="list">'+members.map(x=>'<li class="item"><span>'+safe(x.email)+'</span>'+(x.email!==state.me.user.email?button('revoke','Fjern tilgang','danger','data-email="'+safe(x.email)+'"'):'')+'</li>').join('')+'</ul><form data-form="grant" class="stack"><label>E-postadressen til den ansatte<input required name="email" type="email" maxlength="254"></label><button class="primary">Gi administratortilgang</button></form>');
}
function libraryDialog(){openDialog('Opprett bibliotek','<p>Du får tilgang til det nye biblioteket. Legg deretter til ansatte og kopier veiledninger fra andre biblioteker.</p><form class="stack" data-form="library"><label>Bibliotekets navn<input name="name" required maxlength="120" placeholder="F.eks. Nordbyen bibliotek"></label><label>Kort nettadresse<input name="id" pattern="[a-z0-9][a-z0-9\\-]{0,63}" maxlength="64" required placeholder="nordbyen"></label><p class="hint">Bruk små bokstaver a–z, tall og bindestrek. Adressen brukes i bibliotekets QR-koder.</p><button class="primary">Opprett bibliotek</button></form>')}
async function historyDialog(row){
  const v=await api(path()+'/guides/'+enc(row.id)+'/versions');
  openDialog('Tidligere versjoner','<p>Hent en tidligere versjon som utkast. Kontroller den og velg «Publiser» når den er klar.</p>'+(v.versions.length?'<ul class="list">'+v.versions.map(ver=>'<li class="item"><div><strong>'+safe(ver.content.title||'Uten tittel')+'</strong><small>Versjon '+safe(ver.id)+' · '+safe(stamp(ver.createdAt))+'</small><details><summary>Vis innhold</summary><p class="preserve version-text">'+safe(ver.content.answer)+'</p><ol>'+ver.content.steps.map(s=>'<li>'+safe([s.title,s.text].filter(Boolean).join(' · '))+'</li>').join('')+'</ol></details></div>'+button('restore','Hent utkast','','data-version="'+safe(ver.id)+'" data-revision="'+safe(row.revision)+'" '+idAttr(row.id))+'</li>').join('')+'</ul>':'<p>Det finnes ingen tidligere versjoner.</p>'));
}
async function refreshEditor(id){const data=await api(path()+'/admin');state.data=data;const row=data.guides.find(g=>g.id===id);if(!row)throw new Error('Veiledningen finnes ikke lenger.');startEditor(row)}
function confirmAction(title,description,action,label,attrs=''){
  openDialog(title,'<p>'+safe(description)+'</p><div class="actions">'+button(action,label,'danger',attrs)+button('cancel','Avbryt')+'</div>');
}
async function runAction(action,el){
  const e=state.edit,id=el.dataset.id,i=Number(el.dataset.i);
  switch(action){
    case 'auth-flow':authFlow=el.dataset.flow;authView();break;
    case 'reload':await initialize();break;
    case 'hide-intro':local.set('bh.admin.intro.'+state.me.user.id,'1');el.closest('.intro').remove();break;
    case 'tab':state.tab=el.dataset.tab;dashboard();break;
    case 'new-guide':newGuideDialog();break;
    case 'template':{
      const [t,a,s]=templates[id],d=freshGuide(t,a,clone(s));
      if(id==='qa'){d.title='Hvordan finner jeg åpningstidene?';d.answer='Se bibliotekets åpningstider for dagen du vil besøke oss.';d.sourceUrl=state.data.library.hoursUrl||'';d.sourceTitle='Bibliotekets åpningstider'}
      closeDialog();startEditor(null,d);if(id==='qa')touch();break}
    case 'import-guide':importDialog();break;
    case 'shared-guides':await sharedDialog();break;
    case 'edit':startEditor(state.data.guides.find(x=>x.id===id));break;
    case 'back':
      if(e?.dirty){if(e.failed){confirmAction('Forkast egne endringer?','En lagringsfeil hindrer automatisk lagring. Kopier teksten din før du går ut.','discard','Forkast og lukk');break}if(!e.draft.title.trim()||!e.draft.category){confirmAction('Lukk uten å lagre?','Utkastet mangler tittel eller kategori. Du kan gå tilbake og fylle det ut.','discard','Lukk uten å lagre');break}await saveNow()}
      await refresh();break;
    case 'discard':clearTimeout(e?.timer);closeDialog();await refresh();break;
    case 'add-step':e.draft.steps.push({title:'',text:''});renderSteps();touch();preview();$('#steps .step:last-child input')?.focus();break;
    case 'remove-step':e.draft.steps.splice(i,1);renderSteps();touch();preview();break;
    case 'up-step':[e.draft.steps[i-1],e.draft.steps[i]]=[e.draft.steps[i],e.draft.steps[i-1]];renderSteps();touch();preview();break;
    case 'remove-media':{const [removed]=e.draft.media.splice(i,1);for(const step of e.draft.steps)if(step.mediaId===removed.id)delete step.mediaId;renderMedia();renderSteps();touch();preview();break}
    case 'save':if(!e.dirty&&!e.revision)touch();await saveNow();message('Utkastet er lagret.');break;
    case 'publish':{
      if(!$('#editor-form').reportValidity())break;
      if(!e.draft.answer.trim()&&!e.draft.steps.some(s=>stepText(s).trim()))throw new Error('Skriv et svar eller et veiledningssteg før publisering.');
      const fieldset=$('#editor-form');fieldset.inert=true;
      try{if(!e.dirty&&!e.revision)touch();await saveNow();await post(path()+'/guides/'+enc(e.id)+'/publish',{revision:e.revision});await refresh();message('Veiledningen er publisert. Publikum ser den nå.')}finally{fieldset.inert=false}
      break}
    case 'duplicate':await saveNow();{const d=clone(e.draft);delete d.id;d.title='Kopi av '+d.title;d.reviewed=false;startEditor(null,d);touch();message('Kopien er et eget utkast.')}break;
    case 'versions':await saveNow();await historyDialog(e);break;
    case 'archive-history':await historyDialog(state.data.archived.find(g=>g.id===id));break;
    case 'restore':await post(path()+'/guides/'+enc(id)+'/restore',{revision:Number(el.dataset.revision),version:Number(el.dataset.version)});closeDialog();await refreshEditor(id);message('Versjonen er hentet som utkast.');break;
    case 'delete-guide':await saveNow();confirmAction('Arkiver veiledningen?','Veiledningen blir borte fra publikumssiden. Tidligere publiserte versjoner kan hentes fram igjen.','archive','Arkiver veiledning');break;
    case 'archive':await api(path()+'/guides/'+enc(e.id)+'?revision='+e.revision,{method:'DELETE'});closeDialog();await refresh();message('Veiledningen er arkivert.');break;
    case 'editor-qr':qrDialog(pubPath('g',e.id),e.published.title);break;
    case 'print':window.print();break;
    case 'copy-url':await navigator.clipboard.writeText(el.dataset.url);message('Lenken er kopiert.');break;
    case 'category':categoryDialog(id);break;
    case 'delete-category':confirmAction('Slett kategorien?','Flytt veiledningene til en annen kategori før du sletter denne.','confirm-delete-category','Slett kategori',idAttr(id));break;
    case 'confirm-delete-category':await api(path()+'/categories/'+enc(id),{method:'DELETE'});closeDialog();await refresh();message('Kategorien er slettet.');break;
    case 'members':await membersDialog();break;
    case 'revoke':confirmAction('Fjern administratortilgang?',el.dataset.email+' mister retten til å redigere dette biblioteket.','confirm-revoke','Fjern tilgang','data-email="'+safe(el.dataset.email)+'"');break;
    case 'confirm-revoke':await post('/api/auth/revoke',{library:state.lib,email:el.dataset.email});await membersDialog();message('Tilgangen er fjernet.');break;
    case 'staff-feedback':staffDialog();break;
    case 'new-library':libraryDialog();break;
    case 'cancel':closeDialog();break;
  }
}
async function submit(form) {
  const fields=Object.fromEntries(new FormData(form));
  switch(form.dataset.form){
    case 'auth':await submitAuth(form);break;
    case 'compose':{
      if(!fields.text.trim()&&!fields.url.trim())throw new Error('Velg en fil, lim inn tekst eller oppgi en offisiell nettside.');
      const result=await post('/api/compose',{library:state.lib,...fields});closeDialog();
      const d=freshGuide(result.title,result.summary,(result.steps||[]).map(s=>typeof s==='string'?{title:'',text:s}:s));
      if(result.source){d.sourceUrl=result.source.url;d.sourceTitle=result.source.title}startEditor(null,d);touch();message('Utkastet er klart. Kontroller innholdet før publisering.');break}
    case 'share':{
      const id=crypto.randomUUID();await post(path()+'/guides/'+id+'/copy',fields);closeDialog();await refreshEditor(id);message('Kopien er klar til lokal tilpasning.');break}
    case 'qr':{
      const k=fields.kind,which=fields.id;if((k==='guide'||k==='category')&&!which)throw new Error('Velg innhold til QR-koden.');
      if(k==='app')qrDialog('/','BibliotekHjelp');
      if(k==='library')qrDialog(pubPath(),state.data.library.name);
      if(k==='category')qrDialog(pubPath('c',which),categoryName(which));
      if(k==='guide')qrDialog(pubPath('g',which),state.data.guides.find(g=>g.id===which)?.published.title||'Veiledning');
      break}
    case 'minutes':await put(path()+'/settings',{minutesSaved:Number(fields.minutesSaved)});await refresh();message('Forutsetningen er lagret.');break;
    case 'settings':await put(path()+'/settings',fields);await initialize();message('Bibliotekinformasjonen er lagret.');break;
    case 'category':await put(path()+'/categories/'+enc(form.dataset.id),{...fields,position:Number(fields.position)});closeDialog();await refresh();message('Kategorien er lagret.');break;
    case 'staff':await post(path()+'/staff-feedback',fields);closeDialog();await refresh();message('Innspillet er registrert.');break;
    case 'grant':await post('/api/auth/grant',{library:state.lib,email:fields.email});await membersDialog();message('Administratortilgang er gitt.');break;
    case 'library':await post('/api/libraries',fields);closeDialog();state.lib=fields.id;state.tab='settings';await initialize();message('Biblioteket er opprettet.');break;
  }
}
document.addEventListener('click',ev=>{const el=ev.target.closest('[data-do]');if(el)bindBusy(el,()=>runAction(el.dataset.do,el))});
document.addEventListener('submit',ev=>{const form=ev.target.closest('form[data-form]');if(form){ev.preventDefault();bindBusy(ev.submitter||$('button:not([type=button])',form),()=>submit(form))}});
$('#signout').onclick=ev=>bindBusy(ev.currentTarget,async()=>{if(state.edit?.dirty)await saveNow();await post('/api/auth/logout');state.edit=null;state.data=null;authFlow='login';if(state.me.platformEmail&&state.me.platformEnabled){location.assign('/signout-with-chatgpt?return_to=%2Fadmin');return}await initialize()});
window.addEventListener('beforeunload',ev=>{if(state.edit?.dirty){ev.preventDefault();ev.returnValue=''}});
initialize().catch(err=>{app.innerHTML='<section class="auth"><h1>Kunne ikke åpne portalen</h1><p>'+safe(err.message)+'</p>'+button('reload','Prøv igjen','primary')+'</section>'});
