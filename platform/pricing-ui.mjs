import {uiText} from '../ui/locale-text.mjs';
import {defaults,catalogue,quote,cheapest,money,toolNames,tools,scalePosition,scaleMarks} from './pricing.mjs';
import {planAllows} from './model.mjs';
import {requestJSON} from './request.mjs';

const calculator=document.getElementById('priceCalculator'),period=document.getElementById('pricePeriod');
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon=key=>`<svg class="sb-ic" aria-hidden="true" viewBox="0 0 24 24"><path d="${({
 workshop:'M3 21V9l6 3V9l6 3V4h4l2 17zM7 16h1m3 0h1m3 0h1',
 office:'M5 2h10l4 4v16H5zM14 2v5h5M8 11h8m-8 4h8m-8 4h4',
 'office-cad':'M3 3h18v18H3zM7 7h4v4H7zM13 13h4v4h-4zM11 9h4v4m-6-2v4h4',
 all:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 check:'m5 12 5 5 9-10',tune:'M4 7h7m4 0h5M4 17h3m4 0h9M11 4v6h4V4zM7 14v6h4v-6z',
 people:'M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2m-3-13a4 4 0 1 1-8 0 4 4 0 0 1 8 0m3-4a4 4 0 0 1 0 8m2 3q4 1 4 6'
 })[key]||'M4 4h16v16H4zM8 12h8m-4-4v8'}"/></svg>`;
const planName=p=>[...defaults.packages,defaults.custom].some(x=>x.name===p.name)?uiText(p.name):p.name;
const title=p=>`<span translate="no">${escape(planName(p))}</span>`;
const cost=price=>`<span translate="no">${money(price)}</span>`;
const features=p=>[...p.modules.map(k=>toolNames[k]),...(planAllows(p,'customers')?['Kundenstamm']:[])];
function contact(q,trial=false){
 if(trial)return '<button type="button" class="price-link" data-demo-request>14-Tage-Demo anfragen</button>';
 const request=uiText('Offerte anfragen');
 const body=[uiText('Guten Tag SchaltBase'),'',uiText('Wir möchten eine Offerte für folgendes Paket anfragen.'),'',
  planName(q)+' · '+q.users+' '+uiText('aktive Konten')+' · '+q.seats+' '+uiText('Plätze'),
  features(q).map(k=>uiText(k)).join(', '),
  uiText(q.annual?'Jährliche Vorauszahlung':'Monatliche Zahlung')+' · '+money(q.total)+' '+uiText('exkl. MWST'),
  '',uiText('Betrieb'),uiText('Kontaktperson'),''].join('\n');
 return `<a class="button primary" href="mailto:info@schaltbase.ch?subject=${encodeURIComponent('SchaltBase · '+request+' · '+planName(q))}&amp;body=${encodeURIComponent(body)}">${request}</a>`;
}
function rate(q){
 return `<div class="price-rate"><strong>${cost(q.equivalent)}</strong> <span>/ Monat</span></div>
  <div class="price-bill">${q.annual?`${cost(q.total)} <span>pro Jahr im Voraus</span>${q.savings?`<div class="price-saving">${cost(q.savings)} <span>pro Jahr gespart</span></div>`:''}`:`${q.seats} <span>Benutzerplätze</span>`}</div>`;
}

