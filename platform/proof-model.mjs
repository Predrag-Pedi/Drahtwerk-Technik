// SchaltBase working forms. Section references follow SN EN IEC 61439-1:2021.
// These are records of the specialist's decisions, never automatic test results.
export const baseStandard='SN EN IEC 61439-1:2021';
export const proofTitles={routine:'Stücknachweis',design:'Bauartnachweis',declaration:'Konformitätserklärung'};
export const proofKinds=Object.keys(proofTitles);
export const results={open:'Offen',pass:'Erfüllt',fail:'Nicht erfüllt',na:'Nicht anwendbar'};
export const measurements={ac:'Spannungsprüfung AC',dc:'Isolationswiderstand DC',other:'Weitere Messung'};
export const methods={test:'Prüfung',assessment:'Begutachtung',comparison:'Vergleich',calculation:'Berechnung',system:'Systemnachweis'};
// Offer only methods relevant to the particular section. A system reference
// identifies supporting evidence, it does not replace a verification method.
const bySection={
 '10.2':['test','system'],'10.3':['test','assessment'],'10.4':['test','assessment'],
 '10.5.2':['test'],'10.5.3':['test','comparison'],
 '10.6':['assessment'],'10.7':['assessment'],'10.8':['assessment'],
 '10.9.2':['test'],'10.9.3':['test','assessment'],'10.9.4':['test'],'10.9.5':['test'],'10.9.6':['test'],
 '10.10':['test','comparison','calculation'],'10.11':['comparison','test'],
 '10.12':['test','assessment'],'10.13':['test']
};
export const methodsFor=section=>Object.fromEntries(bySection[section].map(k=>[k,methods[k]]));
export const checks={
 routine:[
  ['11.2','Gehäuse und Schutzart','Berührungs-, Fremdkörper- und Wasserschutz'],
  ['11.3','Luft- und Kriechstrecken','Sichtkontrolle, Messung oder Prüfung'],
  ['11.4','Schutz gegen elektrischen Schlag','PE-Durchgängigkeit und Schraubverbindungen'],
  ['11.5','Einbau und Kennzeichnung der Geräte','Abgleich mit den Fertigungsunterlagen'],
  ['11.6','Verdrahtung und elektrische Verbindungen','Leiter, Anschlüsse und Anzugsmomente'],
  ['11.7','Anschlüsse für externe Leiter','Klemmen und Zuordnung gemäss Unterlagen'],
  ['11.8','Mechanische Funktion','Betätigung, Verriegelungen und Verschlüsse'],
  ['11.9','Isolationseigenschaften','Messungen oder Prüfprotokoll unten erfassen'],
  ['11.10','Kennzeichnung und Dokumentation','Vollständigkeit und Zuordnung'],
  ['11.10','Verdrahtung und Funktion','Schaltfolge und Betriebsverhalten']
 ],
 design:[
  ['10.2','Werkstoffe, Bauteile und Gehäuse'],
  ['10.3','Schutzart der Kombination (IP)'],
  ['10.4','Luft- und Kriechstrecken'],
  ['10.5.2','Durchgängigkeit des Schutzleiterkreises'],
  ['10.5.3','Kurzschlussfestigkeit des Schutzleiterkreises'],
  ['10.6','Geräteeinbau und EMV der Betriebsmittel'],
  ['10.7','Interne Stromkreise und Verbindungen'],
  ['10.8','Anschlüsse für externe Leiter'],
  ['10.9.2','Isolationsfestigkeit bei Betriebsfrequenz'],
  ['10.9.3','Stossspannungsfestigkeit'],
  ['10.9.4','Isolierstoffgehäuse'],
  ['10.9.5','Aussenliegende isolierende Bediengriffe'],
  ['10.9.6','Mit Isolierstoff umhüllte aktive Teile'],
  ['10.10','Erwärmungsgrenzen'],
  ['10.11','Kurzschlussfestigkeit der Stromkreise'],
  ['10.12','Elektromagnetische Verträglichkeit'],
  ['10.13','Mechanische Funktion']
 ]
};
export const fieldLabels={
 maker:'Hersteller',address:'Herstelleradresse',description:'Produktbeschreibung',identifier:'Produkt-, Chargen- oder Seriennummer',
 manufactured:'Herstellungsdatum',productStandard:'Produktnorm mit Ausgabestand',additional:'Weitere Normen, Änderungen und Spezifikationen',
 ratedCurrent:'Bemessungsstrom InA (A)',voltage:'Bemessungsspannung Un (V)',frequency:'Bemessungsfrequenz fn (Hz)',ip:'Schutzart (IP)',
 person:'Prüfperson',place:'Ort',date:'Datum',notes:'Bemerkungen und Beilagen',protocol:'Externes Messprotokoll zu 11.9',
 role:'Funktion',signAddress:'Abweichende Geschäftsadresse',legislation:'Anwendbare Vorschriften',
 circuit:'Stromkreis',testVoltage:'Prüfspannung (V)',reading:'Messwert mit Einheit / Ergebnis',instrument:'Prüfgerät',method:'Verfahren'
};
export const commonFields=['maker','address','description','identifier','manufactured','productStandard','additional','ratedCurrent','voltage','frequency','ip'];
export const measurementFields=['circuit','testVoltage','reading','instrument'];
const signature=['person','place','date','notes'];
const fields={routine:[...signature,'protocol'],design:signature,declaration:[...signature,'role','signAddress','legislation']};
export const blankMeasurement=()=>({method:'',circuit:'',testVoltage:'',reading:'',instrument:''});
const blank=keys=>Object.fromEntries(keys.map(k=>[k,'']));
export function assemblyDetails(plant){
 const sizes=[plant.width,plant.height,plant.depth];
 const dimensions=sizes.some(Boolean)?'B × H × T  '+sizes.map(v=>v||'–').join(' × ')+' mm':'';
 return [dimensions,plant.colour].filter(Boolean).join(' · ');
}
export function newProofs(order,plant){
 const company=order.companyProfile||{};
 const common={...blank(commonFields),maker:company.name||'',address:[company.street,[company.postcode,company.city].filter(Boolean).join(' '),company.country].filter(Boolean).join(', '),
  description:[plant.name,plant.type].filter(Boolean).join(' · ').slice(0,400),ip:(plant.ip||'').slice(0,100)};
 const forms={plantId:plant.id,common};
 for(const kind of proofKinds){
  forms[kind]=blank(fields[kind]);
  if(checks[kind])forms[kind].rows=checks[kind].map(()=>({result:'open',method:'',reference:''}));
 }
 forms.routine.measurements=[];
 forms.declaration.confirmed=false;
 return forms;
}
export function proofsFor(order,plant){
 return order.plantProofs?.find(f=>f.plantId===plant.id)??newProofs(order,plant);
}
export const maxLength=key=>({maker:200,notes:2000,additional:1000,legislation:800,address:1024,signAddress:600,description:400,reference:300,protocol:300,ip:100}[key]||160);
const invalid=()=>{throw Object.assign(Error('Bitte die Eingaben in den Anlagennachweisen prüfen.'),{status:400});};
function clean(data,keys){
 return Object.fromEntries(keys.map(key=>{
  const v=data?.[key];
  if(typeof v!=='string'||v.length>maxLength(key)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))invalid();
  const value=v.trim();
  if(value&&['date','manufactured'].includes(key)&&(!/^\d{4}-\d\d-\d\d$/.test(value)||!Number.isFinite(Date.parse(value))||!new Date(value).toISOString().startsWith(value)))invalid();
  return [key,value];
 }));
}
const choice=(items,key)=>typeof key==='string'&&Object.hasOwn(items,key)?key:invalid();
// Replace only editable content. Identifiers, allocation and the firm snapshot belong to the order.
export function validateProofs(data,plant,today){
 if(!data||data.plantId!==plant.id)invalid();
 const out={plantId:plant.id,common:clean(data?.common,commonFields)};
 if(plant.typeNumber)out.common.identifier='';
 for(const kind of proofKinds){
  const part=data[kind];
  out[kind]=clean(part,fields[kind]);
  if(!checks[kind])continue;
  if(!Array.isArray(part.rows)||part.rows.length!==checks[kind].length)invalid();
  out[kind].rows=part.rows.map((r,i)=>({
   result:choice(results,r?.result),method:kind==='design'&&r.method!==''?choice(methodsFor(checks.design[i][0]),r.method):'',
   ...clean(r,['reference'])
  }));
 }
 const list=data.routine.measurements;
 if(!Array.isArray(list)||list.length>80)invalid();
 out.routine.measurements=list.map(m=>({...clean(m,measurementFields),method:m.method===''?'':choice(measurements,m.method)}));
 if(typeof data.declaration.confirmed!=='boolean')invalid();
 out.declaration.confirmed=data.declaration.confirmed;
 if(today&&[out.common.manufactured,...proofKinds.map(k=>out[k].date)].some(v=>v>today))
  throw Object.assign(Error('Herstellungs- und Prüfdaten dürfen nicht in der Zukunft liegen.'),{status:400});
 if(out.declaration.confirmed&&!proofStatus(out,plant).declaration.ready)invalid();
 return out;
}

