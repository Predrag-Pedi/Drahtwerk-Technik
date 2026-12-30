import {quote,catalogue,tools,toolNames,money} from './pricing.mjs';
import {uiText} from '../ui/locale-text.mjs';
import {demoPlan} from './model.mjs';

// Calendar days, inclusive, independent of Swiss summer time.
export function demoEnd(start,days=14){
 const date=new Date(start+'T00:00:00Z');
 if(!Number.isFinite(+date)||!Number.isInteger(days)||days<1||days>3650)return '';
 date.setUTCDate(date.getUTCDate()+days-1);
 return date.toISOString().slice(0,10);
}

function demoDuration(form,box){
 const {startsOn,endsOn}=form.elements;
 box.innerHTML='<label>Demodauer in Tagen<input type="number" name="trialDays" min="1" max="3650" step="1" required></label><p class="muted small">Alle Werkzeuge sind enthalten. Lege die Benutzer unter Mitarbeitende an. Am Ende der Laufzeit wird der Zugriff gesperrt. Es entsteht kein kostenpflichtiges Abo.</p>';
 const days=form.elements.trialDays;
 const extend=document.createElement('button');
 extend.type='button';extend.textContent='Um 7 Tage verlängern';
 extend.onclick=()=>{
   const next=demoEnd(endsOn.value,8);
   if(next){endsOn.value=next;sync();}
 };
 box.append(extend);
 const sync=()=>{const n=(Date.parse(endsOn.value)-Date.parse(startsOn.value))/86400000+1;days.value=n>0?n:'';};
 const apply=()=>{const end=demoEnd(startsOn.value,days.valueAsNumber);if(end)endsOn.value=end;};
 days.oninput=apply;
 startsOn.onchange=apply;
 endsOn.onchange=sync;
 sync();
}

const number=(field,label,value,max=100000,currency=false)=>`<label>${label}
 <input type="number" required name="${field}" min="${currency||field==='discount'?0:1}" max="${max}"
 step="${currency?'0.01':'1'}" value="${currency?value/100:value}"></label>`;
const price=(field,label,value)=>number(field,label,value,100000,true);
const nameField=(name,esc)=>`<label>Paketname<input type="text" required maxlength="50" name="packageName" value="${esc(name)}"></label>`;
const moduleFields=selected=>`<div class="tariff-modules">${tools.map(k=>`<label class="check"><input type="checkbox" value="${k}" name="paidModule" ${selected.includes(k)?'checked':''}>${toolNames[k]}</label>`).join('')}</div>`;
const selected=root=>[...root.querySelectorAll('[name=paidModule]:checked')].map(el=>el.value);
const amount=(root,field)=>Math.round(root.querySelector(`[name="${field}"]`).valueAsNumber*100);

