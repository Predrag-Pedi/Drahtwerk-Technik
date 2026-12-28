// Only one distribution is in the editor. The other schematics never participate
// in its history, pagination, BMK lookup, calculations or drawing exports.
const localKeys=['distribution','pages','links','schema','ratedCurrent','planning','pdfSchema'];
function drawing(doc){
 return Object.fromEntries(localKeys.filter(key=>doc[key]!==undefined).map(key=>[key,doc[key]]));
}
export function unpackProject(record){
 const {otherDistributions=[],...active}=record;
 const doc=structuredClone(active);
 doc.distribution??={id:doc.id,name:'Verteilung 1'};
 return {doc,others:otherDistributions};
}
export function packProject(doc,others){
 return others.length?{...doc,otherDistributions:others}:doc;
}
export function distributionName(value,others=[]){
 const name=String(value??'').trim();
 if(!name||name.length>64)throw Error('Name der Verteilung mit 1 bis 64 Zeichen eingeben.');
 if(others.some(d=>d.distribution.name.toLocaleLowerCase()===name.toLocaleLowerCase()))throw Error('Eine Verteilung mit diesem Namen existiert bereits.');
 return name;
}
export function switchDistribution(doc,others,id){
 const target=others.find(x=>x.distribution.id===id);
 if(!target)throw Error('Verteilung nicht gefunden.');
 const shared=Object.fromEntries(Object.entries(doc).filter(([k])=>!localKeys.includes(k)&&k!=='otherDistributions'));
 return packProject({...shared,...drawing(target)},[drawing(doc),...others.filter(x=>x!==target)]);
}
export function addDistribution(doc,others,name,blank){
 const distribution={name:distributionName(name,[doc,...others]),id:blank.id};
 return switchDistribution(doc,[...others,drawing({...blank,distribution})],distribution.id);
}
export function projectSummary(doc){
 const all=[doc,...(doc.otherDistributions||[])];
 const names=all.map(d=>d.distribution?.name).filter(Boolean).sort((a,b)=>a.localeCompare(b,'de',{numeric:true}));
 return {names:names.join(' · '),count:all.length,pages:all.reduce((n,d)=>n+d.pages.length,0)};
}

// Validate every book with the same checks as a single legacy CAD file. Keep
// shared customer/project data only at the root, even after a JSON import.
export function validateDistributions(raw,doc,validateBook,fail){
 const siblings=raw.otherDistributions??[];
 if(!Array.isArray(siblings)||siblings.length&&!raw.distribution)fail();
 const names=new Set(),ids=new Set();
 function header(v){
  if(!v||typeof v.id!=='string'||!v.id||v.id.length>100||ids.has(v.id)||typeof v.name!=='string')fail();
  const name=distributionName(v.name),key=name.toLocaleLowerCase();
  if(names.has(key))fail();
  names.add(key);ids.add(v.id);
  return {id:v.id,name};
 }
 if(raw.distribution!==undefined)doc.distribution=header(raw.distribution);
 if(siblings.length)doc.otherDistributions=siblings.map(other=>{
  if(!other||other.otherDistributions!==undefined)fail();
  const distribution=header(other.distribution);
  const {otherDistributions,distribution:active,planning,pdfSchema,links,...shared}=doc;
  const validated=validateBook({...shared,schema:'',ratedCurrent:'',...drawing(other)});
  return drawing({...validated,distribution});
 });
 return doc;
}
