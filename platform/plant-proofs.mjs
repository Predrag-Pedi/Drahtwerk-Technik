import {api,can,account} from './client.mjs';
import {canSign,signingPath} from './proof-images.mjs';
import {confirmMessage as confirm,uiText} from '../ui/locale-text.mjs';
import {assemblyDetails,baseStandard,blankMeasurement,checks,fieldLabels,maxLength,measurements,methodsFor,orderProofStatus,proofKinds,proofStatus,proofTitles,proofsFor,results,rowComplete} from './proof-model.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const tone=s=>s.failed?'failed':s.signed?'done':s.complete?'unsigned':'pending';
const label=s=>s.signed?'Unterschrieben':s.failed?'Nicht erfüllt':s.complete?'Ausgefüllt':'Offen';
const options=(items,value)=>Object.entries(items).map(([key,title])=>`<option value="${key}" ${value===key?'selected':''}>${esc(title)}</option>`).join('');

export function proofBadge(order,i){
 if(!order.plants?.length)return '';
 const s=orderProofStatus(order);
 const hint=s.missing.map(k=>uiText(proofTitles[k])).join(' · ');
 return `<br><button type="button" class="proof-flag ${s.failed?'failed':s.open?'pending':s.unsigned?'unsigned':'done'}" data-proof-open="${i}" title="${esc(hint)}">
  ${s.failed?'<span>Mangel festgestellt</span> · ':''}${s.open?`<span>Unterlagen offen</span> <b>${s.open}</b>`:''}${s.open&&s.unsigned?' · ':''}${s.unsigned?`<span>Unterschrift ausstehend</span> <b>${s.unsigned}</b>`:''}${!s.open&&!s.unsigned?'<span>Unterschrieben</span>':''}</button>`;
}

export function mountProofs(root,order,onSave){
 root.hidden=!order.plants?.length;
 if(root.hidden)return;
 root.innerHTML=`<div class="proof-title-line"><h3>Anlagennachweise</h3><button type="button" data-dossier>Anlagendokumentation exportieren</button></div>${order.plants.map((plant,i)=>{
  const state=proofStatus(proofsFor(order,plant),plant);
  return `<div class="proof-plant"><div><strong translate="no">${esc(plant.name||'Anlage '+(i+1))}</strong>
   ${plant.typeNumber?`<small>Typennummer <b translate="no">${esc(plant.typeNumber)}</b></small>`:''}</div>
   ${proofKinds.map(k=>`<button type="button" data-plant="${i}" data-proof="${k}"><span>${proofTitles[k]}</span>
    <b class="proof-state ${tone(state[k])}">${label(state[k])}</b><small>Rev. ${proofsFor(order,plant).versions?.[k]||1}</small></button>`).join('')}</div>`;
 }).join('')}`;
 root.onclick=e=>{
  if(e.target.closest('[data-dossier]'))return import('./dossier.mjs').then(m=>m.openDossier(order));
  const b=e.target.closest('[data-plant]');
  if(b)editProofs(order,Number(b.dataset.plant),b.dataset.proof,onSave);
 };
}

