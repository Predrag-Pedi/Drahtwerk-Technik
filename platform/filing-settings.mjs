import {api} from './client.mjs';
import {defaults,folderLabels,projectKeys,plantKeys,sample,folderPlan,validateTemplate} from './filing-model.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const providers={sharepoint:'SharePoint',microsoft:'OneDrive',google:'Google Drive',local:'Firmenserver'};
const names={...folderLabels,offerBase:'Offerten',orderBase:'Aufträge',reportBase:'Rapporte ohne Auftrag',cancelledBase:'Stornierte Offerten',plant:'Anlagenordner'};
const post=(action,fields)=>api('/company/filing',{method:'POST',body:{action,...fields}});
const treeIcon='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20"/></svg>';
function tree(plan){
 const root=new Map();
 for(const f of plan.folders){
  let level=root;
  for(const name of [plan.base,f.path].filter(Boolean).join('/').split('/')){
   if(!level.has(name))level.set(name,new Map());
   level=level.get(name);
  }
 }
 const branch=level=>`<ul>${[...level].map(([k,sub])=>`<li><div>${treeIcon}<span translate="no">${esc(k)}</span></div>${sub.size?branch(sub):''}</li>`).join('')}</ul>`;
 return branch(root);
}
export async function mountFiling(el){
 const $=sel=>el.querySelector(sel);
 const state=location.hash.slice(1);
 if(state)history.replaceState(null,'',location.pathname+location.search);
 el.innerHTML=`<section class="card"><h2>Speicherort</h2><div data-connection></div><div data-message role="status"></div></section>
 <div class="filing-grid"><section class="card"><h2>Ordnervorlage</h2><p>Die Vorlage gilt für neue Projektordner. Bestehende Projekte behalten ihre Einteilung.</p>
 <div data-fields></div><div role="status" data-saved></div>
 <div class="filing-row"><button type="button" class="primary" data-op="save">Vorlage speichern</button><button type="button" data-op="reset">Standard einsetzen</button></div></section>
 <section class="card filing-preview"><div class="filing-row"><h2>Vorschau</h2><select aria-label="Vorschau" data-preview><option value="order">Auftrag</option><option value="offer">Offerte</option><option value="cancelled">Archiv</option><option value="report">Regierapport</option></select></div>
 <div class="filing-tree" data-tree></div></section></div>`;
 let settings,provider='sharepoint',picker,busy=false;
 const message=(err='',section='message')=>{
  const box=$('[data-'+section+']');box.textContent=err?.message||err;box.className=err?.message?'filing-error':'filing-note';
 };
 function showConnection(){
  const {path,online,waiting,failed}=settings;
  const setup=`<div class="filing-row"><label>Speicher wählen<select data-provider>${Object.entries(providers).map(([k,v])=>`<option value="${k}" ${k===provider?'selected':''}>${v}</option>`).join('')}</select></label>
  ${provider==='sharepoint'?'<label>SharePoint-Website<input type="url" placeholder="https://firma.sharepoint.com/sites/Projekte" data-site></label>':''}
  <button type="button" class="primary" data-op="${provider==='local'?'local':'begin'}" ${provider!=='local'&&!settings.available[provider]?'disabled':''}>${provider==='local'?'Dienstschlüssel erstellen':'Anmelden & Ordner wählen'}</button></div>
  ${provider==='local'?'<p>Der Ordnerdienst läuft auf einem eingeschalteten Firmenrechner oder Server. Er verbindet sich von dort aus mit SchaltBase.</p>':!settings.available[provider]?'<p class="filing-note">Die Cloud-Anmeldung für diesen Anbieter muss zuerst durch den SchaltBase-Betreiber eingerichtet werden.</p>':'<p>Die Anmeldung kann Zugriff auf weitere Dateien gewähren. Verwende ein eigenes Konto, das nur den vorgesehenen Projektbereich bearbeiten darf.</p>'}`;
  const agent=`<details ${settings.key||!online?'open':''}><summary>Ordnerdienst einrichten</summary>
   <p>Installiere Node.js 24 auf dem Firmenrechner. Lege einen eigenen Ordner an und richte den Dienst mit den folgenden Umgebungsvariablen ein.</p>
   <p><code>SCHALTBASE_ORDNER</code> · Vollständiger Ordnerpfad<br><code>SCHALTBASE_SCHLUESSEL</code> · Geheimer Dienstschlüssel</p>
   ${settings.key?`<label>Einmaliger Dienstschlüssel<input data-key type="password" readonly autocomplete="off" value="${esc(settings.key)}"></label><button type="button" data-op="copy">Schlüssel kopieren</button><small>Jetzt sicher hinterlegen. Beim Verlassen dieser Seite wird der Schlüssel ausgeblendet.</small>`:''}
   <p><button type="button" data-op="script">Ordnerdienst herunterladen</button></p><code>node schaltbase-ordnerdienst.mjs</code></details>`;
  const active=`<div class="filing-row"><strong translate="no">${esc(path)}</strong>
   <span class="filing-badge">${settings.provider==='local'?(online?'Ordnerdienst verbunden':'Warte auf Ordnerdienst'):'Ordner ausgewählt'}</span>
   <span>${waiting} ausstehend · ${failed} Fehler</span>
   <button type="button" data-op="settings">Aktualisieren</button>${failed?'<button type="button" data-op="retry">Erneut versuchen</button>':''}
   <button type="button" data-op="disconnect">Verbindung trennen</button></div>${settings.provider==='local'?agent:''}`;
  $('[data-connection]').innerHTML=`<p>SchaltBase legt den neuesten gespeicherten PDF-Entwurf automatisch ab. Bei der Auftragserstellung zieht der Offertordner mit allen Dateien um.</p>${picker?
    `<strong translate="no">${esc(picker.path)}</strong><div class="filing-picker">${picker.names.map((x,i)=>`<button type="button" data-op="open" data-index="${i}" translate="no">${treeIcon} ${esc(x)}</button>`).join('')||'Keine Unterordner'}</div>
    <div class="filing-row">${picker.back?'<button type="button" data-op="up">Zurück</button>':''}<button type="button" data-op="cancel">Abbrechen</button>${picker.canBind?'<button type="button" class="primary" data-op="bind">Diesen Ordner verwenden</button>':''}</div>`:settings.provider?active:setup}
    <small>Verwende einen eigenen Ordner für diesen Betrieb. Mitarbeitende greifen mit ihren Werkzeugrechten über die Firmenverbindung darauf zu. Externe Dateien bleiben beim Trennen erhalten.</small>`;
  if($('[data-provider]'))$('[data-provider]').onchange=e=>{provider=e.target.value;showConnection();};
 }
 const values=()=>Object.fromEntries([...el.querySelectorAll('[data-folder]')].map(input=>[input.dataset.folder,input.value]));
 function preview(){
  const stage=$('[data-preview]').value;
  try{
   const template=validateTemplate(values());
   const number={offer:'OF-0100-100000',cancelled:'OF-0100-100000',report:'RR-0012'}[stage]||sample.number;
   $('[data-tree]').innerHTML=tree(folderPlan(template,stage,{...sample,number}));
   $('[data-op=save]').disabled=false;
  }catch(e){$('[data-tree]').innerHTML='<p class="filing-error">'+esc(e.message)+'</p>';$('[data-op=save]').disabled=true;}
 }
 function forms(t){
  const group=(label,keys,hint='',open=false)=>`<details ${open?'open':''}><summary>${label}</summary>${hint?'<p>'+hint+'</p>':''}
   ${keys.map(k=>`<label>${names[k]}<input data-folder="${k}" type="text" maxlength="150" spellcheck="false" value="${esc(t[k])}"></label>`).join('')}</details>`;
  $('[data-fields]').innerHTML=group('Projektordner',['offerBase','orderBase','cancelledBase','reportBase'],'Mit / erstellst du Unterordner. Platzhalter für Projektordner<br><code>{jahr} · {nummer} · {projekt} · {kunde}</code>',true)+
   group('Dokumente im Projekt',projectKeys)+group('Dokumente je Anlage',['plant',...plantKeys],'Platzhalter für den Anlagenordner<br><code>{typ} · {anlage} · {index}</code>');
  preview();
 }
 $('[data-preview]').onchange=preview;
 $('[data-fields]').oninput=()=>{message('','saved');preview();};
 el.onclick=async e=>{
  const btn=e.target.closest('[data-op]');if(!btn||busy||!settings)return;
  const action=btn.dataset.op;
  busy=true;btn.disabled=true;message();
  try{
   const version=settings.version;
   if(action==='reset'){forms(defaults());return;}
   if(action==='save'){
    settings={...await post('save',{version,template:validateTemplate(values())}),key:settings.key};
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
    if(Object.entries(values()).some(([k,v])=>settings.template[k]!==v))throw Error('Bitte zuerst die Ordnervorlage speichern.');
    const {url}=await post(action,{provider,site:$('[data-site]')?.value});location.assign(url);return;
   }
   if(action==='disconnect'&&!confirmMessage('Verbindung trennen? Offene Übertragungen werden gestoppt. Externe Dateien bleiben erhalten.'))return;
   if(action==='cancel')picker=null;
   else if(['up','open'].includes(action))picker=await post(action,{state:picker.state,index:Number(btn.dataset.index)});
   else{
    const next=await post(action,{state:picker?.state,version});
    if(action==='settings'&&next.version!==settings.version)throw Error('Die Einstellungen wurden geändert. Bitte neu laden.');
    if(['settings','retry'].includes(action))next.key=settings.key;
    settings=next;picker=null;
   }
   showConnection();
  }catch(e){message(e,action==='save'?'saved':'message');}
  finally{busy=false;btn.disabled=false;}
 };
 try{
  settings=await post('settings');forms(settings.template);showConnection();
  if(/^[\w-]{43}$/.test(state)){picker=await post('finish',{state});showConnection();}
 }catch(e){message(e);}
}
