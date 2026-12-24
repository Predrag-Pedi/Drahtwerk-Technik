/* Loaded as a classic script before modules, so failed imports are visible too. */
(() => {
 function showError(title, detail) {
  const show = () => {
   if (document.getElementById('schaltbase-startup-error')) return;
   const panel = document.createElement('section');
   panel.id = 'schaltbase-startup-error'; panel.setAttribute('role', 'alertdialog');
   panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'schaltbase-startup-title');
   panel.setAttribute('aria-describedby', 'schaltbase-startup-detail');
   panel.style.cssText = 'position:fixed;inset:0;z-index:2147483647;overflow:auto;box-sizing:border-box;padding:12vh max(24px,calc((100vw - 640px)/2));background:var(--theme-page,#f3f6fa);color:var(--theme-text,#173c62);font:16px/1.6 system-ui,sans-serif';
   const brand = document.createElement('p'); brand.textContent = 'SchaltBase';
   const heading = document.createElement('h1'); heading.id = 'schaltbase-startup-title'; heading.textContent = title;
   const message = document.createElement('p'); message.id = 'schaltbase-startup-detail'; message.textContent = detail;
   const hint = document.createElement('p'); hint.textContent = 'Bitte lade die Seite erneut. Falls die Meldung wieder erscheint, sende den unten genannten Fehler weiter.';
   const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Seite erneut laden';
   retry.style.cssText = 'padding:12px 20px;border:0;border-radius:8px;background:#245de8;color:white;font:inherit;cursor:pointer';
   retry.onclick = () => location.reload();
   panel.append(brand, heading, hint, message, retry);
   // Preserve the document and unsaved inputs; only make the failed view inactive.
   for (const child of document.body.children) child.setAttribute('inert', '');
   document.body.append(panel); retry.focus();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', show, {once:true});
  else show();
 }
 globalThis.__schaltbaseStartupError = showError;
 // Failed module dependencies stay failed for the life of this document.
 // Only retry the initial orders screen, never an open editor or a data request.
 const retryKey='sb-orders-startup-retry';
 const ordersScript=path=>location.pathname==='/auftraege.html'&&path==='/platform/documents.mjs';
 window.addEventListener('load',event=>{
  if(event.target?.tagName!=='SCRIPT')return;
  try{if(ordersScript(new URL(event.target.src,location.href).pathname))sessionStorage.removeItem(retryKey);}catch{}
 },true);
 function retryOrders(){
  if(navigator.onLine===false||document.querySelector('dialog[open]')||
   document.getElementById('documentList')?.getAttribute('aria-busy')!=='true')return false;
  try{
   if(sessionStorage.getItem(retryKey))return false;
   sessionStorage.setItem(retryKey,'1');
   location.reload();
   return true;
  }catch{return false;}
 }
 function failedModule(path){
  // Resource timing can point to a nested import. Never include URL parameters.
  const bad=(globalThis.performance?.getEntriesByType?.('resource')||[]).filter(r=>r.initiatorType==='script'&&r.responseStatus>=400)
   .map(r=>({url:new URL(r.name,location.href),status:r.responseStatus}))
   .find(r=>r.url.origin===location.origin&&r.url.pathname.endsWith('.mjs'));
  return bad?bad.url.pathname+' (HTTP '+bad.status+')':path;
 }
 window.addEventListener('error', event => {
  const script = event.target;
  if (script?.tagName !== 'SCRIPT' || script.type !== 'module') return;
  let path = '';
  try {path = new URL(script.src, location.href).pathname;} catch {}
  if(ordersScript(path)&&retryOrders())return;
  showError('SchaltBase konnte nicht vollständig geladen werden.', 'Programmdatei konnte nicht gestartet werden: ' + failedModule(path));
 }, true);
})();
