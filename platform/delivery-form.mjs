import {api,can} from './client.mjs';
import {swissDay} from './model.mjs';
import {deliveryProgress,addressText,splitLocation,pockets} from './delivery-model.mjs';
import {attachCustomerPicker} from './customer-picker.mjs';
import {leaderText} from './project-leader-picker.mjs';
import {icon} from './tool-icons.mjs';

const recipientKeys=['customer','contact','extra','street','postcode','city','country'];

export async function editDelivery(order,{modal,display,onChange,esc,label,base}){
 const series=await api('/company/numbering/delivery',{timeoutMs:15000});
 if(series.choose&&!series.leaders.length)throw Error('Kein passender Projektleiter. Bitte die Nummern unter «Mitarbeitende» prüfen.');
 const {delivered,total,count}=deliveryProgress(order||{});
 const ui=modal(),{show,find,run}=ui;
 const address=splitLocation(order?.address||order?.recipientAddress||'');
 const lookup=can('customers');
 const field=(name,title,size,value='',placeholder='')=>`<label><span>${title}</span><input type="text" name="${name}" maxlength="${size}" value="${esc(value)}" placeholder="${placeholder}" autocomplete="off"></label>`;
 const plants=order?`<section>
   <div class="dispatch-sub"><h3>Anlagen auswählen</h3><label><input type="checkbox" data-all>Alle offenen</label></div>
   <div class="dispatch-choices">${order.plants.map(p=>`<label class="dispatch-plant">
    <input name="plants" type="checkbox" value="${esc(p.id)}" ${delivered.has(p.id)?'disabled':''}>${label(p)}
    ${delivered.has(p.id)?'<small>Bereits geliefert</small>':''}</label>`).join('')}</div></section>`:'';
 show(order?`<span translate="no">${esc(order.number)} · ${esc(order.project)}</span>`:'Ohne Auftrag',order?'Lieferung erstellen':'Neuer Lieferschein',`
  <div class="slip-editor">
   <div class="slip-fields">
    <div class="dispatch-fields">
     <label>Lieferdatum<input type="date" name="date" required value="${esc(order?.deliveryDate||swissDay())}"></label>
     ${!order?field('reference','Referenz (optional)',200,'','z. B. Bestellnummer'):''}
     ${series.choose?`<label>Projektleiter<select name="leaderId" required><option value="">Bitte auswählen …</option>${series.leaders.map(l=>`<option translate="no" value="${esc(l.id)}">${esc(leaderText(l))}</option>`).join('')}</select></label>`:''}
    </div>
    <section>
     <h3>Empfänger</h3>
     ${lookup?'<small>Im Kundenstamm suchen oder direkt eingeben. Änderungen gelten nur für diesen Lieferschein.</small>':''}
     <div class="dispatch-fields">
      ${field('customer','Firma / Kundenname',100,order?.customer,lookup?'Firma suchen oder eingeben':'')}
      ${field('contact','Kontaktperson',100,order?.contact,lookup?'Kontakt suchen oder eingeben':'')}
      ${field('street','Strasse / Nr.',100,address.street)}
      ${field('extra','Adresszusatz (optional)',80,address.extra)}
     </div>
     <div class="slip-places">${field('postcode','PLZ',12,address.postcode)}${field('city','Ort',70,address.city)}${field('country','Land',56,address.country)}</div>
    </section>
    ${plants}
    <section>
     <div class="dispatch-sub"><h3>${order?'Zusätzliche Positionen':'Positionen'}</h3>
      <button type="button" data-add>${icon('plus')}Position hinzufügen</button></div>
     <div data-lines></div>
     <datalist id="slipUnits"><option value="Stk."><option value="m"><option value="Set"><option value="Paar"><option value="kg"><option value="Rolle"><option value="Paket"></datalist>
    </section>
    <label>Bemerkung auf dem Lieferschein (optional)<textarea name="notes" maxlength="2000" rows="2"></textarea></label>
   </div>
   <aside class="slip-options">
    <h3>Versand & Empfang</h3>
    <label>Sichttasche<select name="format">${Object.entries(pockets).map(([key,p])=>`<option value="${key}" ${key===(order?'none':'dl')?'selected':''}>${p.name}</option>`).join('')}</select></label>
    <div class="slip-preview">
     <div class="slip-paper" aria-hidden="true"><i></i><i></i><b></b></div>
     <div><small>Lieferadresse</small><div translate="no" data-address></div></div>
    </div>
    <small data-fold></small>
    <fieldset><legend>Empfangsbestätigung</legend>
     <label><input type="radio" name="signature" value="no" ${order?'':'checked'}><span>Ohne Unterschrift<small>Direkt drucken und beilegen</small></span></label>
     <label><input type="radio" name="signature" value="yes" ${order?'checked':''}><span>Mit Unterschrift<small>Vor Ort auf dem Gerät unterschreiben</small></span></label>
    </fieldset>
   </aside>
  </div>`,
  `${order?`<span class="dispatch-count" aria-live="polite"><b>0</b> <span>von</span> ${total-count} <span>ausgewählt</span></span>`:'<button type="button" data-dismiss>Abbrechen</button>'}
   <button class="dispatch-primary" type="submit">${icon('file')}Lieferschein erstellen</button>`);
 const form=find('form'),el=name=>form.elements.namedItem(name);
 const boxes=[...form.querySelectorAll('[name=plants]:enabled')],all=find('[data-all]');
 const selected=()=>boxes.filter(b=>b.checked).map(b=>b.value);
 const recipient=()=>Object.fromEntries(recipientKeys.map(k=>[k,el(k).value.trim()]));
 const lines=find('[data-lines]');
 function update(){
  if(all){
   const n=selected().length;
   all.checked=n===boxes.length;all.indeterminate=!!n&&!all.checked;
   find('.dispatch-count b').textContent=n;
  }
  const r=recipient(),format=el('format').value;
  const pocket=pockets[format];
  find('[data-address]').textContent=[r.customer,r.contact,addressText(r)].filter(Boolean).join('\n')||'–';
  const paper=find('.slip-paper'),box=paper.querySelector('b');
  paper.dataset.pocket=format;
  if(pocket.address){
   const {x,y,width,height}=pocket.address;
   // C6 goes into the pouch in landscape orientation after folding.
   const [left,top,w,h]=pocket.vertical?[y,pocket.folds[0]-x-width,height,width]:[x,y,width,height];
   Object.assign(box.style,{left:left/210*100+'%',top:top/297*100+'%',width:w/210*100+'%',height:h/297*100+'%'});
  }else box.removeAttribute('style');
  find('[data-fold]').textContent=pocket.hint||'A4 ohne Falzmarken';
  for(const key of ['street','postcode','city'])el(key).required=format!=='none';
  el('customer').required=!r.contact;
  find('[type=submit]').disabled=order?!selected().length:!lines.children.length;
  find('[data-add]').disabled=lines.children.length>=100;
 }
 function addLine(focus=true){
  const row=document.createElement('div');
  row.className='slip-item';
  row.innerHTML=`<label>Bezeichnung<textarea name="description" rows="1" maxlength="500" placeholder="Artikel oder Beschreibung" required></textarea></label>
   <label>Menge<input type="number" min="0.001" max="999999" step="0.001" inputmode="decimal" name="quantity" value="1" required></label>
   <label>Einheit<input name="unit" list="slipUnits" maxlength="16" value="Stk." required></label>
   <button type="button" aria-label="Position entfernen">${icon('x')}</button>`;
  row.querySelector('button').onclick=()=>{row.remove();update();};
  lines.append(row);
  if(focus)row.querySelector('textarea').focus();
  update();
 }
 find('[data-add]').onclick=()=>addLine();
 if(all)all.onchange=()=>boxes.forEach(b=>b.checked=all.checked);
 if(!order)addLine(false);
 attachCustomerPicker({customer:el('customer'),contact:el('contact'),searchAllContacts:true,apply:(snapshot,person)=>{
  for(const key of recipientKeys)el(key).value=(key==='customer'||key==='contact'?snapshot[key]:person[key])||'';
  update();
 }});
 form.onchange=update;
 form.oninput=e=>{if(e.target!==all)update();};
 update();
 form.onsubmit=e=>{
  e.preventDefault();
  const items=[...lines.children].map(row=>({
   description:row.querySelector('textarea').value,quantity:row.querySelector('[name=quantity]').valueAsNumber,unit:row.querySelector('[name=unit]').value
  }));
  const body={date:el('date').value,recipient:recipient(),items,notes:el('notes').value,format:el('format').value,
   requiresSignature:el('signature').value==='yes',leaderId:el('leaderId')?.value||'',
   ...(order?{revision:order._revision,plantIds:selected()}:{reference:el('reference').value})};
  run(async()=>{
   const result=await api(base(order?.id),{method:'POST',body});
   onChange(result);
   display(ui,order?.id,result,onChange,'',true);
  });
 };
}
