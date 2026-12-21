import {W,H} from './geometry.mjs?v=20261119-7';
import {unitsPerMm} from './precision.mjs';

const $=id=>document.getElementById(id);
const all=selector=>[...document.querySelectorAll(selector)];

// Choose decimal divisions at any zoom. Keep the same origin and scale as the
// cursor readout, including actual cabinet dimensions on disposition sheets.
export function rulerStep(pxPerMm){
 const min=54/pxPerMm,base=10**Math.floor(Math.log10(min));
 return [1,2,5,10].find(n=>n*base>=min)*base;
}
function ruler(canvas,length,start,px,vertical,marker){
 const {clientWidth:w,clientHeight:h}=canvas;
 if(!w||!h||!Number.isFinite(px)||px<=0)return;
 const dpr=window.devicePixelRatio||1;
 canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
 const ctx=canvas.getContext('2d');
 ctx.scale(dpr,dpr);
 if(vertical){ctx.translate(w,0);ctx.rotate(Math.PI/2);}
 const width=vertical?h:w,height=vertical?w:h;
 const step=rulerStep(px),delta=step*px/10;
 const dark=document.documentElement.dataset.theme==='dark';
 ctx.font='10px system-ui';ctx.fillStyle=dark?'#d4e2f3':'#445d77';ctx.strokeStyle='#91a4ba';
 ctx.beginPath();
 for(let i=Math.max(0,Math.ceil(-start/delta));i*delta<=length&&i*delta+start<width;i++){
  const x=Math.round(start+i*delta)+.5,major=i%10===0;
  ctx.moveTo(x,height);ctx.lineTo(x,height-(major?11:i%5===0?7:3));
  if(major)ctx.fillText(String(+((i/10)*step).toFixed(3)),x+3,11);
 }
 ctx.stroke();
 if(marker!=null){ctx.fillStyle=dark?'#60a5fa':'#0068e5';ctx.fillRect(Math.round(marker),0,1,height);}
}
function installRulers(current,key){
 const layout=document.querySelector('.drawing-layout'),paper=$('paper'),view=$('viewport');
 const toggle=$('rulerMode');
 let raf=0,cursor;
 function paint(){
  raf=0;
  const page=current();
  if(!page||!$('rulerX').offsetWidth)return;
  const p=paper.getBoundingClientRect(),v=view.getBoundingClientRect();
  const scale=unitsPerMm(page);
  ruler($('rulerX'),p.width,p.left-v.left,p.width/W*scale,false,cursor?.x);
  ruler($('rulerY'),p.height,p.top-v.top,p.height/H*scale,true,cursor?.y);
 }
 const redraw=()=>{if(!raf)raf=requestAnimationFrame(paint);};
 const update=show=>{
  toggle.setAttribute('aria-pressed',String(show));
  layout.classList.toggle('no-rulers',!show);
  redraw();
 };
 try{update(localStorage.getItem(key+'rulers')!=='off');}catch{update(true);}
 toggle.onclick=()=>{
  const show=toggle.getAttribute('aria-pressed')!=='true';
  update(show);
  try{localStorage.setItem(key+'rulers',show?'on':'off');}catch{}
 };
 const resize=new ResizeObserver(redraw);
 for(const node of [view,paper,$('rulerX')])resize.observe(node);
 document.addEventListener('schaltbase-themechange',redraw);
 view.addEventListener('scroll',redraw,{passive:true});
 view.addEventListener('pointermove',e=>{
  if(!$('rulerX').offsetWidth)return;
  const box=view.getBoundingClientRect();
  cursor={x:e.clientX-box.left,y:e.clientY-box.top};redraw();
 });
 view.addEventListener('pointerleave',()=>{cursor=null;redraw();});
 new MutationObserver(redraw).observe($('sheetInfo'),{childList:true,characterData:true,subtree:true});
}

