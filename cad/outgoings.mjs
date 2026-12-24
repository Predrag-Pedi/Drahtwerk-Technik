import {page,size,wirePoints} from './model.mjs?v=20261119-9';
import {bounds} from './geometry.mjs?v=20261119-7';
import {macroAtPath} from './macro-workflow.mjs?v=20261119-7';
import {outgoingFields,macroFields,createMacroDraft,setMacroValue,initializeMacroArticles,sectionForCurrent} from './macro-config.mjs?v=20261119-7';
import {protectionFields} from './protection-fields.mjs?v=20261119-7';
import {embeddedBus,pageBus} from './busbars.mjs';
import {inheritBus} from './continuations.mjs?v=20261119-7';
import {reconcilePageOrder} from './page-order.mjs?v=20261119-7';

const single={ls:[25,26,27],fils:[32,33,34]};
const triple={ls:[21,22,23,24],fils:[28,29,30,31]};
const catalogId=n=>'tl-'+String(n).padStart(4,'0');
const itemError=(line,message)=>Error(`Eintrag ${line} · ${message}`);

export function parseOutgoings(text){
 const entries=text.split(/[\n;]+|,(?=\s*(?:ls|fi[\s/-]*ls|nhs?|zähler|zaehler)\b)/i).map(s=>s.trim()).filter(Boolean);
 if(!entries.length)throw Error('Mindestens einen Abgang eingeben.');
 if(entries.length>200)throw Error('Höchstens 200 Abgänge auf einmal einfügen.');
 let phase=0;
 return entries.map((s,i)=>{
  const line=i+1;
  const ls=/^(ls|fi[\s/-]*ls)\s+([bcd])\s*(\d{1,3})\s*a?\s+([13])\s*[pl]\s*\+?\s*n(?:\s*\+?\s*pe\b)?\s+(.+)$/i.exec(s);
  const other=/^(nhs?|zähler|zaehler)\s+(\d{1,3})\s*a?\s+(?:3[pl]\+?n(?:\+?pe)?\s+)?(.+)$/i.exec(s);
  if(!ls&&!other)throw itemError(line,'Gerät, Strom, Polzahl oder Name fehlt. Beispiel „LS C13 1PN Licht Zimmer“.');
  const kind=ls?(ls[1].toLowerCase()==='ls'?'ls':'fils'):(/^n/i.test(other[1])?'nhs':'meter');
  const current=Number(ls?ls[3]:other[2]),poles=ls?Number(ls[4]):3,curve=ls?ls[2].toUpperCase():'';
  let name=(ls?ls[5]:other[3]).trim(),residual=null;
  let assigned=null;
  // Optional qualifiers belong before the description, in either order.
  while(name){
   const m=/^(?:L(\d+)|(\d+)\s*mA)(?:\s+|$)/i.exec(name);
   if(!m)break;
   if(m[1]){
    if(poles!==1||assigned!==null||!/^[123]$/.test(m[1]))throw itemError(line,'Einphasig L1, L2 oder L3 angeben.');
    assigned=Number(m[1])-1;
   }else{
    if(residual!==null)throw itemError(line,'Fehlerstrom nur einmal angeben.');
    if(kind!=='fils'||!Number(m[2]))throw itemError(line,'Fehlerstrom nur bei FI/LS angeben.');
    residual=Number(m[2]);
   }
   name=name.slice(m[0].length).trim();
  }
  if(kind==='fils')residual??=30;
  if(!name||name.length>200)throw itemError(line,'Einen Abgangnamen mit 1 bis 200 Zeichen angeben.');
  if(!sectionForCurrent(current))throw itemError(line,'Dieser Strom hat keine Kabelvorgabe in der Vorlage. Bitte manuell konfigurieren.');
  let number;
  if(kind==='nhs'){
   number=({25:18,40:19,63:20})[current];
   if(!number)throw itemError(line,'NHS ist mit 25, 40 oder 63 A verfügbar.');
  }else if(kind==='meter'){
   if(![25,40,63,80].includes(current))throw itemError(line,'Zähler mit 25, 40, 63 oder 80 A angeben.');
   number=7;
  }else if(poles===1){
   assigned??=phase;phase=(assigned+1)%3;
   number=kind==='fils'&&current===16?35+assigned:single[kind][assigned];
  }else number=triple[kind][Math.max(0,[13,16,20,25].indexOf(current))];
  const device={ls:'LS',fils:'FI/LS',nhs:'NHS',meter:'Zähler'}[kind];
  const spec=`${device} ${curve}${current} A · ${poles}P+N${assigned===null?'':' · L'+(assigned+1)}${residual?' · '+residual+' mA':''}`;
  return {line,kind,current,curve,residual,poles,name,spec,id:catalogId(number)};
 });
}

