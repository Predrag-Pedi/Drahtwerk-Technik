import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {templateTools} from '../platform/workshop-model.mjs';
import {permissionLabels} from '../platform/model.mjs';
import {introChapters} from '../platform/tour-model.mjs';
import {lessonSteps,practiceTemplateKey} from '../platform/tour-lessons.mjs';
import {memoryClient,practiceData,sampleOffer,sampleOrder} from '../platform/tour-data.mjs';

const permissions=level=>Object.fromEntries(Object.keys(permissionLabels).map(k=>[k,level]));
const all=permissions('write');

test('practice keeps the workflow together, only offering authorised actions',()=>{
 const chapters=introChapters({permissions:all,user:{role:'member'},company:{}});
 assert.deepEqual(chapters.slice(0,5),['dashboard','offers','orders','reports','planning']);
 assert.deepEqual(lessonSteps('offers',{}),[]);
 for(const key of ['offers','orders','reports','planning','customers','inventory']){
  const read=lessonSteps(key,permissions('read'));
  assert.ok(read.length);
  assert.ok(read.every(s=>s.kind!=='edit'&&!s.convert));
 }
 assert.equal(lessonSteps('offers',all).filter(s=>s.convert).length,1);
 assert.ok(!lessonSteps('offers',{offers:'write',orders:'read'}).some(s=>s.convert));
 assert.ok(!lessonSteps('orders',{orders:'write'}).some(s=>s.target==='.order-new-report'));
 assert.ok(lessonSteps('reports',all).some(s=>s.values?.['[name=orderId]']));
 assert.ok(lessonSteps('reports',{reports:'write'}).some(s=>s.values?.['[name=customer]']));
 assert.ok(lessonSteps('planning',{planning:'write'}).some(s=>s.values?.['#jobTitle']));
});

test('offer, order and report use independent copies and temporary document numbers',async()=>{
 const first=practiceData(all),offers=memoryClient(first);
 const draft=sampleOffer();
 draft.project='Verteilung Süd';
 const number=await offers.api('/company/offer-number',{method:'POST'});
 assert.equal(number.number,'OF-DEMO-01');
 await offers.writeRecord('offers','offers',[draft]);
 draft.project='changed';
 const order=sampleOrder(first.records.offers[0]);
 assert.equal(order.project,'Verteilung Süd');
 assert.equal(order.sourceOfferNumber,number.number);
 const second=practiceData(all,{order}),orders=memoryClient(second);
 second.tool='orders';
 const [row]=await orders.api('/company/orders');
 assert.equal(row.value.number,'AU-DEMO-01');
 assert.deepEqual(row.value.plants,draft.plants);
 await orders.api('/company/orders/'+row.id,{method:'PATCH',body:{value:{status:'progress'}}});
 assert.equal(order.status,'open');
 const third=practiceData(all,{order:second.order}),reports=memoryClient(third);
 const [chosen]=await reports.api('/company/orders/choices');
 assert.equal(chosen.status,'progress');
 assert.equal(chosen.project,'Verteilung Süd');
 const saved=await reports.writeRecord('reports','temporary',{orderId:chosen.id});
 assert.match(saved.number,/^RR-DEMO-/);
 assert.equal((await reports.readRecord('reports','temporary')).orderId,chosen.id);
 assert.deepEqual(practiceData(all).records.reports,[]);
 assert.deepEqual(first.records.reports,[]);
});

test('practice rejects unsupported operations, deletion and unauthorised writes',async()=>{
 const client=memoryClient(practiceData(permissions('read')));
 await assert.rejects(client.writeRecord('reports','x',{}));
 await assert.rejects(client.api('/company/offer-number',{method:'POST'}));
 await assert.rejects(client.api('/company/planning/events',{method:'POST'}));
 const write=memoryClient(practiceData(all));
 await assert.rejects(write.api('/company/orders',{method:'POST'}));
 await assert.rejects(write.api('/company/orders/order-example',{method:'DELETE'}));
 await assert.rejects(write.api('/company/other'));
 await assert.rejects(write.writeRecord('cad','x',{}));
});

test('exercise reservations and stock disappear between sessions, including personal views',async()=>{
 const own=memoryClient(practiceData({planning:'own'}));
 const personal=await own.api('/company/planning');
 assert.equal(personal.staff.length,1);
 assert.equal(personal.orders.length,0);
 assert.ok(personal.events.every(e=>e.staffIds.includes(personal.myStaffId)));
 const first=memoryClient(practiceData(all)),second=memoryClient(practiceData(all));
 const state=await first.api('/company/planning');
 const value={orderId:state.orders[0].id,staffIds:['member0'],vehicleId:'van',kind:'delivery'};
 const updated=await first.api('/company/planning/events',{method:'POST',body:{value}});
 assert.equal(updated.events[0].number,'AU-DEMO-01');
 assert.equal(updated.events[0].vehicleId,'van');
 assert.equal((await second.api('/company/planning')).events.length,0);
 await first.api('/company/inventory/items',{method:'POST',body:{value:{article:'FI/LS',quantity:3}}});
 assert.equal((await first.api('/company/inventory')).items.length,1);
 assert.equal((await second.api('/company/inventory')).items.length,0);
 assert.equal((await first.api('/company/workshop/rails')).source,'standard');
});

test('workshop exercises allow a local copy only for a writable tool and never accept uploads',async()=>{
 assert.deepEqual(lessonSteps('workshopTemplates',permissions('read')),[]);
 for(const tool of Object.keys(templateTools)){
  const p={...permissions('read'),[tool]:'write'};
  const steps=lessonSteps('workshopTemplates',p);
  assert.equal(practiceTemplateKey(p),tool);
  assert.ok(steps.some(s=>s.target.includes('submit')));
  const session=()=>memoryClient({...practiceData(p),tool:'workshopTemplates'});
  const a=session(),endpoint='/company/workshop/'+tool;
  const initial=await a.api(endpoint);
  const result=await a.api(endpoint,{method:'PUT',body:{value:initial.value}});
  assert.equal(result.source,'company');
  assert.equal((await a.api(endpoint)).source,'company');
  assert.equal((await session().api(endpoint)).source,'standard');
  if(tool==='ew'||tool==='spacing'){
   assert.deepEqual(result.standard.folders,[]);
   await assert.rejects(a.api(endpoint+'/files',{method:'POST'}));
  }
  await assert.rejects(a.api('/company/workshop/'+(tool==='rails'?'ew':'rails'),{method:'PUT'}));
 }
});

test('exercise titles and instructions are available in each interface language',()=>{
 const texts=new Set();
 for(const p of [all,permissions('read'),{reports:'write',planning:'write'},{planning:'own'},
  ...Object.keys(templateTools).map(tool=>({[tool]:'write'}))]){
  for(const key of [...Object.keys(permissionLabels),'workshopTemplates']){
   for(const step of lessonSteps(key,p)){
    texts.add(step.title);
    texts.add(step.text);
   }
  }
 }
 for(const lang of ['fr','it','en']){
  const catalogue=JSON.parse(readFileSync(new URL('../ui/locales/'+lang+'.json',import.meta.url)));
  for(const text of texts)assert.ok(catalogue[text],lang+' – '+text);
 }
});
