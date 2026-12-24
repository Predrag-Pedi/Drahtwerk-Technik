import test from 'node:test';
import assert from 'node:assert/strict';
import {sceneBoxes} from '../cad/dispo-3d.mjs';
import {boxMesh} from '../cad/dispo-mesh.mjs';
import {doorMotionBounds,boxWorldPoint} from '../cad/box-transform.mjs';
import {defaultCabinetField,cabinetOptions} from '../cad/cabinet-options.mjs';
import {initialView,views,framing,viewportFit,screen,enclosures,corners,shortestAngle} from '../cad/dispo-camera.mjs';
import {prepareGeometry} from '../cad/dispo-gpu.mjs';
import {createSoftwareRenderer} from '../cad/dispo-software.mjs';
import {materials} from '../cad/dispo-light.mjs';

const field=(id,x,hinge)=>({
 id,x,y:20,kind:'cabinet',frameStyle:'almatec-an',width:700,height:2100,depth:450,plinthHeight:100,
 cabinetOptions:cabinetOptions({plinth:'Stahl',fields:[{...defaultCabinetField(),hinge,angle:112}]},100)
});
const layout=()=>({type:'dispo',id:'HV',scale:10,elements:[field('a',0,'Links'),field('b',200,'Rechts'),field('c',400,'Rechts')]});
const windowCut={page:'HV',field:1,type:'window',x:350,y:700,width:480,height:900};
const device=(dispoKind,width=72,height=90,depth=75)=>({
 id:'q',kind:'module',dispoKind,x:35,y:60,width,height,depth,mountZ:-60,tag:'Q1'
});
const parts=item=>sceneBoxes({type:'dispo',id:'HV',scale:10,elements:[item]});

test('studio geometry follows real field openings, hinges and limits without modifying the drawing',()=>{
 const p=layout(),copy=structuredClone(p);
 const at=angle=>sceneBoxes(p,{a:angle,b:0,c:86},[windowCut,{...windowCut,field:2,x:0},{...windowCut,field:3,type:'rectangle'}]);
 const closed=at(0),open=at(150);
 assert.equal(closed.filter(b=>b.material==='glass').length,1);
 const glass=closed.find(b=>b.shape==='glass'),pane=open.find(b=>b.shape==='glass');
 assert.equal(pane.id,'a');assert.equal(pane.doorAngle,112);
 assert.equal(open.find(b=>b.id==='b'&&b.door).doorAngle,0);
 assert.equal(open.find(b=>b.id==='c'&&b.door).doorAngle,-86);
 assert.ok(boxWorldPoint(pane,[0,0,0])[2]>boxWorldPoint(glass,[0,0,0])[2]+50);
 assert.equal(boxMesh(pane).surfaces.length,1);
 assert.equal(open.filter(b=>b.shape==='doorPanel').length,2);
 assert.deepEqual(p,copy);
});

test('physical measurements stay constant and the camera fits a three-field assembly throughout a door sweep',()=>{
 const p=layout(),boxes=sceneBoxes(p),{center}=doorMotionBounds(boxes);
 const {size,points}=framing(boxes,center,enclosures(p,center));
 assert.deepEqual([size.w,size.h,size.d],[2100,2100,450]);
 const start=initialView(p.elements);
 assert.ok(start.yaw>0&&initialView([p.elements[0]]).yaw<0);
 assert.ok(Math.abs(shortestAngle(2*Math.PI-.1,.1)-.2)<1e-9);
 for(const [width,height] of [[390,550],[1350,800]])for(const camera of [start,...Object.values(views)]){
  const v={width,height,camera,...viewportFit(points,camera,width,height,true)};
  for(const door of boxes.filter(b=>b.door))for(const angle of [0,42,87,112]){
   for(const point of corners({...door,doorAngle:angle*door.doorDirection},center)){
    const [x,y]=screen(point,v);
    assert.ok(x>0&&x<width&&y>0&&y<height);
   }
  }
 }
});

