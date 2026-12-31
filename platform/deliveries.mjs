import {api} from './client.mjs';
import {swissDay} from './model.mjs';
import {makeSignature} from './signature-pad.mjs';
import {deliveryProgress,deliverySummary} from './delivery-model.mjs';
import {leaderText} from './project-leader-picker.mjs';
import {icon} from './tool-icons.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=value=>value.split('-').reverse().join('.');
const base=id=>'/company/orders/'+encodeURIComponent(id)+'/deliveries';
const eventQuery=id=>id?'?event='+encodeURIComponent(id):'';
const label=p=>`<span class="dispatch-name" translate="no">${esc(p.name)||'<span data-ui-text>Anlage</span>'}${p.typeNumber?`<small>${esc(p.typeNumber)}</small>`:''}</span>`;
const signedAt=s=>new Date(s.signedAt).toLocaleString('de-CH',{timeZone:'Europe/Zurich',dateStyle:'medium',timeStyle:'short'});

function modal(){
 const dialog=document.createElement('dialog');
 dialog.className='dispatch-dialog';
 dialog.setAttribute('aria-labelledby','dispatchTitle');
 dialog.dataset.uiText='';
 document.body.append(dialog);
 let busy=false,pad;
 const protect=e=>{if(busy||pad?.paths.length){e.preventDefault();e.returnValue='';}};
 window.addEventListener('beforeunload',protect);
 dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
 dialog.addEventListener('close',()=>{window.removeEventListener('beforeunload',protect);pad?.dispose();dialog.remove();},{once:true});
 const find=selector=>dialog.querySelector(selector);
 function show(kicker,title,contents,buttons){
  pad?.dispose();pad=null;
  dialog.innerHTML=`<form>
    <header><div><small>${kicker}</small><h2 id="dispatchTitle">${title}</h2></div>
     <button type="button" aria-label="Schliessen" class="dispatch-close" data-dismiss>${icon('x')}</button></header>
    <div class="dispatch-body">${contents}</div>
    <div class="dispatch-alert" role="alert"></div>
    <footer>${buttons}</footer></form>`;
  for(const btn of dialog.querySelectorAll('[data-dismiss]'))btn.onclick=()=>dialog.close();
  if(!dialog.open)dialog.showModal();
  else {find('.dispatch-body').scrollTop=0;find('.dispatch-close').focus();}
  find('form').onsubmit=e=>e.preventDefault();
 }
 async function run(action){
  if(busy)return;
  busy=true;
  find('[role=alert]').textContent='';
  dialog.setAttribute('aria-busy','true');
  const disabled=[...dialog.querySelectorAll('button:enabled,input:enabled,select:enabled,textarea:enabled')];
  disabled.forEach(el=>el.disabled=true);
  try{await action();}
  catch(error){find('[role=alert]').textContent=error.message;}
  finally{disabled.forEach(el=>el.disabled=false);busy=false;dialog.removeAttribute('aria-busy');}
 }
 function signForm(){
  pad=makeSignature(find('canvas'),()=>busy);
  find('[data-clear]').onclick=()=>pad.clear();
  find('[data-undo]').onclick=()=>pad.undo();
  find('[name=signer]').focus();
  return ()=>({name:find('[name=signer]').value,place:find('[name=place]').value,paths:pad.paths,aspectRatio:pad.aspectRatio});
 }
 return {find,show,run,signForm};
}

