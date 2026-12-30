import {mountRecycle,confirmTrash} from '../platform/recycle.mjs';
import {openOutgoings,openCompanyTemplates} from './outgoings-ui.mjs';
import {embeddedBus,pageBus,alignToBus} from './busbars.mjs';
import {changeNotice} from '../platform/change-notice.mjs';
import {installStudio,propertyGroup} from './studio.mjs?v=20261222';
import {installDesk,deviceLinks,cabinetSummary} from './desk.mjs?v=20261222';
import {extent,fitRegion,offsetMm,unitsPerMm} from './precision.mjs';
import {confirmMessage as confirm} from '../ui/locale-text.mjs';
import {libraryCaption,drawingPageTitle,languages,validLanguage} from './template-language.mjs';
import {attachCustomerPicker,fillCustomerFields} from '../platform/customer-picker.mjs';
import {can,rememberDocument,savedLabel,localScope,account,serverMode} from '../platform/client.mjs';
import {protectionPicker} from './protection-picker.mjs?v=20261119-8';
import {protectionFields} from './protection-fields.mjs?v=20261119-7';
import {articleForFunction} from './protection-catalog.mjs?v=20261119-7';
import {outgoingFields,macroBindings} from './macro-config.mjs?v=20261119-7';
import {applyMacroDraft} from './macro-config.mjs?v=20261119-7';
import {drawingText,applyDrawingText} from './text-edit.mjs?v=20261119-7';
import {applyTerminalSide,terminalBands,terminalSideOptions} from './terminal-markers.mjs?v=20261119-7';
import {templateFit} from './template-fit.mjs?v=20261119-7';
import {macroSidebar} from './macro-sidebar.mjs?v=20261119-9';
import {applyMacroValues,macroAtPath,isSchemaMacro} from './macro-workflow.mjs?v=20261119-7';
import {addDispositionDescription} from './dispo-description.mjs?v=20261222';
import {importPdf,pdfReviewLabel} from './pdf-import-ui.mjs';
import {openDispoVariants} from './dispo-variants-ui.mjs?v=20261222';
import {linearPartBetween,linearPartPoint} from './dispo-linear.mjs?v=20261119-7';
import {openDispoParts} from './dispo-parts-ui.mjs?v=20261119-7';
import {partNames,validateManualPart} from './dispo-parts.mjs?v=20261119-7';
import {setDispoScale} from './dispo-scale.mjs?v=20261119-7';
import {terminalAssembly,outgoingPorts,updateTerminal} from './schema-assembly.mjs?v=20261119-7';
import {openContacts,openReports,openPrintSelection} from './schema-workflow-ui.mjs?v=20261222';
import {updateFunction} from './references.mjs?v=20261119-7';
import {snapMove,nearestDrawingPoint,makeDimension,parallelRoutes} from './drawing-tools.mjs?v=20261119-7';
import {tariffInspector} from './tariff-ui.mjs?v=20261119-7';
import {isRse,rseLegend,rsePhase,setRsePhase} from './rse.mjs?v=20261119-7';
import {protectionKind} from './circuit-data.mjs?v=20261119-7';
import {fuseSystems,fuseNames} from './fuse-systems.mjs?v=20261119-7';
import {reconcilePageOrder} from './page-order.mjs?v=20261119-7';
import {addStandardPages} from './model.mjs?v=20261119-9';
import {hasLsSettings,inspectorFunctionKey} from './references.mjs?v=20261119-7';
import {dispoGroup,swapDispoDrop,checkDispoMove,arrowStep} from './dispo-move.mjs?v=20261119-7';
import {drahtwerkDemo} from './dispo.mjs?v=20261119-9';
import {openFieldPlan} from './field-plan-ui.mjs';
import {defaultConfig} from './dispo.mjs?v=20261119-9';
import {editSiteSettings,editManualSettings} from './dispo-ui.mjs?v=20261222';
import {openDispo3D} from './dispo-3d.mjs?v=20261224';
import {createTextClickTracker} from './text-click.mjs?v=20261119-7';
import {selectionKey,toggleSelection,selectionBounds,selectable,selectRectangle,materializeLines,moveSelection,deleteSelection} from './selection.mjs?v=20261119-7';
import {connectionCandidates,connectionPoint,connectionGroup,connectSelected,createContinuationInputs,connect,inheritBus,linked,otherEnd,referenceText,endpointKey} from './continuations.mjs?v=20261119-7';
import {installNavigation} from './navigation.mjs?v=20261119-7';
import {templateLines,linePoints,detachLine,trimContinuationTails} from './line-edit.mjs?v=20261119-7';
import {functionKeys,functionData,functionBmk,allFunctions,findFunction,referenceLocation,contactsFor,assignContact} from './references.mjs?v=20261119-7';
import {artworkLanguage,filterLibrary,libraryCategory,templateName,libraryName,libraryFacets,rememberTemplate,readLibrarySettings} from './library.mjs?v=20261119-9';
import {alignMacro,alignPage,alignBusOutlets} from './alignment.mjs?v=20261119-7';
import {MM,BUS,DRAW,pathAt,bounds} from './geometry.mjs?v=20261119-7';
import {enrichedDetails,validateTemplate,templatePreview,templateLabels} from './template.mjs?v=20261119-7';
import {placement,placementMarkup,snapGuidesMarkup} from './placement.mjs?v=20261222';
import {uid,clone,W,H,symbols,project,page,createElement,ports,snap,size,wirePoints,endpoint,canLinkWire,removeWire,removeElement,duplicatePage,validateProject,demo,contactDemo} from './model.mjs?v=20261119-9';
import {svgPage,glyph,esc} from './render.mjs?v=20261222';
import {database} from './storage.mjs?v=20261119-9';
import {pdf,download} from './export.mjs?v=20261222';
const $=id=>document.getElementById(id);
import {packProject,unpackProject,addDistribution,switchDistribution,distributionName,projectSummary} from './distributions.mjs';
import {boardDialog} from './plan-dialog.mjs';
import {loadCadOrders,mayAssign,mountOrderPicker,plantOptions} from './order-link.mjs';
import {openFiles} from '../platform/filing-files.mjs';
import {cableFields} from './plan-settings.mjs';
import {openComparison,openPlanning} from './planning-ui.mjs?v=20261222';
import {printBook} from './planning-sheets.mjs';
let others=[];
let docs=[],doc=null,pageId=null,selected=null,tool='select',zoom=1,undo=[],redo=[],wire=null,drag=null,saveTimer=null,saveQueue=Promise.resolve(),dialogSubmit=null,toastTimer;
let multi=[],selectionPage=null,connectionSelection=[];
const textClicks=createTextClickTracker();
let lineMode=false,deviceKey='$',deviceContext='',devicePickerView={};const deviceSelections=new Map();
let hoverPoint=null,placementRotation=0,activeTemplate=null,templateCatalog=null,templateLimit=40,templateRequest=0;
let measurePoints=[],placementDimensions=null,verticalWire=false,snapGuides=null;
let pendingAssembly=null,placementMetadata=null,linearStart=null;
const twoPointPart=()=>['rail','duct'].includes(tool)&&['rail','duct'].includes(placementMetadata?.manualPart?.type);
let libraryScope='all',symbolLimit=60;
const librarySettings=readLibrarySettings({getItem:key=>localStorage.getItem(localScope()+key)});
function saveLibrarySettings(){try{localStorage.setItem(localScope()+'cad-library-settings',JSON.stringify(librarySettings));}catch{toast('Bibliotheksauswahl konnte nicht dauerhaft gespeichert werden.');}}
let templateDetails=null,detailsLoading=null;
async function loadDetails(){if(templateDetails)return templateDetails;if(!detailsLoading)detailsLoading=fetch('cad/template-details.json?v=20261119-7').then(r=>{if(!r.ok)throw Error('Vorlagentexte konnten nicht geladen werden.');return r.json();}).then(data=>templateDetails=data).catch(e=>{detailsLoading=null;throw e;});return detailsLoading;}
function attachDetails(e){if(e.template&&templateDetails?.[e.template.id])e.template.details=enrichedDetails(e.template.id,templateDetails[e.template.id]);}
async function hydrateDetails(){try{await loadDetails();if(doc){doc.pages.forEach(p=>p.elements.forEach(attachDetails));render();}}catch(e){toast(e.message);}}
function editTemplateText(e,key){
 const p=current(),spec=drawingText(doc,p,e,key);if(!spec)return;
 $('linkedDevices').hidden=true;
 const root=$('inspector');root.replaceChildren();const box=document.createElement('section');box.className='text-edit-panel';box.setAttribute('aria-label',spec.title);root.append(box);
 const title=document.createElement('h2');title.className='inspector-title';title.textContent=spec.title;box.append(title);
 const label=document.createElement('label');label.textContent=spec.title;const input=document.createElement('textarea');input.value=spec.value;input.maxLength=spec.maxLength||2000;label.append(input);box.append(label);
 const hint=document.createElement('p');hint.className='hint';hint.textContent=(spec.hint?spec.hint+' ':'')+'Strg / Cmd + Enter übernimmt · Esc bricht ab.';box.append(hint);
 const actions=document.createElement('div');actions.className='text-edit-actions';box.append(actions);
 const apply=(reset=false)=>{if(current()?.id!==p.id||!p.elements.includes(e))return;change(()=>applyDrawingText(doc,p,e,key,input.value,{reset}));};
 inspectorButton(actions,'Übernehmen',()=>apply()).className='primary';inspectorButton(actions,'Abbrechen',()=>inspector());
 if(spec.reset)inspectorButton(box,spec.reset,()=>apply(true));
 input.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();inspector();}else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();apply();}};
 layout.classList.remove('hide-properties','focus-drawing','show-left');if(compact.matches)layout.classList.add('show-right');root.parentElement.scrollTop=0;input.focus();input.select();
}
// Text editing is independent of the selection mode. A drag still moves the
// whole macro in normal mode; only a second stationary click opens this editor.
function textTarget(target){const text=target.closest('[data-template-text],[data-element-text]'),element=target.closest('[data-element]');if(!element)return null;const e=current().elements.find(e=>e.id===element.dataset.element);const key=text?.dataset.templateText||text?.dataset.elementText||(e?.kind==='text'?'field:text':null);return key?{kind:'text',id:element.dataset.element,key}:null;}
function showConnection(a,add=false,keep=false){
 if(!keep){if(add&&connectionSelection.every(b=>b.page===a.page)){const key=endpointKey(a);connectionSelection=connectionSelection.some(b=>endpointKey(b)===key)?connectionSelection.filter(b=>endpointKey(b)!==key):[...connectionSelection,a];}else connectionSelection=[a];}
 if(!connectionSelection.length){render();return;}a=connectionSelection[0];
 const sources=[...connectionSelection],apply=b=>{change(()=>connectSelected(doc,sources,b));showConnection(a,false,true);};
 const p=current(),link=linked(doc,a),root=$('inspector');selected=null;multi=[];root.replaceChildren();const h=document.createElement('h2');h.textContent=sources.length>1?`${sources.length} Seitenverbindungen`:'Seitenverbindung';h.className='inspector-title';root.append(h);
 const info=document.createElement('p');info.className='hint';info.textContent=`${a.phase||'Offener Leiter'} · Blatt ${p.number} · ${referenceText(doc,a)||'Noch nicht zugeordnet'}`;root.append(info);const hint=document.createElement('p');hint.className='hint';hint.textContent='Umschalt-/Strg-Klick: mehrere Punkte markieren. Ziel auswählen übernimmt den Verweis direkt.';root.append(hint);inspectorButton(root,'Alle Leiter dieses Anschlusses auswählen',()=>{connectionSelection=connectionGroup(doc,a);showConnection(a,false,true);});drawPaper();
 if(a.kind==='point'){const pt=p.connectionPoints.find(x=>x.id===a.id);for(const axis of ['x','y'])field(root,axis.toUpperCase(),pt[axis],v=>change(()=>pt[axis]=v),{type:'number',min:40,max:axis==='x'?1140:760});}
 const pages=doc.pages.filter(q=>q.type==='schema'&&q.id!==p.id);const old=link?otherEnd(link,a):null;
 let target=old?.page||pages.find(q=>q.number>p.number)?.id||pages[0]?.id||'';
 const targetBox=document.createElement('div');
 const populate=()=>{targetBox.replaceChildren();const q=doc.pages.find(q=>q.id===target);if(!q)return;const candidates=connectionCandidates(doc,q).filter(b=>!a.phase||!b.phase||a.phase===b.phase);let choice='';
 field(targetBox,'Anschluss auf Zielseite','',v=>{if(v!=='')apply(candidates[Number(v)]);},{options:[['','Anschluss wählen'],...candidates.map((b,i)=>[String(i),`${b.phase||'Leiter'} · ${b.kind==='bus'?'Sammelschiene '+(b.side==='left'?'Eingang':'Ausgang'):b.kind==='template'?'Vorlagenabgang':'Leitungsende'} · Pfad ${pathAt(connectionPoint(doc,b).x)}${linked(doc,b)?' (bereits verknüpft)':''}`])]});
 inspectorButton(targetBox,sources.length>1?'Neue Eingänge auf Zielseite anlegen':'Neuen Eingang auf Zielseite anlegen',()=>{change(()=>createContinuationInputs(doc,sources,q));showConnection(a,false,true);});};
 field(root,'Zielseite',target,v=>{target=v;populate();},{options:[['','Seite wählen'],...pages.map(q=>[q.id,`${q.number} · ${drawingPageTitle(q,doc.drawingLanguage)}`])]});root.append(targetBox);populate();
 inspectorButton(root,'Auf neuer Schemaseite fortsetzen',()=>{if(doc.pages.length>=200)return toast('Maximal 200 Seiten.');change(()=>{const q=page('schema',Math.max(...doc.pages.map(q=>q.number))+1);doc.pages.splice(doc.pages.indexOf(p)+1,0,q);if(a.kind==='bus'){q.bus=true;connectSelected(doc,sources,{page:q.id,kind:'bus',side:'left',phase:a.phase});}else createContinuationInputs(doc,sources,q);pageId=q.id;wire=null;});});
 if(link){field(root,'Gruppenname (leer = vom Zähler)',link.name||'',v=>{change(()=>sources.forEach(a=>{const l=linked(doc,a);if(l)l.name=v;}));showConnection(a,false,true);});field(root,'Verweis manuell (leer = automatisch)',link.text||'',v=>change(()=>link.text=v));inspectorButton(root,'Zur verbundenen Seite',()=>{const b=otherEnd(link,a);if(!doc.pages.some(p=>p.id===b.page))return toast('Zielseite fehlt.');pageId=b.page;render();});inspectorButton(root,'Seitenverbindung lösen',()=>change(()=>doc.links=doc.links.filter(l=>!sources.some(a=>endpointKey(l.a)===endpointKey(a)||endpointKey(l.b)===endpointKey(a)))));}
}
const current=()=>doc?.pages.find(p=>p.id===pageId);
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,5500);}
function save(){if(!doc)return;doc.updated=Date.now();$('saveState').textContent='Wird gespeichert …';clearTimeout(saveTimer);const snapshot=clone(doc);enqueueSave(snapshot);}
// Keep only the latest unconfirmed draft in memory. A replaced session
// must never retry a write using the next user's login.
let unconfirmed=null,sessionEnded=false;
document.addEventListener('account-expired',event=>{
 sessionEnded=true;
 if(!unconfirmed)return;
 if(confirm('Die Sitzung ist beendet. Die letzte Speicherung wurde nicht bestätigt. Eine lokale Projektkopie herunterladen?')){
  download(new Blob([JSON.stringify(unconfirmed)],{type:'application/json'}),'SchaltBase - CAD Sicherung.json');
 }
 event.detail.handled=true;
});
function enqueueSave(snapshot){
 if(sessionEnded)return;
 snapshot=packProject(snapshot,others);
 unconfirmed=snapshot;
 saveQueue=saveQueue.catch(()=>{}).then(()=>{if(!sessionEnded)return database('save',snapshot);}).then(()=>{
  if(sessionEnded)return;
  if(unconfirmed===snapshot)unconfirmed=null;
  const i=docs.findIndex(d=>d.id===snapshot.id);if(i<0)docs.push(snapshot);else docs[i]=snapshot;if(doc?.id===snapshot.id)$('saveState').textContent=savedLabel();}).catch(e=>{if(doc?.id===snapshot.id)$('saveState').textContent='Nicht gespeichert – bitte Projekt sichern';toast('Speichern fehlgeschlagen: '+e.message);});return saveQueue;}
