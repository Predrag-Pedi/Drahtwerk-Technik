'use strict';
const $=id=>document.getElementById(id);
const content=$('content'), message=$('message'), picker=$('picker');
const paths={
  arrow:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7-7-7 7 7 7',
  link:'M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
  folder:'M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2Zm0 4h20',
  server:'M3 3h18v7H3zM3 14h18v7H3zM7 6.5h1m-1 11h1M16 6.5h1m-1 11h1',
  check:'M5 12l5 5L20 6',shield:'M12 2l9 4v6q-1 7-9 10-8-3-9-10V6zM8 12l3 3 5-6',
  test:'M21 12a9 9 0 1 1-4-7l3 3m0-6v6h-6M8 12l3 3 5-5'
};
const icon=(name,size=19)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const feature=(symbol,name,description)=>`<div class="feature"><span class="symbol">${icon(symbol,23)}</span><div><strong>${name}</strong><small>${description}</small></div></div>`;
const button=(act,name,cls='')=>`<button data-act="${act}" class="${cls}">${name}</button>`;
const forward=(act,name)=>`<footer>${button('back',icon('back',16)+'Zurück','text')}${button(act,name+icon('arrow',17),'primary')}</footer>`;
const rows=items=>`<dl>${items.map(([key,val])=>`<div><dt>${key}</dt><dd>${esc(val)}</dd></div>`).join('')}</dl>`;
const steps=n=>`<div class="steps">${['Firma','Ordner','Installation'].map((label,i)=>`<span class="${i+1===n?'active':i<n?'done':''}"><b>${i+1<n?icon('check',16):i+1}</b>${label}</span>`).join('<i></i>')}</div>`;
const demoPaths=[['Projekte','Lokaler Datenträger (D:)',String.raw`D:\Projekte\SchaltBase`],['NAS','Netzwerk · NAS01',String.raw`\\NAS01\Projekte\SchaltBase`],['Daten','Lokaler Datenträger (C:)',String.raw`C:\Firmendaten\SchaltBase`]];
$('choices').innerHTML=demoPaths.map(([key,title,path],i)=>`<label><input type="radio" name="folder" value="${key}" ${i===0?'checked':''}>${icon('folder',24)}<span>${title}<small>${path}</small></span></label>`).join('');
let state,step=0,busy=false;
const token=location.hash.slice(1)||sessionStorage.getItem('setup');
if(location.hash){sessionStorage.setItem('setup',token);history.replaceState(null,'','/');}
function note(text='',kind=''){
  message.className=kind;
  message.textContent=text;
}
function render(){
 const s=state;
 $('preview').hidden=!s.demo;
 $('version').textContent='Version '+s.version;
 let html='';
 if(s.installed){
  const {device={},online,waiting,failed}=s.status||{};
  const good=online&&!device.fault;
  document.title='SchaltBase Connector · Status';
  html=`<div class="badge ${good?'':'warn'}">${good?'Verbunden':device.fault?'Ordner prüfen':device.seen?'Offline':'Verbindung wird aufgebaut'}</div>
  <h1>SchaltBase Connector</h1>
  <p>${good?'Der Dienst läuft im Hintergrund. Du kannst dieses Fenster schliessen.':device.fault?'Prüfe die Freigabe und die Schreibrechte des Dienstkontos.':'Prüfe den Windows-Dienst und die Internetverbindung.'}</p>
  ${rows([['Firma',s.company],['Computer',s.host],['Projektordner',s.path],['Letzte Übertragung',device.transfer?new Date(device.transfer).toLocaleString('de-CH'):'Noch keine'],['Ausstehend',waiting==null?'–':Math.max(0,waiting-failed)],['Übertragungsfehler',failed??'–']])}
  <small>Windows-Start ${s.automatic?'automatisch':'manuell'} · Automatische Updates ${s.updates?'aktiv':'aus'}</small>
  <footer>${button('uninstall','Deinstallieren','text')}${button('test',icon('test')+'Verbindung testen','primary')}</footer>`;
 }else if(step===0){
  html=`<div class="subtitle">Einrichtung für Windows</div>
   <h1>SchaltBase Connector installieren</h1>
   <p>Verbinde den Firmenserver mit SchaltBase. Offerten, Aufträge und Rapporte landen direkt im gewählten Projektordner.</p>
   ${feature('link','Firma koppeln','Einmalcode aus dem Firmenportal eingeben.')}
   ${feature('folder','Projektordner auswählen','Einen leeren Ordner auf dem Server oder im Netzwerk wählen.')}
   ${feature('server','Windows-Dienst einrichten','Mit Administratorrechten auf einem dauerhaft eingeschalteten Rechner installieren.')}
   <footer>${button('start','Einrichtung starten'+icon('arrow'),'primary start')}</footer>`;
 }else if(step===1){
  html=steps(step)+`<h1>Firma verbinden</h1><p>Kopiere den Code, der beim Download im Firmenportal erscheint. Du kannst unter <strong>Projektablage → Firmenserver</strong> jederzeit einen neuen Code erstellen.</p>
  <label for="code">Kopplungscode</label>
  <input id="code" type="text" spellcheck="false" autocomplete="off" maxlength="32" placeholder="XXXX-XXXX-XXXX-XXXX">
  <small>Der Code ist 10 Minuten gültig und kann einmal verwendet werden.</small>
  <div class="notice">${icon('shield',22)}Du kannst die Firma und den Ordner vor dem Verbinden nochmals prüfen.</div>${forward('inspect','Code prüfen')}`;
 }else if(step===2){
  html=steps(step)+`<h1>Projektordner auswählen</h1>
  <p>Wähle einen eigenen, leeren Ordner für die Ablage. SchaltBase erstellt darin die Ordner aus deiner Firmenvorlage.</p>
  <div class="company">${icon('check')}${esc(s.company)}</div>
  <div class="folder">${icon('folder',23)}<span>${esc(s.path)||'Kein Ordner gewählt'}</span>${button('browse',s.path?'Ändern':'Ordner auswählen')}</div>
  ${s.path?'<small>Schreib- und Lesetest mit dem Setup-Konto erfolgreich.</small>':''}
  <small>Bei Netzwerkfreigaben den vollständigen Netzwerkpfad verwenden. Das Computerkonto benötigt Änderungsrechte auf der Freigabe und im Ordner.</small>
  ${forward('review','Weiter')}`;
 }else{
  html=steps(step)+`<h1>Installation prüfen</h1><p>Der Windows-Dienst erhält Änderungsrechte im Projektordner. Die Verbindung zu SchaltBase erfolgt ausgehend über HTTPS.</p>
  ${rows([['Firma',s.company],['Computer',s.host],['Projektordner',s.path]])}
  <label class="check"><input type="checkbox" id="automatic" checked>Beim Windows-Start automatisch verbinden</label>
  ${s.canUpdate?'<label class="check"><input type="checkbox" id="updates" checked>Signierte Updates automatisch installieren</label><small>Der Dienst prüft täglich um 03.15 Uhr auf Updates.</small>':'<small>Diese Version wird nicht automatisch aktualisiert.</small>'}
  ${forward('install',s.demo?'Testinstallation starten':'Jetzt installieren')}`;
 }
 if(content.innerHTML!==html){
  const focus=document.activeElement?.dataset?.act;
  content.innerHTML=html;
  if(focus)content.querySelector('[data-act="'+focus+'"]')?.focus({preventScroll:true});
 }
 const review=content.querySelector('[data-act="review"]');
 if(review)review.disabled=!s.path;
 if($('code'))$('code').focus();
}
async function run(action,params={},background=false){
 if(busy)return;
 busy=true;
 if(!background)note(action==='install'?'Installation läuft …':action==='test'?'Verbindung und Ordner werden geprüft …':'');
 if(!background)content.inert=true;
 try{
  const res=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json','X-Setup':token},body:JSON.stringify({action,...params})});
  if(!res.ok)throw Error();
  const prev=state;
  state=await res.json();
  if(action==='uninstall'&&!state.installed)step=0;
  if(state.error){
   if(action==='install'&&!state.company)step=1;
   note(state.error,'error');
  }else if(action==='test')note('Verbindung und Schreibzugriff erfolgreich geprüft.','ok');
  else if(action==='inspect')step=2;
  else if(action==='uninstall')note('Connector entfernt. Bitte auch die Verbindung im Firmenportal trennen.','ok');
  else if(action==='install'||prev?.error||background&&message.className==='error')note();
  if(!background||JSON.stringify(prev)!==JSON.stringify(state))render();
 }catch{
  note('Der Assistent ist nicht erreichbar. Bitte das Setup erneut öffnen.','error');
 }finally{busy=false;content.inert=false;if(step===1)$('code')?.focus();}
}
document.addEventListener('click',event=>{
 const act=event.target.closest('[data-act]')?.dataset.act;
 if(!act||busy)return;
 note();
 if(act==='start'||act==='review'||act==='back'){step+=act==='back'?-1:1;render();return;}
 if(act==='inspect'){run(act,{code:$('code').value.trim()});return;}
 if(act==='browse'){if(state.demo)picker.showModal();else run('browse');return;}
 if(act==='close'||act==='select'){picker.close();if(act==='select')run('browse',{selection:picker.querySelector(':checked').value});return;}
 if(act==='install'){run(act,{automatic:$('automatic').checked,updates:!!$('updates')?.checked});return;}
 if(act==='uninstall'&&!confirm('Windows-Dienst entfernen? Deine Dateien bleiben erhalten. Trenne danach die Verbindung im Firmenportal.'))return;
 run(act);
});
document.addEventListener('keydown',event=>{
 if(event.target.id==='code'&&event.key==='Enter')content.querySelector('[data-act="inspect"]').click();
});
run('status');
setInterval(()=>{if(state?.installed&&!document.hidden)run('status',{},true);},6000);
