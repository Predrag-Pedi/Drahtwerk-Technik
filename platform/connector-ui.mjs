const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon=path=>`<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const download=icon('M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5');
const test=icon('M21 12a9 9 0 1 1-4-7l3 3m0-6v6h-6M8 12l3 3 5-5');
const folder=icon('M2 6a2 2 0 0 1 2-2h5l3 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2zM2 10h20');
const clock=icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM12 7v5l3 2');
const windows='<svg width="21" height="21" viewBox="0 0 17 17" fill="currentColor" aria-hidden="true"><path d="M0 0h8v8H0zm9 0h8v8H9zM0 9h8v8H0zm9 0h8v8H9z"/></svg>';
const banner=subtitle=>`<div class="win-title"><span>${windows}</span><div><h2 translate="no">SchaltBase Connector</h2><small>${subtitle}</small></div></div>`;
const date=v=>new Date(v).toLocaleString('de-CH',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const btn=(operation,label,cls='')=>`<button type="button" class="${cls}" data-op="${operation}">${label}</button>`;

export function installConnector({installer,installerBytes,testInstaller},pair){
 const code=pair?`<div class="win-code"><strong data-pair-code translate="no">${esc(pair.code)}</strong>
 <small><span>Gültig bis</span> <time translate="no">${date(pair.expires).slice(-8)}</time></small>
 ${btn('copyPair','Code kopieren','primary')}${btn('cancelPair','Abbrechen')}</div>`:btn('pair','Kopplungscode erstellen');
 return `<div class="win-setup">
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

export function connectorStatus({device:d,online,waiting,failed,installer,testInstaller}){
 const ok=online&&!d.fault;
 const state=!online?d.seen?'Offline':'Warte auf den Connector':d.fault?'Ordner prüfen':'Verbunden';
 const reason=!online?'Prüfe, ob der Rechner eingeschaltet ist und der Windows-Dienst läuft.':d.fault?faults.get(d.fault)||'Der Ordner ist nicht erreichbar. Pfad und Rechte des Dienstkontos prüfen.':'';
 return `<div class="win-head">${banner(`<span translate="no">${esc(d.host)} · Windows x64 · ${esc(d.version)}</span>`)}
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
 ${btn('disconnect','Verbindung trennen')}</div>
 ${installer?`<div class="win-actions win-repair">
 <a class="win-download" href="/api/connector/SchaltBase-Setup.exe" download="SchaltBase-Setup.exe">${download}<span>${testInstaller?'Test-Setup für Windows':'Setup für Windows'}</span> <span translate="no">${esc(installer)}</span></a>
 <small>Auf dem verbundenen Rechner öffnen, um den Connector zu aktualisieren oder den NAS-Zugang zu ändern. Die Kopplung bleibt erhalten.</small>
 </div>`:''}`;
}
