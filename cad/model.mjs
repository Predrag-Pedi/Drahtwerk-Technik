import {validatePdfSchema} from './pdf-schema.mjs';
import {validLanguage} from './template-language.mjs';
import {validateTerminalSide} from './terminal-markers.mjs?v=20261119-7';
import {validateManualPart} from './dispo-parts.mjs?v=20261119-7';
import {validateMeasure} from './drawing-tools.mjs?v=20261119-7';
import {defaultPageTitle,normalizePageTitle} from './page-titles.mjs?v=20261119-7';
import {validateTariffs} from './tariffs.mjs?v=20261119-7';
import {frame,sourcePoint} from './alignment.mjs?v=20261119-7';
import {validateDispoMetadata,validateDispoConfig} from './dispo.mjs?v=20261119-9';
import {validateConnections} from './continuations.mjs?v=20261119-7';
import {validateTextEdits,validateTextOffsets} from './template-text.mjs?v=20261119-7';
import {functionKeys,validateFunctions,functionData} from './references.mjs?v=20261119-7';
import {W,H,MM,localPoint,pathAt} from './geometry.mjs?v=20261119-7';
export {W,H};
import {validateTemplate,templateSize} from './template.mjs?v=20261119-7';
export const uid=()=>crypto.randomUUID();
export const clone=v=>structuredClone(v);
export const GRID=10;
export const symbols={
 template:{name:'Vorlage',group:'Vorlagen',letter:'',w:100,h:100,ports:[]},
 ls:{name:'LS-Schalter',group:'Schutz',letter:'F',w:40,h:60,ports:[[20,0],[20,60]]},
 fils:{name:'FI/LS-Schalter',group:'Schutz',letter:'F',w:60,h:60,ports:[[20,0],[40,0],[20,60],[40,60]]},
 fuse:{name:'Schmelzsicherung',group:'Schutz',letter:'F',w:40,h:60,ports:[[20,0],[20,60]]},
 switch:{name:'Hauptschalter 3-polig',group:'Schalten',letter:'Q',w:80,h:60,ports:[[20,0],[40,0],[60,0],[20,60],[40,60],[60,60]]},
 coil:{name:'Schützspule',group:'Schalten',letter:'K',w:60,h:60,ports:[[30,0],[30,60]]},
 contact:{name:'Schliesser',group:'Schalten',letter:'K',w:40,h:60,ports:[[20,0],[20,60]]},
 timer:{name:'Schaltuhr',group:'Steuerung',letter:'K',w:60,h:60,ports:[[30,0],[30,60]]},
 meter:{name:'Zähler 3L+N',group:'Messung',letter:'P',w:100,h:100,ports:[[20,0],[40,0],[60,0],[80,0],[20,100],[40,100],[60,100],[80,100]]},
 terminal:{name:'Klemme',group:'Anschluss',letter:'X',w:40,h:40,ports:[[20,0],[20,40]]},
 junction:{name:'Verbindungspunkt',group:'Anschluss',letter:'',w:20,h:20,ports:[[10,10]]},
 reference:{name:'Seitenverweis',group:'Anschluss',letter:'',w:60,h:20,ports:[[0,10]]},
 plate:{name:'Montageplatte',group:'Dispo',letter:'',w:500,h:400,ports:[]},
 cabinet:{name:'Schrank / SBR',group:'Dispo',letter:'',w:220,h:360,ports:[]},
 rail:{name:'DIN-Schiene',group:'Dispo',letter:'',w:180,h:14,ports:[]},
 duct:{name:'Kabelkanal',group:'Dispo',letter:'',w:180,h:30,ports:[]},
 module:{name:'Einbaugerät',group:'Dispo',letter:'',w:40,h:80,ports:[]},
 text:{name:'Beschriftung',group:'Zeichnen',letter:'',w:160,h:30,ports:[]},
 rect:{name:'Rechteck',group:'Zeichnen',letter:'',w:160,h:100,ports:[]},
 dimension:{name:'Bemassung',group:'Zeichnen',letter:'',w:180,h:30,ports:[]}
};
export function page(type='schema',number=1){return {id:uid(),number,title:defaultPageTitle(type,number),type,scale:10,grid:true,bus:type==='schema',elements:[],wires:[]};}
export function project(name='Neues Projekt',language='de'){return {drawingLanguage:validLanguage(language),version:1,id:uid(),name,order:'',schema:'',customer:'',address:'',author:'',date:new Date().toLocaleDateString('sv-SE'),updated:Date.now(),pages:[page('cover',1),page('schema',10),page('dispo',9)]};}
export const snap=(n,enabled=true)=>enabled?Math.round(n/GRID)*GRID:n;
export function size(e,p){if(e.kind==='template'&&e.template)return templateSize(e,p);if(['cabinet','rail','duct','module','plate'].includes(e.kind))return [e.width*W/420/p.scale,e.height*W/420/p.scale];return [e.width,e.height];}
export function createElement(p,kind,x,y){const s=symbols[kind];if(!s)throw Error('Unbekanntes Symbol');const used=new Set(p.elements.map(e=>e.tag));const base=`${p.number}${s.letter}${pathAt(x+s.w/2)}`;let n=1;while(used.has(n===1?base:`${base}.${n}`))n++;
 const physical={plate:[500,400],cabinet:[800,2000],rail:[700,35],duct:[700,60],module:[54,90]}[kind];
 return {id:uid(),kind,x:snap(x),y:snap(y),width:physical?.[0]??s.w,height:physical?.[1]??s.h,rotation:0,tag:s.letter?(n===1?base:`${base}.${n}`):'',value:'',text:kind==='text'?'Beschriftung':'',targetPage:'',targetPath:0,dashed:false};}
