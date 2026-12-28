import {technicalTabs} from './model.mjs';
import {tourPages} from './tour-model.mjs';

const modules={workshopTemplates:'/platform/portal.mjs',rails:'/platform/workshop-rails.mjs',uniway:'/platform/uniway.mjs',
 wires:'/platform/technical-tables.mjs',smissline:'/platform/technical-tables.mjs',copper:'/platform/technical-tables.mjs',
 offers:'/offerten/app.mjs',orders:'/platform/documents.mjs',reports:'/regie/app.mjs',
 customers:'/platform/customers.mjs',inventory:'/platform/inventory.mjs',planning:'/platform/planning.mjs'};

// Reuse the protected tool's static form, styles and editor. Nothing from the
// live DOM (including open or unsaved records) is copied into the exercise.
export async function practiceTemplate(key,permissions,signal){
 if(!Object.hasOwn(modules,key)||!HTMLScriptElement.supports?.('importmap'))throw Error('Übung nicht verfügbar.');
 const res=await fetch('/'+tourPages[key][1],{signal,cache:'no-store',redirect:'error'});
 if(!res.ok)throw Error('Werkzeug nicht verfügbar.');
 const doc=new DOMParser().parseFromString(await res.text(),'text/html');
 const entry=[...doc.scripts].find(s=>s.type==='module'&&s.src&&new URL(s.src).pathname===modules[key]);
 if(!entry)throw Error('Werkzeug nicht verfügbar.');
 const source=key==='workshopTemplates'?'/platform/tour-workshop.mjs':modules[key]+new URL(entry.src).search;
 // No session bootstrap, shell, navigation, service worker or inline scripts.
 for(const el of doc.querySelectorAll('script,base,iframe,object,embed,meta[http-equiv],link:not([rel=stylesheet])'))el.remove();
 for(const link of doc.querySelectorAll('a'))link.removeAttribute('href');
 for(const [tab,tool] of Object.entries(technicalTabs)){
  if(!Object.values(technicalTabs).includes(key))break;
  const button=doc.querySelector('[data-tab="'+tab+'"]');
  if(button){
   button.hidden=!Object.hasOwn(permissions,tool)||!['read','write'].includes(permissions[tool]);
   button.classList.toggle('active',tool===key);
  }
  doc.getElementById('panel-'+tab)?.classList.toggle('hidden',key!==tool);
 }
 const policy=doc.createElement('meta');
 policy.httpEquiv='Content-Security-Policy';
 policy.content="connect-src "+location.origin+"/ui/locales/; object-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'";
 const map=doc.createElement('script');
 map.type='importmap';
 map.textContent=JSON.stringify({imports:{'/platform/client.mjs':'/platform/tour-client.mjs'}});
 doc.head.prepend(policy,map);
 const style=doc.createElement('link');
 style.rel='stylesheet';style.href='/platform/tour-exercise.css';doc.head.append(style);
 const root=doc.documentElement;
 root.dataset.theme=document.documentElement.dataset.theme||'light';
 root.dataset.paper=document.documentElement.dataset.paper||'light';
 for(const src of ['/ui/language.mjs',source]){
  const script=doc.createElement('script');
  script.type='module';script.src=src;doc.body.append(script);
 }
 return '<!DOCTYPE html>'+root.outerHTML;
}

export function readyControl(doc,selector,signal){
 return new Promise((resolve,reject)=>{
  const observer=new MutationObserver(check);
  const timeout=setTimeout(()=>finish(null),6500);
  const abort=()=>finish(null);
  function finish(el){
   clearTimeout(timeout);observer.disconnect();signal.removeEventListener('abort',abort);
   if(el)resolve(el);else reject(Error('Übung nicht verfügbar.'));
  }
  function check(){
   const el=doc.querySelector(selector);
   if(el&&!el.disabled&&!el.closest('[inert]')&&el.getClientRects().length)finish(el);
  }
  if(signal.aborted)return abort();
  signal.addEventListener('abort',abort,{once:true});
  observer.observe(doc.body,{childList:true,attributes:true,subtree:true});
  check();
 });
}
