import {account,api,can} from './client.mjs';
import {icon} from './tool-icons.mjs';
import {createDelivery,openDelivery,outputDelivery} from './deliveries.mjs';
import {needsSignature,pockets,receiptLabel} from './delivery-model.mjs';

const $=id=>document.getElementById(id);
const list=$('slipList'),search=$('slipSearch'),filters=[...document.querySelectorAll('[data-status]')];
const status=n=>n.signed?'signed':needsSignature(n)?'pending':'waived';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const lower=s=>s.toLocaleLowerCase('de-CH');
let notes=[],selected='',serial=0;
function render(){
 const query=lower(search.value.trim()),source=$('slipSource').value;
 const filtered=notes.filter(n=>(!source||!!n.orderId===(source==='order'))&&
  lower([n.number,n.customer,n.contact,n.reference,n.orderNumber,n.project].join(' ')).includes(query));
 for(const btn of filters){
  const key=btn.dataset.status;
  btn.setAttribute('aria-pressed',String(key===selected));
  btn.querySelector('span').textContent=key?filtered.filter(n=>status(n)===key).length:filtered.length;
 }
 const rows=filtered.filter(n=>!selected||status(n)===selected);
 list.innerHTML=rows.map((n,i)=>`<div class="slip-row">
  <button class="slip-open" data-index="${i}">
   <span class="slip-code"><i>${icon('file')}</i><span><b translate="no">${esc(n.number)}</b><small>${n.positions} <span>${n.positions===1?'Position':'Positionen'}</span></small></span></span>
   <span class="slip-target" translate="no"><b>${esc(n.customer||n.contact)}</b><small>${esc(n.customer?n.contact:'')}</small></span>
   <span class="slip-source">${n.orderId?`<b translate="no">${esc(n.orderNumber)}</b>`:'<span>Ohne Auftrag</span>'}
    <small translate="no">${esc(n.project||n.reference||(pockets[n.format]?.hint?pockets[n.format].name:''))}</small></span>
   <time datetime="${esc(n.date)}">${esc(n.date.split('-').reverse().join('.'))}</time>
   <span class="slip-badge ${status(n)}">${icon(n.signed?'check':needsSignature(n)?'pen':'printer')}<span>${needsSignature(n)?'Unterschrift offen':receiptLabel(n)}</span></span>
  </button>
  <div class="slip-actions">
   <button data-index="${i}" data-action="print" aria-label="Drucken" title="Drucken">${icon('printer')}</button>
   <button data-index="${i}" data-action="pdf" aria-label="PDF herunterladen" title="PDF herunterladen">${icon('download')}</button>
  </div>
 </div>`).join('')||`<div class="slip-empty">${icon('file')}<b>${notes.length?'Keine passenden Lieferscheine':'Noch keine Lieferscheine'}</b>
  <span>${notes.length?'Ändere den Suchbegriff oder die Filter.':'Lieferscheine aus Aufträgen erscheinen hier automatisch.'}</span></div>`;
 list.onclick=e=>{
  const btn=e.target.closest('button[data-index]');
  if(!btn)return;
  const n=rows[btn.dataset.index],action=btn.dataset.action;
  run(btn,()=>action?outputDelivery(n.orderId,n.id,n.number,action==='print'):openDelivery(n.orderId,n.id,load));
 };
}
async function run(button,work){
 button.disabled=true;
 $('slipAlert').textContent='';
 try{await work();}
 catch(err){$('slipAlert').textContent=err.message;}
 finally{button.disabled=false;}
}
async function load(){
 const current=++serial;
 list.setAttribute('aria-busy','true');
 try{
  const result=await api('/company/deliveries',{timeoutMs:20000});
  if(current!==serial)return;
  notes=result.notes;
  $('slipAlert').textContent='';
  render();
 }catch(e){
  if(current!==serial)return;
  notes=[];list.replaceChildren();
  $('slipAlert').textContent=e.message;
 }finally{if(current===serial)list.setAttribute('aria-busy','false');}
}
$('newSlip').hidden=!can('orders',true)||!!account?.support;
$('newSlip').insertAdjacentHTML('afterbegin',icon('plus'));
$('newSlip').onclick=e=>run(e.currentTarget,()=>createDelivery(null,()=>{
 selected='';search.value='';$('slipSource').value='';load();
}));
search.insertAdjacentHTML('beforebegin',icon('search'));
search.oninput=render;
$('slipSource').onchange=render;
$('slipReload').innerHTML=icon('refresh');
$('slipReload').onclick=e=>run(e.currentTarget,load);
for(const btn of filters)btn.onclick=()=>{selected=btn.dataset.status;render();};
window.addEventListener('pageshow',e=>{if(e.persisted)load();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)load();});
load();