export function rowComplete(row,kind,index){
 if(row.result==='na')return Boolean(row.reference.trim())&&!(kind==='routine'&&checks.routine[index][0]==='11.9');
 return row.result==='pass'&&(kind==='routine'||Boolean(row.method&&row.reference.trim()));
}
export function proofStatus(forms,plant){
 const c=forms.common,shared=commonFields.filter(k=>!['additional','identifier'].includes(k)&&!c[k].trim()).map(k=>fieldLabels[k]);
 if(!plant.typeNumber&&!c.identifier.trim())shared.push(fieldLabels.identifier);
 // Do not silently select an applicable product part or infer the EN edition from an IEC year.
 if(c.productStandard.trim()&&!/61439\s*[-–]\s*(?:[2-9]|[1-9]\d+)\b.*\b(?:19|20)\d{2}\b/i.test(c.productStandard))shared.push('Produktteil und Ausgabejahr prüfen');
 const state={};
 for(const kind of proofKinds){
  const part=forms[kind],issues=[...shared];
  const required=kind==='declaration'?['person','role','place','date','legislation']:['person','place','date'];
  for(const key of required)if(!part[key].trim())issues.push(key==='person'&&kind==='declaration'?'Unterzeichnende Person':fieldLabels[key]);
  if(part.date&&part.date<c.manufactured&&kind==='routine')issues.push('Prüfdatum vor Herstellung');
  if(kind==='routine'){
   const ms=part.measurements;
   if(!ms.some(m=>['ac','dc'].includes(m.method))&&!part.protocol.trim())issues.push('Messung oder Protokoll zu 11.9');
   if(ms.some(m=>!m.method||measurementFields.some(k=>!m[k].trim())))issues.push('Messung unvollständig');
  }
  let failed=false;
  if(part.rows){
   failed=part.rows.some(r=>r.result==='fail');
   const missing=part.rows.flatMap((row,i)=>rowComplete(row,kind,i)?[]:[checks[kind][i][0]]);
   if(missing.length)issues.push('Prüfpunkte '+[...new Set(missing)].join(', '));
   if(!missing.length&&!part.rows.some(r=>r.result==='pass'))issues.push('Nachweismethoden prüfen');
  }else{
   for(const other of ['routine','design']){
    if(!state[other].complete)issues.push(proofTitles[other]);
    else if(part.date&&part.date<forms[other].date)issues.push('Ausstellungsdatum vor Nachweis');
   }
  }
  const ready=issues.length===0;
  if(kind==='declaration'&&!part.confirmed)issues.push('Freigabe zur Unterschrift');
  state[kind]={failed,ready,complete:issues.length===0,signed:!issues.length&&Boolean(part.signed),issues};
 }
 return state;
}
export function orderProofStatus(order){
 const list=(order.plants||[]).map(plant=>proofStatus(proofsFor(order,plant),plant));
 const missing=proofKinds.filter(k=>list.some(s=>!s[k].complete));
 const unsigned=list.reduce((n,s)=>n+proofKinds.filter(k=>s[k].complete&&!s[k].signed).length,0);
 return {missing,unsigned,open:list.reduce((n,s)=>n+proofKinds.filter(k=>!s[k].complete).length,0),failed:list.some(s=>s.routine.failed||s.design.failed)};
}
