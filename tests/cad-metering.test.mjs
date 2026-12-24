import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {project,validateProject} from '../cad/model.mjs';import{placement}from '../cad/placement.mjs';import{validateTemplate}from '../cad/template.mjs';import{buildAutomaticDispo}from '../cad/dispo-auto.mjs';import{measurementGroups}from '../cad/metering.mjs';import{moveDispoElements,dispoGroup,swapDispoDrop}from '../cad/dispo-move.mjs';import{connectionCandidates,inheritBus,referenceText}from '../cad/continuations.mjs';import{repairPaths}from '../cad/template-masks.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url))),details=read('cad/template-details.json');
const template=id=>validateTemplate({...read('cad/templates/'+id+'.json'),details:details[id]});
const fetcher=async p=>({ok:true,json:async()=>read(p.split('?')[0])});
async function fixture(){const d=project('Test'),s=d.pages[1],p=d.pages[2];s.elements.push(placement(s,'template',{x:50,y:40},true,0,template('tl-0016')));const g=await buildAutomaticDispo(d,p,fetcher);Object.assign(p,{elements:g.elements,scale:g.scale,dispoConfig:g.config});return {d,p};}
test('original transformer macro has one complete 250 mm measurement bay immediately below its meter',async()=>{const {d,p}=await fixture(),meter=p.elements.find(e=>e.dispoKind==='meter'),f=1200/420/p.scale,parts=p.elements.filter(e=>e.measurementOwner&&e!==meter);assert.equal(parts.length,5);assert.equal(parts.filter(e=>e.template.id==='tl-0849').length,3);const test=parts.find(e=>e.dispoKind==='test-terminal'),voltage=parts.find(e=>e.dispoKind==='voltage-fuse');assert.equal(test.template.id,'tl-0745');assert.equal(voltage.template.id,'tl-0612');for(const e of parts){assert.ok(e.x>=meter.x&&e.x+e.width*f<=meter.x+250*f+.01);assert.ok(e.y>=meter.y+400*f&&e.y+e.height*f<=meter.y+800*f+.01);}assert.ok(test.y<parts.find(e=>e.dispoKind==='transformer').y);assert.ok(voltage.y>parts.filter(e=>e.dispoKind==='transformer').at(-1).y);assert.equal(p.elements.filter(e=>e.dispoKind==='fuse').length,3);const saved=validateProject(d).pages[2];assert.equal(saved.elements.filter(e=>e.measurementOwner===meter.measurementOwner).length,6);});
test('80 A remains direct, 81 A requires a complete transformer bay',()=>{for(const current of [80,81]){const source={page:'s',element:'m',key:'P'},meter={kind:'meter',source,tag:'11P5'},fuse={kind:'fuse',current,meterSource:source,source:{...source,key:'F'}};const ds=[meter,fuse],warnings=[];measurementGroups({},ds,warnings);assert.equal(ds.filter(e=>e.kind==='transformer').length,current===80?0:3);assert.equal(!!meter.measurementOwner,current>80);}});
test('moving and swapping the meter carries its bay; unrelated apparatus stays untouched',async()=>{const {p}=await fixture(),before=structuredClone(p),meter=p.elements.find(e=>e.dispoKind==='meter'),f=1200/420/p.scale,original=p.elements.filter(e=>e.measurementOwner).map(e=>({...e}));assert.equal(dispoGroup(p,meter.id).length,6);moveDispoElements(p,new Set([meter.id]),250*f,0);assert.ok(swapDispoDrop(p,before,[{kind:'element',id:meter.id}]));for(const old of original){const e=p.elements.find(e=>e.id===old.id);assert.ok(Math.abs(e.x-old.x-250*f)<.001);assert.ok(Math.abs(e.y-old.y)<.001);}const plate=p.elements.find(e=>e.dispoStructure).dispoStructure.find(e=>e.frameStyle==='measurement:'+meter.measurementOwner&&e.plateType);assert.ok(plate.x>250);});
test('first incoming template offers L1 L2 L3 N without re-enabling the source bus',()=>{const d=project('Ends'),s=d.pages[1],target={...structuredClone(s),id:'target',number:11,elements:[],wires:[]};d.pages.push(target);s.bus=false;s.elements.push(placement(s,'template',{x:40,y:40},false,0,template('tl-0000')));const candidates=connectionCandidates(d,s);for(const phase of ['L1','L2','L3','N'])assert.ok(candidates.some(a=>a.phase===phase));inheritBus(d,s,target);assert.equal(s.bus,false);assert.equal(d.links.length,4);assert.ok(d.links.every(l=>referenceText(d,l.a).startsWith('11.')));assert.equal(validateProject(d).pages.find(p=>p.id===s.id).bus,false);});
test('rounded original AP fuse, test terminal and CT case masks render white',()=>{for(const id of ['tl-0745','tl-0612','tl-0848','tl-0849','tl-0756']){const t=template(id);assert.ok(repairPaths(t.paths[0],t).some(p=>p.fill==='#ffffff'),id);}});
test('DIN00 disconnect blades inherit project current and retain neutral disconnector only at L3',async()=>{const d=project('Trennmesser'),s=d.pages[1],p=d.pages[2];d.ratedCurrent='100 A';const t=template('tl-0016'),e=placement(s,'template',{x:50,y:40},true,0,t);e.textEdits={t20:'Trennmesser',t21:'DIN 00'};s.elements.push(e);const g=await buildAutomaticDispo(d,p,fetcher),fuses=g.elements.filter(e=>e.dispoKind==='fuse');assert.equal(fuses.length,3);assert.deepEqual(fuses.map(e=>e.current),[100,100,100]);assert.deepEqual(fuses.map(e=>e.template.id),['tl-0580','tl-0580','tl-0581']);assert.deepEqual(fuses.map(e=>e.neutral),[false,false,true]);d.ratedCurrent='';await assert.rejects(buildAutomaticDispo(d,p,fetcher),/Trennmesser DIN00.*Bemessungsstrom/);});
test('CT can be picked up at its lower part, swapped both ways and restored after an invalid drop',async()=>{
 const {p}=await fixture(),before=structuredClone(p),f=1200/420/p.scale;
 const send=(e,x,y)=>{
  const old=structuredClone(p);
  moveDispoElements(p,new Set([e.id]),x*f,y*f,true);
  return swapDispoDrop(p,old,[{kind:'element',id:e.id}],{preview:true});
 };
 const ct=p.elements.find(e=>e.dispoKind==='transformer');
 assert.ok(send(ct,249,10));
 assert.ok(send(ct,-250,0));
 const old=structuredClone(p);
 assert.throws(()=>send(ct,1200,100),/Wandlermessung/);
 assert.deepEqual(p,old);
 for(const e of p.elements.filter(e=>e.measurementOwner)){
  const q=before.elements.find(q=>q.id===e.id);
  assert.ok(Math.abs(e.x-q.x)+Math.abs(e.y-q.y)<.01);
 }
});
