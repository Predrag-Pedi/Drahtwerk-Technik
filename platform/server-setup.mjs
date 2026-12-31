// The absolute host path is used only in the browser and in the local
// Docker project. No long-lived key is embedded in a downloaded package.
export function projectDirectory(input){
 const dir=input.trim().replace(/\/$/,'');
 if(dir.length>580||!/^\/(?:volume[1-9]\d*|srv|mnt|data|media|home)\/[^/]+\/.+$/u.test(dir)||
   dir.slice(1).split('/').some(s=>!s||s!==s.trim()||s.startsWith('.')||/[\\:$\x00-\x1f\x7f]/u.test(s)))
  throw Error('Bitte den vollständigen lokalen Pfad zu einem Projektunterordner eingeben.');
 return dir;
}

const runtime='node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f';
// Drop the initial privileges before loading any files from the host.
// DSM File Station extracts the project as the account doing the upload.
const launch=`const {uid,gid}=require('node:fs').lstatSync('/privat');
if(!uid||!gid){console.error('Für den Ordner privat ein eigenes Benutzerkonto ohne Root-Rechte als Besitzer wählen.');process.exit(1);}
process.setgroups([]);process.setgid(gid);process.setuid(uid);
process.argv[1]='/app/server-agent.mjs';import('file:///app/server-agent.mjs');`;

export function compose(input){
 const dir=projectDirectory(input);
 return `services:
  schaltbase:
    image: ${runtime}
    restart: unless-stopped
    read_only: true
    cap_drop: [ALL]
    cap_add: [SETUID, SETGID]
    security_opt: ["no-new-privileges:true"]
    entrypoint: ["node", "-e", ${JSON.stringify(launch)}]
    volumes:
      - ./app:/app:ro
      - ./privat:/privat
      - type: bind
        source: ${JSON.stringify(dir)}
        target: /projekte
        bind:
          create_host_path: false
`;
}

export function packageFiles(input,origin,{code,agent,drive,transfer,expires}){
 const dir=projectDirectory(input);
 const start={origin,code,transfer,folder:dir.split('/').at(-1)};
 const until=new Date(expires).toLocaleString('de-CH',{timeZone:'Europe/Zurich'});
 const instructions=`SchaltBase für Synology und Linux

Das Paket enthält einen persönlichen Einmalcode, gültig bis ${until} (Schweizer Zeit).
Vertraulich behandeln. Keine Zugangsdaten ergänzen. Während der Einrichtung im Firmenportal angemeldet bleiben.

1. Auf dem NAS im Paket-Zentrum den Container Manager installieren. In File Station unter Eigenschaften den Speicherort kontrollieren.
   Eingebundener Projektordner
   ${dir}
   ${transfer?'Der Windows-Connector muss bis zur erfolgreichen Übernahme online bleiben. Die bisherige Verbindung im Portal behalten. Während des Wechsels keine Projektdateien bearbeiten.':'Dieser Ordner muss bereits bestehen und für die erstmalige Einrichtung leer sein.'}
2. ZIP in einen separaten, geschützten Ordner entpacken, beispielsweise docker/schaltbase. Er muss ausserhalb der Projektablage liegen.
   Der Besitzer von privat muss ein normaler NAS-Benutzer sein. Er braucht Zugriff auf app, Schreibzugriff auf privat und Änderungsrechte im Projektordner. Keine allgemeinen Freigaben für den Dienstordner einrichten.
3. Unter Container Manager → Projekt → Erstellen den Ordner mit docker-compose.yml wählen, die vorhandene Datei verwenden und das Projekt starten.
   Web Station und Portfreigaben sind unnötig. Unter Linux im entpackten Ordner mit Docker Compose v2 starten (docker compose up -d).
4. Im Firmenportal «Verbindung testen» wählen. Erst wenn NAS / Linux verbunden ist, den alten Windows-Dienst beenden. Den Ordner privat behalten.
   Bei abgelaufenem Code im Portal ein neues Paket holen und nur privat/start.json erneuern. Den Container anschliessend neu starten.
5. Den PC ausschalten und eine Testofferte sowie ein Foto vom Handy öffnen. Das NAS benötigt Strom und eine Internetverbindung.

Im Problemfall die Protokolle im Container Manager lesen. Den Ordner privat und den Einmalcode niemals weitergeben.
`;
 const encoder=new TextEncoder();
 return Object.fromEntries(Object.entries({
  'docker-compose.yml':compose(dir),'Anleitung.txt':instructions,'privat/start.json':JSON.stringify(start),
  'app/server-agent.mjs':agent,'app/folder-agent.mjs':drive
 }).map(([name,value])=>[name,encoder.encode(value)]));
}

export async function downloadServer(input,origin,pack){
 const {zipSync}=await import('./fflate.mjs');
 const archive=zipSync(packageFiles(input,origin,pack));
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([archive],{type:'application/zip'}));
 a.download='SchaltBase-Server.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
