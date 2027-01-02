import {combinedCatalog,watchVSAS} from './vsas-catalog.mjs';
import {bindFiles} from '../platform/filing-files.mjs';
import {mountRecycle,confirmTrash,watchList} from '../platform/recycle.mjs';
import {changeNotice} from '../platform/change-notice.mjs';
import {documentAction,mayMail} from './document-mail.mjs?v=20261223-2';
import {projectView} from '../platform/project-view.mjs';
import {pickLeader} from '../platform/project-leader-picker.mjs';
import {uiText,confirmMessage as confirm} from '../ui/locale-text.mjs';
import {mountMaterialActions,updateStockPreview,addCutEditor,refreshStock,stockBadge} from './materials-ui.mjs';
import {attachCustomerPicker,fillCustomerFields} from '../platform/customer-picker.mjs';
import {rememberDocument,savedLabel,serverMode,api,can,account} from '../platform/client.mjs';
import {replaceItem} from './replace-item.mjs?v=20261111-9';
import {editOfferTexts} from './offer-edit.mjs?v=20261223';
import {SBR,AUFBAU,isSbr,sbrSnapshot} from './sbr.mjs?v=20261111-8';
import {profileEditor,configuration} from './sbr-ui.mjs?v=20261111-7';
import {filterCatalog} from './catalog-filters.mjs?v=20261110-11';
import {offerHTML} from './offer-document.mjs?v=20261223';
import {isVSAS} from './vsas.mjs?v=20261110-9';
import {workspace} from './workspace.mjs?v=20261110-1';
import {ownArticle,articleSnapshot,validateArticle,articleMinutes} from './articles.mjs?v=20261111-6';
import {OFFER_STATUSES,offerStatus,uid,offer,plant,part,money,number,line,totals,description,offerText,parseCSV,catalogRows,validateOffer} from './core.mjs?v=20261111-16';
import {read,write,patchOffers} from './storage.mjs?v=20261125-1';
import {offerCollection} from './collection.mjs?v=20261223';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let doc,liveCatalog=[],catalog=[],importedCatalog=[],ownCatalog=[],editingArticle=null,detailArticle=null,selectedPlant,selectedPart,limit=30,csvRows=null;
const projects=projectView('offers',renderOffers);
const offers=offerCollection({patch:patchOffers,read:()=>read('offers'),write:value=>write('offers',value)});
let catalogLoaded=false, catalogLoading=false;
let replacingPosition=null;
let linkedOrders=[],orderBusy=false;
$('catalogDrawer').addEventListener('toggle',()=>{if($('catalogDrawer').open)changeNotice($('createArticle').parentElement,'catalog');});
const panels=workspace({onClose:()=>{if(!$('catalogDrawer').open||!$('partDrawer').open)replacingPosition=null;renderOffers();}});
const notice=(t,failed=false)=>panels.notify(t,failed);
const currentPlant=()=>doc.plants.find(p=>p.id===selectedPlant),currentPart=()=>currentPlant().parts.find(p=>p.id===selectedPart);
async function save(){
 if(!offers.ready||!can('offers',true))return false;
 renderOffers();$('saved').classList.remove('sb-save-error');$('saved').textContent='Speichert …';
 try{await offers.save();if(!offers.pending){$('saved').textContent=savedLabel();scheduleBexio(600);}return true;}
 catch(error){
  $('saved').classList.add('sb-save-error');
  $('saved').textContent='Nicht gespeichert';
  notice(uiText('Speichern fehlgeschlagen.')+' '+uiText(error.message),true);
  return false;
 }
}
function download(name,content,type='application/json'){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
const filename=()=>[doc.number||'Offerte',doc.project||doc.customer||'Angebot'].join(' - ').replace(/[^\p{L}\p{N} ._-]/gu,'_');
function choose(d){doc=d;changeNotice($('createOrder').parentElement,'offers',d.id);projects.edit(d.id);selectedPlant=d.plants[0].id;selectedPart=d.plants[0].parts[0].id;draw();}
function options(){const select=$('offers');select.innerHTML=offers.documents.map(d=>`<option value="${esc(d.id)}">${esc([d.number,d.project||d.customer||'Neue Offerte'].filter(Boolean).join(' · '))}</option>`).join('');select.value=doc.id;}
function form(root,obj,fields,onchange){root.replaceChildren();for(const [key,title,type='text',wide=false] of fields){const l=document.createElement('label');l.textContent=title;if(wide)l.className='wide';const input=document.createElement(type==='textarea'?'textarea':'input');if(type!=='textarea')input.type=type;input.value=obj[key]??'';input.dataset.field=key;input.setAttribute('aria-label',title);if(type==='number'){input.min='0';input.step='any';if(['discount','vatRate'].includes(key))input.max='100';}input.onchange=()=>{if(type==='number'){const n=number(input.value);if(n===null||n<0||(['discount','vatRate'].includes(key)&&n>100)){input.value=obj[key]??'';notice('Bitte eine gültige positive Zahl eingeben (Rabatt und MWST höchstens 100 %).');return;}obj[key]=n;}else{
 // A manually changed recipient must not inherit the previous contact's mailbox.
 if(root===$('meta')&&['customer','customerNumber'].includes(key)&&obj[key]!==input.value)delete obj.customerId;
 // Picking a contact fills the new mailbox after both name fields.
 if(root===$('meta')&&['customer','contact'].includes(key)&&obj[key]!==input.value){
  obj.customerEmail='';root.querySelector('[data-field=customerEmail]').value='';
 }
 obj[key]=input.value;
 }notice('');onchange?.();save();};l.append(input);root.append(l);}}
function subtotal(items){try{return 'CHF '+money(items.reduce((n,i)=>n+line(i,doc).total,0));}catch{return 'Preis offen';}}
function renderOffers(){if(!offers.ready||!$('offerList'))return;const q=$('offerSearch').value.toLowerCase();const shown=offers.documents.filter(d=>projects.matches(d.id)&&[d.number,d.customer,d.project,projects.label(d.id),offerStatus(d.status)==='open'?uiText('Entwurf'):'',OFFER_STATUSES[offerStatus(d.status)]].join(' ').toLowerCase().includes(q));$('offerCount').textContent=offers.documents.length;$('plantCount').textContent=offers.documents.reduce((n,d)=>n+d.plants.length,0);$('articleCount').textContent=catalogLoaded?catalog.length:'…';$('resultCount').textContent=shown.length;
 $('offerList').innerHTML=shown.length?'<div class="scroll"><table class="offer-table"><thead><tr><th>OFFERTEN / OBJEKT</th><th>ERSTELLT</th><th>KUNDE</th><th class="amount-cell">TOTAL EXKL. MWST</th><th class="amount-cell gross-cell">TOTAL INKL. MWST</th></tr></thead><tbody>'+shown.map(d=>{let total,gross;try{const t=totals(d);total='CHF '+money(t.total);gross='CHF '+money(t.gross);}catch{total=gross='Preis offen';}return `<tr class="offer-status-row status-${offerStatus(d.status)}"><td><button class="offer-open" data-offer="${esc(d.id)}"><span class="offer-document" aria-hidden="true"><svg class="ui-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M9 8h6M9 12h6M9 16h3"/></svg></span><span class="offer-identity"><span class="offer-number">${esc(d.number||'Ohne Nummer')}</span><span class="offer-sub">${esc(d.project||'Neues Objekt')}</span>${projects.label(d.id)?'<small class="project-line" translate="no">'+esc(projects.label(d.id))+'</small>':''}</span><span class="offer-status status-${offerStatus(d.status)}">${offerStatus(d.status)==='open'?'Entwurf':OFFER_STATUSES[offerStatus(d.status)]}</span></button></td><td class="date-cell">${esc(/^\d{4}-\d{2}-\d{2}$/.test(d.date)?d.date.split('-').reverse().join('.'):d.date)}</td><td>${esc(d.customer||'–')}</td><td class="amount-cell"><span class="table-amount">${total}</span></td><td class="amount-cell gross-cell"><span class="table-amount">${gross}</span><span class="row-arrow" aria-hidden="true">↗</span></td></tr>`;}).join('')+'</tbody></table></div>':'<div class="empty offer-empty"><div class="empty-art" aria-hidden="true"><div class="empty-sheet"><span></span><i></i><i></i><i></i><b>+</b></div></div><p class="eyebrow">'+(offers.documents.length?'SUCHE ANPASSEN':'BEREIT FÜR DEIN NÄCHSTES PROJEKT')+'</p><h3>'+(offers.documents.length?'Keine passende Offerte':'Hier beginnt deine nächste Offerte.')+'</h3><p>'+(offers.documents.length?'Versuche eine andere Nummer, einen Kunden oder ein Objekt.':'Erstelle dein Angebot, gliedere deine Anlagen und füge Artikel hinzu.')+'</p><button class="primary" id="emptyAction">'+(offers.documents.length?'Alle Offerten anzeigen':'Erste Offerte erstellen <span aria-hidden="true">→</span>')+'</button></div>';
 if($('emptyAction'))$('emptyAction').onclick=()=>{if(offers.documents.length){$('offerSearch').value='';projects.reset();renderOffers();}else $('new').click();};
 $('offerList').querySelectorAll('[data-offer]').forEach(b=>b.onclick=()=>{choose(offers.documents.find(d=>d.id===b.dataset.offer));panels.tab('offerData');rememberDocument('offers',doc.id);panels.open('offerDrawer','OFFERTEN / '+(doc.number||'ENTWURF'));});
}
function renderTree(){const root=$('tree');root.innerHTML=doc.plants.map((p,i)=>`<div class="entity-row"><button class="entity-open" data-plant="${p.id}"><strong>${i+1}. ${esc(p.name)}</strong><small>${p.parts.length} Anlagenteile · ${p.parts.reduce((n,s)=>n+s.items.length,0)} Positionen</small></button><span class="sum">${subtotal(p.parts.flatMap(s=>s.items))}</span><span>›</span></div>`).join('');root.querySelectorAll('[data-plant]').forEach(b=>b.onclick=()=>{selectedPlant=b.dataset.plant;selectedPart=currentPlant().parts[0].id;drawSelection();panels.open('plantDrawer',doc.number+' / '+currentPlant().name);});
 $('partList').innerHTML=currentPlant().parts.map((s,j)=>`<div class="entity-row"><button class="entity-open" data-part="${s.id}"><strong>${j+1}. ${esc(s.name)}</strong><small>${s.items.length} Positionen</small></button><span class="sum">${subtotal(s.items)}</span><span>›</span></div>`).join('');$('partList').querySelectorAll('[data-part]').forEach(b=>b.onclick=()=>{selectedPart=b.dataset.part;drawSelection();panels.open('partDrawer',currentPlant().name+' / '+currentPart().name);});$('target').textContent=replacingPosition?'Produkt ersetzen: '+replacingPosition.qty+' × '+replacingPosition.name:panels.isOpen('partDrawer')?'Artikel hinzufügen zu: '+currentPlant().name+' → '+currentPart().name:'Artikelstamm verwalten · Zum Einfügen zuerst eine Offerte und einen Anlagenteil öffnen.';
}
let pdfBusy=false;
$('draftActions').hidden=!mayMail('offers');
// Replacing the stock panel during a contact change shifts the export tab
// between pointerdown and click. Recipient edits do not affect stock.
function calculate(checkStock=true){if(checkStock)updateStockPreview(doc,linkedOrders.find(r=>r.value.sourceOfferId===doc.id)?.value);let text='';try{const t=totals(doc);$('totals').innerHTML=t.plants.map((p,i)=>`<p><span>${esc(doc.plants[i].name)}</span><strong>CHF ${money(p.total)}</strong></p>`).join('')+`<p><span>Rabatt ${doc.discount} %</span><span>−CHF ${money(t.discount)}</span></p><p class="grand"><span>Total exkl. MWST</span><span>CHF ${money(t.total)}</span></p><p><span>MWST ${money(t.vatRate)} %</span><span>CHF ${money(t.vat)}</span></p>${t.rounding?`<p><span>5-Rappen-Rundung</span><span>CHF ${money(t.rounding)}</span></p>`:''}<p class="grand"><span>Total inkl. MWST</span><span>CHF ${money(t.gross)}</span></p>`;text=offerText(doc,$('textMode').value);$('offerPreview').innerHTML=offerHTML(doc,$('textMode').value,false,undefined,projects.get(doc.id)?.name);
 $('editOfferTexts').disabled=false;$('copyText').disabled=false;$('downloadText').disabled=false;$('draftDocument').disabled=$('editDraft').disabled=$('downloadPdf').disabled=pdfBusy;}catch(e){$('offerPreview').textContent=e.message;$('totals').textContent=e.message;$('editOfferTexts').disabled=true;$('copyText').disabled=true;$('downloadText').disabled=true;$('draftDocument').disabled=$('editDraft').disabled=$('downloadPdf').disabled=true;}$('output').value=text;}
function startReplacement(item){
 if(!catalogLoaded){notice('Bitte zuerst den Artikelstamm vollständig laden.');return;}
 panels.open('catalogDrawer',currentPlant().name+' / '+currentPart().name);
 replacingPosition={id:item.id,part:currentPart(),name:item.name,qty:item.qty};
 for(const id of ['search','category','brandFilter','typeFilter','sourceFilter'])$(id).value='';
 limit=30;renderTree();products();notice('Ersatz für '+item.qty+' × '+item.name+' auswählen. Die Position wird erst mit «Produkt ersetzen» geändert. Eigene Beschreibung und bisherige Artikelwerte werden dabei ersetzt.');
}
function drawItems(){const root=$('items');root.replaceChildren();if(!currentPart().items.length)root.innerHTML='<p class="muted">Noch keine Positionen. Über «Artikel hinzufügen» die Produktliste öffnen oder eine freie Position hinzufügen.</p>';
 for(const item of currentPart().items){const card=document.createElement('div');card.className='item';const fields=document.createElement('div');fields.className='grid';form(fields,item,[['article','Artikelnummer'],['name','Bezeichnung',item.sbr?'textarea':'text',!!item.sbr],['qty','Menge','number'],['unit','Einheit'],['price','Grundpreis / Einheit (CHF)','number'],['minutes',item.sbr?'Bauzeit pro Rahmen / Aufbau (Min.)':'Einbau + Anschluss / Einheit (Min.)','number']],()=>{drawItems();calculate();});if(item.sbr){for(const key of ['price','unit'])fields.querySelector('[data-field="'+key+'"]').readOnly=true;}if(item.price===null){fields.querySelector('[data-field="price"]').classList.add('invalid');}card.append(fields);
 const bar=document.createElement('div');bar.className='bar';const move=document.createElement('select');move.setAttribute('aria-label','Position verschieben nach');move.innerHTML=doc.plants.map(p=>p.parts.map(s=>`<option value="${s.id}">${esc(p.name+' / '+s.name)}</option>`).join('')).join('');move.value=selectedPart;move.style.maxWidth='240px';move.onchange=()=>{const dest=doc.plants.flatMap(p=>p.parts).find(s=>s.id===move.value);currentPart().items=currentPart().items.filter(i=>i.id!==item.id);dest.items.push(item);save();drawSelection();};bar.append(move);
 const replace=document.createElement('button');replace.textContent='Produkt ersetzen';replace.onclick=()=>startReplacement(item);bar.append(replace);
 
 if(item.sbr){const edit=document.createElement('button');edit.textContent='Abmessungen / Komponenten ändern';edit.onclick=()=>{replacingPosition=null;editingPosition=item;detailArticle={...item.sbr.template,minutes:item.minutes,rate:item.rate??null};readSbrConfig=null;$('productQuantity').value=item.qty;renderProduct();panels.open('productDrawer','SBR / '+item.article);};bar.append(edit);}
 
 for(const [label,fn] of [['↑',()=>{const a=currentPart().items,i=a.indexOf(item);if(i>0)[a[i-1],a[i]]=[a[i],a[i-1]];}],['Duplizieren',()=>currentPart().items.push({...structuredClone(item),id:uid()})],['Entfernen',()=>{if(confirm('Position «'+item.name+'» entfernen?'))currentPart().items=currentPart().items.filter(i=>i.id!==item.id);} ]]){const b=document.createElement('button');b.textContent=label;if(label==='↑')b.setAttribute('aria-label','Position nach oben');b.onclick=()=>{fn();save();drawSelection();};bar.append(b);}
 const amount=document.createElement('span');amount.className='amount';try{const result=line(item,doc);amount.textContent=`VK ${money(result.unit)} / ${item.unit} · CHF ${money(result.total)}`;}catch(e){amount.textContent=e.message;}bar.append(amount);addCutEditor(bar,item,async()=>{drawSelection();return save();});card.append(bar);root.append(card);}
}
function drawSelection(){renderTree();form($('plantForm'),currentPlant(),[['name','Anlagenname'],['type','Schrank / System (z. B. SBR)'],['ip','Schutzart'],['width','Breite (mm)'],['height','Höhe (mm)'],['depth','Tiefe (mm)'],['colour','Farbe'],['notes','Schrankbeschreibung / Ausführung','textarea',true]],()=>{renderTree();calculate();});form($('partForm'),currentPart(),[['name','Name des Teils / Felds'],['notes','Beschreibung Anlagenteil','textarea',true]],()=>{renderTree();calculate();});$('deletePlant').disabled=doc.plants.length===1;$('deletePart').disabled=currentPlant().parts.length===1;drawItems();calculate();}
// The local save and order action never wait for the accounting service.
let bexioTimer,bexioRevision=0;
function scheduleBexio(delay=50,attempt=0){
 if(!account?.bexio)return;
 const revision=++bexioRevision,id=doc?.id;
 clearTimeout(bexioTimer);
 if(!attempt)$('bexioHint')?.remove();
 if(!id)return;
 bexioTimer=setTimeout(async()=>{
  if(!$('offerDrawer').open||document.hidden)return;
  try{
   const result=await api('/company/bexio?background=1&offer='+encodeURIComponent(id),{timeoutMs:8000});
   if(revision!==bexioRevision||id!==doc?.id)return;
   const {status,quote,sale}=result;
   $('bexioHint')?.remove();
   if(!status||status==='paused'&&!quote)return;
   const labels={draft:'Entwurf',order:'Verkaufsauftrag',queued:'In Bearbeitung',stopped:'In Bearbeitung',paused:'Pausiert',match:'Kontakt auswählen',rounding:'Rundung prüfen'};
   const link=document.createElement('a');
   link.id='bexioHint';link.href='portal.html?section=bexio';link.translate=false;
   link.textContent=['bexio',uiText(labels[status]||'Übertragung prüfen'),sale||quote].filter(Boolean).join(' · ');
   $('orderHint').append(' ',link);
   if(attempt<6&&['queued','stopped'].includes(status))scheduleBexio(3500,attempt+1);
  }catch{} // Connection details must never interrupt editing.
 },delay);
}
$('offerDrawer').addEventListener('toggle',()=>scheduleBexio());
function drawOrderAction(){
 scheduleBexio();
 bindFiles($('projectFiles'),'offers',doc?.id);
 const action=$('createOrder');if(!action)return;const existing=linkedOrders.find(r=>r.value.sourceOfferId===doc?.id);
 action.hidden=!serverMode||!can('orders')||(!existing&&(!can('orders',true)||!can('offers',true)));action.textContent=existing?'Auftrag öffnen':'Auftrag erstellen';action.disabled=orderBusy||!existing&&doc?.status!=='approved';
 $('orderHint').hidden=action.hidden;$('orderHint').textContent=existing?'Diese Offerte ist mit Auftrag '+existing.value.number+' verknüpft. Der Auftrag enthält die bestätigte Version.':'Genehmigte Offerte mit Kunde, Positionen und Preisen in einen Auftrag übernehmen.';
}
$('createOrder').onclick=async()=>{
 const existing=linkedOrders.find(r=>r.value.sourceOfferId===doc.id);if(existing){location.assign('/auftraege.html?id='+encodeURIComponent(existing.id));return;}
 if(orderBusy||doc.status!=='approved'||!can('orders',true))return;orderBusy=true;drawOrderAction();
 try{if(!await save())throw Error('Offerte konnte nicht gespeichert werden. Bitte zuerst den Speicherfehler beheben.');const owner=await pickLeader('order',projects.get(doc.id));if(!owner)return;const result=await api('/company/orders',{method:'POST',body:{offerId:doc.id,leaderId:owner.leaderId,source:structuredClone(doc)}});location.assign('/auftraege.html?id='+encodeURIComponent(result.id));}catch(error){notice(error.message,true);}finally{orderBusy=false;drawOrderAction();}
};
function drawStatus(){
 const label=document.createElement('label');label.textContent='Offertenstatus';
 const select=document.createElement('select');select.id='offerStatus';select.setAttribute('aria-label','Offertenstatus');
 select.innerHTML=Object.entries(OFFER_STATUSES).map(([value,title])=>'<option value="'+value+'">'+uiText(value==='open'?'Entwurf':title)+'</option>').join('');
 select.value=offerStatus(doc.status);select.onchange=()=>{doc.status=offerStatus(select.value);drawOrderAction();save();};
 label.append(select);$('meta').prepend(label);
}
function drawDiscountVisibility(){
 const label=document.createElement('label');label.className='check wide';
 const input=document.createElement('input');input.type='checkbox';input.checked=doc.hideDiscount===true;
 input.onchange=()=>{doc.hideDiscount=input.checked;calculate();save();};
 label.append(input,document.createTextNode('Rabatt in der Offerte ausblenden'));
 const hint=document.createElement('p');hint.className='hint wide';hint.textContent='Der Rabatt bleibt intern sichtbar. Im Angebot werden reduzierte Preise ohne separate Rabattzeile ausgegeben.';
 $('pricing').append(label,hint);
}
function draw(){drawOrderAction();doc.vatRate??=8.1;$('textMode').value=doc.outputMode||'plant';options();form($('meta'),doc,[['number','Offertennummer'],['customer','Kunde'],['project','Objekt / Projekt'],['date','Datum','date'],['address','Objektadresse'],['recipientAddress','Empfängeradresse','textarea',true],['validUntil','Gültig bis','date'],['contact','Kontaktperson beim Kunden'],['customerNumber','Kundennummer'],['customerEmail','E-Mail Kunde'],['customerPhone','Telefon Kunde'],['intro','Einleitung','textarea',true],['closing','Schlusstext / Bedingungen','textarea',true]],()=>{options();calculate(false);});attachCustomerPicker({customer:$('meta').querySelector('[data-field=customer]'),contact:$('meta').querySelector('[data-field=contact]'),apply:(s,address,id)=>{fillCustomerFields($('meta'),{customer:'[data-field=customer]',number:'[data-field=customerNumber]',contact:'[data-field=contact]',address:'[data-field=recipientAddress]',email:'[data-field=customerEmail]',phone:'[data-field=customerPhone]'},s);doc.customerId=id;save();}});drawStatus();if(serverMode&&doc.number)$('meta').querySelector('[data-field=number]').readOnly=true;form($('pricing'),doc,[['markup','Materialzuschlag (%)','number'],['rate','Standard-Stundensatz ohne Artikelwert (CHF)','number'],['discount','Angebotsrabatt (%)','number'],['vatRate','MWST (%)','number']],()=>{drawItems();calculate();});drawDiscountVisibility();drawSelection();}
const searchTexts=new WeakMap();
function searchText(p){if(!searchTexts.has(p))searchTexts.set(p,[p.article,p.supplierArticle,p.orderNumber,p.name,p.brand,p.type,p.category,p.etim].join(' ').toLocaleLowerCase());return searchTexts.get(p);}
function products(){
 const filters={source:$('sourceFilter').value,category:$('category').value,brand:$('brandFilter').value,type:$('typeFilter').value};
 const {found,facets}=filterCatalog(catalog,filters,$('search').value,searchText);
 for(const [id,key] of [['category','category'],['brandFilter','brand'],['typeFilter','type']]){
  const select=$(id),value=filters[key],first=select.options[0].text;
  select.innerHTML='<option value="">'+esc(first)+'</option>'+facets[key].map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join('')+(value&&!facets[key].includes(value)?`<option value="${esc(value)}">${esc(value)} (keine Treffer)</option>`:'');
  select.value=value;
 }
 $('catalogInfo').textContent=found.length+' Artikel';
 $('products').innerHTML=found.length?'<div class="scroll"><table class="catalog-table"><thead><tr><th>Artikel / Bezeichnung</th><th>Typ / Quelle</th><th>Preis / Einheit</th><th></th></tr></thead><tbody>'+found.slice(0,limit).map((p,i)=>`<tr><td><button class="article-link" data-detail="${i}"><span class="article-number">${esc(p.article)}</span><strong>${esc(p.name)}</strong>${stockBadge(p.article)}<small>${esc(p.brand||p.category)}${p.supplierArticle?' · '+esc(p.supplierArticle):''}</small></button></td><td>${esc(p.type||'Artikel')}<br><span class="source-badge">${p.source==='own'?'Eigener Artikel':p.source==='vsas-api'?'VSAS · API':p.source==='vsas'?'VSAS · CSV':'Import'}</span></td><td class="price-cell">${isSbr(p)?'Nach Abmessungen':'CHF '+money(p.price)}<small>/ ${esc(p.unit)}</small></td><td><button data-detail="${i}" aria-label="Details zu ${esc(p.name)}">Öffnen ›</button></td></tr>`).join('')+'</tbody></table></div>':'<div class="empty"><h3>'+ (catalog.length?'Keine passenden Artikel':'Dein Artikelstamm beginnt hier')+'</h3><p>'+ (catalog.length?'Passe die Suche oder die Filter an.':'Erstelle deinen ersten eigenen Artikel. Preis und Arbeitszeit kannst du frei festlegen.')+'</p></div>';
 $('products').querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>openProduct(found[Number(b.dataset.detail)]));$('more').hidden=found.length<=limit;
}
function catalogReady(){
 catalog=combinedCatalog(importedCatalog,ownCatalog,liveCatalog);
 $('articleCount').textContent=catalog.length;
 const filter=$('sourceFilter'),online=liveCatalog.length>0;
 filter.querySelector('[value="vsas-api"]').hidden=!online;
 filter.querySelector('[value="vsas"]').hidden=online;
 if(filter.value==='vsas'&&online)filter.value='vsas-api';
 if(filter.value==='vsas-api'&&!online)filter.value='';
 for(const [id,key] of [['category','category'],['brandFilter','brand'],['typeFilter','type']]){const select=$(id),value=select.value,first=select.options[0].text;select.innerHTML='<option value="">'+first+'</option>'+[...new Set(catalog.map(p=>p[key]||(key==='type'?'Artikel':'')))].filter(Boolean).sort().map(c=>`<option>${esc(c)}</option>`).join('');select.value=[...select.options].some(o=>o.value===value)?value:'';}
 products();
}
let readSbrConfig=null,readProfiles=null,editingPosition=null;
function selectedSnapshot(){if(!isSbr(detailArticle))return articleSnapshot(detailArticle);if(!readSbrConfig)throw Error('Bitte SBR-Abmessungen und Profilanzahlen ergänzen.');const v=readSbrConfig();return sbrSnapshot(detailArticle,v.width,v.height,v.counts,v);}
function openProduct(p){editingPosition=null;readSbrConfig=null;detailArticle=p;$('productQuantity').value=replacingPosition?.qty??'1';$('detailError').textContent='';renderProduct();panels.open('productDrawer',p.article+' / '+(p.brand||p.type||'Artikel'));}
function renderProduct(){const p=detailArticle;if(!p)return;const own=p.source==='own',canAdd=panels.isOpen('partDrawer');
 $('productSummary').innerHTML=`<span class="source-badge">${own?'Eigener Artikel':p.source==='vsas-api'?'VSAS · API':'Importierter Artikel'}</span><h2>${esc(p.name)}</h2><p>${esc(p.article)} · ${esc(p.brand||p.category)}</p><div class="article-price">${isSbr(p)?'Preis nach Konfiguration':'CHF '+money(p.price)} <small>/ ${esc(p.unit)}</small></div>`;
 const facts=[['Artikelnummer',p.article],['Artikeltyp',p.type||'Artikel'],['Hersteller',p.brand||'–'],['Kategorie',p.category||'–'],['Einheit',p.unit],['Materialpreis',isSbr(p)?'Wird anhand der Abmessungen berechnet':'CHF '+money(p.price)],['Einbau- und Anschlusszeit',(articleMinutes(p)??0)+' Min.'],['Artikel-Stundensatz',p.rate==null?'Standard der Offerte':'CHF '+money(p.rate)+' / h']];
 if(p.source==='vsas'||p.source==='vsas-api'){facts.push(['Hersteller-Artikelnummer',p.supplierArticle||'–'],['Bestellnummer',p.orderNumber||'–'],['Beschreibung',p.description||'–']);if(p.currency==='EUR')facts.push(['Preisumrechnung',`EUR ${money(p.originalPrice)} × ${p.exchangeRate}`]);if(p.missingTime)facts.push(['Arbeitszeit','Keine Zeit im Katalog hinterlegt (0 Minuten).']);}

 $('productFacts').innerHTML=facts.map(([k,v])=>`<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
 $('productAddControls').hidden=!canAdd;$('productCalculation').hidden=!canAdd;$('productDestination').textContent=canAdd?currentPlant().name+' → '+currentPart().name:'Öffne eine Offerte und einen Anlagenteil, um diesen Artikel hinzuzufügen.';
 let config=$('sbrConfiguration');if(!config){config=document.createElement('div');config.id='sbrConfiguration';config.className='card';$('productCalculation').before(config);}config.hidden=!isSbr(p)||!canAdd;
 if(isSbr(p)&&canAdd){readSbrConfig=null;readSbrConfig=configuration(config,p,editingPosition?.sbr,updateProductCalculation);}
 $('productQuantity').readOnly=!!replacingPosition;
 $('addProductDetail').textContent=replacingPosition?'Produkt ersetzen':editingPosition?'Konfiguration übernehmen':'Zur Stückliste hinzufügen';
 $('editProductDetail').hidden=!!editingPosition||!!replacingPosition;
 $('editProductDetail').textContent=own?'Artikel bearbeiten':'Als eigenen Artikel übernehmen';updateProductCalculation();
}
function updateProductCalculation(){if(!detailArticle||!panels.isOpen('partDrawer'))return;try{const qty=number($('productQuantity').value);if(qty===null||!Number.isFinite(qty)||qty<=0)throw Error('Bitte eine Menge grösser als 0 eingeben.');const i={...selectedSnapshot(),qty},r=line(i,doc);$('productCalculation').innerHTML=`<h3>${replacingPosition?'Ersatzprodukt · gleiche Menge':'In dieser Offerte'}</h3><p>Materialzuschlag ${esc(doc.markup)} % · Stundensatz CHF ${money(i.rate??doc.rate)} / h</p><div class="price-preview"><span>${qty} × CHF ${money(r.unit)}</span><strong>CHF ${money(r.total)}</strong></div><p class="hint">Vor dem Angebotsrabatt · exkl. MWST</p>`;$('detailError').textContent='';$('addProductDetail').disabled=false;}catch(e){$('productCalculation').textContent='';$('detailError').textContent=e.message;$('addProductDetail').disabled=true;}}
let importWorker=null,importResult=null,importGeneration=0;
function stopImport(){importGeneration++;importWorker?.terminate();importWorker=null;importResult=null;}
async function loadCSV(){stopImport();const generation=importGeneration,file=$('catalogFile').files[0];csvRows=null;$('mapping').replaceChildren();if(!file)return;try{
 const sample=new TextDecoder($('encoding').value).decode(await file.slice(0,4096).arrayBuffer());if(generation!==importGeneration)return;
 const headers=sample.replace(/^\uFEFF/,'').split(/\r?\n/)[0].split(';');
 if(isVSAS(headers)){if(liveCatalog.length){notice('Der VSAS-Katalog wird automatisch aktualisiert.',true);return;}vsasForm(file);return;}
 if(file.size>20*1024*1024)throw Error('Für grosse Dateien wird das VSAS-Format benötigt. Andere CSV-Listen bitte auf maximal 20 MB aufteilen.');
 const parsed=parseCSV(new TextDecoder($('encoding').value).decode(await file.arrayBuffer()),$('delimiter').value==='tab'?'\t':$('delimiter').value);if(generation!==importGeneration)return;csvRows=parsed;mapForm();
 }catch(e){notice(e.message,true);}}
function vsasForm(file){
 $('mapping').innerHTML=`<h3>VSAS-Katalog erkannt</h3><p>${esc(file.name)} · ${(file.size/1024/1024).toFixed(1)} MB. Die Datei wird lokal verarbeitet. ${serverMode?'Der Katalog wird im Betrieb gespeichert.':'Der Katalog wird in diesem Browser gespeichert.'}</p><div class="grid"><label>Einheit der Spalte «Zeit»<select id="vsasTime"><option value="hours">Stunden (0.2 = 12 Minuten)</option><option value="minutes">Minuten</option></select></label><label>EUR → CHF (optional)<input id="vsasRate" type="number" min="0.000001" step="any" placeholder="Ohne Kurs: EUR-Artikel auslassen"></label></div><label class="check"><input type="checkbox" id="vsasBlank">Artikel ohne Währungsangabe als CHF übernehmen</label><p class="hint">Stückpreise je Bestelleinheit; alternativ Listenpreis ÷ PreisMenge. Zeit × 60 ergibt Minuten. Der Stundensatz wird in der Offerte festgelegt. Inaktive oder fehlerhafte Datensätze werden mit Begründung ausgelassen.</p><button id="readVSAS" class="primary">Katalog prüfen</button> <button id="cancelVSAS" hidden>Abbrechen</button><p id="vsasProgress" role="status" aria-live="polite"></p><progress id="vsasBar" max="100" value="0" hidden></progress><div id="vsasReport"></div>`;
 for(const id of ['vsasTime','vsasRate','vsasBlank'])$(id).onchange=()=>{importResult=null;$('vsasReport').replaceChildren();$('vsasProgress').textContent='Einstellungen geändert. Bitte Katalog erneut prüfen.';};
 $('cancelVSAS').onclick=()=>{stopImport();vsasForm(file);};
 $('readVSAS').onclick=()=>{const rate=$('vsasRate').value,eurRate=rate?number(rate):null;if(rate&&!(eurRate>0)){notice('Bitte einen gültigen EUR/CHF-Kurs eingeben.');return;}
 stopImport();const generation=importGeneration;$('vsasReport').replaceChildren();$('readVSAS').disabled=true;$('cancelVSAS').hidden=false;$('vsasBar').hidden=false;
 const controls=['vsasTime','vsasRate','vsasBlank'];controls.forEach(id=>$(id).disabled=true);
 const finish=()=>{importWorker?.terminate();importWorker=null;$('readVSAS').disabled=false;$('cancelVSAS').hidden=true;controls.forEach(id=>$(id).disabled=false);};
 try{importWorker=new Worker(new URL('./vsas-worker.mjs?v=20261110-9',import.meta.url),{type:'module'});
 importWorker.onerror=()=>{finish();$('vsasProgress').textContent='Import konnte nicht gestartet werden. Bitte Seite neu laden und erneut versuchen.';};
 importWorker.onmessage=({data})=>{if(generation!==importGeneration)return;if(data.kind==='progress'){$('vsasBar').value=data.percent;$('vsasProgress').textContent=`${data.percent} % · ${data.records.toLocaleString('de-CH')} Datensätze geprüft`;return;}finish();if(data.kind==='error'){$('vsasProgress').textContent=data.message;return;}importResult=data;showVSASReport();};
 importWorker.postMessage({file,options:{timeUnit:$('vsasTime').value,eurRate,blankCurrencyCHF:$('vsasBlank').checked,encoding:$('encoding').value}});
 }catch(e){finish();notice(e.message,true);}};
}
function showVSASReport(){const {items,counts:c,issues}=importResult;
 $('vsasProgress').textContent='Prüfung abgeschlossen';
 $('vsasReport').innerHTML=`<h3>${c.imported.toLocaleString('de-CH')} Artikel bereit</h3><p>${issues.length.toLocaleString('de-CH')} Datensätze ausgelassen: ${c.inactive} inaktiv, ${c.currency} wegen Währung, ${c.malformed} mit fehlerhafter Spaltenzahl, ${c.invalid} mit ungültigen Angaben und ${c.duplicate} Duplikate.</p><p class="hint">${c.missingTime} Artikel ohne Zeitangabe werden mit 0 Minuten übernommen. ${c.zeroPrice} Artikel haben einen Preis von CHF 0.00. Eigene Artikel und bestehende Offertpositionen bleiben unverändert.</p><div class="scroll"><table><thead><tr><th>VSAS / Hersteller-Nr.</th><th>Artikel</th><th>CHF / Einheit</th><th>Minuten</th></tr></thead><tbody>${items.slice(0,5).map(p=>`<tr><td>${esc(p.article)}<br>${esc(p.supplierArticle)}</td><td>${esc(p.name)}</td><td>${money(p.price)} / ${esc(p.unit)}</td><td>${p.minutes}</td></tr>`).join('')}</tbody></table></div><div class="bar"><button id="saveVSAS" class="primary" ${items.length?'':'disabled'}>Artikel übernehmen und speichern</button><button id="vsasIssues">Importbericht herunterladen</button></div>`;
 $('vsasIssues').onclick=()=>download('VSAS-Importbericht.csv','\uFEFF'+[['Datensatz','VSAS-Nummer','Grund'],...issues.map(i=>[i.record,i.article,i.reason])].map(r=>r.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8');
 $('saveVSAS').onclick=async()=>{const button=$('saveVSAS');button.disabled=true;try{if(liveCatalog.length)throw Error('Der VSAS-Katalog wird automatisch aktualisiert.');if(importedCatalog.length&&!confirm('Importierten Artikelstamm ersetzen? Eigene Artikel und bestehende Offertpreise bleiben unverändert.'))return;
 // Write atomically before replacing the current in-memory catalogue.
 $('vsasProgress').textContent='Artikel werden gespeichert …';await write('catalog',items);importedCatalog=items;$('sourceFilter').value='vsas';catalogReady();renderOffers();$('vsasProgress').textContent=items.length.toLocaleString('de-CH')+' VSAS-Artikel gespeichert.';notice('VSAS-Katalog gespeichert. Die Produktliste ist jetzt verfügbar.');
 }catch(e){$('vsasProgress').textContent='Speichern fehlgeschlagen. Der bisherige Katalog bleibt erhalten. '+e.message;}finally{button.disabled=false;}};
}

const mappings=[['article','Artikelnummer',/artikel.*(nummer|nr)|^nummer$|^art.*nr|^article$/i],['name','Bezeichnung',/bezeichnung|kurztext|description|^name$/i],['price','Grundpreis (CHF)',/preis|price/i],['per','Preis gilt für Anzahl Einheiten',/preiseinheit|^per$/i],['unit','Einheit',/^einheit$|^unit$/i],['category','Kategorie',/kategorie|gruppe|category/i],['brand','Hersteller',/hersteller|marke|brand/i],['minutes','Einbau + Anschluss je Einheit (Minuten)',/minuten|minutes/i],['rate','Stundensatz je Artikel (CHF)',/stundensatz|^rate$/i],['type','Artikeltyp',/artikeltyp|^type$/i]];
function mapForm(){const root=$('mapping');root.innerHTML='<h3>Spalten zuweisen</h3><div class="grid" id="mapFields"></div><p class="hint">Preis je 100 Stück? Die Spalte mit der Preiseinheit 100 zuweisen. Ohne Preiseinheit gilt der Preis je 1 Einheit. Montagezeiten sind Minuten je Einheit. Zuschlag und Rabatt werden erst in der Offerte angewendet. Ein neuer Katalog ersetzt nur importierte Artikel. Eigene Artikel und bestehende Offertpreise bleiben erhalten.</p><label class="check"><input type="checkbox" id="priceConfirmed">Die gewählte Preisspalte enthält CHF ohne MWST und die Preiseinheit ist korrekt.</label><div class="scroll" id="csvPreview"></div><button id="applyCatalog" class="primary">Artikel importieren</button>';
 for(const [key,label,re] of mappings){const l=document.createElement('label');l.textContent=label;const s=document.createElement('select');s.dataset.map=key;s.innerHTML='<option value="">Nicht zugewiesen</option>'+csvRows[0].map((h,i)=>`<option value="${i}">${esc(h)}</option>`).join('');const idx=csvRows[0].findIndex(h=>re.test(h));if(idx>=0)s.value=String(idx);l.append(s);$('mapFields').append(l);}
 $('csvPreview').innerHTML='<p>Vorschau der ersten Zeilen:</p><table><thead><tr>'+csvRows[0].map(h=>'<th>'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+csvRows.slice(1,4).map(r=>'<tr>'+r.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 $('applyCatalog').onclick=async()=>{try{if(!$('priceConfirmed').checked)throw Error('Bitte Preisbasis und Preiseinheit bestätigen.');const map=Object.fromEntries([...root.querySelectorAll('[data-map]')].map(s=>[s.dataset.map,s.value])),next=catalogRows(csvRows,map);if(importedCatalog.length&&!confirm('Importierte Produktliste durch '+next.length+' Artikel ersetzen? Eigene Artikel und Offertpreise bleiben unverändert.'))return;await write('catalog',next);importedCatalog=next;catalogReady();renderOffers();notice(next.length+' Artikel importiert und gespeichert.');$('importer').open=false;}catch(e){notice(e.message,true);}};
}
function clonePlant(p){const copy=structuredClone(p);copy.id=uid();copy.name+=' (Kopie)';for(const s of copy.parts){s.id=uid();for(const i of s.items)i.id=uid();}return copy;}
let newBusy=false;
async function createOffer(copy=false){if(!offers.ready||newBusy||orderBusy||!can('offers',true))return;newBusy=true;try{const d=copy?validateOffer(doc):offer();d.status='open';if(copy)d.project+=' (Kopie)';if(serverMode){const owner=await pickLeader('offer');if(!owner)return;const assigned=await api('/company/offer-number',{method:'POST',body:{id:d.id,leaderId:owner.leaderId}});d.number=assigned.number;d.roundToFive=assigned.template.roundToFive===true;projects.remember(d.id,owner.leaderId);if(!copy){d.intro=assigned.template.intro;d.closing=assigned.template.closing;}}else d.number=copy&&doc.number?doc.number+'-Kopie':'';offers.add(d);choose(d);panels.tab('offerData');panels.open('offerDrawer','NEUE OFFERTE');if(await save())rememberDocument('offers',d.id);}catch(error){notice(error.message,true);}finally{newBusy=false;}}
$('new').onclick=()=>createOffer();$('duplicate').onclick=()=>createOffer(true);$('deleteOffer').onclick=async()=>{
 if(orderBusy||newBusy||!can('offers',true))return;
 const selected=doc;
 if(!await confirmTrash([selected.number,selected.project].filter(Boolean).join(' · ')))return;
 newBusy=true;
 try{
  await offers.whenSaved();
  offers.remove(selected.id);
  if(!await save()){offers.add(selected);renderOffers();return;}
  panels.close('offerDrawer');choose(offers.documents[0]||offer());renderOffers();
 }catch(error){notice(error.message,true);}
 finally{newBusy=false;}
};$('offers').onchange=()=>choose(offers.documents.find(d=>d.id===$('offers').value));
$('addPlant').onclick=()=>{const p=plant('Neue Anlage');doc.plants.push(p);selectedPlant=p.id;selectedPart=p.parts[0].id;drawSelection();save();panels.open('plantDrawer',doc.number+' / Neue Anlage');};$('copyPlant').onclick=()=>{const p=clonePlant(currentPlant());doc.plants.push(p);selectedPlant=p.id;selectedPart=p.parts[0].id;drawSelection();save();};$('deletePlant').onclick=()=>{if(doc.plants.length===1||!confirm('Anlage mit allen Teilen und Positionen entfernen?'))return;doc.plants=doc.plants.filter(p=>p.id!==selectedPlant);choose(doc);save();panels.close('plantDrawer');};
$('addPart').onclick=()=>{const p=part('Neuer Teil');currentPlant().parts.push(p);selectedPart=p.id;drawSelection();save();panels.open('partDrawer',currentPlant().name+' / Neuer Teil');};$('copyPart').onclick=()=>{const p=structuredClone(currentPart());p.id=uid();p.name+=' (Kopie)';p.items.forEach(i=>i.id=uid());currentPlant().parts.push(p);selectedPart=p.id;drawSelection();save();};$('movePartUp').onclick=()=>{const a=currentPlant().parts,i=a.indexOf(currentPart());if(i>0)[a[i-1],a[i]]=[a[i],a[i-1]];drawSelection();save();};$('deletePart').onclick=()=>{const p=currentPlant();if(p.parts.length===1||!confirm('Anlagenteil mit allen Positionen entfernen?'))return;p.parts=p.parts.filter(s=>s.id!==selectedPart);selectedPart=p.parts[0].id;drawSelection();save();panels.close('partDrawer');};$('manual').onclick=()=>{currentPart().items.push({id:uid(),article:'',name:'Neue Position',qty:1,unit:'Stk.',price:null,minutes:0});drawSelection();save();};
$('backup').onclick=()=>download(filename()+'.json',JSON.stringify({format:'drahtwerk-offerte',version:1,offer:doc},null,2));$('restore').onchange=async()=>{if(!offers.ready||!can('offers',true))return;try{const file=$('restore').files[0];if(!file)return;if(file.size>10000000)throw Error('Offertendatei ist zu gross (max. 10 MB).');const raw=JSON.parse(await file.text());if(raw.format!=='drahtwerk-offerte'||raw.version!==1)throw Error('Keine unterstützte Offertendatei.');const d=validateOffer(raw.offer);d.status='open';if(serverMode){const owner=await pickLeader('offer');if(!owner)return;const assigned=await api('/company/offer-number',{method:'POST',body:{id:d.id,leaderId:owner.leaderId}});d.number=assigned.number;projects.remember(d.id,owner.leaderId);}offers.add(d);choose(d);panels.tab('offerData');panels.open('offerDrawer','OFFERTEN / '+doc.number);if(await save())rememberDocument('offers',d.id);if(!offers.failed)notice('Offerte als neue Kopie geöffnet.');}catch(e){notice(e.message,true);}finally{$('restore').value='';}};
let searchTimer; $('search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{limit=30;products();},180);};$('category').onchange=()=>{limit=30;products();};$('more').onclick=()=>{limit+=30;products();};$('catalogFile').onchange=loadCSV;$('encoding').onchange=loadCSV;$('delimiter').onchange=loadCSV;
$('exportCatalog').onclick=()=>{if(!catalog.length){notice('Noch keine Artikeldaten vorhanden.');return;}const rows=[['Artikelnummer','Bezeichnung','Preis','Einheit','Kategorie','Hersteller','Minuten','Stundensatz','Artikeltyp'],...catalog.map(p=>[p.article,p.name,p.price,p.unit,p.category,p.brand,p.minutes,p.rate??'',p.type||'Artikel'])];download('Artikel.csv','\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8');};
$('textMode').onchange=()=>{doc.outputMode=$('textMode').value;calculate();save();};
$('copyText').onclick=async()=>{try{
 const text=$('output').value;
 if(globalThis.ClipboardItem&&navigator.clipboard.write){try{await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([offerHTML(doc,$('textMode').value)],{type:'text/html'}),'text/plain':new Blob([text],{type:'text/plain'})})]);notice('Formatierte Offerte kopiert. In Bexio einfügen; Preispositionen separat übernehmen.');return;}catch{}}
 await navigator.clipboard.writeText(text);notice('Offerte als Text kopiert. In Bexio einfügen und Preispositionen separat übernehmen.');
 }catch{$('plainText').open=true;$('output').focus();$('output').select();notice('Automatisches Kopieren nicht verfügbar. Der Text ist markiert: bitte über «Kopieren» übernehmen.');}};
$('downloadText').onclick=()=>download(filename()+'.txt',$('output').value,'text/plain;charset=utf-8');
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});

$('offerSearch').oninput=renderOffers;
$('manageArticles').onclick=()=>{if(!offers.ready||!catalogLoaded)return;replacingPosition=null;panels.open('catalogDrawer','ARTIKELSTAMM');renderTree();products();};
$('openProducts').onclick=()=>{if(!catalogLoaded){notice('Der Artikelstamm wird noch geladen. Bitte kurz warten oder den Artikelstamm erneut laden.');return;}replacingPosition=null;panels.open('catalogDrawer',currentPlant().name+' / '+currentPart().name);renderTree();products();};
$('sourceFilter').onchange=()=>{limit=30;products();};
$('createArticle').onclick=()=>editArticle();
$('cancelArticle').onclick=()=>panels.close('articleDrawer');
function editArticle(source){editingArticle=source?.source==='own'?structuredClone(source):ownArticle(source);editingArticle.minutes=articleMinutes(editingArticle);const root=$('articleFields');root.replaceChildren();$('articleError').textContent='';
 for(const [key,title,kind] of [['article','Artikelnummer','text'],['name','Bezeichnung','text'],['type','Artikeltyp','select'],['category','Kategorie','text'],['brand','Hersteller','text'],['unit','Einheit','text'],['price','Materialpreis je Einheit (CHF)','number'],['minutes','Einbau- und Anschlusszeit (Min.)','number'],['rate','Stundensatz (CHF, optional)','number']]){const l=document.createElement('label');l.textContent=title;const el=document.createElement(kind==='select'?'select':'input');el.name=key;el.setAttribute('aria-label',title);if(kind==='select')el.innerHTML=['Gerät','Schrank','Baugruppe',SBR,AUFBAU,'Material','Dienstleistung','Andere'].map(t=>`<option>${t}</option>`).join('');else{el.type=kind;if(kind==='number'){el.min='0';el.step='any';}}el.value=kind==='select'&&!['Gerät','Schrank','Baugruppe',SBR,AUFBAU,'Material','Dienstleistung','Andere'].includes(editingArticle[key])?'Andere':editingArticle[key]??'';if(['article','name','price'].includes(key))el.required=true;l.append(el);root.append(l);}
 const componentRoot=document.createElement('section');componentRoot.className='wide';root.append(componentRoot);readProfiles=profileEditor(componentRoot,editingArticle.profiles,catalog);
 const type=root.querySelector('[name="type"]'),price=root.querySelector('[name="price"]'),unit=root.querySelector('[name="unit"]');
 function toggleSbr(){const active=isSbr({type:type.value});componentRoot.hidden=!active;price.required=!active;price.disabled=active;price.parentElement.hidden=active;unit.disabled=active;if(active)unit.value='Stk.';}
 type.onchange=toggleSbr;toggleSbr();
 panels.open('articleDrawer',source?.source==='own'?'EIGENER ARTIKEL / BEARBEITEN':'EIGENEN ARTIKEL ERSTELLEN');
}
$('articleEditor').onsubmit=async e=>{e.preventDefault();try{const fields=Object.fromEntries(new FormData(e.currentTarget));const next=validateArticle({...editingArticle,...fields,...(isSbr(fields)?{profiles:readProfiles(),price:0,unit:'Stk.'}:{})});if(catalog.some(p=>p.article===next.article&&p.id!==next.id))throw Error('Diese Artikelnummer ist schon vorhanden. Bitte eine eigene eindeutige Nummer wählen.');const updated=ownCatalog.filter(p=>p.id!==next.id).concat(next);await write('ownCatalog',updated);ownCatalog=updated;catalogReady();if(detailArticle?.id===next.id){detailArticle=next;renderProduct();}panels.close('articleDrawer');notice('Eigener Artikel gespeichert. Bestehende Offertpositionen bleiben unverändert.');}catch(err){$('articleError').textContent=err.message;}};

for(const id of ['brandFilter','typeFilter'])$(id).onchange=()=>{limit=30;products();};

$('productQuantity').oninput=updateProductCalculation;
$('editProductDetail').onclick=()=>editArticle(detailArticle);
$('addProductDetail').onclick=()=>{const qty=number($('productQuantity').value);if(!detailArticle||!panels.isOpen('partDrawer')||qty===null||!Number.isFinite(qty)||qty<=0){$('detailError').textContent='Bitte eine Menge grösser als 0 eingeben.';return;}try{const snapshot=selectedSnapshot();line({...snapshot,qty},doc);if(replacingPosition){if(replacingPosition.part!==currentPart())throw Error('Bitte die ursprüngliche Anlage öffnen.');replaceItem(currentPart().items,replacingPosition.id,snapshot,doc);}else if(editingPosition)Object.assign(editingPosition,snapshot,{qty});else currentPart().items.push({...snapshot,id:uid(),qty});}catch(e){$('detailError').textContent=e.message;return;}const replaced=!!replacingPosition;replacingPosition=null;save();drawSelection();panels.close(replaced?'catalogDrawer':'productDrawer');notice(replaced?'Produkt ersetzt. Menge und Anlagenzuordnung wurden beibehalten.':editingPosition?'Konfiguration und Preis aktualisiert.':qty+' × '+detailArticle.name+' hinzugefügt zu '+currentPart().name+'.');};

async function outputDocument(action){
 if(pdfBusy)return;
 const snapshot=structuredClone(doc),mode=$('textMode').value;
 pdfBusy=true;$('draftDocument').disabled=$('editDraft').disabled=$('downloadPdf').disabled=true;
 notice('PDF wird erstellt …');
 try{
  if(offers.pending)await offers.whenSaved().catch(error=>{if(action!=='pdf')throw error;});
  if(doc.id!==snapshot.id||!$('offerDrawer').open)return;
  notice(await documentAction(snapshot,mode,action));
 }catch(e){notice(e.message,true);}
 finally{pdfBusy=false;calculate(false);}
}
$('downloadPdf').onclick=()=>outputDocument('pdf');
$('draftDocument').onclick=()=>outputDocument('draft');
$('editDraft').onclick=()=>outputDocument('edit');

mountMaterialActions({getDoc:()=>doc,changed:async()=>{draw();return save();},addItem:async item=>{currentPart().items.push(item);drawSelection();return save();}});
refreshStock().then(()=>{if(catalogLoaded)products();});
$('editOfferTexts').onclick=()=>editOfferTexts(doc,$('textMode').value,()=>{draw();save();notice('Angebotstexte gespeichert und für alle Exporte übernommen.');});


function updateStartupControls(){
 $('new').disabled=!offers.ready||!can('offers',true);
 $('restore').disabled=!offers.ready||!can('offers',true);
 $('manageArticles').disabled=!offers.ready||!catalogLoaded;
 $('openProducts').disabled=!catalogLoaded;
}
async function loadOffers(){
 updateStartupControls();$('offerList').setAttribute('aria-busy','true');
 $('offerList').innerHTML='<p role="status" class="hint">Offerten werden geladen …</p>';
 try{
  await projects.load();
  await offers.load();
  choose(offers.documents[0]||offer());renderOffers();updateStartupControls();
  const target=new URLSearchParams(location.search).get('id');
  if(target){
   const linked=offers.documents.find(d=>d.id===target);
   if(linked){choose(linked);panels.tab('offerData');rememberDocument('offers',doc.id);panels.open('offerDrawer','OFFERTEN / '+(doc.number||'ENTWURF'));}else notice('Diese Offerte ist nicht mehr verfügbar.');
   history.replaceState(null,'',location.pathname);
  }
 }catch(error){
  $('offerList').innerHTML='<div class="empty"><h3>Offerten konnten nicht geladen werden</h3><p role="alert">'+esc(error.message)+'</p><p>Bestehende Offerten bleiben erhalten. Bitte erneut laden, bevor du eine neue Offerte erstellst.</p><button type="button" id="retryOffers">Erneut laden</button></div>';
  $('retryOffers').onclick=loadOffers;
 }finally{$('offerList').setAttribute('aria-busy','false');}
}
async function loadArticles(){
 if(catalogLoading||catalogLoaded)return;
 catalogLoading=true;$('catalogState').hidden=false;
 $('catalogStateText').textContent='Artikelstamm wird geladen. Gespeicherte Offerten können bereits geöffnet und bearbeitet werden.';
 $('retryCatalog').hidden=true;
 try{
  const [imported,own]=await Promise.all([read('catalog'),read('ownCatalog')]);
  if(imported!==undefined&&!Array.isArray(imported)||own!==undefined&&!Array.isArray(own))throw Error('Die Artikeldaten konnten nicht vollständig gelesen werden.');
  importedCatalog=imported||[];ownCatalog=own||[];catalogLoaded=true;
  catalogReady();$('catalogState').hidden=true;renderOffers();
  if(serverMode)watchVSAS({api,drawer:$('catalogDrawer'),summary:$('vsasLive'),onChange:items=>{
   liveCatalog=items;catalogReady();
  }});
 }catch(error){
  $('catalogStateText').textContent='Artikelstamm nicht geladen: '+error.message+' Deine Offerten bleiben verfügbar. Artikelimport und Artikelbearbeitung sind bis zum erfolgreichen Laden gesperrt.';
  $('retryCatalog').hidden=false;
 }finally{catalogLoading=false;updateStartupControls();}
}
async function loadOrderLinks(){
 if(!serverMode||!can('orders'))return;
 try{linkedOrders=await api('/company/orders',{timeoutMs:15000});if(doc){drawOrderAction();updateStockPreview(doc,linkedOrders.find(r=>r.value.sourceOfferId===doc.id)?.value);}}
 catch(error){notice('Auftragsverknüpfungen konnten nicht geladen werden: '+error.message,true);}
}
$('retryCatalog').onclick=loadArticles;
// Bind all handlers first, then start independent reads. No later response may
// replace the selected/new offer or reset the editable collection.
loadOffers();loadArticles();loadOrderLinks();

const listAvailable=()=>offers.ready&&!newBusy&&!orderBusy&&!offers.pending&&!offers.failed&&!$('offerDrawer').open;
async function refreshSharedOffers(){
 if(!await offers.refresh(listAvailable))return false;
 await Promise.all([projects.load(),loadOrderLinks()]);
 if(!listAvailable())return false;
 renderOffers();return true;
}
mountRecycle($('new'),'offers',refreshSharedOffers);
watchList('offers',listAvailable,refreshSharedOffers);
watchList('orders',()=>can('orders')&&listAvailable(),loadOrderLinks);
