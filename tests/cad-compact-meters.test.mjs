import {horizontalCT} from '../cad/ct-template.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {frameLayout} from '../cad/frame-layout.mjs';import {defaultConfig} from '../cad/dispo.mjs';import {meterCells} from '../cad/meter-layout.mjs';import {example} from './cad-dispo-finishing.test.mjs';
import {project,validateProject} from '../cad/model.mjs';import {placement} from '../cad/placement.mjs';import {templateMarkup,validateTemplate} from '../cad/template.mjs';import {buildAutomaticDispo} from '../cad/dispo-auto.mjs';import {alignMeterFuses,moveDispoElements,swapDispoDrop} from '../cad/dispo-move.mjs';import {svgPage} from '../cad/render.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL('../'+p,import.meta.url))),details=read('cad/template-details.json'),template=id=>validateTemplate({...read('cad/templates/'+id+'.json'),details:details[id]}),fetcher=async p=>({ok:true,json:async()=>read(p.split('?')[0])});
export async function compactFixture(){const d=project('Kompakte Messung'),s=d.pages[1],p=d.pages[2];p.dispoConfig={...defaultConfig(),width:1258,height:2000};for(let i=0;i<7;i++){const e=placement(s,'template',{x:50+i*150,y:40},true,0,template(i===0?'tl-0016':'tl-0007'));e.circuitName=i===6?'Allgemein':i===0?'Gesamtmessung':'Abgang '+i;s.elements.push(e);}const g=await buildAutomaticDispo(d,p,fetcher);Object.assign(p,{elements:g.elements,scale:g.scale,dispoConfig:g.config});return {d,p};}
test('normal meters fill independent cells around a late CT pair in two rows',()=>{const meters=Array.from({length:7},(_,i)=>({name:'Zähler '+i,circuitName:i===0?'Allgemein':'Abgang',...(i===6?{measurementOwner:'ct'}:{})}));const p=meterCells(meters,5);assert.equal(p.rows,2);assert.equal(p.cells.get(meters[0]),5);assert.equal(p.occupied.size,8);assert.ok(p.occupied.has(p.cells.get(meters[6])+5));assert.equal(new Set(p.cells.values()).size,7);});
test('RSE then Allgemein have priority; an absent RSE creates no empty place',()=>{for(const rse of [false,true]){const ms=[{name:'Wohnung'}, {name:'Zähler',circuitName:'Allgemein'},...(rse?[{name:'RSE'}]:[])],p=meterCells(ms,4),order=[...p.cells].sort((a,b)=>a[1]-b[1]).map(([m])=>m);assert.equal(order[0].name,rse?'RSE':'Zähler');assert.equal(p.occupied.size,ms.length);}});
test('mixed fallback can still use empty meter cells for required apparatus',()=>{const ds=example(),meters=ds.filter(d=>d.kind==='meter');meters.push({kind:'meter',tag:'P6',width:180,height:260,depth:100});ds.push(meters.at(-1));meters[0].measurementOwner='ct';ds.push(...[{kind:'test-terminal',width:220,height:130},{kind:'voltage-fuse',width:140,height:92},...Array.from({length:3},()=>({kind:'transformer',width:121.1*6606/10000,height:43.7}))].map((e,i)=>({...e,tag:'CT'+i,depth:70,measurementOwner:'ct'})));const l=frameLayout(ds,{...defaultConfig(),width:1258,height:2000,_upperDevices:false});assert.deepEqual(l.overflow,[]);assert.equal(l.placed.filter(d=>d.kind==='meter').length,7);const top=Math.min(...l.parts.filter(p=>p.plateType==='meter').map(p=>p.y));assert.ok(l.parts.filter(p=>p.plateType==='slots'&&p.y>=top).reduce((n,p)=>n+p.width,0)>=500);const ct=l.placed.filter(d=>d.kind==='transformer');assert.equal(new Set(ct.map(d=>d.y)).size,1);assert.ok(ct[1].x>=ct[0].x+ct[0].width-.001);});
test('original CTs remain side by side, unscaled and editable after save; unrelated meters stay independent',async()=>{const {d,p}=await compactFixture(),restored=validateProject(d).pages[2],cts=restored.elements.filter(e=>e.dispoKind==='transformer'),meters=restored.elements.filter(e=>e.dispoKind==='meter');assert.equal(cts.length,3);assert.equal(new Set(cts.map(e=>e.y)).size,1);assert.ok(cts.every(e=>Math.abs(e.width-121.1*6606/10000)<.001&&e.height===43.7&&e.template.width===e.width&&e.template.height===43.7));assert.equal(meters.filter(e=>e.measurementOwner).length,1);assert.equal(new Set(meters.map(e=>e.y)).size,2);assert.equal(meters[0].circuitName,'Allgemein');assert.ok(svgPage(d,p).includes('Gesamtmessung'));});
test('three meter rows have non-overlapping feeders that survive realignment after reopen',async()=>{const d=project('Drei Reihen'),s=d.pages[1],p=d.pages[2];p.dispoConfig={...defaultConfig(),width:758,height:2000};for(let i=0;i<7;i++)s.elements.push(placement(s,'template',{x:50+i*150,y:40},true,0,template('tl-0007')));const g=await buildAutomaticDispo(d,p,fetcher);Object.assign(p,{elements:g.elements,scale:g.scale});const restored=validateProject(d).pages[2],meters=restored.elements.filter(e=>e.dispoKind==='meter'),fuses=restored.elements.filter(e=>e.dispoKind==='fuse').sort((a,b)=>a.x-b.x),old=fuses.map(e=>e.x),f=1200/420/restored.scale;assert.equal(new Set(meters.map(e=>e.y)).size,3);for(let i=1;i<fuses.length;i++)assert.ok(fuses[i].x>=fuses[i-1].x+fuses[i-1].width*f-.001);alignMeterFuses(restored);assert.ok(fuses.every((e,i)=>Math.abs(e.x-old[i])<.001));});
test('same supply starts with its small-device bank, four-pole combs stay separate',()=>{const ds=[{kind:'fils',tag:'4P',poles:3,width:72,height:119.4},{kind:'ls',tag:'1P',poles:1,width:27,height:98,phase:'L1'},{kind:'fils',tag:'2P',poles:1,width:36,height:90,phase:'L1'}].map(e=>({...e,depth:70,manufacturer:'hager',circuitName:'Allgemein'}));const l=frameLayout(ds,{...defaultConfig(),width:758,height:1520});assert.deepEqual(l.overflow,[]);const small=l.placed.find(e=>e.tag==='1P'),large=l.placed.find(e=>e.tag==='4P');assert.ok(small.x<large.x);assert.equal(l.placed.find(e=>e.tag==='2P').x-small.x,27+54);assert.ok(l.parts.some(e=>e.profile==='comb'&&e.width===72));});
test('Schneider small RCBO bank precedes the four-pole bank even when schema order is reversed',()=>{const ds=[{tag:'4P',poles:3,width:90,height:119.4},{tag:'2P',poles:1,width:36,height:90}].map(e=>({...e,kind:'fils',depth:70,manufacturer:'schneider',circuitName:'Allgemein'}));const l=frameLayout(ds,{...defaultConfig(),width:758,height:1520});assert.deepEqual(l.overflow,[]);assert.equal(l.placed[0].tag,'2P');assert.equal(l.placed[1].tag,'4P');});
test('horizontal CT keeps original body geometry and places editable captions above it',()=>{const original=template('tl-0849'),t=horizontalCT(original);assert.deepEqual(t.paths,original.paths.slice(0,-1));assert.equal(t.height,original.height);assert.ok(Math.abs(t.width/t.viewWidth-original.width/original.viewWidth)<1e-12);for(const l of t.details.texts)for(const r of l.runs){assert.deepEqual(r.matrix.slice(0,4),[1,0,0,1]);assert.ok(r.matrix[5]<1132);}assert.equal(original.width,121.1);});
test('a hole above Allgemein before a CT pair is filled by the next meter',()=>{const meters=Array.from({length:7},(_,i)=>({kind:'meter',name:'Zähler '+i,tag:'P'+i,width:180,height:260,depth:100,circuitName:i===0?'Allgemein':'Wohnung',...(i===1?{measurementOwner:'ct'}:{})})),devices=[...meters,...Array.from({length:18},(_,i)=>({kind:'ls',tag:'F'+i,width:27,height:98,depth:70,manufacturer:'hager',poles:1,phase:'L'+(i%3+1),circuitName:'Wohnung'}))],l=frameLayout(devices,{...defaultConfig(),width:1258,height:2000});assert.deepEqual(l.overflow,[]);const plates=l.parts.filter(p=>p.plateType==='meter'),top=Math.min(...plates.map(p=>p.y)),left=Math.min(...plates.map(p=>p.x));assert.ok(plates.some(p=>p.x===left&&p.y===top));for(const slot of l.parts.filter(p=>p.plateType==='slots'))for(const meter of plates.filter(p=>p.y===slot.y))assert.ok(slot.x>=meter.x+meter.width);});
test('site limits with two reserve meters and a CT bundle ignore old manual frame dimensions',async()=>{const {d,p}=await compactFixture();Object.assign(p.dispoConfig,{autoSize:true,width:2000,depth:400,maxWidth:2000,maxHeight:2000,maxDepth:165,passageWidth:1000,reserveMeters:2});const g=await buildAutomaticDispo(d,p,fetcher);assert.ok(g.config.fields>=2);assert.ok(g.config.width<=2000);assert.ok(g.config.fieldWidths.every(w=>w<=1000&&(w-8)%250===0));assert.equal(g.config.depth,165);assert.equal(g.elements.filter(e=>e.dispoKind==='meter').length,9);assert.equal(g.elements.filter(e=>e.dispoKind==='transformer').length,3);});

