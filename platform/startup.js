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
 // A reload can reuse a cached redirect for the same broken dependency.
 // Retry the whole graph with a fresh base, only before any editor is open.
 let retried=false;
 function retryOrders(path){
  if(retried||location.pathname!=='/auftraege.html'||path!=='/platform/documents.mjs'||
   navigator.onLine===false||document.querySelector('dialog[open]')||
   document.getElementById('documentList')?.getAttribute('aria-busy')!=='true')return false;
  retried=true;
  const script=document.createElement('script');
  script.type='module';
  script.src='/order-modules/platform/documents.mjs';
  document.head.append(script);
  return true;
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
  if(retryOrders(path))return;
  showError('SchaltBase konnte nicht vollständig geladen werden.', 'Programmdatei konnte nicht gestartet werden: ' + failedModule(path));
 }, true);
})();