export function ports(e,p){const f=frame(e);if(e.rotation===0&&f?.inputs?.length&&!e.template.ports?.length)return f.inputs.map((pt,index)=>({element:e.id,index,...sourcePoint(e,pt.x,pt.y)}));const [w,h]=size(e,p),s=symbols[e.kind],a=e.rotation*Math.PI/180;return (e.kind==='template'?(e.template.ports||[]).map(pt=>[pt.x/e.template.viewWidth*s.w,pt.y/e.template.viewHeight*s.h]):e.kind==='contact'&&functionData(e).contactType==='CO'?[...s.ports,[35,0]]:s.ports).map(([x,y],index)=>{x=x*w/s.w-w/2;y=y*h/s.h-h/2;return {element:e.id,index,x:e.x+w/2+x*Math.cos(a)-y*Math.sin(a),y:e.y+h/2+x*Math.sin(a)+y*Math.cos(a)};});}
export function endpoint(p,ref,fallback,seen=new Set()){
 if(ref?.connection)return p.connectionPoints?.find(q=>q.id===ref.connection)||fallback;
 if(ref?.wire){if(seen.has(ref.wire))return fallback;const w=p.wires.find(w=>w.id===ref.wire);if(!w)return fallback;const index=ref.index===0?0:w.points.length-1;seen.add(w.id);return endpoint(p,index===0?w.from:w.to,w.points[index],seen);}
 const e=p.elements.find(e=>e.id===ref?.element);if(!e)return fallback;if(ref.local){const [w,h]=size(e,p);return localPoint(e,w,h,ref.local.x*w,ref.local.y*h);}return ports(e,p)[ref.index]||fallback;
}
export function canLinkWire(p,id,ref){if(!ref?.wire)return true;const seen=new Set();const visit=key=>{if(key===id)return true;if(seen.has(key))return false;seen.add(key);const w=p.wires.find(w=>w.id===key);return [w?.from,w?.to].some(r=>r?.wire&&visit(r.wire));};return !visit(ref.wire);}
export function removeWire(p,id){for(const w of p.wires)for(const key of ['from','to'])if(w[key]?.wire===id){const i=key==='from'?0:w.points.length-1;w.points[i]=endpoint(p,w[key],w.points[i]);w[key]=null;}p.wires=p.wires.filter(w=>w.id!==id);}
export function wirePoints(p,wire){const pts=clone(wire.points);if(wire.from)pts[0]=endpoint(p,wire.from,pts[0]);if(wire.to)pts[pts.length-1]=endpoint(p,wire.to,pts.at(-1));if(wire.direct)return pts;const out=[pts[0]];for(const point of pts.slice(1)){const a=out.at(-1);if(a.x!==point.x&&a.y!==point.y)out.push({x:point.x,y:a.y});out.push(point);}return out;}
export function removeElement(p,id){for(const w of [...p.wires])if(w.templateOwner===id||(w.direct&&w.from?.element===id&&w.to?.element===id&&w.from.local&&w.to.local))removeWire(p,w.id);p.wires.forEach(w=>{const pts=wirePoints(p,w);w.points=pts.map(({x,y})=>({x,y}));if(w.from?.element===id)w.from=null;if(w.to?.element===id)w.to=null;});p.elements=p.elements.filter(e=>e.id!==id);}
export function duplicatePage(d,p){const q=clone(p),ids=new Map();q.id=uid();q.number=Math.max(...d.pages.map(p=>p.number))+1;q.title=q.number>=10&&!q.standardType&&['schema','dispo'].includes(q.type)?`Seite ${q.number}`:p.title;q.elements.forEach(e=>{const old=e.id;e.id=uid();ids.set(old,e.id);if(e.tag.startsWith(String(p.number)))e.tag=String(q.number)+e.tag.slice(String(p.number).length);if(e.targetPage===p.id)e.targetPage=q.id;});q.wires.forEach(w=>{const old=w.id;w.id=uid();ids.set(old,w.id);for(const key of ['from','to'])if(w[key]?.element)w[key].element=ids.get(w[key].element);});q.wires.forEach(w=>{if(w.templateOwner)w.templateOwner=ids.get(w.templateOwner);for(const k of ['from','to'])if(w[k]?.wire)w[k].wire=ids.get(w[k].wire);});q.elements.forEach(e=>{for(const r of e.dispoStructure||[])if(r.frameStyle?.startsWith('incoming-spd:'))r.frameStyle='incoming-spd:'+(ids.get(r.frameStyle.slice(13))||r.frameStyle.slice(13));for(const r of Object.values(e.tariffAssignments||{}))if(r.page===p.id){r.page=q.id;r.element=ids.get(r.element)||r.element;}for(const f of Object.values(e.functions||{}))if(f.owner?.page===p.id){f.owner.page=q.id;f.owner.element=ids.get(f.owner.element)||f.owner.element;}else if(f.role==='contact')delete f.owner;});const terminalNumbers=new Map();for(const e of d.pages.flatMap(p=>p.elements))if(e.terminalStrip)terminalNumbers.set(e.terminalStrip.name,Math.max(terminalNumbers.get(e.terminalStrip.name)||0,e.terminalStrip.number));for(const e of q.elements)if(e.terminalStrip){const number=(terminalNumbers.get(e.terminalStrip.name)||0)+1;if(number>9999)throw Error('Keine freien Klemmennummern mehr.');e.terminalStrip.number=number;terminalNumbers.set(e.terminalStrip.name,number);}return q;}
import {validateDistributions} from './distributions.mjs';
import {validatePlanning,validateCable} from './plan-settings.mjs';
export function validateProject(raw){
 const doc=validateBook(raw);
 return validateDistributions(raw,doc,validateBook,()=>{throw Error('Ungültige Verteilungen in der CAD-Projektdatei.');});
}
function validateBook(raw){
 const fail=()=>{throw Error('Ungültige CAD-Projektdatei.');};const str=(v,max=10000)=>typeof v==='string'&&v.length<=max?v:fail();const num=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max?v:fail();
 if(!raw||raw.version!==1||!Array.isArray(raw.pages)||!raw.pages.length||raw.pages.length>200)fail();
 const d={drawingLanguage:validLanguage(raw.drawingLanguage),version:1,id:str(raw.id,100),updated:Date.now()};for(const k of ['name','order','schema','customer','address','author','date'])d[k]=str(raw[k]);d.ratedCurrent=str(raw.ratedCurrent??'');for(const k of ['contact','customerNumber','customerAddress','customerEmail','customerPhone'])if(raw[k]!==undefined)d[k]=str(raw[k]);
 if(raw.pdfSchema!==undefined)d.pdfSchema=validatePdfSchema(raw.pdfSchema);
 if(raw.planning!==undefined)d.planning=validatePlanning(raw.planning,fail);
 const seen=new Set(),numbers=new Set();
 d.pages=raw.pages.map(p=>{if(!['schema','dispo','cover','index'].includes(p.type)||!Array.isArray(p.elements)||!Array.isArray(p.wires)||p.elements.length+p.wires.length>5000)fail();const q={id:str(p.id,100),number:num(p.number,1,9999),title:str(p.title),type:p.type,scale:num(p.scale,1,100),grid:p.grid===true,bus:p.bus===true};if(p.standardType!==undefined){if(!['cover','index','conditions','symbols','notes'].includes(p.standardType))fail();q.standardType=p.standardType;}if(p.dispoConfig!==undefined)q.dispoConfig=validateDispoConfig(p.dispoConfig);if(p.appliedConfig!==undefined)q.appliedConfig=validateDispoConfig(p.appliedConfig);if(seen.has(q.id)||numbers.has(q.number)||!Number.isInteger(q.number))fail();seen.add(q.id);numbers.add(q.number);const ids=new Set();if(p.connectionPoints!==undefined){if(!Array.isArray(p.connectionPoints)||p.connectionPoints.length>1000)fail();q.connectionPoints=p.connectionPoints.map(a=>({id:str(a.id,100),x:num(a.x,-10000,10000),y:num(a.y,-10000,10000),phase:str(a.phase)}));}q.elements=p.elements.map(e=>{if(!symbols[e.kind]||ids.has(e.id)||e.measure!==undefined&&e.kind!=='dimension')fail();ids.add(e.id);return {id:str(e.id,100),kind:e.kind,...validateMeasure(e.measure,fail),...validateTerminalSide(e.terminalSide,fail),...(e.tariffAssignments!==undefined?{tariffAssignments:validateTariffs(e.tariffAssignments,fail)}:{}),...validateDispoMetadata(e,fail),...validateManualPart(e,fail),...(e.terminalStrip!==undefined?{terminalStrip:validateTerminalStrip(e.terminalStrip,fail)}:{}),...(e.autoConnect===true?{autoConnect:true}:{}),...(e.continuationOnly===true?{continuationOnly:true}:{}),...(e.autoPhases?{autoPhases:Object.fromEntries(Object.entries(e.autoPhases).map(([k,v])=>{if(!/^\d+$/.test(k)||!e.template?.ports?.[Number(k)]||!['L1','L2','L3','N','PE'].includes(v))fail();return [k,v];}))}:{}),x:num(e.x,-10000,10000),y:num(e.y,-10000,10000),width:num(e.width,e.kind==='template'?.001:1,10000),height:num(e.height,e.kind==='template'?.001:1,10000),rotation:num(e.rotation,0,359),tag:str(e.tag),value:str(e.value),text:str(e.text),targetPage:str(e.targetPage),targetPath:num(e.targetPath,0,9),dashed:e.dashed===true,...(e.kind==='template'?{template:validateTemplate(e.template),textEdits:validateTextEdits(e.textEdits,fail),textOffsets:validateTextOffsets(e.textOffsets,fail)}:{}),...(e.functions!==undefined?{functions:validateFunctions(e.functions,functionKeys(e),fail)}:{})};});q.wires=p.wires.map(w=>{if(!Array.isArray(w.points)||w.points.length<2||w.points.length>200||ids.has(w.id))fail();ids.add(w.id);const ref=r=>{if(r==null)return null;if(r.connection){if(!q.connectionPoints?.some(a=>a.id===r.connection))fail();return {connection:str(r.connection,100)};}if(r.wire){if(!p.wires.some(x=>x.id===r.wire)||r.wire===w.id||![0,1].includes(r.index))fail();return {wire:str(r.wire,100),index:r.index};}const e=q.elements.find(e=>e.id===r.element);if(!e)fail();if(r.local)return {element:e.id,local:{x:num(r.local.x,-100,100),y:num(r.local.y,-100,100)}};if(!Number.isInteger(r.index)||r.index<0||r.index>=ports(e,q).length)fail();return {element:e.id,index:r.index};};return {id:str(w.id,100),points:w.points.map(pt=>({x:num(pt.x,-10000,10000),y:num(pt.y,-10000,10000)})),from:ref(w.from),to:ref(w.to),dashed:w.dashed===true,label:str(w.label||''),...(w.cable!==undefined?{cable:validateCable(w.cable,fail)}:{}),...(w.templateOwner?{templateOwner:str(w.templateOwner,100)}:{}),...(w.direct===true?{direct:true}:{}),...(w.stroke!==undefined?{stroke:['#000000','#ffffff','#182c42'].includes(w.stroke)?w.stroke:fail()}:{}),...(w.strokeWidth!==undefined?{strokeWidth:num(w.strokeWidth,.01,1000)}:{})};});for(const w of q.wires)for(const k of ['from','to'])if(!canLinkWire(q,w.id,w[k]))fail();return normalizePageTitle(q);});d.links=validateConnections(raw.links,d,fail);return d;
}
export function demo(){const d=project('Beispiel · Hauptverteilung');d.order='DEMO';d.author='';d.address='Musterstrasse 1, 8000 Zürich';const p=d.pages[1];p.title='Allgemeine Abgänge';for(let n=0;n<4;n++){const e=createElement(p,n===3?'timer':'fils',210+n*210,220);e.value=n===3?'230 V':'C13 A / 30 mA';p.elements.push(e);const k=createElement(p,'terminal',210+n*210,590);k.text=['Licht Treppenhaus','Steckdosen Keller','Licht Garage','Steuerung'][n];p.elements.push(k);const a=ports(e,p),b=ports(k,p);p.wires.push({id:uid(),points:[{x:a[0].x,y:80},a[0]],from:null,to:{element:e.id,index:0},label:'',dashed:false},{id:uid(),points:[a.at(-1),b[0]],from:{element:e.id,index:a.length-1},to:{element:k.id,index:0},label:'',dashed:false});}
 const q=d.pages[2],cab=createElement(q,'cabinet',240,120);cab.width=800;cab.height=1800;cab.text='SBR · Hauptverteilung';q.elements.push(cab);for(let y=170;y<550;y+=100){const rail=createElement(q,'rail',250,y);q.elements.push(rail);for(let n=0;n<6;n++){const m=createElement(q,'module',260+n*28,y-25);m.text='';q.elements.push(m);}}return d;}

