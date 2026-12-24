import {screen,corners} from './dispo-camera.mjs';
import {boxWorldPoint} from './box-transform.mjs?v=20261119-7';
const polygon=(ctx,points)=>{
 ctx.beginPath();for(const [x,y]of points)ctx.lineTo(x,y);ctx.closePath();ctx.fill();
};
function floorShadow(ctx,v,b,center,strength){
 const foot=[[0,b.h,0],[b.w,b.h,0],[b.w,b.h,b.d],[0,b.h,b.d]].map(p=>boxWorldPoint(b,p,center));
 const length=Math.min(300,b.h*.18),shift=[length,0,-length*.65];
 const cast=foot.map(p=>p.map((x,i)=>x+shift[i]));
 // A diffuse cast shadow and a tighter contact patch under the actual footprint.
 const project=p=>screen(p,v);
 ctx.fillStyle=v.dark?'#01060b':'#142436';
 ctx.globalAlpha=strength*(v.dark?.62:.28);
 const blur=Math.min(60,Math.max(4,v.scale*85))*v.dpr;
 ctx.filter='blur('+blur+'px)';
 if(b.door){
  polygon(ctx,[foot[0],foot[1],cast[1],cast[0]].map(project));
 }else{
  polygon(ctx,cast.map(project));
  ctx.filter='blur('+Math.max(2,blur*.27)+'px)';
  ctx.globalAlpha=strength*(v.dark?.79:.48);
  polygon(ctx,foot.map(project));
  ctx.filter='blur('+Math.max(1,blur*.11)+'px)';
  ctx.lineWidth=Math.max(2,Math.min(6,v.scale*11));ctx.strokeStyle=ctx.fillStyle;ctx.stroke();
 }
}
export function backdrop(ctx,v,shells,leaves,center){
 const {width:w,height:h,dark,mode}=v,studio=mode==='presentation';
 ctx.save();
 const r=Math.max(w*.68,h*.92);
 const wash=ctx.createRadialGradient(w*.48,h*.36,0,w*.48,h*.36,r);
 const colors=dark?['#394b63','#25364d','#101c2f']:studio?['#fcfdff','#e4ebf3','#bdcad9']:['#ffffff','#f2f6fb','#e1e9f2'];
 wash.addColorStop(0,colors[0]);wash.addColorStop(.57,colors[1]);wash.addColorStop(1,colors[2]);
 ctx.fillStyle=wash;ctx.fillRect(0,0,w,h);
 if(!studio){
  const grid=ctx.createLinearGradient(0,0,0,h);
  grid.addColorStop(0,dark?'#afcee326':'#6789a32b');grid.addColorStop(1,dark?'#afcee310':'#6789a31a');
  ctx.fillStyle=grid;
  for(let y=(h/2+v.pan[1])%24;y<h;y+=24)for(let x=(w/2+v.pan[0])%24;x<w;x+=24)ctx.fillRect(x,y,1.35,1.35);
 }
 if(v.camera.pitch<.015&&shells.length){
  const strength=(studio?1:.46)*Math.min(1,(.015-v.camera.pitch)*11);
  for(const b of shells)floorShadow(ctx,v,b,undefined,strength);
  for(const b of leaves)if(b.doorAngle)floorShadow(ctx,v,b,center,strength*.55);
 }
 ctx.restore();
}
export function dimensionLines(ctx,v,size,leaves=[],center){
 if(!size)return;
 const pts=corners(size).map(point=>screen(point,v));
 const hue=v.dark?'#aaccf5':'#486b93';
 ctx.save();
 ctx.strokeStyle=hue;ctx.lineWidth=1;ctx.font='600 12px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 function measure([x,y],[u,t],value){
  let angle=Math.atan2(t-y,u-x),dist=Math.hypot(t-y,u-x);
  if(dist<68||!value)return;
  if(angle>Math.PI/2||angle< -Math.PI/2)angle+=Math.PI;
  const label=Math.round(value*10)/10+' mm',w=ctx.measureText(label).width+14;
  ctx.save();ctx.translate((x+u)/2,(y+t)/2);ctx.rotate(angle);
  ctx.beginPath();ctx.moveTo(-dist/2,0);ctx.lineTo(dist/2,0);
  for(const a of [-dist/2,dist/2]){ctx.moveTo(a,-5);ctx.lineTo(a,5);}
  ctx.stroke();ctx.fillStyle=v.dark?'#19283e':'#f6f9fd';ctx.fillRect(-w/2,-10,w,20);ctx.fillStyle=hue;ctx.fillText(label,0,0);ctx.restore();
 }
 // Dimension endpoints are projections of the actual outer corners (mm).
 const outline=pts.concat(leaves.flatMap(b=>corners(b,center).map(point=>screen(point,v))));
 const y=Math.max(...outline.map(p=>p[1]))+22,x=Math.min(...outline.map(p=>p[0]))-23;
 const front=Math.cos(v.camera.yaw)>0,above=v.camera.pitch<=0;
 const edge=(front===above?1:0)+2;
 const base=pts[edge][1]>pts[edge+4][1]?pts[edge]:pts[edge+4];
 const width=Math.abs(Math.cos(v.camera.yaw)),high=Math.abs(Math.cos(v.camera.pitch));
 if(width>.4)measure([pts[edge][0],y+pts[edge][1]-base[1]],[pts[edge+4][0],y+pts[edge+4][1]-base[1]],size.w);
 const side=[pts[0],pts[1],pts[4],pts[5]].reduce((a,b)=>a[0]<=b[0]?a:b);
 if(high>.45)measure([x,side[1]],[x,side[1]+size.h*high*v.scale],size.h);
 if(width<.4||high<=.45){
  const dx=pts[1][0]-pts[0][0],dy=pts[1][1]-pts[0][1];
  if(high<=.45)measure([x-Math.max(0,dx),pts[0][1]],[x+Math.min(0,dx),pts[1][1]],size.d);
  else measure([pts[0][0],y-Math.max(0,dy)],[pts[1][0],y+Math.min(0,dy)],size.d);
 }
 ctx.restore();
}
