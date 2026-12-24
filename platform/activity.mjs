import {api} from './client.mjs';
import {actionLabels} from './activity-labels.mjs';

const dateTime=new Intl.DateTimeFormat('de-CH',{timeZone:'Europe/Zurich',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'});

export function mountActivity(root,{users,companies,table,esc,labelTables}){
 const platform=Boolean(companies);
 const option=(id,name)=>`<option value="${esc(id)}" translate="no">${esc(name)}</option>`;
 const sortByName=(a,b)=>a.name.localeCompare(b.name,'de-CH');
 root.innerHTML=`<form class="activity-filters" role="search" data-ui-text>
  <label>Suche<input name="q" type="search" maxlength="160" autocomplete="off" placeholder="Name, Anmeldename, Aktion oder Ziel …"></label>
  ${platform?`<label>Betrieb<select name="company"><option value="">Alle Betriebe</option>
    ${[...companies].sort(sortByName).map(c=>option(c.id,c.name)).join('')}</select></label>`:''}
  <label>Ausgeführt von<select name="actor"></select></label>
  <button type="reset">Zurücksetzen</button>
 </form>
 <div class="activity-status muted small" role="status"></div>
 <div class="activity-results"></div>
 <button class="activity-more" type="button" hidden>Weitere anzeigen</button>`;
 const form=root.querySelector('form'),{q,company,actor}=form.elements;
 const status=root.querySelector('[role=status]'),results=root.querySelector('.activity-results'),more=root.querySelector('.activity-more');
 let request,timer,next,count=0;
 function people(){
  const previous=actor.value;
  const visible=users.filter(u=>!company?.value||u.companyId===company.value||u.role==='developer').sort(sortByName);
  actor.innerHTML='<option value="">Alle Benutzer</option>'+visible.map(u=>option(u.id,u.name+' · '+(u.login||u.email))).join('');
  if(visible.some(u=>u.id===previous))actor.value=previous;
 }
 function row(a){
  const detail=a.detail?`<details><summary>Details</summary><code translate="no">${esc(a.detail)}</code></details>`:'';
  const label=actionLabels[a.action];
  return `<tr>
   <td translate="no">${dateTime.format(new Date(a.at))}</td>
   <td translate="no"><strong>${esc(a.actor)}</strong>${a.login?`<small>${esc(a.login)}</small>`:''}</td>
   <td><span data-ui-text>${esc(label||a.action)}</span>${platform&&label?`<small translate="no">${esc(a.action)}</small>`:''}</td>
   <td>${platform?`<strong translate="no">${esc(a.company)}</strong>`:''}
    ${a.target?`<div translate="no">${esc(a.target)}</div>`:platform?'':'–'}${detail}</td>
  </tr>`;
 }
 async function load(append=false){
  const sending=request=new AbortController();
  const params=new URLSearchParams(new FormData(form));
  params.set('paged','1');
  params.set('lang',document.documentElement.lang.split('-')[0]);
  if(append)params.set('before',next);
  more.disabled=true;
  status.textContent='Einträge werden geladen …';
  results.setAttribute('aria-busy','true');
  try{
   const page=await api((platform?'/admin/audit?':'/company/users/history?')+params,{signal:sending.signal,timeoutMs:20000});
   if(!root.isConnected||sending.signal.aborted)return;
   next=page.next;
   const entries=page.rows.map(row);
   if(append){
    count+=entries.length;
    results.querySelector('tbody').insertAdjacentHTML('beforeend',entries.join(''));
   }else{
    count=entries.length;
    results.innerHTML=count?table(['Zeit','Benutzer','Aktion',platform?'Betrieb / Ziel':'Eintrag'],entries,'activity-table'):'';
   }
   status.textContent=count===1?'1 Eintrag angezeigt':count?`${count} Einträge angezeigt`:
    q.value||actor.value||company?.value?'Keine passenden Einträge gefunden.':'Noch keine Änderungen vorhanden.';
   more.hidden=!next;
   labelTables();
  }catch(error){
   if(sending.signal.aborted)return;
   if(!append)results.replaceChildren();
   status.textContent=error.message;
  }finally{
   if(sending===request){more.disabled=false;results.removeAttribute('aria-busy');}
  }
 }
 function search(delay=0){
  clearTimeout(timer);
  request?.abort();
  more.hidden=true;
  timer=setTimeout(()=>load(),delay);
 }
 q.oninput=()=>search(240);
 actor.onchange=()=>search();
 if(company)company.onchange=()=>{people();search();};
 form.onsubmit=event=>{event.preventDefault();search();};
 form.onreset=()=>{queueMicrotask(()=>{people();search();q.focus();});};
 more.onclick=()=>load(true);
 people();
 load();
 return ()=>{clearTimeout(timer);request?.abort();};
}
