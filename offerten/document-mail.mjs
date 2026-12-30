import {confirmMessage} from '../ui/locale-text.mjs';
import {api,companyProfile,serverMode,mayMail} from '../platform/client.mjs';
import {attachmentName,documentTitle} from './document-data.mjs';
import {mailFields,validFields,singleAddress,mailtoDraft,emlDraft,base64} from './mail-data.mjs?v=20261223-2';

export {mayMail} from '../platform/client.mjs';
const download=(blob,name)=>{
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
};
async function prepare(doc,mode,profile,mail){
 const order=doc.documentType==='order',area=order?'orders':'offers';
 if(serverMode){
  const body={area,id:doc.id,mode,mail,...(order?{revision:doc._revision}:{source:doc})};
  const path='/company/document-mail/pdf';
  if(mayMail(area)&&profile.documentLayout?.[order?'orderSignature':'offerSignature']){
   const {approval}=await api(path,{method:'POST',body:{...body,approvalOnly:true}});
   if(approval&&confirmMessage(approval.stamp?'Meine Unterschrift und den Firmenstempel in dieses PDF einfügen?':'Meine Unterschrift in dieses PDF einfügen?'))body.sign=approval;
  }
  try{
   const {filename,pdf}=await api(path,{method:'POST',body});
   const bytes=Uint8Array.from(atob(pdf),char=>char.charCodeAt(0));
   return {filename,pdf,blob:new Blob([bytes],{type:'application/pdf'})};
  }catch(e){
   // Keep manual PDF downloads available during a save conflict, but never
   // create a draft from a stale document or after an access error.
   if(body.sign||mail&&e.status!==503)throw e;
  }
 }
 const {exportOfferPdf}=await import('./offer-pdf.mjs?v=20261223');
 const blob=await exportOfferPdf(doc,mode,{profile});
 return {filename:attachmentName(doc),blob,pdf:mail?base64(new Uint8Array(await blob.arrayBuffer())):null};
}

function saveDraft(fields,{filename,pdf}){
 download(emlDraft(fields,filename,pdf),filename.replace(/\.pdf$/i,'.eml'));
 return 'Die .eml-Datei in Outlook öffnen und dort auf «Senden» klicken. Das PDF ist bereits angehängt.';
}

export async function documentAction(doc,mode,action){
 const profile=doc.documentType==='order'&&doc.companyProfile||companyProfile();
 const attachment=await prepare(doc,mode,profile,action!=='pdf');
 if(action==='pdf'){
  download(attachment.blob,attachment.filename);
  return 'Der PDF-Download wurde gestartet.';
 }
 const defaults=mailFields(doc,profile);
 if(action==='draft'&&validFields(defaults))return saveDraft(defaults,attachment);
 compose(doc,defaults,attachment);
 return '';
}

export function compose(doc,defaults,attachment){
 const dialog=document.createElement('dialog');
 dialog.className='sb-document-mail';dialog.dataset.uiText='';dialog.setAttribute('aria-labelledby','sbMailTitle');
 dialog.innerHTML=`<form>
 <header><div><span class="mail-doc" translate="no"></span><h2 id="sbMailTitle">E-Mail-Entwurf bearbeiten</h2></div>
 <button type="button" class="mail-close" aria-label="Schliessen">×</button></header>
 <div class="mail-content">
 <label>Empfänger<input name="to" autocomplete="off" placeholder="name@beispiel.ch" type="email" required maxlength="254"></label>
 <label>Betreff<input name="subject" required maxlength="200"></label>
 <label>Nachricht<textarea name="message" required maxlength="10000" rows="8"></textarea></label>
 <div class="mail-file"><b>PDF</b><div><strong translate="no"></strong><small></small></div><a target="_blank" rel="noopener">PDF prüfen</a></div>
 <p class="mail-note" role="status">Die .eml-Datei enthält das PDF. Du sendest die Nachricht in Outlook oder deinem Mailprogramm.</p>
 <details class="mail-alternative"><summary>Falls sich die .eml-Datei nicht bearbeiten lässt</summary>
 <p>Öffne dein Mailprogramm direkt. Bei dieser Variante musst du das PDF selbst anhängen.</p>
 <div><a class="mail-pdf">PDF herunterladen</a><button type="button" class="mail-app">Mailprogramm öffnen</button></div></details>
 <p class="mail-error" role="alert"></p>
 </div>
 <footer><button class="mail-cancel" type="button">Abbrechen</button>
 <button class="mail-eml mail-primary" type="submit">Entwurf mit PDF herunterladen</button></footer></form>`;
 const q=selector=>dialog.querySelector(selector),form=q('form'),controls=form.elements;
 const error=q('.mail-error');
 q('.mail-doc').textContent=documentTitle(doc);
 for(const [k,value] of Object.entries(defaults))controls.namedItem(k).value=value;
 const url=URL.createObjectURL(attachment.blob);
 q('.mail-file a').href=q('.mail-pdf').href=url;
 q('.mail-pdf').download=attachment.filename;
 q('.mail-file strong').textContent=attachment.filename;
 q('.mail-file small').textContent=Math.ceil(attachment.blob.size/1024)+' KB';
 q('.mail-cancel').onclick=q('.mail-close').onclick=()=>dialog.close();
 dialog.onclose=()=>{URL.revokeObjectURL(url);dialog.remove();};
 function values(){
  error.textContent='';
  if(!form.reportValidity())return;
  const v=Object.fromEntries([...new FormData(form)].map(([k,value])=>[k,value.trim()]));
  if(!validFields(v)){error.textContent='Bitte Empfänger, Betreff und Nachricht prüfen.';return;}
  return v;
 }
 form.onsubmit=event=>{
  event.preventDefault();
  const v=values();if(!v)return;
  q('.mail-note').textContent=saveDraft(v,attachment);
 };
 q('.mail-app').onclick=()=>{
  const v=values();
  if(v)location.href=mailtoDraft(v);
 };
 document.body.append(dialog);dialog.showModal();
 controls.namedItem(singleAddress(defaults.to)?'message':'to').focus();
}
