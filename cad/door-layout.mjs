import {cabinetField} from './cabinet-options.mjs?v=20261119-7';

// Coordinates are local millimetres from the upper left edge of a field.
// Both the door sheet and 3D view use the same leaf geometry.
export function leaves(width,body,f){
 if(!f?.door)return [];
 const count=f.wings==='2-flüglig'?2:1,step=(width-20)/count;
 return Array.from({length:count},(_,i)=>{
  const left=count===2?i===0:f.hinge==='Links',handle= /griff/i.test(f.lock)?100:35;
  const x=10+i*step;
  const pw=Math.min(step-60,f.pocket?.includes('A5')?230:320),ph=f.pocket?.includes('Hoch')?320:230;
  const pocket=f.pocket&&f.pocket!=='Ohne'?{x:x+(step-pw)/2,y:10+body-ph-100,w:pw,h:ph}:null;
  return {x,y:10,w:step-2,h:body-20,left,pocket,handle:{x:x+(left?step-45:20),y:10+(body-handle)/2,w:18,h:handle}};
 });
}
export function builtFields(doc){
 const fields=[];
 for(const page of doc.pages.filter(p=>p.type==='dispo')){
  const cabinets=page.elements.filter(e=>e.kind==='cabinet').sort((a,b)=>a.x-b.x||a.y-b.y);
  for(const [i,e] of cabinets.entries()){
   const f=e.cabinetOptions?cabinetField(e.cabinetOptions):null;
   const base=e.plinthHeight||e.manualPart?.plinth||0;
   fields.push({page,number:i+1,element:e,f,base,body:e.height-base,leaves:leaves(e.width,e.height-base,f)});
  }
 }
 return fields;
}
export const fieldCuts=(field,cuts)=>cuts.filter(c=>c.page===field.page.id&&c.field===field.number);
export function boundsOfCut(c){
 return {x:c.x-c.width/2,y:c.y-c.height/2,w:c.width,h:c.height};
}
const overlap=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
export function checkCuts(fields,cuts){
 const errors=[];
 for(const [i,cut] of cuts.entries()){
  const field=fields.find(f=>f.page.id===cut.page&&f.number===cut.field);
  const box=boundsOfCut(cut);
  const leaf=field?.leaves.find(l=>box.x>=l.x&&box.y>=l.y&&box.x+box.w<=l.x+l.w&&box.y+box.h<=l.y+l.h);
  let message='';
  if(!field?.leaves.length)message='Das zugeordnete Türfeld fehlt.';
  else if(!leaf)message='Der Ausschnitt liegt ausserhalb des Türflügels oder über der Fuge.';
  else if(overlap(box,leaf.handle))message='Der Ausschnitt belegt die Verschlussposition.';
  else if(leaf.pocket&&overlap(box,leaf.pocket))message='Der Ausschnitt überschneidet sich mit der Schematasche.';
  else if(fieldCuts(field,cuts.slice(0,i)).some(c=>overlap(box,boundsOfCut(c))))message='Die Ausschnitte überschneiden sich.';
  if(message)errors.push({cut,message:`${cut.label||'Position '+(i+1)} · ${message}`});
 }
 return errors;
}
