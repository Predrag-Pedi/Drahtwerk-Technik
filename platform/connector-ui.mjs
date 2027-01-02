const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon=path=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const download=icon('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5');
const test=icon('M21 12a9 9 0 1 1-4-7l3 3m0-6v6h-6M8 12l3 3 5-5');
const folder=icon('M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20');
const clock=icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 7v5l3 2');
const windows='<svg width="21" height="21" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path d="M0 0h8v8H0zm9 0h8v8H9zM0 9h8v8H0zm9 0h8v8H9z"/></svg>';
const serverIcon=icon('M3 3h18v7H3zM3 14h18v7H3zM7 6.5h1m-1 11h1M16 6.5h1m-1 11h1');
const banner=(subtitle,symbol=windows)=>`<div class="win-title"><span>${symbol}</span><div><h2 translate="no">SchaltBase Connector</h2><small>${subtitle}</small></div></div>`;
const date=v=>new Date(v).toLocaleString('de-CH',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const btn=(operation,label,cls='')=>`<button type="button" class="${cls}" data-op="${operation}">${label}</button>`;

// Only an already issued package can reach this view. Keep its expiry and
// cancellation controls available until the handover finishes.
function pendingServer(pair,transfer=false){
 if(!pair?.server)return '';
 return `<section class="nas-setup" aria-live="polite">
   <strong>Serverpaket bereit</strong>
   <small><span>Gültig bis</span> <time translate="no">${date(pair.expires).slice(-8)}</time> · <span>Angemeldet bleiben und das ZIP vertraulich behandeln.</span></small>
   ${transfer?'<small>Den Windows-Connector bis zur Übernahme laufen lassen. Erst nach «NAS / Linux» und erfolgreichem Verbindungstest den PC ausschalten.</small>':''}
   ${btn('cancelPair','Einmalcode widerrufen')}</section>`;
}

const providers={microsoft:'OneDrive',sharepoint:'SharePoint',google:'Google Drive',local:'Windows Server'};
export function storageSetup(settings,provider,pair){
 if(pair?.server)return pendingServer(pair);
 const choices=Object.entries(providers).filter(([key])=>key!=='google'||settings.available.google);
 const cloud=`<div class="filing-row cloud-setup">
  ${provider==='sharepoint'?'<label>SharePoint-Website<input type="url" placeholder="https://firma.sharepoint.com/sites/Projekte" data-site></label>':''}
  <button type="button" class="primary" data-op="begin" ${settings.available[provider]?'':'disabled'}>Anmelden &amp; Ordner wählen</button>
  <small>
   ${provider==='google'&&settings.available.google?'<strong>Nur für freigeschaltete Google-Testkonten. Nach sieben Tagen ist eine neue Anmeldung nötig.</strong><br>':''}
   ${settings.available[provider]?'Die Anmeldung kann Zugriff auf weitere Dateien gewähren. Verwende ein eigenes Konto, das nur den vorgesehenen Projektbereich bearbeiten darf.':'Die Cloud-Anmeldung für diesen Anbieter muss zuerst durch den SchaltBase-Betreiber eingerichtet werden.'}
  </small>
 </div>`;
 return `<div class="storage-setup">
  <h2 id="storage-title">Speicherort</h2>
  <div class="storage-choices" role="radiogroup" aria-labelledby="storage-title">
   ${choices.map(([key,name])=>`<label>
    <svg width="32" height="32" aria-hidden="true"><use href="/ui/storage.svg#${key}"/></svg>
    <strong translate="no">${name}</strong>
    <input type="radio" name="filing-provider" data-provider value="${key}" ${provider===key?'checked':''}>
   </label>`).join('')}
  </div>
  ${provider==='local'?installConnector(settings,pair):cloud}
 </div>`;
}

function installConnector({installer,installerBytes,testInstaller},pair){
 const setup=installer?`<a class="win-download" href="/api/connector/SchaltBase-Setup.exe" download="SchaltBase-Setup.exe" data-op="download">${download}<span>${testInstaller?'Test-Setup für Windows':'Setup für Windows herunterladen'}</span></a>`:'<small>Das Windows-Paket ist noch nicht verfügbar.</small>';
 return `<div class="win-setup">
  <div>
   <ol class="win-steps">
    <li>Öffne das Setup auf dem Windows-Server mit Administratorrechten.</li>
    <li>Füge den Einmalcode aus dem Firmenportal ein.</li>
    <li>Wähle einen leeren Projektordner und klicke auf «Jetzt installieren».</li>
   </ol>
   <small>Der Dienst startet mit Windows. Solange der Server läuft, kann dein Büro-PC ausgeschaltet bleiben.</small>
  </div>
  <div class="win-next" aria-live="polite">
   ${pair?`<div class="win-code"><strong data-pair-code translate="no">${esc(pair.code)}</strong>
    <small><span>Gültig bis</span> <time translate="no">${date(pair.expires).slice(-8)}</time></small>
    ${btn('copyPair','Code kopieren','primary')}${btn('cancelPair','Abbrechen')}</div>
    <small>Warte auf den Connector. Den Code nur im eigenen Setup eingeben.</small>${installer?setup:''}`:
    `${setup}
     ${installer?`<small translate="no">Windows x64 · ${esc(installer)}${installerBytes?' · '+(installerBytes/1000000).toFixed(1)+' MB':''}</small>
     <small>Beim Download erscheint hier ein Einmalcode. Er gilt 10 Minuten.</small>`:''}
     ${btn('pair','Setup schon vorhanden? Code erstellen')}`}
  </div>
 </div>`;
}

const faults=new Map([
 ['login','Serveranmeldung fehlgeschlagen. Benutzername und Passwort im Windows-Setup prüfen.'],
 ['locked','Das Serverkonto ist gesperrt oder abgelaufen. Bitte auf dem Server prüfen.'],
 ['denied','Zugriff verweigert. Änderungsrechte auf der Freigabe und im Ordner prüfen.'],
 ['offline','Server nicht erreichbar. Netzwerk und SMB-Freigabe prüfen.'],
 ['path','Freigabe oder Ordner nicht gefunden. Netzwerkpfad prüfen.'],
 ['identity','Die Ordnerkennung stimmt nicht mehr. Originalordner prüfen.'],
 ['link','Bitte den Originalordner ohne Verknüpfung verwenden.'],
 ['write','Schreiben fehlgeschlagen. Rechte und freien Speicher prüfen.'],
 ['read','Lesen fehlgeschlagen. Leserechte im Projektordner prüfen.'],
 ['rename','Umbenennen fehlgeschlagen. Änderungsrechte im Projektordner prüfen.'],
 ['delete','Löschen der Testdatei fehlgeschlagen. Löschrechte im Projektordner prüfen.'],
 ['session','Windows konnte die Serveranmeldung nicht starten. Konto im Windows-Setup prüfen.']
]);

export function connectorStatus({device:d,online,waiting,failed,installer,testInstaller,serverDevice,nasVersion,statusUnknown},pair){
 const ok=!statusUnknown&&online&&!d.fault;
 const state=statusUnknown?'Status unbekannt':!online?d.seen?'Offline':'Warte auf den Connector':d.fault?'Ordner prüfen':'Verbunden';
 let reason='';
 if(statusUnknown)reason='Die Statusabfrage ist fehlgeschlagen. Das Portal versucht es automatisch erneut.';
 else if(!online)reason=serverDevice?'Im Container Manager das Protokoll prüfen. Die Kopplung bleibt bei einem Neustart erhalten.':'Prüfe, ob der Rechner eingeschaltet ist und der Windows-Dienst läuft.';
 else if(d.fault)reason=serverDevice?'Projektordner und Berechtigungen im Container Manager prüfen.':faults.get(d.fault)||'Der Ordner ist nicht erreichbar. Pfad und Rechte des Dienstkontos prüfen.';
 return `<div class="win-head">${banner(`<span translate="no">${serverDevice?'NAS / Linux':esc(d.host)+' · Windows x64'} · ${esc(d.version)}</span>`,serverDevice?serverIcon:windows)}
 <span class="win-state ${ok?'ok':'warn'}">${state}</span></div>
 <dl class="win-stats">
 <div><dt>${folder}<span>Projektordner</span></dt><dd translate="no">${esc(d.folder)}</dd></div>
 <div><dt>${clock}<span>Letzte Übertragung</span></dt><dd>${d.transfer?date(d.transfer):'Noch keine'}</dd></div>
 <div><dt>Ausstehend</dt><dd>${Math.max(0,waiting-failed)}</dd></div>
 <div><dt>Übertragungsfehler</dt><dd class="${failed?'filing-error':''}">${failed}</dd></div></dl>
 ${reason?`<p class="filing-error">${reason}</p>`:''}
 <div class="win-actions">${btn('probe',test+'<span>Verbindung testen</span>','primary')}
 ${failed?btn('retry','Erneut versuchen'):''}
 ${d.seen?`<small><span>Letzter Kontakt</span> <time>${date(d.seen)}</time></small>`:''}
 ${pair?.server?'':btn('disconnect','Verbindung trennen')}</div>
 ${installer&&!serverDevice&&!pair?.server?`<div class="win-actions win-repair">
 <a class="win-download" href="/api/connector/SchaltBase-Setup.exe" download="SchaltBase-Setup.exe">${download}<span>${testInstaller?'Test-Setup für Windows':'Setup für Windows'}</span> <span translate="no">${esc(installer)}</span></a>
 <small>Auf dem verbundenen Rechner öffnen, um den Connector zu aktualisieren oder den Netzwerkzugang zu ändern. Die Kopplung bleibt erhalten.</small>
 </div>`:''}
 ${serverDevice&&nasVersion?`<div class="win-actions win-repair">
 <button class="win-download" type="button" data-op="serverUpdate">${download}<span>${nasVersion===d.version?'NAS-Paket laden':'NAS-Update laden'}</span> <span translate="no">${esc(nasVersion)}</span></button>
 <small>Container stoppen, ZIP im Installationsordner entpacken und denselben Container starten. Die Kopplung bleibt erhalten.</small>
 </div>`:''}
 ${serverDevice?'':pendingServer(pair,true)}`;
}