export function mountPrices(form,c,esc,save){
 const row=(p,open=false)=>`<div class="tariff-row" data-sku="${p.id}">
   ${nameField(p.name,esc)}${price('packagePrice','CHF / Monat',p.price)}
   <div class="tariff-result"></div>
   <button type="button" class="tariff-edit" aria-expanded="${open}">Module</button>
   <button type="button" class="tariff-remove">Entfernen</button>
   <div class="tariff-selection" ${open?'':'hidden'}>${moduleFields(p.modules)}</div>
  </div>`;
 form.innerHTML=`<section class="card tariff-settings">
    <h2>Preise und Benutzerplätze</h2>
    <div class="tariff-rules">${number('included','Plätze inklusive',c.included,10000)}${number('step','Weitere Plätze je Gruppe',c.step,100)}
    ${price('extra','CHF je Gruppe / Monat',c.extra)}${number('discount','Jahresrabatt in %',c.discount,99)}</div>
   </section>
   <section class="card tariff-packages">
    <div class="tariff-heading"><h2>Pakete auf der Homepage</h2>${number('sample','Vorschau für aktive Benutzer',c.included,10000)}</div>
    <div class="tariff-rows">${c.packages.map(p=>row(p)).join('')}</div>
    <button type="button" class="tariff-add">+ Paket hinzufügen</button>
   </section>
   <details class="card tariff-flex"><summary>Individuelles Paket und Modulpreise</summary>
    <div class="grid">${nameField(c.custom.name,esc)}${price('base','Grundpreis in CHF / Monat',c.custom.price)}</div>
    <p class="muted small">Einzelpreise in CHF pro Monat</p>
    <div class="tariff-modules">${tools.map(k=>price('cost-'+k,toolNames[k],c.custom.prices[k])).join('')}</div>
   </details>
   <div class="tariff-save"><p role="status" aria-live="polite"></p>
    <button type="button" class="tariff-reset">Änderungen verwerfen</button>
    <button type="submit" class="primary">Preise veröffentlichen</button></div>`;
 const list=form.querySelector('.tariff-rows'),flex=form.querySelector('.tariff-flex'),feedback=form.querySelector('[role=status]');
 const rows=()=>[...list.children];
 const value=key=>form.elements.namedItem(key).valueAsNumber;
 const read=()=>catalogue({
  revision:c.revision,included:value('included'),step:value('step'),extra:amount(form,'extra'),discount:value('discount'),
  packages:rows().map(r=>({id:r.dataset.sku,name:r.querySelector('[name=packageName]').value,
   price:amount(r,'packagePrice'),modules:selected(r)})),
  custom:{name:flex.querySelector('[name=packageName]').value,price:amount(flex,'base'),
   prices:Object.fromEntries(tools.map(k=>[k,amount(flex,'cost-'+k)]))}
 });
 function preview(){
  const current=rows();
  form.querySelector('.tariff-add').disabled=current.length>=8;
  for(const r of current){
   r.querySelector('.tariff-remove').disabled=current.length===1;
   r.querySelector('.tariff-edit').innerHTML=`<span>Module</span> (${selected(r).length})`;
   r.querySelector('.tariff-result').textContent='—';
  }
  try{
   const draft=read();
   for(const r of current){
    const q=quote(draft,r.dataset.sku,value('sample'),true);
    r.querySelector('.tariff-result').innerHTML=`<strong>${money(q.monthly)} <span>/ Monat</span></strong><small>${money(q.total)} <span>/ Jahr</span></small>`;
   }
   feedback.textContent='';
  }catch(err){feedback.textContent=err.message;}
 }
 form.oninput=preview;
 flex.addEventListener('invalid',()=>{flex.open=true;},true);
 form.onclick=event=>{
  const btn=event.target.closest('button');if(!btn)return;
  const r=btn.closest('.tariff-row');
  if(btn.matches('.tariff-edit')){
   const menu=r.querySelector('.tariff-selection');
   menu.hidden=!menu.hidden;btn.setAttribute('aria-expanded',String(!menu.hidden));
  }
  if(btn.matches('.tariff-remove')){r.remove();preview();}
  if(btn.matches('.tariff-add')){
   list.insertAdjacentHTML('beforeend',row({id:crypto.randomUUID(),name:'',price:0,modules:[]},true));
   list.lastElementChild.querySelector('input').focus();preview();
  }
  if(btn.matches('.tariff-reset'))mountPrices(form,c,esc,save);
 };
 form.onsubmit=async event=>{
  event.preventDefault();
  const btn=form.querySelector('[type=submit]');
  try{
   const draft=read();
   if(!confirm(uiText('Diese Preise auf der Homepage veröffentlichen? Bestehende Lizenzen bleiben unverändert.')))return;
   btn.disabled=true;
   const result=await save(draft);
   if(form.isConnected)mountPrices(form,result,esc,save);
  }catch(err){feedback.textContent=err.message;}finally{btn.disabled=false;}
 };
 preview();
}