async function flush(){clearTimeout(saveTimer);if(doc)await enqueueSave(clone(doc));}
function remember(){undo.push(clone(doc));if(undo.length>60)undo.shift();redo=[];}
function change(fn,{ordered=false}={}){remember();const before=undo.at(-1);try{fn();if(!ordered)reconcilePageOrder(doc,before);}catch(error){doc=undo.pop();throw error;}save();render();}
function history(direction){linearStart=null;hoverPoint=null;const from=direction==='undo'?undo:redo,to=direction==='undo'?redo:undo;if(!from.length)return;const previousLanguage=doc.drawingLanguage;to.push(clone(doc));doc=from.pop();if(!current())pageId=doc.pages[0].id;selected=null;multi=[];wire=null;save();render();if(doc.drawingLanguage!==previousLanguage)refreshTemplateLanguage();}
function home(){$('schemaPdf').hidden=!can('cad',true);const q=$('projectSearch').value.toLowerCase();$('projectCount').textContent=docs.length;const shown=docs.filter(d=>`${d.name} ${d.order} ${d.address} ${projectSummary(d).names}`.toLowerCase().includes(q)).sort((a,b)=>b.updated-a.updated);$('projectList').innerHTML=shown.length?shown.map(d=>`<div class="project-row"><span class="project-mark" aria-hidden="true"><svg viewBox="0 0 24 24" width="23" height="23" stroke="currentColor" stroke-width="1.5" fill="none"><path d="M2 5h8l2 2h10v13H2zM2 10h20M7 13v4m5-4v4m5-4v4"/></svg></span><button class="project-open" data-open="${esc(d.id)}"><strong translate="no">${esc(d.name)}</strong><small>${projectSummary(d).count} ${projectSummary(d).count===1?'Verteilung':'Verteilungen'} · ${projectSummary(d).pages} Seiten · ${esc(d.address||'Noch keine Objektadresse')}</small></button><span class="project-edited">${d.updated?new Date(d.updated).toLocaleDateString('de-CH'):''}</span><span class="project-number">${esc(d.order||'Ohne Auftragsnummer')}</span><button data-remove="${esc(d.id)}" class="danger" aria-label="${esc(d.name)} löschen">Löschen</button></div>`).join(''):'<div class="empty"><h3>Platz für deine nächste Zeichnung.</h3><p>Erstelle ein Projekt oder öffne das Beispiel, um den Editor kennenzulernen.</p></div>';}
function open(d){rememberDocument('cad',d.id);changeNotice($('editor').querySelector('.editor-tools'),'cad',d.id);layout.classList.remove('show-left','show-right','focus-drawing');++templateRequest;macros.clear();libraryView('browse');$('resumeMacro').hidden=true;activeTemplate=null;linearStart=null;pendingAssembly=null;placementMetadata=null;hoverPoint=null;placementRotation=0;$('saveState').textContent=savedLabel();({doc,others}=unpackProject(d));drag=null;measurePoints=[];connectionSelection=[];selectionPage=null;deviceContext='';deviceSelections.clear();if(doc.pages.some((p,i)=>i&&p.number<doc.pages[i-1].number)){reconcilePageOrder(doc,d,{repair:true});save();}pageId=(doc.pages.find(p=>/^disposition$/i.test(p.title.trim()))||doc.pages.find(p=>p.type==='dispo')||doc.pages[0]).id;selected=null;multi=[];tool='select';undo=[];redo=[];wire=null;$('cadHome').hidden=true;$('editor').hidden=false;if(!templateCatalog)$('templateCategory').value=current().type==='dispo'?'Dispo':'Makro';loadTemplates();hydrateDetails();render();requestAnimationFrame(()=>{try{libraryWidth(Number(localStorage.getItem(localScope()+'cad-library-width'))||276);}catch{libraryWidth(276);}fit();});}
function setTool(t){linearStart=null;pendingAssembly=null;placementMetadata=null;measurePoints=[];placementDimensions=null;snapGuides=null;textClicks.reset();if(t!=='template')activeTemplate=null;placementRotation=0;$('templateScale').value='100';tool=t;wire=null;selected=null;multi=[];render();}
function render(){if(!doc)return;
 $('activeBoard').textContent=doc.distribution.name;
 $('linkedOrder').hidden=!serverMode||!doc.orderId||!can('orders');
 $('cadFiles').hidden=$('linkedOrder').hidden||!!account?.support;
 $('switchBoard').title=doc.distribution.name+' · Verteilungen verwalten';
 const regularSchema=current().type==='schema'&&!current().standardType;
 $('outgoings').hidden=!regularSchema||!can('cad',true);
 $('companyTemplates').hidden=!regularSchema;
 $('dispoMenu').hidden=current().type!=='dispo';
$('importPdfHere').hidden=!can('cad',true)||current().type!=='dispo'||!blankDistribution(doc);
$('view3D').hidden=current().type!=='dispo';if($('compareDispo'))$('compareDispo').hidden=current().type!=='dispo';if($('siteSizeSettings'))$('siteSizeSettings').hidden=current().type!=='dispo';if(selectionPage!==pageId){$('cursorPosition').textContent='X – · Y – mm';if(pendingAssembly||twoPointPart())tool='select';linearStart=null;pendingAssembly=null;placementMetadata=null;multi=[];connectionSelection=[];selectionPage=pageId;}drawingOptions();macros.update();$('projectTitle').textContent=doc.name;
 drawDesk(doc,current());
 $('placementKeys').textContent=twoPointPart()?'Punkt 1 → Punkt 2 · Esc beenden':tool==='template'?'Klick platzieren · R drehen · Esc beenden':'Mausrad: Zoom · Mitteltaste ziehen: Ansicht';$('toolCaption').textContent=tool==='template'?activeTemplate?templateCaption(activeTemplate):'':placementMetadata?.manualPart?partNames[placementMetadata.manualPart.type]+' platzieren':tool==='pan'?'Ansicht verschieben':tool==='select'?'Auswählen · Doppelklick auf BMK / Text zum Bearbeiten':tool==='wire'?'Verbindung zeichnen':tool==='terminal-strip'?'Klemmen platzieren':pendingAssembly?.kind==='assigned-contact'?'Kontakt platzieren':(symbols[tool]?.name||tool)+' platzieren';$('undo').disabled=!undo.length;$('redo').disabled=!redo.length;for(const id of ['deleteElement','duplicateElement'])$(id).disabled=!selected;$('rotate').disabled=!symbols[tool]&&!current().elements.some(e=>e.id===selected);$('deletePage').disabled=doc.pages.length===1;document.querySelectorAll('[data-tool]').forEach(b=>b.classList.toggle('active',b.dataset.tool===tool));drawPaper();inspector();$('deleteElement').disabled=!selected&&!multi.length;$('duplicateElement').disabled=multi.length>1||multi.some(s=>['line','text'].includes(s.kind))||!selected;$('rotate').disabled=multi.length>1||multi.some(s=>['line','text'].includes(s.kind))||(!symbols[tool]&&!current().elements.some(e=>e.id===selected));if(twoPointPart())$('rotate').disabled=true;}
function syncSelection(){selected=multi.length===1&&['element','wire'].includes(multi[0].kind)?multi[0].id:null;}
function paintSelection(){const svg=$('paper').querySelector('svg');if(!svg)return;let html='';for(const a of connectionSelection.filter(a=>a.page===pageId)){const pt=connectionPoint(doc,a);if(pt)html+=`<circle cx="${pt.x}" cy="${pt.y}" r="7" fill="#2584d030" stroke="#1767aa" stroke-width="1.5"/>`;}for(const item of multi){
 if(item.kind==='line'){const e=current().elements.find(e=>e.id===item.id),l=e&&templateLines(e.template)[item.index];if(l)html+=`<polyline points="${linePoints(e,current(),l).map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="#2463eb" stroke-width="2" vector-effect="non-scaling-stroke"/>`;}
 else if(item.kind==='text'){const b=selectionBounds(current(),item);if(b)html+=`<rect x="${b.left}" y="${b.top}" width="${Math.max(1,b.right-b.left)}" height="${Math.max(1,b.bottom-b.top)}" fill="#2584d015" stroke="#2584d0" stroke-width="1" vector-effect="non-scaling-stroke"/>`;}}

 if(drag?.marquee){const a=drag.start,b=drag.end||a;html+=`<rect x="${Math.min(a.x,b.x)}" y="${Math.min(a.y,b.y)}" width="${Math.abs(a.x-b.x)}" height="${Math.abs(a.y-b.y)}" fill="#2584d01c" stroke="#2584d0" stroke-width="1" stroke-dasharray="${b.x<a.x?'5 3':'none'}" vector-effect="non-scaling-stroke" pointer-events="none"/>`;}
 svg.insertAdjacentHTML('beforeend',`<g id="multiSelection" pointer-events="none">${html}</g>`);}
function selectionTarget(target){if(current().type==='dispo'){const parent=target.closest('[data-element]');if(parent)return {kind:'element',id:parent.dataset.element};}const text=target.closest('[data-template-text]');if(text&&lineMode)return {kind:'text',id:text.closest('[data-element]').dataset.element,key:text.dataset.templateText};const line=target.closest('[data-template-line]');if(line&&lineMode){const [id,index]=line.dataset.templateLine.split(':');return {kind:'line',id,index:Number(index)};}const wire=target.closest('[data-wire]');if(wire)return {kind:'wire',id:wire.dataset.wire};const element=target.closest('[data-element]');return element?{kind:'element',id:element.dataset.element}:null;}
function startSelection(event,pt){const hit=selectionTarget(event.target),add=event.ctrlKey||event.metaKey||event.shiftKey;event.preventDefault();if(add||!hit)textClicks.reset();
 if(!hit){drag={marquee:true,start:pt,end:pt,base:add?[...multi]:[],before:clone(doc),previous:[...multi]};if(!add)multi=[];syncSelection();}
 else if(add){multi=toggleSelection(multi,hit);syncSelection();render();return;}
 else{if(!multi.some(s=>selectionKey(s)===selectionKey(hit)))multi=[hit];syncSelection();drag={multiple:true,start:pt,last:pt,before:clone(doc),previous:clone(multi),moved:false,clickHit:hit,clickText:textTarget(event.target),clickX:event.clientX,clickY:event.clientY};}
 $('paper').setPointerCapture(event.pointerId);render();}
function drawPaper(){const p=current();
 $('zoomSelection').disabled=$('moveExact').disabled=!multi.length;
 $('paper').innerHTML=svgPage(doc,p,{editor:true,selected,selection:multi,lineMode,zoom});$('paper').dataset.tool=tool;$('paper').style.width=W*zoom+'px';$('paper').style.height=H*zoom+'px';$('zoomLabel').value=Math.round(zoom*100)+' %';$('sheetInfo').textContent=`A3 · 420 × 297 mm${p.type==='dispo'?' · 1:'+p.scale:''}`;$('elementCount').textContent=`${p.elements.length} Elemente · ${p.wires.length} Verbindungen${pageBus(p)?' · '+p.elements.filter(e=>e.autoConnect&&e.rotation===0&&!embeddedBus(e)).reduce((n,e)=>n+(e.template?.ports?.length||0),0)+' Auto-Anschlüsse':''}`;$('wireActions').hidden=!wire;wirePreview();drawPlacement();paintSelection();if(snapGuides)$('paper').querySelector('svg')?.insertAdjacentHTML('beforeend',snapGuidesMarkup(snapGuides));}
