import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {project,page,createElement,validateProject} from '../cad/model.mjs';
import {defaultConfig,validateDispoConfig} from '../cad/dispo.mjs';
import {buildAutomaticDispo} from '../cad/dispo-auto.mjs';
import {dispoVariants} from '../cad/dispo-variants.mjs';
import {meterTotals} from '../cad/dispo-description.mjs';
import {sceneBoxes} from '../cad/dispo-3d.mjs';
import {elementMarkup} from '../cad/render.mjs';
import {placement} from '../cad/placement.mjs';
import {validateTemplate} from '../cad/template.mjs';
import {planTables} from '../cad/plan-data.mjs';
import {specification} from '../cad/planning-sheets.mjs';
import {checkPlan} from '../cad/plan-check.mjs';
import {assignFields,fieldSettings,validateFieldPlan} from '../cad/field-plan.mjs';
import {projectFitFixture,fetcher as smissFetch} from './fixtures/smissline-project.mjs';

const read=path=>JSON.parse(fs.readFileSync(new URL('../'+path,import.meta.url)));
const details=read('cad/template-details.json');
const fetcher=async path=>({ok:true,json:async()=>read(path.split('?')[0])});
function fixture(){
 const d=project('SchaltBase Demo'),p=d.pages[2],a=d.pages[1],b=page('schema',11);
 d.pages.push(b);
 p.dispoConfig={...defaultConfig(),maxWidth:3016,maxHeight:1520,passageWidth:1758,passageHeight:1600,autoSize:true};
 return {d,p,a,b};
}
function macro(s,id,index=0){
 const t=validateTemplate({...read('cad/templates/'+id+'.json'),details:details[id]});
 const e=placement(s,'template',{x:60+index*140,y:40},true,0,t);e.circuitName='Abgang '+(index+1);
 s.elements.push(e);return e;
}
function breaker(s,tag){
 const e=createElement(s,'ls',200,180);Object.assign(e,{tag,value:'16 A',text:'LS 2P'});s.elements.push(e);return e;
}
async function build(d,p,get=fetcher){
 const g=await buildAutomaticDispo(d,p,get);
 Object.assign(p,{elements:g.elements,scale:g.scale,dispoConfig:g.config});return g;
}
test('13 meters plus 2 reserve bays are 15 positions, one deliberately empty, also after import',async()=>{
 const {d,p,a,b}=fixture();
 for(let i=0;i<13;i++)macro(i<7?a:b,'tl-0007',i%7);
 Object.assign(p.dispoConfig,{reserveMeters:2,emptyReserveMeters:1});
 await build(d,p);
 assert.deepEqual(meterTotals(p.elements),{total:15,reserve:2,empty:1});
 const desc=p.elements.find(e=>e.dispoDescription);
 assert.match(desc.text,/15 Zählerplätze, davon 2 Reserveplätze \(1 unausgebaut\)/);
 const empty=p.elements.find(e=>e.meterState==='empty');
 assert.match(elementMarkup(empty,p,d),/unausgebaut/);
 assert.ok(!sceneBoxes(p).some(b=>b.id===empty.id));
 assert.equal(planTables(d).parts.rows.find(r=>r[2]==='Reserve-Zählerplatz')[0],'1');
 assert.deepEqual(checkPlan(d).issues,[]);
 const saved=validateProject(d);
 assert.deepEqual(meterTotals(saved.pages[2].elements),{total:15,reserve:2,empty:1});
 assert.equal(saved.pages[2].dispoConfig.emptyReserveMeters,1);
 assert.match(specification(d).rows.find(r=>r[1]==='Zählerplätze')[2],/15 insgesamt · 2 Reserve · davon 1 unausgebaut/);
 desc.text='2 Zählerplätze insgesamt vorgesehen';
 assert.equal(checkPlan(d).issues[0].title,'Zählerplätze');
});
test('RSE is not a meter bay and invalid empty reserve counts fail before layout',()=>{
 const fake=['tl-0740','tl-0741','tl-0743','tl-0744'].map(id=>({dispoKind:'meter',template:{id}}));
 assert.deepEqual(meterTotals(fake),{total:2,reserve:1,empty:0});
 for(const emptyReserveMeters of [-1,2,0.5])assert.throws(()=>validateDispoConfig({...defaultConfig(),reserveMeters:1,emptyReserveMeters}),/Unausgebaute/);
});
test('manual field allocation survives all variant settings, renumbering, mixed systems and JSON import',async()=>{
 const {d,p,a,b}=fixture();d.ratedCurrent='80 A';
 breaker(a,'F104');breaker(b,'F105');
 const plan=[{field:1,pages:[b.id],reserve:25,system:'smissline'},{field:2,pages:[a.id],reserve:0,system:'standard'}];
 p.dispoConfig.fieldPlan=plan;a.number=12;
 const snapshot=structuredClone(d);
 for(const variant of dispoVariants(p))assert.deepEqual(variant.config.fieldPlan,plan);
 assert.deepEqual(d,snapshot);
 await build(d,p);
 const cabinets=p.elements.filter(e=>e.kind==='cabinet');
 assert.equal(cabinets.length,2);
 const left=p.elements.find(e=>e.tag==='F105'),right=p.elements.find(e=>e.tag==='F104');
 assert.equal(left.rotation,90);assert.notEqual(right.rotation,90);
 assert.ok(left.x<cabinets[1].x&&right.x>cabinets[1].x);
 assert.equal(fieldSettings(p.dispoConfig,2).reserve,0);
 const rail=p.elements.find(e=>e.profile==='smissline');
 assert.equal(rail.requiredReservePE,Math.ceil(rail.occupiedPE*.25));
 assert.deepEqual(validateProject(d).pages[2].dispoConfig.fieldPlan,plan);
 assert.ok(specification(d).rows.some(r=>r[2].includes('0 % · Schemablatt 12')));
 assert.deepEqual(checkPlan(d).issues,[]);
 p.appliedConfig=p.dispoConfig;p.dispoConfig={...p.dispoConfig,fieldPlan:[],reserve:35};
 assert.equal(checkPlan(d).issues[0].title,'Aufbau prüfen');
 assert.ok(specification(d).rows.some(r=>r[2].includes('25 % · Schemablatt 11')));
});
test('invalid targets and split meter groups cannot be silently moved into another field',async()=>{
 const {d,p,a,b}=fixture(),row={field:2,pages:[a.id],reserve:null,system:'auto'};
 for(const change of [{field:0},{field:13},{reserve:-2},{reserve:61},{system:'unknown'},{pages:[]}]){
  assert.throws(()=>validateFieldPlan([{...row,...change}]));
 }
 assert.throws(()=>validateFieldPlan([row,{...row,field:1}]));
 assert.throws(()=>assignFields(d,[],[{...row,pages:['removed']}]),/fehlt/);
 const meter={page:a.id,element:'meter',key:'P'},fuse={page:b.id,element:'fuse',key:'F'};
 const devices=[{kind:'meter',source:meter},{kind:'fuse',source:fuse,meterSource:meter}];
 assert.throws(()=>assignFields(d,devices,[row,{...row,pages:[b.id],field:1}]),/demselben Feld/);
 assignFields(d,devices,[{...row,pages:[b.id]}]);assert.ok(devices.every(item=>item.targetField===2));
 breaker(a,'F104');p.dispoConfig={...defaultConfig(),fieldPlan:[row]};
 await assert.rejects(buildAutomaticDispo(d,p,fetcher),/mehr Felder/);
 assert.deepEqual(p.elements,[]);
});
test('disposition match detects changed values, missing and extra positions and duplicates before replacement',async()=>{
 const {d,p,a,b}=fixture(),f=breaker(a,'F104');await build(d,p);
 const saved=validateProject(d);
 assert.equal(checkPlan(saved).matched,1);
 saved.pages[1].elements[0].value='20 A';
 const conflict=checkPlan(saved).issues[0];
 assert.equal(conflict.title,'Abweichung');assert.equal(conflict.schema.element.id,f.id);assert.equal(conflict.dispo.element.tag,'F104');
 const pos=p.elements.find(e=>e.tag==='F104');
 pos.tag='F105';assert.equal(checkPlan(d).issues[0].title,'Abweichung');
 pos.tag='F104';a.elements=[];assert.equal(checkPlan(d).issues[0].title,'Nur in der Dispo');
 a.elements=[f];breaker(b,'F104');const before=structuredClone(p);
 await assert.rejects(buildAutomaticDispo(d,p,fetcher),/Doppelte Kennzeichen.*F104/);
 assert.deepEqual(p,before);
});
test('direct Smissline main accounts for the omitted terminal until its input changes',async()=>{
 const {d,p}=projectFitFixture();await build(d,p,smissFetch);
 const saved=validateProject(d),c=checkPlan(saved);
 assert.equal(c.matched,c.total);assert.deepEqual(c.issues,[]);
 const main=saved.pages.find(p=>p.number===10);
 main.elements=main.elements.filter(e=>e.template?.id!=='tl-0000');
 assert.ok(checkPlan(saved).issues.some(r=>r.title==='Direkteinspeisung prüfen'));
});
test('macro cable, terminal strip and device are linked to a named outgoing circuit',()=>{
 const {d,a}=fixture();macro(a,'tl-0008');
 const {terminals,cables,legend}=planTables(d);
 assert.deepEqual(cables.rows[0].slice(1,5),['10X1','Abgang 1','FE0','3x1.5mm2']);
 assert.equal(terminals.rows[0][4],'10F1');assert.equal(terminals.rows[0][6],'Abgang 1');
 assert.equal(legend.rows[0][3],'Abgang 1');
});

test('a conventional DIN00 source drives three single-pole parts and detects loss of one pole',async()=>{
 const {d,a,p}=fixture(),e=createElement(a,'fuse',120,200);
 Object.assign(e,{tag:'10F1',value:'DIN00 160A'});a.elements.push(e);
 await build(d,p);
 assert.deepEqual(checkPlan(d).issues,[]);
 const part=planTables(d).parts.rows.find(row=>row[6]==='10F1');
 assert.equal(part[0],'3');assert.match(part[3],/NH00 · 1P/);
 p.elements.splice(p.elements.findIndex(e=>e.dispoKind==='fuse'),1);
 assert.match(checkPlan(d).issues[0].note,/2 von 3/);
});
