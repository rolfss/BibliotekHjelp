// Read a staff-selected document locally. Nothing is uploaded by this module.
const limit = 30_000;
const maxBytes = 8 * 1024 * 1024;
const error = text => new Error(text);
function normalized(text) {
  const cleaned = String(text).replace(/[\u0000-\u0008\u000B-\u001F]+/g,' ').replace(/[ \t]+/g,' ').trim();
  if (cleaned.length < 25) throw error('Fant for lite lesbar tekst. Lim inn et avsnitt fra dokumentet.');
  if (cleaned.length > limit) throw error('Dokumentet inneholder mye tekst. Lim inn den delen du vil lage en veiledning fra (maks 30 000 tegn).');
  return cleaned;
}
async function readWord(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = p=>v.getUint16(p,true);
  const u32 = p=>v.getUint32(p,true);
  let end = bytes.length-22;
  for (; end >= Math.max(0,bytes.length-65557); end--) {
    if (u32(end)===0x06054b50) break;
  }
  if (end<0 || u32(end)!==0x06054b50) throw error('Fant ikke et lesbart Word-dokument.');
  let offset=u32(end+16);
  const total=u16(end+10);
  if (total>4000) throw error('Dokumentpakken er for kompleks. Lim inn teksten.');
  for (let i=0;i<total;i++) {
    if (offset+46>bytes.length || u32(offset)!==0x02014b50) break;
    const nameSize=u16(offset+28);
    const name=new TextDecoder().decode(bytes.subarray(offset+46,offset+46+nameSize));
    if (name==='word/document.xml') {
      const size=u32(offset+24), compressedSize=u32(offset+20), header=u32(offset+42);
      if(size>2_000_000 || header+30>bytes.length || u32(header)!==0x04034b50) break;
      const start=header+30+u16(header+26)+u16(header+28);
      if (start+compressedSize>bytes.length) break;
      let stream = new Blob([bytes.subarray(start,start+compressedSize)]).stream();
      const method=u16(offset+10);
      if(method===8) stream=stream.pipeThrough(new DecompressionStream('deflate-raw'));
      else if(method!==0) break;
      const reader=stream.getReader();
      const decoder=new TextDecoder();
      let xml='', got=0;
      for (;;) {
        const {value,done}=await reader.read();
        if(done) break;
        got+=value.length;
        if(got>2_000_000 || got>size) {await reader.cancel();throw error('Dokumentpakken er for stor.');}
        xml+=decoder.decode(value,{stream:true});
      }
      xml+=decoder.decode();
      if(got!==size || /<!DOCTYPE|<!ENTITY/i.test(xml)) break;
      const doc=new DOMParser().parseFromString(xml,'application/xml');
      if(doc.getElementsByTagName('parsererror').length) break;
      const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
      const paragraphs=[...doc.getElementsByTagNameNS(ns,'p')];
      return paragraphs.map(p=>[...p.getElementsByTagNameNS(ns,'t')].map(t=>t.textContent).join('')).join('\n');
    }
    offset+=46+nameSize+u16(offset+30)+u16(offset+32);
  }
  throw error('Fikk ikke lest Word-dokumentet. Bruk en vanlig .docx-fil eller lim inn teksten.');
}
async function readPdf(bytes) {
  const pdf = await import('/vendor/pdf.min.mjs');
  pdf.GlobalWorkerOptions.workerSrc='/vendor/pdf.worker.min.mjs';
  const task=pdf.getDocument({data:bytes,isEvalSupported:false,disableFontFace:true,useSystemFonts:false,enableXfa:false,stopEvent:true,verbosity:0});
  const timeout=setTimeout(()=>{task.destroy().catch(()=>{});},20000);
  try {
    const doc=await task.promise;
    if(doc.numPages>60) throw error('PDF-en har over 60 sider. Velg et kortere utdrag eller lim inn teksten.');
    let result='';
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n);
      const content=await page.getTextContent();
      for(const item of content.items) {
        if(typeof item.str==='string') result+=item.str+(item.hasEOL?'\n':' ');
        if(result.length>limit) throw error('PDF-en er for lang. Lim inn de relevante avsnittene.');
      }
      result+='\n';page.cleanup();
    }
    if(result.trim().length<25) throw error('PDF-en ser ut til å være skannet som bilder. Lim inn tekst fra en tekstgjenkjent utgave.');
    return result;
  } finally {clearTimeout(timeout); await task.destroy();}
}
export async function readDocument(file) {
  if (!file || file.size>maxBytes) throw error('Velg ett dokument på inntil 8 MB.');
  const ext=file.name.toLowerCase().split('.').pop();
  if(!['docx','pdf','txt','md','html','htm'].includes(ext)) throw error('Velg Word (.docx), PDF, tekst, Markdown eller HTML.');
  try{
    if(ext==='pdf' || ext==='docx'){
      const bytes=new Uint8Array(await file.arrayBuffer());
      return normalized(await (ext==='pdf'?readPdf(bytes):readWord(bytes)));
    }
    let text=await file.text();
    if(ext==='html' || ext==='htm') {
      text=text.replace(/<(script|style|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
        .replace(/<\/?(?:p|li|h[1-6]|br|div)\b[^>]*>/gi,'\n').replace(/<[^>]{0,2000}>/g,' ')
        .replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/&quot;/gi,'"');
    }
    return normalized(text);
  }catch(e){
    if(e?.name==='PasswordException') throw error('PDF-en er låst med passord. Lim inn teksten fra det åpne dokumentet.');
    if(e instanceof RangeError || e instanceof TypeError) throw error('Kunne ikke lese dokumentet i nettleseren. Lim inn teksten for å fortsette.');
    throw e;
  }
}
