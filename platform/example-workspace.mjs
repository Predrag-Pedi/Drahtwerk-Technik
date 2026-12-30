// A disposable example project, separate from company records and numbering.
import {tools} from './tools.mjs';
import {swissDay,mayReadTool} from './model.mjs';
import {addDays,monday} from './planning-model.mjs';
import {quotePositions,quoteTotal} from './workflow-demo.mjs';
import {practice,hasLesson} from './tour-practice.mjs';
import {uiText} from '../ui/locale-text.mjs';

const pdf=(id,name)=>`<a href="/platform/demos/muster-${id}.pdf" target="_blank" rel="noopener"><span>${name}</span> PDF</a>`;
const row=(label,detail)=>`<div class="example-row"><span>${label}</span><strong>${detail}</strong></div>`;
const dateLabel=date=>new Date(date).toLocaleDateString(document.documentElement.lang,{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});

export function openExample(permissions){
 if(!document.querySelector('link[href="/platform/tour.css"]')){
  const style=document.createElement('link');style.rel='stylesheet';style.href='/platform/tour.css';document.head.append(style);
 }
 const dialog=document.createElement('dialog');
 dialog.className='demo-dialog';dialog.dataset.uiText='';
 dialog.setAttribute('aria-labelledby','exampleTitle');
 const days=[2,3,4].map(i=>addDays(monday(swissDay()),i+7));
 let delivery=days[0];
 const sections={
  offers:()=>row('Offerte','AN-00104')+quotePositions.map(p=>row(p.label+' '+p.detail,p.quantity+(p.unit?' '+p.unit:'')+' × CHF '+p.unitPrice)).join('')+
    row('Total exkl. MwSt.',quoteTotal)+pdf('offerte','Offerte'),
  orders:()=>row('Auftrag','AU-00028')+row('Anlage','UV Werkstatt')+row('Status','In Bearbeitung')+
    row('Liefertermin',dateLabel(delivery)),
  cad:()=>`<div class="example-drawings">${['schema','dispo'].map(id=>`<div><img alt="" src="/platform/demos/muster-${id}.jpg">${pdf(id,id==='schema'?'Schema':'Dispo')}</div>`).join('')}</div>`,
  planning:()=>row('Lieferung & Montage','UV Werkstatt')+row('Mitarbeitende',permissions.planning==='own'?'Team 01':'Team 01 · Team 02')+
    row('Fahrzeug','Transporter · DEMO')+
    (permissions.planning==='write'?`<label>Liefertermin<select name="delivery">${days.map(day=>`<option value="${day}" ${day===delivery?'selected':''}>${dateLabel(day)}</option>`).join('')}</select></label>`:row('Liefertermin',dateLabel(delivery)))+
    row('Einsatzplan',dateLabel(delivery)+' · 08:00–12:00'),
  inventory:()=>row('Artikel','LS 1P B13')+row('Bestand vor Buchung','24')+row('UV Werkstatt','−6')+row('Restbestand','18'),
  reports:()=>row('Regierapport','RR-DEMO-01')+row('Mitarbeitende','Team 01')+row('Verdrahtung geprüft','2 h')+row('Anfahrt','20 km'),
  customers:()=>row('Kundennummer','KD-DEMO-01')+row('Firma','SchaltBase Demo')+row('Kontakt','werkstatt@example.org'),
  rails:()=>row('Stangenlänge','6000 mm')+row('Zuschnitt','4 × 1500 mm')+row('Schnittbreite','3 mm')+row('Reststücke','1491 mm · 4497 mm')
 };
 const keys=Object.keys(sections).filter(key=>mayReadTool(key,permissions[key]));
 if(!keys.length)return;
 dialog.innerHTML=`<div class="demo-line"><strong>SchaltBase Demo</strong><button data-exit>Zurück zum Betrieb</button></div>
  <h2 id="exampleTitle">Musterprojekt «UV Werkstatt»</h2>
  <p>Du arbeitest mit Beispieldaten. Beim Schliessen werden die Änderungen verworfen.</p>
  <div class="demo-line">${keys.map(k=>`<button data-example="${k}">${tools[k][0]}</button>`).join('')}</div>
  <section aria-live="polite"></section>
  <button class="demo-primary" data-try hidden>Mit Beispieldaten üben</button>`;
 const content=dialog.querySelector('section'),start=dialog.querySelector('[data-try]');
 function show(key){
  for(const b of dialog.querySelectorAll('[data-example]'))b.setAttribute('aria-pressed',String(key===b.dataset.example));
  content.innerHTML=sections[key]();
  start.hidden=!HTMLScriptElement.supports?.('importmap')||!hasLesson(key,permissions);
  start.onclick=()=>practice({key,permissions});
  const picker=content.querySelector('select');
  if(picker)picker.onchange=()=>{delivery=picker.value;show(key);content.querySelector('select').focus();};
 }
 dialog.querySelector('[data-exit]').onclick=()=>dialog.close();
 for(const b of dialog.querySelectorAll('[data-example]'))b.onclick=()=>show(b.dataset.example);
 dialog.onclose=()=>dialog.remove();
 document.body.append(dialog);show(keys[0]);dialog.showModal();
}

export function requestOffer(account,send){
 const dialog=document.createElement('dialog');
 dialog.className='demo-dialog demo-quote';dialog.dataset.uiText='';
 dialog.setAttribute('aria-labelledby','trialQuoteTitle');
 dialog.innerHTML=`<h2 id="trialQuoteTitle">Offerte anfragen</h2>
   <form><label>Firma<input name="company" required maxlength="100"></label>
   <label>E-Mail-Adresse<input type="email" name="email" autocomplete="email" required maxlength="160"></label>
   <label>Nachricht<textarea name="message" rows="4" maxlength="620" required></textarea></label>
   <p><a target="_blank" rel="noopener" href="/datenschutz.html#anfragen">Datenschutz</a></p><p role="alert"></p>
   <button class="demo-primary">Anfrage absenden</button></form>
   <p role="status"></p><button data-close>Schliessen</button>`;
 const form=dialog.querySelector('form'),fields=form.elements;
 fields.company.value=account.company.name.slice(0,100);
 fields.email.value=account.user.email||'';
 fields.message.value=uiText('Bitte sendet uns eine Offerte für SchaltBase.');
 dialog.querySelector('[data-close]').onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 form.onsubmit=async e=>{
  e.preventDefault();
  if(form.ariaBusy==='true')return;
  if(!fields.company.value.trim()||!fields.message.value.trim()){
   form.querySelector('[role=alert]').textContent='Bitte Firma und Nachricht ausfüllen.';return;
  }
  const values=Object.fromEntries(new FormData(form));
  form.ariaBusy='true';
  for(const el of dialog.querySelectorAll('input,textarea,button'))el.disabled=true;
  try{
   await send({...values,message:'Offertanfrage aus der Demo\n\n'+values.message.trim()});
   form.hidden=true;
   dialog.querySelector('[role=status]').textContent='Vielen Dank für deine Anfrage. Wir melden uns per E-Mail.';
  }catch(error){
   form.querySelector('[role=alert]').textContent=error.status===429?'Zu viele Anfragen. Bitte versuche es später erneut.':'Bitte prüfe die Angaben oder versuche es später erneut.';
  }finally{
   form.ariaBusy='false';
   for(const el of dialog.querySelectorAll('input,textarea,button'))el.disabled=false;
  }
 };
 dialog.oncancel=e=>{if(form.ariaBusy==='true')e.preventDefault();};
 document.body.append(dialog);dialog.showModal();
}
