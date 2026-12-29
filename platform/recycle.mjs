import {api,account,can,serverMode} from './client.mjs';
import {uiText} from '../ui/locale-text.mjs';

const toolFor=area=>({cadTemplates:'cad',heatTemplate:'heat',planningEvents:'planning'})[area]||area;
const available=()=>serverMode&&account&&!account.practice;
function element(name,text,cls=''){
 const node=document.createElement(name);
 if(text!==undefined)node.textContent=text;
 if(cls)node.className=cls;
 if(name==='button')node.type='button';
 return node;
}
function surface(heading){
 const box=element('dialog',undefined,'sb-bin');
 box.setAttribute('data-ui-text','');box.setAttribute('aria-label',uiText(heading));
 const header=element('header'),close=element('button','×','sb-bin-x');
 close.setAttribute('aria-label',uiText('Schliessen'));
 close.onclick=()=>box.close();
 header.append(element('strong',heading),close);
 const body=element('section'),status=element('p',undefined,'sb-bin-error');
 status.setAttribute('role','alert');
 box.append(header,body,status);
 document.body.append(box);
 box.addEventListener('close',()=>box.remove(),{once:true});
 return {box,body,status};
}
function day(value){
 return new Intl.DateTimeFormat(document.documentElement.lang||'de-CH',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Zurich'}).format(new Date(value));
}
export function confirmTrash(label){
 if(!available())return Promise.resolve(window.confirm(uiText('Eintrag löschen?')));
 const {box,body}=surface('Für die ganze Firma löschen?');
 const name=element('strong',label,'sb-bin-title');
 name.translate=false;
 body.append(name,element('p','Der Eintrag verschwindet für alle Mitarbeitenden. Du kannst ihn 30 Tage lang wiederherstellen. Danach wird er automatisch endgültig gelöscht.'));
 const tools=element('footer'),cancel=element('button','Abbrechen'),remove=element('button','In den Papierkorb','sb-bin-remove');
 cancel.onclick=()=>box.close();remove.onclick=()=>box.close('remove');
 tools.append(cancel,remove);box.append(tools);
 return new Promise(resolve=>{
  box.addEventListener('close',()=>resolve(box.returnValue==='remove'),{once:true});
  box.showModal();cancel.focus();
 });
}
export function mountRecycle(anchor,area,refresh,label='Gelöschte anzeigen',permission=toolFor(area)){
 if(!anchor||!available()||!can(permission,true))return;
 const button=element('button',label,'sb-recycle');
 button.dataset.bin=area;
 button.setAttribute('data-ui-text','');
 button.setAttribute('aria-haspopup','dialog');
 const endpoint='/company/recycle/'+area;
 button.onclick=async()=>{
  const {box,body,status}=surface(label);
  body.append(element('p','Nach 30 Tagen werden Einträge endgültig gelöscht. Die Wiederherstellung gilt für die ganze Firma.'));
  const list=element('div','Wird geladen …','sb-bin-list');
  body.append(list);box.showModal();
  try{
   const rows=await api(endpoint);
   list.replaceChildren();
   if(!rows.length)list.append(element('p','Der Papierkorb ist leer.'));
   for(const row of rows){
    const line=element('article'),data=element('div'),name=element('strong',row.title,'sb-bin-title');
    name.translate=false;
    const author=element('span',[day(row.deletedAt),row.author].filter(Boolean).join(' · '));
    author.translate=false;
    const deadline=element('small'),date=element('span',day(row.expiresAt));date.translate=false;
    deadline.append(element('span','Wiederherstellbar bis'),' ',date);
    data.append(name,author,deadline);
    const restore=element('button','Wiederherstellen','sb-bin-restore');
    restore.onclick=async()=>{
     if(box.dataset.busy)return;
     status.textContent='';box.dataset.busy='1';restore.disabled=true;
     try{
      await api(endpoint,{method:'POST',body:{token:row.token}});
      line.remove();
      if(!list.childElementCount)list.append(element('p','Der Papierkorb ist leer.'));
      box.close();
      try{await refresh();}catch(e){window.alert(uiText(e.message));}
     }catch(e){status.textContent=e.message;}
     finally{restore.disabled=false;delete box.dataset.busy;}
    };
    line.append(data,restore);list.append(line);
   }
  }catch(e){list.replaceChildren();status.textContent=e.message;}
 };
 anchor.before(button);
 return button;
}

// Poll only a small company-scoped revision counter, never an open editor.
// Deferring the refresh while editing also prevents advancing its write token.
export function watchList(area,allowed,refresh){
 if(!available())return;
 let last,checking=false;
 async function check(){
  if(checking||document.hidden||!allowed())return;
  checking=true;
  try{
   const {version}=await api('/company/edition/'+area,{timeoutMs:6000});
   if(version!==last&&allowed()&&await refresh()!==false)last=version;
  }catch{/* Keep the current list on network errors and retry next time. */}
  finally{checking=false;}
 }
 window.addEventListener('focus',check);
 document.addEventListener('visibilitychange',check);
 setInterval(check,4000);
}
