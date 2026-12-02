import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flattenCalendar, loadCalendar, loadEventDetail, isUpcoming, sourceUrl } from '../src/karmoy-events.js';

const day = new Date('2026-12-02T09:00:00Z');
const fixture = {
  _id:'c62373bd-f948-4615-a85d-f2bca72f8b6b', repeated:true,
  title:{nb:'Hva leser du nå? - Skudenes'}, library:{name:{nb:'Skudeneshavn'},slug:'skudeneshavn'},
  eventStatus:'available',eventSchedule:{allDay:false},
  occurrences:[{_key:'5d1e87a9-0dee-4232-b19b-05f8b945cf52',
    eventSchedule:{startsAt:'2026-12-03T10:00:00Z',endsAt:'2026-12-03T11:30:00Z'}}]
};
test('official occurrences retain permanent detail URLs, venue overrides and inherited or explicit status',()=>{
  const first=fixture.occurrences[0];
  const events=flattenCalendar([{...fixture,eventStatus:'cancelled',
    eventSchedule:first.eventSchedule,occurrences:[first,{...first,_key:'1034dd0a-other',
      eventStatus:'available',title:{nb:'Leireverksted'},location:'Åkrehamn',
      eventSchedule:{startsAt:'2026-12-04T13:00:00Z'}}]}],day);
  assert.equal(events.length,2);
  assert.equal(events[0].url,'/l/karmoy/arrangement/'+first._key);
  assert.equal(sourceUrl,'/l/karmoy#arrangementer');
  assert.equal(events[0].status,'cancelled');
  assert.deepEqual([events[1].title,events[1].branch,events[1].status],['Leireverksted','akrehamn','available']);
  assert.equal(flattenCalendar([{...fixture,repeated:false}],day).length,0);
});

test('all branches, unknown venues, all-day Oslo dates and an occurrence with specific hours',()=>{
  const event={...fixture,repeated:false,location:'Gjelder alle våre avdelinger',eventSchedule:{
    allDay:true,startsAt:'2026-12-02T23:00:00.000Z',endsAt:'2026-12-03T22:59:59.999Z'}};
  const [all]=flattenCalendar([event],day);
  assert.deepEqual([all.dateOnly,all.start,all.end],[true,'2026-12-03','2026-12-03']);
  assert.equal(all.branchIds.length,4);
  assert.equal(isUpcoming(all,new Date('2026-12-03T22:00Z')),true);
  assert.equal(isUpcoming(all,new Date('2026-12-03T23:00Z')),false);
  const [external]=flattenCalendar([{...event,library:null,location:'Byparken',externalLocation:true}],day);
  assert.equal(external.branch,null);assert.equal(external.venue,'Byparken');
  const [timed]=flattenCalendar([{...fixture,eventSchedule:{allDay:true}}],day);
  assert.equal(timed.dateOnly,false);
});

test('queries only the published Karmøy tenant, paginates by cursor and rejects an upstream error',async()=>{
  const rows=Array.from({length:41},(_,i)=>({...fixture,_id:String(i+1).padStart(8,'0'),repeated:false,
    eventSchedule:{startsAt:'2026-12-12T10:00:00Z',endsAt:'2026-12-12T12:00:00Z'}}));
  const calls=[];
  const result=await loadCalendar(async (raw,init)=>{
    const url=new URL(raw);calls.push(url);
    assert.equal(url.hostname,'v0tvkqmw.apicdn.sanity.io');assert.equal(init.redirect,'manual');
    assert.match(url.searchParams.get('query'),/site\._ref == \$site && isPublished == true/);
    assert.equal(url.searchParams.get('perspective'),'published');
    return Response.json({result:calls.length===1?rows.slice(0,40):rows.slice(40)});
  },day);
  assert.equal(result.events.length,41);assert.equal(result.hasMore,false);
  assert.equal(JSON.parse(calls[1].searchParams.get('$after')),rows[39]._id);
  await assert.rejects(loadCalendar(async()=>Response.json({error:'down'},{status:503}),day));
});

test('detail lookup pins one published occurrence, even after the event',async()=>{
  const changed = {...fixture.occurrences[0],title:{nb:'Bokprat i desember'},teaser:{nb:'Treff oss i lesekroken.'}};
  const fetcher = async raw => {
    const params = new URL(raw).searchParams;
    assert.equal(JSON.parse(params.get('$id')),changed._key);
    assert.match(params.get('query'), /site\._ref == \$site && isPublished == true/);
    assert.match(params.get('query'), /repeatedEventOccurrences\[_key == \$id\]/);
    assert.equal(params.has('$from'),false);
    return Response.json({result:[{...fixture,registration:'open',occurrences:[changed]}]});
  };
  const selected = await loadEventDetail(fetcher,changed._key);
  assert.equal(selected.id,changed._key);
  assert.equal(selected.title,'Bokprat i desember');
  assert.equal(selected.summary,'Treff oss i lesekroken.');
  assert.equal(selected.registrationOpen,true);
  assert.equal(selected.start,'2026-12-03T10:00:00.000Z');
  await assert.rejects(loadEventDetail(async()=>Response.json({result:[fixture,fixture]}),changed._key));
  assert.equal(await loadEventDetail(async()=>{throw Error('unexpected query')},'../bad'),null);
  assert.equal(await loadEventDetail(async()=>Response.json({result:[]}),changed._key),null);
});
