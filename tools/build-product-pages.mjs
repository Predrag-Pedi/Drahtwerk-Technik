// Run from the repository root. All marketing links point to public examples.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {products} from '../platform/products.mjs';
import {workflowScene} from '../platform/workflow-demo.mjs';
import {icon} from '../platform/tool-icons.mjs';
import {drawing} from '../platform/tool-art.mjs';
import {tools, initialFavourites} from '../platform/tools.mjs';

const promoted = products.filter(p=>p.promote!==false);
const symbol = p => tools[p.tool][3];
const esc = v => String(v).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const logo = '<img class="sb-icon" src="/platform/schaltbase-signatur.png" width="36" height="36" alt="">SchaltBase';
const brand = `<a class="home-brand" href="/home.html" aria-label="SchaltBase Startseite">${logo}</a>`;
const arrow = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h17m-7-7 7 7-7 7"/></svg>';
const groups = [
  ['Büro','buero','office','Offerten kalkulieren, Aufträge verwalten und das Team einteilen.'],
  ['Planung','planung','cabinet','Schema im Browser zeichnen und daraus die Dispo erstellen.'],
  ['Werkstatt','werkstatt','breaker','Schienen zuschneiden, Material prüfen und Vorgaben nachschlagen.'],
];
const inGroup = name => {
  const list = promoted.filter(p=>p.group===name);
  if (name==='Büro') list.sort((a,b)=>Number(a.tool==='customers')-Number(b.tool==='customers'));
  return list;
};
function entry(p) {
  return `<a href="/produkte/${p.id}.html">${icon(symbol(p))}<span>${p.title}</span>${icon('next')}</a>`;
}
const shortcuts = '<a href="/home.html#demo">In Aktion</a><a href="/home.html#team">Für Firmen</a><a href="/home.html#preise">Preise</a><a href="/home.html#ueber-schaltbase">Über SchaltBase</a><a href="/home.html#kontakt">Kontakt</a>';
const menu = `<details class="products-menu"><summary><span>Werkzeuge</span>${icon('down')}${icon('menu')}${icon('x')}</summary>
  <div class="products-dropdown">
    <div class="shortcuts">${shortcuts}</div>
    ${groups.map(([name,slug])=>`<div><a class="group-link" href="/home.html#${slug}">${name}</a>${inGroup(name).map(entry).join('')}</div>`).join('\n')}
  </div>
</details>`;
const header = `<header class="home-header">
  ${brand}
  <nav aria-label="Hauptnavigation">${menu}${shortcuts}</nav>
  <a class="login-link" href="/login.html">Anmelden${arrow}</a>
</header>`;
const footer = `<footer class="home-footer">
  <div class="footer-columns">
    <div class="footer-brand">
      ${brand}
      <p>Software für den Schweizer Schaltanlagenbau</p>
      <a href="mailto:info@schaltbase.ch">info@schaltbase.ch</a>
    </div>
    <div>
      <h2>Produkte</h2>
      ${groups.map(([name,slug])=>`<a href="/home.html#${slug}">${name}</a>`).join('\n      ')}
      <a href="/home.html#preise">Pakete &amp; Preise</a>
    </div>
    <div>
      <h2>SchaltBase</h2>
      <a href="/home.html#ueber-schaltbase">Über SchaltBase</a>
      <a href="/home.html#faq">Häufige Fragen</a>
      <a href="/home.html#kontakt">Kontakt &amp; Demo</a>
      <a href="mailto:info@schaltbase.ch?subject=SchaltBase%20Support">Support</a>
    </div>
    <div>
      <h2>Rechtliches</h2>
      <a href="/impressum.html">Impressum</a>
      <a href="/datenschutz.html">Datenschutz</a>
      <a href="/home.html#datensicherheit">Datensicherheit</a>
    </div>
  </div>
  <div class="footer-base">
    <small translate="no">© SchaltBase</small>
    <a href="/login.html">Anmelden${icon('up')}</a>
  </div>
</footer>`;

function area([name,slug,image,copy]) {
  const items = inGroup(name);
  const count = name==='Werkstatt' ? 3 : items.length;
  const additional = items.slice(count);
  return `<article class="area" id="${slug}">
    <div class="area-intro"><h2>${name}</h2><p>${copy}</p><img src="/platform/demos/${image}.svg" alt=""></div>
    <div class="area-links">${items.slice(0,count).map(entry).join('\n')}
      ${slug==='planung' ? '<a class="plan-example" href="#demo" data-show-demo="together"><svg class="sb-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4z" fill="currentColor" stroke="none"/></svg><span><small>Produktdemo</small>Vom Schema zur Dispo</span>'+icon('next')+'</a>' : ''}
      ${additional.length ? `<details><summary>${icon('home')}<span>Weitere Werkzeuge</span>${icon('down')}</summary>${additional.map(entry).join('')}</details>` : ''}
    </div>
  </article>`.replace(/^ +$/gm,'').replace(/\n\n/g,'\n');
}

