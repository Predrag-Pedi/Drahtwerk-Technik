import {account,canTool} from './client.mjs';
import {pageTool,technicalTabs} from './model.mjs';
import {tools,office,workshop} from './tools.mjs';
import {loadWorkspace,saveFavourites} from './favourites.mjs';
import {icon} from './tool-icons.mjs';

export function mountNavigation(sidebar) {
  if (!sidebar) return;
  const fragment = document.createDocumentFragment();
  const overview = location.pathname.endsWith('/index.html') || location.pathname.endsWith('/');
  function link(label,href,symbol) {
    const a = document.createElement('a');
    a.className = 'suite-nav-link';
    a.href = href;
    a.innerHTML = icon(symbol);
    const text = document.createElement('span');
    text.textContent = label;
    a.append(text);
    fragment.append(a);
  }
  function group(title,keys,visible=keys.length) {
    if (!visible) return;
    const heading = document.createElement('p');
    heading.className = 'suite-nav-label';
    heading.textContent = title;
    fragment.append(heading);
    for (const k of keys) {
      const [name,href,,symbol] = tools[k];
      link(name,href,symbol);
    }
  }
  link('Übersicht','index.html','home');
  const shop = workshop.filter(k=>canTool(k));
  if (shop.length) link('Werkstatt','index.html#werkstatt','shop');
  const tables = Object.values(technicalTabs);
  group('Werkstatt',['rails','wireColors','inventory','ew','spacing'].filter(k=>shop.includes(k)),shop.length);
  const table = tables.find(k=>canTool(k));
  if (table) link('Technische Tabellen',tools[table][1],'wires');
  group('Büro',office.filter(k=>canTool(k)));
  if (account?.user.role === 'developer') link('Lizenzen & Berechtigungen','portal.html?section=businesses','check');
  // These are bound by the offer editor. Keep the original nodes and listeners.
  const actions = sidebar.querySelectorAll('.rail-link');
  if (actions.length) {
    const heading = document.createElement('p');
    heading.className = 'suite-nav-label';
    heading.textContent = 'Offerten verwalten';
    fragment.append(heading,...actions);
  }
  sidebar.replaceChildren(fragment);
  if (!overview) mountToolHeader();

  function markPage() {
    for (const a of sidebar.querySelectorAll('a')) {
      const active = overview
        ? a.pathname.endsWith('/index.html') && a.hash === (location.hash==='#werkstatt' ? location.hash : '')
        : a.pathname === location.pathname;
      if (active) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
  }
  markPage();
  if (overview) window.addEventListener('hashchange',markPage);
}

function mountToolHeader() {
  const header = document.querySelector('header.dw-header');
  if (!header) return;
  const form = document.createElement('form');
  form.className = 'workspace-search';
  form.setAttribute('role','search');
  form.innerHTML = icon('search')+'<input type="search" placeholder="Werkzeug, Projekt oder Nummer" aria-label="Werkzeug, Projekt oder Nummer" maxlength="100" required>';
  form.onsubmit = event=>{
    event.preventDefault();
    const term = form.querySelector('input').value.trim();
    if (term) location.href = 'index.html#'+new URLSearchParams({suche:term});
  };
  const star = document.createElement('button');
  star.type = 'button';
  star.className = 'workspace-star';
  star.hidden = true;
  header.querySelector('.dw-brand,.brand')?.after(form,star);
  let favourites;
  function currentKey() {
    const key = pageTool(location.pathname.split('/').pop(),location.hash);
    return key==='technical' ? Object.values(technicalTabs).find(k=>canTool(k)) : key;
  }
  function update() {
    const key = currentKey();
    star.hidden = !favourites || !Object.prototype.hasOwnProperty.call(tools,key) || !canTool(key);
    if (star.hidden) return;
    const selected = favourites.includes(key);
    const label = selected ? 'Bei Favoriten' : 'Zu Favoriten';
    star.innerHTML = icon('star',selected)+'<span>'+label+'</span>';
    star.title = label;
    star.setAttribute('aria-label',label);
    star.setAttribute('aria-pressed',String(selected));
  }
  star.onclick = async()=>{
    const key = currentKey();
    star.disabled = true;
    try {
      const latest = await loadWorkspace({starsOnly:true});
      const unique = new Set(latest.favourites);
      if (favourites.includes(key)) unique.delete(key); else unique.add(key);
      await saveFavourites([...unique]);
      favourites = [...unique];
      update();
    } catch {
      const warning = document.createElement('span');
      warning.className = 'workspace-warning';
      warning.setAttribute('role','alert');
      warning.textContent = 'Favoriten konnten nicht gespeichert werden.';
      header.append(warning);
      setTimeout(()=>warning.remove(),5000);
    } finally { star.disabled = false; }
  };
  window.addEventListener('hashchange',update);
  loadWorkspace({starsOnly:true}).then(data=>{favourites=data.favourites; update();}).catch(()=>{});
}
