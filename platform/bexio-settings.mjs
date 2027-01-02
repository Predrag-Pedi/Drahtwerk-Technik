import {api,can} from './client.mjs';
import {icon} from './tool-icons.mjs';
import {confirmMessage,uiText} from '../ui/locale-text.mjs';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const path='/company/bexio';
const post=(action,body={})=>api(path+'/'+action,{method:'POST',body});
const messages={
 draft:'Entwurf', order:'Verkaufsauftrag', queued:'In Bearbeitung', match:'Kontakt fehlt',
 rounding:'Rundung prüfen',
 difference:'Beträge oder Positionen weichen ab. Bitte beide Offerten vergleichen.',
 conflict:'Die Offerte wurde in bexio geändert oder abgeschlossen. Bitte beide Offerten vergleichen.',
 tax:'Der MWST-Satz passt nicht zur Offerte. Bitte die Einstellungen prüfen.',
 verify:'Antwort unklar. Bitte in bexio prüfen, ob der Beleg erstellt wurde. Der Versand ist gesperrt.',
 auth:'Bitte bexio erneut verbinden.', rights:'Bitte die Zugriffsrechte in bexio prüfen.',
 limit:'Zu viele Anfragen. SchaltBase versucht es später erneut.',
 network:'bexio ist gerade nicht erreichbar. SchaltBase versucht es später erneut.',
 rejected:'bexio hat die Anfrage abgelehnt. Bitte die Einstellungen prüfen.',
 invalid:'Bitte die Offerte und ihre Positionen prüfen.', stopped:'Wird erneut geprüft', inactive:'Lizenz prüfen'
};
const retryable=['difference','network','limit','rights','tax','rejected','conflict'];
const rejectedSteps={
 check:'bexio hat die Abfrage abgelehnt.',
 quote:'bexio hat das Speichern der Offerte abgelehnt.',
 issue:'bexio hat das Ausstellen der Offerte abgelehnt.',
 accept:'Die Offerte konnte in bexio nicht als angenommen markiert werden.',
 order:'bexio hat die Erstellung des Verkaufsauftrags abgelehnt.'
};
const rejectedFields={
 numbering:'Bitte die Belegnummerierung in bexio prüfen.',
 state:'Bitte den Status der Offerte in bexio prüfen.',
 positions:'Bitte die Positionen der Offerte prüfen.',
 contact:'Bitte den Kontakt und die Adresse in bexio prüfen.',
 tax:'Bitte die MWST-Einstellungen in bexio prüfen.'
};
const badge=(text,style='')=>`<span class="badge ${style}">${text}</span>`;
const btn=(id,text,primary=false)=>`<button type="button" data-bx="${id}" class="${primary?'primary':''}">${text}</button>`;
const mark=name=>`<span class="bx-icon">${icon(name)}</span>`;
const money=value=>'CHF '+(value/100).toLocaleString('de-CH',{minimumFractionDigits:2,maximumFractionDigits:2});
function amounts(j){
 const {expected,actual,kind}=j.comparison||{};
 if(!Number.isSafeInteger(expected)||!Number.isSafeInteger(actual))return '';
 const rounding=kind==='rounding';
 const labels=kind==='net'?['SchaltBase netto','bexio netto']:kind==='vat'?['SchaltBase MWST','bexio MWST']:
  ['SchaltBase inkl. MWST','bexio inkl. MWST'];
 const item=(label,value)=>`<div><small class="muted">${label}</small><strong translate="no">${value}</strong></div>`;
 const delta=actual-expected;
 return `<div class="bx-amounts">
  ${item(labels[0],money(expected))}${item(labels[1],money(actual))}
  ${item(rounding?'5-Rappen-Rundung':'Differenz',(delta>0?'+':delta<0?'−':'')+money(Math.abs(delta)))}
  ${rounding&&j.status==='rounding'?btn('confirm-rounding','Rundung bestätigen',true):''}
 </div>`;
}
function fields({mode,tax,rates,rounding}){
 const standard=rates.filter(t=>t.rate===8.1);
 const selected=tax??(standard.find(t=>t.code==='UN81')||(standard.length===1?standard[0]:null))?.id;
 return `<div class="bx-fields"><label>Positionen in bexio
  <select name="mode"><option value="plant">Eine Position pro Anlage</option>
  <option value="total" ${mode==='total'?'selected':''}>Eine Gesamtposition</option></select></label>
  <label>MWST in bexio<select name="tax" required><option value="">Bitte auswählen</option>
  ${rates.map(t=>`<option translate="no" value="${t.id}" ${t.id===selected?'selected':''}>${esc(t.label)} (${t.rate} %)</option>`).join('')}
  <option value="0" ${selected===0?'selected':''}>Ohne MWST</option></select></label>
  <label>Total inkl. MWST<select name="rounding"><option value="cent">Auf 1 Rappen</option>
  <option value="five" ${rounding==='five'?'selected':''}>Auf 5 Rappen</option></select></label></div>
  <small class="muted">Die Rundung gilt für neue Offerten und deren Aufträge. Bestehende Belege behalten ihren Betrag.</small>`;
}
function processSteps(){
 return `<div class="bx-steps">
 <div>${mark('quotes')}<h3>Offerte als Entwurf</h3><p>Sobald Kunde und Positionen erfasst sind, legt SchaltBase einen Entwurf an. Änderungen aktualisieren denselben Entwurf.</p></div>
 <div>${mark('clients')}<h3>Kontakte zuordnen</h3><p>Wähle einen importierten Kunden aus dem Kundenstamm. Bei manueller Eingabe sucht SchaltBase nach Name und E-Mail.</p></div>
 <div>${mark('orders')}<h3>Verkaufsauftrag erstellen</h3><p>Wenn du aus der genehmigten Offerte einen Auftrag erstellst, stellt SchaltBase die Offerte in bexio aus, markiert sie als angenommen und erstellt den Verkaufsauftrag.</p></div>
 </div><p class="muted">Bestehende Offerten bleiben beim Verbinden unverändert. SchaltBase erstellt keine Rechnungen und versendet keine E-Mails.</p>`;
}
function jobRow(j,i){
 const done=['draft','order'].includes(j.status),pending=['stopped','queued','rounding'].includes(j.status);
 const {step,http,field}=j.rejection||{};
 const text=j.comparison?.kind==='adjustment'?'Bitte MWST und Rundung in bexio prüfen.':rejectedSteps[step]||messages[j.status]||messages.invalid;
 const task=j.status==='match'?btn('find','Kontakt auswählen',true):retryable.includes(j.status)?btn('retry','Erneut prüfen'):'';
 return `<article data-row="${i}"><div class="bx-doc">
  <div><a translate="no" href="offerten.html?id=${encodeURIComponent(j.id)}">${esc(j.number||'Offerte')}</a>
  <span class="muted" translate="no">${esc(j.customer)}</span></div>
  <div><small class="muted">bexio</small><span translate="no">${esc([j.quote,j.sale].filter(Boolean).join(' → ')||'–')}</span></div>
  <div>${done||pending||j.status==='match'?badge(text,pending?'bx-pending':done?'':'off'):badge('Prüfen','off')}
  ${!done&&!pending&&j.status!=='match'?`<small>${text}</small>`:''}
  ${rejectedFields[field]?`<small>${rejectedFields[field]}</small>`:''}
  ${Number.isInteger(http)?`<small class="muted" translate="no">HTTP ${http}</small>`:''}
  ${j.ordered&&!j.sale?'<small>Auftrag ausstehend</small>':''}</div>
  <div>${task||`<small class="muted">${new Date(j.updated).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'})}</small>`}</div>
 </div>${amounts(j)}<div class="bx-search"></div></article>`;
}
const stamp=ms=>new Date(ms).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Zurich'});
function customersCard({customers:sync}){
 const pending=sync?.status==='queued',error=sync&&!pending&&sync.status!=='done';
 const hint={permission:'Schreibrechte für den Kundenstamm erforderlich.',storage:'Zu wenig Speicherplatz für den Kundenabgleich.',
  invalid:'Bitte die Kontaktdaten in bexio prüfen.'};
 return `<section class="card">
  <div class="bx-actions">${mark('clients')}<h2>Kundenstamm</h2>
  ${sync?error?badge('Prüfen','off'):pending?badge('In Bearbeitung','bx-pending'):badge('Täglich'):''}</div>
  <p class="muted">Firmen, Privatkunden und Kontaktpersonen aus bexio übernehmen. Lokale Änderungen bleiben erhalten.</p>
  ${error?`<p role="status">${hint[sync.status]||messages[sync.status]||hint.invalid}</p>`:''}
  ${sync?.report?`<p><small>Letzter Abgleich</small> <small translate="no">${stamp(sync.updated)}</small></p>
  <div class="bx-counts">${[['created','Neu'],['updated','Aktualisiert'],['unchanged','Unverändert'],['protected','Geschützt']]
   .map(([key,title])=>`<span><strong>${sync.report[key]}</strong> ${title}</span>`).join('')}</div>
  ${sync.report.protected?'<p class="muted">Bei möglichen Duplikaten und lokalen Änderungen bleiben die betroffenen Daten geschützt.</p>':''}`:''}
  <div class="bx-actions">${can('customers',true)?
   (pending?'':btn('customers-sync',sync?'Jetzt abgleichen':'Täglichen Abgleich starten'))+(sync?btn('customers-stop','Abgleich stoppen'):''):
   `<small>${hint.permission}</small>`}</div>
 </section>`;
}
function deliveriesCard({deliveries,deliveryAccess,mode}){
 return `<section class="card">
  <div class="bx-actions">${mark('truck')}<h2>Auftragslieferungen</h2>${deliveries?badge('Aktiv'):''}</div>
  <p class="muted">SchaltBase erstellt in bexio einen Lieferentwurf für jeden neuen Lieferschein mit verknüpftem Auftrag. Freie Lieferscheine, PDFs und Unterschriften bleiben in SchaltBase.</p>
  <p class="muted">${mode==='total'?'Bei einer Gesamtposition sind nur vollständige Lieferungen möglich.':'Für Teillieferungen braucht jede Anlage eine eigene, eindeutige Position.'}</p>
  <div class="bx-actions">${deliveries?btn('deliveries-off','Übertragung stoppen'):
   deliveryAccess?btn('deliveries-on','Lieferungen aktivieren'):btn('authorize-deliveries','Lieferungen in bexio freigeben')}</div>
 </section>`;
}
const deliveryHints={
 waiting:'Wartet auf den bexio-Auftrag',missing:'Kein verknüpfter bexio-Auftrag.',
 aggregate:'Teillieferung bei einer Gesamtposition nicht möglich.',
 quantity:'Die Menge ist in bexio nicht mehr vollständig offen. Bitte vorhandene Lieferungen prüfen.',
 ambiguous:'Die Anlagen lassen sich den Positionen nicht eindeutig zuordnen.',
 unsupported:'Zusatzpositionen oder Anlagen ohne Auftragsposition bitte separat prüfen.',
 conflict:'Bitte Auftrag und Positionen in bexio vergleichen.',
 invalid:'Bitte den Lieferschein und den Auftrag prüfen.',rejected:'bexio hat den Lieferentwurf abgelehnt.'
};
function deliveryRow(n,i){
 const done=n.status==='draft',pending=['waiting','queued','stopped'].includes(n.status);
 const text=deliveryHints[n.status]||messages[n.status]||deliveryHints.invalid;
 return `<article data-note="${i}" class="bx-doc">
  <div><strong translate="no">${esc(n.number)}</strong><small class="muted" translate="no">${esc(n.orderNumber)}</small></div>
  <div><small class="muted">bexio</small><span translate="no">${esc(n.remote||'–')}</span></div>
  <div>${done?badge('Lieferentwurf'):pending?badge(text,'bx-pending'):badge('Prüfen','off')+`<small>${text}</small>`}</div>
  <div>${n.retry?btn('delivery-retry','Erneut prüfen'):`<small class="muted">${stamp(n.updated)}</small>`}</div></article>`;
}
function connected(data){
 return `<section class="card"><div class="bx-line"><div class="bx-actions">${mark('check')}<h2 translate="no">${esc(data.name)}</h2>
 ${data.authError?badge('Anmeldung nötig','off'):badge('Verbunden')}
 <small class="muted">${data.rounding==='five'?'5-Rappen-Rundung':'Rundung auf 1 Rappen'}</small></div>
 ${data.authError?btn('begin','Erneut verbinden',true):''}</div>
 <details><summary>Einstellungen</summary><form data-form="settings">${fields(data)}
 <div class="bx-line"><button class="primary">Einstellungen speichern</button>
 <div class="bx-actions">${btn('begin','Erneut verbinden')}${btn('disconnect','Verbindung trennen')}</div></div>
 </form>${processSteps()}</details></section>
 <div class="bx-options">${customersCard(data)}${deliveriesCard(data)}</div>
 <section class="card"><div class="bx-line"><h2>Übertragungen</h2>${btn('refresh',icon('refresh')+' Aktualisieren')}</div>
 ${data.notes?.length?`<div class="bx-list"><h3>Lieferscheine</h3>${data.notes.map(deliveryRow).join('')}</div><h3>Offerten und Aufträge</h3>`:''}
 <div class="bx-list">${data.jobs.length?data.jobs.map(jobRow).join(''):'<p class="muted">Noch keine Übertragungen. Erstelle eine Offerte mit Kunde und Positionen.</p>'}</div></section>`;
}
function welcome(proposal){
 return `<section class="card">
 ${proposal?`<form data-form="confirm"><p class="muted">Ausgewählte bexio-Firma</p>
 <h2 translate="no">${esc(proposal.name)}</h2><p>Prüfe die Firma vor dem Verbinden. Später kannst du nur dieselbe bexio-Firma erneut verbinden.</p><p class="muted">Für die Zuordnung sucht SchaltBase in deinen bexio-Kontakten. Übertragen werden Projekttitel, Offertennummer und Verkaufspreise mit den gewählten Positionen.</p>
 ${proposal.deliveries?'<p>Mit der Bestätigung werden neue Auftragslieferungen als Entwürfe in bexio angelegt.</p>':''}
 ${fields(proposal)}<div class="bx-actions"><button class="primary">Firma verbinden</button>${btn('refresh','Abbrechen')}</div></form>`:
 `<div class="bx-line"><div><h2>Offerten und Aufträge</h2><p class="muted">Melde dich bei bexio an und bestätige anschliessend deine Firma.</p></div>
 ${btn('begin','Mit bexio verbinden',true)}</div>`}
 ${processSteps()}</section>`;
}

export function mountBexio(root){
 let timer,busy=false,data,proposal;
 const state=location.hash.slice(1);
 if(state)history.replaceState(null,'',location.pathname+location.search);
 root.innerHTML='<div role="alert"></div><div class="bx-body">Verbindung wird geprüft …</div>';
 const panel=root.lastElementChild,alert=root.firstElementChild;
 function render(){
  if(!root.isConnected)return;
  clearTimeout(timer);
  panel.innerHTML=data?.connected?connected(data):welcome(proposal);
  if((data?.customers?.status==='queued'||data?.notes?.some(n=>n.status==='queued')||
    data?.jobs?.some(j=>j.status==='queued'))&&!data.authError)timer=setTimeout(()=>{
   if(!root.isConnected||busy||document.hidden||panel.querySelector('details[open],form[data-form="search"]'))return;
   run('background');
  },4000);
 }
 async function run(action,fields={},row){
  if(busy)return;
  if(action==='disconnect'&&!confirmMessage('Verbindung trennen und ausstehende Übertragungen stoppen? Die Belege in bexio bleiben erhalten.'))return;
  busy=true;alert.textContent='';
  panel.setAttribute('aria-busy','true');
  try{
   if(action==='begin'||action==='authorize-deliveries'){
    const {url}=await post('begin',{deliveries:action==='authorize-deliveries'||!!data?.deliveries});
    if(root.isConnected)location.assign(url);
    return;
   }
   if(action==='preview')proposal=await post('preview',{state});
   else if(action==='refresh'||action==='background'){
    data=await api(path+(action==='background'?'?background=1':''));
    if(action==='background'&&panel.querySelector('details[open],form[data-form="search"]'))return;
    proposal=null;
   }else if(action==='confirm'||action==='settings'){
    data=await post(action,{...fields,tax:Number(fields.tax),...(action==='confirm'?{state}:{})});
    proposal=null;
   }else if(['disconnect','customers-sync','customers-stop','deliveries-on','deliveries-off'].includes(action))data=await post(action);
   else if(action==='delivery-retry'){
    const {id,ticket}=data.notes[Number(row.dataset.note)];
    data=await post(action,{id,ticket});
   }
   else if(row){
    const j=data.jobs[Number(row.dataset.row)],target=row.querySelector('.bx-search');
    const ref={id:j.id,ticket:j.ticket};
    if(action==='confirm-rounding'){
     const {expected,actual}=j.comparison;
     if(!confirmMessage([uiText('Verkaufsauftrag in bexio zum gerundeten Betrag erstellen?'),
      [j.number,j.quote].join(' → '),'',
      uiText('SchaltBase inkl. MWST')+'   '+money(expected),
      uiText('bexio inkl. MWST')+'   '+money(actual),'',
      uiText('Die Offerte wird in bexio als angenommen markiert. Es wird keine E-Mail versendet.'),
      uiText('Der SchaltBase-Auftrag bleibt unverändert.')].join('\n')))return;
     Object.assign(ref,{expected,actual});
    }
    if(action==='find'){
     target.innerHTML=`<form data-form="search"><label>Kontakt in bexio suchen<input required name="term" maxlength="150" value="${esc(j.customer)}"></label><button class="primary">Suchen</button>${btn('cancel','Abbrechen')}</form><div aria-live="polite"></div>`;
     target.querySelector('input').select();
     return;
    }
    if(action==='cancel'){target.replaceChildren();return;}
    if(action==='search'){
     const {contacts}=await post('search',{...ref,term:fields.term.trim()});
     target.lastElementChild.innerHTML=contacts.length?`<p class="muted">SchaltBase merkt sich die Zuordnung für diesen Kunden.</p>`+contacts.map(c=>
      `<div class="bx-line"><strong translate="no">${esc([c.name,c.number,c.city].filter(Boolean).join(' · '))}</strong>
      <button type="button" data-bx="match" data-id="${c.id}">Zuordnen</button></div>`).join(''):
      '<p>Kein Treffer. Prüfe den Namen oder lege den Kontakt zuerst in bexio an.</p>';
     return;
    }
    data=await post(action,{...ref,...fields});
   }
   render();
  }catch(e){
   if(!data&&!proposal)panel.innerHTML=btn('refresh','Zurück zur Übersicht');
   alert.textContent=e.message;
  }finally{busy=false;panel.removeAttribute('aria-busy');}
 }
 panel.addEventListener('click',e=>{
  const b=e.target.closest('[data-bx]');
  if(b)run(b.dataset.bx,b.dataset.id?{contact:Number(b.dataset.id)}:{},b.closest('[data-row],[data-note]'));
 });
 panel.addEventListener('submit',e=>{
  e.preventDefault();
  run(e.target.dataset.form,Object.fromEntries(new FormData(e.target)),e.target.closest('[data-row]'));
 });
 run(state?'preview':'refresh');
}
