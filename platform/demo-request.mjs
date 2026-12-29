import {requestJSON} from './request.mjs';
import {uiText} from '../ui/locale-text.mjs';

export async function submitDemo({company,email,message},send=requestJSON){
 const {response,result}=await send('/api/demo-requests',{
  method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({company:company.trim(),email:email.trim(),message:message.trim()})
 },{timeoutMs:15000});
 if(!response.ok||result?.ok!==true)throw Object.assign(Error('Anfrage fehlgeschlagen.'),{status:response.status});
}

const dialog=globalThis.document?.getElementById('demoRequest');
if(dialog){
 const form=dialog.querySelector('form'),error=form.querySelector('[role=alert]');
 const received=dialog.querySelector('[data-received]'),submit=form.querySelector('[type=submit]');
 let pending=false;
 document.addEventListener('click',event=>{
  if(!event.target.closest('[data-demo-request]'))return;
  event.preventDefault();
  if(dialog.open)return;
  form.hidden=false;received.hidden=true;error.hidden=true;
  dialog.showModal();
 });
 for(const close of dialog.querySelectorAll('[data-close]'))close.onclick=()=>dialog.close();
 dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault();});
 for(const input of [form.elements.company,form.elements.message]){
  input.oninput=()=>input.setCustomValidity(input.value.trim()?'':uiText('Bitte ausfüllen.'));
 }
 form.onsubmit=async event=>{
  event.preventDefault();
  if(pending)return;
  const values=Object.fromEntries(new FormData(form));
  if(!values.company.trim()||!values.message.trim())return;
  pending=true;error.hidden=true;
  form.setAttribute('aria-busy','true');
  for(const el of dialog.querySelectorAll('button,input,textarea'))el.disabled=true;
  submit.textContent='Wird gesendet …';
  try{
   await submitDemo(values);
   form.reset();form.hidden=true;received.hidden=false;
   received.querySelector('strong').focus();
  }catch(e){
   error.textContent=e.status===429?'Zu viele Anfragen. Bitte versuche es später erneut.':
    e.status===400?'Bitte prüfe Firma, E-Mail-Adresse und Nachricht.':
    'Eingang nicht bestätigt. Bitte versuche es erneut oder kontaktiere uns unter info@schaltbase.ch.';
   error.hidden=false;
  }finally{
   pending=false;form.removeAttribute('aria-busy');
   for(const el of dialog.querySelectorAll('button,input,textarea'))el.disabled=false;
   submit.textContent='Anfrage absenden';
  }
 };
}