function placementOptions(){const percent=Number($('templateScale').value),scaled=tool==='template'&&activeTemplate?.category==='Schema';return {anchor:current()?.type==='dispo'?$('placementAnchor').value:undefined,clip:$('objectSnap').checked,tolerance:8/zoom,dimensions:scaled?{width:activeTemplate.width*percent/100,height:activeTemplate.height*percent/100}:placementDimensions};}
const macros=macroSidebar($('macroSidebar'),{
 currentPage:current,autoConnect:()=>$('autoConnect').checked,interfaceLanguage,drawingLanguage:()=>validLanguage(doc?.drawingLanguage),enlarge:showCatalogPreview,
 getPercent:()=>Number($('templateScale').value),
 setPercent(value){$('templateScale').value=String(value);drawPlacement();},
 choose(){libraryView('browse');$('templateSearch').focus();$('templateSearch').select();},
 manual(t){activeTemplate=t;const scale=$('templateScale').value;setTool('template');$('templateScale').value=scale;macros.update();document.querySelector('.drawing-layout').classList.remove('show-left');},
 changed(t){if(activeTemplate?.id===t.id)drawPlacement();},
 place(t,path,values){const e=macroAtPath(current(),t,path,{values,percent:Number($('templateScale').value),autoConnect:$('autoConnect').checked,terminalSide:macros.sideFor(t),draft:macros.draftFor(t)});change(()=>{current().elements.push(clone(e));selected=e.id;multi=[];hoverPoint=null;tool='select';});librarySettings.recent=rememberTemplate(librarySettings.recent,t.id);saveLibrarySettings();renderTemplates();return `Auf Pfad ${path} eingesetzt. Nächsten Pfad wählen oder Makro wechseln.`;}
});
function drawingPlacement(pt){
 if(!pt)return null;const p=current();
 if(pendingAssembly?.kind==='terminal-strip'){const source=pendingAssembly.sourceId?p.elements.find(e=>e.id===pendingAssembly.sourceId):null;if(pendingAssembly.sourceId&&!source)throw Error('Das gewählte Gerät wurde entfernt. Klemmen neu auswählen.');return terminalAssembly(doc,p,pendingAssembly.settings,pt,source);}
 const e=placement(p,tool,pt,$('snap').checked,placementRotation,activeTemplate,$('autoConnect').checked,placementOptions());if(!e)return null;
 if(tool==='template')applyTerminalSide(applyMacroDraft(e,macros.draftFor(activeTemplate)),macros.sideFor(activeTemplate));
 if(placementMetadata)Object.assign(e,placementMetadata);
 if(pendingAssembly?.kind==='assigned-contact'){const owner=findFunction(doc,pendingAssembly.owner);if(!owner)throw Error('Zugehöriges Gerät fehlt.');assignContact(doc,{page:p,element:e,key:'$',data:functionData(e)},owner,pendingAssembly.slotId);}
 return {elements:[e],wires:[]};
}
function drawPlacement(){const svg=$('paper').querySelector('svg');svg?.querySelector('#placementPreview')?.remove();if(!svg||drag)return;if(twoPointPart()){drawLinearPlacement(svg);return;}if(tool==='dimension'){drawMeasure();return;}try{const g=drawingPlacement(hoverPoint);if(g)svg.insertAdjacentHTML('beforeend',`<g id="placementPreview" pointer-events="none">${g.elements.map(e=>placementMarkup(e,current(),doc,zoom).replace('id="placementPreview"','')).join('')}<g stroke="#2463eb" fill="none" opacity=".6">${g.wires.map(w=>`<polyline points="${w.points.map(q=>q.x+','+q.y).join(' ')}"/>`).join('')}</g></g>`);}catch(error){$('drawingHint').textContent=error.message;}}
$('alignTemplates').onclick=()=>{let count=0;change(()=>{count=alignPage(current());});toast(count?`${count} Vorlagen ausgerichtet.`:'Keine passenden versetzten Anschlüsse gefunden.');};
$('snap').onchange=$('objectSnap').onchange=drawPlacement;
$('autoConnect').onchange=()=>{drawPlacement();macros.update();};
$('paper').onpointerleave=()=>{hoverPoint=null;drawPlacement();};
let autoFit=true;
function fit(){
 if(!doc)return;
 const v=$('viewport'), inset=parseFloat(getComputedStyle(v).paddingLeft)*2;
 autoFit=true;
 zoom=Math.max(.15,Math.min((v.clientWidth-inset)/W,(v.clientHeight-inset)/H,1.5));
 drawPaper();
}
function zoomToSelection(){
 const v=$('viewport'),box=extent(current(),multi);
 if(!box||drag)return;
 const target=fitRegion(box,v.clientWidth,v.clientHeight);
 autoFit=false;zoom=target.zoom;drawPaper();
 const paper=$('paper').getBoundingClientRect(), view=v.getBoundingClientRect();
 v.scrollLeft+=paper.left-view.left+target.x*zoom-v.clientWidth/2;
 v.scrollTop+=paper.top-view.top+target.y*zoom-v.clientHeight/2;
}
function moveChecked(p,items,dx,dy){
 moveSelection(p,items,dx,dy);
 if(p.type==='dispo')checkDispoMove(p,undo.at(-1).pages.find(q=>q.id===p.id));
}
function moveExact(){
 if(!multi.length||drag||wire)return;
 const items=multi,box=extent(current(),items);
 showForm('Exakt verschieben',[
  {key:'dx',label:'X in mm (+ rechts, − links)',value:0,type:'number',min:-10000},
  {key:'dy',label:'Y in mm (+ unten, − oben)',value:0,type:'number',min:-10000}
 ],({dx,dy})=>{
  const delta=offsetMm(current(),box,dx,dy);
  change(()=>{
   const moved=materializeLines(current(),items,uid);
   moveChecked(current(),moved,delta.dx,delta.dy);
   multi=moved;syncSelection();
  });
 });
 $('dialogFields').querySelector('input').select();
}
$('moveExact').onclick=moveExact;
$('zoomSelection').onclick=zoomToSelection;
function zoomBy(mult){navigation.zoomAt(zoom*mult);}
function field(root,title,value,callback,{type='text',min=0,max=10000,options=null}={}){const l=document.createElement('label');l.className='field'+(type==='checkbox'?' check':'');const name=document.createElement('span');name.textContent=title;const input=document.createElement(options?'select':type==='textarea'?'textarea':'input');if(options){for(const [v,label] of options){const o=document.createElement('option');o.value=v;o.textContent=label;input.append(o);}}else if(type!=='textarea')input.type=type;if(type==='checkbox')input.checked=Boolean(value);else input.value=value??'';input.setAttribute('aria-label',title);if(type==='number'){input.min=min;input.max=max;input.step='any';}input.onchange=()=>{let v=type==='checkbox'?input.checked:input.value;if(type==='number'){v=Number(v);if(input.value.trim()===''||!Number.isFinite(v)||v<min||v>max){toast(`Bitte einen Wert zwischen ${min} und ${max} eingeben.`);input.value=value;return;}}try{callback(v)}catch(e){toast(e.message);input.value=value;}};l.append(name,input);root.append(l);return input;}
function inspectorButton(root,label,action){const b=document.createElement('button');b.textContent=label;b.onclick=action;root.append(b);return b;}
function navigateTariff(page,element){pageId=page;selected=element;multi=[];connectionSelection=[];render();}
function referenceInspector(root,e,p){
 if(e.terminalStrip){for(const [key,label]of [['name','Klemmenleiste'],['number','Klemmennummer'],['label','Anschlussname']])field(root,label,e.terminalStrip[key],v=>change(()=>updateTerminal(doc,e,{[key]:v})),key==='number'?{type:'number',min:1,max:9999}:{});return;}
 tariffInspector(root,doc,p,e,{field,button:inspectorButton,change,navigate:navigateTariff});
 if(p.type==='schema'&&isRse(e)){
 if(e.template?.ports?.some(pt=>/^L[123]$/.test(pt.phase)))field(root,'RSE – Einspeisephase',rsePhase(e),v=>change(()=>setRsePhase(e,v)),{options:['L1','L2','L3'].map(v=>[v,v])});
 for(const [i,t]of rseLegend(e).entries())field(root,'RSE-Legende '+i,e.textEdits?.[t.key]??t.text,v=>change(()=>{e.textEdits??={};e.textEdits[t.key]=v;}));
 }
 const keys=functionKeys(e);if(!keys.length)return;const box=document.createElement('section');box.className='reference-settings';root.append(box);const heading=document.createElement('h3');heading.textContent='Geräteeinstellungen / Hersteller';box.append(heading);
 const context=doc.id+':'+p.id+':'+e.id;if(deviceContext!==context){deviceContext=context;deviceKey=inspectorFunctionKey(e,deviceSelections.get(context));devicePickerView={};}deviceKey=inspectorFunctionKey(e,deviceKey);const key=deviceKey;
 if(p.type==='schema')for(const meterKey of keys.filter(k=>e.kind==='meter'||e.template?.labels?.some(l=>l.key===k&&l.letter==='P')))field(box,'Zählerbeschriftung / Verwendungszweck · '+functionBmk(doc,p,e,meterKey),functionData(e,meterKey).description||'',v=>change(()=>updateFunction(doc,{page:p,element:e,key:meterKey,data:functionData(e,meterKey)},{description:v})));
 if(e.template)field(box,'Gerät in Vorlage',key,v=>{deviceKey=v;deviceSelections.set(context,v);inspector();},{options:keys.map(k=>[k,`${functionBmk(doc,p,e,k)} · ${k}`])});
 const data=functionData(e,key),update=(k,v)=>change(()=>updateFunction(doc,{page:p,element:e,key,data}, {[k]:v}));
 if(p.type==='schema'&&protectionFields(e.template).some(f=>f.key===key)){
  const articleBox=document.createElement('div');box.append(articleBox);
  const draft={values:{...e.textEdits},manualCables:macroBindings(e.template).map(b=>b.cableKey),names:Object.fromEntries(outgoingFields(e.template).map(f=>[f.key,functionData(e,f.key).description??e.textEdits?.[f.textKey]??f.value??''])),side:e.terminalSide||'original',articles:{[key]:data.protectionArticleId||data.protectionSpecId||''},manufacturerBound:{[key]:Boolean(data.protectionArticleId)}};
  protectionPicker(articleBox,e.template,draft,message=>{change(()=>applyMacroDraft(e,draft));toast(message);},key,devicePickerView);
 }

 if(p.type==='schema'&&e.kind!=='meter'&&!e.template?.labels?.some(l=>l.key===key&&l.letter==='P'))field(box,'Verwendungszweck / Beschriftung unten',data.description||'',v=>update('description',v));
 if(p.type==='schema'&&e.template)field(box,'Gruppenname dieses Geräts',data.circuitName||'',v=>update('circuitName',v));
 if(p.type==='schema')for(const fuseKey of keys.filter(k=>protectionKind(e,k)==='fuse')){
 const fuseData=functionData(e,fuseKey),setFuse=(k,v)=>change(()=>{e.functions??={};e.functions[fuseKey]={...functionData(e,fuseKey),[k]:v};});
 field(box,'Sicherungsaufbau · '+functionBmk(doc,p,e,fuseKey),fuseData.fuseSystem||'conventional',v=>setFuse('fuseSystem',v),{options:Object.entries(fuseSystems)});
 field(box,'Sicherungsbaugrösse · '+functionBmk(doc,p,e,fuseKey),fuseData.fuseSize||'auto',v=>setFuse('fuseSize',v),{options:[['auto','Automatisch aus Schema / Stromstärke'],...Object.entries(fuseNames).filter(([k])=>fuseData.fuseSystem!=='vertigroup185'||!['DII','DIII','NH000'].includes(k))]});
 }
 if(p.type==='schema'&&hasLsSettings(e,key)){
 field(box,'LS / FI-LS-Aufbausystem',data.breakerSystem||'conventional',v=>update('breakerSystem',v),{options:[['conventional','Konventionell'],['smissline','Smissline'],['uniway','Uniway']]});
 if(data.breakerSystem==='uniway'){const hint=document.createElement('p');hint.textContent='Auswahl gespeichert. Die automatische Disposition für dieses System ist noch nicht konfiguriert.';box.append(hint);}
 if(!protectionFields(e.template).some(f=>f.key===key))field(box,'Hersteller / Aufbausystem',data.manufacturer||'auto',v=>update('manufacturer',v),{options:[['auto','Aus Vorlage'],['schneider','Schneider · N integriert'],['hager','Hager · getrennte Bauformen']]});
 field(box,'Smissline · Hilfskontakt links (9 mm)',data.smisslineHK??/HK|Hilfskontakt/i.test(e.template?.name||e.value||''),v=>update('smisslineHK',v),{type:'checkbox'});
 if(e.kind==='ls'||protectionKind(e,key)==='ls')field(box,'Smissline · N-Trenner rechts',data.smisslineNeutral??/PN|[123]N/.test(e.template?.name||e.value||''),v=>update('smisslineNeutral',v),{type:'checkbox'});
 field(box,'Smissline-Einspeisung · Strom (A, 0 = aus Schema/Projekt)',data.smisslineFeedCurrent||0,v=>update('smisslineFeedCurrent',v),{type:'number',min:0,max:1600});
 field(box,'Smissline-Einspeisung · von Sicherung (BMK)',data.smisslineFeedFrom||'',v=>update('smisslineFeedFrom',v));
 field(box,'LS-Ausführung',data.lsMode||'allpole',v=>update('lsMode',v),{options:[['allpole','Allpoliges Gerät'],['individual','Einzelpole auf Kupferschienen']]});
 }
 field(box,'Funktion',data.role,v=>update('role',v),{options:[['none','Keine Zuordnung'],['coil','Schütz / Relaisspule'],['contact','Kontakt']]});
 if(data.role==='none')return;
 const badge=document.createElement('p');badge.className='property-tag';badge.textContent=`BMK: ${functionBmk(doc,p,e,key)} · Standort ${referenceLocation(e,p,key)}`;box.append(badge);
 if(data.role==='coil')inspectorButton(box,'Kontakte konfigurieren / platzieren',showContacts);
 if(data.role==='coil')field(box,'BMK manuell (leer = automatisch)',data.bmk||'',v=>update('bmk',v));
 if(data.role==='contact'){
  const owners=allFunctions(doc).filter(f=>f.data.role==='coil'),owner=findFunction(doc,data.owner),idx=owners.findIndex(f=>f.page.id===owner?.page.id&&f.element.id===owner?.element.id&&f.key===owner?.key);
  field(box,'Zugehöriger Schütz',idx<0?'':String(idx),v=>change(()=>assignContact(doc,{page:p,element:e,key,data},v===''?null:owners[Number(v)])),{options:[['',data.owner&&idx<0?'Zuordnung fehlt – neu wählen':'Noch nicht zugeordnet'],...owners.map((f,i)=>[String(i),`${functionBmk(doc,f.page,f.element,f.key)} · Blatt/Pfad ${referenceLocation(f.element,f.page,f.key)} · ${drawingPageTitle(f.page,doc.drawingLanguage)}`])]});
  field(box,'Kontaktart',data.contactType,v=>update('contactType',v),{options:[['NO','Schliesser'],['NC','Öffner'],['CO','Wechsler']]});
  field(box,'Kontaktanschlüsse',data.terminals,v=>update('terminals',v));
  field(box,'Verweis zur Spule (leer = automatisch)',data.referenceOverride||'',v=>update('referenceOverride',v));
  field(box,'Verweis im Kontaktspiegel (leer = automatisch)',data.mirrorReferenceOverride||'',v=>update('mirrorReferenceOverride',v));
  if(owner)inspectorButton(box,'Zur Schützspule springen',()=>{pageId=owner.page.id;selected=owner.element.id;deviceKey=owner.key;render();});
 }else{
  const contacts=allFunctions(doc).filter(f=>f.data.role==='contact');const help=document.createElement('p');help.className='hint';help.textContent=contacts.length?'Kontakte zuordnen. BMK und Blatt/Pfad werden automatisch übernommen.':'Zuerst einen Kontakt platzieren oder in dessen Eigenschaften die Funktion «Kontakt» wählen.';box.append(help);
  for(const c of contacts){const belongs=c.data.owner?.page===p.id&&c.data.owner.element===e.id&&c.data.owner.key===key;
   field(box,`${c.data.terminals} · ${referenceLocation(c.element,c.page,c.key)} · ${drawingPageTitle(c.page,doc.drawingLanguage)}${c.data.owner&&!belongs?' (anderer Schütz)':''}`,belongs,v=>change(()=>assignContact(doc,c,v?{page:p,element:e,key,data}:null)),{type:'checkbox'});
   if(belongs)inspectorButton(box,`Kontakt ${referenceLocation(c.element,c.page,c.key)} öffnen`,()=>{pageId=c.page.id;selected=c.element.id;deviceKey=c.key;render();});
  }
  field(box,'Kontaktspiegel X-Versatz',data.mirrorX||0,v=>update('mirrorX',v),{type:'number',min:-3000,max:3000});field(box,'Kontaktspiegel Y-Versatz',data.mirrorY||0,v=>update('mirrorY',v),{type:'number',min:-3000,max:3000});
 }
}
function inspector(){
 $('linkedDevices').hidden=true;
 const root=$('inspector');if(multi.length>1||multi.some(s=>['line','text'].includes(s.kind))){root.replaceChildren();const title=document.createElement('h2');title.className='inspector-title';title.textContent=multi.length+' Objekte ausgewählt';root.append(title);const hint=document.createElement('p');hint.className='hint';hint.textContent='Strg-/Cmd-Klick ergänzt oder entfernt Objekte. Auswahl ziehen zum gemeinsamen Verschieben. Entf löscht die Auswahl.';root.append(hint);if(multi.length===1&&multi[0].kind==='line')inspectorButton(root,'Endpunkte bearbeiten',()=>change(()=>{multi=materializeLines(current(),multi,uid);syncSelection();}));if(multi.length===1&&multi[0].kind==='text')inspectorButton(root,'Text bearbeiten',()=>editTemplateText(current().elements.find(e=>e.id===multi[0].id),multi[0].key));inspectorButton(root,'Auswahl löschen',deleteSelected);if(multi.some(s=>['line','text'].includes(s.kind)))inspectorButton(root,'Ganze Vorlage löschen',()=>change(()=>{for(const id of new Set(multi.map(s=>s.id)))removeElement(current(),id);multi=[];selected=null;}));return;}if(root.dataset.selection!==(selected||pageId))root.parentElement.scrollTop=0;root.dataset.selection=selected||pageId;root.replaceChildren();const p=current(),e=p.elements.find(e=>e.id===selected),w=p.wires.find(w=>w.id===selected);const title=document.createElement('h2');title.className='inspector-title';title.textContent=e?(partNames[e.manualPart?.type]||(e.template?templateCaption(e.template):'')||symbols[e.kind].name):w?'Verbindung':'Seiteneinstellungen';root.append(title);
 if(e){
  const key=inspectorFunctionKey(e,deviceSelections.get(doc.id+':'+p.id+':'+e.id));
  deviceLinks(doc,p,e,key,(page,element,sourceKey)=>{
   layout.classList.remove('show-right','show-left');
   if(page.type==='schema'&&sourceKey){
    deviceContext='';
    deviceSelections.set(doc.id+':'+page.id+':'+element.id,sourceKey);
   }
   goToPlanItem(page,element);
   if(page.type==='dispo')zoomToSelection();
  });
  if(key&&p.type==='schema'&&e.template){
   const headline=document.createElement('strong');
   headline.translate=false;headline.className='device-bmk';
   headline.textContent=functionBmk(doc,p,e,key);
   title.prepend(headline);
  }
  if(terminalBands(e.template).length)field(root,'Klemmenkennzeichnung',e.terminalSide||'original',v=>change(()=>applyTerminalSide(e,v)),{options:terminalSideOptions});if(p.type==='dispo'&&e.frameStyle==='incoming-terminal')field(root,'SPD mit Einspeiseklemmen verschieben',e.spdCoupled!==false,v=>change(()=>e.spdCoupled=v),{type:'checkbox'});if(p.type==='schema'&&e.template?.labels?.some(l=>l.letter==='P')&&e.template.details?.ends?.length)field(root,'Untere Klemmen und Leitungen anzeigen',!e.continuationOnly,v=>change(()=>e.continuationOnly=!v),{type:'checkbox'});if(p.type==='schema'&&e.template)inspectorButton(root,'Überstehende Leitungen an Verweisen kürzen',()=>change(()=>{const n=trimContinuationTails(doc,p,e);toast(n?`${n} Leitungen gekürzt.`:'Keine freien Leitungsenden an zugeordneten Verweisen gefunden.');}));if(p.type==='dispo'&&e.dispoSource&&['ls','fils'].includes(e.dispoKind)){const src=e.dispoSource,source=doc.pages.find(q=>q.id===src.page)?.elements.find(q=>q.id===src.element);if(source){const data=functionData(source,src.key),set=(k,v)=>change(()=>{source.functions??={};source.functions[src.key]={...functionData(source,src.key),[k]:v};for(const q of p.elements)if(q.dispoSource?.element===src.element&&q.dispoSource?.page===src.page&&q.dispoSource?.key===src.key)q[k]=v;});field(root,'Hersteller',data.manufacturer||'auto',v=>set('manufacturer',v),{options:[['auto','Aus Vorlage'],['schneider','Schneider'],['hager','Hager']]});field(root,'LS-Ausführung',data.lsMode||'allpole',v=>set('lsMode',v),{options:[['allpole','Allpoliges Gerät'],['individual','Einzelpole auf Kupferschienen']]});inspectorButton(root,'Anordnung vergleichen',()=>$('compareDispo').click());}}if(p.type==='dispo'&&e.dispoSource&&e.dispoKind!=='meter')inspectorButton(root,'Gerätegruppe auswählen',()=>{multi=dispoGroup(p,e.id).map(e=>({kind:'element',id:e.id}));syncSelection();render();});if(e.template){const texts=e.template.details?.texts||[];if(texts.length){let key=texts[0].key;field(root,'Text in Vorlage',key,v=>key=v,{options:texts.map(t=>[t.key,(e.textEdits?.[t.key]??t.text).slice(0,90)])});inspectorButton(root,'Gewählten Vorlagentext bearbeiten',()=>editTemplateText(e,key));}}if(e.manualPart)inspectorButton(root,'Aufbau bearbeiten',()=>insertDispoPart(e.manualPart.type,e));else referenceInspector(root,e,p);if(p.type==='schema')field(root,'Gruppe / Zählerbeschriftung',e.circuitName||'',v=>change(()=>e.circuitName=v));if(e.template){const hint=document.createElement('p');hint.className='hint';hint.textContent=e.template.semanticVersion===2?'Kennzeichen folgen automatisch Blattnummer und Strompfad. Breite/Höhe in mm.':'Ältere Grafikvorlage: Für automatische Kennzeichen bitte aus der Bibliothek neu einsetzen.';root.append(hint);}const update=(k,v)=>change(()=>{if(p.type==='dispo'&&['x','y'].includes(k)){moveChecked(p,[{kind:'element',id:e.id}],k==='x'?v-e.x:0,k==='y'?v-e.y:0);return;}if(e.manualPart)validateManualPart({...e,[k]:v},()=>{throw Error('Die Masse passen nicht zum Aufbauteil. Im Aufbauassistenten Randabstände und Sockel prüfen.');});e[k]=v;if(e.dispoSource&&['width','height','depth'].includes(k))e.dimensionsConfirmed=false;});if(e.template?.ports?.length&&!embeddedBus(e))field(root,'Mit Sammelschienen verbinden',e.autoConnect,v=>{
   if(v&&!alignToBus({...e},p)){toast('Die Anschlüsse erreichen die Sammelschiene nicht.');inspector();return;}
   change(()=>{e.autoConnect=v;if(v)alignToBus(e,p);});
  },{type:'checkbox'});if(e.template?.labels?.length){const labels=document.createElement('p');labels.className='property-tag';labels.textContent=functionKeys(e).map(key=>functionBmk(doc,p,e,key)).join(' · ');root.append(labels);}if(e.template||functionData(e).role==='none')field(root,e.template?.labels?.length?'Zusatzkennzeichen':'Kennzeichen',e.tag,v=>update('tag',v));field(root,'Wert / Typ',e.value,v=>update('value',v));if(!['junction','reference'].includes(e.kind))field(root,'Beschriftung',e.text,v=>update('text',v),{type:'textarea'});
 const grid=document.createElement('div');grid.className='inspector-grid';root.append(grid);for(const [k,label] of [['x','X'],['y','Y']])field(grid,label,e[k],v=>update(k,v),{type:'number',min:-1000,max:3000});if(e.measure)field(root,'Massrichtung',e.measure.axis,v=>change(()=>e.measure.axis=v),{options:[['horizontal','Horizontal'],['vertical','Vertikal']]});if(!e.measure&&!symbols[e.kind].ports.length)for(const [k,label] of [['width','Breite'],['height','Höhe']])field(grid,(e.manualPart&&['rail','duct'].includes(e.kind)?k==='width'?'Länge':'Breite':label)+(['cabinet','rail','duct','module','plate','template'].includes(e.kind)?' (mm)':' (Zeichnung)'),e[k],v=>update(k,v),{type:'number',min:e.kind==='template'?.001:1});if(p.type==='dispo'&&['cabinet','module','duct','rail'].includes(e.kind)){field(root,'Tiefe (mm)',e.depth||80,v=>update('depth',v),{type:'number',min:1,max:4000});if(e.dispoSource){const hint=document.createElement('p');hint.className='hint';hint.textContent=e.dimensionsConfirmed?'Gerätemasse bestätigt':'Gerätemasse sind Planungsannahmen. Artikelmasse prüfen.';root.append(hint);field(root,'Gerätemasse geprüft',e.dimensionsConfirmed===true,v=>update('dimensionsConfirmed',v),{type:'checkbox'});inspectorButton(root,'Gerät im Schema öffnen',()=>{const source=doc.pages.find(q=>q.id===e.dispoSource.page);if(!source||!source.elements.some(x=>x.id===e.dispoSource.element)){toast('Quellgerät wurde entfernt.');return;}pageId=source.id;selected=e.dispoSource.element;multi=[{kind:'element',id:selected}];render();});}}field(root,'Drehung',e.rotation,v=>update('rotation',Number(v)),{options:[[0,'0°'],[90,'90°'],[180,'180°'],[270,'270°']]});field(root,'Gestrichelt',e.dashed,v=>update('dashed',v),{type:'checkbox'});
 if(e.kind==='reference'){field(root,'Zielseite',e.targetPage,v=>update('targetPage',v),{options:[['','Zielseite wählen'],...doc.pages.map(p=>[p.id,`${p.number} · ${drawingPageTitle(p,doc.drawingLanguage)}`])]});field(root,'Zielpfad',e.targetPath,v=>update('targetPath',Number(v)),{options:Array.from({length:10},(_,i)=>[i,String(i)])});}
 }else if(w){field(root,'Leiter / Beschriftung',w.label,v=>change(()=>w.label=v));
 if(p.type==='schema'){
  const cable=document.createElement('details'),title=document.createElement('summary');title.textContent='Kabeldaten für die Kabelliste';cable.append(title);root.append(cable);
  for(const [key,label] of Object.entries(cableFields))field(cable,label,w.cable?.[key]||'',v=>change(()=>{w.cable={...w.cable,[key]:v.trim()};}),{}).maxLength=120;
 }field(root,'Gestrichelt (z. B. N)',w.dashed,v=>change(()=>w.dashed=v),{type:'checkbox'});const hint=document.createElement('p');hint.className='hint';hint.textContent='Linie ziehen zum Verschieben. Blaue Endpunkte ziehen zum Neuverbinden; Anschlussfang verbindet mit Symbolen, Vorlagenpunkten oder anderen Leitungsenden.';root.append(hint);
 for(const [i,name] of [[0,'Start'],[w.points.length-1,'Ende']]){const ref=i===0?'from':'to',position=endpoint(p,w[ref],w.points[i]);for(const axis of ['x','y'])field(root,name+' '+axis.toUpperCase(),position[axis],v=>change(()=>{w.points[i]={x:position.x,y:position.y,[axis]:v};w[ref]=null;}),{type:'number',min:-1000,max:3000});if(w[ref])inspectorButton(root,name+' lösen',()=>change(()=>{w.points[i]={x:position.x,y:position.y};w[ref]=null;}));}field(root,'Direkte Linie',w.direct,v=>change(()=>w.direct=v),{type:'checkbox'});
 }else{field(root,'Seitentitel',p.title,v=>change(()=>p.title=v));field(root,'Blattnummer',p.number,v=>{if(!Number.isInteger(v)||doc.pages.some(q=>q!==p&&q.number===v))throw Error('Bitte eine eindeutige ganze Blattnummer wählen.');change(()=>p.number=v);},{type:'number',min:1,max:9999});if(p.type==='dispo'){
 cabinetSummary(root,doc,p);
 const cabinet=propertyGroup(root,'Aufbau',true),settings=propertyGroup(root,'Reserve und Einteilung'),details=propertyGroup(root,'Darstellung und Ausbau');
 const config={...defaultConfig(),...p.dispoConfig},conventional=config.distributionType==='standing'&&config.buildSystem==='standard'&&p.elements.some(e=>e.dispoStructure?.some(a=>a.frameStyle==='cabinet-terminal'));const set=(key,value)=>{
  if(['reserveMeters','emptyReserveMeters'].includes(key)&&!Number.isInteger(value))throw Error('Reserveplätze als ganze Anzahl eingeben.');
  if(key==='reserveMeters'&&value<(config.emptyReserveMeters||0))throw Error('Zuerst die Anzahl unausgebauter Plätze reduzieren.');
  change(()=>{
   if(key==='groupColors'){p.dispoConfig={...config,groupColors:value};if(p.appliedConfig)p.appliedConfig.groupColors=value;}
   else saveDispoSettings(p,{...config,[key]:value});
  });
 };
 const status=document.createElement('p');status.className='hint';status.textContent=config.autoSize?'Automatische Berechnung nach Einbau- und Durchgangsmassen aktiv.':'Manuelle Rahmenmasse aktiv.';cabinet.append(status);
 inspectorButton(cabinet,'Einbaumasse / Reserve',()=>$('siteSizeSettings').click());
 inspectorButton(cabinet,'Felder zuordnen',()=>$('fieldPlan').click());
 inspectorButton(cabinet,doc.pdfSchema?pdfReviewLabel(doc.pdfSchema)+' · Varianten vergleichen':'Varianten vergleichen',()=>$('compareDispo').click());
 if(can('cad',true)&&blankDistribution(doc))inspectorButton(cabinet,'Schema-PDF einlesen',()=>$('importPdfHere').click());
 inspectorButton(cabinet,'Manuelle Eingabe',()=>editManualSettings(p,showForm,next=>{change(()=>saveDispoSettings(p,next));toast('Manuelle Masse gespeichert. Unter «Varianten vergleichen» die gewünschte Anordnung übernehmen.');}));
 field(settings,'Reserve-Zählerplätze gesamt (inkl. Schema)',config.reserveMeters,v=>set('reserveMeters',v),{type:'number',min:0,max:120});
 field(settings,'Davon unausgebaut',config.emptyReserveMeters||0,v=>set('emptyReserveMeters',v),{type:'number',min:0,max:config.reserveMeters||0});
 field(settings,'Sicherungen – Hersteller für alle',config.breakerManufacturer,v=>set('breakerManufacturer',v),{options:[['auto','Einzeleinstellungen / Vorlagen'],['hager','Hager – L1 oben, L2 Mitte, L3 unten'],['schneider','Schneider – nebeneinander']]});
 if(!root.querySelector('.cabinet-facts')){const result=document.createElement('p');result.className='hint';result.textContent=`Letzter Aufbau: ${config.width} × ${config.height} × ${config.depth} mm · ${(config.fieldWidths||[config.width]).join(' + ')} mm · ${config.fields} Feld(er)`;cabinet.append(result);}
 for(const [key,label,min,max] of [['width','Rahmenbreite (mm)',300,10000],['height','Rahmenhöhe (mm)',400,4000],['depth','Rahmentiefe (mm)',165,1500],['fields','Felder',1,12],['reserve','Platzreserve Geräte (%)',0,60],['topHeight','Obere Zone (mm)',200,500],['fuseHeight','Sicherungszone (mm)',200,1600]]){if(['width','height','depth','fields'].includes(key)||conventional&&['topHeight','fuseHeight'].includes(key))continue;field(settings,label,config[key],v=>{if(['width','fields'].includes(key))change(()=>{saveDispoSettings(p,{...config,[key]:v});delete p.dispoConfig.fieldWidths;});else set(key,v);},{type:'number',min,max});}
 if(conventional){const note=document.createElement('p');note.className='hint';note.textContent='Konventioneller Schrank · Apparateplatten 250 mm. Anschlussraum unter «Einbaumasse / Reserve» einstellen.';settings.append(note);}
 else field(settings,'Plattenbreite',config.plateWidth,v=>set('plateWidth',Number(v)),{options:[[250,'250 mm'],[500,'500 mm'],[750,'750 mm']]});
 field(details,'Gruppenfarben in 2D / PDF',config.groupColors!==false,v=>set('groupColors',v),{type:'checkbox'});
 if(!conventional)field(details,'500er-Platte: Mittelsteg',config.bridgeMode||'auto',v=>set('bridgeMode',v),{options:[['auto','Automatisch optimieren'],['keep','Mittelsteg behalten'],['remove','Mittelsteg entfernen']]});
 field(details,'Zählerplätze in 3D',config.meterState,v=>set('meterState',v),{options:[['prepared','Vorbereitet, ohne Zähler'],['installed','Zähler eingesetzt']]});
 field(details,'Rückwand PVC',config.rearPanel,v=>set('rearPanel',v),{type:'checkbox'});
 }if(p.type==='dispo')field(root,'Massstab 1 :',p.scale,v=>change(()=>setDispoScale(p,Number(v))),{options:[...new Set([1,2,5,7.5,10,20,50,100,p.scale])].sort((a,b)=>a-b).map(n=>[n,String(n).replace('.',',')])});field(root,'Raster anzeigen',p.grid,v=>change(()=>p.grid=v),{type:'checkbox'});if(p.type==='schema'&&pageBus(p)?.source){
  const info=document.createElement('p');info.className='hint';info.textContent='Sammelschienen aus der Vorlage aktiv.';root.append(info);
 }else if(p.type==='schema')field(root,'Sammelschienen L1 / L2 / L3 / N',p.bus,v=>change(()=>p.bus=v),{type:'checkbox'});if(p.type==='schema'){const previous=doc.pages.filter(q=>q.type==='schema'&&q!==p&&q.number<p.number).sort((a,b)=>b.number-a.number)[0];if(previous)inspectorButton(root,`Sammelschienen von Blatt ${previous.number} übernehmen`,()=>change(()=>inheritBus(doc,previous,p)));}const hint=document.createElement('p');hint.className='hint';hint.textContent='Element auswählen, um Kennzeichen, Abmessungen und weitere Eigenschaften zu bearbeiten.';root.append(hint);}
}
function showForm(title,fields,submit){if(fields.some(f=>f.key==='customer')){const source=title==='Neues CAD-Projekt'?{}:doc;fields=[...fields,...[['contact','Kontaktperson beim Kunden'],['customerNumber','Kundennummer'],['customerAddress','Kundenadresse'],['customerEmail','E-Mail Kunde'],['customerPhone','Telefon Kunde']].filter(([key])=>!fields.some(f=>f.key===key)).map(([key,label])=>({key,label,type:key==='customerAddress'?'textarea':'text',value:source?.[key]||''}))];}$('dialogTitle').textContent=title;$('dialogError').textContent='';$('dialogFields').replaceChildren();$('formDialog').classList.toggle('site-settings-dialog',fields.some(f=>f.layout==='site-dimension'));const data={};for(const f of fields){data[f.key]=f.value??'';const input=field($('dialogFields'),f.label,f.value,v=>data[f.key]=v,f);input.dataset.key=f.key;if(f.layout)input.closest('label').classList.add(f.layout);if(f.key==='supportSpacing185')input.closest('label').hidden=data.buildSystem!=='vertigroup185';if(f.key==='buildSystem')input.addEventListener('change',()=>{const support=$('dialogFields').querySelector('[data-key="supportSpacing185"]');if(support)support.closest('label').hidden=input.value!=='vertigroup185';});}const cabinetFields=()=>{for(const [key,kind] of [['plinthHeight','standing'],['cabinetTopHeight','standing'],['wallMount','wall']]){const input=$('dialogFields').querySelector(`[data-key="${key}"]`);if(input)input.closest('label').hidden=data.distributionType!==kind;}};cabinetFields();$('dialogFields').querySelector('[data-key="distributionType"]')?.addEventListener('change',cabinetFields);dialogSubmit=()=>{for(const input of $('dialogFields').querySelectorAll('[data-key]'))data[input.dataset.key]=input.type==='number'?Number(input.value):input.value;return submit(data);};attachCustomerPicker({customer:$('dialogFields').querySelector('[data-key=customer]'),contact:$('dialogFields').querySelector('[data-key=contact]'),apply:s=>fillCustomerFields($('dialogFields'),{customer:'[data-key=customer]',number:'[data-key=customerNumber]',contact:'[data-key=contact]',address:'[data-key=customerAddress]',email:'[data-key=customerEmail]',phone:'[data-key=customerPhone]'},s)});$('formDialog').showModal();}
$('dialogForm').onsubmit=async e=>{e.preventDefault();try{await dialogSubmit();$('formDialog').close();}catch(e){$('dialogError').textContent=e.message;}};$('closeDialog').onclick=()=>$('formDialog').close();
function blankDistribution(d){
 return !d.pdfSchema&&d.pages.every(p=>p.standardType||!p.elements.length&&!p.wires.length);
}
let pdfTarget=null;
$('schemaPdf').onclick=()=>{pdfTarget=null;$('schemaPdfFile').click();};
$('importPdfHere').onclick=()=>{pdfTarget={source:doc,target:current()};$('schemaPdfFile').click();};
$('schemaPdfFile').onchange=async e=>{
 const file=e.target.files[0],existing=pdfTarget;
 e.target.value='';
 if(!file||!can('cad',true))return;
 try{
  const pdfSchema=await importPdf(file);if(!pdfSchema)return;
  const draft=existing?{...existing.source,pdfSchema}:addStandardPages({...project('Dispo aus PDF',interfaceLanguage()),distribution:{id:uid(),name:'HV'},pdfSchema});
  if(!existing)draft.pages=draft.pages.filter(p=>p.type!=='schema'||p.standardType);
  const p=existing?.target||draft.pages.find(p=>p.type==='dispo');
  const config=p.dispoConfig||{...defaultConfig(),autoSize:true,maxWidth:3000,maxHeight:2200};
  openDispoVariants({doc:draft,page:{...p,dispoConfig:config},newProject:!existing,onApply:async(g,preview)=>{
   if(!can('cad',true))throw Error('Schreibrecht für Schema & Dispo erforderlich.');
   if(existing){
    if(!blankDistribution(existing.source))throw Error('Die Verteilung ist bereits belegt.');
    applyAutomaticResult(existing.source,p,g,preview);
   }else{
    if(!preview.name.trim())throw Error('Bitte einen Projektnamen eingeben.');
    // The name can be edited while variants are being computed.
    if(preview.name.trim()!=='Dispo aus PDF'){
     g={...g,elements:clone(g.elements.filter(e=>!e.dispoDescription))};
     addDispositionDescription(g,p,{...preview,name:preview.name.trim()});
    }
    const pages=preview.pages.map(q=>q===p?{...q,grid:false,elements:g.elements,scale:g.scale,dispoConfig:g.config}:q);
    const record=validateProject({...preview,name:preview.name.trim(),pages});
    // Only retain an assignment made in this dialog, never one from a JSON import.
    if(preview.orderId)Object.assign(record,{orderId:preview.orderId,plantIds:preview.plantIds});
    await database('save',record);docs.push(record);open(record);
   }
   toast('Dispo übernommen. Geräte, Masse und Einspeisung am Original prüfen.');
  }});
 }catch(error){toast(error.message);}
};
async function projectForm(source,initialId){
 const edit=!!source;
 const orders=mayAssign()?await loadCadOrders().catch(()=>{toast('Aufträge konnten nicht geladen werden.');return null;}):null;
 if(edit&&doc!==source||!edit&&doc)return;
 const boardId=edit?source.distribution.id:uid();
 const fields=edit?
  ['name','order','schema','customer','address','author','date','ratedCurrent'].map((key,i)=>({
   key,label:['Projektname','Auftragsnummer','Schemanummer dieser Verteilung','Kunde','Objektadresse','Gezeichnet von','Datum','Bemessungsstrom der Verteilung (z. B. 100 A)'][i],
   value:source[key],type:key==='date'?'date':'text'
  })):
  [{key:'name',label:'Projektname',value:''},{key:'firstBoard',label:'Erste Verteilung',value:'HV'},{key:'order',label:'Auftragsnummer'},{key:'customer',label:'Kunde'},{key:'address',label:'Objektadresse'}];
 fields.push(projectLanguageField(edit?source.drawingLanguage:interfaceLanguage()));
 let link=()=>({});
 showForm(edit?'Projektdaten':'Neues CAD-Projekt',fields,async data=>{
  if(!data.name.trim())throw Error('Bitte einen Projektnamen eingeben.');
  const assignment=link();if(!assignment)return;
  if(edit){
   change(()=>{
    Object.assign(doc,data,assignment);
    if(!doc.orderId)delete doc.plantIds;
   });
   refreshTemplateLanguage();return;
  }
  const {firstBoard,...shared}=data;
  const d=addStandardPages({...project(data.name),...shared,...assignment,distribution:{id:boardId,name:distributionName(firstBoard)}});
  await database('save',d);docs.push(d);open(d);
 });
 const root=$('dialogFields'),input=k=>root.querySelector('[data-key="'+k+'"]');
 if(orders){
  link=mountOrderPicker({root,orders,source:source||{},initialId,fields:input,
   boards:edit?[doc,...others].map(b=>b.distribution):[{id:boardId}]});
 }else if(source?.orderId)input('order').readOnly=true;
}
$('newProject').onclick=()=>projectForm();
async function openLinkedProject(files){
 const active=doc;
 await saveQueue;
 if(doc!==active||!active?.orderId)return;
 if(unconfirmed)return toast('Nicht gespeichert – bitte Projekt sichern');
 if(!files)return location.assign('/auftraege.html?id='+encodeURIComponent(active.orderId));
 openFiles('cad',active.id,{plant:active.plantIds?.[active.distribution.id],kind:current().type==='dispo'?'dispo':'schema'});
}
$('linkedOrder').onclick=()=>openLinkedProject(false);
$('cadFiles').onclick=()=>openLinkedProject(true);
$('demoProject').onclick=async()=>{try{const d=demo();await database('save',d);docs.push(d);open(d);}catch(e){toast(e.message)}};
$('projectSettings').onclick=()=>projectForm(doc);
$('projectSearch').oninput=home;
$('projectList').onclick=async e=>{const button=e.target.closest('button');if(!button)return;const id=button.dataset.open||button.dataset.remove,d=docs.find(d=>d.id===id);if(!d)return;if(button.dataset.open)open(d);else if(await confirmTrash(d.name)){try{await database('delete',id);docs=docs.filter(d=>d.id!==id);home();}catch(e){toast(e.message)}}};
$('backHome').onclick=async()=>{await flush();doc=null;wire=null;$('editor').hidden=true;$('cadHome').hidden=false;home();};
$('backupProject').onclick=()=>download(new Blob([JSON.stringify(packProject(doc,others))],{type:'application/json'}),`${doc.order||doc.name} - CAD.json`);
$('importProject').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>64*1024*1024)throw Error('Projektdatei zu gross (max. 64 MB).');const d=validateProject(JSON.parse(await f.text()));d.id=uid();d.name+=' (Import)';await database('save',d);docs.push(d);open(d);}catch(e){toast(e.message)}finally{$('importProject').value=''}};
$('addPage').onclick=()=>showForm('Seite hinzufügen',[{key:'title',label:'Seitentitel (leer = automatisch)',value:''},{key:'type',label:'Seitentyp',value:'schema',options:[['schema','Elektroschema'],['dispo','Disposition'],['cover','Deckblatt'],['index','Inhaltsverzeichnis']]},{key:'before',label:'Einfügen vor',value:'',options:[['','Am Ende'],...doc.pages.map(p=>[p.id,`Blatt ${p.number} · ${drawingPageTitle(p,doc.drawingLanguage)}`])]},{key:'inherit',label:'Sammelschienen übernehmen von',value:current().type==='schema'?current().id:'',options:[['','Keine Übernahme'],...doc.pages.filter(p=>p.type==='schema').map(p=>[p.id,`Blatt ${p.number} · ${drawingPageTitle(p,doc.drawingLanguage)}`])]}],data=>{if(doc.pages.length>=200)throw Error('Maximal 200 Seiten pro Verteilung.');change(()=>{const p=page(data.type,Math.max(...doc.pages.map(p=>p.number))+1);p.title=data.title.trim()||p.title;const index=doc.pages.findIndex(q=>q.id===data.before);doc.pages.splice(index<0?doc.pages.length:index,0,p);if(data.type==='schema'&&data.inherit)inheritBus(doc,doc.pages.find(q=>q.id===data.inherit),p);pageId=p.id;selected=null;multi=[];wire=null;});});
$('copyPage').onclick=()=>{if(doc.pages.length>=200)return toast('Maximal 200 Seiten pro Verteilung.');change(()=>{const q=duplicatePage(doc,current());doc.pages.splice(doc.pages.indexOf(current())+1,0,q);pageId=q.id;selected=null;multi=[];wire=null;});};
$('deletePage').onclick=()=>{if(doc.pages.length>1&&confirm('Diese Seite mit allen Elementen entfernen?'))change(()=>{doc.pages=doc.pages.filter(p=>p.id!==pageId);pageId=doc.pages[0].id;selected=null;multi=[];wire=null;});};
function movePage(delta){const i=doc.pages.indexOf(current()),j=i+delta;if(j<0||j>=doc.pages.length)return;change(()=>[doc.pages[i],doc.pages[j]]=[doc.pages[j],doc.pages[i]]);}
$('movePageUp').onclick=()=>movePage(-1);$('movePageDown').onclick=()=>movePage(1);
function interfaceLanguage(){
 const tag=document.documentElement.lang.split('-')[0];
 return validLanguage(document.querySelector('.sb-language')||tag!=='de'?tag:doc?.drawingLanguage);
}
function caption(value){return libraryCaption(value,interfaceLanguage());}
function templateCaption(t){return libraryCaption(templateName(t),interfaceLanguage(),true);}
function projectLanguageField(value){
 return {key:'drawingLanguage',label:caption('Sprache der Zeichnung'),value:validLanguage(value),options:Object.entries(languages).map(([id,l])=>[id,l.name])};
}
function refreshTemplateLanguage(){
 if(templateCatalog)renderTemplates();
 symbolList();
 macros.refreshLanguage();
 if(activeTemplate)$('resumeMacro').textContent=caption('Zur Vorlage')+' · '+templateCaption(activeTemplate)+' →';
}
document.addEventListener('schaltbase-languagechange',()=>{refreshTemplateLanguage();if(doc)render();});
function previewButton(t){
 const label=esc(caption('Vorschau vergrössern'));
 return `<button class="preview-open" type="button" disabled aria-haspopup="dialog" title="${label}" aria-label="${label} · ${esc(templateCaption(t))}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10" cy="10" r="7"/><path d="M15 15l6 6M7 10h6m-3-3v6"/></svg></button>`;
}
function showCatalogPreview(t,options){
 const dialog=$('catalogPreview'),area=$('catalogDrawing');
 $('catalogPreviewTitle').textContent=templateCaption(t);
 $('catalogPreviewDimensions').textContent=`${t.width} × ${t.height} mm`;
 dialog.style.setProperty('--art-ratio',t.width/t.height);
 dialog.showModal();
 // Re-render from the vectors. Enlarging a small image would also enlarge its minimum line weight.
 area.innerHTML=templatePreview(t,{...options,width:area.clientWidth,height:area.clientHeight});
}
$('catalogPreview').onclose=()=>$('catalogDrawing').replaceChildren();
$('catalogPreview').onclick=event=>{if(event.target===$('catalogPreview'))$('catalogPreview').close();};
function symbolList(){
 const q=$('symbolSearch').value,previous=$('symbolGroup').value;
 const originals=templateCatalog?.items||[];
 const groups=[...new Set([...Object.values(symbols).filter(s=>s.group!=='Vorlagen').map(s=>s.group),...originals.map(t=>libraryFacets(t).group)])].sort((a,b)=>a.localeCompare(b,'de'));
 $('symbolGroup').innerHTML='<option value="">Alle Gruppen</option>'+groups.map(g=>`<option translate="no" value="${esc(g)}">${esc(caption(libraryName(g)))}</option>`).join('');$('symbolGroup').value=groups.includes(previous)?previous:'';
 const group=$('symbolGroup').value;
 const basic=filterLibrary(Object.entries(symbols).filter(([k])=>k!=='template').map(([kind,s])=>({...s,id:kind,kind,source:'Grundsymbol'})),{query:q,group,language:interfaceLanguage(),drawingLanguage:doc?.drawingLanguage});
 const imported=filterLibrary(originals,{query:q,group,language:interfaceLanguage(),drawingLanguage:doc?.drawingLanguage});
 const items=[...basic,...imported],shown=items.slice(0,symbolLimit);
 $('symbolStatus').textContent=`${items.length} Einträge · ${Math.min(items.length,symbolLimit)} angezeigt${templateCatalog?'':' · Originalbibliothek wird geladen …'}`;
 $('symbolList').innerHTML=shown.map(t=>t.kind?`<button class="symbol-card" data-symbol="${t.kind}"><span class="symbol-picture"><svg viewBox="-10 -5 ${t.w+20} ${t.h+10}" fill="none" stroke="currentColor" stroke-width="2">${glyph(t.kind)||'<rect x="2" y="2" width="32" height="40"/>'}</svg></span><strong translate="no">${esc(caption(t.name))}</strong><small>${esc(caption('Grundsymbol'))} · ${esc(caption(t.group))}</small></button>`:`<div class="symbol-tile"><button class="symbol-card" data-template="${esc(t.id)}"><span class="symbol-picture"><img src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27/%3E" data-preview-id="${esc(t.id)}" loading="lazy" alt="${esc(templateCaption(t))}"></span><strong translate="no">${esc(templateCaption(t))}</strong><small>${esc(caption(t.category))} · ${esc(caption(libraryFacets(t).group))}${artworkLanguage(t)?' · '+languages[artworkLanguage(t)].name:''}</small></button>${previewButton(t)}</div>`).join('')||'<p class="hint">Keine Treffer. Suchbegriff oder Gruppe ändern.</p>';
 $('moreSymbols').hidden=items.length<=symbolLimit;
}


