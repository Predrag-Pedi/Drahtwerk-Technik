import {boxMesh} from './dispo-mesh.mjs?v=20261224';
import {boxWorldPoint} from './box-transform.mjs?v=20261119-7';
import {projectPoint} from './dispo-camera.mjs';

const light={yaw:.42,pitch:-.55};
function normal(a,b,c){
 const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);
 const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
 const size=Math.hypot(...n)||1;
 return n.map(x=>x/size);
}
function raster([ax,ay,az],[bx,by,bz],[cx,cy,cz],width,height,depth,paint,glass){
 const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
 if(Math.abs(det)<1e-6)return;
 const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),x1=Math.min(width-1,Math.floor(Math.max(ax,bx,cx)));
 const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy))),y1=Math.min(height-1,Math.floor(Math.max(ay,by,cy)));
 const du=(by-cy)/det,dv=(cy-ay)/det;
 for(let y=y0;y<=y1;y++){
  let u=(x0-cx)*du+(cx-bx)*(y-cy)/det,v=(x0-cx)*dv+(ax-cx)*(y-cy)/det;
  for(let x=x0;x<=x1;x++,u+=du,v+=dv){
   if(u< -1e-6||v< -1e-6||u+v>1.000001)continue;
   const z=cz+u*(az-cz)+v*(bz-cz),k=y*width+x;
   if(z<depth[k])continue;
   if(!glass)depth[k]=z;
   if(paint)paint(k,x,y,u,v);
  }
 }
}
function project(points,angle,scale,x0,y0){
 return points.map(p=>{const [x,y,z]=projectPoint(p,angle);return [x0+x*scale,y0+y*scale,z];});
}
function normals(points,faces){
 return faces.map(([a,b,c])=>normal(points[a],points[b],points[c]));
}
const taps=[[1,0],[-1,0],[0,1],[0,-1],[.707,.707],[-.707,.707],[-.707,-.707],[.707,-.707]];
// Z-buffer fallback for browsers that cannot create a WebGL context. It shares
// door poses, light direction, meshes, camera and object indices with WebGL.
export function createSoftwareRenderer(boxes,center,extent){
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 const labels=[],items=boxes.map((b,index)=>{
  const {vertices,surfaces}=boxMesh(b);
  const item={b,index,vertices,surfaces,rgb:b.color.match(/\w\w/g).map(c=>parseInt(c,16))};
  if(b.label)labels.push({index,point:boxWorldPoint(b,[b.w/2,b.h/2,b.d],center),text:b.label,width:b.w,plate:b.plate});
  return item;
 }).sort((a,b)=>Number(a.b.material==='glass')-Number(b.b.material==='glass'));
 const shadowSize=1024,shadow=new Float32Array(shadowSize**2);
 let dirty=true,plates,hits,ratioX,ratioY;
 function update(item){
  item.points=item.vertices.map(p=>boxWorldPoint(item.b,p,center));
  item.normals=normals(item.points,item.surfaces);
  item.light=project(item.points,light,shadowSize/(extent*2),shadowSize/2,shadowSize/2);
 }
 items.forEach(update);
 const moving=items.filter(item=>item.b.hingeX!==undefined);
 function shadows(){
  shadow.fill(-Infinity);
  for(const {b,surfaces,light:p} of items){
   if(!plates&&b.plate||b.material==='glass')continue;
   for(const face of surfaces)for(let j=2;j<face.length;j++)
    raster(p[face[0]],p[face[j-1]],p[face[j]],shadowSize,shadowSize,shadow);
  }
  dirty=false;
 }
 function draw(view){
  const {camera,pan,mode,moving}=view,studio=mode==='presentation';
  const dpr=Math.min(view.dpr,moving?.8:1.65,Math.sqrt(2400000/(view.width*view.height)));
  const width=Math.max(1,Math.round(view.width*dpr)),height=Math.max(1,Math.round(view.height*dpr));
  const scale=view.scale*dpr;
  if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height;}
  ratioX=width/view.width;ratioY=height/view.height;
  if(plates!==view.plates){dirty=true;plates=view.plates;}
  if(dirty)shadows();
  const pixels=ctx.createImageData(width,height),out=pixels.data;
  const depth=new Float32Array(width*height).fill(-Infinity);
  hits=new Uint32Array(width*height);
  const shadowBias=extent*3.4/shadowSize;
  for(const {b,index,points,surfaces,normals,light:lp,rgb} of items){
   if(!plates&&b.plate)continue;
   const p=project(points,camera,scale,width/2+pan[0]*dpr,height/2+pan[1]*dpr);
   const glass=b.material==='glass',metal=b.material==='copper'||b.material==='metal';
   for(let i=0;i<surfaces.length;i++){
    const f=surfaces[i],n=normals[i],facing=projectPoint(n,camera)[2],sign=facing<0?-1:1;
    const key=Math.max(0,projectPoint(n,light)[2]*sign);
    const shade=.555+.46*key-.095*n[1]*sign+.11*Math.max(0,n[0]*sign);
    for(let j=2;j<f.length;j++){
     const a=f[0],t=f[j-1],c=f[j],A=lp[a],B=lp[t],C=lp[c];
     raster(p[a],p[t],p[c],width,height,depth,(k,x,y,u,v)=>{
      const z=1-u-v;
      const l=(x-width/2-(y-height/2)*.36)/(scale*extent);
      const glare=Math.max(0,1-Math.abs(l+.12)*5);
      if(glass){
       const alpha=.24+.21*glare+.23*(1-Math.abs(facing));
       const opacity=out[4*k+3]/255*(1-alpha);
       for(let h=0;h<3;h++)out[4*k+h]=(out[4*k+h]*opacity+alpha*(rgb[h]+30*glare))/(opacity+alpha);
       out[4*k+3]=255*(opacity+alpha);return;
      }
      hits[k]=index+1;
      const lx=Math.round(A[0]*u+B[0]*v+C[0]*z),ly=Math.round(A[1]*u+B[1]*v+C[1]*z);
      const lz=A[2]*u+B[2]*v+C[2]*z+shadowBias;
      let dim=0;
      if(key>.2){
       const sample=ly*shadowSize+lx;
       dim=+(shadow[sample]>lz);
       if(!moving)dim=(dim+ +(shadow[sample-1]>lz)+ +(shadow[sample+1]>lz)+ +(shadow[sample-shadowSize]>lz)+ +(shadow[sample+shadowSize]>lz))*.2;
      }
      let value=shade-(studio?.27:.14)*dim*key+.13*(height/2+pan[1]*dpr-y)/(scale*extent);
      if(metal)value+=.11*Math.cos(8*l+3*n[0]);
      const specular=(metal?22:b.material==='paint'?11:6)*glare+(1-key)*9;
      for(let h=0;h<3;h++){
       const channel=rgb[h]*value+specular;
       out[4*k+h]=channel<215?channel:255-40/(1+(channel-215)/40);
      }
      out[4*k+3]=255;
     },glass);
    }
   }
  }
  if(!moving){
   const reach=Math.min(14,Math.max(3,scale*28)),falloff=1/Math.max(60,extent*.06);
   for(let i=0;i<depth.length;i++){
    if(!hits[i])continue;
    let shade=0;
    for(const [dx,dy]of taps){
     const x=Math.round(dx*reach),y=Math.round(dy*reach);
     if(i%width+x<0||i%width+x>=width)continue;
     const delta=depth[i+x+y*width]-depth[i];
     if(delta>reach*.65/scale)shade+=Math.max(0,1-delta*falloff);
    }
    const border=hits[i]!==hits[i-1]||hits[i]!==hits[i-width];
    const strength=1-shade*(studio?.058:.029)-(border?(studio?.055:.16):0);
    for(let h=0;h<3;h++)out[4*i+h]*=strength;
   }
  }
  ctx.putImageData(pixels,0,0);return true;
 }
 return {canvas,labels,draw,hit(x,y){
  const i=Math.floor(x*ratioX),j=Math.floor(y*ratioY);
  return i>=0&&i<canvas.width&&j>=0&&j<canvas.height?(hits?.[j*canvas.width+i]||0)-1:-1;
 },updateDoors(){moving.forEach(update);dirty=true;},destroy(){canvas.width=canvas.height=0;hits=null;}};
}
