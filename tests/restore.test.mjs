import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {restoreLibrary} from '../scripts/restore-library.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'bh-restore-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const library_id = 'asker';
  const seed = JSON.parse(readFileSync(new URL('../src/seed.json',import.meta.url)));
  const content = structuredClone(seed.libraries[0].guides[0]);
  const photo = '32111111-2222-4000-8000-006789abcdef';
  content.steps[0].mediaId = photo;
  content.media = [{id:photo,alt:'Veien til biblioteket'}];
  content.title = "Lånerens 'nye' spørsmål";
  const snapshot = {
    format:'BibliotekHjelp-1',exportedAt:'2026-11-28T10:01:00.000Z',
    library:{id:library_id,name:'Asker',hours:'',contact_url:'https://asker.bib.no/',hours_url:'',minutes_saved:4},
    categories:[{id:content.category,library_id,title:'Veiledninger',description:'',position:0}],
    guides:[{id:content.id,library_id,revision:3,archived:0,draft:content,published:content}],
    media:[{id:photo,library_id,name:'vei.png',mime:'image/png',size:530,object_key:'media/baerum/'+photo}],
    versions:[{id:1,library_id,guide_id:content.id,created_at:'2026-11-28T09:00:00.000Z',content:{...content,category:'tidligere-kategori'}}],
    counts:[{library_id,day:'2026-11-28',guide_id:content.id,event:'yes',total:2},{library_id,day:'2026-11-28',guide_id:'',event:'gap-wifi',total:1}]
  };
  const input=join(dir,'backup.json'),output=join(dir,'new.sqlite');
  const save=()=>writeFileSync(input,JSON.stringify(snapshot));
  save();
  return {input,output,snapshot,save};
}
test('local recovery preserves draft, publication, history, counters and cross-library media aliases',t=>{
  const {input,output,snapshot} = fixture(t);
  const hash = createHash('sha256').update(readFileSync(input)).digest('hex');
  assert.deepEqual(restoreLibrary(input,output,hash),{library:'asker',guides:1,media:1});
  const db = new DatabaseSync(output,{readOnly:true});
  try {
    const guide=db.prepare('SELECT * FROM bh_guide').get();
    assert.equal(guide.revision,3);
    assert.deepEqual(JSON.parse(guide.draft),snapshot.guides[0].draft);
    assert.deepEqual(JSON.parse(guide.published),snapshot.guides[0].published);
    assert.equal(JSON.parse(db.prepare('SELECT content FROM bh_version').get().content).category,'tidligere-kategori');
    assert.equal(db.prepare('SELECT total FROM bh_counts WHERE event=?').get('yes').total,2);
    assert.equal(db.prepare('SELECT object_key FROM bh_media').get().object_key,snapshot.media[0].object_key);
    assert.equal(db.prepare('SELECT library_id FROM bh_seed').get().library_id,'asker');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM bh_feedback').get().n,0);
  } finally { db.close(); }
  const original = readFileSync(output);
  assert.throws(()=>restoreLibrary(input,output),/finnes allerede/);
  assert.deepEqual(readFileSync(output),original);
});
test('inconsistent and altered snapshots leave no output file', t=>{
  const mutations=[
    s=>s.guides[0].library_id='drammen',
    s=>s.versions[0].guide_id='ukjent',
    s=>s.guides[0].draft.steps[0].mediaId='mangler',
    s=>s.guides[0].published.category='mangler',
    s=>s.media[0].object_key='../ukjent',
    s=>s.counts[0].guide_id='finnes-ikke',
    s=>s.categories.push(s.categories[0]),
    s=>s.guides[0].draft.sourceUrl='file:///lokal'
  ];
  for(const mutate of mutations) {
    const {input,output,snapshot,save} = fixture(t);
    mutate(snapshot); save();
    assert.throws(()=>restoreLibrary(input,output));
    assert.equal(existsSync(output),false);
  }
  const {input,output} = fixture(t);
  assert.throws(()=>restoreLibrary(input,output,'0'.repeat(64)),/SHA-256/);
  assert.equal(existsSync(output),false);
});
