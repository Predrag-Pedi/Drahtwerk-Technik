import {icon} from './tool-icons.mjs';
import {account,api,can,serverMode} from './client.mjs';
import {leaderText} from './project-leader-picker.mjs';

const el=(tag,text,cls)=>{
 const node=document.createElement(tag);
 if(text)node.textContent=text;
 if(cls)node.className=cls;
 return node;
};
function dropdown(title,items,value){
 const select=el('select');
 select.setAttribute('aria-label',title);
 for(const [key,text] of items){
  const option=new Option(text,key);
  if(key.startsWith('leader:')||title==='Zuständige Projektleitung'&&key||title==='Kostenstelle'&&key)option.translate=false;
  select.add(option);
 }
 select.value=value;
 return select;
}

export function projectView(area,render){
 const path='/company/project-view/'+area;
 let state,active=new Map(),owners=new Map(),pending=Promise.resolve();
 const mine=()=>active.has(account.user.id);
 const filters=document.getElementById('projectFilters');
 let expanded;
 const list=document.getElementById(area==='orders'?'documentList':'offerList');
 list.addEventListener('click',event=>{
  if(event.target.closest('button,a,input,label')||window.getSelection()?.toString())return;
  event.target.closest('tbody tr')?.querySelector('.document-open,.offer-open')?.click();
 });
 const extraFields=['dateFrom','dateTo','documentStatus','proofFilter','deliveryFilter'].map(id=>document.getElementById(id)).filter(Boolean);
 const extraActive=()=>Boolean(state.center||!['all','mine'].includes(state.scope)||extraFields.some(field=>field.value));
 function updateToggle(){
  const button=filters.querySelector('.project-more');
  if(!button)return;
  button.setAttribute('aria-expanded',String(expanded));
  button.classList.toggle('is-filtered',extraActive());
  filters.dataset.expanded=String(expanded);
  button.querySelector('span').textContent=extraActive()&&!expanded?'Filter aktiv':'Filter';
 }
 for(const field of extraFields)field.addEventListener('input',updateToggle);
 filters.dataset.uiText='';
 const editor=document.getElementById('projectOwner');
 editor.dataset.uiText='';
 const enabled=()=>active.size>0;
 function get(id){return active.get(owners.get(id)?.leaderId);}
 function label(id){
  if(!enabled())return '';
  const l=get(id);
  return l?leaderText(l):owners.get(id)?.leaderId?'Projektleitung inaktiv':'Ohne Projektleitung';
 }
 function matches(id){
  if(!enabled())return true;
  const leader=get(id);
  if(state.center&&state.center!==leader?.costCenter)return false;
  if(state.scope==='all')return true;
  if(state.scope==='mine')return leader?.id===account.user.id||state.cover.includes(leader?.id);
  if(state.scope==='unassigned')return !leader;
  return state.scope==='leader:'+leader?.id;
 }
 function setFilter(scope,center){
  Object.assign(state,{scope,center});
  controls();render();
  // Keep rapid clicks in the order in which the user made them.
  pending=pending.then(()=>api(path,{method:'PUT',body:{scope,center},keepalive:true,timeoutMs:10000})).catch(()=>{
   filters.querySelector('[role=status]').textContent='Filter konnte nicht gespeichert werden.';
  });
 }
 function controls(){
  filters.replaceChildren();filters.hidden=!enabled();
  if(!enabled())return;
  const quick=el('div',null,'project-quick');
  const reset=(key,title)=>{
   const b=el('button',title);
   b.type='button';b.setAttribute('aria-pressed',String(!state.center&&state.scope===key));
   b.onclick=()=>{setFilter(key,'');filters.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});};
   quick.append(b);
  };
  if(mine())reset('mine','Meine');
  reset('all','Alle');
  const more=el('button',null,'project-more');
  more.type='button';
  more.innerHTML=icon('filter')+'<span></span>';
  more.onclick=()=>{expanded=!expanded;updateToggle();};
  filters.append(quick,more);
  expanded??=extraActive();
  updateToggle();
  const leaders=state.leaders.map(l=>['leader:'+l.id,leaderText(l)]);
  const scope=dropdown('Projektleiter',[['all','Alle Projektleiter'],...(mine()?[['mine','Meine Projekte']]:[]),...leaders,['unassigned','Ohne aktive Projektleitung']],state.scope);
  scope.onchange=()=>{
   const chosen=active.get(scope.value.slice('leader:'.length));
   const center=scope.value==='all'||chosen?.costCenter===state.center?state.center:'';
   setFilter(scope.value,center);filters.querySelector('select').focus({preventScroll:true});
  };
  filters.append(scope);
  const centers=[...new Set(state.leaders.map(l=>l.costCenter).filter(Boolean))];
  if(centers.length){
   const center=dropdown('Kostenstelle',[['','Alle Kostenstellen'],...centers.map(c=>[c,'KST · '+c])],state.center);
   center.onchange=()=>{
    const chosen=active.get(state.scope.slice('leader:'.length));
    const next=chosen&&(!center.value||chosen.costCenter===center.value)?state.scope:'all';
    setFilter(next,center.value);filters.querySelector('select:last-of-type').focus({preventScroll:true});
   };
   filters.append(center);
  }
  const notice=el('small');
  notice.setAttribute('role','status');
  if(state.cover.length&&state.scope==='mine')notice.textContent='Inkl. Stellvertretung für '+state.cover.map(id=>active.get(id)?.name).join(', ');
  filters.append(notice);
 }
 async function load(){
  if(!serverMode)return;
  await pending;
  state=await api(path,{timeoutMs:15000});
  active=new Map(state.leaders.map(l=>[l.id,l]));
  owners=new Map(state.owners.map(o=>[o.id,o]));
  controls();
 }
 function edit(id){
  editor.replaceChildren();
  editor.hidden=!enabled();
  if(!enabled())return;
  const row=owners.get(id)??{leaderId:null,revision:0};
  const name=el('label','Projektleitung');
  if(!can(area,true)){
   const owner=el('span',label(id));owner.translate=false;editor.append(name,owner);return;
  }
  const select=dropdown('Zuständige Projektleitung',[['','Ohne Zuordnung'],...state.leaders.map(l=>[l.id,leaderText(l)])],get(id)?.id||'');
  if(row.leaderId&&!get(id)){
   const old=new Option('Bisherige Projektleitung inaktiv',row.leaderId,false,true);
   old.disabled=true;select.add(old);
  }
  name.append(select);
  const save=el('button','Zuordnung speichern');
  save.type='button';save.hidden=true;
  const feedback=el('small','Die Dokumentnummer bleibt bei einem Wechsel erhalten.');
  feedback.setAttribute('role','status');
  select.onchange=()=>{save.hidden=(select.value||null)===row.leaderId;feedback.textContent=save.hidden?'':'Änderung der Projektleitung separat speichern.';};
  save.onclick=async()=>{
   select.disabled=save.disabled=true;
   try{
    const result=await api(path,{method:'PATCH',body:{id,previous:row.leaderId,revision:row.revision,leaderId:select.value||null}});
    owners.set(id,result);
    if(editor.contains(select)){edit(id);editor.querySelector('small').textContent='Projektleitung gespeichert. Nummer unverändert.';}
    render();
   }catch(e){feedback.textContent=e.message;}
   finally{select.disabled=save.disabled=false;}
  };
  editor.append(name,save,feedback);
 }
 return {load,edit,get,label,matches,remember:(id,leaderId)=>owners.set(id,{id,leaderId:leaderId||null,revision:0}),reset:()=>{if(enabled())setFilter('all','');}};
}