test('five meters including CT fill six cells in two rows, freeing the complete upper device zone',()=>{const meters=Array.from({length:5},(_,i)=>({kind:'meter',name:'Zähler '+i,tag:'P'+i,width:180,height:260,depth:100,circuitName:i===0?'Allgemein':'Wohnung',...(i===1?{measurementOwner:'ct'}:{})}));const plan=meterCells(meters,3);assert.equal(plan.rows,2);assert.equal(plan.occupied.size,6);const ds=[...meters,...Array.from({length:12},(_,i)=>({kind:'ls',tag:'F'+i,width:27,height:98,depth:70,poles:1,manufacturer:'hager',phase:'L'+(i%3+1),circuitName:'Allgemein'})),{kind:'terminal',incoming:true,width:53,height:320,depth:70,source:{page:'p',element:'incoming-supply',key:'$'}}],l=frameLayout(ds,{...defaultConfig(),width:758,height:1920});assert.deepEqual(l.overflow,[]);const top=Math.min(...l.parts.filter(p=>p.plateType==='meter').map(p=>p.y));assert.equal(top,700);assert.ok(l.placed.filter(d=>d.kind==='ls').every(d=>d.y+d.height<top));assert.ok(!l.parts.some(p=>p.plateType==='slots'&&p.y>=top));assert.equal(l.parts.filter(p=>p.plateType==='slots'&&p.y===300).reduce((n,p)=>n+p.width,0),750);});

