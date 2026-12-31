import {downloadServer,downloadServerUpdate,projectDirectory} from './server-setup.mjs';
import {installConnector,connectorStatus,serverDialog} from './connector-ui.mjs';
import {api} from './client.mjs';
import {defaults,folderLabels,scopeKeys,baseKeys,editableTemplate,editDirectory,parentOf,sample,folderPlan,validateTemplate} from './filing-model.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const providers={sharepoint:'SharePoint',microsoft:'OneDrive',google:'Google Drive',local:'Firmenserver'};
const names={...folderLabels,offerBase:'Offerten',orderBase:'Aufträge',reportBase:'Rapporte ohne Auftrag',cancelledBase:'Stornierte Offerten',plant:'Anlagenordner'};
const post=(action,fields)=>api('/company/filing',{method:'POST',body:{action,...fields}});
const treeIcon='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20"/></svg>';
function sortPaths(a,b){
 const right=b.split('/');
 for(const [i,part] of a.split('/').entries()){
  if(right[i]===undefined)return 1;
  if(part!==right[i])return part.localeCompare(right[i],'de-CH',{numeric:true})||(part<right[i]?-1:1);
 }
 return 0;
}
function tree(plan){
 const root=new Map();
 for(const f of plan.folders){
  let level=root;
  for(const name of [plan.base,f.path].filter(Boolean).join('/').split('/')){
   if(!level.has(name))level.set(name,new Map());
   level=level.get(name);
  }
 }
 const branch=level=>`<ul>${[...level].sort(([a],[b])=>sortPaths(a,b)).map(([k,sub])=>`<li><div>${treeIcon}<span translate="no">${esc(k)}</span></div>${sub.size?branch(sub):''}</li>`).join('')}</ul>`;
 return branch(root);
}
export async function mountFiling(el){
 const $=sel=>el.querySelector(sel);
 const state=location.hash.slice(1);
 if(state)history.replaceState(null,'',location.pathname+location.search);
 el.innerHTML=`<section class="card filing-connection"><div data-connection></div><div data-message role="status"></div></section>
 <div class="filing-grid"><section class="card" data-editor inert>
 <div class="filing-edit-head"><h2>Ordnervorlage</h2><div class="filing-tabs"><button type="button" data-scope="project">Projekt</button><button type="button" data-scope="plant">Je Anlage</button></div></div>
 <p>Lege Ordner für neue Projekte an. Bestehende Projekte behalten ihre Ordner.</p>
 <div class="filing-columns"><div><h3>Ordner erstellen</h3><div data-directories></div><form data-name-form></form>
 <button type="button" data-edit="flat" hidden>Ohne Unterordner</button>
 <small>SchaltBase erstellt diese Ordner automatisch im Firmenspeicher.</small></div>
 <div><h3>Dokumente zuweisen</h3><div data-assignments></div><small>Wähle einen Zielordner oder ziehe die Dokumentart auf einen Ordner.</small></div></div>
 <details><summary>Ordnernamen und Nummerierung</summary><div data-fields></div></details>
 <div class="filing-save"><button type="button" class="primary" data-op="save">Vorlage speichern</button><button type="button" data-op="reset">Standard einsetzen</button><div role="status" data-saved></div></div></section>
 <section class="card filing-preview"><div class="filing-row"><h2>Vorschau</h2><select aria-label="Vorschau" data-preview><option value="order">Auftrag</option><option value="offer">Offerte</option><option value="cancelled">Archiv</option><option value="report">Regierapport</option></select></div>
 <div class="filing-tree" data-tree></div><small>Bei der Auftragserstellung zieht der Offertordner mit allen Dateien um. SchaltBase legt den aktuellen PDF-Entwurf automatisch ab.</small></section></div>`;
 let template,baseline,scope='project';
 let settings,provider='sharepoint',picker,busy=false,pair,pollTimer;
 const probeOK='Verbindung und Schreibzugriff erfolgreich geprüft.';
 let showingProbeOK=false;
 const message=(err='',section='message')=>{
  if(section==='message')showingProbeOK=err===probeOK;
  const box=$('[data-'+section+']');box.textContent=err?.message||err;box.className=err?.message?'filing-error':'filing-note';
 };
 const connection=$('[data-connection]');
 function monitor(){
  clearTimeout(pollTimer);
  if(!pair&&!settings.device)return;
  pollTimer=setTimeout(async()=>{
   if(!connection.isConnected)return;
   if(busy||document.hidden)return monitor();
   const before=settings,code=pair;
   try{
    const next=await api('/company/filing?background=1',{method:'POST',body:{action:'settings'},timeoutMs:12000});
    if(!connection.isConnected||busy||before!==settings||code!==pair)return;
    const paired=pair&&next.device&&!!pair.server===next.serverDevice&&next.version===before.version+1;
    if(next.version!==before.version&&!paired){
     pair=null;message(Error('Die Einstellungen wurden geändert. Bitte neu laden.'));
     connection.replaceChildren();return;
    }
    if(pair&&next.version===before.version&&next.pairExpires!==pair.expires){
     const expired=Date.now()>=pair.expires;
     pair=null;showConnection();message(expired?'Kopplungscode abgelaufen. Bitte einen neuen Code erstellen.':'Der Code ist nicht mehr gültig. Bitte einen neuen Code erstellen.');return;
    }
    if(next.device&&JSON.stringify(next)!==JSON.stringify(before)){
     if(paired){message('Connector gekoppelt.');pair=null;}
     settings=next;showConnection();
    }
   }catch(e){
    if(!connection.isConnected||before!==settings)return;
    if(e.status===401||e.status===403){pair=null;connection.replaceChildren();return;}
    if(settings.device&&!settings.statusUnknown){settings={...settings,statusUnknown:true};showConnection();}
   }finally{if(connection.isConnected&&connection.firstChild)monitor();}
  },pair?3000:10000);
 }
 function showConnection(){
  monitor();
  if(showingProbeOK&&(!settings.online||settings.statusUnknown||settings.device?.fault))message();
  if(settings.device){
   const op=connection.contains(document.activeElement)?document.activeElement.dataset.op:null;
   connection.innerHTML=connectorStatus(settings,pair);
   if(op)connection.querySelector('[data-op="'+op+'"]')?.focus({preventScroll:true});
   return;
  }
  const {path,online,waiting,failed}=settings;
  const setup=`<div class="filing-row"><label>Speicher wählen<select data-provider>${Object.entries(providers).map(([k,v])=>`<option value="${k}" ${k===provider?'selected':''}>${v}</option>`).join('')}</select></label>
  ${provider==='sharepoint'?'<label>SharePoint-Website<input type="url" placeholder="https://firma.sharepoint.com/sites/Projekte" data-site></label>':''}
  ${provider==='local'?'':'<button type="button" class="primary" data-op="begin" '+(!settings.available[provider]?'disabled':'')+'>Anmelden & Ordner wählen</button>'}</div>
  ${provider==='local'?installConnector(settings,pair):!settings.available[provider]?'<p class="filing-note">Die Cloud-Anmeldung für diesen Anbieter muss zuerst durch den SchaltBase-Betreiber eingerichtet werden.</p>':'<p>Die Anmeldung kann Zugriff auf weitere Dateien gewähren. Verwende ein eigenes Konto, das nur den vorgesehenen Projektbereich bearbeiten darf.</p>'}`;
  const agent=`<details ${settings.key||!online?'open':''}><summary>Ordnerdienst einrichten</summary>
   <p>Installiere Node.js 24 auf dem Firmenrechner. Lege einen eigenen Ordner an und richte den Dienst mit den folgenden Umgebungsvariablen ein.</p>
   <p><code>SCHALTBASE_ORDNER</code> · Vollständiger Ordnerpfad<br><code>SCHALTBASE_SCHLUESSEL</code> · Geheimer Dienstschlüssel</p>
   ${settings.key?`<label>Einmaliger Dienstschlüssel<input data-key type="password" readonly autocomplete="off" value="${esc(settings.key)}"></label><button type="button" data-op="copy">Schlüssel kopieren</button><small>Jetzt sicher hinterlegen. Beim Verlassen dieser Seite wird der Schlüssel ausgeblendet.</small>`:''}
   <p><button type="button" data-op="script">Ordnerdienst herunterladen</button></p><code>node schaltbase-ordnerdienst.mjs</code></details>`;
  const active=`<div class="filing-row">
   <span>${waiting} ausstehend · ${failed} Fehler</span>
   <button type="button" data-op="settings">Aktualisieren</button>${failed?'<button type="button" data-op="retry">Erneut versuchen</button>':''}
   <button type="button" data-op="disconnect">Verbindung trennen</button></div>${settings.provider==='local'?agent:''}`;
  $('[data-connection]').innerHTML=`<details ${picker||!settings.provider||settings.key||failed||settings.provider==='local'&&!online?'open':''}><summary>Speicherort ${settings.provider?`<span translate="no">${esc(path)}</span><span class="filing-badge">${settings.provider==='local'?(online?'Ordnerdienst verbunden':'Warte auf Ordnerdienst'):'Ordner ausgewählt'}</span>`:''}</summary>${picker?
    `<strong translate="no">${esc(picker.path)}</strong><div class="filing-picker">${picker.names.map((x,i)=>`<button type="button" data-op="open" data-index="${i}" translate="no">${treeIcon} ${esc(x)}</button>`).join('')||'Keine Unterordner'}</div>
    <div class="filing-row">${picker.back?'<button type="button" data-op="up">Zurück</button>':''}<button type="button" data-op="cancel">Abbrechen</button>${picker.canBind?'<button type="button" class="primary" data-op="bind">Diesen Ordner verwenden</button>':''}</div>`:settings.provider?active:setup}
    <small>Verwende einen eigenen Ordner für diesen Betrieb. Mitarbeitende greifen mit ihren Werkzeugrechten über die Firmenverbindung darauf zu. Externe Dateien bleiben beim Trennen erhalten.</small></details>`;
  if($('[data-provider]'))$('[data-provider]').onchange=async e=>{
   const next=e.target.value;
   if(busy){e.target.value=provider;return;}
   if(pair){
    busy=true;
    try{settings=await post('cancelPair',{expires:pair.expires});pair=null;}
    catch(err){message(err);e.target.value=provider;return;}
    finally{busy=false;}
   }
   message();provider=next;showConnection();
  };
 }
 const dirty=()=>JSON.stringify(template)!==baseline;
 function preview(){
  if(!template)return;
  const stage=$('[data-preview]').value;
  const save=$('[data-op=save]');
  try{
   const data=validateTemplate(template);
   const number={offer:'OF-0100-100000',cancelled:'OF-0100-100000',report:'RR-0012'}[stage]||sample.number;
   $('[data-tree]').innerHTML=tree(folderPlan(data,stage,{...sample,number}));
   save.disabled=busy;
  }catch(e){$('[data-tree]').innerHTML='<p class="filing-error">'+esc(e.message)+'</p>';save.disabled=true;}
 }
 const scopeName=()=>scope==='project'?'Projektordner':'Anlagenordner';
 const directoryList=()=>['',...template.dirs[scope]].sort(sortPaths);
 const options=selected=>directoryList().map(path=>`<option value="${esc(path)}" ${path===selected?'selected':''} ${path?'translate="no"':''}>${path?esc(path):scopeName()}</option>`).join('');
 const iconButton=(op,label,icon)=>`<button type="button" data-edit="${op}" aria-label="${label}" title="${label}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg></button>`;
 function directoryRows(){
  $('[data-edit=flat]').hidden=!template.dirs[scope].length;
  $('[data-directories]').innerHTML=directoryList().map(path=>{
   const name=path.split('/').at(-1),count=scopeKeys[scope].filter(k=>template[k]===path).length;
   return `<div class="filing-dir" data-dir="${esc(path)}" style="--depth:${Math.min(path.split('/').length,4)}">
    ${treeIcon}<strong ${path?'translate="no"':''}>${path?esc(name):scopeName()}</strong><span class="filing-count" title="Zugewiesene Dokumentarten">${count}</span>
    ${path?`<div class="filing-actions">${iconButton('child','Unterordner hinzufügen','M5 12h14M12 5v14')}${iconButton('rename','Ordner bearbeiten','m15 5 4 4M4 20l4-1L21 6l-3-3L5 16z')}${iconButton('remove','Ordner entfernen','M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7')}</div>`:''}</div>`;
  }).join('');
 }
 let finishName;
 function folderForm(path,parent=''){
  const form=$('[data-name-form]');
  const rename=path!==undefined;
  form.innerHTML=`${rename||parent?`<label>Übergeordneter Ordner<select data-parent>${options(parent)}</select></label>`:''}
   <div class="filing-new"><input aria-label="Ordnername" data-name placeholder="Neuer Ordner" maxlength="150" required autocomplete="off" value="${esc(path?.split('/').at(-1))}"><button type="submit">${rename?'Übernehmen':'Hinzufügen'}</button></div>
   ${rename||parent?'<button type="button" data-edit="cancel">Abbrechen</button>':''}<div role="alert" data-invalid class="filing-error"></div>`;
  if(rename)for(const option of [...$('[data-parent]').options])if(option.value===path||option.value.startsWith(path+'/'))option.remove();
  form.onsubmit=e=>{e.preventDefault();finishName(true);};
  finishName=(required=false)=>{
   const name=$('[data-name]').value.trim(),destination=$('[data-parent]')?.value||'';
   if(!required&&!rename&&!name)return true;
   try{
    template=editDirectory(template,scope,{path,parent:destination,name});
    renderScope();changed();
    if(required)$('[data-name]').focus();
    return true;
   }catch(e){$('[data-invalid]').textContent=e.message;$('[data-name]').focus();return false;}
  };
  if(rename||parent)$('[data-name]').select();
 }
 function renderScope(){
  for(const button of el.querySelectorAll('[data-scope]'))button.setAttribute('aria-pressed',button.dataset.scope===scope);
  directoryRows();folderForm();
  $('[data-assignments]').innerHTML=scopeKeys[scope].map(k=>`<label draggable="true" data-drag="${k}"><span>${folderLabels[k]}</span><select data-assign="${k}">${options(template[k])}</select></label>`).join('');
 }
 function forms(t){
  template=editableTemplate(t);
  $('[data-fields]').innerHTML=`<p>Platzhalter für Projektordner<br><code>{jahr} · {nummer} · {projekt} · {kunde}</code></p>${baseKeys.map(k=>`${k==='plant'?'<p>Platzhalter für den Anlagenordner<br><code>{typ} · {anlage} · {index}</code></p>':''}<label>${names[k]}<input data-folder="${k}" type="text" maxlength="150" spellcheck="false" value="${esc(template[k])}"></label>`).join('')}`;
  renderScope();preview();
 }
 function changed(){
  message(dirty()?'Ungespeicherte Änderungen':'','saved');preview();
 }
 function assign(k,path){
  template[k]=path;
  $('[data-assign="'+k+'"]').value=path;
  directoryRows();changed();
 }
 $('[data-preview]').onchange=preview;
 $('[data-fields]').oninput=e=>{template[e.target.dataset.folder]=e.target.value;changed();};
 $('[data-assignments]').onchange=e=>assign(e.target.dataset.assign,e.target.value);
 const folders=$('[data-directories]');
 let dragging;
 $('[data-assignments]').ondragstart=e=>{
  dragging=e.target.closest('[data-drag]')?.dataset.drag;
  if(dragging){e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',folderLabels[dragging]);}
 };
 $('[data-assignments]').ondragend=()=>{dragging=null;folders.querySelector('.over')?.classList.remove('over');};
 folders.ondragover=e=>{
  const row=e.target.closest('[data-dir]');
  if(!dragging||!row)return;
  e.preventDefault();row.classList.add('over');
 };
 folders.ondragleave=e=>e.target.closest('[data-dir]')?.classList.remove('over');
 folders.ondrop=e=>{
  const row=e.target.closest('[data-dir]');
  if(!dragging||!row)return;
  e.preventDefault();assign(dragging,row.dataset.dir);
 };
 $('[data-editor]').onclick=e=>{
  const tab=e.target.closest('[data-scope]');
  if(tab&&tab.dataset.scope!==scope){
   if(!finishName())return;
   scope=tab.dataset.scope;renderScope();
   if(scope==='plant'){$('[data-preview]').value='order';preview();}
   return;
  }
  const action=e.target.closest('[data-edit]')?.dataset.edit;
  if(!action)return;
  const path=e.target.closest('[data-dir]')?.dataset.dir;
  if(action==='flat'){
   if(!confirmMessage('Alle Unterordner in diesem Bereich der Vorlage entfernen? Bereits abgelegte Dateien bleiben erhalten.'))return;
   template.dirs[scope]=[];
   for(const k of scopeKeys[scope])template[k]='';
   renderScope();changed();
  }else if(action==='remove'){
   if(!confirmMessage('Ordner samt Unterordnern aus der Vorlage entfernen? Zugewiesene Dokumente wechseln in den übergeordneten Ordner. Bereits abgelegte Dateien bleiben erhalten.'))return;
   template=editDirectory(template,scope,{path,remove:true});renderScope();changed();
  }else if(action==='rename')folderForm(path,parentOf(path));
  else if(action==='child')folderForm(undefined,path);
  else folderForm();
 };

 function openServer(){
  const modal=document.createElement('dialog');
  modal.className='filing-dialog nas-dialog';
  modal.setAttribute('aria-labelledby','serverTitle');
  modal.innerHTML=serverDialog(!!settings.device);
  el.append(modal);
  modal.onclose=()=>modal.remove();
  modal.querySelector('[data-op="closeServer"]').onclick=e=>{e.stopPropagation();if(!busy)modal.close();};
  modal.oncancel=e=>{if(busy)e.preventDefault();};
  modal.querySelector('form').onsubmit=async e=>{
   e.preventDefault();
   if(busy)return;
   const submit=modal.querySelector('[type="submit"]'),error=modal.querySelector('[data-server-error]');
   busy=true;submit.disabled=true;error.textContent='';
   try{
    const dir=projectDirectory(modal.querySelector('[data-project-dir]').value);
    if(dirty())throw Error('Bitte zuerst die Ordnervorlage speichern.');
    const pack=await post('serverSetup',{version:settings.version});
    try{await downloadServer(dir,location.origin,pack);}
    catch(e){await post('cancelPair',{expires:pack.expires});throw e;}
    pair={server:true,expires:pack.expires};
    modal.close();showConnection();
   }catch(e){error.textContent=e.message;}
   finally{busy=false;submit.disabled=false;}
  };
  modal.showModal();
 }
 el.onclick=async e=>{
  const btn=e.target.closest('[data-op]');if(!btn||busy||!settings)return;
  // Keep the native file download independent of pairing. A second download
  // must not invalidate the code already entered on the Windows machine.
  const download=btn.dataset.op==='download';
  if(download&&(pair&&pair.expires>Date.now()||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.defaultPrevented))return;
  const action=download?'pair':btn.dataset.op;
  if((action==='save'||action==='begin'||action==='pair'||action==='openServer')&&!finishName())return;
  busy=true;btn.disabled=true;message();
  try{
   const version=settings.version;
   if(action==='openServer'){openServer();return;}
   if(action==='serverUpdate'){
    await downloadServerUpdate(await post('serverUpdate',{version}));
    message('Die Anleitung im ZIP erklärt die Ordnerprüfung nach einem Neustart. Den Ordner «privat» unverändert lassen.');
    return;
   }
   if(action==='pair'){
    if(dirty())throw Error('Bitte zuerst die Ordnervorlage speichern.');
    pair=await post('pair',{version});showConnection();return;
   }
   if(action==='copyPair'){
    try{await navigator.clipboard.writeText(pair.code);message('Code kopiert.');}
    catch{window.getSelection()?.selectAllChildren($('[data-pair-code]'));message('Bitte den markierten Code kopieren.');}
    return;
   }
   if(action==='reset'){forms(defaults());changed();return;}
   if(action==='save'){
    $('[data-editor]').inert=true;
    settings={...await post('save',{version,template:validateTemplate(template)}),key:settings.key};
    forms(settings.template);baseline=JSON.stringify(template);pair=null;showConnection();
    message('Ordnervorlage gespeichert.','saved');return;
   }
   if(action==='copy'){
    try{await navigator.clipboard.writeText(settings.key);message('Schlüssel kopiert.');}
    catch{$('[data-key]').type='text';$('[data-key]').select();}
    return;
   }
   if(action==='script'){
    const {script}=await post('script');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));a.download='schaltbase-ordnerdienst.mjs';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);return;
   }
   if(action==='begin'){
    if(dirty())throw Error('Bitte zuerst die Ordnervorlage speichern.');
    const {url}=await post(action,{provider,site:$('[data-site]')?.value});location.assign(url);return;
   }
   if(action==='probe')message('Verbindung und Ordner werden geprüft …');
   if(action==='disconnect'&&!confirmMessage('Verbindung trennen? Offene Übertragungen werden gestoppt. Externe Dateien bleiben erhalten.'))return;
   if(action==='cancel')picker=null;
   else if(['up','open'].includes(action))picker=await post(action,{state:picker.state,index:Number(btn.dataset.index)});
   else{
    const next=await post(action,{state:picker?.state,version,expires:pair?.expires});
    if(action==='probe')message(probeOK);
    if(['disconnect','cancelPair','local'].includes(action))pair=null;
    if(action==='settings'&&next.version!==settings.version)throw Error('Die Einstellungen wurden geändert. Bitte neu laden.');
    if(['settings','retry'].includes(action))next.key=settings.key;
    settings=next;picker=null;
   }
   showConnection();
  }catch(e){
   if(action==='probe'){
    try{
     const current=await post('settings');
     if(current.version===settings.version){
      settings=current;showConnection();
      if(settings.device?.fault||!settings.online){message();return;}
     }
    }catch{}
   }
   message(e,action==='save'?'saved':'message');
  }
  finally{busy=false;btn.disabled=false;if(action==='save')$('[data-editor]').inert=false;preview();}
 };
 try{
  settings=await post('settings');
  if(settings.serverPending){
   provider='local';pair={server:true,expires:settings.pairExpires};
  }
  forms(settings.template);baseline=JSON.stringify(template);$('[data-editor]').inert=false;showConnection();
  if(/^[\w-]{43}$/.test(state)){picker=await post('finish',{state});showConnection();}
 }catch(e){message(e);}
}
