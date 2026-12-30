import test from 'node:test';
import assert from 'node:assert/strict';
import {createCanvas} from '@napi-rs/canvas';
import {checks,methodsFor,newProofs,orderProofStatus,proofsFor,proofStatus,validateProofs} from '../platform/proof-model.mjs';
import {renderProofPages} from '../platform/proof-pages.mjs';

function setup(){
 const plant={id:'p',name:'HV',width:'800',height:'2000',depth:'600',colour:'RAL 7035',ip:'IP54',type:'Standverteiler',typeNumber:'T-00001'};
 const order={plants:[plant],number:'AU-00001',customer:'Beispielbetrieb',project:'Werkstatt',internalNotes:'Nicht ausgeben',
  companyProfile:{name:'SchaltBase Demo',street:'Beispielweg 5',postcode:'8000',city:'Zürich'}};
 const forms=newProofs(order,plant);
 order.plantProofs=[forms];
 return {plant,order,forms};
}
function complete(){
 const {plant,order,forms}=setup();
 Object.assign(forms.common,{manufactured:'2026-01-02',productStandard:'SN EN IEC 61439-2:2021',ratedCurrent:'100',voltage:'400',frequency:'50'});
 for(const kind of ['routine','design','declaration']){
  const form=forms[kind];
  Object.assign(form,{date:'2026-01-03',place:'Zürich',person:'Prüfperson'});
  form.rows?.forEach((row,i)=>{
   row.result='pass';
   if(kind==='design')Object.assign(row,{method:Object.keys(methodsFor(checks.design[i][0]))[0],reference:'Beleg '+i});
  });
 }
 forms.routine.protocol='Referenz auf Messprotokoll';
 Object.assign(forms.declaration,{legislation:'NEV (SR 734.26)',role:'Leitung',confirmed:true});
 return {plant,order,forms};
}

test('Legacy orders get independent blank forms, corporate data and no implicit results or signatures',()=>{
 const {plant,order}=setup();
 delete order.plantProofs;delete plant.typeNumber;
 order.plants.push({...plant,id:'second'});
 assert.equal(orderProofStatus(order).open,6);
 const a=proofsFor(order,plant),b=proofsFor(order,order.plants[1]);
 assert.equal(a.common.identifier,'');
 assert.equal(a.common.address,'Beispielweg 5, 8000 Zürich');
 assert.equal(a.common.description,'HV · Standverteiler');assert.equal(a.common.ip,'IP54');
 assert.equal(a.common.productStandard,'');
 assert.equal(a.declaration.person,'');assert.equal(a.declaration.confirmed,false);
 assert.equal(a.routine.measurements.length,0);assert.equal(a.design.person,'');
 a.routine.rows[0].result='fail';
 assert.ok(b.routine.rows.every(row=>row.result==='open'));
 assert.ok(!('plantProofs' in order));
});

test('The three forms remain drafts until data, measurements, references and explicit approval are present',()=>{
 const {plant,forms,order}=complete();
 assert.deepEqual(validateProofs(forms,plant),forms);
 assert.equal(orderProofStatus(order).open,0);
 const bad=[
  x=>x.routine.rows[0].result='fail',x=>x.design.rows[3].result='open',x=>x.design.rows[2].reference=' ',
  x=>x.routine.protocol='',x=>x.routine.rows[7].result='na',x=>x.routine.rows[1].result='na',
  x=>x.design.rows[0].method='',x=>x.common.productStandard='SN EN IEC 61439-1:2021',
  x=>x.common.productStandard='SN EN IEC 61439-3:',x=>x.declaration.person='',x=>x.common.address='',
  x=>x.declaration.date='2026-01-01',x=>x.declaration.legislation=''
 ];
 for(const change of bad){
  const draft=structuredClone(forms);change(draft);
  assert.equal(proofStatus(draft,plant).declaration.complete,false,String(change));
  assert.throws(()=>validateProofs(draft,plant),{status:400});
  draft.declaration.confirmed=false;
  assert.doesNotThrow(()=>validateProofs(draft,plant));
 }
 forms.declaration.confirmed=false;
 assert.deepEqual(orderProofStatus(order).missing,['declaration']);
 forms.routine.rows[1]={result:'na',method:'',reference:'Begründung'};
 forms.routine.protocol='';
 forms.routine.measurements=[{method:'ac',circuit:'Test',testVoltage:'1000',reading:'Ergebnis',instrument:'Messgerät'}];
 assert.equal(proofStatus(forms,plant).declaration.ready,true);
 delete plant.typeNumber;
 assert.equal(proofStatus(forms,plant).declaration.ready,false);
 forms.common.identifier='S-01';
 assert.equal(proofStatus(forms,plant).declaration.ready,true);
});