let libraryScroll=0;
function libraryView(mode){
 const browsing=mode==='browse';
 if(!browsing)libraryScroll=$('libraryResults').scrollTop;
 $('libraryBrowse').hidden=!browsing;$('macroSidebar').hidden=browsing;
 $('resumeMacro').hidden=!browsing||!$('macroSidebar').querySelector('[data-macro-title]').textContent;
 if(browsing){$('libraryResults').scrollTop=libraryScroll;if(tool==='template'){tool='select';hoverPoint=null;if(doc)render();}}
}
$('resumeMacro').onclick=()=>libraryView('macro');
$('toggleLibraryFilters').onclick=()=>{const hidden=!$('libraryFilters').hidden;$('libraryFilters').hidden=hidden;$('toggleLibraryFilters').setAttribute('aria-expanded',String(!hidden));};
function clearLibraryFilters(){for(const id of ['templateSearch','templateCategory','templateDomain','templateManufacturer','templateGroup'])$(id).value='';setLibraryScope('all');}
$('clearLibraryFilters').onclick=clearLibraryFilters;
async function loadTemplates(){if(templateCatalog){renderTemplates();symbolList();return;}$('templateStatus').textContent='Vorlagen werden geladen …';try{const r=await fetch('cad/templates/catalog.json?v=20261119-7');if(!r.ok)throw Error('Vorlagenbibliothek nicht erreichbar');templateCatalog=await r.json();renderTemplates();symbolList();}catch(e){$('templateStatus').textContent=e.message;$('symbolStatus').textContent=e.message;}}
function renderTemplates(){
 const category=$('templateCategory').value,previous=$('templateGroup').value;
 for(const [id,key,label] of [['templateDomain','domain','Alle Fachbereiche'],['templateManufacturer','manufacturer','Alle Hersteller']]){const old=$(id).value,values=[...new Set(templateCatalog.items.filter(t=>libraryCategory(t,category)).map(t=>libraryFacets(t)[key]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'de'));$(id).innerHTML=`<option value="">${label}</option>`+values.map(v=>`<option translate="no" value="${esc(v)}">${esc(key==='manufacturer'?v:caption(v))}</option>`).join('');$(id).value=values.includes(old)?old:'';}
 const groups=[...new Set(filterLibrary(templateCatalog.items,{category,domain:$('templateDomain').value,manufacturer:$('templateManufacturer').value}).map(t=>libraryFacets(t).group))].sort((a,b)=>libraryName(a).localeCompare(libraryName(b),'de'));
 $('templateGroup').innerHTML='<option value="">Alle Gruppen</option>'+groups.map(g=>`<option translate="no" value="${esc(g)}">${esc(caption(libraryName(g)))}</option>`).join('');$('templateGroup').value=groups.includes(previous)?previous:'';
 const items=filterLibrary(templateCatalog.items,{query:$('templateSearch').value,language:interfaceLanguage(),drawingLanguage:doc?.drawingLanguage,category,domain:$('templateDomain').value,manufacturer:$('templateManufacturer').value,group:$('templateGroup').value,scope:libraryScope,...librarySettings});
 $('templateStatus').textContent=`${items.length} Treffer · ${Math.min(items.length,templateLimit)} angezeigt`;const filterCount=['templateDomain','templateManufacturer','templateGroup'].filter(id=>$(id).value).length;$('toggleLibraryFilters').textContent=filterCount?`Filter (${filterCount})`:'Filter';$('clearLibraryFilters').hidden=!filterCount&&!$('templateSearch').value&&libraryScope==='all';
 $('templateList').innerHTML=items.slice(0,templateLimit).map(t=>`<div class="template-tile"><button class="favorite-toggle" data-favorite="${esc(t.id)}" aria-label="${esc(caption('Favorit'))} · ${esc(templateCaption(t))}" aria-pressed="${librarySettings.favorites.includes(t.id)}" title="Favorit merken">${librarySettings.favorites.includes(t.id)?'★':'☆'}</button><button class="template-card ${activeTemplate?.id===t.id?'active':''}" data-template="${esc(t.id)}" title="${esc(templateCaption(t))}"><span class="template-picture"><img src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27/%3E" data-preview-id="${esc(t.id)}" loading="lazy" alt="${esc(templateCaption(t))}"></span><strong translate="no">${esc(templateCaption(t))}</strong><small>${esc(caption(libraryFacets(t).group))}${libraryFacets(t).manufacturer?' · '+esc(libraryFacets(t).manufacturer):''} · ${t.width} × ${t.height} mm${artworkLanguage(t)?' · '+languages[artworkLanguage(t)].name:''}</small><span class="template-badge">${t.supplyPorts?'↳ '+esc(caption('Sammelschienen'))+' · ':''}${t.liveLabels?esc(caption('Autom. Kennzeichen')):esc(caption(t.category))}</span></button>${previewButton(t)}</div>`).join('')||`<div class="library-empty"><strong>${libraryScope==='favorites'?'Noch keine passenden Favoriten':libraryScope==='recent'?'Noch keine passenden Vorlagen verwendet':'Keine passende Vorlage'}</strong><p>${libraryScope==='favorites'?'Mit ☆ auf einer Vorlage legst du sie hier ab.':'Suche oder Filter ändern. Unter «Alle» findest du die gesamte Bibliothek.'}</p><button id="resetLibrary">Alle Vorlagen anzeigen</button></div>`;
 $('moreTemplates').hidden=items.length<=templateLimit;
 $('resetLibrary')?.addEventListener('click',clearLibraryFilters);
}
function setLibraryScope(scope){++templateRequest;libraryScope=scope;templateLimit=40;libraryView('browse');$('libraryResults').scrollTop=0;document.querySelectorAll('[data-scope]').forEach(b=>{b.classList.toggle('active',b.dataset.scope===scope);b.setAttribute('aria-pressed',b.dataset.scope===scope);});if(templateCatalog)renderTemplates();}
document.querySelectorAll('[data-scope]').forEach(b=>b.onclick=()=>setLibraryScope(b.dataset.scope));
$('templateSearch').oninput=$('templateCategory').onchange=$('templateDomain').onchange=$('templateManufacturer').onchange=$('templateGroup').onchange=()=>{++templateRequest;templateLimit=40;libraryView('browse');if(templateCatalog)renderTemplates();$('libraryResults').scrollTop=0;};$('moreTemplates').onclick=()=>{templateLimit+=40;renderTemplates();};
$('templateList').onclick=async event=>{const favorite=event.target.closest('[data-favorite]');if(favorite){const id=favorite.dataset.favorite;librarySettings.favorites=librarySettings.favorites.includes(id)?librarySettings.favorites.filter(x=>x!==id):[...librarySettings.favorites,id];saveLibrarySettings();renderTemplates();return;}const b=event.target.closest('[data-template]');if(!b)return;const request=++templateRequest;b.disabled=true;try{const template=await loadCadMacro(b.dataset.template);if(request!==templateRequest)return;const previousPercent=Number($('templateScale').value);activeTemplate=template;setTool('template');$('templateScale').value=previousPercent;macros.select(template);if(isSchemaMacro(template)){tool='select';hoverPoint=null;document.querySelector('[data-left=templates]').click();}librarySettings.recent=rememberTemplate(librarySettings.recent,template.id);saveLibrarySettings();renderTemplates();render();libraryView('macro');$('resumeMacro').textContent=caption('Zur Vorlage')+' · '+templateCaption(template)+' →';if(!isSchemaMacro(template))document.querySelector('.drawing-layout').classList.remove('show-left');}catch(e){toast(e.message)}finally{b.disabled=false;}};

$('symbolSearch').oninput=$('symbolGroup').onchange=()=>{symbolLimit=60;symbolList();};$('moreSymbols').onclick=()=>{symbolLimit+=60;symbolList();};$('symbolList').onclick=e=>{if(e.target.closest('[data-template]')){$('templateList').onclick(e);return;}const b=e.target.closest('[data-symbol]');if(b){if(current().type==='dispo'&&['cabinet','duct','rail'].includes(b.dataset.symbol))insertDispoPart(b.dataset.symbol);else setTool(b.dataset.symbol);document.querySelector('.drawing-layout').classList.remove('show-left');}};
document.querySelectorAll('[data-left]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-left]').forEach(x=>x.classList.toggle('active',x===b));$('pagesPanel').hidden=b.dataset.left!=='pages';$('symbolsPanel').hidden=b.dataset.left!=='symbols';$('templatesPanel').hidden=b.dataset.left!=='templates';if(['templates','symbols'].includes(b.dataset.left))loadTemplates();else if(doc)drawDesk(doc,current());});
document.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.tool));
function togglePanel(side){
 const active=!layout.classList.contains('show-'+side);
 layout.classList.remove('show-left','show-right','focus-drawing','hide-properties');
 if(active)layout.classList.add('show-'+side);
}
$('toggleLeft').onclick=()=>togglePanel('left');
$('toggleRight').onclick=()=>togglePanel('right');
$('fit').onclick=fit;$('zoomIn').onclick=()=>zoomBy(1.2);$('zoomOut').onclick=()=>zoomBy(1/1.2);$('undo').onclick=()=>history('undo');$('redo').onclick=()=>history('redo');
function deleteSelected(){if(multi.length){change(()=>{deleteSelection(current(),multi,uid);multi=[];selected=null;});return;}if(!selected)return;change(()=>{const p=current();removeElement(p,selected);removeWire(p,selected);selected=null;multi=[];});}
function duplicateSelected(){if(multi.length>1||multi.some(s=>['line','text'].includes(s.kind)))return toast('Zum Duplizieren ein ganzes Element auswählen.');const p=current(),e=p.elements.find(e=>e.id===selected),w=p.wires.find(w=>w.id===selected);if(!e&&!w)return;change(()=>{if(e){const c=clone(e),fresh=createElement(p,e.kind,e.x+20,e.y+20);Object.assign(c,{id:fresh.id,x:fresh.x,y:fresh.y,tag:fresh.tag});for(const f of Object.values(c.functions||{}))if(f.role==='contact')delete f.owner;if(c.terminalStrip){const used=doc.pages.flatMap(q=>q.elements).filter(q=>q.terminalStrip?.name===c.terminalStrip.name).map(q=>q.terminalStrip.number);c.terminalStrip.number=Math.max(0,...used)+1;if(c.terminalStrip.number>9999)throw Error('Keine freie Klemmennummer bis 9999.');c.terminalStrip.first=false;}p.elements.push(c);selected=c.id;}else{const c=clone(w);c.id=uid();c.points=wirePoints(p,w).map(pt=>({x:pt.x+20,y:pt.y+20}));c.from=c.to=null;p.wires.push(c);selected=c.id;}});}
function rotate(){if(twoPointPart())return;if(multi.length>1||multi.some(s=>['line','text'].includes(s.kind)))return toast('Zum Drehen ein ganzes Element auswählen.');if(symbols[tool]){placementRotation=(placementRotation+90)%360;drawPlacement();return;}const e=current().elements.find(e=>e.id===selected);if(e)change(()=>e.rotation=(e.rotation+90)%360);}
$('deleteElement').onclick=deleteSelected;$('duplicateElement').onclick=duplicateSelected;$('rotate').onclick=rotate;
function cursorReadout(pt){
 const mm=unitsPerMm(current()),x=(pt.x/mm).toFixed(1),y=(pt.y/mm).toFixed(1);
 const path=current().type==='schema'?`Pfad ${pathAt(pt.x)} · `:'';
 return `${path}X ${x} · Y ${y} mm`;
}
function point(event,grid=true){const rect=$('paper').getBoundingClientRect();return {x:snap((event.clientX-rect.left)/zoom,grid&&$('snap').checked),y:snap((event.clientY-rect.top)/zoom,grid&&$('snap').checked)};}
function measurePoint(event){const pt=point(event,false);return $('objectSnap').checked?nearestDrawingPoint(current(),pt,10/zoom):point(event);}
function nearest(pt,excludeWire=null){let best=null,dist=10/zoom;const page=current();const consider=(q,ref)=>{const n=Math.hypot(q.x-pt.x,q.y-pt.y);if(n<dist&&(!excludeWire||canLinkWire(page,excludeWire,ref))){dist=n;best={x:q.x,y:q.y,ref};}};
 for(const e of page.elements){for(const port of ports(e,page))consider(port,{element:e.id,index:port.index});if(e.template){const [w,h]=size(e,page);for(const line of templateLines(e.template)){const pts=linePoints(e,page,line);[line.a,line.b].forEach((q,i)=>consider(pts[i],{element:e.id,local:{x:q.x/e.template.viewWidth,y:q.y/e.template.viewHeight}}));}}}
 for(const q of page.connectionPoints||[])consider(q,{connection:q.id});
 for(const w of page.wires){if(w.id===excludeWire)continue;const pts=wirePoints(page,w);consider(pts[0],{wire:w.id,index:0});consider(pts.at(-1),{wire:w.id,index:1});}return best;
}
function wireRoutes(hover){const points=[...(wire?.points||[]),...(hover?[hover]:[])];return parallelRoutes(points,Number($('wireCount').value),Number($('wireSpacing').value)*MM,verticalWire);}
function wirePreview(hover){const svg=$('paper').querySelector('svg');svg?.querySelector('#wirePreview')?.remove();if(!svg||!wire)return;try{const routes=wireRoutes(hover);svg.insertAdjacentHTML('beforeend',`<g id="wirePreview" fill="none" stroke="#2463eb" stroke-width="1.5" stroke-dasharray="5 3" pointer-events="none">${routes.map(pts=>`<polyline points="${pts.map(p=>p.x+','+p.y).join(' ')}"/>`).join('')}</g>`);$('drawingHint').textContent='Zwischenpunkte klicken · Enter abschliessen · Tab Knick wechseln';}catch(error){$('drawingHint').textContent=error.message;}}
function finishWire(){if(!wire||wire.points.length<2)return toast('Mindestens zwei Punkte für eine Verbindung setzen.');try{const routes=wireRoutes();if(current().elements.length+current().wires.length+routes.length>5000)throw Error('Maximal 5000 Elemente pro Seite.');if(routes.some(r=>r.some(pt=>pt.x<DRAW.left||pt.x>DRAW.right||pt.y<DRAW.top||pt.y>DRAW.bottom)))throw Error('Alle Leitungen müssen innerhalb des Zeichenbereichs liegen.');if(routes.some(r=>r.length>200))throw Error('Maximal 200 Punkte pro Verbindung.');const ws=routes.map((points,i)=>({id:i?uid():wire.id,points,from:i?nearestExact(points[0]):wire.from,to:i?nearestExact(points.at(-1)):wire.to,dashed:false,label:''}));change(()=>{current().wires.push(...ws);wire=null;selected=ws[0].id;});}catch(error){toast(error.message);}}
function nearestExact(pt){const hit=nearest(pt);return hit&&Math.hypot(hit.x-pt.x,hit.y-pt.y)<.05?hit.ref:null;}

