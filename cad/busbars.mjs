import {BUS,DRAW} from './geometry.mjs?v=20261119-7';
import {templateLines} from './line-edit.mjs?v=20261119-7';
import {templateSize} from './template.mjs?v=20261119-7';

// Only audited supply macros. The three continuous phases and the dashed N
// must still exist in the actual artwork (individual lines can be edited).
const supplies=new Set(['tl-0000','tl-0001','tl-0002','tl-0003','tl-0067','tl-0068','tl-0069']);
const shapes=new WeakMap();
function supplyShape(t){
 if(t?.category!=='Schema'||!supplies.has(t.id))return null;
 if(shapes.has(t.paths))return shapes.get(t.paths);
 const lines=templateLines(t);
 const horizontal=lines.filter(l=>Math.abs(l.b.y-l.a.y)<1&&Math.abs(l.b.x-l.a.x)>t.viewWidth*.75).sort((a,b)=>a.a.y-b.a.y);
 if(horizontal.length!==3)return null;
 const [a,b,c]=horizontal.map(l=>l.a.y),gap=b-a;
 if(gap<=0||Math.abs(c-b-gap)>gap*.05)return null;
 const neutral=lines.filter(l=>Math.abs(l.b.y-l.a.y)<1&&Math.abs(l.a.y-c-gap)<gap*.06);
 if(neutral.length<10)return null;
 const rails=[...horizontal.map(l=>[l]),neutral].map(parts=>{
  const xs=parts.flatMap(l=>[l.a.x,l.b.x]);
  return {left:Math.min(...xs),right:Math.max(...xs),y:parts[0].a.y};
 });
 if(rails[3].right-rails[3].left<t.viewWidth*.75)return null;
 // Protect the incoming device, earth connections and labels below the rails.
 // Keep separate columns for distant parts, rather than blocking the sheet.
 const intervals=lines.filter(l=>Math.max(l.a.y,l.b.y)>c+gap*1.55)
  .map(l=>[Math.min(l.a.x,l.b.x),Math.max(l.a.x,l.b.x)]).sort((a,b)=>a[0]-b[0]);
 const body=[];
 for(const [start,end] of intervals){
  const previous=body.at(-1);
  if(previous&&start<=previous[1]+gap*2)previous[1]=Math.max(previous[1],end);
  else body.push([start,end]);
 }
 const shape={rails,body,gap};
 shapes.set(t.paths,shape);
 return shape;
}
export function embeddedBus(e){
 if(e.rotation)return null;
 const t=e.template,shape=supplyShape(t);if(!shape)return null;
 const [w,h]=templateSize(e),x=v=>e.x+v*w/t.viewWidth,y=v=>e.y+v*h/t.viewHeight;
 const rails={};
 Object.keys(BUS).forEach((phase,i)=>{
  const r=shape.rails[i];rails[phase]={left:x(r.left),right:x(r.right),y:y(r.y)};
 });
 return {source:e,rails,body:shape.body.map(([a,b])=>({left:x(a-shape.gap),right:x(b+shape.gap)}))};
}
const native={rails:Object.fromEntries(Object.entries(BUS).map(([phase,y])=>[phase,{left:60,right:1140,y}]))};
export function pageBus(p){
 if(p.type!=='schema')return null;
 let found=null;
 for(const e of p.elements){
  const bus=embeddedBus(e);if(!bus)continue;
  if(found)return null; // Never join two independent feeds by inference.
  found=bus;
 }
 return found||(p.bus?native:null);
}
export function railAt(bus,phase,x){
 const rail=bus?.rails[phase];
 return rail&&x>=rail.left-.1&&x<=rail.right+.1?rail:null;
}
// DXF paths and millimetre sizes are rounded separately. On a sheet saved
// flush with the lower frame they can differ by up to 0.16 mm.
export const contactTolerance=.5;
export function alignToBus(e,p,bus=pageBus(p)){
 const t=e.template;
 if(!bus||e.rotation||!t?.ports?.length||embeddedBus(e))return false;
 const [w,h]=templateSize(e,p);
 let top=DRAW.top;
 for(const [i,port] of t.ports.entries()){
  const r=railAt(bus,e.autoPhases?.[i]||port.phase,e.x+port.x*w/t.viewWidth);
  if(!r)return false;
  // Different macro scales can require short vertical connecting segments.
  top=Math.max(top,r.y-port.y*h/t.viewHeight);
 }
 if(top+h>DRAW.bottom+contactTolerance)return false;
 e.y=Math.min(top,DRAW.bottom-h);return true;
}
