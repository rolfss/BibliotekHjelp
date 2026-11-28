// Multinomial naive Bayes intent model. Features and likelihoods are fitted once per
// isolate from labeled pilot utterances. An intent never supplies a library fact.
const utterances = {
  printing:['Jeg vil få dokumentet mitt på papir','Skrive ut en PDF fra telefonen','Jeg skal printe fra PC','Send en fil til skriveren','How do I print a page','Get my document printed','Gdzie wydrukować dokument','Wydruk pliku z telefonu'],
  scanning:['Gjør et papir om til en digital fil','Jeg trenger et skann av dokumentet','skann papir til e-post','Scan paper and send by email','Scan my document','Zeskanować dokument i wysłać na e-mail'],
  copying:['Lag en ekstra kopi på papir','Kopiere et ark på maskinen','Trenger fotokopi av et dokument','Use the photocopier','Make a paper copy','Zrobić kserokopię dokumentu'],
  wifi:['Hvordan kommer jeg på nett her','Få internett på mobilen','Koble til det trådløse nettet','Connect my phone to the wireless network','Access the internet using wifi','Jak połączyć się z siecią','Internet bezprzewodowy w bibliotece'],
  renewal:['Få beholde boka litt lenger','Utsett leveringsfristen for boka','Fornye lån før forfall','Renew my loans','Can I keep this book longer','Chcę przedłużyć wypożyczenie książki'],
  reservation:['Sett meg på venteliste for boka','Bestille en tittel til henting','Hvordan reserverer jeg bok','Put a hold on a book','Reserve a title to collect','Zarezerwować książkę do odbioru'],
  card:['Hvordan blir jeg låner','Registrere nytt bibliotekskort','Få kort for å låne bøker','Get a library card','Register as a new borrower','Jak dostać kartę biblioteczną'],
  pin:['Glemt kode til lånekortet','Ny PIN-kode','Husker ikke PIN','Reset my library pin','Forgot the code for my card','Nie pamiętam kodu PIN'],
  ebook:['Lese bøker digitalt på nettbrettet','Jeg vil låne en e-bok','Hvordan leser jeg elektroniske bøker','Read digital books on a tablet','Borrow an ebook','Jak czytać książki elektroniczne'],
  audio:['Lytte til en bok på mobilen','Spille av en lydbok','Høre på bøker på telefonen','Listen to books on my phone','Play an audiobook','Słuchać audiobooków na telefonie'],
  afterhours:['Komme inn når personalet har gått','Bruk av biblioteket uten betjening','Tilgang etter stengetid','Enter when no staff are present','Access the library after hours','Wejść po godzinach pracy personelu'],
  hours:['Når åpner dørene','Hvilken dag stenger biblioteket tidlig','Åpningstider i dag','Is the library open today','When does this branch close','Kiedy biblioteka jest otwarta']
};
const ignored=new Set('jeg vil hvordan en et fra pa til i av har er kan et og med skal dette her det meg mitt over min om hva hvor the to a my how do an o w z jak'.split(' '));
function features(sentence) {
  return sentence.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/ø/g,'o').replace(/ł/g,'l')
    .split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>1&&!ignored.has(w)).map(w=>w.length>6?w.slice(0,6):w);
}
function fit(examples) {
  const vocabulary=new Set(), categories=[];
  for(const [intent,samples] of Object.entries(examples)) {
    const counts=new Map();let total=0;
    for(const sample of samples){
      for(const term of features(sample)){
        vocabulary.add(term);counts.set(term,1+(counts.get(term)||0));total++;
      }
    }
    categories.push({intent,counts,total});
  }
  return {vocabulary,categories};
}
const model=fit(utterances);
export function predictIntent(sentence) {
  const input=features(sentence).filter(w=>model.vocabulary.has(w));
  if(!input.length) return null;
  const ordered=model.categories.map(category=>{
    let likelihood=0,matched=0;
    for(const word of input){
      const freq=category.counts.get(word)||0;
      if(freq) matched++;
      likelihood+=Math.log((freq+.3)/(category.total+.3*model.vocabulary.size));
    }
    return {intent:category.intent,likelihood,matched};
  }).sort((a,b)=>b.likelihood-a.likelihood);
  const best=ordered[0], margin=best.likelihood-ordered[1].likelihood;
  if(best.matched===0 || margin<.8) return null;
  return {intent:best.intent,margin,matched:best.matched};
}
