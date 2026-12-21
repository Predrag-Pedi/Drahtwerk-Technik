// Explicit assignments are stored by stable schema page ID. An unassigned
// page still uses the existing automatic grouping and sizing algorithm.
export const fieldSystems={auto:'Gemäss Variante',standard:'Konventionell',smissline:'Smissline',silas60:'Silas 60 mm',vertigroup185:'Vertigroup 185 mm'};
export function validateFieldPlan(plan=[]){
 const fail=()=>{throw Error('Feldzuordnung, System und Platzreserve prüfen.');};
 if(!Array.isArray(plan)||plan.length>12)fail();
 const used=new Set(),fields=new Set();
 return plan.map(row=>{
  if(!row||!Number.isInteger(row.field)||row.field<1||row.field>12||fields.has(row.field)||
     typeof row.system!=='string'||!Object.hasOwn(fieldSystems,row.system)||row.reserve!==null&&(!Number.isFinite(row.reserve)||row.reserve<0||row.reserve>60)||
     !Array.isArray(row.pages)||!row.pages.length||row.pages.length>200)fail();
  fields.add(row.field);
  const pages=row.pages.map(id=>{
   if(typeof id!=='string'||!id||id.length>100||used.has(id))fail();used.add(id);return id;
  });
  return {field:row.field,system:row.system,reserve:row.reserve,pages};
 });
}
export function assignFields(doc,devices,plan=[]){
 if(!plan.length)return;
 const byPage=new Map();
 for(const r of plan)for(const id of r.pages){
  if(!doc.pages.some(p=>p.id===id&&p.type==='schema'&&!p.standardType))throw Error('Das zugeordnete Schemablatt fehlt. Feldaufteilung prüfen.');
  byPage.set(id,r);
 }
 // Keep the entire metering group together, including a feeder on another sheet.
 const groups=new Map();
 const group=d=>d.measurementOwner||JSON.stringify(d.meterSource||d.source);
 for(const d of devices){
  const own=byPage.get(d.source.page),parent=byPage.get(d.meterSource?.page),other=groups.get(group(d));
  for(const r of [own,parent,other].filter(Boolean)){
   if(groups.has(group(d))&&groups.get(group(d)).field!==r.field)throw Error('Zähler und zugehörige Sicherung demselben Feld zuordnen.');
   groups.set(group(d),r);
  }
 }
 for(const d of devices){
  const rule=groups.get(group(d));if(!rule)continue;
  d.targetField=rule.field;
  if(rule.system==='auto')continue;
  if(['ls','fils','switch','spd'].includes(d.kind)){
   d.breakerSystem=rule.system==='smissline'?'smissline':'conventional';d.breakerSystemExplicit=true;
  }
  if(d.kind==='fuse'){
   d.fuseSystemExplicit=true;
   d.fuseSystem=['silas60','vertigroup185'].includes(rule.system)?rule.system:'conventional';
   if(d.fuseSystem==='vertigroup185'&&['DII','DIII','NH000'].includes(d.fuseType))d.fuseType='NH00';
  }
 }
}
export const requiredFields=c=>Math.max(1,...(c.fieldPlan||[]).map(row=>row.field));
export function fieldSettings(c,n){
 const row=c.fieldPlan?.find(r=>r.field===n);
 const {fieldPlan,...settings}=c;
 if(!row)return settings;
 return {...settings,buildSystem:row.system==='auto'?c.buildSystem:row.system,reserve:row.reserve??c.reserve};
}
