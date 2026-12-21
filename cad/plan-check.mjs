import {schemaDevices} from './dispo.mjs?v=20261221';
import {sourceKey,deviceFacts,conventionalNH,singlePoleLS,buildAccessories} from './device-facts.mjs';
import {meterTotals} from './dispo-description.mjs?v=20261221';

const auxiliary=new Set(Object.keys(buildAccessories));
function physical(e){
 return e.tag&&!auxiliary.has(e.dispoKind)&&!e.frameStyle?.startsWith('transfer-')&&
  (e.dispoSource||!e.generatedDispo&&['template','module'].includes(e.kind));
}
function at(doc,ref){
 const page=doc.pages.find(p=>p.id===ref.page);
 return page&&{page,element:page.elements.find(e=>e.id===ref.element)};
}
function seenTag(e){
 const text=e.template?.details?.texts?.find(t=>t.text.trim()==='BMK');
 return (text&&e.textEdits?.[text.key])||e.tag||'';
}
export function checkPlan(doc){
 const issues=[],placed=new Map(),assigned=new Set(),manual=[],direct=new Map(),dispos=doc.pages.filter(p=>p.type==='dispo');
 let devices=[],duplicates=[],warnings=[],matched=0;
 function issue(title,tag,note,schema,dispo){issues.push({title,tag,note,schema,dispo});}
 try{({devices,duplicates=[],warnings}=schemaDevices(doc));}
 catch(e){return {issues:[{title:'Schema prüfen',note:e.message}],matched:0,total:0};}
 for(const duplicate of duplicates)issue('Doppelt im Schema',duplicate.tag,'Kennzeichen innerhalb dieser Verteilung eindeutig vergeben.',at(doc,duplicate.source));
 for(const note of warnings)if(!note.includes('mehrfach vorhanden'))issue('Schema prüfen','',note);
 for(const page of dispos){
  if(page.appliedConfig&&JSON.stringify(page.dispoConfig)!==JSON.stringify(page.appliedConfig))
   issue('Aufbau prüfen','','Die Einstellungen wurden nach der letzten Übernahme geändert. Die Ausführungsspezifikation zeigt den übernommenen Aufbau.',null,{page});
  const totals=meterTotals(page.elements),desc=page.elements.find(e=>e.dispoDescription)?.text;
  const stated=desc?.match(/(\d+) Zählerpl(?:atz|ätze), davon\s+(\d+) Reserve/);
  if((totals.total&&/Zählerplätze insgesamt vorgesehen/.test(desc))||
    stated&&(+stated[1]!==totals.total||+stated[2]!==totals.reserve))
    issue('Zählerplätze','',`Beschreibung prüfen. ${totals.total} Plätze, davon ${totals.reserve} Reserve.`,null,{page});
  for(const element of page.elements.filter(physical)){
   const item={page,element};
   if(element.dispoKind==='switch'&&element.directInputFacts)direct.set(element.directInputFacts,item);
   if(!element.dispoSource){manual.push(item);continue;}
   const key=sourceKey(element.dispoSource);
   if(!placed.has(key))placed.set(key,[]);
   placed.get(key).push(item);
  }
 }
 const expected=devices.filter(d=>d.tag&&d.include!==false);
 for(const d of expected){
  const schema=at(doc,d.source),items=placed.get(sourceKey(d.source))||[];
  if(d.incoming&&!items.length){
   // A direct Smissline main replaces the physical input terminal. Both the
   // actual source and its facts must still agree, including after reloading.
   const key=JSON.stringify([sourceKey(d.source),d.tag,deviceFacts(d)]);
   if(direct.delete(key)){matched++;continue;}
  }
  if(!items.length){
   const byName=manual.filter(x=>x.element.tag===d.tag);
   for(const x of byName)assigned.add(x);
   issue(byName.length?'Zuordnung prüfen':'Fehlt in der Dispo',d.tag,byName.length?'Dasselbe Kennzeichen ist manuell platziert. Die Verknüpfung fehlt.':'Im Schema erfasst, noch ohne Aufbauposition.',schema,byName[0]);
   continue;
  }
  placed.delete(sourceKey(d.source));
  const first=items[0].element,nh=conventionalNH(first);
  const count=nh?3:singlePoleLS(first)?d.poles||1:1;
  const extra=new Set();let ok=true;
  if(items.length!==count){
   ok=false;issue('Anzahl prüfen',d.tag,`${items.length} von ${count} Aufbaupositionen vorhanden.`,schema,items.at(-1));
  }
  for(const item of items){
   const e=item.element,tag=seenTag(e),diff=[];
   const phase=e.phase||'';
   if(phase&&extra.has(phase)&&items.length===count)diff.push('Phase mehrfach platziert');
   extra.add(phase);
   if((tag!==d.tag&&tag!==d.tag+' '+phase)||e.tag!==d.tag)diff.push(`Kennzeichen in der Dispo ${tag}`);
   if(e.current&&d.current&&e.current!==d.current)diff.push(`${d.current} A im Schema, ${e.current} A in der Dispo`);
   if(e.schemaFacts&&e.schemaFacts!==deviceFacts(d)&&!diff.length)diff.push('Gerätedaten oder Stromkreis im Schema geändert');
   if(e.dispoKind&&e.dispoKind!==d.kind)diff.push('Gerätetyp abweichend');
   if(diff.length){ok=false;issue('Abweichung',d.tag,diff.join(' · '),schema,item);}
  }
  if(ok)matched++;
 }
 for(const item of direct.values())issue('Direkteinspeisung prüfen',item.element.tag,'Die zugeordnete Einspeisung fehlt oder wurde geändert.',null,item);
 for(const items of placed.values())for(const item of items)issue('Nur in der Dispo',item.element.tag,'Die gespeicherte Schemaquelle ist nicht mehr vorhanden.',null,item);
 for(const item of manual)if(!assigned.has(item))issue('Manuelle Position',item.element.tag,'Keine automatische Zuordnung zu einem Schemagerät.',null,item);
 return {issues,total:expected.length,matched};
}