test('dragging either direct meter onto the transformer bay trades the whole column, including the second meter',async()=>{
 const {p,d}=await compactFixture();
 const meter=name=>p.elements.find(e=>e.dispoKind==='meter'&&e.circuitName===name);
 const ct=meter('Gesamtmessung'),x=ct.x,other=meter('Abgang 1').x;
 function drag(from,to){
  const before=structuredClone(p);
  moveDispoElements(p,new Set([from.id]),to.x-from.x,to.y-from.y,true);
  assert.equal(swapDispoDrop(p,before,[{kind:'element',id:from.id}],{preview:true}),true);
  validateProject(d);
 }
 drag(meter('Allgemein'),ct);
 for(const name of ['Allgemein','Abgang 1'])assert.ok(Math.abs(meter(name).x-x)<.01);
 assert.ok(Math.abs(meter('Gesamtmessung').x-other)<.01);
 drag(meter('Gesamtmessung'),meter('Abgang 1'));
 for(const name of ['Allgemein','Abgang 1'])assert.ok(Math.abs(meter(name).x-other)<.01);
 assert.ok(Math.abs(meter('Gesamtmessung').x-x)<.01);
});

test('reloading catalogue details keeps each compact CT label and click area above its own body',async()=>{
 const {d}=await compactFixture(),restored=validateProject(d),p=restored.pages[2];
 const cts=p.elements.filter(e=>e.dispoKind==='transformer');
 assert.equal(cts.length,3);
 for(const e of cts){
  const t=e.template,draw=()=>templateMarkup(t,t.width,t.height,{},e.textEdits,true);
  const original=draw();
  // Opening the project reattaches the untrimmed catalogue's side caption.
  t.details=details[t.id];
  assert.equal(draw(),original);
  assert.match(original,/transform="matrix\(1 0 0 1 3303 850\)"[^>]*text-anchor="middle"/);
  const rect=original.match(/<rect data-template-text="t0"[^>]* x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)"/);
  const [x,y,width,height]=rect.slice(1).map(Number);
  assert.equal(x+width/2,0);
  assert.ok(width<t.viewWidth && 850+y>-413 && 850+y+height<1132);
 }
 const svg=svgPage(restored,p);
 assert.equal((svg.match(/transform="matrix\(1 0 0 1 3303 850\)"/g)||[]).length,3);
 for(const e of cts)assert.ok(svg.includes('>'+e.tag+'</text>'));
});

test('custom CT captions respect offsets, fit long lines and leave full-width templates unchanged',()=>{
 const raw=template('tl-0849'),t=horizontalCT(raw),edited={t0:'WANDLERMESSUNG\nL2'};
 const draw=(part,offsets)=>templateMarkup(part,part.width,part.height,{},edited,false,'',offsets);
 const svg=draw(t,{t0:{x:12,y:-5}});
 const lines=[...svg.matchAll(/<text [^>]*matrix\(1 0 0 1 3315 ([^)]*)\)[^>]*font-size="([^"]+)"[^>]*>([^<]+)<\/text>/g)];
 assert.deepEqual(lines.map(m=>m[3]),edited.t0.split('\n'));
 assert.ok(+lines[0][1]<+lines[1][1] && +lines[1][1]<1132);
 assert.ok(+lines[0][2]*lines[0][3].length<t.viewWidth);
 assert.doesNotMatch(svg,/data-template-text/);
 assert.doesNotMatch(draw(raw,{}),/text-anchor="middle"/);
 assert.deepEqual(raw,template('tl-0849'));
});
