import {sourceKey,buildAccessories,conventionalNH,singlePoleLS} from './device-facts.mjs';
import {pdfDevices,pdfKinds} from './pdf-schema.mjs';
import {schemaRows} from './schema-assembly.mjs?v=20261119-7';
import {functionBmk,functionData} from './references.mjs?v=20261119-7';
import {symbols} from './model.mjs?v=20261221';
import {macroBindings,outgoingFields} from './macro-config.mjs?v=20261119-7';
import {articleForFunction,articleSummary,manufacturers} from './protection-catalog.mjs?v=20261119-7';
import {deviceText} from './circuit-data.mjs?v=20261119-7';

const compact=s=>String(s??'').replace(/\s+/g,' ').trim();
const nameOf=value=>/^[.\s-]*$/.test(value||'')?'':compact(value);
const join=items=>[...new Set(items.map(compact).filter(Boolean))].join(' / ');
const isX=r=>r.f.element.kind==='terminal'||r.f.element.template?.labels?.some(l=>l.key===r.f.key&&l.letter==='X');
const plateType={meter:'Zählerplatte',fuse:'Sicherungsabdeckung',rear:'Rückwand',blank:'Blindabdeckung',cover:'Abdeckung',slots:'Geräteabdeckung'};
const profiles={copper:'Kupferschiene','wire-basket':'Gitterbahn','wiring-duct':'Verdrahtungskanal','smissline-stop':'Endhalter Smissline',smissline:'Smissline'};
const order=(a,b)=>a.localeCompare(b,'de',{numeric:true});
const textValue=(e,k)=>e.textEdits?.[k]??e.template?.details?.texts?.find(t=>t.key===k)?.text??'';
const tagOf=(doc,p,e,key)=>key?functionBmk(doc,p,e,key):'';
function designation(r){
 const {element:e,key}=r.f;
 if(!e.template)return symbols[e.kind]?.name||e.kind;
 const letter=e.template.labels?.find(l=>l.key===key)?.letter;
 const type=({F:'Schutzgerät',K:'Relais / Schütz',Q:'Schalter',P:'Messgerät',T:'Wandler',S:'Schalter',H:'Meldegerät',X:'Klemme'})[letter];
 return join([type,e.template.name.replaceAll('_',' ')]);
}
function rating(r,a){
 const {element:e,key}=r.f;
 if(a)return articleSummary(a);
 if(!e.template)return e.value;
 const ratings=deviceText(e,key).match(/\b\d+(?:[.,]\d+)?\s?(?:mA|A|kV|V|kW|kA|Hz)\b|\b[BCD]\d{0,3}\b/g);
 return join(ratings||[]);
}
function connectionIndex(doc,page,rows){
 const names=new Map(),elements=new Map(page.elements.map(e=>[e.id,e]));
 for(const r of rows){
  const e=r.f.element,t=e.terminalStrip;
  const name=t?`${t.name}:${t.number}`:r.bmk;
  if(name)names.set(e.id,join([names.get(e.id),name]));
 }
 // A path may have bends, junctions, explicitly joined conductors and open ends.
 // Follow only saved electrical links. Mere proximity is not a connection.
 const graph=new Map(),atDevice=new Map();
 const add=(map,key,value)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(value);};
 const link=(a,b)=>{add(graph,a,b);add(graph,b,a);};
 for(const wire of page.wires){
  for(const end of [wire.from,wire.to]){
   if(end?.wire)link(wire.id,end.wire);
   if(end?.connection)link(wire.id,'point:'+end.connection);
   if(end?.element){
    add(atDevice,end.element,wire.id);
    if(elements.get(end.element)?.kind==='junction')link(wire.id,'junction:'+end.element);
   }
  }
 }
 const wires=new Map(page.wires.map(w=>[w.id,w]));
 function connected(id){
  const ids=new Set(atDevice.get(id)),terminals=new Set(),labels=new Set(),destinations=new Set();
  for(const key of ids){
   for(const other of graph.get(key)||[])ids.add(other);
   const w=wires.get(key);if(!w)continue;
   if(w.cable?.destination)destinations.add(w.cable.destination);
   if(w.cable?.code||w.label)labels.add(w.cable?.code||w.label);
   for(const end of [w.from,w.to])if(end?.element&&end.element!==id&&names.has(end.element)){
    terminals.add(names.get(end.element));
    const peer=elements.get(end.element);
    if(peer?.kind==='terminal'&&!peer.terminalStrip&&peer.text&&peer.text!==symbols.terminal.name)destinations.add(peer.text);
   }
  }
  return {peers:join([...terminals]),labels:join([...labels]),destination:join([...destinations])};
 }
 return {names,connected};
}
export function planTables(doc){
 const terminals=[],cables=[],legend=[],parts=new Map(),byPage=new Map(),byCable=new Map();
 // One electrical function can represent several physical single-pole units.
 const split=new Map();
 for(const page of doc.pages.filter(p=>p.type==='dispo'))for(const e of page.elements){
  if(!e.dispoSource||!e.generatedDispo||!conventionalNH(e)&&!singlePoleLS(e))continue;
  const key=sourceKey(e.dispoSource);
  if(!split.has(key))split.set(key,[]);
  split.get(key).push(e);
 }
 for(const r of schemaRows(doc)){
  if(!byPage.has(r.f.page))byPage.set(r.f.page,[]);
  byPage.get(r.f.page).push(r);
 }
 const addPart=(title,type,make,article,tag,unit='Stk.',quantity=1)=>{
  const key=JSON.stringify([title,type,make,article,unit]);
  if(!parts.has(key))parts.set(key,{title,type,make,article,unit,quantity:0,tags:[]});
  const group=parts.get(key);group.quantity+=quantity;group.tags.push(tag);
 };
 for(const p of doc.pages.filter(p=>p.type==='schema')){
  const rows=byPage.get(p)||[],{names,connected}=connectionIndex(doc,p,rows);
  const cableLinks=new Map(),outlets=new Map();
  for(const e of p.elements.filter(e=>e.template)){
   const fields=outgoingFields(e.template);
   const description=key=>functionData(e,key).description||functionData(e,key).circuitName;
   for(const f of fields)outlets.set(e.id+':'+f.key,description(f.key)||nameOf(textValue(e,f.textKey))||f.value||e.circuitName||'');
   for(const b of macroBindings(e.template)){
    const value=compact(textValue(e,b.cableKey));if(!value)continue;
    const terminal=tagOf(doc,p,e,b.terminalKey),device=tagOf(doc,p,e,b.deviceKey);
    const field=fields.find(x=>x.key===b.deviceKey)||(fields.length===1?fields[0]:null);
    const dest=(field&&outlets.get(e.id+':'+field.key))||(b.deviceKey&&description(b.deviceKey))||'';
    if(b.deviceKey&&dest&&!outlets.get(e.id+':'+b.deviceKey))outlets.set(e.id+':'+b.deviceKey,dest);
    const section=value.match(/\d+\s*(?:[x×gG]\s*\d+\s*)+(?:[.,]\d+)?\s*mm[²2]?/i)?.[0]||'';
    cables.push(['',terminal||device,dest,section?value.replace(section,'').trim():value,section,'',String(p.number)]);
    if(b.terminalKey)cableLinks.set(e.id+':'+b.terminalKey,{value,device,dest,section:textValue(e,b.sectionKey)});
   }
  }
  for(const r of rows){
   const {element:e,key,data}=r.f,t=e.terminalStrip;
   if(data.role==='contact'||!r.bmk&&!t)continue;
   if(isX(r)){
    const link=cableLinks.get(e.id+':'+key),connections=connected(e.id);
    const section=data.terminalSection?data.terminalSection+' mm²':link?.section||'';
    terminals.push([t?.name||r.bmk,String(t?.number??''),t?.label||data.description||'',section,
     link?.device||connections.peers,link?.value||connections.labels,link?.dest||connections.destination||(!t?nameOf(r.description):''),String(p.number)]);
    // A macro X label identifies a strip, not a known quantity of physical poles.
    if(e.kind==='terminal')addPart('Klemme',join([section,e.value]),'','',names.get(e.id));
    continue;
   }
   const article=articleForFunction(e,key),title=designation(r),type=rating(r,article);
   const make=manufacturers[article?.manufacturer||data.manufacturer]||'';
   const desc=outlets.get(e.id+':'+key)||data.description||(!e.template&&connected(e.id).destination)||nameOf(r.description);
   legend.push([r.bmk,title,type,desc||'',r.path]);
   const separate=split.get(sourceKey({page:p.id,element:e.id,key}));
   if(separate)for(const part of separate){
    const detail=conventionalNH(part)?(part.neutral?'NH00 · 1P + N':'NH00 · 1P'):'LS · 1P';
    addPart(title,join([detail,type]),manufacturers[part.manufacturer]||make,'',r.bmk);
   }
   else addPart(title,type,make,article?.article||'',r.bmk);
  }
  for(const w of p.wires){
   const c=w.cable||{};
   // Phase labels alone are not cables.
   if(!Object.values(c).some(v=>v.trim())&&!/\d\s*[x×gG]\s*\d|^-?\d*W\d+/i.test(w.label||''))continue;
   const start=names.get(w.from?.element)||'',end=c.destination||names.get(w.to?.element)||'';
   const id=c.code||(!c.type&&!c.section?w.label:'')||'';
   const row=[id,start,end,c.type||'',c.section||'',c.length||'',String(p.number)];
   const key=id&&JSON.stringify([id,...row.slice(3,6)]);
   if(key&&byCable.has(key)){
    const prev=byCable.get(key);for(const i of [1,2,6])prev[i]=join([prev[i],row[i]]);
   }else{if(key)byCable.set(key,row);cables.push(row);}
  }
 }
 // Imported devices have a source PDF page but no native symbol or wire.
 if(doc.pdfSchema){
  const imported=pdfDevices(doc.pdfSchema).devices;
  for(const r of doc.pdfSchema.rows){
   const device=imported.find(d=>d.tag===r.tag);
   if(!device||legend.some(l=>l[0]===r.tag))continue;
   const title=pdfKinds[r.kind],type=join([r.current?r.current+' A':'',r.fuseType,
    ['ls','fi','fils'].includes(r.kind)?r.poles+'P'+(r.neutral?'+N':''):'']);
   legend.push([r.tag,title,type,r.note&&!r.checked?'Prüfen':'',r.hint==='Manuell ergänzt'?'Manuell':'PDF '+r.page]);
   addPart(title,type,'','',r.tag,'Stk.',split.get(sourceKey(device.source))?.length||1);
  }
 }
 // Count the actual build materials once. Generated symbol copies already have
 // a physical counterpart in the schema. Construction profiles are lengths.
 for(const p of doc.pages.filter(p=>p.type==='dispo')){
  for(const e of p.elements){
   if(e.kind==='cabinet'){
    const mm=nums=>nums.map(v=>Math.round(v)).join(' × ')+' mm';
    addPart(e.cabinetOptions?'Schrankfeld':'Rahmen',mm([e.width,e.height,...(e.depth?[e.depth]:[])]),'','',`Blatt ${p.number}`);
    for(const part of e.dispoStructure||[]){
     if(['rail','duct'].includes(part.kind)){
      const label=profiles[part.profile],length=Math.round(Math.max(part.width,part.height));
      const type=part.drawingLabel||(!label&&part.profile)||mm([Math.min(part.width,part.height),...(part.depth?[part.depth]:[])]);
      if(part.profile==='smissline-stop')addPart(label,type,'','',`Blatt ${p.number}`);
      else addPart(label||(part.kind==='rail'?'Tragschiene':'Kanal'),type,'','',`Blatt ${p.number}`,'mm',length);
     }
     if(part.kind==='plate')addPart(plateType[part.plateType]||'Platte',mm([part.width,part.height]),'','',`Blatt ${p.number}`);
    }
   }else if(e.generatedDispo&&e.profile==='smissline'){
    addPart('Smissline-Schiene',e.smisslinePE?e.smisslinePE+' PE':e.template?.name,'ABB','',`Blatt ${p.number}`);
   }else if(e.generatedDispo&&Object.hasOwn(buildAccessories,e.dispoKind)){
    const type=e.dispoKind==='smissline-accessory'?e.tag:e.template?.name?.replaceAll('_',' ').trim();
    addPart(buildAccessories[e.dispoKind],type||e.frameStyle||'','','',`Blatt ${p.number}`);
   }else if(e.generatedDispo&&e.dispoKind==='terminal'&&(e.frameStyle?.startsWith('transfer-')||e.dispoSource?.element==='incoming-supply')){
    addPart(e.frameStyle?.startsWith('transfer-')?'Feldübergabeblock':'Einspeiseblock',e.template?.name||'','','',`Blatt ${p.number}`);
   }else if(!e.generatedDispo&&['template','module','rail','duct','plate'].includes(e.kind)){
    addPart(e.template?.name||symbols[e.kind].name,e.value||[e.width,e.height].join(' × ')+' mm','','',e.tag||`Blatt ${p.number}`);
   }else if(e.generatedDispo&&e.dispoKind==='meter'&&e.dispoSource?.element.startsWith('dispo-reserve-meter-')&&e.meterState!=='empty'){
    addPart('Reserve-Zählerplatz','Ausgebaut','','',`Blatt ${p.number}`);
   }
  }
 }
 terminals.sort((a,b)=>order(a[0],b[0])||Number(a[1])-Number(b[1]));
 legend.sort((a,b)=>order(a[0],b[0]));
 const items=[...parts.values()].map(g=>[String(g.quantity),g.unit,g.title,g.type,g.make,g.article,[...new Set(g.tags)].join(', ')]);
 return {
  terminals:{headers:['Leiste / BMK','Nr.','Anschluss','Querschnitt','Verbunden mit','Kabel / Leiter','Abgang / Ziel','Blatt'],widths:[145,54,138,113,150,180,207,65],rows:terminals},
  cables:{headers:['Kabel','Von','Nach / Abgang','Kabeltyp','Adern / Querschnitt','Länge (m)','Blatt'],widths:[130,140,260,210,165,82,65],rows:cables},
  parts:{headers:['Menge','Einheit','Bauteil','Ausführung','Hersteller','Artikelnr.','Kennzeichen / Ort'],widths:[64,60,219,226,112,140,231],rows:items},
  legend:{headers:['Kennzeichen','Gerät','Typ / Wert','Abgang / Verwendung','Blatt.Pfad'],widths:[143,250,245,325,89],rows:legend}
 };
}