const orderParts = ['AU-', '0100-', '100', '000'];
const exampleOrder = orderParts.join('');
const numberSegments = `<div class="segments" translate="no" aria-label="${exampleOrder}">${orderParts.map(part=>`<b>${part}</b>`).join('')}</div>`;

// Reuse the same favourites and line drawings as the authenticated workspace.
// The preview contains only example names and public product links.
function dashboard() {
  const sample = [
    ['cad','Verteilung Werkstatt','S-00104','Vor 5 Min.','together'],
    ['orders','Umbau Lagerhalle',exampleOrder,'Vor 25 Min.','orders'],
    ['offers','Neubau Bürogebäude','AN-00104','Gestern','offers'],
  ];
  const productFor = key=>promoted.find(p=>p.tool===key);
  const favourite = key=>{
    const [title,,,art] = tools[key];
    const target = key==='cad'?'together':key;
    return `<a data-art="${art}" href="#demo" data-show-demo="${target}"><span>${drawing(art)}${icon('up')}</span><strong>${title}</strong></a>`;
  };
  const recent = ([key,project,number,time,target])=>{
    const [title,,,art] = tools[key];
    return `<a href="#demo" data-show-demo="${target}" data-art="${art}">
      ${icon(art)}<span><strong>${project}</strong><small>${title}<span translate="no"> · ${number}</span></small></span>
      <time>${time}</time>${icon('next')}</a>`;
  };
  const row = key=>{
    const [title,,,art] = tools[key];
    return `<a href="/produkte/${productFor(key).id}.html">${icon(art)}${title}</a>`;
  };
  return `<div class="workspace-preview" role="region" aria-label="Beispiel für den Arbeitsplatz">
    <div class="preview-panel">
      <div class="preview-side">
        <strong>${logo}</strong>
        <span>${icon('home')}Übersicht</span>
        <a href="#werkstatt">${icon('shop')}Werkstatt</a>
        <small>Werkstatt</small>
        ${['rails','wireColors','inventory','ew','spacing'].map(row).join('\n')}
        <a href="/produkte/litzenquerschnitte.html">${icon('wires')}Technische Tabellen</a>
        <small>Büro</small>
        ${['offers','orders','planning','reports','customers','cad'].map(row).join('\n')}
      </div>
      <div class="preview-content">
        <div class="preview-top">
          <label>${icon('search')}<input id="example-search" type="search" aria-label="Beispiele durchsuchen" placeholder="Beispiele suchen" title="Werkzeug, Projekt oder Nummer" autocomplete="off"></label>
          <strong translate="no">SchaltBase Demo</strong>
        </div>
        <div class="preview-body">
          <strong>Favoriten</strong>
          <div class="preview-tiles">${initialFavourites(productFor).map(favourite).join('\n')}</div>
          <strong>Zuletzt geöffnet</strong>
          <div class="preview-docs">${sample.map(recent).join('\n')}</div>
        </div>
        <div class="preview-results" hidden>
          <strong>Suchergebnisse</strong><div class="preview-docs">${sample.map(recent).join('\n')}</div>
          <div class="preview-tools">${promoted.map(entry).join('\n')}</div>
          <p role="status" hidden>Keine Treffer</p>
        </div>
      </div>
    </div>
  </div>`;
}
function publicPage(file) {
  return readFileSync(file,'utf8')
    .replace(/<header class="home-header">[\s\S]*?<\/header>/,header)
    .replace(/<footer class="home-footer">[\s\S]*?<\/footer>/,footer);
}
for (const page of ['impressum.html','datenschutz.html']) writeFileSync(page,publicPage(page));
let home = publicPage('home.html');
for (const [name,markup] of [['areas',groups.map(area).join('\n')],['dashboard',dashboard()],['order-number',numberSegments]]) {
  const start = '<!-- '+name+':start -->', end = '<!-- '+name+':end -->';
  if (!home.includes(start) || !home.includes(end)) throw Error('Missing section '+name);
  home = home.replace(new RegExp(start+'[\\s\\S]*?'+end),()=>start+'\n'+markup+'\n'+end);
}
writeFileSync('home.html',home);

