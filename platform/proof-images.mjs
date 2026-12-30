import {api,account,can} from './client.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';
import {prepareScan} from './proof-scan.mjs';

export const signingPath='/company/orders/signing';
export const canSign=()=>Boolean(account?.company&&!account.support&&can('orders',true));
export const canPrepareSignature=()=>canSign()&&account.user.role==='admin';
export const signatureStates={active:'Unterschrift aktiv',pending:'Bestätigung ausstehend',none:'Keine Unterschrift'};

export function mountProofImage(parent,kind,{employee,onChange}={}){
 const stamp=kind==='stamp',personal=kind==='signature',proposal=kind==='proposals';
 const reportOnly=(personal||stamp&&account?.user?.role==='admin')&&can('reports',true)&&!account?.support&&account?.company?.profile?.documentLayout?.reportSignature;
 if(!canSign()&&!reportOnly||proposal&&(!canPrepareSignature()||!employee?.enabled||employee.id===account.user.id))return;
 const path=signingPath+'/'+kind+(proposal?'/'+encodeURIComponent(employee.id):'');
 const card=document.createElement('section');
 card.className='card proof-template';card.dataset.uiText='';
 const title=stamp?'Firmenstempel':personal?'Meine Unterschrift':'Unterschrift vorbereiten';
 const intro=stamp?'Beim Unterschreiben eines Anlagennachweises wird der Firmenstempel automatisch ergänzt.':
  personal?'Nur du kannst diese Vorlage zum Unterschreiben deiner Dokumente verwenden. Das Bild ist keine qualifizierte elektronische Signatur.':
  'Die Person prüft das Bild unter «Mein Konto». Erst nach ihrer Bestätigung kann sie damit unterschreiben.';
 card.innerHTML=`<h2>${title}</h2><p class="muted">${intro}</p>
  ${proposal?'<p class="proof-admin-state" hidden></p>':''}
  ${personal?`<section class="proof-review" hidden>
    <h3>Unterschrift zur Bestätigung</h3>
    <p>Deine Firma hat dieses Bild für dich hinterlegt. Bestätige es nur, wenn es deine Unterschrift ist.</p>
    <img alt="Vorgeschlagene Unterschrift">
    <p class="proof-replace" hidden>Bei Bestätigung ersetzt das Bild deine bisherige Vorlage. Unterschriebene Dokumente bleiben unverändert.</p>
    <div><button class="primary" type="button" data-review="accept">Unterschrift bestätigen</button>
     <button type="button" data-review="reject">Ablehnen</button></div>
   </section>`:''}
  <p class="proof-caption" hidden></p>
  <img class="proof-picture" hidden alt="${title}">
  <label>Bild auswählen<input type="file" accept="image/png,image/jpeg,image/webp" disabled></label>
  <p class="muted small">PNG, JPEG oder WebP bis 5 MB. Am besten auf weissem Papier scannen. Nur das benötigte Motiv hochladen.</p>
  <label class="check proof-clean" hidden><input type="checkbox">Papierhintergrund entfernen und Ränder zuschneiden</label>
  <div><button class="primary" type="button" data-upload disabled>${stamp?'Stempel speichern':proposal?'Zur Bestätigung hinterlegen':'Unterschrift speichern'}</button>
   <button type="button" data-cancel hidden>Auswahl verwerfen</button>
   <button type="button" data-remove hidden>${proposal?'Vorschlag zurückziehen':'Entfernen'}</button></div>
  <p role="status"></p>`;
 parent.append(card);
 const $=selector=>card.querySelector(selector);
 const file=$('input[type=file]'),img=$('.proof-picture'),out=$('[role=status]'),caption=$('.proof-caption');
 const save=$('[data-upload]'),remove=$('[data-remove]'),cancel=$('[data-cancel]'),clean=$('.proof-clean input');
 const review=$('.proof-review');
 let current,scan;
 function note(message,error=false){
  out.textContent=message;out.classList.toggle('error',error);
 }
 function showPicture(el,src){
  if(src)el.src=src;else el.removeAttribute('src');
  el.hidden=!src;
 }
 function chosen(){
  return clean.checked&&scan?.cleaned?scan.cleaned:scan?.original;
 }
 function refresh(message='',error=false){
  const source=chosen()||current?.image;
  showPicture(img,source);
  caption.hidden=!source;
  caption.textContent=scan?'Vorschau':'Aktuelle Vorlage';
  if(review){
   review.hidden=!current?.proposal||Boolean(scan);
   showPicture(review.querySelector('img'),current?.proposal?.image);
   review.querySelector('.proof-replace').hidden=!current?.image;
  }
  if(proposal&&current){
   const state=$('.proof-admin-state');
   state.hidden=false;
   state.textContent=current.id?'Ein Vorschlag wartet auf Bestätigung. Ein neuer Upload ersetzt diesen Vorschlag.':
    current.active?'Eine Unterschrift ist aktiv. Sie bleibt bis zur Bestätigung des neuen Bildes gültig.':'Keine Unterschrift';
  }
  $('.proof-clean').hidden=!scan?.cleaned;
  file.disabled=!current;save.disabled=!scan;cancel.hidden=!scan;
  remove.hidden=!current?.id||Boolean(scan);
  note(message,error);
 }
 function clearScan(){
  scan=null;file.value='';clean.checked=false;
 }
 async function send(method,body,message){
  card.inert=true;
  try{
   current=await api(path,{method,body});
   clearScan();refresh(message);
   onChange?.(current);
  }catch(e){refresh(e.message,true);}
  finally{card.inert=false;}
 }
 save.onclick=()=>send('PUT',{id:current.id,image:chosen()},proposal?'Zur Bestätigung hinterlegt.':'Vorlage gespeichert.');
 remove.onclick=()=>{
  if(!confirmMessage(proposal?'Den noch offenen Unterschriftsvorschlag zurückziehen?':'Vorlage entfernen? Bereits unterschriebene Unterlagen behalten ihr bisheriges Bild.'))return;
  return send('PUT',{id:current.id,image:null},proposal?'Vorschlag zurückgezogen.':'Vorlage entfernt.');
 };
 if(review)review.onclick=e=>{
  const action=e.target.dataset.review;
  if(!action||!current?.proposal)return;
  const accept=action==='accept';
  if(!confirmMessage(accept?'Dieses Bild als meine persönliche Unterschrift übernehmen?':'Vorgeschlagene Unterschrift ablehnen?'))return;
  return send('PATCH',{id:current.id,proposalId:current.proposal.id,accept},accept?'Unterschrift bestätigt.':'Vorschlag abgelehnt.');
 };
 cancel.onclick=()=>{clearScan();refresh();};
 clean.onchange=()=>refresh('Vorschau vor dem Speichern prüfen.');
 file.onchange=async()=>{
  const selected=file.files[0];
  if(!selected)return;
  card.inert=true;
  try{
   scan=await prepareScan(selected);clean.checked=Boolean(scan.cleaned);
   refresh(scan.cleaned?'Heller Papierhintergrund erkannt. Prüfe, ob alle Linien sichtbar sind.':'Kein eindeutiger Papierhintergrund erkannt. Bitte die Vorschau prüfen.');
  }catch(e){clearScan();refresh(e.message,true);}
  finally{card.inert=false;}
 };
 api(path).then(data=>{current=data;refresh();onChange?.(current);}).catch(e=>refresh(e.message,true));
}