export async function createDelivery(order,onChange){
 const series=await api('/company/numbering/delivery',{timeoutMs:15000});
 if(series.choose&&!series.leaders.length)throw Error('Kein passender Projektleiter. Bitte die Nummern unter «Mitarbeitende» prüfen.');
 const {delivered,total,count}=deliveryProgress(order);
 const ui=modal(),{show,find,run}=ui;
 show(`<span translate="no">${esc(order.number)} · ${esc(order.project)}</span>`,'Lieferung erstellen',`
   <div class="dispatch-fields"><label>Lieferdatum<input type="date" name="date" required value="${esc(order.deliveryDate||swissDay())}"></label>
   ${series.choose?`<label>Projektleiter<select name="leaderId" required><option value="">Bitte auswählen …</option>${series.leaders.map(l=>`<option translate="no" value="${esc(l.id)}">${esc(leaderText(l))}</option>`).join('')}</select></label>`:''}
   <label class="dispatch-wide">Lieferadresse<textarea rows="2" maxlength="1000" name="location" translate="no">${esc(order.address||order.recipientAddress)}</textarea></label></div>
   <div class="dispatch-sub"><h3>Anlagen auswählen</h3><label><input type="checkbox" data-all>Alle offenen</label></div>
   <div class="dispatch-choices">${order.plants.map(p=>`<label class="dispatch-plant">
    <input name="plants" type="checkbox" value="${esc(p.id)}" ${delivered.has(p.id)?'disabled':''}>${label(p)}
    ${delivered.has(p.id)?'<small>Bereits geliefert</small>':''}</label>`).join('')}</div>
   <label>Bemerkung auf dem Lieferschein (optional)<textarea name="notes" maxlength="2000" rows="2"></textarea></label>`,
   `<span class="dispatch-count" aria-live="polite"><b>0</b> <span>von</span> ${total-count} <span>ausgewählt</span></span>
    <button class="dispatch-primary" type="submit" disabled>${icon('file')}Lieferschein erstellen</button>`);
 const form=find('form'),boxes=[...form.querySelectorAll('[name=plants]:enabled')],all=find('[data-all]');
 const selected=()=>boxes.filter(b=>b.checked).map(b=>b.value);
 const update=()=>{
  const n=selected().length;
  all.checked=n===boxes.length;all.indeterminate=!!n&&!all.checked;
  find('.dispatch-count b').textContent=n;
  find('[type=submit]').disabled=!n;
 };
 all.onchange=()=>boxes.forEach(b=>b.checked=all.checked);
 form.onchange=update;
 form.onsubmit=e=>{
  e.preventDefault();
  const data=new FormData(form);
  const body={revision:order._revision,plantIds:selected(),date:data.get('date'),location:data.get('location'),notes:data.get('notes'),leaderId:data.get('leaderId')||''};
  run(async()=>{
   const result=await api(base(order.id),{method:'POST',body});
   onChange(result);
   display(ui,order.id,result,onChange,'',true);
  });
 };
}

async function download(url,number){
 const {pdf}=await api(url,{timeoutMs:60000});
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(pdf):Uint8Array.from(atob(pdf),c=>c.charCodeAt(0));
 const anchor=document.createElement('a');
 anchor.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 anchor.download='Lieferschein '+number.replace(/[^\p{L}\p{N} ._-]/gu,'_')+'.pdf';
 anchor.click();
 setTimeout(()=>URL.revokeObjectURL(anchor.href),60000);
}