function editProofs(order,index,kind,onSave){
 const editable=can('orders',true),plant=order.plants[index],forms=structuredClone(proofsFor(order,plant));
 const url='/company/orders/'+encodeURIComponent(order.id)+'/proofs';
 const dialog=document.createElement('dialog');
 dialog.className='document-dialog proof-editor';dialog.dataset.uiText='';
 dialog.setAttribute('aria-labelledby','proofTitle');
 document.body.append(dialog);
 const $=selector=>dialog.querySelector(selector);
 let busy=false,dirty=false,openCommon=!forms.common.productStandard,release=false,templates=null;
 const userName=account?.user?.name?.trim();
 const touched=new Set();
 function prefill(){
  if(!templates?.signature||!userName||touched.has(kind)||forms[kind].person)return;
  forms[kind].person=userName;
  const input=$(`[data-field="${kind}.person"]`);
  if(input)input.value=userName;
 }
 function switchKind(next){
  // Opening a tab alone must not assign a colleague's unedited checks to me.
  if(!touched.has(kind)&&!proofsFor(order,plant)[kind].person)forms[kind].person='';
  kind=next;prefill();draw();
 }
 async function refreshTemplates(){
  if(!canSign()||busy||!dialog.open)return;
  try{
   const result=await api(signingPath);
   if(!dialog.open||busy)return;
   templates=result;prefill();statuses();
  }catch(error){if(dialog.open)feedback(error.message,true);}
 }
 const guard=e=>{if(dirty||busy){e.preventDefault();e.returnValue='';}};
 window.addEventListener('beforeunload',guard);
 function close(){
  if(busy||dirty&&!confirm('Ungespeicherte Änderungen an den Nachweisen verwerfen?'))return;
  window.removeEventListener('beforeunload',guard);
  window.removeEventListener('focus',refreshTemplates);
  dialog.close();dialog.remove();
 }
 dialog.oncancel=e=>{e.preventDefault();close();};
 function field(section,key,extra='',title=fieldLabels[key]){
  const value=forms[section][key],area=['notes','additional','legislation'].includes(key);
  const attrs=`data-field="${section}.${key}" maxlength="${maxLength(key)}" ${extra}`;
  return `<label class="${area?'proof-wide':''}">${title}${area?
   `<textarea ${attrs} rows="2">${esc(value)}</textarea>`:
   `<input ${attrs} type="${['manufactured','date'].includes(key)?'date':'text'}" value="${esc(value)}">`}</label>`;
 }
 function common(){
  const f=(k,attrs)=>field('common',k,attrs);
  return `<details class="proof-group" ${openCommon?'open':''} id="proofCommon"><summary>Anlagendaten für alle drei Dokumente</summary>
   <p translate="no">${esc([order.customer,plant.type,assemblyDetails(plant)].filter(Boolean).join(' · '))}</p>
   <div class="proof-fields">
    ${f('maker')}${f('address')}${f('description')}${plant.typeNumber?'':f('identifier')}
    ${f('manufactured')}${f('productStandard','list="proofStandards" placeholder="SN EN IEC 61439-X mit Ausgabejahr"')}
    <datalist id="proofStandards"><option value="SN EN IEC 61439-2:2021">Energie-Schaltgerätekombination</option>
     <option value="SN EN IEC 61439-3:">Installationsverteiler für Laien</option>
     <option value="SN EN IEC 61439-5:">Öffentliches Energieverteilungsnetz</option></datalist>
    ${f('ratedCurrent')}${f('voltage')}${f('frequency')}${f('ip')}${f('additional')}
   </div>
   <p>Grundlage ist ${baseStandard}. Die Fachperson prüft den zutreffenden Produktteil, Ausgabestand und ergänzende Anforderungen.</p>
  </details>`;
 }
 function checklist(){
  const design=kind==='design';
  return `<section class="proof-group"><h3>${design?'10 · Nachweis der Konstruktion':'11 · Prüfung der gefertigten Anlage'}</h3>
   <p>${design?'Je Prüfpunkt das zulässige Verfahren und den Beleg angeben. Systemnachweise auf die konkrete Ausführung prüfen.':'Ergebnisse einzeln erfassen. Messungen oder ein externes Protokoll zu 11.9 ergänzen.'} Nicht anwendbare Punkte begründen.</p>
   ${checks[kind].map(([section,name,hint],i)=>{
    const path=kind+'.rows.'+i,r=forms[kind].rows[i],items=section==='11.9'?{open:results.open,pass:results.pass,fail:results.fail}:results;
    return `<div class="proof-check ${design?'design':''}" data-check="${i}">
     <div><strong>${section} · <span>${name}</span></strong>${hint?`<small>${hint}</small>`:''}</div>
     ${design?`<label>Verfahren<select data-field="${path}.method">${options({'':'Auswählen',...methodsFor(section)},r.method)}</select></label>`:''}
     <label>Ergebnis<select data-field="${path}.result">${options(items,r.result)}</select></label>
     <label>${design?'Beleg / Begründung':'Vermerk / Begründung'}<input data-field="${path}.reference" maxlength="300" value="${esc(r.reference)}"></label></div>`;
   }).join('')}</section>`;
 }
 function measured(){
  const rows=forms.routine.measurements;
  return `<section class="proof-group"><h3>11.9 · Messwerte</h3>
   <p>Die alternative Messung mit Gleichspannung nur bei erfüllten Normvoraussetzungen verwenden.</p>
   ${rows.map((row,i)=>{
    const path='routine.measurements.'+i;
    const input=k=>`<label>${fieldLabels[k]}<input data-field="${path}.${k}" maxlength="160" value="${esc(row[k])}"></label>`;
    return `<div class="proof-measure">${input('circuit')}<label>Verfahren<select data-field="${path}.method">${options({'':'Auswählen',...measurements},row.method)}</select></label>
     ${input('testVoltage')}${input('reading')}${input('instrument')}
     ${editable?`<button type="button" data-remove="${i}" aria-label="Messung entfernen">×</button>`:''}</div>`;
   }).join('')}
   <div class="proof-measure-actions">${editable&&rows.length<80?'<button type="button" data-act="add">+ Messung</button>':''}${field('routine','protocol')}</div></section>`;
 }
 function signature(){
  const declaration=kind==='declaration';
  const f=(...args)=>field(kind,...args);
  return `<section class="proof-group"><h3>${declaration?'Erklärung des Herstellers':'Prüfung und Beilagen'}</h3>
   ${declaration?`<p>Die unterzeichnende Person erklärt in alleiniger Verantwortung des Herstellers die Übereinstimmung mit den aufgeführten Vorschriften. Geltungsbereich und technische Unterlagen vor der Freigabe prüfen.</p>
    <p>Schweiz · NEV (SR 734.26), Art. 8 und gegebenenfalls VEMV (SR 734.5)</p>
    ${editable?'<div class="proof-laws"><button type="button" data-law="NEV (SR 734.26)">+ NEV</button><button type="button" data-law="VEMV (SR 734.5)">+ VEMV</button></div>':''}`:''}
   <div class="proof-fields">
    ${declaration?f('legislation','placeholder="Zutreffende Vorschriften mit Fundstelle eintragen"'):''}
    ${f('person','',declaration?'Unterzeichnende Person':'Prüfperson')}
    ${declaration?f('role')+f('signAddress','placeholder="Sonst gilt die Herstelleradresse"'):''}
    ${f('place')}${f('date')}${f('notes')}
   </div>
   ${declaration?`<label class="proof-release"><input type="checkbox" data-field="declaration.confirmed" ${forms.declaration.confirmed?'checked':''}>
    <span>Ich habe die Unterlagen geprüft und gebe die Erklärung zur Unterschrift frei.</span></label>
    <p>Beide Nachweise müssen vollständig sein. Jede Änderung hebt die Freigabe auf.</p>`:
    '<p>Prüfberichte und Berechnungen separat beilegen.</p>'}
   <div id="proofSigning"></div>
  </section>`;
 }
 function signing(s){
  const block=$('#proofSigning'),signed=forms[kind].signed;
  let content='';
  if(signed){
   const when=new Date(signed.at).toLocaleString('de-CH',{timeZone:'Europe/Zurich',dateStyle:'medium',timeStyle:'short'});
   content=`<div><strong>Unterschrieben</strong><p translate="no">${esc(signed.name)} · ${esc(when)}</p>
    ${signed.stamped?'<span>Mit Firmenstempel</span>':''}</div>`;
  }else if(templates?.signature){
   const own=forms[kind].person.trim()===userName;
   content=`<div><strong>Meine Unterschrift</strong><p translate="no">${esc(userName)}</p>
    <p>${own?(templates.stamp?'Deine Unterschrift und der Firmenstempel werden eingesetzt.':'Deine Unterschrift wird ohne Firmenstempel eingesetzt.'):'Du kannst nur mit deinem eigenen Namen unterschreiben.'}</p></div>
    <button type="button" class="document-primary" data-act="sign" ${own&&s.complete?'':'disabled'}>Speichern &amp; unterschreiben</button>`;
  }else if(templates){
   content='<span>Auf Papier unterschreiben oder eine eigene Unterschrift hinterlegen.</span><a href="/portal.html?section=personal" target="_blank" rel="noopener">Unterschrift hinterlegen</a>';
  }
  if(!signed&&templates?.pending){
   const prompt='<a href="/portal.html?section=personal" target="_blank" rel="noopener">Vorgeschlagene Unterschrift in «Mein Konto» prüfen</a>';
   content=templates.signature?content+prompt:prompt;
  }
  if(block.dataset.content!==content){block.innerHTML=content;block.dataset.content=content;}
  block.hidden=!content;
 }
 function statuses(){
  const state=proofStatus(forms,plant),s=state[kind];
  for(const k of proofKinds){
   const mark=$(`[data-kind="${k}"] b`);
   mark.className='proof-state '+tone(state[k]);mark.textContent=label(state[k]);
  }
  if(kind==='declaration')$('[data-field="declaration.confirmed"]').disabled=!s.ready||!editable;
  else forms[kind].rows.forEach((r,i)=>{
   const row=$(`[data-check="${i}"]`);
   row.dataset.result=r.result==='fail'?'fail':rowComplete(r,kind,i)?'pass':'open';
  });
  const issues=$('#proofIssues');
  issues.hidden=s.complete;
  issues.querySelector('ul').innerHTML=s.issues.map(v=>`<li>${esc(v)}</li>`).join('');
  $('#proofVersion').textContent='Rev. '+(forms.versions?.[kind]||1);
  $('#proofHistory').hidden=!(forms.versions?.[kind]>1);
  signing(s);
  $('#proofHint').textContent=s.signed?'Unterschrieben':s.failed?'Mangel festgestellt':s.complete?'Bereit zur Unterschrift':'Als Entwurf gekennzeichnet';
  $('#proofHint').className='proof-state '+tone(s);
 }
 function draw(){
  dialog.innerHTML=`<div class="proof-editor-head">
   <div class="proof-heading"><div><small translate="no">${esc([order.number,order.project,plant.typeNumber].filter(Boolean).join(' · '))}</small>
    <h2 id="proofTitle" translate="no">${esc(plant.name||'Anlage '+(index+1))}</h2></div>
    <button type="button" data-act="close">Schliessen</button></div>
   <select class="proof-mobile-choice" aria-label="Anlagennachweise">${options(proofTitles,kind)}</select>
   <div class="proof-tabs" role="group" aria-label="Anlagennachweise">${proofKinds.map(k=>`<button type="button" data-kind="${k}" aria-pressed="${k===kind}">${proofTitles[k]} <b></b></button>`).join('')}</div>
   </div>
   <div class="proof-scroll">
    <div class="proof-version"><strong id="proofVersion"></strong> <button id="proofHistory" type="button" data-act="history">Frühere Unterschriften</button></div>
    <fieldset ${editable?'':'disabled'}>${common()}${kind==='declaration'?'':checklist()}${kind==='routine'?measured():''}${signature()}</fieldset>
    <details id="proofIssues" class="proof-group"><summary>Was fehlt noch?</summary><ul></ul></details>
   </div>
   <div class="proof-bottom"><div class="proof-info"><span id="proofHint"></span><span role="status" id="proofFeedback"></span></div>
    <div class="proof-tools">
     <select aria-label="Ausgabe" id="proofSelection"><option value="current">Dieses Dokument</option><option value="all">Alle drei Dokumente</option></select>
     <button type="button" data-act="pdf">PDF herunterladen</button><button type="button" data-act="print">Drucken</button>
     ${editable?'<button type="button" class="document-primary" data-act="save">Speichern</button>':''}
    </div></div>`;
  statuses();
  if(dirty)feedback('Ungespeicherte Änderungen');
 }
 function feedback(text,error=false){
  const out=$('#proofFeedback');
  out.textContent=text;out.classList.toggle('failed',error);
 }
 function modified(confirmed=false,shared=false){
  touched.add(kind);
  for(const k of proofKinds)if(shared||k===kind||k==='declaration')delete forms[k].signed;
  const revoked=forms.declaration.confirmed&&!confirmed;
  dirty=true;
  if(!confirmed){
   const check=$('[data-field="declaration.confirmed"]');
   forms.declaration.confirmed=false;release=false;
   if(check)check.checked=false;
  }
  statuses();feedback(revoked?'Freigabe aufgehoben. Bitte erneut prüfen.':'Ungespeicherte Änderungen');
 }
 dialog.oninput=e=>{
  const el=e.target,path=el.dataset.field;
  if(el.matches('.proof-mobile-choice')){
   openCommon=$('#proofCommon').open;switchKind(el.value);$('.proof-mobile-choice').focus({preventScroll:true});return;
  }
  if(!editable||!path)return;
  const parts=path.split('.'),key=parts.pop();
  const obj=parts.reduce((o,k)=>o[k],forms);
  obj[key]=el.type==='checkbox'?el.checked:el.value;
  if(key==='confirmed')release=el.checked;
  modified(key==='confirmed',parts[0]==='common');
 };
 async function save(sign,invalidate){
  const result=await api(url,{method:'PATCH',body:{revision:order._revision,plantRevision:order.proofEdits?.[index]||0,plantId:plant.id,value:forms,release,sign,invalidate}});
  order={...result.value,_revision:result.revision};
  Object.assign(forms,structuredClone(proofsFor(order,plant)));dirty=false;release=false;
  touched.clear();
  onSave(order);statuses();feedback(sign?'Dokument unterschrieben.':'Anlagennachweise gespeichert.');
 }
 dialog.onclick=async e=>{
  const button=e.target.closest('button');
  if(!button||busy)return;
  const {act,kind:next,remove}=button.dataset;
  openCommon=$('#proofCommon').open;
  if(act==='close')return close();
  if(act==='history')return (await import('./dossier.mjs')).openDossier(order,{plant,kind});
  if(next){
   switchKind(next);$(`[data-kind="${kind}"]`).focus({preventScroll:true});return;
  }
  if(editable&&button.dataset.law){
   const box=$('[data-field="declaration.legislation"]');
   if(!box.value.includes(button.dataset.law)){
    const next=[box.value.trim(),button.dataset.law].filter(Boolean).join('\n');
    if(next.length>box.maxLength)return feedback('Bitte die Eingaben in den Anlagennachweisen prüfen.',true);
    box.value=next;box.dispatchEvent(new Event('input',{bubbles:true}));
   }
   box.focus();return;
  }
  if(editable&&(act==='add'||remove!==undefined)){
   const list=forms.routine.measurements,top=$('.proof-scroll').scrollTop;
   if(remove!==undefined){
    if(Object.values(list[remove]).some(Boolean)&&!confirm('Diese Messung entfernen?'))return;
    list.splice(Number(remove),1);
   }else list.push(blankMeasurement());
   modified();draw();$('.proof-scroll').scrollTop=top;
   const focus=act==='add'?$(`[data-field="routine.measurements.${list.length-1}.circuit"]`):$('[data-act="add"]');
   focus?.focus();return;
  }
  if(!['pdf','print','save','sign'].includes(act))return;
  const output=act==='pdf'||act==='print';
  const prior=proofsFor(order,plant);
  const pending=dirty||forms[kind].person!==prior[kind].person;
  if(pending&&output&&!confirm('Änderungen vor der Ausgabe speichern?'))return;
  const invalidate=proofKinds.some(k=>prior[k].signed&&!forms[k].signed);
  if(invalidate&&!confirm('Die Änderungen entfernen die betroffenen Unterschriften und Stempel. Änderungen speichern?'))return;
  let sign;
  if(act==='sign'){
   if(!templates?.signature||!confirm('Dieses Dokument mit meiner hinterlegten Unterschrift bestätigen?'))return;
   sign={kind,signature:templates.signature,stamp:templates.stamp};
  }
  busy=true;dialog.inert=true;
  try{
   if(editable&&(pending||!output))await save(sign,invalidate);
   if(!output)return;
   feedback('PDF wird erstellt …');
   const {outputProofs}=await import('./proof-output.mjs');
   await outputProofs(order,plant,$('#proofSelection').value==='all'?'all':kind,act);
   feedback(act==='print'?'Druckansicht geöffnet.':'PDF erstellt.');
  }catch(error){feedback(error.message,true);}
  finally{busy=false;dialog.inert=false;}
 };
 draw();dialog.showModal();
 window.addEventListener('focus',refreshTemplates);refreshTemplates();
}