function commands(){
 const dialog=$('commands'),list=$('commandList'),query=$('commandQuery');
 let commands=[],index=0;
 function select(i){
  const rows=list.querySelectorAll('button');
  if(!rows.length)return;
  index=(i+rows.length)%rows.length;
  rows.forEach((b,j)=>b.classList.toggle('current',j===index));
  rows[index].scrollIntoView({block:'nearest'});
 }
 function show(){
  list.replaceChildren();
  const q=query.value.toLocaleLowerCase().trim();
  const filtered=commands.filter(c=>(c.name+' '+c.group).toLocaleLowerCase().includes(q));
  for(const {target,name,group} of filtered){
   const b=document.createElement('button'),small=document.createElement('small');
   b.type='button';b.textContent=name;small.textContent=group;b.append(small);
   b.onclick=()=>{
    dialog.close();
    const panel=target.closest('[data-ribbon-panel]');
    if(panel)document.querySelector('[data-ribbon="'+panel.dataset.ribbonPanel+'"]').click();
    target.click();
    if(!document.querySelector('dialog[open]'))$('viewport').focus({preventScroll:true});
   };
   list.append(b);
  }
  if(!filtered.length)list.textContent='Kein passender Befehl oder Blatttitel.';
  select(0);
 }
 function open(){
  if($('editor').hidden||document.querySelector('dialog[open]'))return;
  commands=[];
  for(const [selector,group] of [['#pageCaption [data-page]','Blatt'],['.editor-tools button','Werkzeug'],['#projectMenu button,#exportPdf,#addPage,#view3D,#fit,#actualZoom','Projekt']]){
   for(const target of all(selector)){
    if(target.hidden||target.disabled)continue;
    const name=target.textContent.trim()||target.getAttribute('aria-label')||target.title;
    if(name)commands.push({name,target,group});
   }
  }
  query.value='';dialog.showModal();show();query.focus();
 }
 $('findCommand').onclick=open;
 $('closeCommands').onclick=()=>dialog.close();
 query.oninput=show;
 query.onkeydown=e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();dialog.close();return;}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();select(index+(e.key==='ArrowDown'?1:-1));}
 };
 query.form.onsubmit=e=>{e.preventDefault();list.querySelector('button.current')?.click();};
 document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!$('editor').hidden&&!document.querySelector('dialog[open]')){
   e.preventDefault();open();
  }
 },true);
}

export function installStudio({current,key}){
 const layout=document.querySelector('.drawing-layout');
 const rail=all('[data-shelf]');
 const active=()=>document.querySelector('[data-left].active')?.dataset.left;
 const sync=()=>{
  const hide=layout.classList.contains('hide-library');
  for(const b of rail){
   const selected=b.dataset.shelf===active();
   b.setAttribute('aria-expanded',String(selected&&!hide));
   if(selected)$('shelfTitle').textContent=active()==='templates'?'Makros & Vorlagen':b.textContent;
  }
  $('panelRight').setAttribute('aria-pressed',String(!layout.classList.contains('hide-properties')));
 };
 for(const b of rail)b.onclick=()=>{
  const match=active()===b.dataset.shelf;
  layout.classList.toggle('hide-library',match&&!layout.classList.contains('hide-library'));
  if(!match)document.querySelector('[data-left="'+b.dataset.shelf+'"]').click();
  sync();
 };
 $('closeLibrary').onclick=()=>{layout.classList.add('hide-library');rail.find(b=>b.dataset.shelf===active())?.focus();};
 $('railAdd').onclick=()=>$('addPage').click();
 $('panelRight').onclick=()=>$('showProperties').click();
 const observer=new MutationObserver(sync);
 for(const node of [layout,...all('[data-left]')])observer.observe(node,{attributes:true,attributeFilter:['class']});
 sync();installRulers(current,key);commands();
}

const expanded=new Map();
export function propertyGroup(root,title,initial=false){
 const group=document.createElement('details'),caption=document.createElement('summary');
 group.className='property-group';caption.textContent=title;
 group.open=expanded.get(title)??initial;
 group.ontoggle=()=>{if(group.isConnected)expanded.set(title,group.open);};
 group.append(caption);root.append(group);
 return group;
}

// Large projects may contain hundreds of sheets. Only draw thumbnails that
// are actually visible. SVGs in separate image documents keep IDs isolated.
let thumbnails;
export function previewPages(doc,svgPage){
 thumbnails?.disconnect();
 if($('pagesPanel').hidden||!globalThis.IntersectionObserver)return;
 const pages=new Map(doc.pages.map(page=>[page.id,page]));
 thumbnails=new IntersectionObserver((entries,observer)=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting||!target.isConnected)continue;
   observer.unobserve(target);
   const page=pages.get(target.dataset.page);
   if(!page)continue;
   const img=new Image();
   img.alt='';img.decoding='async';img.className='sheet-preview';
   img.onerror=()=>img.remove();
   img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svgPage(doc,page,{grid:false}));
   target.prepend(img);
  }
 },{root:$('cadLibrary')});
 for(const button of all('#pageList [data-page]:not(:has(img))'))thumbnails.observe(button);
}