test('Invalid dates, malformed rows, method mismatches, oversized input and forged identity are rejected',()=>{
 const {plant,forms}=setup();
 for(const change of [x=>x.plantId='wrong',x=>x.common.manufactured='2026-02-29',x=>x.design.date='2027-01-01',
  x=>x.routine.rows.pop(),x=>x.routine.rows[1].result='yes',x=>x.design.rows[0].method='calculation',
  x=>x.routine.rows[0]=null,x=>x.routine.notes='z'.repeat(2001),x=>x.routine.measurements=Array(81).fill({})]){
  const input=structuredClone(forms);change(input);
  assert.throws(()=>validateProofs(input,plant,'2026-12-31'),{status:400});
 }
 const input={...forms,status:'completed',typeNumber:'fake',signature:'fake'};
 input.common.identifier='fake';
 const output=validateProofs(input,plant);
 assert.equal(output.common.identifier,'');
 for(const key of ['typeNumber','signature','status'])assert.ok(!(key in output));
});

// Capture drawing commands before encoding. The same layout drives server PDFs and direct print.
async function pages(order,plant,kind){
 return renderProofPages(order,plant,kind,{createCanvas:()=>createCanvas(1,1),render:commands=>commands.map(draw=>{
  const text=[];
  const ctx={fillRect(){},fillText(value,x,y){
   assert.ok(x>=0&&x<595&&y>=0&&y<830);
   text.push(value);
  }};
  draw.forEach(fn=>fn(ctx));return text.join(' ');
 })});
}
test('Declaration only affirms conformity after release and does not expose commercial or internal data',async()=>{
 const {order,forms,plant}=complete();
 const combined=await pages(order,plant,'all');
 assert.equal(combined.length,3);
 for(const [i,title] of ['Stücknachweis','Bauartnachweis','Konformitätserklärung'].entries()){
  assert.ok(combined[i].includes(title));
  assert.match(combined[i],/T-00001/);assert.match(combined[i],/Beispielweg 5/);
  assert.match(combined[i],/800 × 2000 × 600 mm/);assert.match(combined[i],/RAL 7035/);
  assert.match(combined[i],/SchaltBase Vorlage/);assert.doesNotMatch(combined[i],/Nicht ausgeben|CHF/);
 }
 assert.match(combined[2],/in alleiniger Verantwortung/);
 forms.design.rows[0].result='fail';
 const [draft]=await pages(order,plant,'declaration');
 assert.match(draft,/ENTWURF/);assert.doesNotMatch(draft,/in alleiniger Verantwortung/);
});
test('Long measurements continue with headers, all readings and one signature block',async()=>{
 const {order,forms,plant}=complete();
 forms.routine.measurements=Array.from({length:80},(_,i)=>({method:'ac',circuit:'Stromkreis '+i,testVoltage:'1000',reading:'Messwert-'+(100+i),instrument:'Gerät'}));
 const output=await pages(order,plant,'routine');
 assert.ok(output.length>=3);
 for(const [i,s] of output.entries()){
  assert.ok(s.includes(`Seite ${i+1} / ${output.length}`));assert.match(s,/T-00001/);assert.match(s,/HV/);
  if(s.includes('Messwert-'))assert.match(s,/Prüfspannung/);
 }
 const all=output.join(' ');
 assert.equal(all.match(/Messwert-\d+/g).length,80);
 assert.equal(all.match(/Unterschrift der Prüfperson/g).length,1);
});
