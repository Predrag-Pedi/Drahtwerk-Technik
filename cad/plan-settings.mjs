export const sheetNames={
 spec:'Ausführungsspezifikation',door:'Türansicht',terminals:'Klemmenplan',cables:'Kabelliste',parts:'Stückliste',legend:'Geräte- und Abgangslegende'
};
export const specFields={
 access:'Zugänglichkeit',material:'Material',protection:'Schutzart',cover:'Berührungsschutz',
 feed:'Einspeisung',outlets:'Abgänge',labels:'Beschriftung',shortCircuit:'Kurzschlussdaten',notes:'Ausführungshinweise'
};
export const cableFields={code:'Kabelnummer',type:'Kabeltyp',section:'Adern / Querschnitt',destination:'Ziel / Verbraucher',length:'Länge (m)'};
function string(v,max,fail){
 if(typeof v!=='string'||v.length>max)fail();
 return v.trim();
}
export function validateCable(raw,fail){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))fail();
 return Object.fromEntries(Object.keys(cableFields).filter(k=>raw[k]!==undefined).map(k=>[k,string(raw[k],120,fail)]));
}
export function validatePlanning(raw,fail){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))fail();
 const spec={},enabled={},cuts=[];
 for(const key of Object.keys(specFields))if(raw.spec?.[key]!==undefined)spec[key]=string(raw.spec[key],key==='notes'?600:140,fail);
 for(const key of Object.keys(sheetNames))if(raw.enabled?.[key]!==undefined){
  if(typeof raw.enabled[key]!=='boolean')fail();
  enabled[key]=raw.enabled[key];
 }
 if(raw.cuts!==undefined&&(!Array.isArray(raw.cuts)||raw.cuts.length>500))fail();
 for(const item of raw.cuts||[]){
  if(!item||!['window','hole','opening'].includes(item.type)||!Number.isInteger(item.field)||item.field<1||item.field>100)fail();
  for(const k of ['x','y','width','height'])if(!Number.isFinite(item[k])||item[k]<(k==='x'||k==='y'?0:1)||item[k]>10000)fail();
  const {type,field,x,y,width,height}=item;
  cuts.push({type,field,x,y,width,height:type==='hole'?width:height,page:string(item.page,100,fail),label:string(item.label,80,fail)});
 }
 return {spec,enabled,cuts};
}
