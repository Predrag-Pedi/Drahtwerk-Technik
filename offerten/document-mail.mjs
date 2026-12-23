import {api,account,can,companyProfile,serverMode} from '../platform/client.mjs';
import {attachmentName,documentTitle} from './document-data.mjs';
import {mailFields,singleAddress,emlDraft,base64} from './mail-data.mjs';

export const mayMail=area=>can(area,true)&&!account?.support;
const download=(blob,name)=>{
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
};
async function prepare(doc,mode,profile,mail){
 const order=doc.documentType==='order',area=order?'orders':'offers';
 if(serverMode){
  try{
   const result=await api('/company/document-mail/pdf',{method:'POST',body:{area,id:doc.id,mode,mail,
    ...(order?{revision:doc._revision}:{source:doc})}});
   const bytes=Uint8Array.from(atob(result.pdf),char=>char.charCodeAt(0));
   return {...result,blob:new Blob([bytes],{type:'application/pdf'})};
  }catch(e){
   // A downloaded local copy must remain possible even during a save conflict.
   // Never use a local attachment for direct delivery.
   if(mail&&e.status!==503)throw e;
  }
 }
 const {exportOfferPdf}=await import('./offer-pdf.mjs?v=20261223');
 const blob=await exportOfferPdf(doc,mode,{profile});
 return {filename:attachmentName(doc),blob,pdf:mail?base64(new Uint8Array(await blob.arrayBuffer())):null,local:true};
}

export async function documentAction(doc,mode,mail=false,notify=()=>{}){
 const profile=doc.documentType==='order'&&doc.companyProfile||companyProfile();
 const attachment=await prepare(doc,mode,profile,mail);
 if(!mail){download(attachment.blob,attachment.filename);return;}
 compose(doc,profile,attachment,notify);
}
function compose(doc,profile,attachment,notify){
 const defaults=mailFields(doc,profile);
 const dialog=document.createElement('dialog');
 dialog.className='sb-document-mail';dialog.dataset.uiText='';dialog.setAttribute('aria-labelledby','sbMailTitle');
 dialog.innerHTML=`<form>
 <header><div><span class="mail-doc" translate="no"></span><h2 id="sbMailTitle">Per E-Mail versenden</h2></div>
 <button type="button" class="mail-close" aria-label="Schliessen">×</button></header>
 <div class="mail-content">
 <div class="mail-addresses"><span>Von</span><strong translate="no"></strong></div>
 <div class="mail-addresses"><span>Antwort an</span><strong translate="no"></strong></div>
 <label>Empfänger<input name="to" autocomplete="off" placeholder="name@beispiel.ch" type="email" required maxlength="254"></label>
 <label>Betreff<input name="subject" required maxlength="200"></label>
 <label>Nachricht<textarea name="message" required maxlength="10000" rows="7"></textarea></label>
 <div class="mail-file"><b>PDF</b><div><strong translate="no"></strong><small></small></div><a target="_blank" rel="noopener">PDF prüfen</a></div>
 <p class="mail-note" role="status"></p><p class="mail-error" role="alert"></p>
 </div>
 <footer><button class="mail-cancel" type="button">Abbrechen</button>
 <button class="mail-eml" type="button">Entwurf mit PDF</button>
 <button class="mail-send" type="button">E-Mail senden</button></footer></form>`;
 const q=selector=>dialog.querySelector(selector),form=q('form'),controls=form.elements;
 const send=q('.mail-send'),draft=q('.mail-eml'),error=q('.mail-error');
 const [from,reply]=dialog.querySelectorAll('.mail-addresses');
 q('.mail-doc').textContent=documentTitle(doc);
 for(const [k,value] of Object.entries(defaults))controls.namedItem(k).value=value;
 const direct=Boolean(attachment.draft);
 from.hidden=!direct;reply.hidden=!direct||!attachment.replyTo||attachment.replyTo===attachment.from;
 from.lastElementChild.textContent=attachment.from||'';reply.lastElementChild.textContent=attachment.replyTo||'';
 const url=URL.createObjectURL(attachment.blob);
 q('.mail-file a').href=url;
 q('.mail-file strong').textContent=attachment.filename;
 q('.mail-file small').textContent=Math.ceil(attachment.blob.size/1024)+' KB';
 send.hidden=!direct;
 if(!direct){
  draft.classList.add('mail-primary');
  q('.mail-note').textContent=attachment.local?'Direktversand ist hier nicht verfügbar. Den Entwurf mit PDF im E-Mail-Programm öffnen und dort senden.':'Für diesen Betrieb ist kein Mailserver eingerichtet. Den Entwurf mit PDF im E-Mail-Programm öffnen und dort senden.';
 }else{
  q('.mail-note').textContent='Bitte Empfänger und PDF vor dem Senden prüfen.';
 }
 let busy=false;
 function close(){if(!busy)dialog.close();}
 q('.mail-cancel').onclick=q('.mail-close').onclick=close;
 dialog.oncancel=e=>{if(busy)e.preventDefault();};
 dialog.onclose=()=>{URL.revokeObjectURL(url);dialog.remove();};
 function values(){
  error.textContent='';
  if(!form.reportValidity())return;
  const v=Object.fromEntries([...new FormData(form)].map(([k,value])=>[k,value.trim()]));
  if(!singleAddress(v.to)||!v.subject||!v.message){error.textContent='Bitte Empfänger, Betreff und Nachricht prüfen.';return;}
  return v;
 }
 draft.onclick=()=>{
  const v=values();if(!v||busy)return;
  download(emlDraft(v,attachment.filename,attachment.pdf),attachment.filename.replace(/\.pdf$/i,'.eml'));
  q('.mail-note').textContent='Entwurf heruntergeladen. Im E-Mail-Programm öffnen und dort senden.';
 };
 // Enter in the address or subject must never send a message by accident.
 form.onsubmit=event=>event.preventDefault();
 send.onclick=async()=>{
  if(!direct||busy||send.disabled)return;
  const v=values();if(!v)return;
  busy=true;send.textContent='Wird gesendet …';
  for(const input of controls)input.disabled=true;
  try{
   const result=await api('/company/document-mail/send',{method:'POST',body:{...v,draft:attachment.draft}});
   if(!result.sent)throw Error();
   dialog.close();notify('Der Mailserver hat die E-Mail angenommen.');
  }catch(e){
   error.textContent=e.status?e.message:'Versand unklar. Bitte vor einem erneuten Versuch den Versand prüfen.';
   for(const input of controls)input.disabled=false;
   send.disabled=e.status!==400;
   send.textContent='E-Mail senden';
  }finally{busy=false;}
 };
 document.body.append(dialog);dialog.showModal();
 (defaults.to?controls.namedItem('message'):controls.namedItem('to')).focus();
}
