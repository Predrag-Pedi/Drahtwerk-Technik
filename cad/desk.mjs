import {drawingPageTitle} from './template-language.mjs';
import {MM} from './geometry.mjs?v=20261119-7';
import {builtFields} from './door-layout.mjs';

const $=id=>document.getElementById(id);
const node=(tag,value)=>{
 const el=document.createElement(tag);
 if(value!=null)el.textContent=value;
 return el;
};
const groups={docs:'Dokumentation',dispo:'Disposition',schema:'Elektroschema'};
export const sheetGroup=p=>(p.standardType||['cover','index'].includes(p.type))?'docs':p.type;
const number=p=>String(p.number).padStart(2,'0');

// Only stable source IDs inside the current distribution can connect the views.
// Labels may be edited and the same BMK can appear on more than one sheet.
export function linkedDevices(doc,page,element,key){
 if(!element)return [];
 if(page.type==='dispo'){
  const ref=element.dispoSource;
  if(!ref)return [];
  const p=doc.pages.find(q=>q.type==='schema'&&q.id===ref.page);
  const e=p?.elements.find(q=>q.id===ref.element);
  return e?[{page:p,element:e,key:ref.key}]:[];
 }
 if(page.type!=='schema')return [];
 const matches=[];
 for(const p of doc.pages){
  if(p.type!=='dispo')continue;
  for(const e of p.elements){
   const ref=e.dispoSource;
   if(ref?.page===page.id&&ref.element===element.id&&(!key||ref.key===key))matches.push({page:p,element:e,key});
  }
 }
 return matches;
}

export function deviceLinks(doc,page,element,key,go){
 const root=$('linkedDevices');
 const matches=linkedDevices(doc,page,element,key);
 root.replaceChildren();root.hidden=!matches.length;
 for(const [i,item] of matches.entries()){
  const label=item.page.type==='schema'?'Im Schema zeigen':'Im Aufbau zeigen';
  const b=node('button');b.type='button';
  b.append(node('span',label));
  const suffix=matches.length>1?number(item.page)+' · '+(item.element.tag||i+1):number(item.page);
  const tag=node('small',suffix);tag.translate=false;b.append(tag);
  b.onclick=()=>go(item.page,item.element,item.key);
  root.append(b);
 }
}

// Read the installed fields, not pending settings in the variant calculator.
export function cabinetSummary(root,doc,page){
 const fields=builtFields({pages:[page]}).map(f=>f.element);
 if(!fields.length||fields.some(e=>!e.generatedDispo))return;
 const [first]=fields;
 const box=node('section'),heading=node('h2',doc.distribution?.name||page.title),facts=node('dl');
 heading.translate=false;box.className='cabinet-facts';box.append(heading,facts);
 const item=(key,value)=>facts.append(node('dt',key),node('dd',value));
 const mm=n=>Number(n.toFixed(1))+' mm';
 const dimensions=(key,label)=>{
  const values=[...new Set(fields.map(f=>f[key]))];
  if(values.every(v=>Number.isFinite(v)&&v>0))item(label,values.map(mm).join(' / '));
 };
 if(fields.every(e=>e.y===first.y&&!e.rotation)&&fields.every((e,i)=>{
  if(!i)return true;
  const prev=fields[i-1];
  return Math.abs(e.x-prev.x-prev.width*MM/page.scale)<.01;
 })){
  item('Breite',mm(fields.reduce((sum,e)=>sum+e.width,0)));
 }
 dimensions('height','Höhe');dimensions('depth','Tiefe');dimensions('plinthHeight','Sockel');
 if(fields.length>1)item('Feldbreiten',fields.map(e=>Number(e.width.toFixed(1))).join(' + ')+' mm');
 item('Massstab','1 : '+page.scale);
 root.prepend(box);
}

// Only the open sheet needs an image. The SVG is an independent document so
// identifiers, paper styles and editor highlights cannot leak into the map.
function sheetMap(svgPage){
 const button=$('sheetMap'),img=button.querySelector('img'),marker=button.querySelector('i');
 const viewport=$('viewport'),paper=$('paper');
 let pending=0,source='';
 function bounds(){
  const sheet=paper.getBoundingClientRect(),view=viewport.getBoundingClientRect();
  if(!sheet.width||!sheet.height)return;
  const clamp=n=>Math.min(1,Math.max(0,n))*100+'%';
  marker.style.inset=[(view.top-sheet.top)/sheet.height,(sheet.right-view.right)/sheet.width,
   (sheet.bottom-view.bottom)/sheet.height,(view.left-sheet.left)/sheet.width].map(clamp).join(' ');
 }
 const observer=new ResizeObserver(bounds);
 observer.observe(paper);observer.observe(viewport);
 viewport.addEventListener('scroll',bounds,{passive:true});
 button.onclick=event=>{
  const rect=img.getBoundingClientRect();
  if(!event.detail||event.clientY<rect.top||event.clientY>rect.bottom){$('fit').click();return;}
  const x=(event.clientX-rect.left)/rect.width,y=(event.clientY-rect.top)/rect.height;
  if(paper.clientWidth<=viewport.clientWidth&&paper.clientHeight<=viewport.clientHeight)$('zoomIn').click();
  const sheet=paper.getBoundingClientRect(),view=viewport.getBoundingClientRect();
  viewport.scrollLeft+=sheet.left+x*sheet.width-view.left-view.width/2;
  viewport.scrollTop+=sheet.top+y*sheet.height-view.top-view.height/2;
 };
 return (doc,p)=>{
  cancelAnimationFrame(pending);
  pending=requestAnimationFrame(()=>{
   if(!button.offsetWidth)return;
   $('mapNumber').textContent=number(p);
   const svg=svgPage(doc,p,{grid:false});
   if(svg!==source){source=svg;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);}
   bounds();
  });
 };
}

