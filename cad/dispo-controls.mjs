import {projectPoint} from './dispo-camera.mjs';
import {cabinetField} from './cabinet-options.mjs?v=20261119-7';
import {uiText} from '../ui/locale-text.mjs';

const strokes={
 cube:'M12 2 2.5 7.3v10L12 22l9.5-4.7v-10L12 2Zm0 20V12L2.5 7.3M12 12l9.5-4.7M7 5l10 5v5',
 plan:'M3 3h18v18H3z M3 9h6V3 M15 3v18M9 15h6M9 19v2M3 15h2',
 camera:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 fit:'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5M8 8h8v8H8z',
 fullscreen:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
 exit:'M9 3v6H3m12-6v6h6m0 6h-6v6M3 15h6v6',
 back:'m9 6-6 6 6 6M3 12h18',
 tag:'M3 3h9l9 9-9 9-9-9zM8 7v1h1V7z',
 ruler:'M2 8h20v8H2zM6 8v4m4-4v2m4-2v4m4-4v2',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 open:'M4 3h14v18H4z M18 3l4 3v12l-4 3M8 7h6M8 11h6M8 15h6',
 shut:'M4 3h16v18H4zM12 3v18m-3-10v3m6-3v3',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.5',
 mouse:'M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4',
 minus:'M5 12h14',plus:'M5 12h14M12 5v14',down:'m6 9 6 6 6-6',
 home:'m3 10 9-7 9 7v10H3zM9 20v-7h6v7'
};
export const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true" class="d3-icon"><path d="${strokes[name]}"/></svg>`;
const directions={front:'Vorne',side:'Rechts',rear:'Hinten',left:'Links',top:'Oben',bottom:'Unten'};
const toggle=(key,title,image,checked)=>`<label title="${title}"><input type="checkbox" data-${key} ${checked?'checked':''}><span>${icon(image)}${title}</span></label>`;
const btn=(attribute,name,title,visible=false)=>`<button type="button" ${attribute} title="${title}" aria-label="${title}">${icon(name)}${visible?'<span>'+title+'</span>':''}</button>`;
export function createPanel(size,cabinets,doors,warning){
 const dialog=document.createElement('dialog');
 dialog.className='dispo-3d';
 dialog.setAttribute('aria-labelledby','d3-title');
 dialog.setAttribute('data-ui-text','');
 dialog.innerHTML=`<header>
   <div class="d3-title"><b>${icon('cube')}</b><div><strong id="d3-title" tabindex="-1" autofocus>Disposition · 3D</strong><small translate="no"></small></div></div>
   <div class="d3-switch" role="group" aria-label="Darstellungsart">
    <button data-mode="technical" aria-pressed="true">${icon('plan')}Technik</button>
    <button data-mode="presentation" aria-pressed="false">${icon('camera')}Präsentation</button>
   </div>
   <div class="d3-end">${btn('data-full','fullscreen','Vollbild')}${btn('data-close','back','Zurück zu 2D',true)}</div>
  </header>
  <div class="d3-stage">
   <canvas tabindex="0" aria-label="3D-Anlage. Ziehen dreht, Mausrad zoomt, Mitteltaste verschiebt. Pfeiltasten drehen."></canvas>
   <div class="d3-layers d3-panel">
    ${toggle('labels','BMK','tag',true)}${toggle('plates','Platten','layers',true)}
    ${size?toggle('dimensions','Masse','ruler',true):''}
   </div>
   <div class="d3-nav">
    <svg viewBox="-50 -50 100 100" role="group" aria-label="Navigationswürfel" data-cube></svg>
    <details class="d3-preset"><summary title="Ansicht wählen"><span>Ansicht</span>${icon('down')}</summary>
     <div class="d3-panel">${Object.entries({...directions,iso:'Startansicht'}).map(([key,title])=>`<button data-view="${key}">${title}</button>`).join('')}</div>
    </details>
   </div>
   <div class="d3-zoom d3-panel">
    ${btn('data-view="iso"','home','Startansicht')}
    ${btn('data-view="fit"','fit','Anlage einpassen')}
    ${btn('data-view="plus"','plus','Vergrössern')}
    <output data-zoom translate="no">100 %</output>
    ${btn('data-view="minus"','minus','Verkleinern')}
   </div>
   ${doors.length?`<div class="door-controls d3-panel">
    <select aria-label="Türfeld"><option value="all">Alle Felder</option></select>
    <div class="d3-doors">${btn('data-open','open','Türen öffnen',true)}${btn('data-shut','shut','Türen schliessen',true)}</div>
    <label><input aria-label="Türöffnungswinkel" title="Öffnungswinkel" type="range" min="0" max="180" value="90" step="1"><output aria-live="polite">90°</output></label>
   </div>`:''}
  </div>
  <footer>
   <div class="d3-hints">${icon('mouse')}<span>Ziehen zum Drehen</span><span>Mausrad zum Zoomen</span><span>Umschalt + Ziehen zum Verschieben</span><span>Doppelklick für 2D</span></div>
   <span class="d3-touch">Drehen mit einem Finger · Zoomen und Verschieben mit zwei Fingern</span>
   <details class="d3-info">
    <summary>${icon('info')}<span>Planungsmodell</span></summary>
    <div class="entry-summary d3-panel"><strong>Planungsmodell</strong>
     <span>Vereinfachte Bauteile und Materialien. Masse gemäss Disposition.</span></div>
   </details>
  </footer>`;
 const summary=dialog.querySelector('.d3-title small');
 if(size)summary.textContent=[size.w,size.h,size.d].map(n=>Number(n.toFixed(1))).join(' × ')+' mm';
 const info=dialog.querySelector('.entry-summary');
 for(const [i,e]of cabinets.entries()){
  if(!e.cabinetOptions)continue;
  const f=cabinetField(e.cabinetOptions),line=document.createElement('span');
  line.textContent=`${uiText('Feld')} ${i+1} · RAL ${e.cabinetOptions.ral||'7035'} · ${uiText('Oben')} – ${uiText(f.roof)} · ${uiText('Unten')} – ${f.floor==='Kein'?uiText('offen'):uiText(f.floor)+' · '+uiText(f.floorMaterial)}`;
  info.append(line);
 }
 if(warning){
  const alert=document.createElement('span');alert.className='d3-warning';alert.textContent=warning;
  dialog.querySelector('footer').prepend(alert);
 }
 if(doors.length){
  const select=dialog.querySelector('.door-controls select');
  for(const e of doors)select.add(new Option(uiText('Feld')+' '+(cabinets.indexOf(e)+1),e.id));
 }
 dialog.addEventListener('click',event=>{
  for(const menu of dialog.querySelectorAll('details[open]'))if(!menu.contains(event.target)||event.target.closest('[data-view]'))menu.open=false;
 });
 return dialog;
}