export const termsFor=(admin,company)=>admin.subscriptions.find(p=>p.planId===company.planId&&p.id===company.id)?.terms;
export function licenceOptions(admin,company){
 const current=termsFor(admin,company);
 return [
  ...(current?[[company.planId,current.name+' · '+uiText('Bisherige Konditionen behalten')]]:[]),
  ...admin.pricing.packages.map(p=>['price:'+p.id,p.name+' · '+money(p.price)]),
  ['price:custom',admin.pricing.custom.name],
  ...admin.plans.map(p=>[p.id,p.name+' · '+uiText(p.id===demoPlan.id?'Alle Werkzeuge':'Intern')])
 ];
}
export function wireLicence(form,admin,company,esc){
 const c=admin.pricing,old=termsFor(admin,company);
 const box=form.querySelector('#contract'),{planId:picker,seats}=form.elements;
 const pricing=()=>picker.value.startsWith('price:');
 const choice=()=>({revision:c.revision,packageId:picker.value.slice(6),users:seats.valueAsNumber,
  annual:form.elements.billing?.value==='year',modules:selected(box)});
 function show(q){
  box.querySelector('.contract-summary').innerHTML=`<strong translate="no">${esc(q.name)} · ${money(q.total)}</strong>
   <span>${q.annual?'pro Jahr im Voraus':'pro Monat'}</span> · ${q.seats} <span>Benutzerplätze</span>
   <p class="muted small">${q.modules.map(k=>`<span>${toolNames[k]}</span>`).join(' · ')}</p>`;
 }
 function update(){
  if(!pricing())return;
  const {packageId,users,annual,modules}=choice();
  try{show(quote(c,packageId,users,annual,modules));}
  catch(error){box.querySelector('.contract-summary').textContent=error.message;}
 }
 let nonDemoEnd=form.elements.endsOn.value,trialEnd='';
 function setup(initial){
  const retain=old&&picker.value===company.planId;
  form.elements.startsOn.onchange=form.elements.endsOn.onchange=null;
  seats.readOnly=Boolean(retain);
  seats.parentElement.firstChild.textContent=uiText(pricing()?'Gewünschte Benutzerplätze':'Benutzerplätze');
  const demo=picker.value===demoPlan.id;
  box.hidden=!retain&&!pricing()&&!demo;
  const end=form.elements.endsOn;
  if(!demo&&form.elements.trialDays){
   trialEnd=end.value;end.value=nonDemoEnd;
  }
  if(demo){
   nonDemoEnd=end.value;
   if(!initial)end.value=trialEnd||demoEnd(form.elements.startsOn.value);
   demoDuration(form,box);
  }else if(retain){
   seats.value=old.seats;
   box.innerHTML='<div class="contract-summary"></div><p class="muted small">Für Änderungen ein neues Paket auswählen.</p>';
   show(old);
  }else if(pricing()){
   if(!initial&&old&&Number(seats.value)===old.seats)seats.value=old.users;
   const isCustom=picker.value==='price:custom';
   const annual=form.elements.billing?.value??(old?.annual?'year':'month');
   box.innerHTML=`<label>Zahlungsweise<select name="billing"><option value="month">Monatlich</option><option value="year">Jährlich im Voraus (−${c.discount} %)</option></select></label>
    ${isCustom?moduleFields(old?.modules||[]):''}<div class="contract-summary" aria-live="polite"></div>`;
   form.elements.billing.value=annual;
   update();
  }else{
   box.replaceChildren();
   if(!initial)seats.value=company.planId===picker.value?company.seats:admin.plans.find(p=>p.id===picker.value)?.seats;
  }
 }
 picker.onchange=()=>setup(false);
 seats.oninput=box.oninput=update;
 setup(true);
 return ()=>{
  const previous=company.id?{previousPlanId:company.planId}:{};
  if(!pricing())return {...previous,planId:picker.value,seats:seats.valueAsNumber};
  const request=choice();
  quote(c,request.packageId,request.users,request.annual,request.modules);
  return {...previous,subscription:request};
 };
}
