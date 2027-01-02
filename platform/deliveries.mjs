import {api} from './client.mjs';
import {makeSignature} from './signature-pad.mjs';
import {deliverySummary,receiptLabel,receiptText,needsSignature,pockets} from './delivery-model.mjs';
import {icon} from './tool-icons.mjs';

const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=value=>value.split('-').reverse().join('.');
const base=id=>id?'/company/orders/'+encodeURIComponent(id)+'/deliveries':'/company/deliveries';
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
 const {editDelivery}=await import('./delivery-form.mjs');
 return editDelivery(order,{modal,display,onChange,esc,label,base});
}

export async function outputDelivery(orderId,id,number,print=false,eventId=''){
 const url=base(orderId)+'/'+encodeURIComponent(id)+(print?'/print':'/pdf')+eventQuery(eventId);
 const result=await api(url,{timeoutMs:60000});
 const title='Lieferschein '+number.replace(/[^\p{L}\p{N} ._-]/gu,'_');
 if(print){
  const {printImages}=await import('./print-pages.mjs');
  return printImages(result.pages,title);
 }
 const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(result.pdf):Uint8Array.from(atob(result.pdf),c=>c.charCodeAt(0));
 const anchor=document.createElement('a');
 anchor.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 anchor.download=title+'.pdf';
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
 const pocket=pockets[note.format];
 const receipt=`<div class="dispatch-receipt"><b>${receiptText(note)}</b>
   <div class="dispatch-fields"><label>Name des Kunden<input name="signer" autocomplete="off" maxlength="200" required></label>
   <label>Ort<input name="place" maxlength="200" required></label></div>
   <div class="dispatch-sub"><h3>Kundenunterschrift</h3><div>
    <button type="button" data-undo>Rückgängig</button><button type="button" data-clear>Löschen</button></div></div>
   <canvas aria-label="Kundenunterschrift"></canvas>
   <small>Nach dem Speichern bleibt der unterschriebene Lieferschein unverändert.</small></div>`;
 show(orderId?`<span translate="no">${esc(note.orderNumber)} · ${esc(note.project)}</span>`:'Ohne Auftrag',`<span>Lieferschein</span> <span translate="no">${esc(note.number)}</span>`,`
  ${created?`<div class="dispatch-success" role="status">${icon('check')}Lieferschein erstellt</div>`:''}
  <div class="dispatch-sub"><strong translate="no">${esc(note.customer||note.contact)}</strong><time>${day(note.date)}</time></div>
  ${note.customer&&note.contact?`<p translate="no">${esc(note.contact)}</p>`:''}
  ${note.location?`<p translate="no">${esc(note.location)}</p>`:''}
  ${note.reference?`<small><span>Referenz</span> · <span translate="no">${esc(note.reference)}</span></small>`:''}
  ${note.plants.length?`<h3>Gelieferte Anlagen</h3>
  <div class="dispatch-choices">${note.plants.map((p,i)=>`<div class="dispatch-plant"><small>${i+1}</small>${label(p)}</div>`).join('')}</div>`:''}
  ${note.items?.length?`<h3>Gelieferte Positionen</h3>
  <div class="dispatch-choices">${note.items.map((p,i)=>`<div class="dispatch-plant" translate="no"><small>${note.plants.length+i+1}</small><span class="dispatch-name">${esc(p.description)}</span><b>${p.quantity.toLocaleString('de-CH')} ${esc(p.unit)}</b></div>`).join('')}</div>`:''}
  ${note.notes?`<p translate="no">${esc(note.notes)}</p>`:''}
  ${pocket?.hint&&!signing?`<div class="slip-fold-hint"><strong translate="no">${pocket.name}</strong><small>A4 mit 100 % Grösse drucken.</small><small>${pocket.hint}</small></div>`:''}
  ${signing?receipt:s?`<div class="dispatch-success">${icon('check')}<div><b>Unterschrieben</b>
    <small translate="no">${esc(s.name)} · ${esc(s.place)} · ${esc(signedAt(s))}</small></div></div>`:`<small class="${needsSignature(note)?'dispatch-pending':''}">${receiptLabel(note)}</small>`}`,
  signing?`<button type="button" data-back>Abbrechen</button><button type="submit" class="dispatch-primary">${icon('check')}Unterschrift speichern</button>`:
  `<button type="button" data-pdf>${icon('file')}PDF herunterladen</button><button type="button" data-print class="${canSign?'':'dispatch-primary'}">${icon('printer')}Drucken</button>
   ${canSign?`<button type="button" data-sign class="dispatch-primary">${icon('pen')}Unterschreiben</button>`:''}`);
 if(!signing){
  find('[data-pdf]').onclick=()=>run(()=>outputDelivery(orderId,note.id,note.number,false,eventId));
  find('[data-print]').onclick=()=>run(()=>outputDelivery(orderId,note.id,note.number,true,eventId));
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
   <span class="${n.signed?'dispatch-signed':needsSignature(n)?'dispatch-pending':''}">${receiptLabel(n)}</span></button>`).join('')}<div role="alert"></div>`:'';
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
 render(notes.sort((a,b)=>Number(b.date===event.start)-Number(a.date===event.start)||Number(needsSignature(b))-Number(needsSignature(a))));
}
