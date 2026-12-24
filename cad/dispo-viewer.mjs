import {checkCuts,builtFields} from './door-layout.mjs';
import {cabinetField} from './cabinet-options.mjs?v=20261119-7';
import {doorMotionBounds} from './box-transform.mjs?v=20261119-7';
import {createDoorMotion} from './door-motion.mjs?v=20261119-7';
import {createGpuRenderer} from './dispo-gpu.mjs?v=20261224';
import {createSoftwareRenderer} from './dispo-software.mjs';
import {enclosures,initialView,views,framing,orbitFrame,orbit,screen,shortestAngle} from './dispo-camera.mjs';
import {backdrop,dimensionLines} from './dispo-stage.mjs';
import {createPanel,orientationCube,icon} from './dispo-controls.mjs';
import {uiText} from '../ui/locale-text.mjs';

const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const reducedMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function doorControls(panel,doors,boxes,update){
 const bar=panel.querySelector('.door-controls');
 if(!bar)return null;
 const select=bar.querySelector('select'),range=bar.querySelector('input'),out=bar.querySelector('output');
 const open=bar.querySelector('[data-open]'),shut=bar.querySelector('[data-shut]');
 let angles=Object.fromEntries(doors.map(e=>[e.id,90]));
 const ids=()=>doors.filter(e=>select.value==='all'||select.value===e.id).map(e=>e.id);
 const limits=Object.fromEntries(doors.map(e=>[e.id,cabinetField(e.cabinetOptions).angle]));
 function refresh(){
  const keys=ids(),values=keys.map(k=>Math.round(angles[k]));
  const low=Math.min(...values),high=Math.max(...values);
  range.max=Math.min(...keys.map(key=>limits[key]));
  range.value=Math.min(Number(range.max),low);
  out.textContent=low===high?low+'°':low+'–'+high+'°';
  range.setAttribute('aria-valuetext',out.textContent);
  open.setAttribute('aria-pressed',keys.every(k=>angles[k]>=limits[k]));
  shut.setAttribute('aria-pressed',keys.every(k=>angles[k]===0));
 }
 const parts=boxes.filter(b=>b.hingeX!==undefined);
 const motion=createDoorMotion({angles,limits,reducedMotion,onChange:(next,active)=>{
  angles=next;
  for(const b of parts)b.doorAngle=angles[b.id]*b.doorDirection;
  out.setAttribute('aria-live',active?'off':'polite');
  refresh();update(active);
 }});
 select.onchange=refresh;
 range.oninput=()=>motion.set(ids(),Number(range.value));
 open.onclick=()=>motion.animate(ids(),180);
 shut.onclick=()=>motion.animate(ids(),0);
 refresh();return motion;
}

function identifiers(ctx,view,renderer,boxes){
 const occupied=[],shown=new Set();
 ctx.save();ctx.font='600 11px system-ui,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
 for(const label of renderer.labels){
  if(!view.plates&&label.plate||label.width*view.scale<18)continue;
  const [x,y]=screen(label.point,view),w=Math.min(150,ctx.measureText(label.text).width+12),h=19;
  const id=boxes[label.index].id;
  if(shown.has(id)||x<w/2||y<10||x+w/2>view.width||y>view.height-10)continue;
  if(occupied.some(a=>Math.abs(a.x-x)<(a.w+w)/2+3&&Math.abs(a.y-y)<h+3))continue;
  if(boxes[renderer.hit(x,y)]?.id!==id)continue;
  shown.add(id);occupied.push({x,y,w});
  ctx.fillStyle=view.dark?'#172a42ec':'#ffffffef';ctx.strokeStyle=view.dark?'#6185af':'#8ea7c3';
  ctx.lineWidth=.8;ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,4);ctx.fill();ctx.stroke();
  ctx.fillStyle=view.dark?'#d3e7ff':'#1d3d61';ctx.fillText(label.text,x,y,w-8);
 }
 ctx.restore();
}

