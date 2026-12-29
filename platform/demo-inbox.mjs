import {api} from './client.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';

export function mountDemoInbox(root,{esc,notify,onCount}){
 const endpoint='/admin/demo-requests';
 root.innerHTML=`<div class="demo-actions">
   <button type="button" data-refresh>Aktualisieren</button>
   <span role="status"></span>
  </div><div data-list></div><div class="demo-actions" data-pages></div>`;
 const list=root.querySelector('[data-list]'),pages=root.querySelector('[data-pages]');
 const status=root.querySelector('[role=status]');
 let page=1,busy=false;
 const time=new Intl.DateTimeFormat('de-CH',{timeZone:'Europe/Zurich',dateStyle:'medium',timeStyle:'short'});
 function draw({rows,configured,total,page:current}){
  page=current;
  onCount(total);
  list.innerHTML=(!configured?'<p class="demo-warning">E-Mail-Versand noch nicht eingerichtet. Die Anfragen bleiben hier gespeichert.</p>':'')+
   (rows.length?rows.map(r=>`<article class="card">
    <time class="muted small" translate="no">${time.format(new Date(r.created_at))}</time>
    <h2 translate="no">${esc(r.company)}</h2>
    <strong translate="no">${esc(r.email)}</strong>
    <p translate="no">${esc(r.message)}</p>
    <div class="demo-actions">
     ${r.sending?'<span>Versand läuft …</span>':`
      ${configured?'<button type="button" class="primary" data-send="'+r.id+'">An info@schaltbase.ch senden</button>':''}
      <button type="button" data-remove="${r.id}">Anfrage löschen</button>`}
    </div>
   </article>`).join(''):'<p>Keine offenen Demo-Anfragen.</p>');
  pages.innerHTML=total>20?`<button type="button" data-page="${page-1}" ${page===1?'disabled':''}>Zurück</button>
   <span>${page} / ${Math.ceil(total/20)}</span>
   <button type="button" data-page="${page+1}" ${page*20>=total?'disabled':''}>Weiter</button>`:'';
 }
 async function update(target){
  if(busy)return;
  const id=target?.send||target?.remove;
  if(target?.remove&&!confirmMessage('Diese noch nicht per E-Mail zugestellte Demo-Anfrage endgültig löschen?'))return;
  busy=true;root.setAttribute('aria-busy','true');
  status.textContent=target?.send?'Versand läuft …':'Wird geladen …';
  try{
   if(id){
    await api(endpoint+'/'+id,{method:target.remove?'DELETE':'POST',body:{},timeoutMs:45000});
    if(!root.isConnected)return;
    notify(target.remove?'Anfrage gelöscht.':'Der Mailserver hat die Anfrage angenommen.');
   }
   const data=await api(endpoint+'?page='+(target?.page||page),{timeoutMs:15000});
   if(root.isConnected){draw(data);status.textContent='';}
  }catch(error){
   if(root.isConnected)status.textContent=error.message;
  }finally{
   busy=false;root.removeAttribute('aria-busy');
  }
 }
 root.onclick=e=>{
  const button=e.target.closest('button');
  if(button)update(button.dataset);
 };
 update();
}