$('finishWire').onclick=finishWire;$('cancelWire').onclick=()=>{wire=null;drawPaper();};
$('paper').onpointerdown=event=>{if(event.button!==0||tool==='pan')return;const p=current(),pt=point(event);if(twoPointPart()){placeLinearPoint(event);return;}if(tool==='dimension'){event.preventDefault();const q=measurePoint(event);if(q.x<DRAW.left||q.x>DRAW.right||q.y<DRAW.top||q.y>DRAW.bottom)return;if(measurePoints.length<2){measurePoints.push(q);drawPlacement();drawingOptions();}else{const e=makeDimension(p,...measurePoints,q,$('measureAxis').value);if(!e)return toast('Zwei unterschiedliche Messpunkte wählen.');if(p.elements.length+p.wires.length>=5000)return toast('Maximal 5000 Elemente pro Seite.');change(()=>{p.elements.push(e);selected=e.id;measurePoints=[];});}return;}if(pt.x<25||pt.x>1175||pt.y<35||pt.y>DRAW.bottom)return;
 const tariff=event.target.closest('[data-tariff-target]');if(tool==='select'&&tariff){event.preventDefault();const r=JSON.parse(tariff.dataset.tariffTarget);navigateTariff(r.page,r.element);return;}
 const autoPort=event.target.closest('[data-auto-port]');if(tool==='select'&&autoPort){const [id,index]=autoPort.dataset.autoPort.split(':');selected=id;drag={autoPort:Number(index),id,before:clone(doc),moved:false};textClicks.reset();event.preventDefault();$('paper').setPointerCapture(event.pointerId);return;}
 const connection=event.target.closest('[data-connection]');if(tool==='select'&&connection){textClicks.reset();event.preventDefault();showConnection(JSON.parse(connection.dataset.connection),event.shiftKey||event.ctrlKey||event.metaKey);return;}
 if(tool==='select'&&!event.target.closest('[data-wire-handle]')){connectionSelection=[];startSelection(event,pt);return;}
 const handle=event.target.closest('[data-wire-handle]');if(tool==='select'&&handle){const [id,index]=handle.dataset.wireHandle.split(':');const w=p.wires.find(w=>w.id===id);selected=id;drag={wire:id,handle:Number(index),start:pt,before:clone(doc),moved:false};$('paper').setPointerCapture(event.pointerId);return;}
 if(tool==='wire'){if(p.elements.length+p.wires.length>=5000)return toast('Maximal 5000 Elemente pro Seite.');event.preventDefault();if(wire?.points.length>=199)return toast('Verbindung abschliessen: maximal 200 Punkte.');const port=nearest(pt),pos=port?{x:port.x,y:port.y}:pt;if(!wire)wire={id:uid(),points:[pos],from:port?port.ref:null,to:null,dashed:false,label:''};else{if(Math.hypot(pos.x-wire.points.at(-1).x,pos.y-wire.points.at(-1).y)<.1)return;wire.points.push(pos);if(port){wire.to=port.ref;finishWire();return;}}drawPaper();return;}
 if(tool!=='select'){
  try{const g=drawingPlacement(pt);if(!g)return toast('Bauteil passt hier nicht auf das Blatt. Einfügepunkt oder Position ändern.');if(p.elements.length+p.wires.length+g.elements.length+g.wires.length>5000)throw Error('Maximal 5000 Elemente pro Seite.');change(()=>{p.elements.push(...clone(g.elements));p.wires.push(...g.wires);const e=g.elements[0];if(e.template){librarySettings.recent=rememberTemplate(librarySettings.recent,e.template.id);saveLibrarySettings();if(templateCatalog)renderTemplates();}selected=e.id;hoverPoint=null;if(pendingAssembly){pendingAssembly=null;tool='select';}});}catch(error){toast(error.message);}return;
 }

 const target=event.target.closest('[data-element]'),wireTarget=event.target.closest('[data-wire]');selected=target?.dataset.element||wireTarget?.dataset.wire||null;if(wireTarget&&!target){const w=p.wires.find(w=>w.id===selected);drag={wire:w.id,start:pt,points:wirePoints(p,w).map(q=>({x:q.x,y:q.y})),before:clone(doc),moved:false};$('paper').setPointerCapture(event.pointerId);}if(target){const e=p.elements.find(e=>e.id===selected);drag={id:e.id,start:pt,x:e.x,y:e.y,before:clone(doc),moved:false};$('paper').setPointerCapture(event.pointerId);}render();};
