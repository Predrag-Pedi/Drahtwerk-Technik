import {deliveryConflict} from './document-layout.mjs';
import {mountRecycle,confirmTrash,watchList} from './recycle.mjs';
import {changeNotice} from './change-notice.mjs';
import {deliveryProgress,deliveryLabels,needsSignature,receiptLabel} from './delivery-model.mjs';
import {icon} from './tool-icons.mjs';
import {orderProofStatus,proofTitles} from './proof-model.mjs';
import {projectView} from './project-view.mjs';
import {confirmMessage as confirm,uiText} from '../ui/locale-text.mjs';
import {materialStatus,materialLabel} from './material-model.mjs';
import {inventoryLines} from './inventory-view.mjs';
import {rememberDocument,api,can,mayMail,companyProfile,serverMode,account} from './client.mjs';
import {orderStatuses,summaryCSV,positionsCSV} from './document-model.mjs';
import {totals,money} from '../offerten/core.mjs';

const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dialog=$('documentDialog');
const projects=projectView('orders',render);
const state={orders:[],company:companyProfile()};
let shown=[],selected=null,busy=false,dirty=false,loaded=false,opener=null;

const date=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('.'):value||'–';
const message=text=>{$('documentsFeedback').textContent=text;};
const download=(name,content,type)=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name.replace(/[^\p{L}\p{N} ._-]/gu,'_');a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);};
function matchesProofs(order){
 const filter=$('proofFilter').value;
 if(!filter)return true;
 const state=orderProofStatus(order);
 if(filter==='pending-sign')return state.unsigned>0;
 if(filter==='signed')return !state.open&&!state.unsigned&&order.plants?.length;
 return filter==='failed'?state.failed:filter==='open'?state.open>0:state.open===0;
}
function matchesDelivery(d){
 const filter=$('deliveryFilter').value;
 if(!filter)return true;
 const p=deliveryProgress(d);
 return filter==='unsigned'?p.unsigned>0:p.status===filter;
}
function progress(p){
 return `<span class="dispatch-progress ${p.status}"><span>${deliveryLabels[p.status]}</span>
  <span class="dispatch-track"><i style="width:${p.total?100*p.count/p.total:0}%"></i></span>
  <small>${p.count} <span>von</span> ${p.total} <span>${p.total===1?'Anlage':'Anlagen'}</span></small></span>`;
}
function hints(d,i){
 const stock=materialStatus(d),missing=d.inventory?.lines?.some(l=>l.missing>0);
 const proof=orderProofStatus(d);
 const tip=proof.missing.map(k=>uiText(proofTitles[k])).join(' · ');
 const item=(target,title,tone='warning')=>`<button type="button" class="order-hint ${tone}" data-jump="${target}" data-row="${i}" title="${target==='plantProofs'?esc(tip):''}"><span>${title}</span></button>`;
 return `<div class="order-hints">
  ${stock==='pending'?item('receivedMaterials','Kundenmaterial fehlt'):''}
  ${missing?item('orderStock','Lagermaterial fehlt'):''}
  ${proof.failed?item('plantProofs','Mangel festgestellt','danger'):''}
  ${proof.open?item('plantProofs','<b>'+proof.open+'</b> <span>'+(proof.open===1?'Unterlage offen':'Unterlagen offen')+'</span>'):''}
  ${proof.unsigned?item('plantProofs','<b>'+proof.unsigned+'</b> <span>'+(proof.unsigned===1?'Nachweis unsigniert':'Nachweise unsigniert')+'</span>'):''}
  ${!missing&&stock!=='pending'&&!proof.failed&&!proof.open&&!proof.unsigned?item('plantProofs','Vollständig','ok'):''}
 </div>`;
}
function orderRow(d,i){
 let amounts;
 try{
  const t=totals(d);
  amounts='CHF '+money(t.total)+'<small>CHF '+money(t.gross)+' inkl. MWST</small>';
 }catch{amounts='Betrag prüfen';}
 const p=deliveryProgress(d);
 return `<tr>
  <td><button class="document-open" data-open="${i}">${esc(d.number||'Ohne Nummer')}<small>${esc(d.project||'Ohne Projektbezeichnung')}</small></button>
   ${projects.label(d.id)?'<small class="project-line" translate="no">'+esc(projects.label(d.id))+'</small>':''}
   ${d.sourceOfferNumber?'<small>Offerte '+esc(d.sourceOfferNumber)+'</small>':''}</td>
  <td>${d.customer?esc(d.customer):'<span data-ui-text>Noch kein Kunde</span>'}<small>${esc(d.contact||'')}</small></td>
  <td><span class="document-status ${esc(d.status)}">${esc(d.draft?'Entwurf':orderStatuses[d.status]||d.status)}</span>
   <small>${esc(date(d.date))}</small></td>
  <td>${hints(d,i)}</td>
  <td><button type="button" data-jump="orderDeliveries" data-row="${i}" class="dispatch-quick">${progress(p)}
   ${p.unsigned?`<small class="dispatch-pending">${icon('pen')}${p.unsigned} <span>${p.unsigned===1?'Unterschrift offen':'Unterschriften offen'}</span></small>`:''}
   ${d.deliveryDate?`<small><span>Lieferung</span> ${esc(date(d.deliveryDate))}</small>`:''}</button></td>
  <td class="document-amount">${amounts}</td>
 </tr>`;
}
function deliveryChanged({note,revision}){
 const notes=selected.deliveryNotes||[];
 const deliveryNotes=notes.some(n=>n.id===note.id)?notes.map(n=>n.id===note.id?note:n):[...notes,note];
 const next={...selected,deliveryNotes,_revision:revision};
 state.orders=state.orders.map(row=>row.id===next.id?next:row);
 openDocument(next,opener);render();
}
function showDeliveries(d){
 const panel=$('orderDeliveries'),p=deliveryProgress(d);
 panel.hidden=!p.total;
 const canCreate=p.count<p.total&&can('orders',true)&&!account?.support&&d.status!=='cancelled';
 panel.innerHTML=`<div class="dispatch-bar"><h3>${icon('truck')}Lieferungen</h3>${progress(p)}
  ${canCreate?`<button type="button" data-create-delivery class="dispatch-primary">${icon('plus')}Lieferung erstellen</button>`:''}</div>
  ${(d.deliveryNotes||[]).map((n,i)=>`<button class="dispatch-link" type="button" data-note="${i}">
   ${icon('file')}<b translate="no">${esc(n.number)}</b><time>${esc(date(n.date))}</time>
   <span class="dispatch-names" translate="no">${esc(n.plants.map(p=>p.name).join(' · '))}</span>
   <span class="${n.signature?'dispatch-signed':needsSignature(n)?'dispatch-pending':''}">${receiptLabel(n)}</span></button>`).join('')}
  <div role="alert"></div>`;
 panel.onclick=async e=>{
  const button=e.target.closest('button');
  if(!button||busy)return;
  const id=d.deliveryNotes?.[button.dataset.note]?.id;
  if(!id&&$('orderState').value==='cancelled'){
   panel.querySelector('[role=alert]').textContent='Der Auftrag ist storniert.';
   return;
  }
  if((dirty||d.draft)&&can('orders',true)){
   if(!confirm('Auftragsangaben zuerst speichern und fortfahren?'))return;
   await run(saveOrder);
   if(dirty||selected.draft)return;
  }
  if(!dialog.open||selected?.id!==d.id)return;
  try{
   busy=true;dialog.inert=true;
   panel.querySelector('[role=alert]').textContent='';
   const {createDelivery,openDelivery}=await import('./deliveries.mjs').catch(()=>import('/order-modules/platform/deliveries.mjs'));
   if(id)await openDelivery(d.id,id,deliveryChanged,'',selected._revision);
   else if(canCreate&&selected.status!=='cancelled')await createDelivery(selected,deliveryChanged);
  }catch(err){panel.querySelector('[role=alert]').textContent=err.message;}
  finally{busy=false;dialog.inert=false;}
 };
}

