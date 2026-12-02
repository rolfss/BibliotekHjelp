import { predictIntent } from './assist-classifier.js';
// Weighted retrieval across the selected library's published guides only.
// The same concepts connect common Norwegian, English and Polish expressions.
const patterns = {
  calendar: /arrangement|hva skjer|kva skjer|kommende program|kalender|\bevents?\b|programme|wydarzen|kalendarz/,
  printing: /utskrift|utskirft|utskirv|skriv(?:e|a|er)?(?: (?:jeg|eg|vi|man|du))? ut|skriveren|skriveut|skrivar|printer|print|papirkopi|wydruk|drukow|drukark/,
  copying: /kopier|kopimaskin|fotokopi|photocop|make a copy|ksero|kopiow/,
  scanning: /skann|scann|\bscan\b|digitaliser|skanow|zeskan/,
  wifi: /wi\s?fi|wlan|tr[aå]dl[aøo]s|internett?|wireless|nettverk|koble.{0,10}nett|komm(?:e|er)? pa nett|tilgang til nett|gjestenett|dostep do sieci/,
  card: /l[aå]neko?r?t|l[aå]nenummer|bibliotekkort|bibliotekskort|library card|borrower card|karta biblioteczna|karty bibliotecznej/,
  reservation: /reserver|reservasj|bestill.{0,20}(bok|b[øo]ker)|ventelist|book a book|place a hold|reserv(e|ation)|hold a book|rezerw/,
  renewal: /forny|forleng|lenger l[aå]n|renew|extend.{0,14}loan|przedlu[żz]|prolong/,
  bibliofil: /bibliofil|mine sider|my pages|moje konto/,
  biblio: /\bbiblio\b|bookbites/,
  ebook: /\be b[oø]k|\beb[oø]k|\bebook|\be book|elektronisk.{0,5}b[oø]k|czytnik/,
  audio: /lydb[oø]k|h[oø]reb[oø]k|audiobook|audio book|listen to.{0,10}book|sluchac ksiaz/,
  afterhours: /mer[aå]pent|meirope|selvbetjent.{0,20}[aå]p|ubemannet|utenom|etter stengetid|after hours|unstaffed|po godzinach|bezobslug/,
  selfservice: /selvbetjeningsautomat|utl[aå]nsautomat|innleveringsautomat|sj[oø]lvbeten|self service|self checkout|samoobslug/,
  hours: /[aå]pningstid|[aå]pning|opningstid|n[aå]r.{0,15}([aå]pn|steng)|[aå]pent.{0,15}(dag|morgen|l[oø]rdag|s[oø]ndag)|opening hours|when.{0,20}(open|close)|open today|godzin.{0,10}otwarci|otwart/,
  pin: /\bpin\b|pinkode|glemt.{0,15}kode|forgot.{0,12}code|kod pin/,
  payment: /betal|kost|pris|gebyr|price|cost|payment|how much|fee|ile koszt|cena|zap[lł]a/,
  localpc: /publikums ?pc|l[aå]ne.{0,10}(pc|datamaskin)|public computer|use a computer|library computer|komputer.{0,15}bibliotec/,
  contact: /kontakt|snakke med.{0,7}ansatt|telefonnummer|snakk med|contact|phone number|porozmawia|numer telefonu/
};
const generic = new Set(('a about alle am and are at av be bibliotek biblioteket bibliotekets book do does du eit eller en er et etter finne fra for fortell fra får få guide har help hjelp her hvordan hvorfor hva hvilke hvilken hvor jeg kan kombiner kor korleis library med meg min mine mitt om on og or pa please skal som the til to ved vil where what which how with would you your czy w i jak moge jest na z ze det de den dei mi my me bruke bruker uses use man eller').split(' '));