$('paper').onpointermove=event=>{if(navigation.isPanning()||tool==='pan')return;const pt=point(event);hoverPoint=twoPointPart()?linearPointer(event):tool==='dimension'?measurePoint(event):pt;$('cursorPosition').textContent=cursorReadout(pt);if(drag?.autoPort!==undefined){const bus=pageBus(current()),phase=Object.keys(BUS).find(k=>Math.abs(bus?.rails[k].y-pt.y)<7);if(phase){const e=current().elements.find(e=>e.id===drag.id);e.autoPhases??={};e.autoPhases[drag.autoPort]=phase;drag.moved=true;drawPaper();}return;}if(drag?.marquee){drag.end=pt;drawPaper();return;}if(drag?.multiple){const before=drag.before.pages.find(p=>p.id===pageId),desired=$('objectSnap').checked&&!event.altKey?snapMove(current(),before,multi,pt.x-drag.start.x,pt.y-drag.start.y,8/zoom):{dx:pt.x-drag.start.x,dy:pt.y-drag.start.y};const dx=desired.dx-(drag.applied?.dx||0),dy=desired.dy-(drag.applied?.dy||0);snapGuides=desired.guides||null;if(dx||dy){if(!drag.moved){try{multi=materializeLines(current(),multi,uid);}catch(error){endDrag(true);toast(error.message);return;}}try{moveSelection(current(),multi,dx,dy,true);}catch(error){endDrag(true);toast(error.message);return;}drag.last=pt;drag.applied=desired;drag.moved=true;syncSelection();drawPaper();}return;}if(drag?.wire){const w=current().wires.find(w=>w.id===drag.wire);if(drag.handle!==undefined){const i=drag.handle===0?0:w.points.length-1,ref=drag.handle===0?'from':'to',hit=nearest(pt,w.id);w.points[i]=hit?{x:hit.x,y:hit.y}:{x:pt.x,y:pt.y};w[ref]=hit?.ref||null;}else{w.points=drag.points.map(q=>({x:q.x+pt.x-drag.start.x,y:q.y+pt.y-drag.start.y}));w.from=w.to=null;}drag.moved=true;drawPaper();}else if(drag){const e=current().elements.find(e=>e.id===drag.id);e.x=Math.max(30,Math.min(1140,drag.x+pt.x-drag.start.x));e.y=Math.max(40,Math.min(DRAW.bottom,drag.y+pt.y-drag.start.y));if(e.kind==='template'){const [w,h]=size(e,current()),b=bounds(e,w,h);e.x+=Math.max(0,DRAW.left-b.left)-Math.max(0,b.right-DRAW.right);e.y+=Math.max(0,DRAW.top-b.top)-Math.max(0,b.bottom-DRAW.bottom);}if(e.x!==drag.x||e.y!==drag.y)drag.moved=true;drawPaper();}else if(wire)wirePreview(nearest(pt)||pt);else drawPlacement();};
function endDrag(cancel=false){snapGuides=null;if(!drag)return;if(drag.marquee){if(cancel)multi=drag.previous;else{const added=selectRectangle(current(),drag.start,drag.end,lineMode);multi=[...new Map([...drag.base,...added].map(s=>[selectionKey(s),s])).values()];}drag=null;syncSelection();render();return;}if(drag.multiple){if(cancel){doc=drag.before;multi=drag.previous;}else if(drag.moved){try{swapDispoDrop(current(),drag.before.pages.find(p=>p.id===pageId),multi,{preview:true});if(current().type==='schema'&&multi.length===1&&multi[0].kind==='element'){const e=current().elements.find(e=>e.id===multi[0].id);if(e&&$('autoConnect').checked){alignMacro(e,current(),80);if(embeddedBus(e))alignBusOutlets(current());else if(e.autoConnect)alignToBus(e,current());}}}catch(error){doc=drag.before;drag=null;toast(error.message);render();return;}undo.push(drag.before);if(undo.length>60)undo.shift();redo=[];save();}drag=null;syncSelection();render();return;}if(cancel){doc=drag.before;}else if(drag.moved){if(!drag.wire&&drag.autoPort===undefined&&$('autoConnect').checked){const e=current().elements.find(e=>e.id===selected);if(e){alignMacro(e,current());if(embeddedBus(e))alignBusOutlets(current());else if(e.autoConnect)alignToBus(e,current());}}undo.push(drag.before);if(undo.length>60)undo.shift();redo=[];save();}drag=null;render();}
function finishSelectionPointer(event){
 const pending=drag,hit=pending?.clickText;
 const e=hit?current().elements.find(e=>e.id===hit.id):null;
 const editable=tool==='select'&&e&&hit?.kind==='text';
 const key=editable?JSON.stringify([pageId,hit.kind,hit.id,hit.key]):'';
 const moved=!pending||pending.moved||Math.hypot(event.clientX-pending.clickX,event.clientY-pending.clickY)>6;
 endDrag();
 if(!textClicks.tap({key,x:event.clientX,y:event.clientY,time:event.timeStamp,moved,modified:event.ctrlKey||event.metaKey||event.shiftKey}))return;
 editTemplateText(e,hit.key);
}
$('paper').onpointerup=finishSelectionPointer;
$('paper').onpointercancel=()=>{linearStart=null;textClicks.reset();endDrag(true);if(twoPointPart()){drawingOptions();drawPlacement();}};
document.addEventListener('keydown',e=>{if(!doc||e.defaultPrevented||e.target.closest('input,textarea,select,[contenteditable],dialog'))return;const ctrl=e.ctrlKey||e.metaKey;
 if(!ctrl&&!e.altKey){
  if(e.key==='Escape'&&!drag&&!wire&&layout.matches('.show-left,.show-right,.focus-drawing')){
   layout.classList.remove('show-left','show-right','focus-drawing');return;
  }
  if(e.shiftKey&&e.key.toLowerCase()==='f'){e.preventDefault();$('focusDrawing').click();return;}
  if(e.key.toLowerCase()==='m'){moveExact();return;}
  if(e.key.toLowerCase()==='z'){zoomToSelection();return;}
 }
 if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)&&multi.length){e.preventDefault();const delta=arrowStep(current(),e.key,e.shiftKey,e.altKey);try{change(()=>{multi=materializeLines(current(),multi,uid);moveChecked(current(),multi,delta.dx,delta.dy);syncSelection();});}catch(error){toast(error.message);render();}}else if(ctrl&&e.key.toLowerCase()==='a'){e.preventDefault();multi=selectable(current(),false);syncSelection();render();}else if(ctrl&&e.key.toLowerCase()==='z'){e.preventDefault();history(e.shiftKey?'redo':'undo');}else if(ctrl&&e.key.toLowerCase()==='y'){e.preventDefault();history('redo');}else if(ctrl&&e.key.toLowerCase()==='d'){e.preventDefault();duplicateSelected();}else if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();deleteSelected();}else if(e.key==='Tab'&&current().type==='dispo'&&symbols[tool]&&!twoPointPart()){e.preventDefault();const input=$('placementAnchor');input.selectedIndex=(input.selectedIndex+1)%input.options.length;drawPlacement();}else if(e.key==='Tab'&&tool==='wire'){e.preventDefault();$('wireDirection').click();}else if(e.key==='Escape'){linearStart=null;pendingAssembly=null;placementMetadata=null;measurePoints=[];placementDimensions=null;snapGuides=null;textClicks.reset();if(drag)endDrag(true);multi=[];wire=null;tool='select';selected=null;multi=[];render();}else if(e.key==='Enter'&&wire){e.preventDefault();finishWire();}else if(!ctrl&&e.key.toLowerCase()==='f'){e.preventDefault();fit();}else if(e.key.toLowerCase()==='v')setTool('select');else if(e.key.toLowerCase()==='w')setTool('wire');else if(e.key.toLowerCase()==='r')rotate();});