export async function openDelivery(orderId,id,onChange,eventId='',expectedRevision){
 const result=await api(base(orderId)+'/'+encodeURIComponent(id)+eventQuery(eventId),{timeoutMs:15000});
 if(expectedRevision&&expectedRevision!==result.revision)throw Error('Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
 display(modal(),orderId,result,onChange,eventId);
}

function display(ui,orderId,result,onChange,eventId,created=false,signing=false){
 const {find,show,run}=ui,{note,revision,canSign}=result,s=note.signature;
 const url=base(orderId)+'/'+encodeURIComponent(note.id),query=eventQuery(eventId);
 const receipt=`<div class="dispatch-receipt"><b>Ich bestätige den Empfang der oben aufgeführten Anlagen.</b>
   <div class="dispatch-fields"><label>Name des Kunden<input name="signer" autocomplete="off" maxlength="200" required></label>
   <label>Ort<input name="place" maxlength="200" required></label></div>
   <div class="dispatch-sub"><h3>Kundenunterschrift</h3><div>
    <button type="button" data-undo>Rückgängig</button><button type="button" data-clear>Löschen</button></div></div>
   <canvas aria-label="Kundenunterschrift"></canvas>
   <small>Nach dem Speichern bleibt der unterschriebene Lieferschein unverändert.</small></div>`;
 show(`<span translate="no">${esc(note.orderNumber)} · ${esc(note.project)}</span>`,`<span>Lieferschein</span> <span translate="no">${esc(note.number)}</span>`,`
  ${created?`<div class="dispatch-success" role="status">${icon('check')}Lieferschein erstellt</div>`:''}
  <div class="dispatch-sub"><strong translate="no">${esc(note.customer)}</strong><time>${day(note.date)}</time></div>
  ${note.contact?`<p translate="no">${esc(note.contact)}</p>`:''}
  ${note.location?`<p translate="no">${esc(note.location)}</p>`:''}
  <h3>Gelieferte Anlagen</h3>
  <div class="dispatch-choices">${note.plants.map((p,i)=>`<div class="dispatch-plant"><small>${i+1}</small>${label(p)}</div>`).join('')}</div>
  ${note.notes?`<p translate="no">${esc(note.notes)}</p>`:''}
  ${signing?receipt:s?`<div class="dispatch-success">${icon('check')}<div><b>Unterschrieben</b>
    <small translate="no">${esc(s.name)} · ${esc(s.place)} · ${esc(signedAt(s))}</small></div></div>`:'<small class="dispatch-pending">Unterschrift ausstehend</small>'}`,
  signing?`<button type="button" data-back>Abbrechen</button><button type="submit" class="dispatch-primary">${icon('check')}Unterschrift speichern</button>`:
  `<button type="button" data-pdf>${icon('file')}PDF herunterladen</button>${canSign?`<button type="button" data-sign class="dispatch-primary">${icon('pen')}Unterschreiben</button>`:'<button type="button" class="dispatch-primary" data-dismiss>Schliessen</button>'}`);
 if(!signing){
  find('[data-pdf]').onclick=()=>run(()=>download(url+'/pdf'+query,note.number));
  if(canSign)find('[data-sign]').onclick=()=>display(ui,orderId,result,onChange,eventId,false,true);
  return;
 }
 const signature=ui.signForm();
 find('[data-back]').onclick=()=>display(ui,orderId,result,onChange,eventId);
 find('form').onsubmit=e=>{
  e.preventDefault();
  run(async()=>{
   const saved=await api(url+'/sign'+query,{method:'POST',body:{revision,signature:signature()}});
   onChange(saved);
   display(ui,orderId,saved,onChange,eventId);
  });
 };
}

export async function bookingDeliveries(root,event,state){
 const query=eventQuery(event.id);
 const render=notes=>{
  if(!root.isConnected)return;
  root.innerHTML=notes.length?`<h3>Lieferscheine</h3>${notes.map(n=>`<button class="dispatch-link" type="button" data-id="${esc(n.id)}">
   ${icon('file')}<b translate="no">${esc(n.number)}</b><time>${day(n.date)}</time>
   <span class="dispatch-names" translate="no">${esc(n.plantNames.join(' · '))}</span>
   <span class="${n.signed?'dispatch-signed':'dispatch-pending'}">${n.signed?'Unterschrieben':'Unterschrift ausstehend'}</span></button>`).join('')}<div role="alert"></div>`:'';
  for(const btn of root.querySelectorAll('button'))btn.onclick=async()=>{
   btn.disabled=true;
   try{
    await openDelivery(event.orderId,btn.dataset.id,({note,revision})=>{
     for(const e of state.events)if(e.orderId===event.orderId&&e.deliveryNotes){
      e.deliveryNotes=e.deliveryNotes.map(n=>n.id===note.id?deliverySummary(note):n);
     }
     const order=state.orders.find(o=>o.id===event.orderId);
     if(order&&order.revision===revision-1)order.revision=revision;
     render(notes.map(n=>n.id===note.id?{...n,signed:true}:n));
    },event.id);
   }catch(e){root.querySelector('[role=alert]').textContent=e.message;}
   finally{btn.disabled=false;}
  };
 };
 const {notes}=await api(base(event.orderId)+query,{timeoutMs:15000});
 // Keep all partial deliveries accessible, with the planned date first.
 render(notes.sort((a,b)=>Number(b.date===event.start)-Number(a.date===event.start)||Number(a.signed)-Number(b.signed)));
}