mkdirSync('produkte',{recursive:true});
for(const p of promoted){writeFileSync(`produkte/${p.id}.html`,`<!doctype html><html lang="de-CH">
<head><meta charset="utf-8"><script src="../ui/theme.js"></script><link rel="stylesheet" href="../ui/theme.css"><link rel="stylesheet" href="../ui/language.css">
<script type="module" src="../ui/language.mjs"></script><meta name="viewport" content="width=device-width,initial-scale=1"><title>${p.title} | SchaltBase</title><meta name="description" content="${esc(p.intro)}"><link rel="icon" href="/platform/schaltbase-signatur.png"><link rel="stylesheet" href="/platform/public-nav.css"><link rel="stylesheet" href="/platform/workflow-demo.css"><link rel="stylesheet" href="/platform/product.css"></head>
<body class="product-page" data-product="${p.id}" style="--product-accent:${p.accent};--product-soft:${p.soft}"><a class="skip-link" href="#inhalt">Zum Inhalt</a>${header}
<main id="inhalt">
<section class="product-hero">
<div class="product-hero-copy"><p class="eyebrow">${p.group} <span aria-hidden="true">/</span> ${p.title}</p><h1>${p.headline}</h1><p class="product-intro">${p.intro}</p>
<div class="product-cta"><a class="button primary" href="${p.app}">Werkzeug öffnen${arrow}</a><a class="product-text-link" href="#ablauf">So funktioniert es</a>${p.id==='schienenrechner'?'<a class="product-text-link" href="/home.html#schienen-demo">Beispiel ausprobieren</a>':''}</div><p class="product-access">Mit deinem Firmenkonto und der passenden Werkzeugfreigabe.</p></div>
<div class="product-showcase">
<div class="product-window-bar">${icon(symbol(p))}<strong>${p.title}</strong><span>BEISPIEL</span></div><div id="productPreview" class="product-preview">${['auftraege','lager','einsatzplanung'].includes(p.id)?workflowScene({auftraege:'quote',lager:'inventory',einsatzplanung:'team'}[p.id]):p.image?`<img src="/platform/demos/${p.image}" alt="Beispiel einer ${p.id==='schema'?'Schemazeichnung':'Disposition'} in SchaltBase">`:`
<div class="product-placeholder"><strong>${p.title}</strong><p>${p.summary}</p></div>`}</div>
<div class="product-playback"><div><span id="previewStep">01 / 03</span><strong id="previewCaption">${p.steps[0][0]}</strong></div><button type="button" id="productPause" aria-label="Produktvorführung pausieren">Pause</button></div></div></section>${['auftraege','lager'].includes(p.id)?'<p class="section-wrap demo-note">Animierte Produktbeispiele mit fiktiven Artikeln und Musterwerten. Kein Kundenprojekt.</p>':''}
<section class="product-benefits">
<div class="product-section-head"><p class="eyebrow">IM ARBEITSALLTAG</p><h2>Funktionen im Überblick</h2></div>
<div class="product-benefit-grid">${p.features.map(([title,body],i)=>`<article><span>0${i+1}</span><h3>${title}</h3><p>${body}</p></article>`).join('')}</div></section>
<section class="product-workflow" id="ablauf"><div><p class="eyebrow">SO FUNKTIONIERT ES</p><h2>${p.title}.<br>Schritt für Schritt.</h2><p>Wähle einen Schritt und sieh dir oben das Beispiel dazu an.</p></div>
<div class="product-step-list">${p.steps.map(([title,description],i)=>`<button type="button" data-product-step="${i}" aria-pressed="${i===0}"><span>0${i+1}</span><div><strong>${title}</strong><small>${description}</small></div></button>`).join('')}</div></section>
<section class="product-related">
<div class="product-section-head"><p class="eyebrow">ALLES AN EINEM ORT</p><h2>Weitere Werkzeuge</h2></div>
<div class="product-related-links">${promoted.filter(x=>x.id!==p.id).map(x=>entry(x)).join('')}</div></section>
<section class="closing"><div class="wrap"><div><h2>${p.title}</h2><p>Freigabe und Berechtigungen verwaltet dein Betrieb.</p></div><a class="button primary" href="${p.app}">Zum Werkzeug${arrow}</a></div></section>
</main>${footer}
<script type="module" src="/platform/public-nav.mjs"></script>
<script type="module" src="/platform/product-demo.mjs"></script></body></html>\n`);}
