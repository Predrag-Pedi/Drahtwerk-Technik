import {api} from './client.mjs';

const problems={
  config:'VSAS ist auf dem Server noch nicht eingerichtet.',
  access:'VSAS hat die Anmeldung abgelehnt. Bitte die Zugangsdaten prüfen.',
  network:'VSAS ist momentan nicht erreichbar. SchaltBase versucht es in einer Stunde erneut.',
  format:'Der Katalog ist unvollständig oder hat ein unbekanntes Format. Bitte die Schnittstelle prüfen.',
  storage:'Für den neuen Katalog reicht der Speicherplatz des Betriebs nicht aus.',
  key:'Der gespeicherte Zugang kann nicht geöffnet werden. Bitte die Serverkonfiguration prüfen.',
  license:'Der Betrieb benötigt eine aktive Offertenlizenz.'
};
const stamp=value=>new Date(value).toLocaleString('de-CH',{timeZone:'Europe/Zurich',dateStyle:'medium',timeStyle:'short'});

export async function vsasDialog({company,modal,esc}){
  const path='/admin/companies/'+encodeURIComponent(company.id)+'/vsas';
  const editor=document.getElementById('editor');
  const heading='VSAS-Katalog';
  const firm=`<strong class="vsas-company" translate="no">${esc(company.name)}</strong>`;
  function view(state,edit=false){
    const ready=Boolean(state.auth&&state.enabled);
    const form=ready&&!state.busy&&(!state.connected||edit);
    const error=!state.enabled?'license':!state.auth?'config':state.error;
    const content=`<section class="vsas-panel" data-ui-text>
      <div class="vsas-box">${firm}
        <span role="status">${state.busy?'Artikel werden abgerufen …':error?problems[error]:
          state.connected?'Automatische Aktualisierung aktiv':'Noch kein Zugang eingerichtet'}</span>
        ${state.updated?`<div class="vsas-meta"><span>Letzter erfolgreicher Abruf</span>
          <b translate="no">${stamp(state.updated)}</b><span>Artikel</span><b>${state.count.toLocaleString('de-CH')}</b></div>`:''}
      </div>
      <p>Der Artikelstamm erscheint automatisch in den Offerten dieses Betriebs. SchaltBase prüft ihn täglich ab 04.00 Uhr Schweizer Zeit.</p>
      ${state.updated&&error?'<p class="drive-test-warning">Der letzte vollständige Stand bleibt verfügbar.</p>':''}
      ${form?`<div class="grid">
        ${state.auth==='basic'?'<label>Benutzername oder E-Mail-Adresse<input name="vsasLogin" autocomplete="off" maxlength="320" required></label>':''}
        <label>${state.auth==='basic'?'VSAS-Passwort':'VSAS-Zugriffstoken'}<input name="vsasPassword" type="password" autocomplete="new-password" maxlength="2048" required></label>
        </div><p class="muted small">Die Zugangsdaten werden verschlüsselt gespeichert und später nicht mehr angezeigt.</p>`:''}
      ${state.connected&&!edit?`<div class="vsas-actions">
        ${ready&&!state.busy?'<button type="button" id="vsasChange">Zugang ändern</button>':''}
        <button type="button" id="vsasRemove">Verbindung trennen</button>
      </div>`:''}
    </section>`;
    const send=async data=>{
      const container=editor.querySelector('.vsas-panel');
      const input=form?{login:data.get('vsasLogin')||'',password:data.get('vsasPassword')}:{};
      const result=await api(path,{method:form?'PUT':'POST',body:input,timeoutMs:15000});
      if(editor.open&&container.isConnected)view(result);
    };
    modal(heading,content,ready&&!state.busy?send:null,form?'Speichern & abrufen':'Jetzt aktualisieren',edit?()=>view(state):null);
    const panel=editor.querySelector('.vsas-panel');
    const visible=()=>editor.open&&panel.isConnected;
    const change=panel.querySelector('#vsasChange'),remove=panel.querySelector('#vsasRemove');
    if(change)change.onclick=()=>view(state,true);
    if(remove)remove.onclick=()=>modal('VSAS-Verbindung trennen',`<div data-ui-text>${firm}
      <p>Der gespeicherte Zugang und der automatisch geladene Katalog werden gelöscht. Eigene Artikel, CSV-Importe und bestehende Offerten bleiben erhalten.</p></div>`,
      async()=>{
        const current=editor.querySelector('.vsas-company');
        const result=await api(path,{method:'DELETE'});
        if(editor.open&&current.isConnected)view(result);
      },'Verbindung trennen',()=>view(state));
    if(state.busy){
      const poll=async()=>{
        if(!visible())return;
        try{
          const result=await api(path,{timeoutMs:15000});
          if(!visible())return;
          if(!result.busy)view(result);
          else setTimeout(poll,2000);
        }catch(e){if(visible())panel.querySelector('[role=status]').textContent=e.message;}
      };
      setTimeout(poll,1400);
    }
  }
  const initial=await api(path,{timeoutMs:15000});
  if(!editor.open)view(initial);
}