// Surfaces are projected with the scene camera. Only faces looking toward the
// viewer receive pointer events. The adjacent menu also reaches the back faces.
const faces={
 front:[[0,0,1],[1,0,0],[0,1,0]],rear:[[0,0,-1],[-1,0,0],[0,1,0]],
 left:[[-1,0,0],[0,0,1],[0,1,0]],side:[[1,0,0],[0,0,-1],[0,1,0]],
 top:[[0,-1,0],[1,0,0],[0,0,1]],bottom:[[0,1,0],[1,0,0],[0,0,-1]]
};
export function orientationCube(svg,select){
 const ns='http://www.w3.org/2000/svg';
 const nodes=Object.entries(faces).map(([key,[n,u,v]])=>{
  const g=document.createElementNS(ns,'g'),label=document.createElementNS(ns,'text');
  const r=document.createElementNS(ns,'rect');
  for(const [k,value]of Object.entries({x:-25,y:-25,width:50,height:50,rx:2}))r.setAttribute(k,value);
  label.textContent=uiText(directions[key]);label.setAttribute('text-anchor','middle');label.setAttribute('y','3');
  g.setAttribute('role','button');g.setAttribute('aria-label',uiText(directions[key]));g.setAttribute('tabindex','0');
  g.onclick=()=>select(key);g.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();select(key);}};
  g.append(r,label);svg.append(g);
  return {key,n,u,v,g,label};
 });
 return camera=>{
  for(const {n,u,v,g,label}of nodes){
   const [x,y,d]=projectPoint(n,camera);
   g.style.display=d<.001?'none':'';
   if(d<.001)continue;
   const [a,b]=projectPoint(u,camera),[c,e]=projectPoint(v,camera);
   g.setAttribute('transform',`matrix(${a} ${b} ${c} ${e} ${25*x} ${25*y})`);
   g.style.setProperty('--d3-face',String(.55+d*.45));
   label.style.display=d>.4?'':'none';
   label.setAttribute('transform',a<-.1||e<-.1?'rotate(180)':'');
  }
 };
}