test('detailed parts keep the original picking identity, local dimensions, rotation and BMK',()=>{
 for(const item of [device('fi'),device('ls',18),device('fils',36),device('switch',128,185),{...device('fuse',120,310),fuseType:'NH1'}]){
  item.rotation=90;
  const pieces=parts(item);
  assert.ok(pieces.length>6);
  assert.ok(pieces.every(b=>b.id===item.id&&b.rotation===90));
  assert.deepEqual(pieces.filter(b=>b.label).map(b=>b.label),['Q1']);
  for(const b of pieces){
   for(const point of boxMesh(b).vertices)assert.ok(point.every((x,i)=>x>=-1e-6&&x<=[b.w,b.h,b.d][i]+1e-6));
  }
  assert.deepEqual([pieces[0].w,pieces[0].h],[item.width,item.height]);
  if(item.dispoKind!=='fuse')assert.equal(pieces[0].d,item.depth);
 }
 const neutral=parts({...device('terminal',16,60),tag:'X1.N'}),earth=parts({...device('terminal',16,60),tag:'X1.PE'});
 assert.notEqual(neutral[0].color,earth[0].color);
 assert.ok(earth.some(b=>b.color==='#edd65a'));
});
test('installed, prepared and empty meter positions differ and all front details follow the plate',()=>{
 const meter=device('meter',180,260,115);
 const get=meterState=>parts({...meter,meterState});
 assert.equal(get('empty').length,0);
 const fitted=get('installed');
 assert.equal(fitted.filter(b=>!b.plate).length,1);
 assert.ok(fitted.some(b=>b.color==='#9daea5'));
 assert.ok(!get('prepared').some(b=>b.color==='#9daea5'));
 const g=prepareGeometry(fitted,[0,0,0]);
 assert.ok(g.triangles.every(Number.isFinite));
 const metal={...fitted[1],material:'copper'};
 assert.equal(prepareGeometry([metal],[0,0,0]).triangles[12],materials.copper*2+1);
});
test('software renderer picks devices through glass and respects hidden plates in both modes',()=>{
 const previous=globalThis.document;
 const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(image){this.output=image.data;}};
 globalThis.document={createElement:()=>({getContext:()=>ctx})};
 try{
  const device={x:-12,y:-14,z:0,w:24,h:28,d:5,color:'#5080aa',plate:true};
  const glass={...device,shape:'glass',material:'glass',z:8,plate:false};
  const r=createSoftwareRenderer([device,glass],[0,0,0],40);
  const frame={camera:views.front,width:84,height:70,pan:[0,0],dpr:1,plates:true,scale:1,moving:false};
  for(const mode of ['technical','presentation']){
   assert.ok(r.draw({...frame,mode}));assert.equal(r.hit(42,35),0);
   assert.equal(ctx.output[(35*84+42)*4+3],255);
   r.draw({...frame,mode,plates:false,moving:true});
   assert.equal(r.hit(42,35),-1);
   assert.ok(ctx.output[(35*84+42)*4+3]<255);
   assert.equal(r.hit(90,10),-1);
  }
  r.destroy();
 }finally{globalThis.document=previous;}
});

test('free orbit keeps cabinet pivot and scale steady, with explicit top and bottom views still available',async()=>{
 const {orbitFrame,orbit}=await import('../cad/dispo-camera.mjs');
 const home={yaw:.3,pitch:-.17},points=corners({x:-360,y:-1020,z:-500,w:900,h:2000,d:540}),pivot=[90,-20,-230];
 const view=camera=>({width:1200,height:760,camera,...orbitFrame(points,camera,home,1200,760,pivot)});
 const base=view(home);
 for(const [dx,dy] of [[100,0],[300,-900],[400,50],[-330,900]]){
  const v=view(orbit(home,dx,dy));
  assert.equal(base.scale,v.scale);
  for(let i=0;i<2;i++)assert.ok(Math.abs(screen(pivot,v)[i]-screen(pivot,base)[i])<1e-7);
  assert.ok(Math.abs(v.camera.pitch)<Math.PI/2);
 }
 assert.equal(orbit(views.top,20,0).pitch,-Math.PI/2);
 assert.equal(orbit(views.bottom,20,0).pitch,Math.PI/2);
 assert.ok(orbit(views.top,0,1).pitch-views.top.pitch<.01);
});
