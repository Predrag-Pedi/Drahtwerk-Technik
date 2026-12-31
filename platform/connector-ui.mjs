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

function serverOption(pair,transfer=false){
 if(pair?.server)return `<section class="nas-setup" aria-live="polite">
   <strong>Serverpaket bereit</strong>
   <small><span>Gültig bis</span> <time translate="no">${date(pair.expires).slice(-8)}</time> · <span>Angemeldet bleiben und das ZIP vertraulich behandeln.</span></small>
   <ol><li>ZIP ausserhalb der Projektablage in einen geschützten Ordner auf dem NAS entpacken.</li>
   <li>Im Container Manager unter «Projekt → Erstellen» diesen Ordner wählen und die vorhandene docker-compose.yml verwenden.</li>
   <li>Projekt starten und hier auf «NAS / Linux» mit dem Status «Verbunden» warten.</li></ol>
   ${transfer?'<small>Den Windows-Connector bis zur Übernahme laufen lassen. Erst nach «NAS / Linux» und erfolgreichem Verbindungstest den PC ausschalten.</small>':''}
   ${btn('cancelPair','Einmalcode widerrufen')}</section>`;
 if(pair)return '';
 return `<div class="nas-option"><span>${serverIcon}</span>
  <div><strong>NAS / Linux-Server</strong><small>Direkt auf dem Server betreiben und auch bei ausgeschaltetem PC auf Projekte zugreifen.</small></div>
  ${btn('openServer',transfer?'Auf Server wechseln':'Server einrichten')}</div>`;
}

export function serverDialog(transfer){
 return `<form class="filing-body">
  <h2 id="serverTitle">NAS / Linux-Server</h2>
  <p>Für Synology mit Container Manager oder einen Linux-Server mit Docker Compose.</p>
  <label><strong>Projektordner auf dem Server</strong>
   <input autocomplete="off" required data-project-dir placeholder="/volume1/Server/SchaltBase" spellcheck="false">
  </label>
  <small>In File Station mit Rechtsklick auf den Ordner unter «Eigenschaften» den lokalen Pfad kopieren.</small>
  <div class="filing-drop">${transfer?'Wähle denselben Ordner wie unter Windows. Bei erfolgreicher Prüfung übernimmt das NAS die Verbindung. Bis dahin den PC eingeschaltet lassen.':'Wähle einen eigenen, leeren Unterordner mit Änderungsrechten.'}</div>
  <small>Das ZIP enthält einen Einmalcode für 10 Minuten. Der vollständige Pfad bleibt lokal.</small>
  <div role="alert" data-server-error class="filing-error"></div>
  <div class="filing-row">${btn('closeServer','Abbrechen')}<button type="submit" class="primary">${transfer?'Wechsel vorbereiten & ZIP laden':'Serverpaket herunterladen'}</button></div>
 </form>`;
}

export function installConnector({installer,installerBytes,testInstaller},pair){
 if(pair?.server)return serverOption(pair);
 const code=pair?`<div class="win-code"><strong data-pair-code translate="no">${esc(pair.code)}</strong>
 <small><span>Gültig bis</span> <time translate="no">${date(pair.expires).slice(-8)}</time></small>
 ${btn('copyPair','Code kopieren','primary')}${btn('cancelPair','Abbrechen')}</div>`:btn('pair','Kopplungscode erstellen');
 return `${serverOption(pair)}<div class="win-setup">
 ${banner('Windows x64'+(installer?' · '+esc(installer):'')+(installerBytes?' · '+(installerBytes/1000000).toFixed(1)+' MB':''))}
 <div class="win-steps">
 <div><b>1</b><strong>Setup herunterladen</strong>
 ${installer?`<small>SchaltBase-Setup.exe auf dem Firmenserver per Doppelklick öffnen. Windows fragt nach Administratorrechten.</small>
 <a class="win-download" href="/api/connector/SchaltBase-Setup.exe" download="SchaltBase-Setup.exe" data-op="download">${download}<span>${testInstaller?'Test-Setup für Windows':'Setup für Windows'}</span></a>`:'<small>Das Windows-Paket ist noch nicht verfügbar.</small>'}</div>
 <div aria-live="polite"><b>2</b><strong>Firma verbinden</strong><small>${installer&&!pair?'Beim Download erscheint hier ein Einmalcode. Er gilt 10 Minuten.':'Einmalcode im Assistenten eingeben. Er gilt 10 Minuten.'}</small>${code}</div>
 <div><b>3</b><strong>Projektordner wählen</strong><small>Leeren Ordner auf dem Server auswählen und die Installation abschliessen.</small><div class="win-hint">${folder}<span>Lokaler Ordner oder Netzwerkfreigabe</span></div></div>
 </div>
 <small>${pair?'Warte auf den Connector. Den Code nur im eigenen Setup eingeben.':'Der Rechner muss eingeschaltet bleiben. Die Verbindung erfolgt ausgehend über HTTPS.'}</small></div>
 <details><summary>Manuelle Einrichtung mit Node.js</summary>
 <p>Der Ordnerdienst läuft auf einem eingeschalteten Firmenrechner oder Server. Er verbindet sich von dort aus mit SchaltBase.</p>
 ${btn('local','Dienstschlüssel erstellen')}</details>`;
}

const faults=new Map([
 ['login','NAS-Anmeldung fehlgeschlagen. Benutzername und Passwort im Windows-Setup prüfen.'],
 ['locked','Das NAS-Konto ist gesperrt oder abgelaufen. Bitte auf dem Server prüfen.'],
 ['denied','Zugriff verweigert. Änderungsrechte auf der Freigabe und im Ordner prüfen.'],
 ['offline','Server nicht erreichbar. Netzwerk und SMB-Freigabe prüfen.'],
 ['path','Freigabe oder Ordner nicht gefunden. Netzwerkpfad prüfen.'],
 ['identity','Die Ordnerkennung stimmt nicht mehr. Originalordner prüfen.'],
 ['link','Bitte den Originalordner ohne Verknüpfung verwenden.'],
 ['write','Schreiben fehlgeschlagen. Rechte und freien Speicher prüfen.'],
 ['read','Lesen fehlgeschlagen. Leserechte im Projektordner prüfen.'],
 ['rename','Umbenennen fehlgeschlagen. Änderungsrechte im Projektordner prüfen.'],
 ['delete','Löschen der Testdatei fehlgeschlagen. Löschrechte im Projektordner prüfen.'],
 ['session','Windows konnte die NAS-Anmeldung nicht starten. Konto im Windows-Setup prüfen.']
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
 <small>Auf dem verbundenen Rechner öffnen, um den Connector zu aktualisieren oder den NAS-Zugang zu ändern. Die Kopplung bleibt erhalten.</small>
 </div>`:''}
 ${serverDevice&&nasVersion?`<div class="win-actions win-repair">
 <button class="win-download" type="button" data-op="serverUpdate">${download}<span>${nasVersion===d.version?'NAS-Paket laden':'NAS-Update laden'}</span> <span translate="no">${esc(nasVersion)}</span></button>
 <small>Container stoppen, ZIP im Installationsordner entpacken und denselben Container starten. Die Kopplung bleibt erhalten.</small>
 </div>`:''}
 ${serverDevice?'':serverOption(pair,true)}`;
}