function start(c){
 let annual=false,users=c.included,custom=false,chosen=new Set(c.packages[0].modules);
 const limit=c.included+Math.floor((10000-c.included)/c.step)*c.step;
 const initialMax=Math.min(limit,Math.max(30,c.included+2*c.step));
 period.hidden=false;
 period.innerHTML=`<button type="button" aria-pressed="true">Monatlich</button><button type="button" aria-pressed="false"><span>Jährlich</span>${c.discount?` <b>−${c.discount} %</b>`:''}</button>`;
 calculator.innerHTML=`<div class="price-controls">
  <div class="price-count"><label for="priceUsers">${icon('people')} <span>Aktive Benutzer</span></label>
   <div class="price-counter"><button type="button" data-add="-1" aria-label="Eine Person weniger">−</button>
    <input type="number" min="1" max="${limit}" step="1" id="priceUsers" required value="${users}" inputmode="numeric">
    <button type="button" data-add="1" aria-label="Eine Person mehr">+</button></div></div>
  <div class="price-range"><input type="range" id="priceScale" min="1" max="${initialMax}" step="1" value="${users}" aria-label="Teamgrösse einstellen">
   <div class="price-presets"></div></div>
  <div class="price-blocks"><strong id="priceSeats" aria-live="polite"></strong>
   <div>${c.included} <span>inklusive</span> · ${cost(c.extra)} <span>je weitere</span> ${c.step} <span>pro Monat</span><span id="beforeDiscount" hidden> <span>vor Rabatt</span></span></div></div>
 </div>
 <div class="price-sub"><span>Alle Preise in CHF pro Betrieb, exkl. MWST.</span>
  <button class="price-link" type="button" id="priceSwitch"></button></div>
 <div id="priceResults"></div>
 <details class="price-help"><summary>Welche Mitarbeitenden zählen?</summary>
  <p>Jedes aktive Benutzerkonto zählt, auch bei Leserechten und für Firmenadmins. Deaktivierte Konten und temporäre Mitarbeitende ohne Login zählen nicht. Angefangene Gruppen werden vollständig berechnet. Die zusätzlichen Plätze stehen deinem Betrieb zur Verfügung.</p>
  <p>Pro Benutzer ist eine Anmeldung gleichzeitig möglich. Mehrere Tabs im selben Browser bleiben nutzbar.</p></details>`;
 const el=id=>document.getElementById(id);
 const number=el('priceUsers'),range=el('priceScale'),panel=el('priceResults'),switcher=el('priceSwitch');
 const labels=calculator.querySelector('.price-presets');
 function drawScale(){
  const max=Number(range.max);
  labels.innerHTML=scaleMarks(c,max,labels.clientWidth).map(n=>
   `<button type="button" data-users="${n}" style="left:${scalePosition(n,max)}%" aria-pressed="${n===users}">${n}</button>`
  ).join('');
 }
 drawScale();
 new ResizeObserver(drawScale).observe(labels);
 function update(){
  range.style.setProperty('--position',scalePosition(users,Number(range.max))+'%');
  const sample=quote(c,c.packages[0].id,users,annual);
  for(const b of calculator.querySelectorAll('[data-users]'))b.setAttribute('aria-pressed',Number(b.dataset.users)===users);
  for(const b of calculator.querySelectorAll('[data-add]'))b.disabled=Number(b.dataset.add)>0?users>=limit:users<=1;
  period.children[0].setAttribute('aria-pressed',!annual);
  period.children[1].setAttribute('aria-pressed',annual);
  el('beforeDiscount').hidden=!annual||!c.discount;
  const extra=annual?Math.round(sample.extra*(100-c.discount)/100):sample.extra;
  el('priceSeats').innerHTML=`${sample.seats} <span>Benutzerplätze</span> · ${sample.extra?`+ ${cost(extra)} <span>/ Monat</span>`:'<span>ohne Aufpreis</span>'}`;
  if(custom){updateCustom();return;}
  panel.innerHTML=`<div class="price-cards">${c.packages.map(p=>{
   const q=quote(c,p.id,users,annual);
   const full=p.modules.length===tools.length;
   return `<article class="price-card${full?' price-complete':''}">
    <h3><i>${icon(p.id)}</i>${title(p)}</h3>${rate(q)}
    <ul>${features(q).map(name=>`<li>${icon('check')}<span>${name}</span></li>`).join('')}</ul>
    <div class="price-actions">${contact(q)}<button type="button" class="price-link" data-edit="${p.id}">Paket anpassen</button></div>
   </article>`;
  }).join('')}</div>
  <div class="price-foot"><span>Du möchtest nur bestimmte Werkzeuge?</span>
   <button class="price-link" data-build type="button">${title(c.custom)} <span>zusammenstellen</span> →</button>
   <button class="price-link" type="button" data-demo-request>14-Tage-Demo anfragen</button></div>`;
 }
 function updateCustom(){
  const modules=[...chosen];
  el('includedCustomers').hidden=!planAllows({modules},'customers');
  const summary=el('customTotal');
  if(!modules.length){summary.innerHTML='<p>Wähle mindestens ein Modul.</p>';return;}
  const q=quote(c,'custom',users,annual,modules),best=cheapest(c,users,annual,modules);
  const factor=annual?12:1;
  summary.innerHTML=`<h3>Deine Auswahl</h3>${rate(q)}
   <div class="price-sum"><strong>${annual?'Jahresrechnung':'Monatsrechnung'}</strong><span></span>
    <span>Grundpreis</span>${cost(c.custom.price*factor)}
    <span>Module</span>${cost((q.base-c.custom.price)*factor)}
    <span>Zusatzplätze</span>${cost(q.extra*factor)}
    ${annual?`<span>Rabatt pro Jahr</span><span>− ${cost(q.savings)}</span>`:''}</div>
   ${best.total<q.total?`<div class="price-advice"><p>${title(best)} <span>enthält alle gewählten Module. Du sparst</span> ${cost(q.total-best.total)} <span>${annual?'pro Jahr':'pro Monat'}</span>.</p>
   <button type="button" data-best="${best.packageId}" class="price-link">Paket vergleichen →</button></div>`:'<div class="price-advice">Günstigste Option für diese Auswahl</div>'}
   <div class="price-actions">${contact(q)}${contact(q,true)}</div>`;
 }
 function view(mode){
  custom=mode;
  switcher.innerHTML=custom?'← <span>Alle Pakete vergleichen</span>':icon('tune')+'<span>Selbst zusammenstellen</span>';
  if(custom){
   panel.innerHTML=`<div class="price-individual">
    <div class="price-options"><div><h3>${title(c.custom)}</h3><p>Module hinzufügen oder entfernen. Die Einzelpreise gelten pro Monat vor Jahresrabatt.</p></div>
    ${tools.map(k=>`<label><input type="checkbox" data-tool="${k}" ${chosen.has(k)?'checked':''}><span>${toolNames[k]}</span>${cost(c.custom.prices[k])}</label>`).join('')}
    <p id="includedCustomers">Kundenstamm inklusive</p></div>
    <aside class="price-card" id="customTotal" aria-live="polite"></aside>
   </div>`;
  }
  update();
 }
 function setCount(value,resetScale=false){
  users=Math.max(1,Math.min(limit,Math.round(value)||1));
  if(number.valueAsNumber!==users)number.value=users;
  // Only direct entry can shrink an extended scale. Keep marks still during a drag or click.
  const max=Math.max(resetScale?initialMax:Number(range.max),users);
  if(max!==Number(range.max)){
   range.max=max;
   drawScale();
  }
  range.value=users;
  update();
 }
 period.onclick=e=>{
  const btn=e.target.closest('button');
  if(btn){annual=btn===period.lastElementChild;update();}
 };
 number.oninput=()=>{if(number.validity.valid)setCount(number.valueAsNumber,true);};
 number.onblur=number.onchange=()=>{if(!number.validity.valid)setCount(number.valueAsNumber||users,true);};
 range.oninput=()=>setCount(range.valueAsNumber);
 panel.onchange=e=>{
  const key=e.target.dataset.tool;
  if(key){if(e.target.checked)chosen.add(key);else chosen.delete(key);updateCustom();}
 };
 calculator.onclick=e=>{
  const btn=e.target.closest('button');if(!btn)return;
  const {add,users:count,edit,best,build}=btn.dataset;
  if(add)setCount(users+Number(add));
  if(count)setCount(Number(count));
  if(btn===switcher||edit||best||build!==undefined){
   if(edit)chosen=new Set(c.packages.find(p=>p.id===edit).modules);
   view(!custom);
   const focus=best?panel.querySelector(`[data-edit="${best}"]`).closest('article'):el('preise');
   focus.tabIndex=-1;focus.focus({preventScroll:true});focus.scrollIntoView({block:'start'});
  }
 };
 document.addEventListener('schaltbase-languagechange',update);
 view(false);
}

requestJSON('/api/pricing',{credentials:'omit',cache:'no-store'},{timeoutMs:10000}).then(({response,result})=>{
 if(!response.ok)throw Error();
 start(catalogue(result));
 if(location.hash==='#preise')document.getElementById('preise').scrollIntoView();
}).catch(()=>{
 period.hidden=true;
 calculator.innerHTML='<p>Preise konnten nicht geladen werden. <a class="price-link" href="mailto:info@schaltbase.ch">Offerte anfragen</a></p>';
});
