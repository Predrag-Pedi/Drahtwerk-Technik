import {clone,project,page,validateProject,duplicatePage,wirePoints,size} from './model.mjs?v=20261119-9';
import {bounds,DRAW,pathAt} from './geometry.mjs?v=20261119-7';
import {embeddedBus,alignToBus} from './busbars.mjs';
import {selectionBounds,moveSelection} from './selection.mjs?v=20261119-7';
import {reconcilePageOrder} from './page-order.mjs?v=20261119-7';

const members=p=>[...p.elements.map(e=>({kind:'element',id:e.id})),...p.wires.map(w=>({kind:'wire',id:w.id}))];

// A reusable drawing contains no project header, other sheets or external
// references. Keep actual geometry, editable descriptions and internal wiring.
function drawing(source,selection){
 if(source?.type!=='schema'||source.standardType)throw Error('Ein normales Schemablatt wählen.');
 if(selection?.some(s=>!['element','wire'].includes(s.kind)))throw Error('Ganze Geräte und Verbindungen auswählen.');
 const p=page('schema',source.number);
 p.id=source.id;p.bus=source.bus;p.grid=source.grid;
 const selected=selection&&new Set(selection.map(s=>s.id));
 p.elements=clone(source.elements.filter(e=>!selected||selected.has(e.id)));
 if(selected&&p.elements.some(e=>e.autoConnect)&&!p.elements.some(embeddedBus))p.bus=true;
 const ids=new Set(p.elements.map(e=>e.id));
 const internal=r=>r?.page===source.id&&ids.has(r.element);
 for(const e of p.elements){
  if(e.targetPage!==source.id)e.targetPage='';
  delete e.dispoSource;
  for(const f of Object.values(e.functions||{}))if(!internal(f.owner))delete f.owner;
  for(const [key,ref] of Object.entries(e.tariffAssignments||{}))if(!internal(ref))delete e.tariffAssignments[key];
 }
 const wires=source.wires.filter(w=>!selected||selected.has(w.id)||ids.has(w.templateOwner)||ids.has(w.from?.element)&&ids.has(w.to?.element));
 const wireIds=new Set(wires.map(w=>w.id));
 p.wires=wires.map(w=>{
  const copy=clone(w);
  copy.points=clone(wirePoints(source,w));
  if(!ids.has(w.templateOwner))delete copy.templateOwner;
  for(const k of ['from','to'])if(!ids.has(w[k]?.element)&&!wireIds.has(w[k]?.wire))copy[k]=null;
  return copy;
 });
 if(!p.elements.length&&!p.wires.length)throw Error('Die Vorlage enthält noch keine Zeichnung.');
 return p;
}

export function validateCompanyTemplate(value){
 if(!value||!['selection','sheet'].includes(value.kind)||typeof value.name!=='string'||!value.name.trim()||value.name.length>80)throw Error('Vorlagenname mit 1 bis 80 Zeichen eingeben.');
 const d=project();d.pages=[value.sheet];
 const p=validateProject(d).pages[0];
 return {name:value.name.trim(),kind:value.kind,sheet:drawing(p)};
}

export function makeCompanyTemplate(name,source,selection=null){
 return validateCompanyTemplate({name,kind:selection?'selection':'sheet',sheet:drawing(source,selection)});
}

function extent(p){
 const boxes=members(p).map(s=>selectionBounds(p,s));
 return {left:Math.min(...boxes.map(b=>b.left)),right:Math.max(...boxes.map(b=>b.right)),top:Math.min(...boxes.map(b=>b.top)),bottom:Math.max(...boxes.map(b=>b.bottom))};
}
function placeGroup(target,group,path){
 if(target.elements.length+target.wires.length+group.elements.length+group.wires.length>5000)throw Error('Maximal 5000 Elemente pro Seite.');
 if(group.elements.some(embeddedBus))throw Error('Eine Einspeisung als ganzes Blatt einfügen.');
 const b=extent(group),anchor=group.elements.find(e=>e.template?.labels?.length);
 const x=anchor?anchor.x+anchor.template.labels[0].anchor.x*size(anchor,group)[0]/anchor.template.viewWidth:(b.left+b.right)/2;
 const dx=path===''?0:(Number(path)-pathAt(x))*(DRAW.right-DRAW.left)/10;
 if(path!==''&&(!Number.isInteger(Number(path))||Number(path)<0||Number(path)>9))throw Error('Strompfad 0 bis 9 wählen.');
 let dy;
 for(const e of group.elements.filter(e=>e.autoConnect)){
  const q={...e,x:e.x+dx};
  if(!alignToBus(q,target))throw Error('Die Anschlüsse erreichen die Sammelschiene nicht.');
  if(dy!==undefined&&Math.abs(q.y-e.y-dy)>.2)throw Error('Die Anschlussabstände passen nicht zur Sammelschiene.');
  dy=q.y-e.y;
 }
 moveSelection(group,members(group),dx,dy||0);
 const box=extent(group);
 if(box.left<DRAW.left-.001||box.right>DRAW.right+.001||box.top<DRAW.top-.001||box.bottom>DRAW.bottom+.001)throw Error('Die Auswahl reicht über den Blattrand.');
 const collides=a=>box.left<a.right&&box.right>a.left&&box.top<a.bottom&&box.bottom>a.top;
 const blocked=target.elements.some(e=>{
  const feed=embeddedBus(e);
  return feed?feed.body.some(b=>box.left<b.right&&box.right>b.left):collides(bounds(e,...size(e,target)));
 });
 if(blocked||target.wires.some(w=>collides(selectionBounds(target,{kind:'wire',id:w.id}))))throw Error('Bereich belegt. Einen anderen Pfad oder ein neues Blatt wählen.');
 for(const e of group.elements){
  if(e.targetPage===group.id)e.targetPage=target.id;
  for(const f of Object.values(e.functions||{}))if(f.owner?.page===group.id)f.owner.page=target.id;
  for(const ref of Object.values(e.tariffAssignments||{}))ref.page=target.id;
  if(!e.template&&e.tag.startsWith(String(group.number)))e.tag=String(target.number)+e.tag.slice(String(group.number).length);
 }
 target.elements.push(...group.elements);target.wires.push(...group.wires);
}

export function planCompanyTemplate(original,activeId,value,path=''){
 const {kind,sheet}=validateCompanyTemplate(value);
 const doc=clone(original),target=doc.pages.find(p=>p.id===activeId);
 if(target?.type!=='schema'||target.standardType)throw Error('Ein normales Schemablatt wählen.');
 const group=duplicatePage(doc,sheet);
 let active=target;
 if(kind==='selection'&&path!=='new')placeGroup(target,group,path);
 else{
  if(doc.pages.length>=200)throw Error('Maximal 200 Seiten pro Verteilung.');
  doc.pages.splice(doc.pages.indexOf(target)+1,0,group);active=group;
 }
 reconcilePageOrder(doc,original);
 return {doc,active:active.id,selection:kind==='selection'?members(group):[]};
}