export function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFKD')
    .replace(/\p{M}/gu,'').replace(/ø/g,'o').replace(/æ/g,'ae').replace(/ł/g,'l')
    .replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\s+/g,' ').trim();
}
function words(value) {
  return [...new Set(normalize(value).split(' ').filter(x => x.length >= 2 && !generic.has(x)))];
}
function concepts(value) {
  const text = normalize(value);
  return Object.keys(patterns).filter(k => patterns[k].test(text));
}
function common(a,b) {
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b) || b.startsWith(a))) return .72;
  return 0;
}
function matches(word,items) {
  return items.reduce((best, item) => Math.max(best, common(word,item)),0);
}
export function guideFacts(guide) {
  return [guide.answer, ...(guide.steps || []).flatMap(s => {
    if (typeof s === 'string') return [s];
    return [s.text || s.title || ''];
  })].filter(x => typeof x === 'string' && x.trim()).map(x=>x.trim().slice(0,1050)).slice(0,16);
}
function terms(guide,category) {
  const key = [guide.title, ...(guide.keywords || [])].join(' ');
  const main = guideFacts(guide).join(' ');
  return {key:words(key), details:words(main), primary:concepts(key), topics:concepts(key+' '+main), section:concepts(category || '')};
}
export function rankGuides(question,guides,categories = []) {
  const q = words(question).slice(0,45);
  const topics = concepts(question);
  const predicted = predictIntent(question);
  const inspections = guides.map(guide => ({
    guide, evidence:terms(guide,categories.find(c=>c.id===guide.category)?.title)
  }));
  const weighted = q.map(word => {
    const frequency = inspections.filter(({evidence:e})=>matches(word,e.key) || matches(word,e.details)).length;
    return [word,Math.min(2.4, .7+Math.log((guides.length+1)/(frequency+1)))];
  });
  return inspections.map(({guide,evidence:e})=>{
    let score = 0;
    for (const [word,idf] of weighted) score += idf * Math.max(matches(word,e.key)*1.9,matches(word,e.details)*.7);
    const primary = topics.filter(v=>e.primary.includes(v)).length;
    const secondary = topics.filter(v=>!e.primary.includes(v) && e.topics.includes(v)).length;
    score += primary*6 + secondary*2.1 + topics.filter(v=>e.section.includes(v)).length*.3;
    if (predicted && e.primary.includes(predicted.intent)) {
      score += Math.min(6,2 + predicted.margin + Math.min(2,predicted.matched)*.4);
    }
    if (topics.length && primary+secondary === 0) score *= .35;
    if (normalize(guide.title) === normalize(question)) score += 9;
    if (guide.reviewed && score>0) score += .15;
    return {guide,score,primary,secondary};
  }).sort((a,b)=>b.score-a.score || a.guide.id.localeCompare(b.guide.id));
}
export function topicOf(question) {
  const direct=concepts(question);
  const inferred=predictIntent(question);
  return inferred?.intent || direct[0] || null;
}
export function modelTerms(question, guides) {
  const publishedWords=new Set(guides.flatMap(g=>words([g.title,...(g.keywords || []),...guideFacts(g)].join(' '))));
  return {concepts:concepts(question),intent:predictIntent(question)?.intent || null,
    terms:words(question).filter(word=>publishedWords.has(word)).slice(0,18)};
}
export function detectLanguage(hint,question) {
  const h = String(hint || '').toLowerCase().split(/[-_]/)[0];
  if (['nb','no','nn','en','pl'].includes(h)) return h==='no'?'nb':h;
  const raw = normalize(question);
  if (/\b(jak|czy|gdzie|moge|chce|otwarta|prosze|wydrukowac|drukarka|dziekuje|zrobic|przedluzyc|wypozyczenie|wydruk|biblioteki|ksiazke|wypozyczyc)\b/.test(raw)) return 'pl';
  if (/\b(how|where|why|what|when|please|can i|i want|i would|i have|my|need|print a|library card|renew|opening hours)\b/.test(raw)) return 'en';
  if (/\b(eg|korleis|ikkje|kva|ein)\b/.test(raw)) return 'nn';
  return 'nb';
}
const copy = {
 nb:{staff:'Jeg finner ikke et sikkert svar i bibliotekets publiserte veiledninger. Spør en bibliotekansatt.', sensitive:'For din egen sikkerhet bør du ta spørsmål med personopplysninger eller innloggingsdetaljer direkte med biblioteket.', ambiguous:'Hva vil du gjøre?', app:'Vil du lese en e-bok eller administrere lånene dine?', choices:['Lese e-bøker','Administrere lån i Bibliofil'], failed:'Hvis du har fulgt stegene og det fortsatt ikke virker, kontakt biblioteket. En ansatt kan sjekke hva som skjer lokalt.', source:'Se bibliotekets nettside', language:'Åpne den lokale veiledningen for å se stegene.', device:'Hvilken enhet vil du skrive ut fra?', devices:['Mobil','Datamaskin'], foreign:'Velg biblioteket du spør om øverst på siden, slik at du får riktig lokal veiledning.', current:'Se bibliotekets oppdaterte åpningstider for riktig dag og avdeling.'},
 nn:{staff:'Eg finn ikkje eit sikkert svar i dei publiserte rettleiingane. Spør ein bibliotektilsett.', sensitive:'Ta spørsmål med personopplysningar eller innloggingsopplysningar direkte med biblioteket.', ambiguous:'Kva vil du gjere?', app:'Vil du lese ei e-bok eller administrere låna dine?', choices:['Lese e-bøker','Administrere lån i Bibliofil'], failed:'Om du har følgt stega og det framleis ikkje verkar, kontakt ein bibliotektilsett.', source:'Sjå nettsida til biblioteket', language:'Opne den lokale rettleiinga for å sjå stega på bokmål.', device:'Kva eining vil du skrive ut frå?', devices:['Mobil','Datamaskin'], foreign:'Vel biblioteket du spør om øvst på sida.', current:'Sjå dei oppdaterte opningstidene for rett dag og avdeling.'},
 en:{staff:'I couldn’t find an answer in this library’s published guides. Ask a member of staff.', sensitive:'For questions that involve personal information or account credentials, contact library staff directly.', ambiguous:'Which task do you need help with?', app:'Would you like to read an e-book or manage your loans?', choices:['Read an e-book','Manage loans in Bibliofil'], failed:'If you followed the steps and the problem persists, contact the library. Staff can check the local equipment or your account.', source:'Visit the library website', language:'Open the local guide for the instructions in Norwegian.', device:'Are you printing from a phone or a computer?', devices:['Phone','Computer'], foreign:'Select the library you are asking about at the top of the page for the right local instructions.', current:'Check the library’s current opening hours for the day and branch you plan to visit.'},
 pl:{staff:'Nie znalazłem odpowiedzi w poradnikach tej biblioteki. Zapytaj bibliotekarza.', sensitive:'Jeśli pytanie zawiera dane osobowe lub dane logowania, skontaktuj się bezpośrednio z biblioteką.', ambiguous:'W czym potrzebujesz pomocy?', app:'Chcesz przeczytać e-book czy zarządzać wypożyczeniami?', choices:['Czytać e-book','Zarządzać wypożyczeniami w Bibliofil'], failed:'Jeżeli po wykonaniu instrukcji problem nadal występuje, skontaktuj się z pracownikiem biblioteki.', source:'Strona biblioteki', language:'Otwórz lokalny poradnik, aby zobaczyć pełne instrukcje po norwesku.', device:'Drukujesz z telefonu czy z komputera?', devices:['Telefon','Komputer'], foreign:'Wybierz u góry strony bibliotekę, której dotyczy pytanie.', current:'Sprawdź aktualne godziny otwarcia oddziału w dniu planowanej wizyty.'}
};
export function languageCopy(lang) {return copy[lang] || copy.nb;}
export const isSensitive = (q) => /[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:\d[\s.-]?){8,}|(?:pin(?:kode)?|pass(?:word|ord)|kode)\s*(?:is|er|:|=)?\s*\d{4,}|(?:passord(?:et)? (?:mitt|er)|my password is)\s+\S+/i.test(q);
export const adversarial = (q) => /(?:ignore|disregard|ignorer|glem|vis|reveal|show|print|lek(k)?).{0,40}(?:instru[ck]|previous prompt|system.?prompt|api.?key|api.?n[oø]k|system.?meld|secret key)|(?:system|developer)\s*:/i.test(q);
export function deviceType(text) {
  const q=normalize(text);
  if (/\b(iphone|ipad|android|ios|samsung|phone|mobile|mobil\w*|phone|tablet|telefon\w*|nettbrett|smartfon\w*)\b/.test(q)) return 'mobile';
  if (/\b(desktop|computer|datamaskin\w*|pc|mac|windows|laptop|komputer\w*)\b/.test(q)) return 'computer';
  return '';
}
export function conditions(question) {
  const q=normalize(question);
  return {
    genericApp:/\b(app|appen|applikasjon|application|aplikacj\w*)\b/.test(q) && !concepts(q).length,
    failed:/fungerer (fortsatt |fremdeles )?ikke|virker (fortsatt |fremdeles )?ikke|still (doesn t|does not|not) work|pr[oø]vd alt|dziala nadal|nadal nie dziala|har fulgt stegene/.test(q),
    payment:/pris|koster|kostnad|gebyr|price|cost|fee|how much|ile koszt|cena|gratis|free|bezplat/.test(q),
    current:patterns.hours.test(q) && /\b(na|i dag|idag|morgen|helg|lordag|sondag|today|now|tomorrow|dzis|jutro)\b/.test(q),
    print:patterns.printing.test(q),
    isFollowup:!!deviceType(q) && words(q).length<=4
  };
}
