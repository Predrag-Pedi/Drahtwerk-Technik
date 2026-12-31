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
let source='local',editing=false;
const needsUpdate=s=>s.installedVersion && s.installedVersion!==s.version;
const startup=checked=>`<label class="check"><input type="checkbox" id="automatic" ${checked?'checked':''}>Beim Windows-Start automatisch verbinden</label>`;
function credentials(saved=false,defaultChoice='nas'){
 return `<div class="net-fields">
 <label for="auth">Anmeldung am Server</label>
 <select id="auth">
 ${saved?'<option value="keep">Gespeicherte Anmeldung beibehalten</option>':''}
 <option value="nas" ${defaultChoice==='nas'?'selected':''}>Eigener NAS- oder Serverbenutzer</option>
 <option value="windows" ${defaultChoice==='windows'?'selected':''}>Windows-Dienstkonto verwenden</option>
 </select>
 <div id="login" ${defaultChoice==='nas'?'':'hidden'}>
 <div class="pair">
 <label>Benutzername<input id="user" autocomplete="off" spellcheck="false" placeholder="z. B. schaltbase"></label>
 <label>Passwort<input id="password" type="password" autocomplete="new-password"></label>
 </div>
 <small class="privacy">${icon('shield',17)}<span>Windows speichert die Anmeldung verschlüsselt auf diesem Rechner. SchaltBase erhält kein NAS-Passwort.</span></small>
 </div>
 <small id="accountHelp" ${defaultChoice==='windows'?'':'hidden'}>Das Computerkonto braucht Änderungsrechte. Für ein NAS ohne Windows-Domäne wähle einen eigenen Benutzer.</small>
 </div>`;
}
function chooseSource(s){
 const modes=[['local','Lokaler Ordner'],['mapped','Netzlaufwerk'],['server','NAS / Firmenserver']];
 const tabs=`<div class="modes" role="group" aria-label="Speicherort">${modes.map(([key,text])=>`<button data-act="${key}" aria-pressed="${key===source}">${text}</button>`).join('')}</div>`;
 if(source==='local')return tabs+`<div class="folder">${icon('folder',23)}<span>Kein Ordner gewählt</span>${button('browse','Ordner auswählen')}</div>
 <small>Für ein NAS wie Synology wähle «NAS / Firmenserver». Dort kannst du einen eigenen Benutzer angeben.</small>${forward('review','Weiter')}`;
 const mapped=source==='mapped';
 if(mapped&&!s.drives?.length)return tabs+`<p>Kein Netzlaufwerk erkannt. Du kannst den Servernamen oder die IP-Adresse direkt eingeben.</p>${forward('server','NAS / Firmenserver')}`;
 const drive=mapped?`<label>Netzlaufwerk<select id="letter">${s.drives.map(d=>`<option value="${esc(d.letter)}">${esc(d.letter+' · '+d.remote)}</option>`).join('')}</select></label>`:
 `<div class="pair"><label>Server oder IP-Adresse<input id="server" placeholder="NAS01 oder 192.168.1.20" autocomplete="off" spellcheck="false"></label>
 <label>Freigabe<input id="share" placeholder="Projekte" autocomplete="off" spellcheck="false"></label></div>`;
 return tabs+`<div class="net-fields">${drive}
 <div class="subrow"><label>Unterordner<input id="subfolder" placeholder="SchaltBase" autocomplete="off" spellcheck="false"></label>
 ${button('children',icon('folder',17)+'Durchsuchen')}</div>
 <select id="children" aria-label="Unterordner auswählen" hidden></select>
 <small id="resolved"></small></div>
 ${credentials()}${forward('network','Verbindung testen')}`;
}
function statusPage(s){
 const {device={},online,waiting,failed}=s.status||{};
 const good=online&&!device.fault;
 const upgrade=needsUpdate(s);
 document.title='SchaltBase Connector · Status';
 if(editing){
  const defaultChoice=s.hasLogin?'keep':upgrade||device.fault?'nas':'windows';
  return `<div class="subtitle">SchaltBase Connector · ${esc(s.version)}</div>
   <h1>${upgrade?'Connector aktualisieren':s.network?'Zugang & Windows-Start':'Windows-Start'}</h1>
   <p>Die Firma bleibt verbunden. Der Dienst wird kurz angehalten und prüft im Projektordner das Schreiben, Umbenennen, Lesen und Löschen einer Testdatei.</p>
   ${rows([['Firma',s.company],['Projektordner',s.path]])}
   ${s.network?credentials(s.hasLogin,defaultChoice):''}
   ${startup(s.automatic)}
   <footer>${button('cancel','Abbrechen','text')}${button('settings',icon('test')+(upgrade?'Prüfen & aktualisieren':'Prüfen & speichern'),'primary')}</footer>`;
 }
 const change=upgrade?'Auf '+esc(s.version)+' aktualisieren':s.network?(s.hasLogin?'NAS-Anmeldung ändern':'NAS-Zugang einrichten'):'Windows-Start ändern';
 return `<div class="badge ${good?'':'warn'}">${good?'Verbunden':device.fault?'Ordner prüfen':device.seen?'Offline':'Verbindung wird aufgebaut'}</div>
  <h1>SchaltBase Connector</h1>
  <p>${good?'Der Dienst läuft im Hintergrund. Du kannst dieses Fenster schliessen.':s.statusError?esc(s.statusError):s.folderFault?esc(s.folderFault):'Prüfe den Windows-Dienst und die Internetverbindung.'}</p>
  ${rows([['Firma',s.company],['Computer',s.host],['Projektordner',s.path],['Letzte Übertragung',device.transfer?new Date(device.transfer).toLocaleString('de-CH'):'Noch keine'],['Ausstehend',waiting==null?'–':Math.max(0,waiting-failed)],['Übertragungsfehler',failed??'–']])}
  <small>Installiert ${esc(s.installedVersion||'–')} · Windows-Start ${s.automatic?'automatisch':'manuell'} · Automatische Updates ${s.updates?'aktiv':'aus'}</small>
  ${upgrade?'<small>Beim Update bleiben die Kopplung und der Projektordner erhalten.</small>':''}
  <footer>${button('edit',change,upgrade||device.fault?'primary':'')}${button('test',icon('test')+'Verbindung testen',upgrade||device.fault?'':'primary')}</footer>
  ${button('uninstall','Deinstallieren','text remove')}`;
}
function refreshPath(){
 const sub=$('subfolder');
 if(!sub)return;
 $('children').hidden=true;
 const server=$('server'),share=$('share'),letter=$('letter');
 if(server?.value.startsWith('\\\\')){
  const [host,root,...parts]=server.value.slice(2).split('\\');
  if(host&&root){server.value=host;share.value=root;sub.value=parts.join('\\');}
 }
 const pasted=/^([a-z]:)\\(.*)$/i.exec(sub.value);
 if(letter&&pasted&&state.drives.some(d=>d.letter===pasted[1].toUpperCase())){
  if(letter.value!==pasted[1].toUpperCase())$('password').value='';
  letter.value=pasted[1].toUpperCase();sub.value=pasted[2];
 }
 const base=letter?state.drives.find(d=>d.letter===letter.value)?.remote:
  server.value&&share.value?'\\\\'+server.value.trim()+'\\'+share.value.trim():'';
 $('resolved').textContent=base?base.replace(/\\$/,'')+(sub.value?'\\'+sub.value.trim():''):'Du kannst auch den ganzen Netzwerkpfad ins Serverfeld einfügen.';
}
function loginFields(){
 const auth=$('auth')?.value||'windows';
 return auth==='nas'?{auth,user:$('user').value,password:$('password').value}:{auth};
}
document.addEventListener('input',e=>{
 if(['server','letter'].includes(e.target.id)&&$('password'))$('password').value='';
 if(['server','share','subfolder','letter'].includes(e.target.id))refreshPath();
});
document.addEventListener('change',e=>{
 if(e.target.id==='auth'){
  $('login').hidden=e.target.value!=='nas';
  $('accountHelp').hidden=e.target.value!=='windows';
  $('password').value='';
  if($('children'))$('children').hidden=true;
 }
 if(e.target.id==='children'&&e.target.value){
  const field=$('subfolder');
  field.value=[field.value.trim().replace(/\\$/,''),e.target.value].filter(Boolean).join('\\');
  refreshPath();
 }
});
function render(){
 const s=state;
 $('preview').hidden=!s.demo;
 $('version').textContent='Version '+s.version;
 let html='';
 if(s.installed){
  html=statusPage(s);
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
  <p>Wähle einen eigenen, leeren Ordner für <strong>${esc(s.company)}</strong>.</p>
  ${s.path?`<div class="company">${icon('check')}Ordner im Assistenten erfolgreich geprüft</div>
  <div class="folder">${icon('folder',23)}<span>${esc(s.path)}</span>${button('clear','Ändern')}</div>
  <small>Der Windows-Dienst prüft den Zugriff bei der Installation nochmals mit seinem eigenen Konto.</small>
  ${forward('review','Weiter')}`:chooseSource(s)}`;
 }else{
  html=steps(step)+`<h1>Installation prüfen</h1><p>Der Windows-Dienst prüft den Ordner mit ${s.hasLogin?'deiner NAS-Anmeldung':'seinem Dienstkonto'}. Die Verbindung zu SchaltBase erfolgt ausgehend über HTTPS.</p>
  ${rows([['Firma',s.company],['Computer',s.host],['Projektordner',s.path]])}
  ${startup(true)}
  ${s.canUpdate?'<label class="check"><input type="checkbox" id="updates" checked>Signierte Updates automatisch installieren</label><small>Der Dienst prüft täglich um 03.15 Uhr auf Updates.</small>':'<small>Diese Version wird nicht automatisch aktualisiert.</small>'}
  ${forward('install',s.demo?'Testinstallation starten':'Jetzt installieren')}`;
 }
 if(content.innerHTML!==html){
  const focus=document.activeElement?.dataset?.act;
  content.innerHTML=html;
  refreshPath();
  if(focus)content.querySelector('[data-act="'+focus+'"]')?.focus({preventScroll:true});
 }
 const review=content.querySelector('[data-act="review"]');
 if(review)review.disabled=!s.path;
 if($('code'))$('code').focus();
}
async function run(action,params={},background=false){
 if(busy)return;
 busy=true;
 if(!background){
  note(({install:'Installation und Dienstprüfung laufen …',test:'Verbindung und Ordner werden geprüft …',network:'Anmeldung und Ordner werden geprüft …',children:'Unterordner werden geladen …',settings:'Der Windows-Dienst prüft die Einstellungen …'})[action]);
  content.inert=true;
 }
 try{
  const res=await fetch('/action',{method:'POST',headers:{'Content-Type':'application/json','X-Setup':token},body:JSON.stringify({action,...params})});
  if(!res.ok)throw Error();
  const prev=state;
  state=await res.json();
  if(action==='uninstall'&&!state.installed){step=0;source='local';}
  if(state.error){
   if(action==='install'&&!state.company)step=1;
   else if(action==='install'&&!state.path)step=2;
   if($('password'))$('password').value='';
   note(state.error,'error');
   if(['children','network','settings'].includes(action))return;
  }else if(action==='children'){
   const list=$('children');
   list.replaceChildren(new Option('Unterordner auswählen …',''));
   for(const name of state.children||[])list.add(new Option(name,name));
   list.hidden=!state.children?.length;
   note(list.hidden?'Keine Unterordner gefunden. Bitte einen eigenen Ordner auf dem Server anlegen.':'');
   return;
  }else if(action==='test')note('Verbindung und Schreibzugriff erfolgreich geprüft.','ok');
  else if(action==='settings'){
   editing=false;
   note('Der Dienst hat den Ordner geprüft. Einstellungen gespeichert.','ok');
  }else if(action==='inspect')step=2;
  else if(action==='uninstall')note('Connector entfernt. Bitte auch die Verbindung im Firmenportal trennen.','ok');
  else if(!background||prev?.error)note();
  if(!background||JSON.stringify(prev)!==JSON.stringify(state))render();
 }catch{
  if($('password'))$('password').value='';
  note('Der Assistent ist nicht erreichbar. Bitte das Setup erneut öffnen.','error');
 }finally{busy=false;content.inert=false;if(step===1)$('code')?.focus();}
}
document.addEventListener('click',event=>{
 const act=event.target.closest('[data-act]')?.dataset.act;
 if(!act||busy)return;
 note();
 if(act==='start'||act==='review'||act==='back'){step+=act==='back'?-1:1;render();return;}
 if(['local','mapped','server'].includes(act)){source=act;render();return;}
 if(act==='edit'||act==='cancel'){editing=act==='edit';render();return;}
 if(act==='settings'){run(act,{...loginFields(),automatic:$('automatic').checked});return;}
 if(act==='network'||act==='children'){
  $('children').hidden=true;
  run(act,{...loginFields(),server:$('server')?.value,share:$('share')?.value,letter:$('letter')?.value,subfolder:$('subfolder').value});
  return;
 }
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
setInterval(()=>{if(state?.installed&&!editing&&!document.hidden)run('status',{},true);},6000);
