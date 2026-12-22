import test from 'node:test';
import assert from 'node:assert/strict';
import {project,page,addStandardPages,createElement} from '../cad/model.mjs';
import {linkedDevices,sheetGroup} from '../cad/desk.mjs';
import {standardFrame} from '../cad/standard-render.mjs';
import {pathAt,MM} from '../cad/geometry.mjs';
import {svgPage} from '../cad/render.mjs';
import {addDispositionDescription} from '../cad/dispo-description.mjs';

test('technical documents that use schema coordinates stay in the documentation group',()=>{
 const doc=addStandardPages(project());
 assert.deepEqual(doc.pages.map(sheetGroup),['docs','docs','docs','docs','docs','dispo','schema']);
 assert.equal(sheetGroup(page('index',2)),'docs');
});

test('links follow the selected function across sheets and survive renames without matching other boards',()=>{
 const doc=project(),schema=doc.pages[1],front=doc.pages[2],second=page('dispo',12);
 doc.pages.push(second);
 const source=createElement(schema,'ls',100,150);
 schema.elements.push(source);
 function add(p,key){
  const part=createElement(p,'module',300,250);
  part.dispoSource={page:schema.id,element:source.id,key};
  p.elements.push(part);
  return part;
 }
 const a=add(front,'A'),b=add(second,'A');
 add(front,'B');
 source.tag='Neue Kennzeichnung';
 assert.deepEqual(linkedDevices(doc,schema,source,'A').map(m=>m.element),[a,b]);
 assert.deepEqual(linkedDevices(doc,front,a),[{page:schema,element:source,key:'A'}]);
 assert.deepEqual(linkedDevices(project(),front,a),[]);
 schema.elements=[];
 assert.deepEqual(linkedDevices(doc,second,b),[]);
});

test('sheet frame keeps all ten current paths and escapes names in the title block',()=>{
 const doc=project('A & B <Nord>'),schema=doc.pages[1];
 doc.order='X'.repeat(80);
 doc.distribution={name:'UV 01'};
 schema.title='<Licht>';
 const svg=standardFrame(doc,schema,{});
 assert.match(svg,/A &amp; B &lt;Nord&gt; · UV 01/);
 assert.match(svg,/&lt;Licht&gt;/);
 assert.match(svg,/SchaltBase/);
 assert.match(svg,/lengthAdjust="spacingAndGlyphs"/);
 const headings=[...svg.matchAll(/<text x="(\d+)" y="22"[^>]*>(\d)<\/text>/g)];
 assert.equal(headings.length,10);
 for(const [,x,num] of headings)assert.equal(pathAt(+x),+num);
 assert.doesNotMatch(svg,/<image|<Licht>|undefined|NaN/);
 assert.doesNotMatch(svgPage(doc,schema,{frame:false}),/sheet-frame/);
});

function setup(){
 const doc=project('Schrank'),p=doc.pages[2];
 p.scale=10;
 const e=createElement(p,'cabinet',200,110);
 Object.assign(e,{width:650,height:2100,depth:400,plinthHeight:100,frameStyle:'almatec-an',generatedDispo:true});
 p.elements.push(e);
 const config={...e,fields:1,distributionType:'standing',buildSystem:'standard',reserve:20};
 addDispositionDescription({elements:p.elements,config,scale:p.scale},p,doc);
 return {doc,p,e,note:p.elements.find(q=>q.dispoDescription)};
}

test('a free side elevation is to scale, exportable and never stored as a second cabinet',()=>{
 const {doc,p,e,note}=setup(),before=structuredClone(p);
 const svg=svgPage(doc,p);
 assert.match(svg,/class="cabinet-side"/);
 const width=Number(svg.match(/class="cabinet-side"[\s\S]*?<rect width="([\d.]+)"/)[1]);
 assert.ok(Math.abs(width-400*MM/p.scale)<1e-6);
 assert.ok(e.x+(e.width+e.depth)*MM/p.scale<note.x);
 assert.match(svg,/>Seitenansicht<\/text>/);
 assert.match(svg,/>F1<\/text>/);
 assert.doesNotMatch(svg,/data-element-text/);
 assert.match(svgPage(doc,p,{editor:true}),/data-element-text="field:text"/);
 assert.doesNotMatch(svgPage(doc,p,{frame:false}),/cabinet-side/);
 assert.deepEqual(p,before);
});

test('annotations, a rotated manual part and out-of-bounds views suppress the side elevation',()=>{
 const {doc,p,e,note}=setup();
 const x=note.x;
 note.x=e.x+e.width*MM/p.scale+20;
 assert.doesNotMatch(svgPage(doc,p),/cabinet-side/);
 note.x=x;
 const side=e.x+e.width*MM/p.scale+40;
 const part=createElement(p,'rect',side-35,e.y+150);
 Object.assign(part,{width:10,height:140,rotation:90});
 p.elements.push(part);
 assert.doesNotMatch(svgPage(doc,p),/cabinet-side/);
 p.elements.pop();
 e.x=1080;
 assert.doesNotMatch(svgPage(doc,p),/cabinet-side/);
});
