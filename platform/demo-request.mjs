export function demoEmail({company,email,message}){
 const subject='Demo-Anfrage SchaltBase';
 const details=['Firma: '+company.trim(),'E-Mail: '+email.trim(),'',message.trim()].join('\r\n');
 return 'mailto:info@schaltbase.ch?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(details);
}
const dialog=globalThis.document?.getElementById('demoRequest');
if(dialog){
 const form=dialog.querySelector('form'),status=form.querySelector('[role=status]');
 document.addEventListener('click',event=>{
  if(!event.target.closest('[data-demo-request]'))return;
  event.preventDefault();status.hidden=true;dialog.showModal();
 });
 for(const close of form.querySelectorAll('[data-close]'))close.onclick=()=>dialog.close();
 for(const input of [form.elements.company,form.elements.message]){
  input.oninput=()=>input.setCustomValidity(input.value.trim()?'':'Bitte ausfüllen.');
 }
 form.onsubmit=event=>{
  event.preventDefault();
  const values=Object.fromEntries(new FormData(form));
  if(!values.company.trim()||!values.message.trim())return;
  status.hidden=false;
  location.href=demoEmail(values);
 };
}
