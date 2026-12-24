import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {page,project,ports,createElement,size,validateProject} from '../cad/model.mjs';
import {validateTemplate,templateLabels} from '../cad/template.mjs';
import {BUS,DRAW} from '../cad/geometry.mjs';
import {placement} from '../cad/placement.mjs';
import {macroAtPath} from '../cad/macro-workflow.mjs';
import {alignPage} from '../cad/alignment.mjs';
import {pageBus,embeddedBus,contactTolerance} from '../cad/busbars.mjs';
import {inheritBus,connectionPoint} from '../cad/continuations.mjs';
import {parseOutgoings,planOutgoings} from '../cad/outgoings.mjs';
import {svgPage} from '../cad/render.mjs';
import {makeCompanyTemplate,planCompanyTemplate} from '../cad/company-templates.mjs';

const details=JSON.parse(readFileSync(new URL('../cad/template-details.json',import.meta.url)));
function get(id){
 const t=validateTemplate(JSON.parse(readFileSync(new URL(`../cad/templates/${id}.json`,import.meta.url))));
 t.details=details[id];
 return t;
}
function drawing(){
 const d=project(),p=page('schema',10);d.pages=[p];return {d,p};
}
function plan(d,p,text,density){
 const rows=parseOutgoings(text),templates=new Map(rows.map(r=>[r.id,get(r.id)]));
 return planOutgoings(d,p.id,rows,templates,density);
}
const example='ls c13 1pn Licht Zimmer, fils c16 1pn Steckdose Küche';
function connected(p,e){
 assert.equal(e.autoConnect,true);
 for(const [i,pt] of ports(e,p).entries()){
  const r=pageBus(p).rails[e.template.ports[i].phase];
  assert.ok(pt.x>=r.left&&pt.x<=r.right);
  assert.ok(Math.abs(r.y-pt.y)<=contactTolerance);
 }
}
for(const id of ['tl-0000','tl-0002','tl-0003']){
 test(id+' · embedded supply frees paths, protects the incoming body and snaps both placement methods',()=>{
  for(const bus of [false,true]){
   const {p,d}=drawing();p.bus=bus;
   const feed=placement(p,'template',{x:45,y:350},false,0,get(id),false);
   p.elements.push(feed);
   assert.ok(embeddedBus(feed));assert.notEqual(pageBus(p).rails.L1.y,BUS.L1);
   assert.throws(()=>macroAtPath(p,get('tl-0025'),0));
   for(const macro of ['tl-0025','tl-0026','tl-0027','tl-0035','tl-0018']){
    const e=macroAtPath(p,get(macro),4);
    connected(p,e);assert.ok(e.y+size(e,p)[1]<=DRAW.bottom+.001);
   }
   const mouse=placement(p,'template',{x:580,y:160},true,0,get('tl-0032'));
   connected(p,mouse);p.elements.push(mouse);
   assert.throws(()=>macroAtPath(p,get('tl-0025'),4),/überschneidet/);
   mouse.y-=6;assert.equal(alignPage(p),1);connected(p,mouse);
   const output=svgPage(d,p,{editor:true});
   assert.equal((output.match(/data-auto-port=/g)||[]).length,2);
   const saved=validateProject(JSON.parse(JSON.stringify(d))).pages[0];connected(saved,saved.elements[1]);
   assert.ok(!placement(p,'template',{x:820,y:150},false,0,get('tl-0036'),false).autoConnect);
  }
 });
}
test('only complete verified supply artwork counts, with no partial connection outside a reduced rail',()=>{
 const {p}=drawing();p.bus=false;
 const feed=placement(p,'template',{x:90,y:40},false,0,get('tl-0001'),true,{dimensions:{width:230,height:15}});
 p.elements.push(feed);
 assert.ok(pageBus(p));assert.throws(()=>macroAtPath(p,get('tl-0025'),8),/Sammelschiene/);
 assert.equal(macroAtPath(p,get('tl-0025'),2).autoConnect,true);
 feed.rotation=180;assert.equal(pageBus(p),null);
 feed.rotation=0;feed.template.paths=get('tl-0025').paths;assert.equal(pageBus(p),null);
});
test('text accepts Swiss aliases, retains commas in names and assigns phases explicitly or in sequence',()=>{
 const rows=parseOutgoings(example+'\nFI/LS B13 1P+N L3 30mA Licht, WC;LS C 16 A 3PN Lüftung\nls c13 1pn Garage');
 assert.deepEqual(rows.map(r=>r.id),['tl-0025','tl-0036','tl-0034','tl-0022','tl-0025']);
 assert.equal(rows[2].name,'Licht, WC');assert.equal(rows[2].residual,30);
 assert.throws(()=>parseOutgoings(example+'\nFehler'),/Eintrag 3/);
 for(const text of ['LS C13 1PN','FI C16 1PN Bad','LS B16 3PN L3 Test','LS C13 1PN L4 Bad','NHS 500 A HV','LS C99 1PN Test'])assert.throws(()=>parseOutgoings(text));
});
test('native LS and FI/LS remain editable through save and restore, without a manufacturer binding',()=>{
 const {d,p}=drawing(),before=structuredClone(d);
 const batch=plan(d,p,example);assert.deepEqual(d,before);
 const restored=validateProject(JSON.parse(JSON.stringify(batch.doc))),q=restored.pages[0];
 assert.equal(q.elements.length,2);const [ls,fils]=q.elements;
 assert.equal(ls.functions['2F3'].description,'Licht Zimmer');assert.equal(fils.functions['5F3'].description,'Steckdose Küche');
 assert.equal(fils.functions['5F3'].manufacturer,'auto');assert.equal(fils.functions['5F3'].protectionArticleId,undefined);
 assert.ok(fils.functions['5F3'].protectionSpecId);
 assert.equal(templateLabels(fils,q)['5F3'],'10F3');
 assert.ok(batch.items[1].cable.includes('2.5mm'));
 assert.match(svgPage(restored,q),/Steckdose Küche/);
 const changed=plan(d,p,'LS B16 1PN Büro').items[0];
 assert.equal(changed.cable,'FE0 3x2.5mm2');
 assert.throws(()=>plan(d,p,example+'\nFI/LS C16 1PN 999mA Bad'),/Eintrag 3/);
 assert.deepEqual(d,before);
});
test('three or four devices per page, respecting the feed and links to an existing following sheet',()=>{
 const {d,p}=drawing();const next=page('schema',11);d.pages.push(next);
 p.bus=false;p.elements.push(macroAtPath(p,get('tl-0000'),0));
 inheritBus(d,p,next);d.links[0].text='Ziel';
 const before=structuredClone(d);
 const result=plan(d,p,Array(4).fill(example).join('\n'));
 assert.deepEqual(result.items.map(r=>r.path),[2,5,8,1,3,5,7,1]);
 assert.deepEqual(result.doc.pages.map(s=>s.number),[10,11,12,13]);
 assert.equal(result.doc.links.length,12);assert.equal(result.doc.links[0].text,'Ziel');
 assert.equal(result.doc.links[0].a.page,result.doc.pages[2].id);
 assert.equal(result.doc.links[0].b.page,next.id);
 for(const {a,b} of result.doc.links){assert.ok(connectionPoint(result.doc,a));assert.ok(connectionPoint(result.doc,b));}
 assert.deepEqual(d,before);validateProject(result.doc);
});
test('meter and NHS use three wide columns by default, optional density remains available',()=>{
 const {d,p}=drawing(),text='Zähler 63A Wohnung\nNHS 40A UV West\n'+example;
 const batch=plan(d,p,text);
 assert.deepEqual(batch.items.map(r=>r.path),[1,4,7,1]);
 assert.deepEqual(batch.items.slice(0,2).map(r=>r.id),['tl-0007','tl-0019']);
 assert.equal(batch.items[0].cable,'FE0 5x16mm2');
 assert.deepEqual(plan(d,p,text,4).items.map(r=>r.path),[1,3,5,7]);
 assert.deepEqual(plan(d,p,example+'\n'+example,3).items.map(r=>r.path),[1,4,7,1]);
});
test('hand drawings, wires and page limit are protected, aborting leaves the project untouched',()=>{
 const {d,p}=drawing();
 p.elements.push(createElement(p,'text',205,250));p.wires.push({id:'w',points:[{x:315,y:120},{x:315,y:740}],label:'',dashed:false});
 const result=plan(d,p,example);assert.ok(result.items[0].path>=3);
 assert.equal(result.doc.pages[0].wires.length,1);
 while(d.pages.length<200)d.pages.push(page('schema',d.pages.length+10));
 assert.throws(()=>plan(d,p,example+'\n'+example+'\n'+example),/200 Seiten/);
 assert.equal(d.pages.length,200);assert.equal(p.elements.length,1);
 p.bus=false;assert.throws(()=>plan(d,p,example),/Sammelschiene/);
});
test('company templates isolate a drawing and renew IDs, internal connections and contact references',()=>{
 const {d,p}=drawing();d.customer='Not exported';p.title='Customer name';
 const a=createElement(p,'ls',200,180),b=createElement(p,'terminal',200,550),c=createElement(p,'text',500,100);
 c.text='Other note';p.elements.push(a,b,c);
 p.wires.push({id:'line',from:{element:a.id,index:1},to:{element:b.id,index:0},label:'',dashed:false,points:[{x:220,y:240},{x:220,y:550}]});
 const value=makeCompanyTemplate('Auswahl',p,[a,b].map(e=>({kind:'element',id:e.id})));
 assert.doesNotMatch(JSON.stringify(value),/Not exported|Customer name|Other note/);
 assert.throws(()=>planCompanyTemplate(d,p.id,value),/belegt/);
 const result=planCompanyTemplate(d,p.id,value,7);
 const q=result.doc.pages[0];assert.equal(q.elements.length,5);assert.equal(q.wires.length,2);
 assert.notEqual(q.elements[3].id,a.id);
 assert.equal(q.wires[1].from.element,q.elements[3].id);assert.equal(q.wires[1].to.element,q.elements[4].id);
 assert.equal(p.elements.length,3);validateProject(result.doc);
 const sheet=makeCompanyTemplate('Blatt',p);
 const second=planCompanyTemplate(d,p.id,sheet);
 assert.equal(second.doc.pages.length,2);assert.notEqual(second.active,p.id);
 assert.equal(second.doc.pages[1].wires[0].from.element,second.doc.pages[1].elements[0].id);
 validateProject(second.doc);
});
test('company macro reinserts the configured outlet on a new path with an independent name and connection',()=>{
 const {d,p}=drawing(),initial=plan(d,p,example).doc,source=initial.pages[0],e=source.elements[0];
 const value=makeCompanyTemplate('Licht',source,[{kind:'element',id:e.id}]);
 const result=planCompanyTemplate(initial,source.id,value,'7'),q=result.doc.pages[0],copy=q.elements[2];
 assert.notEqual(copy.id,e.id);assert.equal(templateLabels(copy,q)['2F3'],'10F7');
 connected(q,copy);copy.functions['2F3'].description='Anders';assert.equal(e.functions['2F3'].description,'Licht Zimmer');
 validateProject(result.doc);
});

