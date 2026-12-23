import {api} from './client.mjs';

const url='/company/users/project-team';
const numbered=u=>u.enabled&&u.role==='projectLeader'&&u.leaderNumber;

export async function checkTeam(user,next,users){
 if(!numbered(user))return true;
 const team=await api(url);
 const active=users.filter(u=>u.id!==user.id&&numbered(u));
 const blocked=team.requirements.filter(r=>{
  const fits=u=>numbered(u)&&(!r.center||u.costCenter);
  return fits(user)&&!fits({...user,...next})&&!active.some(fits);
 });
 if(!blocked.length)return true;
 return window.confirm('Danach kann für folgende Dokumente keine Nummer mehr vergeben werden bis ein Ersatz oder ein anderer Nummernkreis eingerichtet ist.\n\n'+blocked.map(r=>r.title).join(', ')+'\n\nTrotzdem fortfahren?');
}
export async function mountTeam(root,users,esc){
 root.dataset.uiText='';
 const leaders=users.filter(numbered);
 const name=id=>esc(users.find(u=>u.id===id)?.name||'Entfernt');
 let data=await api(url);
 function draw(){
  if(!root.isConnected)return;
  const options=leaders.map(u=>'<option value="'+esc(u.id)+'">'+esc(u.name)+' · '+esc([u.costCenter,u.leaderNumber].filter(Boolean).join(' / '))+'</option>').join('');
  root.innerHTML=data.warnings.map(m=>'<p class="number-warning" role="status">'+esc(m)+'</p>').join('');
  if(leaders.length<2&&!data.deputies.length)return;
  root.insertAdjacentHTML('beforeend',`<details class="card deputy-settings"><summary>Stellvertretung · ${data.deputies.length}</summary>
   <p>Während der Vertretung erscheinen die Projekte beider Personen unter «Meine». Zuständigkeit, Dokumentnummern und Zugriffsrechte bleiben gleich. Je Projektleiter gilt ein Zeitraum.</p>
   ${data.deputies.map((d,i)=>`<div class="deputy-entry"><span translate="no">${name(d.leaderId)} → ${name(d.deputyId)}</span><span>${d.start} – ${d.end} · ${!leaders.some(l=>l.id===d.leaderId)||!leaders.some(l=>l.id===d.deputyId)?'Inaktiv':d.end<data.today?'Beendet':d.start>data.today?'Geplant':'Aktiv'}</span><button data-end="${i}">Entfernen</button></div>`).join('')}
   ${leaders.length<2?'':`<form class="deputy-form">
    <label>Projektleiter<select name="leaderId" required translate="no">${options}</select></label>
    <label>Stellvertretung<select name="deputyId" required translate="no"><option value="">Person wählen …</option>${options}</select></label>
    <label>Von<input type="date" name="start" value="${data.today}" required></label>
    <label>Bis und mit<input type="date" name="end" min="${data.today}" required></label>
    <button type="submit" class="primary">Vertretung speichern</button></form>`}
   <p role="status"></p></details>`);
  async function save(body){
   const panel=root.querySelector('details');
   panel.inert=true;
   try{data=await api(url,{method:'PUT',body});draw();const next=root.querySelector('details');if(next){next.open=true;next.querySelector('[role=status]').textContent='Stellvertretung aktualisiert.';}}
   catch(e){panel.inert=false;panel.querySelector('[role=status]').textContent=e.message;}
  }
  for(const button of root.querySelectorAll('[data-end]'))button.onclick=()=>save({leaderId:data.deputies[button.dataset.end].leaderId,deputyId:null});
  const form=root.querySelector('form');
  if(!form)return;
  form.onsubmit=e=>{
   e.preventDefault();
   const body=Object.fromEntries(new FormData(form));
   if(data.deputies.some(d=>d.leaderId===body.leaderId)&&!window.confirm('Bestehende Stellvertretung ersetzen?'))return;
   save(body);
  };
 }
 draw();
}

export async function loadHistory(root,esc,table){
 const names={'user.loginChanged':'Anmeldename geändert','planning.undo':'Planung rückgängig gemacht','planning.schedule':'Arbeitszeiten geändert','planning.holidays':'Feiertage bestätigt','planning.staff':'Mitarbeitende geändert','planning.saved':'Einsatz gespeichert','planning.deleted':'Einsatz entfernt','inventory.order':'Material gebucht','inventory.fulfil':'Material nachgebucht','inventory.saved':'Lager geändert','catalog.imported':'Artikel importiert','workshop.fileUploaded':'Datei hochgeladen','workshop.fileDeleted':'Datei entfernt','workshop.saved':'Vorlage gespeichert','workshop.reset':'Vorlage zurückgesetzt','record.saved':'Gespeichert','record.deleted':'Gelöscht','user.deputy':'Stellvertretung geändert','user.activated':'Zugang aktiviert','user.deactivated':'Zugang gesperrt','user.removed':'Zugang entfernt','user.created':'Zugang erstellt','user.updated':'Rechte geändert','user.permissionsSaved':'Berechtigungen geändert','profile.saved':'Firmendaten geändert','company.managementSelected':'Betrieb in der Verwaltung ausgewählt','company.saved':'Betrieb gespeichert','user.passwordReset':'Passwort zurückgesetzt','company.updated':'Firmendaten geändert','company.profile':'Firmendaten geändert','document.settings':'Dokumentvorlagen geändert','document.mailed':'E-Mail vom Mailserver angenommen','document.mailError':'E-Mail-Versand nicht bestätigt','order.created':'Auftrag erstellt','order.updated':'Auftrag geändert','orders.leader':'Projektleitung Auftrag','offers.leader':'Projektleitung Offerte'};
 const rows=await api('/company/users/history');
 root.innerHTML=rows.length?table(['Zeit','Benutzer','Aktion','Eintrag'],rows.map(a=>`<tr><td>${esc(new Date(a.at).toLocaleString('de-CH',{timeZone:'Europe/Zurich'}))}</td><td translate="no">${esc(a.actor||'Plattform')}</td><td>${esc(names[a.action]||a.action)}</td><td translate="no">${esc(a.target||'–')}</td></tr>`)):'<p>Noch keine Änderungen vorhanden.</p>';
}
