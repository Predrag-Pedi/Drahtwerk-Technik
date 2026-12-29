import {api,account,serverMode} from './client.mjs';

const bindings=new WeakMap();
const icons={
 history:'<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5M12 7v5l3 2"/>',
 next:'<path d="m9 6 6 6-6 6"/>',close:'<path d="M6 6l12 12M18 6 6 18"/>'
};
const action={restored:'Wiederhergestellt',automatic:'Automatisch korrigiert',changed:'Geändert',removed:'Entfernt',added:'Hinzugefügt',reordered:'Reihenfolge geändert',reset:'Auf Standard zurückgesetzt',more:'Weitere Änderungen'};
const dates=new Intl.DateTimeFormat('de-CH',{timeZone:'Europe/Zurich',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const time=entry=>dates.format(new Date(entry.at));
const element=(tag,cls,text)=>{
 const el=document.createElement(tag);
 if(cls)el.className=cls;
 if(text!=null)el.textContent=text;
 if(tag==='button')el.type='button';
 return el;
};
function icon(key){
 const span=element('span','sb-history-icon');
 span.innerHTML=`<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" aria-hidden="true">${icons[key]}</svg>`;
 return span;
}
function literal(text,cls=''){
 const node=element('span',cls,text);node.translate=false;return node;
}
function description(detail){
 const line=element('div','sb-history-line');
 const {field,action:kind,from,to}=detail;
 if(kind==='more'){line.append(literal(field),element('span','','Weitere Änderungen'));return line;}
 line.append(literal(field,'sb-history-field'));
 if(from!==undefined&&to!==undefined){
  const values=element('div','sb-history-values');
  values.append(literal(from,'sb-history-previous'),element('span','','→'),literal(to,'sb-history-next'));
  line.append(values);
 }else line.append(element('span','sb-history-action',action[kind]));
 return line;
}
function renderEntry(entry){
 const row=element('section','sb-history-entry');
 const meta=element('div','sb-history-meta');
 meta.append(literal(entry.author,'sb-history-author'),literal(time(entry)));
 row.append(meta);
 if(entry.subject)row.append(literal(entry.subject,'sb-history-subject'));
 for(const d of entry.details)row.append(description(d));
 return row;
}

function showHistory(binding){
 const dialog=element('dialog','sb-history');
 dialog.setAttribute('aria-labelledby','sb-history-title');
 dialog.dataset.uiText='';
 const header=element('div','sb-history-head');
 const heading=element('h2','','Änderungsverlauf');
 heading.id='sb-history-title';
 const close=element('button','sb-history-close');
 close.setAttribute('aria-label','Schliessen');close.append(icon('close'));
 close.onclick=()=>dialog.close();
 header.append(icon('history'),heading,close);
 const list=element('div','sb-history-list');
 const more=element('button','sb-history-more','Ältere Änderungen anzeigen');
 const error=element('p','sb-history-error');
 error.setAttribute('role','alert');
 function append(result){
  list.append(...result.entries.map(renderEntry));
  more.hidden=!result.next;
  more.onclick=async()=>{
   more.disabled=true;error.textContent='';
   try{
    const next=await request(binding,result.next);
    if(dialog.open)append(next);
   }catch{error.textContent='Verlauf konnte nicht geladen werden.';}
   finally{more.disabled=false;}
  };
 }
 append(binding.data);
 dialog.append(header,list,error,more);
 dialog.onclose=()=>{dialog.remove();if(binding.dialog===dialog)binding.dialog=null;};
 dialog.onkeydown=e=>e.stopPropagation();
 binding.dialog=dialog;
 document.body.append(dialog);dialog.showModal();
}
function request(binding,cursor){
 const params=new URLSearchParams({tool:binding.tool});
 if(binding.key)params.set('id',binding.key);
 if(cursor)params.set('before',cursor);
 return api('/company/changes?'+params,{timeoutMs:10000});
}
function render(binding){
 const {box,data}=binding,latest=data.entries[0];
 box.hidden=!latest;
 box.replaceChildren();
 if(!latest)return;
 const button=element('button','sb-change-button');
 button.dataset.wsView='';
 button.setAttribute('aria-haspopup','dialog');
 const text=element('span','sb-change-summary');
 const when=element('span','sb-change-by');
 const kind=latest.details[0].action;
 const verb=kind==='restored'?'Wiederhergestellt am':kind==='automatic'?'Automatisch korrigiert am':kind==='added'&&latest.details[0].field===latest.subject?'Erstellt am':
  kind==='removed'&&latest.details[0].field===latest.subject?'Entfernt am':'Geändert am';
 when.append(element('span','',verb),literal(time(latest)),element('span','','von'),literal(latest.author,'sb-history-author'));
 const first=latest.details[0];
 const subject=!binding.key&&['inventory','planning'].includes(binding.tool)&&latest.subject!==first.field?latest.subject+' · ':'';
 const preview=subject+first.field+(first.from!=null?' · '+first.from+' → '+first.to:'');
 text.append(when,literal(preview,'sb-change-teaser'));
 button.append(icon('history'),text,element('span','sb-change-details','Änderungen ansehen'),icon('next'));
 button.onclick=()=>showHistory(binding);
 box.append(button);
 if(data.days){
  const remaining=latest.at+data.days*86400000-data.now;
  binding.expiry=setTimeout(()=>refresh(binding),Math.min(2147483000,Math.max(1000,remaining+100)));
 }
}
async function refresh(binding){
 const {box}=binding;
 clearTimeout(binding.expiry);
 if(!box.isConnected)return;
 const attempt=++binding.generation;
 try{
  const data=await request(binding);
  if(!box.isConnected||attempt!==binding.generation)return;
  binding.data=data;render(binding);
 }catch{
  if(!box.isConnected||attempt!==binding.generation)return;
  const retry=element('button','sb-change-retry','Änderungshinweise erneut laden');
  retry.onclick=()=>refresh(binding);
  box.replaceChildren(retry);box.hidden=false;
 }
}

// Attach just before a stable content anchor. Reusing a drawer for a different
// record must never leave the old notice visible, even on a slow connection.
export function changeNotice(anchor,tool,key=''){
 if(!serverMode||!account?.company||!anchor)return;
 const old=bindings.get(anchor);
 if(old){
  clearTimeout(old.expiry);clearTimeout(old.update);
  old.dialog?.close();old.box.remove();bindings.delete(anchor);
 }
 if(key==null)return;
 if(!document.getElementById('sb-history-css')){
  const css=element('link');css.rel='stylesheet';css.id='sb-history-css';
  css.href=new URL('./change-notice.css?v=1',import.meta.url).href;
  document.head.append(css);
 }
 const box=element('div','sb-change-notice');box.hidden=true;box.dataset.uiText='';
 const binding={box,tool,key,generation:0};
 bindings.set(anchor,binding);bindings.set(box,binding);
 anchor.before(box);refresh(binding);
}
if(typeof document!=='undefined'&&serverMode){
 document.addEventListener('sb-data-written',()=>{
  for(const box of document.querySelectorAll('.sb-change-notice')){
   const binding=bindings.get(box);
   if(!binding||box.closest('dialog:not([open])'))continue;
   clearTimeout(binding.update);
   binding.update=setTimeout(()=>refresh(binding),350);
  }
 });
}