function filtered(){const query=$('documentSearch').value.trim().toLocaleLowerCase(),from=$('dateFrom').value,to=$('dateTo').value,status=$('documentStatus').value;return state.orders.filter(d=>projects.matches(d.id)&&matchesProofs(d)&&matchesDelivery(d)&&(!query||[projects.label(d.id),d.number,d.customer,d.customerNumber,d.project,d.sourceOfferNumber,d.reference,...(d.deliveryNotes||[]).map(n=>n.number),...(d.plants||[]).flatMap(p=>[p.name,p.typeNumber])].join(' ').toLocaleLowerCase().includes(query))&&(!from||d.date>=from)&&(!to||d.date<=to)&&(!status||d.status===status));}
function render(){
 shown=filtered().sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(a.number).localeCompare(String(b.number),undefined,{numeric:true}));
 $('documentCount').textContent=shown.length;$('collectionTitle').textContent='Aufträge';
 const sum=shown.reduce((n,d)=>{try{return n+totals(d).total;}catch{return n;}},0);
 $('statTotal').textContent=state.orders.length;$('statOpen').textContent=state.orders.filter(d=>['open','progress'].includes(d.status)).length;
 $('statAmount').textContent='CHF '+money(sum);
 $('statAmountLabel').textContent='Nettowert · Auswahl';
 for(const id of ['exportSummary','exportDetails','exportJSON'])$(id).disabled=!loaded||!shown.length;
 $('documentList').setAttribute('aria-busy',String(!loaded));
 $('documentList').innerHTML=shown.length?`<div class="documents-table-wrap"><table class="documents-table"><thead><tr><th>NUMMER / PROJEKT</th><th>KUNDE</th><th>STATUS / DATUM</th><th>MATERIAL &amp; NACHWEISE</th><th>LIEFERUNG</th><th class="document-amount">NETTO / BRUTTO</th></tr></thead><tbody>${shown.map(orderRow).join('')}</tbody></table></div>`:`<div class="documents-empty"><h3>${state.orders.length?'Keine passenden Dokumente':'Hier erscheinen deine Aufträge.'}</h3><p>${state.orders.length?'Prüfe die Projektfilter, die Suche oder den Zeitraum.':'Öffne eine genehmigte Offerte und wähle «Auftrag erstellen».'}</p></div>`;
 for(const button of $('documentList').querySelectorAll('[data-jump]'))button.onclick=()=>{
  openDocument(shown[Number(button.dataset.row)],button,button.dataset.jump);
 };
 for(const button of document.querySelectorAll('[data-open]'))button.onclick=()=>openDocument(shown[Number(button.dataset.open)],button);
}
function jumpToSection(section,layout){
 if(!['receivedMaterials','orderStock','plantProofs','orderDeliveries'].includes(section))return;
 const target=$(section);
 if(!target||target.hidden)return;
 const head=dialog.querySelector('.document-dialog-head');
 function align(){
  const top=getComputedStyle(head).position==='sticky'?head.offsetHeight:0;
  const gap=Math.max(12,(dialog.clientHeight-top-target.offsetHeight)/2);
  dialog.scrollTop+=target.getBoundingClientRect().top-dialog.getBoundingClientRect().top-top-gap;
 }
 target.tabIndex=-1;
 target.focus({preventScroll:true});
 align();
 // Proofs and the PDF preview finish after the dialog opens. Reposition
 // only while the user is still at the requested section.
 const controller=new AbortController();
 for(const event of ['pointerdown','wheel','keydown','close']){
  dialog.addEventListener(event,()=>controller.abort(),{signal:controller.signal,passive:true});
 }
 Promise.allSettled(layout.map(async ready=>{
  await ready;
  if(!controller.signal.aborted&&dialog.open&&document.activeElement===target)align();
 })).then(()=>controller.abort());
}
async function load(quiet=false){
 $('refreshDocuments').disabled=true;message('');
 try{
  const [rows]=await Promise.all([api('/company/orders'),projects.load()]);
  if(quiet===true&&dialog.open)return false;
  state.orders=rows.map(r=>({...r.value,_revision:r.revision}));loaded=true;render();
  const params=new URLSearchParams(location.search),id=params.get('id');
  if(quiet!==true&&id&&!dialog.open){
   const d=state.orders.find(x=>x.id===id);
   if(d)openDocument(d,null,params.get('section'));
   else message('Dieser Auftrag ist nicht verfügbar.');
  }
 }
 catch(error){message(error.message);if(!loaded)$('documentList').textContent='Dokumente konnten nicht geladen werden. Bitte erneut versuchen.';}
 finally{$('refreshDocuments').disabled=false;}
}
async function showLinks(d){
 const panel=$('orderLinks'), list=$('orderLinksList');
 panel.hidden=!['planning','reports','offers','cad','heat'].some(area=>can(area));
 if(panel.hidden)return;
 const item=(path,id,title,detail)=>`<a href="/${path}.html?id=${encodeURIComponent(id)}"><span><b>${title}</b><small translate="no">${esc(detail)}</small></span></a>`;
 const offer=can('offers')&&d.sourceOfferId?item('offerten',d.sourceOfferId,'Offerte',d.sourceOfferNumber):'';
 const planning=can('planning')?`<a data-ui-text href="/planung.html?order=${encodeURIComponent(d.id)}"><span><b>Einsatzplanung</b><small>Team und Liefertermine</small></span></a>`:'';
 const create=(can('reports',true)?`<a data-ui-text class="order-new-report" href="/regierapport.html?order=${encodeURIComponent(d.id)}">+ Regierapport erstellen</a>`:'')+
  (can('cad',true)&&!account?.support&&d.status!=='cancelled'?`<a data-ui-text class="order-new-report" href="/cad.html?order=${encodeURIComponent(d.id)}">+ Schema &amp; Dispo erstellen</a>`:'');
 list.innerHTML=planning+offer+create;
 try{
  const links=await api('/company/orders/'+encodeURIComponent(d.id)+'/links',{timeoutMs:15000});
  if(selected!==d)return;
  const reports=(links.reports||[]).map(r=>item('regierapport',r.id,'Regierapport',r.number+' · '+date(r.date)));
  const projects=[
   ...(links.cad||[]).map(r=>item('cad',r.id,'Schema &amp; Dispo',r.title)),
   ...(links.heat||[]).map(r=>item('waermeberechnung',r.id,'Wärmeberechnung',r.title))
  ];
  const hint=links.cad||links.heat?'<p data-ui-text>Hier erscheinen die verknüpften Planungsprojekte.</p>':'';
  list.innerHTML='<div class="order-links-list" data-ui-text>'+planning+offer+projects.join('')+reports.join('')+'</div>'+hint+create;
  panel.hidden=!list.textContent.trim();
 }catch{
  if(selected===d)list.innerHTML=planning+offer+'<p role="status">Verknüpfungen konnten nicht geladen werden.</p>'+create;
 }
}
// A failed download of a PDF or draft helper must not block the orders list.
async function previewOrder(d){
 const preview=$('documentPreview');
 preview.textContent='Vorschau wird erstellt …';
 try{
  const {offerHTML}=await import('../offerten/offer-document.mjs?v=20261223');
  if(selected===d)preview.innerHTML=offerHTML(d,d.outputMode||'plant',false,d.companyProfile,projects.get(d.id)?.name);
 }catch(error){
  if(selected===d)preview.textContent='Vorschau nicht verfügbar: '+error.message;
 }
}
let orderConflict=false;
async function showProofs(d){
 const root=$('plantProofs');
 root.hidden=!d.plants?.length;
 if(root.hidden)return;
 root.onclick=null;
 root.textContent='Nachweise werden geladen …';
 let mountProofs;
 try{
  ({mountProofs}=await import('./plant-proofs.mjs').catch(()=>import('/order-modules/platform/plant-proofs.mjs')));
 }catch{
  if(selected===d)root.textContent='Nachweise konnten nicht geladen werden. Bitte die Seite neu laden.';
  return;
 }
 if(selected!==d)return;
 mountProofs(root,d,next=>{
  selected=next;
  state.orders=state.orders.map(row=>row.id===next.id?next:row);
  // A simultaneous update to commercial fields must never be overwritten
  // by stale form controls just because an independent proof was saved.
  const changed=['status','reference','deliveryDate','internalNotes','materialReceipts'].some(key=>JSON.stringify(d[key])!==JSON.stringify(next[key]));
  if(changed&&!dirty){openDocument(next,opener);render();return;}
  if(changed){
   orderConflict=true;
   feedback('Der Auftrag wurde inzwischen geändert. Bitte neu laden.',true);
  }
  showProofs(next);showDeliveries(next);render();
 });
}
function openDocument(d,button,section){
 const files=$('projectFiles');
 files.hidden=!serverMode||!d.id||!!account?.support;
 files.onclick=async()=>{
  try{const {openFiles}=await import('./filing-files.mjs').catch(()=>import('/order-modules/platform/filing-files.mjs'));if(dialog.open&&selected?.id===d.id)await openFiles('orders',d.id);}
  catch(e){feedback('Projektdateien konnten nicht geöffnet werden. '+e.message,true);}
 };
 rememberDocument('orders',d.id);
 changeNotice($('projectOwner'),'orders',d.id);
 selected=d;dirty=false;orderConflict=false;opener=button||document.activeElement;$('documentTitle').textContent='Auftrag '+(d.number||'');$('documentError').textContent='';
 projects.edit(d.id);
 const links=showLinks(d),proofs=showProofs(d);
 showDeliveries(d);
 const editable=can('orders',true);
 if(d.draft)$('documentTitle').textContent+=' · '+uiText('Entwurf');
 if(editable&&!$('trashOrder')){
  const remove=document.createElement('button');remove.type='button';remove.id='trashOrder';remove.className='sb-trash-action';remove.textContent='Löschen';
  $('saveOrder').after(remove);
  remove.onclick=async()=>{
   if(busy||!selected)return;
   if(!await confirmTrash([selected.number,selected.project].filter(Boolean).join(' · ')))return;
   await run(async()=>{
    await api('/company/recycle/orders',{method:'DELETE',body:{id:selected.id,revision:selected._revision}});
    dirty=false;dialog.close();selected=null;
    history.replaceState(null,'',location.pathname);
    await load(true);
   });
  };
 }
 $('receivedMaterials').hidden=!d.customerMaterials?.length;
 $('receivedMaterials').innerHTML=d.customerMaterials?.length?'<h3>Angeliefertes Material</h3><p><span class="stock-status '+materialStatus(d)+'">'+materialLabel(d)+'</span></p>'+d.customerMaterials.map((r,i)=>'<div class="inventory-receipt"><strong>'+esc(r.name)+'</strong><small>'+esc(r.article)+' · Erwartet: '+r.qty+' '+esc(r.unit)+(r.notes?' · '+esc(r.notes):'')+'</small><label>Erhalten ('+esc(r.unit)+')<input type="number" min="0" max="'+r.qty+'" step="any" data-received="'+i+'" value="'+(d.materialReceipts?.[r.id]?.qty||0)+'"></label>'+(editable?'<button type="button" data-complete="'+i+'">Vollständig erhalten</button>':'')+(d.materialReceipts?.[r.id]?'<small>Zuletzt erfasst: '+esc(d.materialReceipts[r.id].by)+' · '+esc(new Date(d.materialReceipts[r.id].at).toLocaleString('de-CH'))+'</small>':'')+'</div>').join(''):'';
 for(const b of $('receivedMaterials').querySelectorAll('[data-complete]'))b.onclick=()=>{const i=Number(b.dataset.complete);$('receivedMaterials').querySelector('[data-received="'+i+'"]').value=d.customerMaterials[i].qty;dirty=true;};
 $('orderStock').hidden=!d.inventory?.lines?.length;
 $('orderStock').innerHTML=d.inventory?.lines?.length?'<h3>Lagerauszug</h3>'+inventoryLines(d.inventory.lines):'';

 $('orderState').innerHTML=Object.entries(orderStatuses).map(([v,l])=>`<option value="${v}">${l}</option>`).join('');$('orderState').value=d.status;for(const [id,key] of [['deliveryDate','deliveryDate'],['customerReference','reference'],['orderNotes','internalNotes']])$(id).value=d[key]||'';for(const el of $('orderForm').querySelectorAll('input,select,textarea'))el.disabled=!editable;$('saveOrder').hidden=!editable;
 $('documentNotes').textContent='Die bestätigten Positionen, Preise und Firmendaten wurden bei der Auftragserstellung übernommen. Die Auftragsbestätigung ist keine Rechnung.';
 let notice=$('deliveryConflict');
 if(!notice){
  notice=document.createElement('p');notice.id='deliveryConflict';notice.setAttribute('role','status');
  notice.className='proof-state pending';notice.dataset.uiText='';
  notice.textContent='Fixes Lieferdatum und Lieferfrist nach Vereinbarung. Bitte vor der Ausgabe mit der genehmigten Offerte abgleichen.';
  $('orderForm').after(notice);
 }
 const check=()=>{notice.hidden=!deliveryConflict(d,$('deliveryDate').value);};
 $('deliveryDate').oninput=check;check();
 const preview=previewOrder(d);
 if(!dialog.open)dialog.showModal();
 if(section)jumpToSection(section,[links,proofs,preview]);
}
function feedback(text,failed=false){
 const status=$('documentError');
 status.toggleAttribute('data-info',!failed);
 status.textContent=text;
}
function close(){if(busy){feedback('Bitte warten, bis die laufende Aktion abgeschlossen ist.');return;}if(dirty&&!confirm('Ungespeicherte Auftragsangaben verwerfen?'))return;dialog.close();selected=null;dirty=false;opener?.focus();if(location.search)history.replaceState(null,'',location.pathname);}
$('closeDocument').onclick=close;dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
$('orderForm').oninput=()=>{dirty=true;};
window.addEventListener('beforeunload',e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}});
async function saveOrder(){
 if(orderConflict)throw Error('Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
 if(!selected||!can('orders',true))return false;
 const result=await api('/company/orders/'+encodeURIComponent(selected.id),{method:'PATCH',body:{revision:selected._revision,value:{status:$('orderState').value,deliveryDate:$('deliveryDate').value,reference:$('customerReference').value,internalNotes:$('orderNotes').value,received:Object.fromEntries([...$('receivedMaterials').querySelectorAll('[data-received]')].map(input=>[selected.customerMaterials[Number(input.dataset.received)].id,Number(input.value)]))}}});
 const next={...result.value,_revision:result.revision};state.orders=state.orders.map(d=>d.id===next.id?next:d);openDocument(next,opener);render();return true;
}
async function run(action){
 if(busy)return;
 busy=true;dialog.inert=true;
 try{await action();}
 catch(error){feedback(error.message,true);}
 finally{busy=false;dialog.inert=false;}
}
$('orderForm').onsubmit=e=>{e.preventDefault();run(async()=>{await saveOrder();feedback('Auftragsangaben gespeichert.');});};
$('draftActions').hidden=!mayMail('orders');
function outputDocument(action){
 return run(async()=>{
  if(dirty&&!await saveOrder())return;
  const d=structuredClone(selected);
  feedback('PDF wird erstellt …');
  const {documentAction}=await import('../offerten/document-mail.mjs?v=20261223-2');
  feedback(await documentAction(d,d.outputMode||'plant',action));
 });
}
$('exportPdf').onclick=()=>outputDocument('pdf');
$('draftDocument').onclick=()=>outputDocument('draft');
$('editDraft').onclick=()=>outputDocument('edit');
$('exportDocument').onclick=()=>run(async()=>{if(dirty&&!await saveOrder())return;download((selected.number||'Dokument')+'.json',JSON.stringify({format:'schaltbase-dokument',version:1,company:state.company,document:selected},null,2),'application/json');});
function exportSelection(type){try{if(!loaded)throw Error('Dokumente zuerst laden.');if(type==='json'){const data=shown.map(({_revision,...d})=>d);download('SchaltBase-orders.json',JSON.stringify({format:'schaltbase-abrechnungsunterlagen',version:1,exportedAt:new Date().toISOString(),company:state.company,kind:'orders',documents:data},null,2),'application/json');}else download('SchaltBase-orders-'+type+'.csv',type==='positionen'?positionsCSV(shown):summaryCSV(shown),'text/csv;charset=utf-8');message('Export erstellt: '+shown.length+' Dokumente aus der aktuellen Auswahl.');}catch(error){message('Export fehlgeschlagen: '+error.message);}}
$('exportSummary').onclick=()=>exportSelection('uebersicht');$('exportDetails').onclick=()=>exportSelection('positionen');$('exportJSON').onclick=()=>exportSelection('json');
for(const id of ['documentSearch','dateFrom','dateTo','documentStatus','proofFilter','deliveryFilter'])$(id).addEventListener('input',render);
$('refreshDocuments').onclick=load;
if(!serverMode){message('Dieses Werkzeug benötigt den Firmenzugang auf SchaltBase.');$('documentList').textContent='Bitte auf schaltbase.ch anmelden.';}
else{$('documentStatus').innerHTML='<option value="">Alle Status</option>'+Object.entries(orderStatuses).map(([v,l])=>`<option value="${v}">${l}</option>`).join('');render();await load();}

mountRecycle($('refreshDocuments'),'orders',()=>load(true));
watchList('orders',()=>loaded&&!dialog.open&&!busy&&!$('refreshDocuments').disabled,()=>load(true));
