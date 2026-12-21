import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {validateTemplate,templateMarkup,templatePreview} from '../cad/template.mjs';
import {project,page,size,validateProject,duplicatePage} from '../cad/model.mjs';
import {placement,placementMarkup} from '../cad/placement.mjs';
import {svgPage} from '../cad/render.mjs';
const root=new URL('../cad/templates/',import.meta.url);
const catalog=JSON.parse(fs.readFileSync(new URL('catalog.json',root)));
const read=id=>validateTemplate(JSON.parse(fs.readFileSync(new URL(`${id}.json`,root))));
const plate=read(catalog.items.find(t=>t.name==='250x525').id);
test('every indexed template exists, has safe vector geometry and matching dimensions',()=>{
 assert.equal(new Set(catalog.items.map(t=>t.id)).size,catalog.items.length);
 assert.equal(catalog.items.filter(t=>/^tl-\d+$/.test(t.id)).length,1136);
 assert.equal(catalog.items.length,1136+catalog.importSummary.added+(catalog.generatedSummary?.drahtwerkPlates||0));
 for(const meta of catalog.items){const t=read(meta.id);for(const key of ['id','name','width','height','category'])assert.equal(t[key],meta[key],`${meta.id}: ${key}`);}
});
test('dispo preserves real plate dimensions and follows page scale',()=>{
 const p=page('dispo'),e=placement(p,'template',{x:100,y:100},true,0,plate);
 assert.equal(e.width,250);assert.equal(e.height,525);
 const [w,h]=size(e,p);assert.equal(w,250*1200/420/p.scale);assert.equal(h,525*1200/420/p.scale);
 p.scale*=2;assert.equal(size(e,p)[0],w/2);
});
test('schema placement uses page millimetres, same geometry and rotation as preview',()=>{
 const t=read(catalog.items.find(t=>t.name==='Schliesskontakt').id),p=page('schema');
 const e=placement(p,'template',{x:103,y:204},true,90,t);assert.equal(e.x,100);assert.equal(e.y,200);assert.equal(e.rotation,90);assert.equal(size(e,p)[0],t.width*1200/420);
 assert.equal(p.elements.length,0);assert.equal(placement(p,'template',{x:100,y:100}),null);
});
test('backup and copied pages embed independent template geometry',()=>{
 const d=project(),p=d.pages.find(p=>p.type==='dispo'),e=placement(p,'template',{x:200,y:200},true,0,plate);p.elements.push(structuredClone(e));
 const copy=validateProject(JSON.parse(JSON.stringify(d)));
 assert.deepEqual(copy.pages.find(q=>q.id===p.id).elements[0].template,plate);
 const duplicate=duplicatePage(d,p);duplicate.elements[0].template.paths[0].d='M0 0 L1 1';assert.notEqual(duplicate.elements[0].template.paths[0].d,p.elements[0].template.paths[0].d);
});
test('standalone export embeds paths and escapes added labels without external resources',()=>{
 const d=project(),p=d.pages[1],e=placement(p,'template',{x:100,y:100},true,0,plate);e.text='<script>alert(1)</script>';p.elements.push(e);
 const svg=svgPage(d,p);assert.ok(svg.includes(plate.paths[0].d));assert.ok(svg.includes('&lt;script&gt;'));assert.ok(!svg.includes('<script>'));assert.ok(!/(?:href|xlink:href)="(?:https?:|\/\/)/.test(svg));assert.ok(!svg.includes('placementPreview'));
});
test('unsafe SVG, invalid dimensions and nonfinite styles are rejected on import',()=>{
 for(const mutate of [t=>t.paths[0].d='M0 0" onload="alert(1)',t=>t.paths[0].fill='url(https://example.test)',t=>t.paths[0].sw=Infinity,t=>t.width=0,t=>t.viewHeight=NaN]){const t=structuredClone(plate);mutate(t);assert.throws(()=>validateTemplate(t));}
});
test('display line weight remains legible when a physical template is scaled down',()=>{
 const markup=templateMarkup(plate,25,52.5),width=Number(markup.match(/stroke-width="([\d.]+)"/)[1]);assert.ok(width*52.5/plate.viewHeight>=.749);
});

function firstStroke(svg,t){
 const line=t.paths.find(p=>p.stroke==='#000000');
 const start=svg.indexOf(`<path d="${line.d}"`);
 assert.ok(start>=0,t.name);
 return Number(svg.slice(start).match(/stroke-width="([^"]+)"/)[1]);
}
test('portrait and landscape previews centre the full drawing and leave a margin around the strokes',()=>{
 for(const id of ['tl-0007','tl-0008','tl-0001']){
  const t=read(id);
  for(const box of [{width:60,height:60},{width:420,height:650}]){
   const svg=templatePreview(t,box);
   const [,x,y,w,h]=svg.match(/viewBox="([^ ]+) ([^ ]+) ([^ ]+) ([^"]+)"/).map(Number);
   const [,width,height]=svg.match(/<svg width="([^"]+)" height="([^"]+)"/).map(Number);
   assert.ok(x<0&&y<0&&Math.abs(w+2*x-width)<1e-6&&Math.abs(h+2*y-height)<1e-6);
   assert.ok(Math.abs(width/height-t.width/t.height)<1e-6);
   assert.ok(Math.abs(Math.max(width/box.width,height/box.height)-1)<1e-6);
   const weight=firstStroke(svg,t)*Math.min(width/t.viewWidth,height/t.viewHeight);
   assert.ok(weight>=.99&&weight<1.5,`${id}: ${weight}`);
  }
 }
});

test('fine schema strokes match the placement preview while zoom and selection leave saved data and exports intact',()=>{
 const d=project(),p=d.pages.find(p=>p.type==='schema'),t=read('tl-0008');
 const e=placement(p,'template',{x:100,y:140},false,0,t);
 p.elements.push(e);
 const saved=structuredClone(d),exported=svgPage(d,p),[w,h]=size(e,p);
 const scale=Math.min(w/t.viewWidth,h/t.viewHeight);
 assert.ok(Math.abs(firstStroke(exported,t)*scale-.75)<1e-6);
 for(const zoom of [.15,.5,.9,1,2,4]){
  const sheet=svgPage(d,p,{editor:true,zoom,selected:e.id});
  const weight=firstStroke(sheet,t);
  assert.equal(weight,firstStroke(placementMarkup(e,p,d,zoom),t));
  assert.ok(Math.abs(weight*scale-Math.max(.75,Math.min(2.4,1.2/zoom)))<1e-6);
  assert.match(sheet,/<circle [^>]*fill="#b6c5d5" stroke="none"/);
  assert.match(sheet,/class="template-line-hit"[^>]*stroke="transparent" stroke-width="7"/);
  assert.equal(svgPage(d,p,{zoom}),exported);
 }
 assert.deepEqual(d,saved);
});

test('zoom retains heavier line weights and leaves disposition templates at their original scale',()=>{
 const d=project(),p=d.pages.find(p=>p.type==='dispo');
 const part=placement(p,'template',{x:100,y:100},false,0,plate);
 p.elements.push(part);
 assert.equal(firstStroke(svgPage(d,p,{editor:true,zoom:.3}),plate),firstStroke(svgPage(d,p),plate));
 const schema=d.pages.find(q=>q.type==='schema'),t=read('tl-0008');
 t.paths.find(path=>path.stroke==='#000000').sw=180;
 schema.elements.push(placement(schema,'template',{x:100,y:140},false,0,t));
 assert.equal(firstStroke(svgPage(d,schema,{editor:true,zoom:.5}),t),180);
});