test('a partial legacy macro may still be placed without a false connection on a native sheet',()=>{
 const {p}=drawing(),e=macroAtPath(p,get('tl-0104'),4);
 assert.equal(e.autoConnect,false);
});
test('invalid details never silently change protection and repeated rows are independent',()=>{
 assert.throws(()=>parseOutgoings('FILS C16 1PN 30mA 300mA Licht'),/nur einmal/);
 const {d,p}=drawing(),doc=plan(d,p,'LS C13 1PN L1 Raum 1\nLS C13 1PN L1 Raum 2').doc;
 const [first,second]=doc.pages[0].elements;
 assert.notEqual(first.template,second.template);
 assert.notEqual(first.textEdits,second.textEdits);
 assert.equal(second.functions['2F3'].description,'Raum 2');
});

test('explicit meter paths, a direct cellar outlet and separate metered circuits survive save and restore',async()=>{
 const {meterParentFor}=await import('../cad/alignment.mjs');
 const {schemaDevices}=await import('../cad/dispo.mjs');
 const {d,p}=drawing();p.bus=false;p.elements.push(macroAtPath(p,get('tl-0003'),0));
 const before=structuredClone(d),batch=plan(d,p,`Zähler 25A Wohnung 1 Pfad 2
+ FI/LS C13 1PN L2 Keller
Zähler 40A Allgemein Pfad 5
+ LS C13 1PN Licht Gang Pfad 1
+ FI/LS C16 1PN Steckdose Pfad 4
+ LS C16 3PN Lüftung Pfad 7`);
 assert.deepEqual(batch.items.map(i=>[i.sheet.number,i.path]),[[10,2],[10,3],[10,5],[11,1],[11,4],[11,7]]);
 assert.deepEqual(d,before);assert.equal(batch.added,1);
 const restored=validateProject(JSON.parse(JSON.stringify(batch.doc))),[first,second]=restored.pages;
 const [,meter,branch,common]=first.elements;
 assert.equal(branch.template.id,'tl-0009');assert.equal(meterParentFor(branch,first).id,meter.id);
 assert.equal(common.template.id,'tl-0011');assert.ok(common.continuationOnly);
 assert.equal(second.title,'Allgemein');assert.equal(restored.links.length,4);
 for(const {a,b} of restored.links){
  assert.equal(a.element,common.id);assert.equal(b.page,second.id);assert.equal(a.phase,b.phase);
  assert.ok(connectionPoint(restored,a));assert.ok(connectionPoint(restored,b));
 }
 const {devices}=schemaDevices(restored);
 assert.equal(devices.find(e=>e.source.element===branch.id).meterSource.element,meter.id);
 assert.equal(devices.find(e=>e.source.element===common.id&&e.kind==='fuse').current,40);
 assert.deepEqual(devices.filter(e=>e.source.page===second.id).map(e=>e.circuitName),Array(3).fill('Allgemein'));
});
test('meter branches never join the supply continuation or another meter',async()=>{
 const {circuitName}=await import('../cad/circuit-data.mjs');
 const {d,p}=drawing(),next=page('schema',11);d.pages.push(next);inheritBus(d,p,next);
 const r=plan(d,p,`Zähler 25A Wohnung
+ Keller L3
Zähler 40A Allgemein
+ LS C13 1PN A
+ LS C13 1PN B
+ LS C13 1PN C
+ LS C13 1PN D
+ LS C13 1PN E
Zähler 63A Technik
+ LS C16 3PN Lüftung`);
 assert.equal(r.items[1].id,'tl-0010');
 assert.deepEqual(r.doc.pages.slice(1,-1).map(s=>s.title),['Allgemein','Allgemein','Technik']);
 for(const sheet of r.doc.pages.slice(1,-1))for(const e of sheet.elements)
  assert.equal(circuitName(r.doc,{page:sheet.id,element:e.id}),sheet.title);
 assert.equal(r.doc.links.filter(l=>l.a.page===p.id&&l.a.kind==='bus'&&l.b.page===next.id).length,4);
 validateProject(r.doc);
});
test('invalid meter groups, occupied and conflicting paths leave the drawing untouched',()=>{
 const {d,p}=drawing(),before=structuredClone(d);
 for(const text of ['+ Keller','Zähler 40A Allgemein\n+ Zähler 25A Neben','LS C13 1PN Licht Pfad 10','Pfad 1 LS C13 1PN Pfad 2 Licht','Zähler 25A W Pfad 2\n+ FI/LS C13 1PN Keller Pfad 6','Zähler 25A W Pfad 8 + Keller','LS C13 1PN Licht Pfad 1\nLS C16 1PN Bad Pfad 1']){
  assert.throws(()=>plan(d,p,text),/Eintrag/);assert.deepEqual(d,before);
 }
 assert.deepEqual(plan(d,p,'Pfad 4 Zählerabgang 25A Wohnung + Keller').items.map(e=>e.path),[4,5]);
 assert.deepEqual(plan(d,p,'LS C13 1PN A Pfad 7\nPfad 2 LS C16 1PN B').items.map(e=>e.path),[7,2]);
});