export function contactDemo(){const d=project('Beispiel · Schütz und Kontakt');d.order='DEMO';const p=d.pages[1];p.title='Kontakt · Verbraucher';const q=page('schema',20);q.title='Steuerung · Schützspule';d.pages.splice(2,0,q);const contact=createElement(p,'contact',300,250),coil=createElement(q,'coil',550,250);contact.text='Kontakt auf Blatt 10';coil.text='Schütz auf Blatt 20';contact.functions={$:{role:'contact',contactType:'NO',terminals:'13–14',owner:{page:q.id,element:coil.id,key:'$'}}};p.elements.push(contact);q.elements.push(coil);return d;}

export function addStandardPages(d){const specs=[['cover',1,'Deckblatt','cover'],['index',2,'Inhaltsverzeichnis','index'],['schema',6,'Anschluss- und Umgebungsbedingungen','conditions'],['schema',7,'Symbolverzeichnis','symbols'],['schema',8,'Allgemeine Hinweise','notes']];for(const [type,n,title,standardType] of specs){let p=d.pages.find(p=>p.standardType===standardType||['cover','index'].includes(type)&&p.type===type);if(!p){if(d.pages.some(p=>p.number===n))throw Error('Blatt '+n+' ist bereits belegt.');p=page(type,n);d.pages.push(p);}Object.assign(p,{standardType,title,bus:false,grid:false});}d.pages.sort((a,b)=>a.number-b.number);return d;}

function validateTerminalStrip(v,fail){if(!v||typeof v.name!=='string'||!v.name.trim()||v.name.length>80||!Number.isInteger(v.number)||v.number<1||v.number>9999||typeof v.label!=='string'||v.label.length>80)fail();return {name:v.name,number:v.number,label:v.label,first:!!v.first};}
