import { createHash } from 'node:crypto';
import { chmodSync, linkSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';

const isId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isPositiveInt = value => Number.isSafeInteger(value) && value > 0;
const validMime = new Set(['image/png','image/jpeg','image/gif','image/webp','application/pdf','video/mp4','video/webm']);
const objectKey = /^media\/[a-z0-9][a-z0-9_-]{0,79}\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validEvents = new Set(['ask','unanswered','clarify','view','yes','no',
  ...['printing','wifi','card','reservation','renewal','afterhours','hours','ebook','audio','scanning','copying','pin'].map(topic => 'gap-' + topic)]);

function check(value, label) {
  if (!value) throw new Error('Ugyldig sikkerhetskopi. Sjekk ' + label + '.');
}
function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0,10) === value;
}
function validTime(value) {
  if (typeof value !== 'string') return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString() === value;
}
function webAddress(value) {
  if (value === '') return true;
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

function validate(backup) {
  check(isObject(backup) && backup.format === 'BibliotekHjelp-1' && validTime(backup.exportedAt), 'format og eksportdato');
  const lib = backup.library;
  check(isObject(lib) && isId(lib.id) && typeof lib.name === 'string' && lib.name.trim(), 'bibliotek');
  check(typeof lib.hours === 'string' && webAddress(lib.hours_url) && webAddress(lib.contact_url) &&
    webAddress(lib.website ?? '') && typeof (lib.phone ?? '') === 'string', 'bibliotekets kontaktfelt');
  check(Number.isFinite(lib.minutes_saved) && lib.minutes_saved >= 0 && lib.minutes_saved <= 120, 'tidsestimat');
  for (const key of ['categories','guides','media','versions','counts']) {
    check(Array.isArray(backup[key]) && backup[key].every(row => isObject(row) && row.library_id === lib.id), 'bibliotekstilhørighet i ' + key);
  }
  const categories = new Set(backup.categories.map(c => c.id));
  const assets = new Set(backup.media.map(m => m.id));
  const revisions = new Map(backup.guides.map(g => [g.id,g.revision]));
  for (const c of backup.categories) {
    check(isId(c.id) && typeof c.title === 'string' && c.title.trim() && typeof c.description === 'string' && Number.isSafeInteger(c.position), 'kategori');
  }
  for (const m of backup.media) {
    check(isId(m.id) && typeof m.name === 'string' && !/[\\/\u0000-\u001f]/.test(m.name) &&
      validMime.has(m.mime) && typeof m.object_key === 'string' && objectKey.test(m.object_key) && isPositiveInt(m.size), 'filreferanse');
  }
  function checkContent(content, id, requireCurrentCategory) {
    check(isObject(content) && content.id === id && typeof content.title === 'string' && typeof content.answer === 'string' &&
      Array.isArray(content.steps) && Array.isArray(content.media) && Array.isArray(content.keywords) &&
      content.keywords.every(word => typeof word === 'string') && typeof content.reviewed === 'boolean' &&
      webAddress(content.sourceUrl) && typeof content.sourceTitle === 'string', 'innhold i ' + id);
    check(content.category === '' || (isId(content.category) && (!requireCurrentCategory || categories.has(content.category))), 'kategori for ' + id);
    check(content.media.every(m => isObject(m) && assets.has(m.id) && typeof m.alt === 'string'), 'vedlegg i ' + id);
    check(content.steps.every(s => isObject(s) && typeof s.title === 'string' && typeof s.text === 'string' &&
      (s.mediaId === undefined || assets.has(s.mediaId))), 'steg i ' + id);
  }
  for (const g of backup.guides) {
    check(isId(g.id) && isPositiveInt(g.revision) && [0,1].includes(g.archived), 'veiledningsstatus');
    checkContent(g.draft,g.id,!g.archived);
    if (g.published !== null) {
      check(!g.archived && g.published?.title?.trim() && categories.has(g.published.category), 'publisert veiledning');
      checkContent(g.published,g.id,true);
    }
  }
  for (const v of backup.versions) {
    check(revisions.has(v.guide_id) && isPositiveInt(v.id) && v.id <= revisions.get(v.guide_id) && validTime(v.created_at), 'versjonshistorikk');
    // Retired categories may remain in historical versions or archived drafts.
    checkContent(v.content,v.guide_id,false);
  }
  for (const c of backup.counts) {
    check((c.guide_id === '' || revisions.has(c.guide_id)) && validDate(c.day) && validEvents.has(c.event) &&
      isPositiveInt(c.total) && (c.event !== 'view' || c.guide_id !== ''), 'statistikk');
  }
}

// Only these table/column names enter SQL. All backup values use bindings.
function insert(db, table, columns, rows) {
  const fields = columns.split(' ');
  const put = db.prepare('INSERT INTO ' + table + '(' + fields.join(',') + ') VALUES (' + fields.map(() => '?').join(',') + ')');
  for (const row of rows) put.run(...fields.map(f => typeof row[f] === 'object' && row[f] !== null ? JSON.stringify(row[f]) : row[f]));
}

export function restoreLibrary(input, output, expectedHash) {
  const bytes = readFileSync(input);
  if (expectedHash !== undefined && (!/^[a-f0-9]{64}$/i.test(expectedHash) ||
    createHash('sha256').update(bytes).digest('hex') !== expectedHash.toLowerCase())) throw new Error('SHA-256 stemmer ikke med oppgitt kontrollsum.');
  const backup = JSON.parse(bytes.toString('utf8'));
  validate(backup);
  const target = resolve(output);
  const tmp = mkdtempSync(join(dirname(target),'.bibliotekhjelp-'));
  const staged = join(tmp,'staging.sqlite');
  let db;
  try {
    db = new DatabaseSync(staged);
    chmodSync(staged,0o600);
    db.exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE');
    db.exec(readFileSync(new URL('../schema/data.sql',import.meta.url),'utf8'));
    insert(db,'bh_library','id name hours hours_url contact_url website phone minutes_saved',[{website:'',phone:'',...backup.library}]);
    insert(db,'bh_category','library_id id title description position',backup.categories);
    insert(db,'bh_media','library_id id name mime object_key size',backup.media);
    insert(db,'bh_guide','library_id id draft published revision archived',backup.guides);
    insert(db,'bh_version','library_id guide_id id created_at content',backup.versions);
    insert(db,'bh_counts','library_id day guide_id event total',backup.counts);
    insert(db,'bh_seed','library_id',[{library_id:backup.library.id}]);
    check(!db.prepare('PRAGMA foreign_key_check').get(), 'databasereferanser');
    check(db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok','databaseintegritet');
    db.exec('COMMIT');
    db.close(); db = undefined;
    // Atomic, exclusive publication on the same filesystem, including concurrent attempts.
    linkSync(staged,target);
  } catch (err) {
    if (err.code === 'EEXIST') throw new Error('Utdatafilen finnes allerede. Velg et nytt filnavn.');
    throw err;
  } finally {
    db?.close();
    rmSync(tmp,{recursive:true,force:true});
  }
  return {library:backup.library.id,guides:backup.guides.length,media:backup.media.length};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const [input,output,option,value] = process.argv.slice(2);
    if (!input || !output || (option !== undefined && (option !== '--sha256' || !value)) || process.argv.length > 6) {
      throw new Error('Bruk node scripts/restore-library.mjs sikkerhetskopi.json ny.sqlite [--sha256 kontrollsum]');
    }
    const result = restoreLibrary(input,output,value);
    console.log('Kontrollert database for %s med %d veiledninger og %d filreferanser.',result.library,result.guides,result.media);
  } catch (err) { console.error(err.message); process.exitCode = 1; }
}