$('help').onclick=()=>$('helpDialog').showModal();$('closeHelp').onclick=()=>$('helpDialog').close();
$('exportSvg').onclick=()=>download(new Blob([svgPage(doc,current())],{type:'image/svg+xml'}),`${doc.order||doc.name} - ${doc.distribution.name} - Blatt ${current().number}.svg`);
// Imported templates can still be loading when an editor action is clicked.
async function withDrawingData(action){
 const active=doc;
 try{
  if(active.pages.some(p=>p.elements.some(e=>e.template&&!e.template.details))){
   await loadDetails();
   if(active!==doc)return;
   active.pages.forEach(p=>p.elements.forEach(attachDetails));
  }
  action();
 }catch(error){toast(error.message);}
}
function exportPlan(onlyAppendix=false){
 const snapshot=printBook(clone(doc));openPrintSelection(snapshot,pageId,async pageIds=>{const b=$('exportPdf');b.disabled=true;try{download(await pdf(snapshot,(n,total)=>b.textContent=`PDF ${n} / ${total}`,{pageIds}),`${snapshot.order||snapshot.name} - ${snapshot.distribution.name} - Schema und Dispo.pdf`);toast('PDF erstellt. Download gestartet.');}catch(e){toast(e.message)}finally{b.disabled=false;b.textContent='PDF herunterladen';}},onlyAppendix);
}
$('exportPdf').onclick=()=>withDrawingData(()=>exportPlan());
$('switchBoard').onclick=$('manageBoards').onclick=async()=>{
 const source=doc;
 let plantChoices;
 if(doc.orderId&&mayAssign()){
  const orders=await loadCadOrders().catch(()=>{toast('Aufträge konnten nicht geladen werden.');return [];});
  if(source!==doc)return;
  const order=orders.find(o=>o.id===doc.orderId&&o.status!=='cancelled');
  if(order?.plants.length)plantChoices=plantOptions(order.plants);
 }
 boardDialog(doc,others,{plantChoices,
 choose(id){open(switchDistribution(doc,others,id));save();},
 create(name,plantId){
  const next=addDistribution(doc,others,name,addStandardPages(project(doc.name,doc.drawingLanguage)));
  if(doc.orderId)next.plantIds={...doc.plantIds,[next.distribution.id]:plantId};
  open(next);save();
 },
 rename(name){const next=distributionName(name,others);change(()=>doc.distribution.name=next);},
 remove(id){
  others=others.filter(d=>d.distribution.id!==id);
  if(doc.plantIds){
   delete doc.plantIds[id];
   for(const snapshot of [...undo,...redo])if(snapshot.plantIds)delete snapshot.plantIds[id];
  }
  save();
 }
 });
};
function goToPlanItem(page,element){
 if(!doc.pages.includes(page))return;
 pageId=page.id;setTool('select');selectionPage=pageId;
 if(element){selected=element.id;multi=[{kind:'element',id:selected}];}
 render();fit();
}
$('checkBoard').onclick=$('projectCheck').onclick=()=>withDrawingData(()=>openComparison(doc,goToPlanItem,()=>{
 const p=doc.pages.find(p=>p.type==='dispo'&&p.id===pageId)||doc.pages.find(p=>p.type==='dispo');
 if(p){goToPlanItem(p);compareDispo().catch(e=>toast(e.message));}
}));
function planSheets(doorPage){
 withDrawingData(()=>openPlanning(doc,planning=>change(()=>doc.planning=planning),()=>exportPlan(true),doorPage));
}
$('openSheets').onclick=$('projectSheets').onclick=()=>planSheets();
$('doorSheet').onclick=()=>planSheets(pageId);
window.addEventListener('pagehide',()=>{if(doc){clearTimeout(saveTimer);enqueueSave(clone(doc));}});
symbolList();database('list').then(result=>{docs=result;home();
 const query=new URLSearchParams(location.search),target=query.get('id');
 if(!target&&query.get('order')&&mayAssign()){
  window.history.replaceState(null,'',location.pathname);
  projectForm(null,query.get('order'));
 }
 if(target){
  const project=docs.find(d=>d.id===target);
  if(project)open(project);else toast('Dieses Projekt ist nicht mehr verfügbar.');
  window.history.replaceState(null,'',location.pathname);
 }
}).catch(e=>{toast('Projekte konnten nicht geladen werden: '+e.message);home();});

// User-controlled width, persisted independently of project data.
const layout=document.querySelector('.drawing-layout'),splitter=$('librarySplitter');
function libraryWidth(value){const max=Math.max(220,Math.min(900,layout.clientWidth-480)),width=Math.max(220,Math.min(max,value));layout.style.setProperty('--library-width',width+'px');splitter.setAttribute('aria-valuenow',Math.round(width));splitter.setAttribute('aria-valuemax',Math.round(max));return width;}
let resizing=false;
try{libraryWidth(Number(localStorage.getItem(localScope()+'cad-library-width'))||276);}catch{libraryWidth(276);}
splitter.onpointerdown=e=>{if(e.button!==0)return;resizing=true;splitter.setPointerCapture(e.pointerId);e.preventDefault();};
splitter.onpointermove=e=>{if(resizing)libraryWidth(e.clientX-$('cadLibrary').getBoundingClientRect().left);};
function endResize(){if(!resizing)return;resizing=false;try{localStorage.setItem(localScope()+'cad-library-width',parseFloat(layout.style.getPropertyValue('--library-width')));}catch{}fit();}
splitter.onpointerup=splitter.onpointercancel=endResize;
splitter.onkeydown=e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const current=parseFloat(layout.style.getPropertyValue('--library-width'))||320;libraryWidth(e.key==='Home'?220:e.key==='End'?900:current+(e.key==='ArrowRight'?40:-40));resizing=true;endResize();};
window.addEventListener('resize',()=>{if(doc)libraryWidth(parseFloat(layout.style.getPropertyValue('--library-width'))||320);});

// Keep drawing, editing and view controls separate without changing the active tool.
document.querySelectorAll('[data-ribbon]').forEach(b=>b.onclick=()=>{document.querySelector('.editor-tools').scrollLeft=0;document.querySelectorAll('[data-ribbon]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',x===b);});document.querySelectorAll('[data-ribbon-panel]').forEach(x=>x.hidden=x.dataset.ribbonPanel!==b.dataset.ribbon);});
const compact=matchMedia('(max-width:1100px)');
function syncPanels(){
 const focus=layout.classList.contains('focus-drawing');
 const right=layout.classList.contains('show-right');
 $('toggleLeft').setAttribute('aria-expanded',layout.classList.contains('show-left'));
 $('toggleRight').setAttribute('aria-expanded',right);
 $('showProperties').setAttribute('aria-pressed',compact.matches?right:!focus&&!layout.classList.contains('hide-properties'));
 $('panelRight').setAttribute('aria-pressed',$('showProperties').getAttribute('aria-pressed'));
 for(const id of ['focusDrawing','quickFocus'])$(id).setAttribute('aria-pressed',focus);
 const label=focus?'Fokusmodus beenden':'Zeichenfläche vergrössern';
 $('focusDrawing').textContent=label;
 $('quickFocus').title=label;$('quickFocus').setAttribute('aria-label',label);
}
new MutationObserver(syncPanels).observe(layout,{attributes:true,attributeFilter:['class']});
syncPanels();
compact.addEventListener('change',()=>{layout.classList.remove('show-left','show-right');syncPanels();});
$('quickFocus').onclick=$('focusDrawing').onclick=()=>{
 layout.classList.remove('show-left','show-right');
 layout.classList.toggle('focus-drawing');
};
$('showProperties').onclick=()=>{
 if(compact.matches)return togglePanel('right');
 if(layout.classList.contains('focus-drawing'))layout.classList.remove('focus-drawing','hide-properties');
 else layout.classList.toggle('hide-properties');
};
new ResizeObserver(()=>{if(doc&&autoFit&&!resizing)fit();}).observe($('viewport'));
for(const menu of [$('projectMenu'),$('dispoMenu')]){
 document.addEventListener('click',e=>{
  if(menu.open&&(!menu.contains(e.target)||e.target.closest('button')))menu.open=false;
 });
 menu.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.stopPropagation();menu.open=false;menu.querySelector('summary').focus();}
 });
}
const navigation=installNavigation({viewport:$('viewport'),paper:$('paper'),getZoom:()=>zoom,setZoom:value=>{autoFit=false;zoom=value;drawPaper();},isBusy:()=>Boolean(drag),isPanTool:()=>tool==='pan',afterZoom:()=>{hoverPoint=null;$('paper').querySelector('#placementPreview')?.remove();}});
$('actualZoom').onclick=()=>navigation.zoomAt(1);
installStudio({current,key:localScope()+'cad-studio-'});
const drawDesk=installDesk({svgPage,go(page){
 textClicks.reset();
 pageId=page.id;hoverPoint=null;selected=null;multi=[];wire=null;render();
}});

$('editTemplateLines').onclick=()=>{multi=[];selected=null;lineMode=!lineMode;tool='select';wire=null;$('editTemplateLines').setAttribute('aria-pressed',!lineMode);render();toast(lineMode?'Einzelne Linien und Texte direkt anklicken.':'Gruppenauswahl: Ganze Vorlage auswählen und verschieben.');};

