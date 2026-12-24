import {page,size,wirePoints} from './model.mjs?v=20261119-9';
import {pathAt,localPoint,bounds} from './geometry.mjs?v=20261119-7';
import {macroAtPath} from './macro-workflow.mjs?v=20261119-7';
import {applyMacroDraft,outgoingFields,macroFields,createMacroDraft,setMacroValue,initializeMacroArticles,sectionForCurrent} from './macro-config.mjs?v=20261119-7';
import {protectionFields} from './protection-fields.mjs?v=20261119-7';
import {embeddedBus,pageBus} from './busbars.mjs';
import {alignMacro,meterParentFor} from './alignment.mjs?v=20261119-7';
import {placement} from './placement.mjs?v=20261119-7';
import {inheritBus,connectionCandidates,connectSelected} from './continuations.mjs?v=20261119-7';
import {reconcilePageOrder} from './page-order.mjs?v=20261119-7';

const single={ls:[25,26,27],fils:[32,33,34]};
const triple={ls:[21,22,23,24],fils:[28,29,30,31]};
const catalogId=n=>'tl-'+String(n).padStart(4,'0');
const itemError=(line,message)=>Error(`Eintrag ${line} · ${message}`);

function splitEntry(raw,line){
 const child=raw.startsWith('+');
 let s=child?raw.slice(1).trim():raw,path=null;
 // "Pfad" is a reserved qualifier. Never silently put a typo in the caption.
 const marks=[...s.matchAll(/(?:^|\s)(?:Strom)?Pfad\b\s*:?\s*(\S+)/gi)];
 if(marks.length){
  if(marks.length>1||!/^[0-9]$/.test(marks[0][1]))throw itemError(line,'Pfad einmal mit einer Zahl von 0 bis 9 angeben.');
  path=Number(marks[0][1]);
  s=s.replace(marks[0][0],' ').trim().replace(/\s{2,}/g,' ');
 }
 if(/(?:^|\s)(?:Strom)?Pfad\b/i.test(s))throw itemError(line,'Pfad einmal mit einer Zahl von 0 bis 9 angeben.');
 if(child&&/^Keller(?:abgang)?(?:\s+L[123])?$/i.test(s)){
  const phase=s.match(/L[123]$/i)?.[0]||'';
  s=`FI/LS C13 1PN ${phase} Keller`;
 }
 return {s,child,path};
}
export function parseOutgoings(text){
 const entries=text.split(/[\n;]+|,(?=\s*(?:\+|(?:ls|fi[\s/-]*ls|nhs?|zähler(?:abgang)?|zaehler(?:abgang)?|(?:strom)?pfad)\b))/i)
  .flatMap(s=>s.split(/\s+(?=\+\s*(?:keller(?:abgang)?|ls|fi[\s/-]*ls|nhs?|(?:strom)?pfad)\b)/i)).map(s=>s.trim()).filter(Boolean);
 if(!entries.length)throw Error('Mindestens einen Abgang eingeben.');
 if(entries.length>200)throw Error('Höchstens 200 Abgänge auf einmal einfügen.');
 let mainPhase=0,childPhase=0,parent=null;
 const groups=new Map();
 const rows=entries.map((raw,i)=>{
  const line=i+1,{s,child,path}=splitEntry(raw,line);
  if(child&&!parent)throw itemError(line,'Ein Zusatzabgang mit + braucht einen vorangehenden Zähler.');
  let phase=child?childPhase:mainPhase;
  const ls=/^(ls|fi[\s/-]*ls)\s+([bcd])\s*(\d{1,3})\s*a?\s+([13])\s*[pl]\s*\+?\s*n(?:\s*\+?\s*pe\b)?\s+(.+)$/i.exec(s);
  const other=/^(nhs?|(?:zähler|zaehler)(?:abgang)?)\s+(\d{1,3})\s*a?\s+(?:3[pl]\+?n(?:\+?pe)?\s+)?(.+)$/i.exec(s);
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
  const row={line,kind,current,curve,residual,poles,name,spec,id:catalogId(number),path};
  if(child){
   if(kind==='meter')throw itemError(line,'Einen weiteren Zähler ohne + in eine neue Zeile schreiben.');
   row.parent=parent.line;
   groups.get(parent).push(row);
   childPhase=phase;
  }else{
   parent=kind==='meter'?row:null;
   if(parent)groups.set(parent,[]);
   mainPhase=phase;
   childPhase=0;
  }
  if(assigned!==null)row.phase=assigned+1;
  return row;
 });
 for(const [meter,branches] of groups){
  if(!branches.length)continue;
  const [branch]=branches;
  if(branches.length===1&&branch.kind==='fils'&&branch.poles===1){
   // The three original Zusatzabgang drawings attach to L1/L2/L3 and N
   // below the meter, without touching the supply bus.
   branch.id=catalogId(7+branch.phase);
   branch.direct=true;
   if(branch.path!==null){
    if(!branch.path||meter.path!==null&&branch.path!==meter.path+1)
     throw itemError(branch.line,'Der direkte Zusatzabgang belegt den Pfad rechts neben dem Zähler.');
    meter.path=branch.path-1;
   }
  }else meter.id=catalogId(11);
 }
 return rows;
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
 const count=p.elements.filter(e=>(e.template&&!embeddedBus(e)&&!['tl-0008','tl-0009','tl-0010'].includes(e.template.id))||['ls','fils','meter','fuse'].includes(e.kind)).length;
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

// The lower part of a Zusatzabgang intentionally shares drawing space with its
// own meter. Only the original phase and neutral inputs may touch the meter.
function directOutlet(p,meter,part,path){
 const {t,draft}=part,local={...p,elements:[meter]};
 const e=placement(local,'template',{x:meter.x+50,y:400},false,0,t,false);
 if(!e||!alignMacro(e,local,500))throw Error('Rechts vom Zähler fehlt Platz für den Zusatzabgang.');
 if(meterParentFor(e,{...p,elements:[...p.elements,meter]})!==meter)
  throw Error('Anschluss des Zusatzabgangs ist nicht eindeutig.');
 const [w,h]=size(e,p),b=bounds(e,w,h),label=t.labels.find(l=>l.letter==='F');
 const anchor=label&&localPoint(e,w,h,label.anchor.x*w/t.viewWidth,label.anchor.y*h/t.viewHeight);
 if(!anchor||pathAt(anchor.x)!==path+1)throw Error('Der Zusatzabgang passt nicht auf den Nachbarpfad.');
 if(overlapsDrawing(p,e)||p.elements.some(other=>{
  if(!other.template)return false;
  const boxes=embeddedBus(other)?.body||[bounds(other,...size(other,p))];
  return boxes.some(a=>a.left<b.right&&a.right>b.left&&(a.bottom===undefined||a.bottom>b.top&&a.top<b.bottom));
 }))throw Error('Der Zusatzabgang überschneidet sich mit der Zeichnung.');
 if(p.elements.length+p.wires.length+2>5000)throw Error('Maximal 5000 Elemente pro Seite.');
 return applyMacroDraft(e,draft);
}

export function planOutgoings(original,activeId,rows,templates,density='auto'){
 if(!rows.length||!['auto','3','4'].includes(String(density)))throw Error('Abgänge und Aufteilung prüfen.');
 const doc=structuredClone(original);
 const first=doc.pages.find(p=>p.id===activeId);
 if(first?.type!=='schema'||first.standardType)throw Error('Ein normales Schemablatt wählen.');
 if(!pageBus(first))throw Error('Eine eindeutige Sammelschiene ist nötig. Sammelschienen einschalten oder eine Einspeisung wählen.');
 doc.links??=[];
 const items=[],children=new Map(),main=[],branches=[];
 for(const row of rows){
  const t=templates.get(row.id),part={row,t,...configure(row,t)};
  if(row.parent){
   if(!children.has(row.parent))throw itemError(row.line,'Zugehöriger Zähler fehlt.');
   children.get(row.parent).push(part);
  }else{
   main.push(part);
   if(row.kind==='meter')children.set(row.line,[]);
  }
 }
 function draw(parts,start){
  let sheet=start;
  const limit=density==='auto'?(parts.some(({row})=>['meter','nhs'].includes(row.kind))?3:4):Number(density);
  let layout=sheetLayout(sheet,limit);
  for(const {row,t,draft,cable} of parts){
   const related=children.get(row.line)||[],direct=related[0]?.row.direct?related[0]:null;
   let inserted=false,reason='';
   for(let attempt=0;attempt<2&&!inserted;attempt++){
    if(attempt){
     sheet=addSheet(doc,sheet);
     if(row.parent)sheet.title=start.title;
     layout=sheetLayout(sheet,limit);
    }
    if(layout.left<=0)continue;
    // Explicit paths may be requested in any order. Refuse occupied paths
    // instead of silently moving this outlet to another position.
    const fixed=row.path!=null;
    const candidates=fixed?[row.path]:layout.paths;
    for(const path of candidates){
     let e,extra;
     try{
      e=macroAtPath(sheet,t,path,{draft});
      if(!e.autoConnect||overlapsDrawing(sheet,e))throw Error('Der Pfad ist belegt oder erreicht die Sammelschiene nicht.');
      if(direct)extra=directOutlet(sheet,e,direct,path);
     }catch(error){reason=error.message;continue;}
     if(related.length&&!direct)e.continuationOnly=true;
     sheet.elements.push(structuredClone(e));layout.left--;
     layout.paths=layout.paths.filter(v=>fixed?Math.abs(v-path)>=2:v>=path+2);
     items.push({...row,cable,path,sheet,element:e.id});
     if(extra){
      sheet.elements.push(structuredClone(extra));
      items.push({...direct.row,cable:direct.cable,path:path+1,sheet,element:extra.id,meter:row.name});
     }else if(related.length)branches.push({sheet,id:e.id,related,row});
     inserted=true;break;
    }
    if(fixed&&!inserted)throw itemError(row.line,`Pfad ${row.path} · ${reason}`);
   }
   if(!inserted)throw itemError(row.line,reason||'Kein passender Strompfad.');
  }
  return sheet;
 }
 let last=draw(main,first);
 // Each metered group starts an independent four-conductor bus. Never bridge
 // it to the unmetered supply or divert an existing main continuation.
 for(const {sheet,id,related,row} of branches){
  if(doc.pages.length>=200)throw Error('Maximal 200 Seiten. Die Liste wurde nicht eingefügt.');
  const target=page('schema',last.number+1);
  target.title=row.name;
  doc.pages.splice(doc.pages.indexOf(last)+1,0,target);
  const ends=connectionCandidates(doc,sheet).filter(a=>a.kind==='template'&&a.element===id);
  if(ends.length!==4||!['L1','L2','L3','N'].every(phase=>ends.some(a=>a.phase===phase)))
   throw itemError(row.line,'Die vier Zähleranschlüsse sind nicht eindeutig.');
  connectSelected(doc,ends,{page:target.id,kind:'bus',side:'left',phase:'L1'});
  last=draw(related,target);
 }
 reconcilePageOrder(doc,original);
 for(const item of items){
  if(item.parent&&!item.direct)item.meter=item.sheet.title;
  if(item.kind==='meter'){
   const outgoing=items.find(child=>child.parent===item.line);
   if(outgoing)item.destination=outgoing.direct?'Pfad '+outgoing.path:'Blatt '+outgoing.sheet.number;
  }
 }
 return {doc,items,added:doc.pages.length-original.pages.length};
}