function configure(row,t){
 if(!t||t.id!==row.id)throw itemError(row.line,'Originalvorlage nicht verfügbar.');
 const draft=createMacroDraft(t),names=outgoingFields(t),fields=macroFields(t);
 if(names.length!==1)throw itemError(row.line,'Abgang der Vorlage nicht eindeutig.');
 draft.names[names[0].key]=row.name;
 if(row.curve){
  const profile=protectionFields(t)[0];
  if(profile?.kind!==row.kind||profile.poles!==row.poles+'P+N')throw itemError(row.line,'Vorlage und Gerät stimmen nicht überein.');
  const values={current:row.current+'A',curve:row.curve};
  if(row.residual)values.residual=row.residual+'mA';
  for(const [key,value] of Object.entries(values))setMacroValue(t,draft,profile.fields[key],value);
  initializeMacroArticles(t,draft);
  if(!draft.articles[profile.key])throw itemError(row.line,'Keine passende Ausführung im CAD-Katalog. Strom, Charakteristik und Fehlerstrom prüfen.');
 }else{
  const amps=fields.filter(f=>f.label==='Bemessungsstrom');
  if(amps.length!==1)throw itemError(row.line,'Bemessungsstrom der Vorlage nicht eindeutig.');
  setMacroValue(t,draft,amps[0].key,row.current+'A');
 }
 const cable=fields.find(f=>f.label==='Kabel');
 return {draft,cable:cable?(draft.values[cable.key]??cable.value):''};
}

// The regular macro workflow already checks other templates. Protect hand
// drawings and the occupied portion of a supply on an existing sheet too.
function overlapsDrawing(p,e){
 const b=bounds(e,...size(e,p));
 if(p.elements.some(f=>{
  if(f.template)return false;
  const a=bounds(f,...size(f,p));
  return b.left<a.right&&b.right>a.left&&b.top<a.bottom&&b.bottom>a.top;
 }))return true;
 return p.wires.some(w=>{
  const pts=wirePoints(p,w);
  return pts.slice(1).some((q,i)=>Math.min(pts[i].x,q.x)<b.right&&Math.max(pts[i].x,q.x)>b.left&&Math.min(pts[i].y,q.y)<b.bottom&&Math.max(pts[i].y,q.y)>b.top);
 });
}
function sheetLayout(p,limit){
 const feed=pageBus(p)?.body?.length>0;
 const count=p.elements.filter(e=>(e.template&&!embeddedBus(e))||['ls','fils','meter','fuse'].includes(e.kind)).length;
 return {left:Math.min(limit,feed?3:4)-count,paths:feed?[2,3,5,4,6,8,7]:limit===3?[1,2,4,3,5,7,6,8]:[1,2,3,4,5,6,7,8]};
}
function addSheet(doc,after){
 if(doc.pages.length>=200)throw Error('Maximal 200 Seiten. Die Liste wurde nicht eingefügt.');
 const next=page('schema',after.number+1);
 const outgoing=link=>[link.a,link.b].find(a=>a.page===after.id&&a.kind==='bus'&&a.side==='right');
 // Splice the new sheet into existing right-hand continuations. Keep the
 // original target, custom reference text and group on the final link.
 for(const link of doc.links){
  const end=outgoing(link);if(end)end.page=next.id;
 }
 doc.pages.splice(doc.pages.indexOf(after)+1,0,next);
 inheritBus(doc,after,next);
 return next;
}

export function planOutgoings(original,activeId,rows,templates,density='auto'){
 if(!rows.length||!['auto','3','4'].includes(String(density)))throw Error('Abgänge und Aufteilung prüfen.');
 // All changes, including renumbering and connections, stay in the preview
 // until committed as one undoable change.
 const doc=structuredClone(original);
 let sheet=doc.pages.find(p=>p.id===activeId);
 if(sheet?.type!=='schema'||sheet.standardType)throw Error('Ein normales Schemablatt wählen.');
 if(!pageBus(sheet))throw Error('Eine eindeutige Sammelschiene ist nötig. Sammelschienen einschalten oder eine Einspeisung wählen.');
 doc.links??=[];
 const limit=density==='auto'?(rows.some(r=>['meter','nhs'].includes(r.kind))?3:4):Number(density);
 const items=[];
 let layout=sheetLayout(sheet,limit);
 for(const row of rows){
  const t=templates.get(row.id),{draft,cable}=configure(row,t);
  let inserted=false;
  for(let attempt=0;attempt<2&&!inserted;attempt++){
   if(attempt){sheet=addSheet(doc,sheet);layout=sheetLayout(sheet,limit);}
   while(layout.left>0&&layout.paths.length){
    const path=layout.paths.shift();
    let e;
    try{e=macroAtPath(sheet,t,path,{draft});}
    catch(error){if(attempt)throw itemError(row.line,error.message);continue;}
    if(!e.autoConnect||overlapsDrawing(sheet,e))continue;
    sheet.elements.push(structuredClone(e));layout.left--;
    // Preserve left-to-right entry order, including on partially drawn pages.
    layout.paths=layout.paths.filter(v=>v>=path+2);
    items.push({...row,cable,path,sheet,element:e.id});
    inserted=true;break;
   }
  }
  if(!inserted)throw itemError(row.line,'Kein passender Strompfad.');
 }
 reconcilePageOrder(doc,original);
 return {doc,items,added:doc.pages.length-original.pages.length};
}