$('contactDemo').onclick=async()=>{try{const d=contactDemo();await database('save',d);docs.push(d);open(d);}catch(e){toast(e.message);}};

function saveDispoSettings(p,config){
 if(p.dispoConfig&&!p.appliedConfig&&p.elements.some(e=>e.generatedDispo))p.appliedConfig=p.dispoConfig;
 p.dispoConfig=config;
}
function applyAutomaticResult(sourceDoc,target,g,preview=sourceDoc){
 if(doc!==sourceDoc||!doc.pages.includes(target))throw Error('Projekt gewechselt – Dispo nicht verändert.');
 change(()=>{
  if(preview.pdfSchema){doc.pdfSchema=clone(preview.pdfSchema);doc.ratedCurrent=preview.ratedCurrent||'';}
  for(const e of [...target.elements])if(e.generatedDispo)removeElement(target,e.id);target.elements.push(...g.elements);target.scale=g.scale;target.dispoConfig=g.config;delete target.appliedConfig;target.grid=false;selected=null;multi=[];});
}
$('fieldPlan').onclick=()=>{
 const target=current();if(target.type!=='dispo')return;
 openFieldPlan(doc,target,(config,compare)=>{
  change(()=>saveDispoSettings(target,config));
  if(compare)$('compareDispo').click();
  else toast('Feldzuordnung gespeichert. Beim nächsten Variantenvergleich wird sie berücksichtigt.');
 });
};
async function compareDispo(initialError=''){
 const sourceDoc=doc,target=current();if(target?.type!=='dispo')return;
 await loadDetails();sourceDoc.pages.forEach(p=>p.elements.forEach(attachDetails));
 if(doc!==sourceDoc||current()!==target)return;
 const config=target.dispoConfig??defaultConfig();
 openDispoVariants({doc:sourceDoc,page:{...target,dispoConfig:config},initialError,onApply:(g,preview)=>{if(!can('cad',true))throw Error('Schreibrecht für Schema & Dispo erforderlich.');applyAutomaticResult(sourceDoc,target,g,preview);toast('Variante übernommen. Mit Rückgängig zur vorherigen Dispo zurückkehren.');}});
}
$('view3D').onclick=()=>{try{openDispo3D(current(),id=>{selected=id;multi=[{kind:'element',id}];render();},doc.planning?.cuts);}catch(e){toast(e.message);}};

$('frameDemo').onclick=async()=>{try{const d=drahtwerkDemo(project('Beispiel · Schaltschrank-Aufbau'));await database('save',d);docs.push(d);open(d);pageId=d.pages.find(p=>p.type==='dispo').id;render();}catch(e){toast(e.message);}};

const previewCache=new Map();
const previewObserver=new IntersectionObserver(entries=>{
 for(const entry of entries){
  if(!entry.isIntersecting)continue;
  const img=entry.target,id=img.dataset.previewId,language=validLanguage(doc?.drawingLanguage),key=id+':'+language;
  previewObserver.unobserve(img);
  if(!previewCache.has(key))previewCache.set(key,(async()=>{
   const response=await fetch(`cad/templates/${encodeURIComponent(id)}.json?v=20261119-7`);
   if(!response.ok)throw Error('Vorschau fehlt');
   const t=validateTemplate(await response.json());
   if(language!=='de'){const details=await loadDetails();if(details[id])t.details=enrichedDetails(id,details[id]);}
   return {template:t,src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(templatePreview(t,{language}))};
  })());
  const pending=previewCache.get(key);
  // Limit retained vector data when browsing thousands of library entries.
  if(previewCache.size>80)previewCache.delete(previewCache.keys().next().value);
  pending.then(({template,src})=>{
   if(!img.isConnected)return;
   img.src=src;
   const button=img.closest('.template-tile,.symbol-tile').querySelector('.preview-open');
   button.disabled=false;
   button.onclick=()=>showCatalogPreview(template,{language});
  }).catch(()=>{if(previewCache.get(key)===pending)previewCache.delete(key);img.alt='Vorschau nicht verfügbar';});
 }
});
new MutationObserver(()=>{for(const img of document.querySelectorAll('img[data-preview-id]:not([data-observed])')){img.dataset.observed='1';previewObserver.observe(img);}}).observe(document.body,{childList:true,subtree:true});

const compareButton=$('compareDispo');compareButton.onclick=async()=>{if(compareButton.disabled)return;compareButton.disabled=true;try{await compareDispo();}catch(e){toast(e.message);}finally{compareButton.disabled=false;}};
const sizeButton=document.createElement('button');sizeButton.id='siteSizeSettings';sizeButton.textContent='Einbaumasse / Reserve';sizeButton.title='Maximale Einbaumasse, Durchgang und Reserve-Zählerplätze';compareButton.after(sizeButton);sizeButton.onclick=()=>{const target=current();if(target.type!=='dispo')return;editSiteSettings(target,showForm,config=>{change(()=>saveDispoSettings(target,config));toast('Einstellungen gespeichert. Unter «Varianten vergleichen» die gewünschte Anordnung übernehmen.');});};
const breakerButton=document.createElement('button');breakerButton.textContent='Sicherungen';breakerButton.title='Hersteller für alle Sicherungen der Dispo';compareButton.after(breakerButton);breakerButton.onclick=()=>{if(current().type!=='dispo'){toast('Bitte zuerst die Dispo-Seite öffnen.');return;}showForm('Sicherungen – für die ganze Dispo',[{key:'manufacturer',label:'Hersteller für alle LS / FI-LS',value:current().dispoConfig?.breakerManufacturer||'auto',options:[['auto','Einzeleinstellungen / Vorlagen'],['hager','Hager – nach L1 / L2 / L3 in drei Reihen'],['schneider','Schneider – nebeneinander']]}],data=>{change(()=>saveDispoSettings(current(),{...defaultConfig(),...current().dispoConfig,breakerManufacturer:data.manufacturer}));toast('Gespeichert. Unter «Varianten vergleichen» die gewünschte Anordnung übernehmen.');});};

const standardButton=document.createElement('button');standardButton.textContent='Standardseiten';$('projectSettings').after(standardButton);standardButton.onclick=()=>{try{const next=addStandardPages(clone(doc));change(()=>doc=next);}catch(error){toast(error.message);}};

function drawingOptions(){const measure=tool==='dimension',w=tool==='wire',template=tool==='template'&&activeTemplate?.category==='Schema',dispo=current()?.type==='dispo'&&!!symbols[tool];$('drawingOptions').hidden=!measure&&!w&&!template&&!dispo&&!pendingAssembly;$('placementAnchorLabel').hidden=!dispo||twoPointPart();for(const id of ['terminalAssistant','contactManager'])$(id).hidden=current()?.type!=='schema';$('templateScaleLabel').hidden=$('templateFit').hidden=!template;for(const id of ['wireCountLabel','wireSpacingLabel','wireDirection'])$(id).hidden=!w;$('measureAxisLabel').hidden=!measure;for(const [id,type]of [['drawFrame','frame'],['drawCabinet','cabinet'],['drawDuct','duct'],['drawRail','rail']]){$(id).hidden=current()?.type!=='dispo';$(id).classList.toggle('active',placementMetadata?.manualPart?.type===type);}$('drawingHint').textContent=twoPointPart()?(linearStart?'Punkt 2 wählen · Länge folgt der Maus · Esc beenden':'Punkt 1 wählen · Danach Punkt 2 · Esc beenden'):measure?['Ersten Messpunkt wählen','Zweiten Messpunkt wählen','Masslinie platzieren'][measurePoints.length]:dispo?'Klick platzieren · Tab Einfügepunkt wechseln · R drehen · Esc beenden':pendingAssembly?'Vorschau platzieren · Esc abbrechen':template?'Klick platzieren · R drehen · Esc beenden':'Zwischenpunkte klicken · Enter abschliessen · Tab Knick wechseln';}
function linearPointer(event){return linearPartPoint(current(),point(event,false),{grid:$('snap').checked,objectSnap:$('objectSnap').checked&&!event.altKey,tolerance:8/zoom});}
function linearDrawing(point){return linearStart&&point?linearPartBetween(current(),tool,{width:placementDimensions.height,depth:placementMetadata.depth},linearStart,point):null;}
function placeLinearPoint(event){
 event.preventDefault();const p=current(),q=linearPointer(event);
 if(q.x<DRAW.left||q.x>DRAW.right||q.y<DRAW.top||q.y>DRAW.bottom)return;
 hoverPoint=q;
 if(!linearStart){linearStart=q;selected=null;multi=[];render();return;}
 try{
  const result=linearDrawing(q);
  if(!result)return toast('Punkt 2 mindestens 10 mm von Punkt 1 entfernt wählen.');
  if(!result.inside)return toast('Das ganze Bauteil muss innerhalb des Zeichenbereichs liegen.');
  if(p.elements.length+p.wires.length>=5000)return toast('Maximal 5000 Elemente pro Seite.');
  change(()=>{p.elements.push(result.element);selected=result.element.id;linearStart=null;hoverPoint=null;});
 }catch(error){toast(error.message);}
}
function drawLinearPlacement(svg){
 let html='',result=null,error='';
 try{result=linearDrawing(hoverPoint);}catch(e){error=e.message;}
 const color=error||result&&!result.inside?'#c62828':'#2463eb',radius=4/zoom;
 const marker=(p,label)=>`<circle cx="${p.x}" cy="${p.y}" r="${radius}" fill="white" stroke="${color}" vector-effect="non-scaling-stroke"/><text x="${p.x+8/zoom}" y="${p.y-8/zoom}" font-size="${12/zoom}" fill="${color}">${label}</text>`;
 if(result){
  html+=placementMarkup(result.element,current(),doc).replace('id="placementPreview"','');
  html+=`<path d="M${result.start.x} ${result.start.y}L${result.end.x} ${result.end.y}" stroke="${color}" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>`;
  html+=marker(result.end,'2');
 }
 if(linearStart)html+=marker(linearStart,'1');else if(hoverPoint)html+=marker(hoverPoint,'1');
 if(html)svg.insertAdjacentHTML('beforeend',`<g id="placementPreview" pointer-events="none">${html}</g>`);
 const length=result?Number(result.length.toFixed(1)).toLocaleString('de-CH'):null;
 $('drawingHint').textContent=error||result&&!result.inside?'Bauteil liegt ausserhalb des Zeichenbereichs.':result?`Punkt 2 wählen · Länge: ${length} mm · ${result.element.rotation?'Senkrecht':'Waagrecht'} · Esc beenden`:linearStart?'Punkt 2 wählen · Mindestens 10 mm Länge · Esc beenden':'Punkt 1 wählen · Danach Punkt 2 · Esc beenden';
 if(error)$('drawingHint').textContent=error;
}
function drawMeasure(){const svg=$('paper').querySelector('svg');svg?.querySelector('#measurePreview')?.remove();if(!svg||!hoverPoint)return;let html=`<circle cx="${hoverPoint.x}" cy="${hoverPoint.y}" r="4" fill="white" stroke="#1688a0"/>`;if(measurePoints.length){const a=measurePoints[0],b=measurePoints[1]||hoverPoint,c=measurePoints.length===2?hoverPoint:{x:hoverPoint.x+20,y:hoverPoint.y+20},e=makeDimension(current(),a,b,c,$('measureAxis').value);if(e)html+=placementMarkup(e,current(),doc);}svg.insertAdjacentHTML('beforeend',`<g id="measurePreview" pointer-events="none">${html}</g>`);}
$('measureAxis').onchange=drawPlacement;
$('wireDirection').onclick=()=>{verticalWire=!verticalWire;$('wireDirection').textContent='Knick: '+(verticalWire?'senkrecht':'waagrecht')+' zuerst ⇄';wirePreview(hoverPoint);};
$('wireCount').onchange=$('wireSpacing').onchange=()=>wirePreview(hoverPoint);
function insertDispoPart(type,element=null){
 if(current().type!=='dispo')return toast('Bitte zuerst eine Dispo-Seite öffnen.');
 openDispoParts({type,element,onInsert:(spec)=>{
  if(element){change(()=>{Object.assign(element,spec.dimensions,spec.metadata);if(['duct','rail'].includes(element.kind))element.rotation=spec.rotation;});return;}
  setTool(spec.kind);placementDimensions=spec.dimensions;placementMetadata=spec.metadata;placementRotation=spec.rotation;hoverPoint=null;render();toast(twoPointPart()?'Punkt 1 und Punkt 2 der Mittellinie anklicken. Die Länge entsteht automatisch.':'Bauteil am Mauszeiger platzieren. R dreht, Tab wechselt den Einfügepunkt, Esc beendet.');
 }});
}
for(const [id,type]of [['drawFrame','frame'],['drawCabinet','cabinet'],['drawDuct','duct'],['drawRail','rail']])$(id).onclick=()=>insertDispoPart(type);


$('templateScale').oninput=()=>{drawPlacement();macros.update();};
$('templateFit').onclick=()=>{if(!activeTemplate)return;$('templateScale').value=String(templateFit(activeTemplate,current(),Number($('templateScale').value)).suggestedPercent);drawPlacement();macros.update();};

function startAssembly(spec){setTool(spec.kind==='terminal-strip'?'terminal-strip':spec.kind==='assigned-contact'?'contact':spec.kind);if(spec.kind==='assigned-contact'||spec.kind==='terminal-strip')pendingAssembly=spec;drawingOptions();toast('Bauteil am Mauszeiger platzieren. Esc beendet.');}
function showContacts(){openContacts({getDoc:()=>doc,change,place:startAssembly,selected,navigate:f=>{pageId=f.page.id;selected=f.element.id;multi=[{kind:'element',id:selected}];deviceKey=f.key;render();}});}
$('contactManager').onclick=showContacts;
$('reports').onclick=()=>openReports(clone(doc));
$('placementAnchor').onchange=drawPlacement;
function applySchematic(next,active,selection=[]){
 if(!can('cad',true)||doc.id!==next.id||doc.distribution.id!==next.distribution.id)throw Error('Die Verteilung ist nicht mehr geöffnet.');
 change(()=>{
  doc=next;pageId=active;tool='select';wire=null;hoverPoint=null;activeTemplate=null;
  multi=selection;selectionPage=pageId;connectionSelection=[];syncSelection();
  layout.classList.remove('show-left');
 },{ordered:true});
}
async function loadCadMacro(id){
 const [response]=await Promise.all([fetch(`cad/templates/${id}.json?v=20261119-7`),loadDetails()]);
 if(!response.ok)throw Error('Vorlage nicht erreichbar.');
 const template=validateTemplate(await response.json());
 attachDetails({template});return template;
}
$('outgoings').onclick=()=>openOutgoings(doc,current(),loadCadMacro,applySchematic);
$('companyTemplates').onclick=()=>{
 const items=multi.length?multi:selected?[{kind:current().wires.some(w=>w.id===selected)?'wire':'element',id:selected}]:[];
 openCompanyTemplates(doc,current(),items,applySchematic);
};
$('terminalAssistant').onclick=()=>{
 const p=current(),source=p.elements.find(e=>e.id===selected),outputs=outgoingPorts(source,p),used=doc.pages.flatMap(q=>q.elements).filter(e=>e.terminalStrip?.name==='X1').map(e=>e.terminalStrip.number);
 showForm('Klemmen einfügen',[
 {key:'name',label:'Klemmenleiste',value:'X1'},
 {key:'start',label:'Erste Klemmennummer',value:Math.max(0,...used)+1,type:'number',min:1,max:9999},
 {key:'count',label:'Anzahl Klemmen',value:outputs.length||4,type:'number',min:1,max:32},
 {key:'labels',label:'Anschlussnamen (mit Komma trennen)',value:outputs.length===3?'L1, L2, L3':outputs.length===1?'':outputs.length===2?'L, N':'L1, L2, L3, N'},
 {key:'spacing',label:'Abstand auf dem Blatt (mm)',value:7,type:'number',min:6,max:35},
 ...(outputs.length?[{key:'connect',label:'Mit unteren Anschlüssen des gewählten Geräts verbinden',value:true,type:'checkbox'}]:[])
 ],data=>{if(!data.name.trim()||!Number.isInteger(data.start)||!Number.isInteger(data.count))throw Error('Bezeichnung und ganze Klemmennummern eingeben.');startAssembly({kind:'terminal-strip',sourceId:data.connect?source.id:null,settings:{name:data.name,start:data.start,count:data.count,spacing:data.spacing*MM,labels:data.labels.split(',').map(s=>s.trim())}});});
};

mountRecycle($('newProject'),'cad',async()=>{docs=await database('list');home();});
