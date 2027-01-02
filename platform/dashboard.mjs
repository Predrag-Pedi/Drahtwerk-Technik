import {account,api,canTool,serverMode} from './client.mjs';
import {documentLink,documentTools,office,tools,workshop,initialFavourites} from './tools.mjs';
import {loadWorkspace,saveFavourites} from './favourites.mjs';
import {icon} from './tool-icons.mjs';
import {drawing} from './tool-art.mjs';
import {trialDays,trialText} from './demo-model.mjs';
import {uiText} from '../ui/locale-text.mjs';

const main = document.getElementById('workspace');
const search = document.getElementById('toolSearch');
const available = [...office,...workshop].filter(k=>canTool(k));
const canSearch = serverMode && documentTools.some(k=>canTool(k));
let favourites = initialFavourites(k=>canTool(k)), recent = [], ready = false;
let timer, pending, loadFailed = false, pendingDemos = 0, expiring = 0, planningChanges = [];
function node(tag,cls,text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}
function button(title,symbol,action) {
  const b = node('button','workspace-button');
  b.type = 'button';
  b.innerHTML = icon(symbol);
  b.append(node('span','',title));
  b.onclick = action;
  return b;
}
function grid(keys,compact=false) {
  const list = node('div','workspace-grid'+(compact?' compact':''));
  for (const key of keys) {
    const [title,href,desc,symbol] = tools[key];
    const a = node('a','workspace-tile');
    a.dataset.symbol = symbol;
    a.href = href;
    const art = node('span','workspace-art');
    art.innerHTML = drawing(symbol)+icon('up');
    a.append(art,node('strong','',title));
    if (!compact) a.append(node('small','',desc));
    list.append(a);
  }
  return list;
}
function relativeTime(at) {
  const minutes = Math.max(0,Math.floor((Date.now()-at)/60000));
  const fmt = new Intl.RelativeTimeFormat(document.documentElement.lang,{numeric:'auto',style:'short'});
  if (!minutes) return fmt.format(0,'second');
  if (minutes < 60) return fmt.format(-minutes,'minute');
  if (minutes < 1440) return fmt.format(-Math.floor(minutes/60),'hour');
  return fmt.format(-Math.floor(minutes/1440),'day');
}
function documents(rows) {
  const list = node('div','workspace-list');
  for (const {area,id,title,number,customer,at} of rows) {
    const href = documentLink(area,id);
    if (!href || !canTool(area)) continue;
    const [name,,,symbol] = tools[area];
    const link = node('a','workspace-row');
    link.href = href;
    link.dataset.symbol = symbol;
    const box = node('span','workspace-symbol');
    box.innerHTML = icon(symbol);
    const copy = node('span','workspace-copy');
    const heading = node('strong','',title||customer||number||name);
    heading.translate = false;
    const sub = node('small','',name);
    const details = node('span');
    details.translate = false;
    for (const item of [number,at ? null : customer]) {
      if (item && item!==heading.textContent) details.append(' · '+item);
    }
    sub.append(details);
    copy.append(heading,sub);
    link.append(box,copy);
    if (at) {
      const time = node('time','',relativeTime(at));
      time.dateTime = new Date(at).toISOString();
      time.translate = false;
      link.append(time);
    }
    link.insertAdjacentHTML('beforeend',icon('next'));
    list.append(link);
  }
  return list;
}
function editFavourites() {
  const form = node('form','workspace-editor');
  const choices = new Set(favourites);
  for (const [heading,keys] of [['Büro',office],['Werkstatt',workshop]]) {
    const group = node('fieldset');
    for (const k of keys.filter(k=>available.includes(k))) {
      const label = node('label'), input = node('input');
      input.type = 'checkbox';
      input.checked = choices.has(k);
      input.onchange = ()=>input.checked ? choices.add(k) : choices.delete(k);
      label.append(input,node('span','',tools[k][0]));
      group.append(label);
    }
    if (group.childElementCount) {
      group.prepend(node('legend','',heading));
      form.append(group);
    }
  }
  const actions = node('div','workspace-actions');
  const save = button('Speichern','check'),cancel = button('Abbrechen','x',render);
  const error = node('span','workspace-error');
  error.setAttribute('role','alert');
  save.type = 'submit';
  actions.append(save,cancel,error);
  form.append(actions);
  form.onsubmit = async e=>{
    e.preventDefault();
    const next = [...choices];
    for (const el of form.elements) el.disabled = true;
    try {
      await saveFavourites(next);
      favourites = next;
      render();
    } catch {
      error.textContent = 'Favoriten konnten nicht gespeichert werden.';
      for (const el of form.elements) el.disabled = false;
    }
  };
  main.replaceChildren(node('h1','','Favoriten anpassen'),form);
  form.querySelector('input')?.focus({preventScroll:true});
}
function searchFor(term) {
  const matches = available.filter(k=>tools[k].some(text=>
    [text,uiText(text)].some(t=>t.toLowerCase().includes(term))));
  main.append(node('h1','','Suchergebnisse'));
  if (matches.length) main.append(grid(matches,true));
  const message = node('p','workspace-note');
  message.setAttribute('role','status');
  main.append(message);
  if (!canSearch || term.length<2) {
    if (!matches.length) message.textContent = canSearch ? 'Für die Projektsuche mindestens zwei Zeichen eingeben.' : 'Keine Treffer.';
    return;
  }
  message.textContent = 'Projekte werden gesucht …';
  timer = setTimeout(async()=>{
    const controller = pending = new AbortController();
    try {
      const hits = await api('/company/workspace/search?q='+encodeURIComponent(term),{signal:controller.signal,timeoutMs:8000});
      if (controller.signal.aborted) return;
      message.textContent = !hits.length && !matches.length ? 'Keine Treffer.' : '';
      if (hits.length) main.append(node('h2','','Projekte'),documents(hits));
    } catch {
      if (!controller.signal.aborted) message.textContent = 'Projektsuche momentan nicht verfügbar.';
    }
  },230);
}
function render() {
  clearTimeout(timer);
  pending?.abort();
  main.replaceChildren();
  const term = search.value.trim().toLowerCase();
  if (!available.length) {
    main.append(node('p','workspace-note','Aktuell ist kein Werkzeug freigeschaltet. Dein Firmenadministrator kann deine Berechtigungen prüfen.'));
    return;
  }
  if (term) return searchFor(term);
  const shop = workshop.filter(k=>available.includes(k)), desk = office.filter(k=>available.includes(k));
  if (location.hash==='#werkstatt' && shop.length) {
    main.append(node('h1','','Werkstatt'),grid(shop));
    return;
  }
  const days=trialDays(account?.company);
  if(days!==null&&!account.support){
    const banner=node('section','trial-banner');
    banner.append(node('strong','',uiText(trialText(days))),node('span','',new Date(account.company.endsOn).toLocaleDateString(document.documentElement.lang,{timeZone:'UTC'})));
    if(['offers','orders','cad','planning','inventory','reports','customers','rails'].some(k=>available.includes(k))){
      banner.append(button('Beispielbetrieb öffnen','clients',async()=>{
        const {openExample}=await import('./example-workspace.mjs');
        openExample(account.permissions);
      }));
    }
    banner.append(button('Offerte anfragen','quotes',async()=>{
      const {requestOffer}=await import('./example-workspace.mjs');
      const {submitDemo}=await import('./demo-request.mjs');
      requestOffer(account,submitDemo);
    }));
    main.append(banner);
  }
  if(account?.bexio?.attention){
    const link=node('a','workspace-button',uiText('Heute wichtig · bexio prüfen'));
    link.href='portal.html?section=bexio';
    main.append(link);
  }
  if(planningChanges.length){
    const link=node('a','workspace-button','Dein Einsatzplan hat sich geändert');
    link.href='planung.html?view=me&day='+encodeURIComponent(planningChanges[0]);
    main.append(link);
  }
  if(expiring){
    const link=node('a','workspace-button');
    link.href='portal.html?section=demoRequests';
    link.append(node('strong','',String(expiring)),node('span','','Demos enden in Kürze'));
    main.append(link);
  }
  if(pendingDemos){
    const link=node('a','workspace-button');
    link.href='portal.html?section=demoRequests';
    link.append(node('strong','',String(pendingDemos)),node('span','','Offene Demo-Anfragen'));
    main.append(link);
  }
  const head = node('div','workspace-heading');
  head.append(node('h1','','Favoriten'));
  if (ready) head.append(button('Anpassen','pen',editFavourites));
  main.append(head);
  if (loadFailed) main.append(button('Arbeitsplatz erneut laden','back',load));
  if (favourites.length) main.append(grid(favourites,true));
  else main.append(node('p','workspace-note','Wähle deine Werkzeuge über «Anpassen».'));
  if (canSearch && recent.length) {
    main.append(node('h2','','Zuletzt geöffnet'),documents(recent));
  }
  if (desk.length) main.append(node('h2','','Büro'),grid(desk));
  if (shop.length) main.append(node('h2','','Werkstatt'),grid(shop));
  if (account?.user.role==='developer') {
    const management = node('a','workspace-button','Lizenzen & Berechtigungen');
    management.href = 'portal.html?section=businesses';
    main.append(management);
  }
}
async function load() {
  try {
    ({favourites,recent} = await loadWorkspace());
    ready = true;
    loadFailed = false;
  } catch { loadFailed = true; }
  render();
}
search.oninput = render;
search.onkeydown = e=>{
  if (e.key==='Escape') { search.value=''; render(); }
  if (e.key==='Enter') main.querySelector('a')?.focus();
};
function route() {
  search.value = new URLSearchParams(location.hash.slice(1)).get('suche')?.slice(0,100) || '';
  render();
  window.scrollTo(0,0);
}
// Following the current section again should leave search or favourites editing.
document.addEventListener('click',event=>{
  const link = event.target.closest('.suite-sidebar a');
  if (link && link.pathname===location.pathname && link.hash===location.hash && !event.ctrlKey && !event.metaKey) {
    event.preventDefault();
    route();
  }
});
window.addEventListener('hashchange',route);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
document.addEventListener('schaltbase-languagechange',()=>{
  if (!main.querySelector('form')) render();
});
route();
load();
if(account?.user.role==='developer'&&!account.support&&!account.user.mustChangePassword){
  api('/admin/demo-requests?overview=1',{timeoutMs:8000}).then(({total,expiring:n})=>{
    expiring=n;
    pendingDemos=total;
    if((total||expiring)&&!main.querySelector('form')&&!search.value)render();
  }).catch(()=>{}); // Opening the portal reads the current count again.
}

if(serverMode&&available.includes('planning')&&!account?.support){
  api('/company/planning/alerts',{timeoutMs:8000}).then(({dates})=>{
    planningChanges=dates;
    if(dates.length&&!main.querySelector('form')&&!search.value)render();
  }).catch(()=>{}); // The planner also checks when opened or refreshed.
}
