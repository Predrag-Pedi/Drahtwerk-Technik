import {bindFiles} from '../platform/filing-files.mjs';
import {compose,mayMail} from '../offerten/document-mail.mjs';
import {mailFields} from '../offerten/mail-data.mjs';
import {mountRecycle,confirmTrash,watchList} from '../platform/recycle.mjs';
import {changeNotice} from '../platform/change-notice.mjs';
import {pickLeader} from '../platform/project-leader-picker.mjs';
import {confirmMessage as confirm} from '../ui/locale-text.mjs';
import {attachCustomerPicker,fillCustomerFields} from '../platform/customer-picker.mjs';
import {orderStatuses} from '../platform/document-model.mjs';
import {rememberDocument,api,account,serverMode,can,listRecords,readRecord,writeRecord,deleteRecord,companyProfile} from '../platform/client.mjs';
import {swissDay} from '../platform/model.mjs';
import {validateReport,reportIsSigned,reportTotals} from './model.mjs';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={draft:'Entwurf',signed:'Unterschrieben',invoiced:'Abgerechnet'},fmt=n=>new Intl.NumberFormat('de-CH',{maximumFractionDigits:2}).format(n),day=d=>d.split('-').reverse().join('.');
let records=[],current=null,id=null,dirty=false,busy=false,signaturePad=null;
const writable=()=>can('reports',true),editable=()=>writable()&&!reportIsSigned(current);
const message=(s,error=false)=>{for(const key of ['reportStatus','reportEditorStatus']){$(key).textContent=s;$(key).classList.toggle('error',error);}};
const newReport=()=>({version:1,status:'draft',number:'',date:swissDay(),customer:'',customerAddress:'',contact:'',location:'',project:'',employee:account?.user.name||'',km:0,travelHours:0,expenses:0,completed:true,notes:'',work:[{date:swissDay(),employee:account?.user.name||'',activity:'',hours:0}],materials:[]});
let orders=[],ordersUnavailable=false,employeeApproval=null;
const outputPath='/company/document-mail/report';
async function loadOrders(){
 if(!can('orders')||!writable())return;
 try{
  orders=await api('/company/orders/choices',{timeoutMs:10000});
  ordersUnavailable=false;
 }catch{
  orders=[];ordersUnavailable=true;
 }
}
function orderField(r){
 const link=r.orderId&&can('orders')?`<a data-ui-text class="report-order-link" href="/auftraege.html?id=${encodeURIComponent(r.orderId)}"><span>Auftrag öffnen</span> · <b translate="no">${esc(r.orderNumber)}</b></a>`:'';
 if(!editable()||!can('orders')||ordersUnavailable){
  const status=ordersUnavailable&&editable()?'<small role="status">Aufträge konnten nicht geladen werden.</small>':'';
  return link||r.orderNumber||status?`<div class="wide">${link||esc(r.orderNumber)}${status}</div>`:'';
 }
 return `<div class="wide report-order-choice">
  <label>Auftragsnummer (optional)
   <select name="orderId">
    <option value="">Ohne Auftrag</option>
    ${orders.map(o=>`<option value="${esc(o.id)}" ${o.id===r.orderId?'selected':''} translate="no">${esc([o.number,o.customer,o.project,orderStatuses[o.status]].filter(Boolean).join(' · '))}</option>`).join('')}
    ${r.orderId&&!orders.some(o=>o.id===r.orderId)?`<option value="${esc(r.orderId)}" selected translate="no">${esc(r.orderNumber)}</option>`:''}
   </select>
  </label>${link}
 </div>`;
}
const orderFields=['customer','customerAddress','customerNumber','customerEmail','customerPhone','contact','location','project'];
function withOrder(report,order){
 const next={...report,orderId:order?.id||'',orderNumber:order?.number||''};
 if(order)for(const key of orderFields)next[key]=order[key]||'';
 return next;
}
function changeOrder(event){
 const order=orders.find(o=>o.id===event.target.value), draft=collect();
 if(order&&orderFields.some(k=>draft[k]&&draft[k]!==order[k])&&
    !confirm('Kunden- und Projektdaten durch die Angaben aus diesem Auftrag ersetzen?')){
  event.target.value=draft.orderId||'';return;
 }
 current=withOrder(draft,order);
 dirty=true;form();message('Ungespeicherte Änderungen');
 $('reportForm').elements.orderId.focus();
}
const field=(name,label,value='',type='text',wide=false)=>`<label class="${wide?'wide':''}">${label}<input name="${name}" type="${type}" value="${esc(value)}" ${type==='number'?'min="0" step="0.01"':''} ${type==='text'?'maxlength="600"':''}></label>`;
const textField=(name,label,value,max=5000)=>`<label class="wide">${label}<textarea name="${name}" rows="2" maxlength="${max}">${esc(value)}</textarea></label>`;
function list(){
 const q=$('reportSearch').value.trim().toLocaleLowerCase(),filter=$('reportFilter').value;
 const rows=records.filter(x=>(!filter||x.value.status===filter)&&[x.value.number,x.value.orderNumber,x.value.customer,x.value.contact,x.value.location,x.value.project,x.value.employee].join(' ').toLocaleLowerCase().includes(q)).sort((a,b)=>b.value.date.localeCompare(a.value.date)||a.value.number.localeCompare(b.value.number));
 $('reportTotalCount').textContent=records.length;
 for(const [key,status] of [['Draft','draft'],['Signed','signed'],['Invoiced','invoiced']])$('report'+key+'Count').textContent=records.filter(x=>x.value.status===status).length;
 $('reportCount').textContent=rows.length===records.length?String(records.length):`${rows.length} von ${records.length}`;
 $('reportEmpty').hidden=records.length>0;
 $('reportList').innerHTML=rows.length?`<table class="report-table"><caption class="sr-only">Gespeicherte Regierapporte mit Kunde, Einsatzort, Datum, Aufwand und Status</caption><thead><tr><th scope="col">Rapport / Auftrag</th><th scope="col">Kunde / Einsatzort</th><th scope="col">Datum</th><th scope="col">Aufwand</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Rapport öffnen</span></th></tr></thead><tbody>${rows.map(x=>{const r=x.value,t=reportTotals(r);return `<tr><th scope="row" class="report-identity"><span class="report-number">${esc(r.number||'Ohne Nummer')}</span>${r.orderNumber?`<strong translate="no">${esc(r.orderNumber)}</strong>`:''}<span translate="no">${esc(r.project||'')}</span><small>${esc(r.employee||'Mitarbeiter noch offen')}</small></th><td class="report-customer" data-label="Kunde / Einsatzort"><strong>${esc(r.customer||'Kunde noch offen')}</strong><span>${esc(r.location||'Einsatzort noch offen')}</span>${r.contact?`<small>${esc(r.contact)}</small>`:''}</td><td class="report-date" data-label="Datum"><time datetime="${esc(r.date)}">${day(r.date)}</time></td><td class="report-effort" data-label="Aufwand"><strong>${fmt(t.hours)} h Arbeit</strong><span>${fmt(t.km)} km · ${fmt(t.travelHours)} h Fahrt</span><small>${r.materials.length} ${r.materials.length===1?'Materialposition':'Materialpositionen'}</small></td><td class="report-state-cell" data-label="Status"><span class="report-badge ${esc(r.status)}">${labels[r.status]}</span></td><td class="report-open-cell"><button type="button" data-open="${esc(x.id)}" aria-label="Rapport ${esc(r.number||'ohne Nummer')} öffnen">Öffnen</button></td></tr>`;}).join('')}</tbody></table>`:records.length?'<div class="report-list-empty"><h3>Keine passenden Rapporte</h3><p>Versuche einen anderen Suchbegriff oder zeige wieder alle Status an.</p><button type="button" id="resetReportFilters" class="secondary">Filter zurücksetzen</button></div>':'';
 $('resetReportFilters')?.addEventListener('click',()=>{$('reportSearch').value='';$('reportFilter').value='';list();$('reportSearch').focus();});
}
function collect(){
 if(!current||!editable())return current;
 const f=new FormData($('reportForm')),r={...current};
 for(const k of ['number','date','customer','customerAddress','contact','customerNumber','customerEmail','customerPhone','location','project','employee','notes'])r[k]=String(f.get(k)||'');
 for(const k of ['km','travelHours','expenses'])r[k]=Number(f.get(k));r.completed=f.get('completed')==='true';
 r.work=current.work.map((_,i)=>({date:String(f.get(`w${i}_date`)),employee:String(f.get(`w${i}_employee`)),activity:String(f.get(`w${i}_activity`)),hours:Number(f.get(`w${i}_hours`))}));
 r.materials=current.materials.map((_,i)=>({article:String(f.get(`m${i}_article`)),description:String(f.get(`m${i}_description`)),quantity:Number(f.get(`m${i}_quantity`)),unit:String(f.get(`m${i}_unit`))}));return r;
}
function totals(){const r=collect(),t=reportTotals(r);$('reportTotals').innerHTML=`<span><strong>${fmt(t.hours)} h</strong> Arbeit</span><span><strong>${fmt(t.km)} km</strong> Anfahrt</span><span><strong>${fmt(t.travelHours)} h</strong> Fahrzeit</span><span><strong>CHF ${fmt(t.expenses)}</strong> Spesen</span>`;}
function form(){
 bindFiles($('projectFiles'),'reports',id);
 if(!current){if($('reportEditor').open)$('reportEditor').close();return;}
 const r=current,locked=!editable();$('reportTitle').textContent=r.number||'Neuer Rapport';$('reportState').textContent=labels[r.status];$('reportState').className='report-badge '+r.status;
 $('reportForm').innerHTML=`<fieldset ${locked?'disabled':''}><section class="report-section"><div class="report-section-title"><span>01</span><div><h2>Auftrag & Kunde</h2><p>Wer hat die Arbeiten beauftragt und wo wurden sie ausgeführt?</p></div></div><div class="report-fields">${field('number','Rapportnummer',r.number)}${field('date','Rapportdatum',r.date,'date')}${orderField(r)}${field('customer','Kunde / Firma',r.customer)}${field('contact','Kontaktperson',r.contact)}${field('customerNumber','Kundennummer',r.customerNumber)}${field('customerEmail','E-Mail Kunde',r.customerEmail)}${field('customerPhone','Telefon Kunde',r.customerPhone)}${textField('customerAddress','Kundenadresse',r.customerAddress,600)}${field('location','Einsatzort / Objektadresse',r.location,'text',true)}${field('project','Projekt',r.project)}${field('employee','Verantwortlicher Mitarbeiter',r.employee)}</div></section>
 <section class="report-section"><div class="report-section-title"><span>02</span><div><h2>Ausgeführte Tätigkeiten</h2><p>Beschreibe die Arbeit pro Mitarbeiter und Datum.</p></div></div><div class="report-rows">${r.work.map((x,i)=>`<div class="report-work-row"><div class="report-row-head"><strong>Arbeit ${i+1}</strong><button type="button" class="text-button" data-remove-work="${i}" aria-label="Arbeit ${i+1} entfernen">Entfernen</button></div><div class="report-fields three">${field(`w${i}_date`,'Datum',x.date,'date')}${field(`w${i}_employee`,'Mitarbeiter',x.employee)}${field(`w${i}_hours`,'Arbeitszeit (h)',x.hours,'number')}${textField(`w${i}_activity`,'Ausgeführte Tätigkeit',x.activity,4000)}</div></div>`).join('')}</div><button type="button" id="addWork" class="secondary">Tätigkeit hinzufügen</button></section>
 <section class="report-section"><div class="report-section-title"><span>03</span><div><h2>Verwendetes Material</h2><p>Alle verbauten Artikel mit Menge und Einheit erfassen.</p></div></div>${r.materials.length?'':'<p class="report-help">Noch kein Material eingetragen.</p>'}<div class="report-rows">${r.materials.map((x,i)=>`<div class="report-material-row"><div class="report-row-head"><strong>Material ${i+1}</strong><button type="button" class="text-button" data-remove-material="${i}" aria-label="Material ${i+1} entfernen">Entfernen</button></div><div class="report-fields material">${field(`m${i}_description`,'Materialbezeichnung',x.description)}${field(`m${i}_article`,'Artikelnummer (optional)',x.article)}${field(`m${i}_quantity`,'Menge',x.quantity,'number')}${field(`m${i}_unit`,'Einheit',x.unit)}</div></div>`).join('')}</div><button type="button" id="addMaterial" class="secondary">Material hinzufügen</button></section>
 <section class="report-section"><div class="report-section-title"><span>04</span><div><h2>Anfahrt & Abschluss</h2><p>Fahrt und Spesen separat für die spätere Abrechnung festhalten.</p></div></div><div class="report-fields three">${field('km','Gefahrene Kilometer gesamt',r.km,'number')}${field('travelHours','Fahrzeit (h)',r.travelHours,'number')}${field('expenses','Spesen (CHF)',r.expenses,'number')}<label class="wide">Stand der Arbeiten<select name="completed"><option value="true" ${r.completed?'selected':''}>Arbeiten abgeschlossen</option><option value="false" ${!r.completed?'selected':''}>Weitere Arbeiten offen</option></select></label>${textField('notes','Bemerkungen / ausstehende Arbeiten',r.notes)}</div></section></fieldset>`;
 $('reportForm').elements.number.readOnly=Boolean(r.numberAssigned);
 if(r.allocation)$('reportForm').elements.number.placeholder='Beim Speichern vergeben';
 $('reportForm').elements.orderId?.addEventListener('change',changeOrder);
 attachCustomerPicker({customer:$('reportForm').querySelector('[name=customer]'),contact:$('reportForm').querySelector('[name=contact]'),apply:s=>fillCustomerFields($('reportForm'),{customer:'[name=customer]',number:'[name=customerNumber]',contact:'[name=contact]',address:'[name=customerAddress]',email:'[name=customerEmail]',phone:'[name=customerPhone]'},s)});
 $('reportConfirmation').innerHTML=r.signature?`<div class="signed-confirmation"><span class="report-check" aria-hidden="true">✓</span><div><h2>Vom Kunden bestätigt</h2><p>${esc(r.signature.name)} · ${esc(r.signature.place)} · ${esc(new Date(r.signature.signedAt).toLocaleString('de-CH',{timeZone:'Europe/Zurich'}))}</p>${signatureSvg(r.signature.paths,r.signature.aspectRatio)}<small>Erfasst von ${esc(r.signature.recordedBy)}. Der unterschriebene Datenstand bleibt erhalten.</small></div></div>`:'<div class="confirmation-hint"><strong>Alles erfasst?</strong><p>Der Kunde kann den Rapport direkt auf dem Bildschirm mit Finger, Stift oder Maus unterschreiben.</p></div>';
 for(const k of ['saveReport','signReport'])$(k).hidden=locked;
 $('copyReport').hidden=!writable();$('deleteReport').hidden=locked||!records.some(x=>x.id===id);$('invoiceReport').hidden=!writable()||!reportIsSigned(r);$('invoiceReport').textContent=r.status==='invoiced'?'Als noch nicht abgerechnet markieren':'Als abgerechnet markieren';
 $('reportReadOnly').hidden=writable();totals();
}
function signatureSvg(paths,aspectRatio=700/220){const height=700/aspectRatio;return `<svg class="signature-image" viewBox="0 0 700 ${height}" role="img" aria-label="Kundenunterschrift"><g fill="none" stroke="#122b40" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${paths.map(p=>`<path d="${p.map((q,i)=>(i?'L':'M')+(q[0]*700).toFixed(2)+' '+(q[1]*height).toFixed(2)).join(' ')}"/>`).join('')}</g></svg>`;}
function leave(){return !dirty||confirm('Ungespeicherte Änderungen verwerfen?');}
function showEditor(){changeNotice($('reportReadOnly'),'reports',id);if(!$('reportEditor').open)$('reportEditor').showModal();$('reportEditor').scrollTop=0;}
function closeEditor(){if(busy||!leave())return;$('reportPrint').replaceChildren();const previous=id;current=null;id=null;dirty=false;$('reportEditor').close();message('');const opener=[...document.querySelectorAll('[data-open]')].find(b=>b.dataset.open===previous);(opener||$('newReport')).focus();}
async function open(idToOpen){if(busy||!leave())return;try{await run(async()=>{const r=await readRecord('reports',idToOpen);if(!r)throw Error('Dieser Rapport wurde inzwischen entfernt.');current=r;id=idToOpen;dirty=false;form();rememberDocument('reports',id);message('');});showEditor();}catch{}}
async function fresh(order,source){
 if(busy||!writable()||!leave())return;
 try{
  await run(async()=>{
   const newId=crypto.randomUUID(),result=await pickLeader('report');
   if(!result)return;
   const base=newReport();
   if(source){
    current={...source,number:base.number,date:base.date,status:'draft'};
    delete current.employeeApproval;delete current.signature;delete current.company;delete current.numberAssigned;
    if(!can('orders')){delete current.orderId;delete current.orderNumber;}
   }else current=order?withOrder(base,order):base;
   delete current.allocation;
   current.number='';current.numberAssigned=true;current.allocation={...result,autoReport:true};
   id=newId;dirty=true;
   form();showEditor();
   await save(validateReport(current));
   if(order)history.replaceState(null,'',location.pathname+'?id='+encodeURIComponent(id));
   message(source?'Neue Kopie erstellt. Änderungen benötigen eine neue Kundenunterschrift.':'Entwurf im Betrieb gespeichert.');
  });
 }catch{/* run already displays the error */}
}
async function run(action){if(busy)return;busy=true;document.body.classList.add('report-busy');$('reportEditor').inert=true;$('signatureForm').inert=true;try{await action();}catch(e){message(e.message,true);throw e;}finally{busy=false;$('reportEditor').inert=false;$('signatureForm').inert=false;document.body.classList.remove('report-busy');}}
async function save(value){
 await writeRecord('reports',id,value,current.allocation);current=await readRecord('reports',id);rememberDocument('reports',id);dirty=false;records=await listRecords('reports');form();list();message('Rapport im Betrieb gespeichert.');
}
$('newReport').onclick=$('newReportEmpty').onclick=()=>fresh();
$('closeReport').onclick=closeEditor;
$('reportEditor').addEventListener('cancel',e=>{e.preventDefault();closeEditor();});
$('reportList').onclick=e=>{const b=e.target.closest('[data-open]');if(b)open(b.dataset.open);};
$('reportSearch').oninput=list;$('reportFilter').onchange=list;
$('reportForm').addEventListener('submit',e=>e.preventDefault());
$('reportForm').addEventListener('input',e=>{if(e.target.name==='orderId')return;dirty=true;totals();message('Ungespeicherte Änderungen');});
$('reportForm').addEventListener('click',e=>{if(busy||!editable())return;const b=e.target.closest('button');if(!b)return;current=collect();if(b.id==='addWork')current.work.push({date:current.date,employee:current.employee,activity:'',hours:0});else if(b.id==='addMaterial')current.materials.push({article:'',description:'',quantity:1,unit:'Stk.'});else if(b.dataset.removeWork!==undefined)current.work.splice(Number(b.dataset.removeWork),1);else if(b.dataset.removeMaterial!==undefined)current.materials.splice(Number(b.dataset.removeMaterial),1);else return;dirty=true;form();});
$('saveReport').onclick=()=>run(async()=>{await save(validateReport(collect()));}).catch(()=>{});
$('copyReport').onclick=()=>fresh(null,structuredClone(collect()));
$('deleteReport').onclick=async()=>{if(!editable()||!await confirmTrash([current.number,current.project].filter(Boolean).join(' · ')))return;run(async()=>{await deleteRecord('reports',id);current=null;id=null;dirty=false;records=await listRecords('reports');form();list();message('Entwurf entfernt.');}).catch(()=>{});};
$('invoiceReport').onclick=()=>run(()=>save({...current,status:current.status==='invoiced'?'signed':'invoiced'})).catch(()=>{});
$('reloadReports').onclick=()=>{if(!leave())return;run(async()=>{await loadOrders();records=await listRecords('reports');if(id)current=await readRecord('reports',id);dirty=false;form();list();message('Aktueller Stand geladen.');}).catch(()=>{});};
// Normalised vector strokes survive resizing and remain crisp in the PDF/print output.
function makeSignature(canvas){let paths=[],active=null,pointer=null;const ctx=canvas.getContext('2d');
 function draw(){const box=canvas.getBoundingClientRect(),ratio=devicePixelRatio||1;canvas.width=Math.round(box.width*ratio);canvas.height=Math.round(box.height*ratio);ctx.setTransform(ratio,0,0,ratio,0,0);ctx.lineWidth=2.4;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#122b40';for(const path of paths){ctx.beginPath();path.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](p[0]*box.width,p[1]*box.height));ctx.stroke();}}
 const point=e=>{const b=canvas.getBoundingClientRect();return [Math.min(1,Math.max(0,(e.clientX-b.left)/b.width)),Math.min(1,Math.max(0,(e.clientY-b.top)/b.height))];};
 canvas.onpointerdown=e=>{if(pointer!==null||busy||e.button!==0)return;e.preventDefault();pointer=e.pointerId;active=[point(e)];paths.push(active);canvas.setPointerCapture(pointer);draw();};
 canvas.onpointermove=e=>{if(e.pointerId!==pointer||!active)return;e.preventDefault();if(paths.reduce((n,p)=>n+p.length,0)<15000){active.push(point(e));draw();}};
 const end=e=>{if(e.pointerId===pointer){active=null;pointer=null;}};canvas.onpointerup=end;canvas.onpointercancel=end;canvas.onlostpointercapture=end;
 const observer=new ResizeObserver(draw);observer.observe(canvas);draw();return {get paths(){return structuredClone(paths);},get aspectRatio(){const b=canvas.getBoundingClientRect();return b.width/b.height;},clear(){paths=[];draw();},undo(){paths.pop();draw();},dispose(){observer.disconnect();canvas.onpointerdown=canvas.onpointermove=canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=null;}};
}
$('signReport').onclick=async()=>{if(busy||!editable())return;try{
 if(current.allocation){
  const draft=validateReport(collect());
  validateReport({...draft,number:'Vorschau',status:'signed',signature:{name:'Prüfung',place:'Prüfung',paths:[[[0,0],[.1,.1],[.2,.2]]]}});
  await run(()=>save(draft));
 }
 current={...validateReport(collect()),numberAssigned:current.numberAssigned};validateReport({...current,status:'signed',signature:{name:'Prüfung',place:'Prüfung',paths:[[[0,0],[.1,.1],[.2,.2]]]}});$('signName').value=current.contact;$('signPlace').value=current.location;$('signError').textContent='';employeeApproval=null;
 $('reportConsent').hidden=true;$('includeEmployee').checked=false;
 if(companyProfile().documentLayout?.reportSignature&&mayMail('reports')){
  await run(async()=>{employeeApproval=(await api(outputPath,{method:'POST',body:{approvalOnly:true}})).approval;});
  if(employeeApproval){
   $('reportConsent').hidden=false;
   $('reportConsent').querySelector('span').textContent=employeeApproval.stamp?
    'Mit meiner Unterschrift und dem Firmenstempel bestätigen':'Mit meiner Unterschrift bestätigen';
  }
 }
 $('signSummary').textContent=`${current.number} · ${current.orderNumber?current.orderNumber+' · ':''}${current.customer} · ${fmt(reportTotals(current).hours)} Arbeitsstunden · ${fmt(current.km)} km · ${current.materials.length} Materialpositionen`;$('signatureDialog').showModal();signaturePad=makeSignature($('signatureCanvas'));}catch(e){message(e.message,true);}};
$('clearSignature').onclick=()=>signaturePad?.clear();$('undoSignature').onclick=()=>signaturePad?.undo();$('cancelSignature').onclick=()=>{if(!busy)$('signatureDialog').close();};
$('signatureDialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();});$('signatureDialog').addEventListener('close',()=>{signaturePad?.dispose();signaturePad=null;});
$('signatureForm').onsubmit=async e=>{e.preventDefault();try{await run(async()=>{const r={...current,status:'signed',signature:{name:$('signName').value,place:$('signPlace').value,paths:signaturePad.paths,aspectRatio:signaturePad.aspectRatio}};validateReport(r);if($('includeEmployee').checked&&employeeApproval)r.employeeApproval=employeeApproval;await save(r);$('signatureDialog').close();message('Kundenunterschrift und Rapport gespeichert.');});}catch(error){$('signError').textContent=error.message;}};
function printView(){
 if($('reportPrint').querySelector('.report-sheet'))return;
 const r=collect(),p=r.company||companyProfile(),t=reportTotals(r),address=[p.name,p.street,[p.postcode,p.city].filter(Boolean).join(' '),p.email,p.phone].filter(Boolean);
 const rows=(headers,lines)=>`<table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${lines.map(row=>`<tr>${row.map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
 $('reportPrint').innerHTML=`<header>${p.logo?`<img alt="Firmenlogo" src="${esc(p.logo)}">`:''}<div>${address.map(x=>`<div>${esc(x)}</div>`).join('')}</div><div><h1>Regierapport</h1><strong>${esc(r.number)}</strong><p>${day(r.date)} · ${labels[r.status]}</p></div></header><section class="print-pair"><div><h2>Kunde</h2><strong>${esc(r.customer)}</strong><p>${esc(r.customerAddress)}</p><p>${esc(r.contact)}</p></div><div><h2>Einsatz</h2><p>${esc(r.location)}</p>${r.orderNumber?`<p>Auftragsnummer: ${esc(r.orderNumber)}</p>`:''}<p>${r.orderNumber?'Projekt':'Auftrag'}: ${esc(r.project||'–')}</p><p>Verantwortlich: ${esc(r.employee||'–')}</p></div></section><h2>Ausgeführte Tätigkeiten</h2>${rows(['Datum','Mitarbeiter','Tätigkeit','Stunden'],r.work.map(x=>[day(x.date),x.employee,x.activity,fmt(x.hours)]))}<h2>Verwendetes Material</h2>${r.materials.length?rows(['Artikel','Material','Menge','Einheit'],r.materials.map(x=>[x.article,x.description,fmt(x.quantity),x.unit])):'<p>Kein Material erfasst.</p>'}<section class="print-totals"><p>Arbeitszeit: <strong>${fmt(t.hours)} h</strong></p><p>Anfahrt: <strong>${fmt(r.km)} km</strong></p><p>Fahrzeit: <strong>${fmt(r.travelHours)} h</strong></p><p>Spesen: <strong>CHF ${fmt(r.expenses)}</strong></p></section><p><strong>${r.completed?'Arbeiten abgeschlossen':'Weitere Arbeiten offen'}</strong></p>${r.notes?`<h2>Bemerkungen</h2><p>${esc(r.notes)}</p>`:''}<section class="print-signature"><h2>Kundenbestätigung</h2>${r.signature?`${signatureSvg(r.signature.paths,r.signature.aspectRatio)}<p>${esc(r.signature.name)} · ${esc(r.signature.place)} · ${esc(new Date(r.signature.signedAt).toLocaleString('de-CH',{timeZone:'Europe/Zurich'}))}</p><small>Erfasst von ${esc(r.signature.recordedBy)}</small>`:'<p>Entwurf · noch nicht unterschrieben</p>'}</section><footer>SchaltBase · Regierapport ${esc(r.number)}</footer>`;
}
async function outputReport(action){
 if(!current||busy)return;
 if(dirty&&!confirm('Änderungen vor der Ausgabe speichern?'))return;
 await run(async()=>{
  if(dirty)await save(validateReport(collect()));
  const result=await api(outputPath,{method:'POST',body:{id,source:current,print:action==='print',mail:action==='draft'}});
  if(action==='print'){
   const sheets=await Promise.all(result.pages.map(async src=>{
    const img=new Image();img.className='report-sheet';img.src=src;await img.decode();return img;
   }));
   $('reportPrint').replaceChildren(...sheets);window.print();return;
  }
  const blob=new Blob([Uint8Array.from(atob(result.pdf),v=>v.charCodeAt(0))],{type:'application/pdf'});
  if(action==='draft'){
   const doc={...current,documentType:'report'};
   compose(doc,mailFields(doc,current.company||companyProfile()),{...result,blob});return;
  }
  const a=document.createElement('a');a.download=result.filename;a.href=URL.createObjectURL(blob);
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
 }).catch(()=>{});
}
$('mailReport').hidden=!mayMail('reports');
$('downloadReport').onclick=()=>outputReport('pdf');
$('mailReport').onclick=()=>outputReport('draft');
$('printReport').onclick=()=>outputReport('print');
window.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='p'&&current&&$('reportEditor').open&&!document.querySelector('dialog[open]:not(#reportEditor)')){
  event.preventDefault();outputReport('print');
 }
});
window.addEventListener('afterprint',()=>$('reportPrint').replaceChildren());
window.addEventListener('beforeprint',()=>{if(current)printView();});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
if(!serverMode){message('Regierapporte benötigen die Anmeldung auf dem Firmenserver.',true);$('reportList').replaceChildren();$('newReport').disabled=true;$('newReportEmpty').disabled=true;}
else if(account&&can('reports')){for(const k of ['newReport','newReportEmpty'])$(k).hidden=!writable();try{
 const [rows]=await Promise.all([listRecords('reports'),loadOrders()]);records=rows;list();form();
 const params=new URLSearchParams(location.search);
 if(params.has('id'))await open(params.get('id'));
 else if(params.has('order')&&writable()){
  const order=orders.find(o=>o.id===params.get('order'));
  if(order)await fresh(order);else message('Dieser Auftrag ist nicht verfügbar.',true);
 }
 if(params.has('id')||params.has('order'))history.replaceState(null,'',location.pathname);
}catch(e){$('reportList').replaceChildren();message(e.message,true);}}

async function sharedReports(){
 if(busy||current)return false;
 return run(async()=>{records=await listRecords('reports');list();});
}
mountRecycle($('reloadReports'),'reports',sharedReports);
watchList('reports',()=>!current&&!busy,sharedReports);
