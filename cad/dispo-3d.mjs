import {builtFields,checkCuts,fieldCuts,leaves} from './door-layout.mjs';
import {cableEntryBoxes} from './cable-entry-3d.mjs?v=20261119-7';
import {deviceSolids} from './device-solids.mjs';
import {cabinetOptions,cabinetField,ralColors} from './cabinet-options.mjs?v=20261119-7';

import {manualInterior} from './dispo-parts.mjs?v=20261119-7';
import {joinDinRails} from './frame-layout.mjs?v=20261119-7';
import {showViewer} from './dispo-viewer.mjs';
export {projectPoint} from './dispo-camera.mjs';
import {meterConduits} from './dispo-mesh.mjs?v=20261224';
import {frameBoxes} from './frame-render.mjs?v=20261119-7';
// Orthographic 3D: real XYZ geometry, orbit camera, depth-sorted faces. No network dependency.
export function sceneBoxes(p,doorAngles={},cuts=[]){
 const fields=builtFields({pages:[p]}),local=cuts.filter(c=>c.page===p.id);
 const invalid=new Set(checkCuts(fields,local).map(error=>error.cut));
 const factor=420*p.scale/1200,boxes=[];
 const add=(e,x,y,z,w,h,d,color)=>{const a=(e.rotation||0)*Math.PI/180,dx=x+w/2-(e.x*factor+e.width/2),dy=y+h/2-(e.y*factor+e.height/2);const material=e.shape==='glass'?'glass':color==='#b67848'?'copper':
   color==='#111111'?'base':e.kind==='cabinet'&&!e.shape?'paint':
   e.kind==='rail'||e.kind==='plate'||['#abb5be','#bfc6cd','#c9ccce','#aeb4b6'].includes(color)?'metal':'plastic';
  boxes.push({material,shape:e.shape,cutout:e.cutout,plate:e.kind==='plate'||!!e.plateMounted,id:e.id,label:e.kind==='module'?e.tag:'',x:e.x*factor+e.width/2+dx*Math.cos(a)-dy*Math.sin(a)-w/2,y:e.y*factor+e.height/2+dx*Math.sin(a)+dy*Math.cos(a)-h/2,z:z-(e.cabinetSetback||0),w,h,d,color,rotation:e.rotation||0});};
 for(const tube of meterConduits(p))add({...tube.e,tag:'',shape:'meterTube',cutout:tube.cutout,plateMounted:false},tube.x,tube.y,-95,40,tube.length,40,'#d8d8d2');
 const sources=p.elements.flatMap(e=>[e,...joinDinRails(e.dispoStructure||[]).map(part=>{const a=(e.rotation||0)*Math.PI/180,dx=part.x+part.width/2-e.width/2,dy=part.y+part.height/2-e.height/2;return {...part,id:e.id,x:e.x+(e.width/2+dx*Math.cos(a)-dy*Math.sin(a)-part.width/2)/factor,y:e.y+(e.height/2+dx*Math.sin(a)+dy*Math.cos(a)-part.height/2)/factor,rotation:e.rotation||0};})]);
 for(const source of sources){if(source.dispoKind==='meter'&&source.meterState==='empty')continue;const e=source.kind==='template'&&source.dispoGeometryKind?{...source,kind:source.dispoGeometryKind}:{...source};if(source.kind==='template'&&source.dispoKind==='meter'&&['tl-0740','tl-0741','tl-0743','tl-0744'].includes(source.template?.id)){e.x+=35/factor;e.y+=45/factor;e.width=180;e.height=260;}const enclosure=p.elements.find(c=>c.kind==='cabinet'&&c.frameStyle?.startsWith('almatec-')&&e.x+e.width/2/factor>=c.x&&e.x+e.width/2/factor<c.x+c.width/factor);if(enclosure&&e.kind!=='cabinet')e.cabinetSetback=enclosure.doorClearance?enclosure.doorClearance+3:50;const x=e.x*factor,y=e.y*factor,w=e.width,h=e.height,d=e.depth||({cabinet:400,rail:15,duct:60,module:80,plate:3})[e.kind];if(!d)continue;
  if(e.kind==='module'&&e.dispoKind==='meter')e.plateMounted=true;
  if(manualInterior(e)){
   const m=manualInterior(e),base=e.manualPart.plinth,body=h-base;
   if(e.manualPart.type==='cabinet')add(e,x,y,-d,w,body,3,'#c9ccce');
   add(e,x,y,-d,m.left,body,d,'#a8b4bf');add(e,x+m.right,y,-d,w-m.right,body,d,'#a8b4bf');
   add(e,x+m.left,y,-d,m.right-m.left,m.top,d,'#bac4cd');add(e,x+m.left,y+m.bottom,-d,m.right-m.left,body-m.bottom,d,'#bac4cd');
   if(base){const t=Math.min(16,w/8,d/8);for(const [xx,zz,ww,dd]of [[x,-d,w,t],[x,-t,w,t],[x,-d+t,t,d-2*t],[x+w-t,-d+t,t,d-2*t]])add(e,xx,y+body,zz,ww,base,dd,'#111111');}continue;
  }
  if(e.manualPart&&['rail','duct'].includes(e.kind)&&e.mountZ===undefined){const c=p.elements.find(c=>c.kind==='cabinet'&&e.x+e.width/2/factor>=c.x&&e.x+e.width/2/factor<c.x+c.width/factor&&e.y+e.height/2/factor>=c.y&&e.y+e.height/2/factor<c.y+c.height/factor);e.mountZ=-(c?.depth||400)+30;}

  if(e.kind==='cabinet'&&e.frameStyle?.startsWith('almatec-')){
   const base=e.plinthHeight||0,body=h-base,o=cabinetOptions(e.cabinetOptions,base),f=cabinetField(o),color=ralColors[o.ral][1];
   if(o.back!=='Keine')add(e,x,y,-d,w,body,3,o.back==='roh'?'#c9ccce':color);
   for(const [xx,side]of [[x,o.sideLeft],[x+w-20,o.sideRight]])if(side!=='Keine')add(e,xx,y,-d,side==='Flach'?5:20,body,d,color);
   // Structural top/bottom rails remain even when the floor infill is absent.
   for(const yy of [y,y+body-20])add(e,x,yy,-d,w,20,30,color);
   for(const [position,selection,material]of [['roof',f.roof],['floor',f.floor,f.floorMaterial]])for(const part of cableEntryBoxes({width:w,depth:d,position,selection,material,color})){
    // Roof assemblies extend into the cabinet; floor seals extend upwards.
    const yy=position==='roof'?y+part.y:y+body-part.y-part.h;
    add({...e,shape:part.shape},x+part.x,yy,-d+part.z,part.w,part.h,part.d,part.color);boxes.at(-1).entry=part.entry;
   }
   if(f.mount!=='Keine')add(e,x+30,y+30,-d+15,w-60,body-60,3,'#b9bec2');
   if(o.thirdLevel)for(const xx of [x+35,x+w-45])add(e,xx,y+40,-d+75,10,body-80,10,'#a4adb4');
   for(const height of f.shelves)add(e,x+25,y+body-height,-d+20,w-50,3,d-45,'#c9ccce');
   if(base){const t=Math.min(16,w/8,d/8);for(const [xx,zz,ww,dd]of [[x,-d,w,t],[x,-t,w,t],[x,-d+t,t,d-2*t],[x+w-t,-d+t,t,d-2*t]])add(e,xx,y+body,zz,ww,base,dd,'#111111');}
   // Uprights and front returns frame the opening with the door open.
   for(const dx of [0,w-10])add(e,x+dx,y,-26,10,body,26,color);
   for(const dy of [0,body-10])add(e,x+10,y+dy,-26,w-20,10,26,color);
   if(f.door){
    const field=fields.find(v=>v.element.id===e.id),angle=Math.max(0,Math.min(f.angle,doorAngles[e.id]??90));
    const valid=field?fieldCuts(field,local).filter(c=>!invalid.has(c)):[];
    for(const leaf of leaves(w,body,f)){
     const {left,pocket,handle}=leaf,hinge=left?0:leaf.w;
     const part=(dx,dy,z,pw,ph,pd,color,door=false,shape)=>{add({...e,shape},x+leaf.x+dx,y+leaf.y+dy,z,pw,ph,pd,color);Object.assign(boxes.at(-1),{door,hingeX:hinge-dx,hingeZ:-z,doorDirection:left?1:-1,doorLimit:f.angle,doorAngle:angle===0?0:left?angle:-angle});};
     part(0,0,0,leaf.w,leaf.h,8,color,true);
     const openings=valid.filter(c=>c.x>=leaf.x&&c.x<=leaf.x+leaf.w).map(c=>({...c,x:c.x-leaf.x,y:c.y-leaf.y}));
     if(openings.length)Object.assign(boxes.at(-1),{shape:'doorPanel',openings});
     // A folded perimeter on the inside of the leaf, with hinges that follow
     // the same pivot as its lock. Perforations must remain unobstructed.
     if(!openings.some(c=>c.x-c.width/2<10||c.x+c.width/2>leaf.w-10||c.y-c.height/2<10||c.y+c.height/2>leaf.h-10)){
      for(const dx of [2,leaf.w-8])part(dx,3,-10,6,leaf.h-6,10,color);
      for(const dy of [2,leaf.h-8])part(8,dy,-10,leaf.w-16,6,10,color);
     }
     for(const ratio of [.085,.5,.915]){
      const sy=leaf.h*ratio-30;
      part(left?0:leaf.w-9,sy,-4,9,60,14,'#49545f',false,'chamfer');
      part(left?0:leaf.w-9,sy+24,-5,9,12,16,'#8e9ca5');
     }
     for(const c of openings.filter(c=>c.type==='window')){
      const a=c.x-c.width/2,b=c.y-c.height/2,t=Math.min(10,c.width/4,c.height/4);
      part(a+t,b+t,5,c.width-2*t,c.height-2*t,1,'#97c9d7',false,'glass');
      for(const dy of [b,b+c.height-t])part(a,dy,0,c.width,t,11,'#3d5665');
      for(const dx of [a,a+c.width-t])part(dx,b+t,0,t,c.height-2*t,11,'#3d5665');
     }
     const hx=handle.x-leaf.x,hy=handle.y-leaf.y;
     part(hx,hy,8,handle.w,handle.h,5,'#263039',false,'chamfer');
     if(handle.h>50)part(hx+3,hy+4,13,handle.w-6,handle.h-24,7,'#515f6a',false,'chamfer');
     part(hx+3,hy+handle.h-17,13,12,12,5,'#98a4ad',false,'cylinder');
     part(hx+7,hy+handle.h-14,18,4,6,1,'#253540');
     if(pocket)part(pocket.x-leaf.x,pocket.y-leaf.y,-16,pocket.w,pocket.h,3,f.pocket.includes('Aluminium')?'#aeb4b6':'#ecece7');
    }
   }
   continue;
  }
  if(e.kind==='module'){
   const cab=enclosure||p.elements.find(c=>c.kind==='cabinet'&&e.x>=c.x&&e.y>=c.y&&e.x<c.x+c.width/factor&&e.y<c.y+c.height/factor);
   if(deviceSolids(e,x,y,-(cab?.depth||400)+45,add))continue;
  }
  if(frameBoxes(e,x,y,add))continue;if(e.kind==='cabinet'){if(e.frameStyle==='drahtwerk')continue;
   if(!e.dispoFrame)add(e,x,y,-d,w,h,8,'#b5c1ce');
   add(e,x,y,-d,12,h,d,'#6d8197');add(e,x+w-12,y,-d,12,h,d,'#6d8197');add(e,x,y,-d,w,12,d,'#8496a9');add(e,x,y+h-12,-d,w,12,d,'#8496a9');
  }else if(['module','rail','duct'].includes(e.kind)){
   const cabinet=p.elements.find(c=>c.kind==='cabinet'&&e.x>=c.x&&e.y>=c.y&&e.x<c.x+c.width/factor&&e.y<c.y+c.height/factor);const mount=-(cabinet?.depth||400)+30;const z=e.mountZ??(mount+(e.kind==='module'?15:0));add(e,x,y,z,w,h,d,e.kind==='module'?'#edf1f5':e.kind==='rail'?'#97a9b9':'#c0c8d0');
   if(e.kind==='module'){add({...e,tag:''},x+w*.2,y+h*.28,z+d,w*.6,Math.min(20,h*.25),8,e.dispoKind==='meter'?'#214d64':'#276db0');}
  }
 }
 return boxes;
}

export function openDispo3D(p,onSelect,cuts=[]){
 return showViewer(p,onSelect,cuts,sceneBoxes(p,{},cuts));
}
