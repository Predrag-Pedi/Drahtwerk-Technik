import {api} from './client.mjs';
import {confirmMessage,uiText} from '../ui/locale-text.mjs';
import {demoStages,trialDays,trialText,endingSoon} from './demo-model.mjs';
import {demoPlan} from './model.mjs';

export function mountDemoInbox(root,{esc,notify,onCount,companies}){
 const endpoint='/admin/demo-requests';
 const options=Object.entries(demoStages).map(([id,title])=>`<option value="${id}">${title}</option>`).join('');
 const trials=companies.filter(c=>c.planId===demoPlan.id).sort((a,b)=>a.endsOn.localeCompare(b.endsOn));
 const licenceButtons=c=>`<button data-action="company-edit" data-id="${esc(c.id)}">${c.planId===demoPlan.id?'Verlängern oder Paket wählen':'Betrieb bearbeiten'}</button>`;
 const date=s=>new Date(s).toLocaleDateString(document.documentElement.lang,{timeZone:'UTC'});
 const trialRow=c=>{
  const n=trialDays(c);
  return `<div class="demo-actions"><strong translate="no">${esc(c.name)}</strong>
   <span class="badge ${endingSoon(n)||n===0?'off':''}">${n===null?c.enabled?'Noch nicht aktiv':'Gesperrt':esc(uiText(trialText(n)))}</span>
   <span translate="no">${date(c.startsOn)} – ${date(c.endsOn)}</span>${licenceButtons(c)}</div>`;
 };
 root.innerHTML=`${trials.length?`<details class="card demo-trials" ${trials.some(c=>endingSoon(trialDays(c)))?'open':''}>
    <summary><strong>Testbetriebe</strong> · ${trials.length}</summary>
    <div>${trials.map(trialRow).join('')}</div></details>`:''}
  <form class="demo-actions demo-search">
    <input type="search" name="term" maxlength="120" aria-label="Firma oder E-Mail" placeholder="Firma oder E-Mail">
    <select name="stage" aria-label="Bearbeitungsstand"><option value="">Alle Anfragen</option>${options}<option value="unsent">Versand ausstehend</option></select>
    <button type="submit">Suchen</button><button type="reset">Zurücksetzen</button>
  </form><span role="status"></span><div data-list></div><div class="demo-actions" data-pages></div>`;
 const list=root.querySelector('[data-list]'),pages=root.querySelector('[data-pages]');
 const status=root.querySelector('[role=status]'),filters=root.querySelector('.demo-search');
 let page=1,busy=false;
 const time=new Intl.DateTimeFormat(document.documentElement.lang,{timeZone:'Europe/Zurich',dateStyle:'medium',timeStyle:'short'});
 function draw({rows,configured,total,page:current,pending}){
  page=current;
  onCount(pending);
  list.innerHTML=(!configured?'<p class="demo-warning">E-Mail-Versand noch nicht eingerichtet. Die Anfragen bleiben hier gespeichert.</p>':'')+
   (rows.length?rows.map(r=>{
    const linked=companies.find(c=>c.id===r.company_id);
    return `<details class="card" data-row="${r.id}" data-revision="${r.revision}">
     <summary><span class="badge">${demoStages[r.progress]}</span> <strong translate="no">${esc(r.company)}</strong>
       <span translate="no">${esc(r.email)}</span> <time class="muted small" translate="no">${time.format(new Date(r.created_at))}</time>
       <span class="small ${r.sent_at?'muted':'demo-pending'}">${r.sent_at?'E-Mail übermittelt':r.sending?'Versand läuft …':'Versand ausstehend'}</span>
     </summary>
     <p translate="no">${esc(r.message)}</p>
     <div class="grid">
       <label>Bearbeitungsstand<select name="progress">${options}</select></label>
       <label>Betrieb<select name="companyId"><option value="">Nicht zugeordnet</option>
        ${companies.map(c=>`<option value="${esc(c.id)}" translate="no">${esc(c.name)}</option>`).join('')}</select></label>
     </div>
     <label>Interne Notizen<textarea rows="3" translate="no" maxlength="2000">${esc(r.notes)}</textarea></label>
     <div class="demo-actions">
       <button type="button" class="primary" data-save>Speichern</button>
       ${linked?licenceButtons(linked):`<button type="button" data-action="demo-new" data-request="${r.id}" data-name="${esc(r.company)}" data-version="${r.revision}">Demo einrichten</button>`}
       ${!r.sent_at&&configured&&!r.sending?'<button type="button" data-send>An info@schaltbase.ch senden</button>':''}
       ${r.sending?'':'<button type="button" data-remove>Anfrage löschen</button>'}
     </div><p role="alert"></p>
    </details>`;
   }).join(''):'<p>Keine passenden Anfragen.</p>');
  for(const r of rows){
   const el=list.querySelector('[data-row="'+r.id+'"]');
   el.querySelector('[name=progress]').value=r.progress;
   el.querySelector('[name=companyId]').value=r.company_id||'';
  }
  pages.innerHTML=total>20?`<button data-page="${page-1}" ${page===1?'disabled':''}>Zurück</button>
   <span>${page} / ${Math.ceil(total/20)}</span>
   <button data-page="${page+1}" ${page*20>=total?'disabled':''}>Weiter</button>`:'';
 }
 async function update(button,nextPage=page){
  if(busy)return;
  const row=button?.closest('[data-row]'),save=button?.hasAttribute('data-save'),remove=button?.hasAttribute('data-remove');
  if(remove&&!confirmMessage('Anfrage und interne Notizen endgültig löschen? Der Betrieb bleibt erhalten.'))return;
  const other=[...list.querySelectorAll('[data-dirty]')].some(el=>el!==row||!save&&!remove);
  if(other&&!confirmMessage('Ungespeicherte Änderungen verwerfen?'))return;
  busy=true;root.setAttribute('aria-busy','true');
  list.inert=true;filters.inert=true;
  status.textContent='Wird geladen …';
  try{
   if(row){
    const body={revision:Number(row.dataset.revision)};
    if(save)Object.assign(body,{progress:row.querySelector('[name=progress]').value,
      companyId:row.querySelector('[name=companyId]').value,notes:row.querySelector('textarea').value});
    await api(endpoint+'/'+row.dataset.row,{method:save?'PUT':remove?'DELETE':'POST',body,timeoutMs:45000});
    if(!root.isConnected)return;
    notify(save?'Anfrage gespeichert.':remove?'Anfrage gelöscht.':'Der Mailserver hat die Anfrage angenommen.');
   }
   const params=new URLSearchParams({all:'1',page:String(nextPage),stage:filters.elements.stage.value,q:filters.elements.term.value});
   const data=await api(endpoint+'?'+params,{timeoutMs:15000});
   if(root.isConnected){draw(data);status.textContent='';}
  }catch(error){
   status.textContent=error.message;
   if(row)row.querySelector('[role=alert]').textContent=error.message;
  }finally{
   busy=false;root.removeAttribute('aria-busy');
   list.inert=false;filters.inert=false;
  }
 }
 list.oninput=e=>{const row=e.target.closest('[data-row]');if(row)row.dataset.dirty='';};
 filters.onsubmit=e=>{e.preventDefault();update(null,1);};
 filters.onreset=()=>setTimeout(()=>update(null,1),0);
 filters.elements.stage.onchange=()=>update(null,1);
 root.onclick=e=>{
  const button=e.target.closest('button');
  if(!button||filters.contains(button))return;
  if(busy){e.stopPropagation();return;}
  if(button.dataset.action){
   if(list.querySelector('[data-dirty]')){e.stopPropagation();notify('Bitte zuerst die Anfrage speichern.');}
   return;
  }
  update(button,Number(button.dataset.page)||page);
 };
 update();
}