export function installDesk({svgPage,go}){
 const tree=$('pageList'),search=$('pageSearch'),tabs=$('pageCaption'),picker=$('pagePicker');
 const layout=document.querySelector('.drawing-layout'),map=sheetMap(svgPage);
 const prev=$('prevSheet'),next=$('nextSheet');
 const modes={schema:$('showSchema'),dispo:$('showDispo')};
 let last={},scope='',signature='',activeId,activePage,book;
 const folded=new Set();
 function filter(){
  const q=search.value.trim().toLocaleLowerCase();
  let matches=0;
  for(const group of tree.querySelectorAll('details')){
   let visible=0;
   for(const b of group.querySelectorAll('button')){
    b.hidden=!!q&&!b.dataset.search.includes(q);
    if(!b.hidden)visible++;
   }
   matches+=visible;
   group.hidden=!visible;
   group.open=!!q||!folded.has(group.dataset.group);
  }
  $('noSheets').hidden=!!matches;
 }
 function build(rows){
  tree.replaceChildren();tabs.replaceChildren();
  const sections=new Map();
  for(const [key,label] of Object.entries(groups)){
   const section=node('details'),title=node('summary');
   title.append(node('span',label),node('small',rows.filter(r=>r.group===key).length));
   section.dataset.group=key;section.append(title);
   section.ontoggle=()=>{
    if(!search.value.trim()&&section.isConnected){
     if(section.open)folded.delete(key);else folded.add(key);
    }
   };
   tree.append(section);sections.set(key,section);
  }
  for(const row of rows){
   const b=node('button');b.type='button';b.className='page-entry';b.dataset.page=row.id;
   b.title=row.title;b.dataset.search=(row.num+' '+row.title+' '+groups[row.group]).toLocaleLowerCase();
   const title=node('strong',row.title);title.translate=false;
   b.append(node('span',row.num),title);
   tabs.append(b.cloneNode(true));
   sections.get(row.group).append(b);
  }
  const empty=node('p','Kein passendes Blatt.');empty.id='noSheets';empty.className='hint';tree.append(empty);
 }
 function select(p){
  if(!p)return;
  picker.open=false;layout.classList.remove('show-left','show-right');
  if(p.id!==activeId)go(p);
 }
 tabs.onclick=tree.onclick=event=>{
  const b=event.target.closest('button[data-page]');
  if(b)select(book.pages.find(p=>p.id===b.dataset.page));
 };
 search.oninput=filter;
 search.onkeydown=event=>{
  if(event.key==='Enter')tree.querySelector('button:not([hidden])')?.click();
  if(event.key==='Escape'){event.stopPropagation();search.value='';filter();}
 };
 picker.ontoggle=()=>{if(picker.open)tabs.querySelector('.current')?.scrollIntoView({block:'nearest'});};
 document.addEventListener('click',event=>{if(!picker.contains(event.target))picker.open=false;});
 picker.onkeydown=event=>{if(event.key==='Escape'){event.stopPropagation();picker.open=false;picker.querySelector('summary').focus();}};
 prev.onclick=()=>select(book.pages[book.pages.indexOf(activePage)-1]);
 next.onclick=()=>select(book.pages[book.pages.indexOf(activePage)+1]);
 for(const [kind,b] of Object.entries(modes))b.onclick=()=>{
  const sheets=book.pages.filter(p=>sheetGroup(p)===kind);
  select(sheets.find(p=>p.id===last[kind])||sheets[0]);
 };
 function draw(doc,p){
  book=doc;activePage=p;
  const id=JSON.stringify([doc.id,doc.distribution?.id]);
  if(scope!==id){scope=id;signature='';activeId=null;last={};folded.clear();search.value='';}
  const rows=doc.pages.map(q=>({id:q.id,num:number(q),title:drawingPageTitle(q,doc.drawingLanguage),group:sheetGroup(q)}));
  const serialized=JSON.stringify(rows),rebuild=signature!==serialized;
  if(rebuild){build(rows);signature=serialized;}
  const kind=sheetGroup(p),i=doc.pages.indexOf(p);
  last[kind]=p.id;
  if(rebuild||activeId!==p.id){
   if(activeId!==p.id){folded.delete(kind);search.value='';}
   activeId=p.id;
   for(const root of [tree,tabs])for(const b of root.querySelectorAll('[data-page]')){
    const current=b.dataset.page===p.id;
    b.classList.toggle('current',current);b.setAttribute('aria-current',current?'page':'false');
   }
   filter();
   tree.querySelector('.current')?.scrollIntoView({block:'nearest'});
   $('sheetNumber').textContent=number(p);$('sheetTitle').textContent=rows[i].title;
   prev.disabled=i===0;next.disabled=i===rows.length-1;
   for(const [name,b] of Object.entries(modes)){
    b.disabled=!rows.some(r=>r.group===name);
    b.setAttribute('aria-pressed',String(name===kind));
   }
  }
  $('doorSheet').hidden=p.type!=='dispo'||!builtFields({pages:[p]}).some(f=>f.leaves.length);
  map(doc,p);
 }
 new ResizeObserver(()=>{if(book&&$('sheetMap').offsetWidth)map(book,activePage);}).observe($('sheetMap'));
 return draw;
}