export function showViewer(p,onSelect,cuts,boxes){
 if(!boxes.length)throw Error('Zuerst einen Schrank, Rahmen oder Geräte in der Dispo platzieren.');
 const fields=builtFields({pages:[p]}),cabinets=fields.map(f=>f.element);
 const errors=checkCuts(fields,cuts.filter(c=>c.page===p.id));
 const doors=cabinets.filter(e=>e.frameStyle?.startsWith('almatec-')&&cabinetField(e.cabinetOptions).door);
 const omitted=p.elements.filter(e=>e.kind==='template'&&!e.dispoGeometryKind).length;
 const warning=[errors.length?uiText('Ungültige Ausschnitte ausgeblendet. Zuordnung in den Planunterlagen prüfen.'):'',
  omitted?omitted+' '+uiText('Grafikvorlagen ohne 3D-Körper'):''].filter(Boolean).join(' · ');
 const {center,extent}=doorMotionBounds(boxes),shells=enclosures(p,center),leaves=boxes.filter(b=>b.door);
 const {size,points}=framing(boxes,center,shells);
 const dialog=createPanel(size,cabinets,doors,warning),find=key=>dialog.querySelector(key);
 const canvas=find('canvas'),ctx=canvas.getContext('2d');
 if(!ctx)throw Error('3D-Zeichenfläche konnte nicht gestartet werden.');
 const home=initialView(doors);
 const pivot=size?[size.x+size.w/2,size.y+size.h/2,size.z+size.d/2]:[0,0,0];
 let reference=home;
 const flags={technical:{labels:true,plates:true,dimensions:true},presentation:{labels:false,plates:true,dimensions:false}};
 let mode='technical',camera={...home},zoom=1,pan=[0,0],view,animation=null;
 let pending=0,closed=false,settle=0,moving=false,doorMoving=false;
 let renderer=createGpuRenderer(boxes,center,extent)??createSoftwareRenderer(boxes,center,extent);
 const schedule=()=>{if(!closed&&!pending)pending=requestAnimationFrame(draw);};
 function interact(){
  animation=null;moving=true;clearTimeout(settle);
  settle=setTimeout(()=>{moving=false;schedule();},135);schedule();
 }
 const doorMotion=doorControls(dialog,doors,boxes,active=>{
  doorMoving=active;renderer.updateDoors();schedule();
 });
 function preset(key){
  if(key==='plus'||key==='minus'){changeZoom(key==='plus'?1.2:1/1.2);return;}
  const target=key==='iso'?home:key==='fit'?camera:views[key];
  if(!target)return;
  const yaw=shortestAngle(camera.yaw,target.yaw),pitch=target.pitch-camera.pitch;
  animation={start:performance.now(),from:camera,ref:reference,target,yaw,pitch,zoom,pan:[...pan],duration:reducedMotion()?0:320};
  schedule();
 }
 const cube=orientationCube(find('[data-cube]'),preset);
 function draw(time){
  pending=0;if(closed)return;
  let transition;
  if(animation){
   const a=animation,t=a.duration?clamp((time-a.start)/a.duration,0,1):1,s=t*t*(3-2*t);
   camera={yaw:a.from.yaw+a.yaw*s,pitch:a.from.pitch+a.pitch*s};zoom=a.zoom+(1-a.zoom)*s;pan=a.pan.map(x=>x*(1-s));
   transition={from:a.ref,to:a.target,s};
   if(t<1)schedule();else {reference=a.target;animation=null;}
  }
  const {width,height}=canvas.getBoundingClientRect();
  if(width<1||height<1)return;
  const compact=width<=720,short=window.innerHeight<=560,active=moving||doorMoving||!!animation;
  const dpr=Math.min(active?1:2,window.devicePixelRatio||1,Math.sqrt((active?1100000:4300000)/(width*height)));
  const cw=Math.round(width*dpr),ch=Math.round(height*dpr);
  if(canvas.width!==cw||canvas.height!==ch){canvas.width=cw;canvas.height=ch;}
  ctx.setTransform(dpr,0,0,dpr,0,0);
  const top=short?8:compact?74:width<1050?48:10;
  const bottom=short?(doors.length?51:5):compact?(doors.length?150:60):doors.length?73:5;
  const frame=ref=>orbitFrame(points,camera,ref,Math.max(100,width-(short?195:compact?0:126)),Math.max(85,height-top-bottom),pivot);
  const fit=frame(transition?.from??reference);
  if(transition){
   const to=frame(transition.to),s=transition.s;
   fit.scale+=(to.scale-fit.scale)*s;
   fit.pan=fit.pan.map((v,i)=>v+(to.pan[i]-v)*s);
  }
  const scale=zoom*fit.scale;
  const offset=[pan[0]+fit.pan[0]*zoom+(compact&&!short?9:0),pan[1]+fit.pan[1]*zoom+(top-bottom)/2];
  view={mode,width,height,scale,camera,pan:offset,dpr,compact,plates:flags[mode].plates,moving:active,dark:document.documentElement.dataset.theme==='dark'};
  backdrop(ctx,view,shells,leaves,center);
  if(!renderer.draw(view)){
   renderer.destroy();renderer=createSoftwareRenderer(boxes,center,extent);renderer.draw(view);
  }
  ctx.drawImage(renderer.canvas,0,0,width,height);
  if(flags[mode].labels&&!active)identifiers(ctx,view,renderer,boxes);
  if(flags[mode].dimensions&&size)dimensionLines(ctx,view,size,leaves,center);
  cube(camera);
  find('[data-zoom]').textContent=Math.round(zoom*100)+' %';
 }
 function changeZoom(ratio,x=0,y=0){
  const before=zoom;zoom=clamp(zoom*ratio,.15,12);
  pan=[x-(x-pan[0])*zoom/before,y-(y-pan[1])*zoom/before];interact();
 }
 const pointers=new Map();
 const point=e=>{
  const r=canvas.getBoundingClientRect();
  return [e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2];
 };
 const centre=([a,b])=>a.map((x,i)=>(x+b[i])/2);
 const span=([a,b])=>Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]));
 canvas.onwheel=e=>{
  e.preventDefault();
  const factor=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1;
  changeZoom(Math.exp(-e.deltaY*factor*.001),...point(e));
 };
 canvas.onpointerdown=e=>{
  if(![0,1,2].includes(e.button)||pointers.size>=2)return;
  e.preventDefault();canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,point(e));canvas.style.cursor='grabbing';
 };
 canvas.onpointermove=e=>{
  const prev=pointers.get(e.pointerId);if(!prev)return;
  const old=[...pointers.values()],now=point(e);pointers.set(e.pointerId,now);
  if(pointers.size===2){
   const next=[...pointers.values()],a=centre(old),b=centre(next);
   changeZoom(span(next)/span(old),...a);pan=pan.map((n,i)=>n+b[i]-a[i]);
  }else{
   const dx=now[0]-prev[0],dy=now[1]-prev[1];
   if(e.shiftKey||(e.buttons&6))pan=[pan[0]+dx,pan[1]+dy];
   else camera=orbit(camera,dx,dy);
   interact();
  }
 };
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  pointers.delete(e.pointerId);
  if(!pointers.size){canvas.style.cursor='grab';moving=false;clearTimeout(settle);schedule();}
 };
 canvas.oncontextmenu=e=>e.preventDefault();
 canvas.onkeydown=e=>{
  const key=e.key;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','Home'].includes(key))return;
  e.preventDefault();
  if(key==='Home')return preset('iso');
  if(key==='+'||key==='-')return changeZoom(key==='+'?1.1:1/1.1);
  camera=orbit(camera,key==='ArrowLeft'?-12.5:key==='ArrowRight'?12.5:0,key==='ArrowUp'?-20:key==='ArrowDown'?20:0);interact();
 };
 canvas.ondblclick=e=>{
  const r=canvas.getBoundingClientRect(),b=boxes[renderer.hit(e.clientX-r.left,e.clientY-r.top)];
  if(b){dialog.close();onSelect?.(b.id);}
 };
 for(const key of ['labels','plates','dimensions']){
  const toggle=find('[data-'+key+']');
  if(toggle)toggle.onchange=()=>{flags[mode][key]=toggle.checked;schedule();};
 }
 const modes=dialog.querySelectorAll('[data-mode]');
 for(const button of modes)button.onclick=()=>{
  mode=button.dataset.mode;
  for(const b of modes)b.setAttribute('aria-pressed',b===button);
  for(const key of Object.keys(flags[mode])){
   const input=find('[data-'+key+']');if(!input)continue;
   input.checked=flags[mode][key];
   if(key==='dimensions')input.closest('label').hidden=mode==='presentation';
  }
  schedule();
 };
 dialog.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>preset(b.dataset.view));
 const full=find('[data-full]');
 // A modal dialog cannot itself be the target of requestFullscreen().
 let ownsScreen=false;
 function maximize(value){
  dialog.classList.toggle('d3-max',value);full.innerHTML=icon(value?'exit':'fullscreen');
  full.title=uiText(value?'Vollbild verlassen':'Vollbild');full.setAttribute('aria-label',full.title);
  schedule();
 }
 function screenChange(){if(ownsScreen&&!document.fullscreenElement){ownsScreen=false;maximize(false);}}
 full.onclick=async()=>{
  if(dialog.classList.contains('d3-max')){
   maximize(false);
   if(ownsScreen&&document.fullscreenElement)await document.exitFullscreen().catch(()=>{});
  }else{
   maximize(true);
   if(!document.fullscreenElement&&document.fullscreenEnabled){
    try{await document.documentElement.requestFullscreen();ownsScreen=true;
     if(closed)await document.exitFullscreen();
    }catch{/* In embedded browsers the viewer fills the available viewport. */}
   }
  }
 };
 find('[data-close]').onclick=()=>dialog.close();
 const observer=new ResizeObserver(schedule);
 const graphicsLost=()=>schedule();
 const gpuCanvas=renderer.canvas;
 gpuCanvas.addEventListener('webglcontextlost',graphicsLost);
 document.addEventListener('fullscreenchange',screenChange);
 document.addEventListener('schaltbase-themechange',schedule);
 dialog.onclose=()=>{
  closed=true;doorMotion?.destroy();cancelAnimationFrame(pending);clearTimeout(settle);
  observer.disconnect();gpuCanvas.removeEventListener('webglcontextlost',graphicsLost);
  document.removeEventListener('fullscreenchange',screenChange);
  document.removeEventListener('schaltbase-themechange',schedule);
  if(ownsScreen&&document.fullscreenElement)document.exitFullscreen().catch(()=>{});
  renderer.destroy();dialog.remove();
 };
 document.body.append(dialog);dialog.showModal();observer.observe(canvas);schedule();
}
