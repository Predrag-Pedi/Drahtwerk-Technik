import {boxWorldPoint} from './box-transform.mjs?v=20261119-7';
import {cabinetField} from './cabinet-options.mjs?v=20261119-7';

export function projectPoint([x,y,z],{yaw,pitch}){
 const a=x*Math.cos(yaw)+z*Math.sin(yaw),b=-x*Math.sin(yaw)+z*Math.cos(yaw);
 return [a,y*Math.cos(pitch)-b*Math.sin(pitch),y*Math.sin(pitch)+b*Math.cos(pitch)];
}
export function initialView(cabinets){
 // A right-hinged leaf opens towards the observer. Look from its left side.
 const hinges=cabinets.map(c=>cabinetField(c.cabinetOptions)).filter(c=>c.door);
 const right=hinges.filter(f=>f.hinge==='Rechts').length;
 const direction=right*2>=hinges.length?1:-1;
 const wide=hinges.length>1||hinges.some(f=>f.wings==='2-flüglig');
 return {yaw:direction*(wide?.14:.32),pitch:wide?-.145:-.17};
}
export const views={
 front:{yaw:0,pitch:0},left:{yaw:Math.PI/2,pitch:0},side:{yaw:-Math.PI/2,pitch:0},
 rear:{yaw:Math.PI,pitch:0},top:{yaw:0,pitch:-Math.PI/2},bottom:{yaw:0,pitch:Math.PI/2}
};
export const shortestAngle=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
export function corners(b,center){
 const points=[];
 for(const x of [0,b.w])for(const y of [0,b.h])for(const z of [0,b.d])points.push(boxWorldPoint(b,[x,y,z],center));
 return points;
}
function bounds(points){
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const p of points)for(let j=0;j<3;j++){
  min[j]=Math.min(min[j],p[j]);max[j]=Math.max(max[j],p[j]);
 }
 return {min,max};
}
function envelope({min,max}){
 const [x,y,z]=min;
 return {x,y,z,w:max[0]-x,h:max[1]-y,d:max[2]-z};
}
// Use the physical enclosure, independent of its doors and any attached hardware.
export function enclosures(p,center){
 const factor=420*p.scale/1200;
 return p.elements.filter(e=>e.kind==='cabinet').map(e=>({
  x:e.x*factor-center[0],y:e.y*factor-center[1],z:-(e.depth||400)-center[2],
  w:e.width,h:e.height,d:e.depth||400,rotation:e.rotation||0
 }));
}
export function framing(boxes,center,shells){
 const stationary=[],sweep=[];
 for(const b of boxes){
  if(b.hingeX===undefined)stationary.push(...corners(b,center));
  if(!b.door)continue;
  // The full sweep stays in view without the camera pumping as the door moves.
  for(let a=0;a<=b.doorLimit+10;a+=10){
   const doorAngle=b.doorDirection*Math.min(a,b.doorLimit);
   sweep.push(...corners({...b,doorAngle},center));
  }
 }
 const body=stationary.length?envelope(bounds(stationary)):null;
 const size=shells.length?envelope(bounds(shells.flatMap(b=>corners(b)))):body;
 return {size,points:[...body?corners(body):[],...sweep]};
}
export function viewportFit(points,camera,width,height,dimensions){
 const {min,max}=bounds(points.map(v=>projectPoint(v,camera)));
 const marginX=dimensions?76:38,marginY=dimensions?(height<360?66:90):54;
 const scale=Math.min(Math.max(width*.64,width-marginX)/Math.max(1,max[0]-min[0]),
   Math.max(height*.68,height-marginY)/Math.max(1,max[1]-min[1]));
 return {scale,pan:[-(max[0]+min[0])*scale/2,-(max[1]+min[1])*scale/2-(dimensions?4:0)]};
}
export function screen(point,v){
 const [x,y,z]=projectPoint(point,v.camera);
 return [v.width/2+v.pan[0]+x*v.scale,v.height/2+v.pan[1]+y*v.scale,z];
}

// Keep the scale of the last fitted view during an orbit. Recentring the
// projected bounds every frame would make a tall cabinet grow seen from above.
export function orbitFrame(points,camera,reference,width,height,pivot){
 const fit=viewportFit(points,reference,width,height,true);
 const from=projectPoint(pivot,reference),to=projectPoint(pivot,camera);
 return {scale:fit.scale,pan:fit.pan.map((v,i)=>v+(from[i]-to[i])*fit.scale)};
}
export function orbit(camera,dx,dy){
 // The cube still offers true top/bottom views. Leaving either via drag
 // should be continuous, without snapping back to the regular limit.
 const limit=Math.PI*65/180;
 return {yaw:camera.yaw+dx*.008,pitch:Math.max(Math.min(-limit,camera.pitch),
  Math.min(Math.max(limit,camera.pitch),camera.pitch+dy*.005))};
}
