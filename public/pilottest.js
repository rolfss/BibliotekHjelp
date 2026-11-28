const tasks=[['Rediger et svar',30],['Legg til spørsmål og svar',60],['Legg til et bilde',30],['Generer en QR-kode',15],['Opprett en veiledning',180],['Konfigurer eget bibliotek',600]];
const $=id=>document.getElementById(id);
tasks.forEach(([name],index)=>$('task').add(new Option(name,index)));
let start=0,timer=0,results=[];
const elapsed=()=>Math.round((performance.now()-start)/100)/10;
function display(){const value=Math.floor(elapsed());$('stopwatch').value=Math.floor(value/60)+':'+String(value%60).padStart(2,'0');}
function target(){$('target').textContent='Tidsmål: under '+tasks[$('task').selectedIndex][1]+' sekunder.';}
$('task').onchange=target;target();
$('clock').onclick=()=>{
  if(!start){start=performance.now();$('task').disabled=true;$('clock').textContent='Stopp';$('decision').textContent='Klokken går.';display();timer=setInterval(display,200);return;}
  const [name,limit]=tasks[$('task').selectedIndex],value=elapsed();
  clearInterval(timer);display();start=0;$('task').disabled=false;$('clock').textContent='Start ny måling';
  if(!results.length)$('records').replaceChildren();results.push([name,limit,value]);
  const li=document.createElement('li');li.textContent=name+' · '+value.toLocaleString('nb-NO')+' sek · '+(value<limit?'innenfor tidsmålet':'over tidsmålet');$('records').append(li);
  $('decision').textContent='Målingen er lagt til.';$('export').disabled=false;
};
$('export').onclick=()=>{const csv='\uFEFFOppgave;Tidsmål (sek);Målt tid (sek)\r\n'+results.map(([name,target,time])=>[name,target,String(time).replace('.',',')].join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='brukertest-bibliotekhjelp.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
