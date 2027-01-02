import {api} from './client.mjs';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const icon=path=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const refresh=icon('M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6M4 14a8 8 0 0 0 14 4l3-3m0 6v-6h-6');
const check=icon('M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6');
const shield=icon('M12 2l8 3v6c0 5-3 8-8 11-5-3-8-6-8-11V5zM8.5 12l2.5 2.5 4.5-5');
const chevron=icon('M9 5l7 7-7 7');
const groups={
 offers:['Offerten','M5 3h10l4 4v14H5zM14 3v5h5M9 12h6M9 16h4'],
 orders:['Aufträge','M3 5h7l2 3h9v12H3zM3 10h18'],
 deliveries:['Lieferscheine ohne Auftrag','M2 5h12v12H8M3 17H2V5m12 4h4l4 5v3h-2m-4 0h-2M8 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0m12 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0'],
 reports:['Regierapporte','M9 5H5v16h14V5h-4M9 3h6v4H9zM9 14l2 2 4-5'],
 cad:['Schema &amp; Dispo','M3 4h6v6H3zM15 14h6v6h-6zM9 7h9v7M6 10v7h9']
};
const labels={ready:'Abgelegt',missing:'Fehlend',conflict:'Konflikt'};
const button=(op,content,primary=false,disabled=false)=>`<button type="button" data-sync-action="${op}" class="${primary?'primary':''}" ${disabled?'disabled':''}>${content}</button>`;
const date=ms=>new Date(ms).toLocaleString('de-CH',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const running=state=>['checking','syncing','busy'].includes(state.phase);

function entries(items){
 const rank={conflict:0,missing:1,ready:2};
 return `<ul class="sync-list">${items.sort((a,b)=>rank[a.state]-rank[b.state]||a.number.localeCompare(b.number,'de-CH',{numeric:true})).map(row=>
  `<li><div><strong translate="no">${esc([row.number,row.title].filter(Boolean).join(' · '))}</strong>
    ${row.reason?`<small>${esc(row.reason)}</small>`:''}
    ${row.path?`<small>${row.folderMissing?`<span>${row.area==='deliveries'?'Ordner fehlt':'Projektordner fehlt'}</span> · `:''}<span translate="no">${esc(row.path)}</span></small>`:''}</div>
   <span class="sync-${row.state}">${row.pdfs?`<b translate="no">${row.pdfs}</b> <span>${row.pdfs===1?'PDF fehlt':'PDFs fehlen'}</span>`:
     row.state==='missing'?'Ordner fehlt':labels[row.state]}</span></li>`).join('')}</ul>`;
}

function table(state,expanded,conflicts){
 const columns=['ready','missing',...(conflicts?['conflict']:[])];
 return `<div class="sync-results"><table aria-label="Projektablage synchronisieren">
 <thead><tr><th scope="col">Kategorie</th><th scope="col">In SchaltBase</th><th scope="col">Abgelegt</th><th scope="col">Fehlend</th>${conflicts?'<th scope="col">Konflikte</th>':''}</tr></thead>
 <tbody>${Object.entries(groups).filter(([area])=>state.areas.includes(area)).map(([area,[name,path]])=>{
  const rows=state.items.filter(row=>row.area===area);
  const open=expanded===area;
  return `<tr ${rows.length?`data-sync-group="${area}"`:''}><th scope="row">
   <button type="button" aria-expanded="${open}" ${rows.length?'':'disabled'}>${chevron}${icon(path)}<span>${name}</span></button>
   </th><td>${rows.length}<small aria-hidden="true">In SchaltBase</small></td>${columns.map(col=>{
    const n=rows.filter(row=>row.state===col).length;
    return `<td><span class="${n?'sync-'+col:'sync-zero'}">${n}</span><small aria-hidden="true">${col==='conflict'?'Konflikte':labels[col]}</small></td>`;
   }).join('')}</tr>
   ${open?`<tr class="sync-details"><td colspan="${columns.length+2}">${entries(rows)}</td></tr>`:''}`;
 }).join('')}</tbody></table></div>`;
}

export function mountSync(el,dirty){
 let version,offline,first,pending,timer,error='',state={},expanded='';
 function render(){
  const {phase,last,done,total,items,review,unlinked}=state;
  const active=running(state),reviewed=!!items?.length;
  const prompt=first&&review;
  const conflicts=items?.some(row=>row.state==='conflict');
  const disable=pending||offline||active;
  const success=reviewed&&!conflicts&&!review;
  const heading=prompt?'Bestehende Projekte übernehmen?':'Projektablage synchronisieren';
  el.innerHTML=`<div class="sync-head"><div><h2>${heading}</h2>
   ${prompt?'<small>SchaltBase hat bestehende Projekte gefunden. Möchtest du die fehlenden Ordner und PDFs jetzt erstellen?</small>':''}
   ${last?`<small><span>Letzter erfolgreicher Abgleich</span> · <time translate="no">${date(last)}</time></small>`:''}
   ${!active&&!reviewed?`<small>${items?'Keine nummerierten Dokumente oder verknüpften Zeichnungen gefunden.':'Vergleiche bestehende Projekte mit den Ordnern und PDFs im verbundenen Speicher.'}</small>`:''}</div>
   ${active||prompt?'':button('syncCheck',refresh+'<span>Ablage überprüfen</span>',!reviewed,disable)}</div>
   <div role="status">${active?`<div class="sync-progress"><span>${phase==='busy'?'Ein Abgleich läuft bereits.':phase==='checking'?'Ablage wird überprüft …':'Fehlende Ordner und PDFs werden erstellt …'}</span>
    ${total?`<strong translate="no">${done} / ${total}</strong><progress value="${done}" max="${total}"></progress>`:''}</div>`:''}
    ${success?`<div class="sync-done">${check}<strong>Alle geprüften Einträge sind abgelegt.</strong></div>`:''}
    ${offline?'<small>Der Connector ist nicht erreichbar.</small>':''}
    ${error||state.error?`<div class="filing-error">${esc(error||state.error)}</div>`:''}
   </div>
   ${reviewed?table(state,expanded,conflicts):''}
   ${unlinked?`<small class="sync-tip"><b translate="no">${unlinked}</b> · <span>Zeichnungen ohne Auftragszuordnung werden übersprungen. Wähle den Auftrag in «Schema &amp; Dispo».</span></small>`:''}
   ${conflicts?'<small class="sync-tip sync-conflict">Konflikte werden übersprungen. Öffne die Kategorie für Einzelheiten.</small>':''}
   ${review?`<div class="sync-foot"><div>${shield}<span>Nur fehlende Ordner und PDFs werden ergänzt. Bestehende Dateien bleiben unverändert.</span></div>
    ${prompt?button('later','Später'):''}
    ${button('syncStart',prompt?'Jetzt synchronisieren':'Fehlende Projekte synchronisieren',true,disable)}</div>`:''}`;
 }
 async function request(action){
  const current=version;
  clearTimeout(timer);
  pending=true;error='';expanded='';
  if(!running(state))render();
  try{
   const poll=action==='syncStatus';
   const next=await api('/company/filing'+(poll?'?background=1':''),{method:'POST',
    body:{action,version,review:action==='syncStart'?state.review:undefined},timeoutMs:15000});
   if(version!==current||!el.isConnected)return;
   state=next;
  }catch(e){
   if(version!==current)return;
   state={};error=e.message;
  }finally{
   if(version===current&&el.isConnected){
    pending=false;render();
    if(running(state))timer=setTimeout(()=>{if(el.isConnected)request('syncStatus');},900);
   }
  }
 }
 el.onclick=e=>{
  const group=e.target.closest('[data-sync-group]')?.dataset.syncGroup;
  if(group){
   expanded=expanded===group?'':group;
   render();
   el.querySelector(`[data-sync-group="${group}"] button`)?.focus({preventScroll:true});
   return;
  }
  const action=e.target.closest('[data-sync-action]')?.dataset.syncAction;
  if(!action||pending||running(state))return;
  first=false;
  if(action==='later'){state={phase:'idle',last:state.last};render();return;}
  if(dirty()){error='Bitte zuerst die Ordnervorlage speichern.';render();return;}
  request(action);
 };
 return (settings,paired=false)=>{
  const next=settings?.provider?settings.version:undefined;
  const blocked=settings?.provider==='local'&&(!settings.online||settings.statusUnknown||!!settings.device?.fault);
  if(next===version){
   if(next!==undefined&&offline!==blocked){
    offline=blocked;
    if(first&&!offline&&state.phase==='idle')request('syncCheck');
    else render();
   }
   return;
  }
  clearTimeout(timer);
  version=next;offline=blocked;first=paired;state={};expanded='';error='';
  el.hidden=version===undefined;
  if(el.hidden){el.replaceChildren();return;}
  request(first&&!offline?'syncCheck':'syncStatus');
 };
}
