import {vsasDialog} from './vsas-admin.mjs';
import {trialDays,trialText} from './demo-model.mjs';
import {mountDemoInbox} from './demo-inbox.mjs';
import {demoEnd,mountPrices,termsFor,licenceOptions,wireLicence} from './pricing-admin.mjs';
import {prefixFields,wirePrefix,loginFields,wireLogin} from './login-fields.mjs';
import {mountTeam,checkTeam} from './team.mjs';
import {mountActivity} from './activity.mjs';
import {wireNewPermissions} from './new-permissions.mjs';
import {projectCode} from './number-format.mjs';
import {canPrepareSignature,mountProofImage,signatureStates} from './proof-images.mjs';
import {mountBexio} from './bexio-settings.mjs';
import {mountFiling} from './filing-settings.mjs';
import {mountDocumentSettings} from './document-settings.mjs';
import {mountSupportPanel} from './support.mjs';
import {managedCompany} from './session-context.mjs';
import {templateTools} from './workshop-model.mjs';
import {api,account,refreshAccount,serverMode,addressLines,can} from './client.mjs';
import {mountWorkshopEditor} from './workshop-editor.mjs';
import {demoPlan,permissionLabels,licenseModule,modules,profileFields,licenseActive,swissDay,planAllows,permissionsFor} from './model.mjs';
const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let section=new URLSearchParams(location.search).get('section')||'overview',admin=null,users=[],submit=null,statusTimer,workshopEditor=null,supportPanelDispose=null,managedUserId=null,disposeActivity=null;
const selectedCompany=()=>managedCompany(account);
const developer=()=>account?.user.role==='developer',manager=()=>['developer','admin'].includes(account?.user.role),button=(label,action,id='',cls='')=>`<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;
const field=(name,label,value='',type='text',required=false)=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${required?'required':''} ${type==='password'?`autocomplete="${name==='currentPassword'?'current-password':'new-password'}"`:''}></label>`;
const select=(name,label,options,value)=>`<label>${label}<select name="${name}">${options.map(([v,l])=>`<option value="${esc(v)}" ${v===value?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`;
const check=(name,label,on)=>`<label class="check"><input type="checkbox" name="${name}" ${on?'checked':''}>${label}</label>`;
const table=(heads,rows,cls='')=>`<div class="table-wrap portal-table-wrap"><table class="portal-table ${cls}" role="table"><thead role="rowgroup"><tr role="row">${heads.map(h=>`<th scope="col" role="columnheader">${h}</th>`).join('')}</tr></thead><tbody role="rowgroup">${rows.join('')||`<tr><td colspan="${heads.length}">Noch keine Einträge.</td></tr>`}</tbody></table></div>`;
const compactNavigation=matchMedia('(max-width:1100px)');
function setMenuOpen(open){$('portalMenuToggle').setAttribute('aria-expanded',String(open));document.querySelector('.portal-sidebar').classList.toggle('is-open',open);}
$('portalMenuToggle').onclick=()=>setMenuOpen($('portalMenuToggle').getAttribute('aria-expanded')!=='true');
$('portalNavigation').addEventListener('keydown',e=>{if(e.key==='Escape'&&compactNavigation.matches){setMenuOpen(false);$('portalMenuToggle').focus();}});
compactNavigation.addEventListener('change',()=>{const focusInMenu=$('portalNavigation').contains(document.activeElement);setMenuOpen(false);if(compactNavigation.matches&&focusInMenu)$('portalMenuToggle').focus();});
function labelTables(){
 for(const table of $('main').querySelectorAll('.portal-table')){
  table.setAttribute('aria-label',$('main').querySelector('h1')?.textContent||'Einträge');
  const headings=[...table.querySelectorAll('th')].map(cell=>cell.textContent);
  for(const row of table.tBodies[0].rows){row.setAttribute('role','row');for(const [i,cell] of [...row.cells].entries()){
   cell.setAttribute('role','cell');if(cell.colSpan>1){cell.classList.add('portal-table-empty');continue;}
   cell.dataset.label=headings[i];if(headings[i]==='Aktionen')cell.classList.add('portal-row-actions');
  }}
 }
}
function notify(message){$('status').textContent=message;$('status').hidden=false;clearTimeout(statusTimer);statusTimer=setTimeout(()=>$('status').hidden=true,7000);}
function modal(title,html,handler,label='Speichern',back=null){
 $('dialogTitle').textContent=title;$('fields').innerHTML=html;$('formError').textContent='';
 $('submitDialog').textContent=label;$('submitDialog').hidden=!handler;$('submitDialog').className='primary';
 $('backDialog').hidden=!back;$('backDialog').onclick=back;
 $('dialogActions').hidden=!handler&&!back;submit=handler;$('editor').showModal();
 $('editor').querySelector('.dialog-body').scrollTop=0;$('dialogTitle').focus();
}
$('closeDialog').onclick=()=>$('editor').close();
$('editor').addEventListener('close',()=>{if($('editor').open)return;$('fields').replaceChildren();submit=null;managedUserId=null;$('backDialog').onclick=null;});
$('editForm').onsubmit=async e=>{e.preventDefault();if(!submit)return;const b=$('submitDialog');b.disabled=true;$('backDialog').disabled=true;try{await submit(new FormData(e.currentTarget));}catch(error){$('formError').textContent=error.message;$('formError').scrollIntoView({block:'nearest'});}finally{b.disabled=false;$('backDialog').disabled=false;}};
$('logout').onclick=async()=>{try{await api('/logout',{method:'POST',body:{}});location.replace('/');}catch(e){notify(e.message);}};
async function load(){if(developer())admin=await api('/admin?audit=0',{timeoutMs:15000});users=manager()&&selectedCompany()?await api('/company/users',{timeoutMs:15000}):[];}
const filingAccess=()=>manager()&&!account.support&&account.company&&['orders','offers','reports'].some(k=>can(k,true));
const numberingAccess=()=>manager()&&['orders','offers','reports','customers'].some(k=>can(k,true));
const workshopAccess=()=>account?.company&&Object.keys(templateTools).some(k=>account.permissions[k]==='write');
const driveIcon='<svg width="22" height="22" aria-hidden="true"><use href="/ui/storage.svg#google"/></svg>';
function driveTestButton(c){
 const active=admin.googleDriveTests.includes(c.id);
 return `<button type="button" class="drive-test-button" data-action="drive-test" data-id="${esc(c.id)}"
  data-active="${active}" aria-haspopup="dialog"><span class="drive-context" translate="no">Google Drive · ${esc(c.name)} · </span>
  ${driveIcon}<span>${active?'Test aktiv':'Test aus'}</span></button>`;
}
function editDriveTest(action,id){
 if(!developer()||account.support)return;
 const company=admin.companies.find(c=>c.id===id);
 if(!company)return;
 const active=admin.googleDriveTests.includes(id);
 modal('Google Drive · Testzugang',`<section class="drive-test-panel" data-ui-text>
   <label class="drive-test-setting">
    ${driveIcon}<span><strong translate="no">${esc(company.name)}</strong>Google Drive für Testbetrieb freischalten</span>
    <input type="checkbox" name="driveTest" role="switch" ${active?'checked':''} aria-describedby="driveTestNote">
   </label>
   ${admin.googleDriveConfigured?'':'<p class="drive-test-warning">Google Drive ist auf dem Server noch nicht eingerichtet.</p>'}
   <h3>Einrichtung für den Test</h3>
   <ol>
    <li>Trage das Google-Konto unter «Google Auth Platform → Zielgruppe → Testnutzer» ein.</li>
    <li>Der Firmenadmin kann danach unter «Firmenportal → Projektablage» Google Drive auswählen und einen Ordner verbinden.</li>
   </ol>
   <p class="muted small" id="driveTestNote">Im Testmodus ist nach sieben Tagen eine neue Anmeldung bei Google nötig.</p>
   ${active?'<p class="muted small">Beim Ausschalten pausiert die Ablage. Bereits gespeicherte Dateien bleiben erhalten.</p>':''}
  </section>`,async form=>{
   const enabled=form.has('driveTest');
   if(enabled===active){$('editor').close();return;}
   await api('/admin/companies/'+encodeURIComponent(id)+'/google-drive',{method:'PATCH',body:{enabled}});
   admin.googleDriveTests=admin.googleDriveTests.filter(value=>value!==id);
   if(enabled)admin.googleDriveTests.push(id);
   $('editor').close();
   action.dataset.active=String(enabled);
   action.lastElementChild.textContent=enabled?'Test aktiv':'Test aus';
   notify(enabled?'Google Drive für den Test freigeschaltet.':'Google Drive für den Test ausgeschaltet.');
  });
}

function noticeSettings(company){
 const days=company.changeNoticeDays??14;
 const unit=days===0?'always':days%7===0?'weeks':'days';
 const amount=unit==='weeks'?days/7:days||14;
 return `<fieldset class="notice-setting" data-ui-text>
  <legend>Änderungshinweise</legend>
  <p class="muted small">Beim Öffnen sehen berechtigte Mitarbeitende, wer wann was geändert hat. Die Dauer gilt für alle Werkzeuge im Betrieb.</p>
  <div><label id="noticeAmount">Dauer<input name="noticeAmount" value="${amount}" type="number" inputmode="numeric" required min="1" step="1"></label>
  ${select('noticeUnit','Anzeigen für',[['days','Tage'],['weeks','Wochen'],['always','Immer']],unit)}</div>
  <p class="muted small">Die Anzeigedauer ändert keine gespeicherten Einträge.</p>
 </fieldset>`;
}
function wireDuration(){
 const form=$('profileForm'),amount=form.elements.noticeAmount,unit=form.elements.noticeUnit;
 function update(){
  amount.disabled=$('noticeAmount').hidden=unit.value==='always';
  amount.max=unit.value==='weeks'?521:3650;
 }
 unit.onchange=update;update();
}
function companyTables(company) {
  if (company.id !== account.company?.id) return '';
  const links = ['smissline', 'copper'].filter(tool => can(tool, true)).map(tool =>
    `<a data-ui-text href="portal.html?section=workshop&amp;tool=${tool}">${templateTools[tool]}</a>`);
  if (!links.length) return '';
  return `<section class="card company-tables"><h2>Technische Tabellen</h2>${links.join('')}</section>`;
}
function navigation(){const links=[...(numberingAccess()?[['documents','Dokumente & Nummernkreise']]:[]),...(filingAccess()?[['filing','Projektablage']]:[]),...(account.bexio?[['bexio','bexio']]:[]),...(workshopAccess()?[['workshop',account.company?.internalWorkspace?'Eigene Werkstattvorlagen':'Werkstattvorlagen']]:[]),...(selectedCompany()&&manager()?[['company','Firmendaten'],['users','Mitarbeitende']]:[]),...(account.user.role==='admin'?[['history','Änderungsprotokoll']]:[]),...(developer()?[['businesses','Betriebe & Lizenzen'],...(!account.support?[['demoRequests','Demo-Anfragen']]:[]),['allUsers','Alle Benutzer'],['plans','Abomodelle'],['audit','Änderungsprotokoll']]:[]),['personal','Mein Konto']];$('portalNav').innerHTML=links.map(([id,label])=>`<button data-section="${id}" ${id===section?'aria-current="page"':''}>${label}</button>`).join('');if(admin?.pendingDemos&&!account.support){
 const badge=document.createElement('span');badge.className='badge off';badge.textContent=admin.pendingDemos;
 $('portalNav').querySelector('[data-section=demoRequests]')?.append(' ',badge);
}
$('portalSectionLabel').textContent=links.find(([id])=>id===section)?.[1]||'Mein Konto';$('portalMenuToggle').setAttribute('aria-label','Bereich wählen: '+$('portalSectionLabel').textContent);}
const heading=(title,description,action='')=>`<div class="page-head"><div><p class="eyebrow">FIRMENPORTAL</p><h1>${title}</h1><p class="muted">${description}</p></div>${action}</div>`;
const license=c=>`<span class="badge ${licenseActive(c)?'':'off'}">${licenseActive(c)?'Aktiv':!c.enabled?'Gesperrt':c.startsOn>swissDay()?'Noch nicht aktiv':'Abgelaufen'}</span>`;
function render(){disposeActivity?.();disposeActivity=null;supportPanelDispose?.();supportPanelDispose=null;workshopEditor?.dispose();workshopEditor=null;if(section==='overview')section=developer()?'businesses':manager()?'company':'personal';if(section==='demoRequests'&&(!developer()||account.support)||section==='bexio'&&!account.bexio||section==='filing'&&!filingAccess()||section==='documents'&&!numberingAccess()||!manager()&&['company','users'].includes(section)||section==='workshop'&&!workshopAccess()||!developer()&&['businesses','allUsers','plans','audit'].includes(section)||!selectedCompany()&&['company','users'].includes(section)||!account.company&&section==='workshop')section='personal';navigation();$('accountLabel').textContent=account.user.name+' · '+roleNames[account.user.role]+(developer()&&selectedCompany()?' · Verwaltung: '+selectedCompany().name:'');const c=selectedCompany();
 if(account.user.mustChangePassword){document.querySelector('.portal-sidebar').hidden=true;$('main').innerHTML=heading('Dein eigenes Passwort','Bitte ändere das Startpasswort, bevor du weiterarbeitest.')+passwordForm();wirePassword();return;}
 if(section==='documents'){$('main').innerHTML=heading('Dokumente & Nummernkreise · '+esc(account.company.name),'Gestalte die Firmendokumente und richte die Nummernkreise ein.')+'<div id="documentSettings"></div>';mountDocumentSettings($('documentSettings'));
 }else if(section==='bexio'){
  $('main').innerHTML=heading('bexio · '+esc(account.company.name),'Gleiche Kunden mit bexio ab und übertrage Offerten, Aufträge und Lieferungen.')+'<div id="bexioSettings" data-ui-text></div>';
  mountBexio($('bexioSettings'));
 }else if(section==='filing'){
  $('main').innerHTML=heading('Projektablage · '+esc(account.company.name),'Lege fest, wo SchaltBase Dokumente und Bilder für deinen Betrieb ablegt.')+'<div id="filingSettings" data-ui-text></div>';
  mountFiling($('filingSettings'));
 }else if(section==='workshop'){$('main').innerHTML=heading(account.company?.internalWorkspace?'Eigene Werkstattvorlagen':'Werkstattvorlagen',account.company?.internalWorkspace?'Vorlagen für deinen Entwickler-Arbeitsplatz. Firmendaten bleiben getrennt.':'Gemeinsame Vorgaben und eigene Anpassungen pro Betrieb.')+'<div id="workshopEditor"></div>';workshopEditor=mountWorkshopEditor($('workshopEditor'));
 }else if(section==='demoRequests'&&developer()&&!account.support){
  $('main').innerHTML=heading('Demo-Anfragen','Anfragen bearbeiten, Testbetriebe einrichten und Laufzeiten verwalten.')+'<div id="demoInbox" data-ui-text></div>';
  mountDemoInbox($('demoInbox'),{esc,notify,companies:admin.companies,onCount:n=>{if(admin.pendingDemos!==n){admin.pendingDemos=n;navigation();}}});
 }else if(section==='businesses'){
  const showDriveTests=!account.support&&Array.isArray(admin.googleDriveTests);
  const columns=['Betrieb','Paket','Lizenz','Aktive Benutzerplätze',...(showDriveTests?['Google Drive']:[]),'Aktionen'];
  $('main').innerHTML=heading('Betriebe & Lizenzen','Pakete, Benutzer und Rechte verwalten. Die Werkzeugdaten der Firmen bleiben vom Entwickler-Arbeitsplatz getrennt.','<div class="demo-actions">'+button('Demo einrichten','demo-new')+button('Betrieb anlegen','company-new','','primary')+'</div>')+'<input class="search" id="search" placeholder="Betrieb suchen …" aria-label="Betrieb suchen">'
   +table(columns,admin.companies.map(c=>`<tr data-search="${esc(c.name.toLowerCase()+' '+(c.loginPrefix||'')+(c.planId===demoPlan.id?' demo':''))}"><td><strong translate="no">${esc(c.name)}</strong> ${c.loginPrefix?`<span class="login-badge" translate="no">${esc(c.loginPrefix)}</span>`:''}<small>${esc(c.profile.name||'Firmendaten noch leer')}</small>${c.loginPrefix?'':button('Firmenkürzel festlegen','company-prefix',c.id,'login-shortcut')}</td><td>${c.planId===demoPlan.id?'<span class="login-badge">Demo</span>':esc(termsFor(admin,c)?.name||admin.plans.find(p=>p.id===c.planId)?.name)}</td><td>${license(c)}<small>${c.startsOn} bis ${c.endsOn}</small>${trialDays(c)!==null?'<small>'+trialText(trialDays(c))+'</small>':''}</td><td>${admin.users.filter(u=>u.companyId===c.id&&u.enabled).length} / ${c.seats}<small>${admin.users.filter(u=>u.companyId===c.id).length} Konten insgesamt · ${admin.users.filter(u=>u.companyId===c.id&&!u.enabled).length} deaktiviert</small></td>
    ${showDriveTests?`<td>${driveTestButton(c)}</td>`:''}
    <td>${button('Betrieb öffnen','company-open',c.id)}${button('Betrieb bearbeiten','company-edit',c.id)}${account.support?'':button('VSAS-Katalog','vsas',c.id)}</td></tr>`),'business-table');
 }else if(section==='company'){
  const p=c.profile;$('main').innerHTML=heading('Firmendaten · '+esc(c.name),'Diese Angaben erscheinen auf Schemas, Dispositionen und Offerten. Leere Felder bleiben leer.')+`<div class="grid"><section class="card"><h2>Absender & Kontakt</h2><form id="profileForm">${Object.entries(profileFields).map(([k,l])=>field(k,l,p[k])).join('')}<label>Firmenlogo (PNG, JPEG oder WebP, max. 500 KB)<input type="file" id="logoFile" accept="image/png,image/jpeg,image/webp"></label>${p.logo?`<img class="company-logo" alt="Firmenlogo" src="${esc(p.logo)}">${check('removeLogo','Logo entfernen',false)}`:''}${noticeSettings(c)}<button class="primary">Firmendaten speichern</button></form></section><section><h2>So erscheint dein Absender</h2><div class="profile-preview">${p.logo?`<img class="company-logo" alt="Firmenlogo" src="${esc(p.logo)}">`:''}${esc(addressLines(p).join('\n'))||'<span class="muted">Noch keine Firmendaten hinterlegt.</span>'}</div><p class="muted small">Der interne Betriebsname wird nicht automatisch als Absender übernommen. Du oder der Plattformbetreiber könnt die Angaben ergänzen.</p>${companyTables(c)}</section></div>`;
  if(!developer())mountProofImage($('main').querySelector('.grid>section:last-child'),'stamp');
  wireDuration();
  $('profileForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),b=Object.fromEntries(Object.keys(profileFields).map(k=>[k,f.get(k)||'']));b.changeNoticeDays=f.get('noticeUnit')==='always'?0:Number(f.get('noticeAmount'))*(f.get('noticeUnit')==='weeks'?7:1);b.logo=f.has('removeLogo')?'':p.logo;try{const file=$('logoFile').files[0];if(file){if(file.size>500*1024)throw Error('Logo darf maximal 500 KB gross sein.');b.logo=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(file);});}await api('/company',{method:'PUT',body:b});await refreshAccount();render();notify('Firmendaten gespeichert. Geöffnete Werkzeuge neu laden, um die Angaben zu übernehmen.');}catch(error){notify(error.message);}};
 }else if(section==='users'){
  $('main').innerHTML=heading('Mitarbeitende · '+esc(c.name),'Benutzerkonten und Administratorrollen legt der Plattformbetreiber fest. Firmenadministratoren verwalten Projektleiter und Werkzeugrechte.',developer()?(c.loginPrefix?button('Benutzer anlegen','user-new','','primary'):button('Firmenkürzel festlegen','company-prefix',c.id,'primary')):'')+`<p class="muted">${c.loginPrefix?`<span class="login-badge" translate="no">${esc(c.loginPrefix)}</span> `:''}${users.filter(u=>u.enabled).length} von ${c.seats} Benutzerplätzen belegt · ${users.length} Konten insgesamt · ${users.filter(u=>!u.enabled).length} deaktiviert</p>`+table(['Mitarbeiter','Rolle','Status','Aktionen'],users.map(u=>`<tr><td><strong translate="no">${esc(u.name)}</strong><small translate="no">${esc(u.login||u.email)}</small></td><td>${roleLabel(u)}${signatureLabel(u)}</td><td>${userStatus(u)}<small data-ui-text>${u.session?'Angemeldet':'Abgemeldet'}</small></td><td>${button('Mitarbeiter bearbeiten','user-manage',u.id)}</td></tr>`),'portal-users-table portal-employees-table');
  const team=document.createElement('div');team.id='companyTeam';$('main').append(team);
  mountTeam(team,users,esc).catch(e=>team.textContent=e.message);
 }else if((section==='history'&&account.user.role==='admin')||(section==='audit'&&developer())){
  $('main').innerHTML=heading('Änderungsprotokoll',developer()?'Verwaltungs- und Speicheraktionen · Schweizer Zeit':'Letzte Änderungen in deinem Betrieb · Schweizer Zeit')+'<div id="activity"></div>';
  disposeActivity=mountActivity($('activity'),{users:developer()?admin.users:users,companies:developer()?admin.companies:null,table,esc,labelTables});
 }else if(section==='allUsers'){
  $('main').innerHTML=heading('Alle Benutzer','Du legst Zugänge an und gibst das Startpasswort persönlich weiter.',button('Benutzer anlegen','user-new','','primary'))+'<input class="search" id="search" placeholder="Name, Anmeldename oder Betrieb …" aria-label="Benutzer suchen">'+table(['Benutzer','Betrieb','Rolle / Status','Aktionen'],admin.users.map(u=>{const name=admin.companies.find(c=>c.id===u.companyId)?.name||'Plattform';return `<tr data-search="${esc((u.name+' '+(u.login||u.email)+' '+name).toLowerCase())}"><td><strong translate="no">${esc(u.name)}</strong><small translate="no">${esc(u.login||u.email)}</small></td><td>${esc(name)}</td><td>${roleLabel(u)}<small>${u.enabled?'Aktiv':'Deaktiviert'}${u.mustChangePassword?' · Startpasswort ändern':''}</small></td><td>${u.role==='developer'?'':button('Benutzer bearbeiten','user-manage',u.id)}</td></tr>`;}),'portal-users-table');
 }else if(section==='plans'){
  $('main').innerHTML=heading('Abomodelle','Öffentliche Preise für neue Abschlüsse. Bestehende Lizenzen bleiben unverändert. Rechnungen und Zahlungen erfolgen separat.',
   '<a class="tariff-link" href="/home.html#preise" target="_blank" rel="noopener">Preise auf der Homepage</a>')+
   `<form id="publicPrices" data-ui-text></form>
   <details class="tariff-internal"><summary>Interne Abomodelle</summary><p class="muted small">Diese Pakete erscheinen nicht auf der Homepage. Änderungen gelten für alle Betriebe mit dem jeweiligen internen Paket.</p>
   ${button('Internes Paket anlegen','plan-new')}<div class="cards">${admin.plans.filter(p=>p.id!==demoPlan.id).map(p=>`<section class="card"><h2 translate="no">${esc(p.name)}</h2><p>${p.seats} Benutzerplätze als Vorgabe</p><p class="muted">${p.modules.map(m=>modules[m]).join('<br>')}</p>${button('Paket bearbeiten','plan-edit',p.id)}</section>`).join('')}</div></details>`;
  mountPrices($('publicPrices'),admin.pricing,esc,async draft=>{
   const result=await api('/admin/pricing',{method:'PUT',body:draft});
   admin.pricing=result;notify('Preise veröffentlicht.');return result;
  });
 }else{
  $('main').innerHTML=heading('Mein Konto',esc(account.user.login||account.user.email))+'<div class="grid"><section class="card" style="max-width:560px"><h2>Passwort ändern</h2>'+passwordForm()+'</section></div>';
  wirePassword();
  const grid=$('main').querySelector('.grid');
  mountProofImage(grid,'signature');
  if(developer()&&account.company?.internalWorkspace)mountProofImage(grid,'stamp');
 }
 if(developer()&&c&&['company','users'].includes(section)){const panel=document.createElement('section');$('main').prepend(panel);supportPanelDispose=mountSupportPanel(panel);}
 labelTables();
 const search=$('search');if(search)search.oninput=()=>{for(const row of document.querySelectorAll('[data-search]'))row.hidden=!row.dataset.search.includes(search.value.toLowerCase());};
}
const roleNames={developer:'Entwickler',admin:'Firmenadministrator',member:'Mitarbeiter',projectLeader:'Projektleiter'};
function roleLabel(u){
 const codes=[u.costCenter,u.leaderNumber].filter(Boolean);
 return '<span data-ui-text>'+esc(roleNames[u.role])+'</span>'+(u.role==='projectLeader'&&codes.length?'<small translate="no">'+esc(codes.join(' · '))+'</small>':'');
}
function roleFields(u={role:'member'}){
 if(!developer()&&u.role==='admin')return '<input type="hidden" name="role" value="admin"><p>Firmenadministrator</p>';
 const roles=[['member','Mitarbeiter'],['projectLeader','Projektleiter']];
 if(developer())roles.push(['admin','Firmenadministrator']);
 const input=(key,label,example)=>`<label>${label}<input name="${key}" type="text" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="leaderHelp" placeholder="${example}" value="${esc(u[key])}"></label>`;
 return select('role','Rolle',roles,u.role)+`<fieldset class="full leader-fields" data-ui-text hidden>
 <legend>Projektleitung</legend><div class="grid">
 ${input('costCenter','Kostenstelle (optional)','ZH-0042')}${input('leaderNumber','Projektleiternummer (optional)','PL-07')}</div>
 <p class="muted small" id="leaderHelp">Beide Kennungen sind frei wählbar. Je Feld sind bis zu 64 Zeichen erlaubt, auch Buchstaben und Trennzeichen. Führende Nullen bleiben erhalten.</p>
 <p class="muted small">Die Rechte legst du pro Werkzeug fest.</p></fieldset>`;
}
function wireRole(){
 const form=$('editForm'),group=form.querySelector('.leader-fields');
 if(!group)return;
 const update=()=>{group.hidden=group.disabled=form.elements.role.value!=='projectLeader';};
 form.elements.role.addEventListener('change',update);update();
}
const roleData=f=>({role:f.get('role'),costCenter:projectCode(f.get('costCenter')||''),leaderNumber:projectCode(f.get('leaderNumber')||'')});
const userStatus=u=>`<span class="badge ${u.enabled?'':'off'}">${u.enabled?'Aktiv':'Deaktiviert'}</span>`;
function signatureLabel(u){
 if(!canPrepareSignature()||!u.enabled)return '';
 return `<small data-ui-text data-signature-user="${esc(u.id)}" data-signature-state="${u.signatureState}">${signatureStates[u.signatureState]||''}</small>`;
}
function manageSignature(id){
 const employee=users.find(u=>u.id===id);
 if(!canPrepareSignature()||!employee?.enabled)return;
 const own=id===account.user.id,canUse=permissionsFor(employee,account.company,account.plan).orders==='write';
 modal('Unterschrift',`<p translate="no"><strong>${esc(employee.name)}</strong> · ${esc(employee.login||employee.email)}</p>
  ${canUse?'':'<p data-ui-text>Zum Bestätigen und Unterschreiben benötigt diese Person Schreibrechte für Aufträge.</p>'}`,
  null,'',backToUser(id));
 const label=$('main').querySelector(`[data-signature-user="${CSS.escape(id)}"]`);
 mountProofImage($('fields'),own?'signature':'proposals',{employee,onChange(data){
  employee.signatureState=(own?data.proposal:data.id)?'pending':(own?data.id:data.active)?'active':'none';
  if(label){
   label.dataset.signatureState=employee.signatureState;
   label.textContent=signatureStates[employee.signatureState];
  }
 }});
}
function manageUser(id){
 const u=users.find(u=>u.id===id)||(developer()?admin.users.find(u=>u.id===id):null);
 if(!manager()||!u||u.role==='developer')return;
 managedUserId=id;
 const inCompany=users.some(user=>user.id===id),company=developer()?admin.companies.find(c=>c.id===u.companyId):selectedCompany();
 const option=(label,detail,action,target=id,cls='')=>button(`<span><strong>${label}</strong><small>${detail}</small></span><span aria-hidden="true">›</span>`,action,target,'user-management-action '+cls);
 modal(section==='allUsers'?'Benutzer bearbeiten':'Mitarbeiter bearbeiten',
  `<div class="user-management-summary"><div><h3 translate="no">${esc(u.name)}</h3><p translate="no">${esc(u.login||u.email)}</p><p class="muted">${roleLabel(u)} · ${esc(company?.name||'')}</p></div>${userStatus(u)}</div><div class="user-management-actions">`
  +(inCompany?option('Rechte bearbeiten','Rolle, Projektleiternummer und Werkzeugrechte festlegen.','user-edit')+option(u.enabled?'Deaktivieren':'Aktivieren',u.enabled?'Zugang sperren und den Lizenzplatz freigeben.':'Zugang wieder freigeben und einen Lizenzplatz belegen.','user-status'):option('Betrieb öffnen','Werkzeugrechte und Kontostatus im Betrieb verwalten.','company-open',u.companyId))
  +(inCompany&&u.enabled&&canPrepareSignature()?option('Unterschrift',id===account.user.id?'Eigene Unterschrift verwalten.':'Scan hochladen oder offenen Vorschlag zurückziehen.','user-signature'):'')
  +(inCompany&&u.session&&id!==account.user.id?option('Sitzung beenden',`${u.session.remembered?'Angemeldet bleiben · ':''}Letzte Aktivität · ${new Date(u.session.lastSeen).toLocaleString('de-CH')}`,'end-session'):'')
  +(developer()&&company?.loginPrefix?option('Anmeldename ändern','Das Firmenkürzel bleibt gleich.','user-login'):'')
  +(developer()?option('Passwort zurücksetzen','Ein neues Startpasswort festlegen oder erzeugen.','user-reset')+option('Benutzer entfernen','Konto endgültig entfernen. Firmendaten bleiben erhalten.','user-remove',id,'danger'):'')+'</div>',null);
}
const backToUser=id=>managedUserId===id?()=>manageUser(id):null;
function passwordForm(){return `<form id="passwordForm">${field('currentPassword','Aktuelles Passwort','','password',true)}${field('password','Neues Passwort (mindestens 12 Zeichen)','','password',true)}${field('confirm','Neues Passwort wiederholen','','password',true)}<button class="primary">Passwort ändern</button></form>`;}
function wirePassword(){$('passwordForm').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));try{if(f.password!==f.confirm)throw Error('Die neuen Passwörter stimmen nicht überein.');await api('/password',{method:'POST',body:f});location.replace('/login.html?changed=1');}catch(error){notify(error.message);}};}
function permissionFields(perms={}){return `<div class="grid">${Object.entries(permissionLabels).map(([k,l])=>!developer()&&!planAllows(account.plan,k)?`<label>${l}<select name="perm_${k}" disabled><option value="none">Im Paket nicht enthalten</option></select></label>`:select('perm_'+k,l,[['none','Kein Zugriff'],...(k==='planning'?[['own','Nur eigene Einsätze lesen'],['read','Teamplan lesen']]:[['read','Lesen']]),['write','Lesen und bearbeiten']],perms[k]??(k==='orders'?perms.offers:undefined)??(k==='customers'?(['cad','offers','heat','reports'].some(x=>perms[x]==='write')?'write':['cad','offers','heat','reports'].some(x=>perms[x]==='read')?'read':'none'):licenseModule(k)==='workshop'?perms.workshop:'none')??'none')).join('')}</div>`;}
const permissions=f=>Object.fromEntries(Object.keys(permissionLabels).map(k=>[k,f.get('perm_'+k)||'none']));
async function done(message){$('editor').close();await refreshAccount();await load();render();notify(message);}
function startPasswordFields(){return `<fieldset class="start-password"><legend>Startpasswort</legend>${select('passwordMode','Vergabe',[['custom','Selbst festlegen'],['random','Zufällig erzeugen']],'custom')}<div id="customPasswordFields"><label>Eigenes Startpasswort (mindestens 8 Zeichen)<input id="startPassword" name="password" type="password" minlength="8" maxlength="256" autocomplete="new-password" required></label><label class="check"><input id="showStartPassword" type="checkbox">Passwort anzeigen</label></div><p id="randomPasswordHint" class="muted small" hidden>Ein langes, zufälliges Passwort wird nach dem Speichern einmal angezeigt.</p><p class="muted small">Beim ersten Anmelden muss der Benutzer ein eigenes Passwort mit mindestens 12 Zeichen festlegen. Bis dahin bleiben die Werkzeuge gesperrt.</p></fieldset>`;}
function wireStartPassword(){
 const mode=$('editForm').elements.passwordMode,input=$('startPassword'),show=$('showStartPassword');
 mode.onchange=()=>{const custom=mode.value==='custom';$('customPasswordFields').hidden=!custom;$('randomPasswordHint').hidden=custom;input.disabled=!custom;input.required=custom;if(!custom){input.value='';input.type='password';show.checked=false;}};
 show.onchange=()=>{input.type=show.checked?'text':'password';};
}
const startPassword=f=>({passwordMode:f.get('passwordMode'),...(f.get('passwordMode')==='custom'?{password:f.get('password')}:{})});
function temporaryPassword(value,login){
 modal('Startpasswort – einmalige Anzeige',`<p>Gib dieses Passwort persönlich an den Benutzer weiter. Beim ersten Login muss er es ändern.</p><label>Anmeldename<input value="${esc(login)}" readonly autocomplete="off"></label><label>Startpasswort<input id="issuedPassword" class="password-value" value="${esc(value)}" readonly autocomplete="off"></label><button type="button" id="copyPassword">Passwort kopieren</button><p id="copyStatus" class="muted small" role="status"></p><p class="muted small">Nach dem Schliessen wird es nicht nochmals angezeigt.</p>`,null);
 $('copyPassword').onclick=async()=>{try{await navigator.clipboard.writeText($('issuedPassword').value);$('copyStatus').textContent='Passwort kopiert.';}catch{$('issuedPassword').select();$('copyStatus').textContent='Passwort markiert. Bitte über das Kontextmenü kopieren.';}};
}
$('portalNav').onclick=async e=>{const id=e.target.closest('[data-section]')?.dataset.section;if(!id)return;if(workshopEditor&&!workshopEditor.canLeave())return;section=id;history.replaceState(null,'','?section='+id);try{await load();render();if(compactNavigation.matches){setMenuOpen(false);const title=$('main').querySelector('h1');title?.setAttribute('tabindex','-1');title?.focus();}}catch(error){notify(error.message);}};
async function handleAction(e){const action=e.target.closest('[data-action]');if(!action)return;const {action:kind,id}=action.dataset;try{
 if(kind==='end-session'){
  const u=users.find(u=>u.id===id);
  modal('Sitzung beenden',`<p translate="no"><strong>${esc(u.name)}</strong></p><p>Jetzt abmelden? Das Konto bleibt aktiv und kann sich erneut anmelden.</p>`,async()=>{
   await api('/company/users/'+encodeURIComponent(id)+'/session',{method:'DELETE'});
   await done('Sitzung beendet.');
  },'Sitzung beenden',backToUser(id));
 }
 if(kind==='vsas'&&developer()&&!account.support){
  const company=admin.companies.find(c=>c.id===id);
  if(company)await vsasDialog({company,modal,esc});
 }
 if(kind==='drive-test')editDriveTest(action,id);
 if(kind==='user-manage')manageUser(id);
 if(kind==='user-signature')manageSignature(id);
 if(kind==='company-open'){await api('/session/company',{method:'POST',body:{companyId:id}});location.assign('/portal.html?section=users');}
 if(kind==='demo-new'||kind==='company-new'||kind==='company-edit'||kind==='company-prefix'){
  const c=admin.companies.find(c=>c.id===id)||{name:'',planId:'price:'+admin.pricing.packages[0].id,startsOn:swissDay(),endsOn:swissDay(new Date(Date.now()+30*86400000)),enabled:true,seats:admin.pricing.included};
  if(kind==='demo-new')Object.assign(c,{name:action.dataset.name||'',planId:demoPlan.id,endsOn:demoEnd(c.startsOn),seats:demoPlan.seats});
  modal('Betrieb & Lizenz',`<div class="grid">${field('name','Interner Betriebsname',c.name,'text',true)}${select('planId','Abomodell',licenceOptions(admin,c),c.planId)}${field('startsOn','Gültig ab',c.startsOn,'date',true)}${field('endsOn','Gültig bis einschliesslich',c.endsOn,'date',true)}${field('seats','Benutzerplätze',c.seats,'number',true)}${check('enabled','Betrieb freigeschaltet',c.enabled)}</div><section data-ui-text id="contract"></section>${prefixFields(c,esc)}`,async f=>{await api('/admin/companies',{method:'POST',body:{...(id?{id}:{}),...(action.dataset.request?{demoRequest:{id:Number(action.dataset.request),revision:Number(action.dataset.version)}}:{}),name:f.get('name'),...licenceData(),startsOn:f.get('startsOn'),endsOn:f.get('endsOn'),enabled:f.has('enabled'),...prefixData()}});await done('Betrieb und Lizenz gespeichert.');});
  const licenceData=wireLicence($('editForm'),admin,c,esc);
  if(action.dataset.request)$('editForm').elements.planId.disabled=true;
  const prefixData=wirePrefix($('editForm'),c,admin,esc);
  if(kind==='company-prefix')$('loginPrefix').focus();
 }
 if(kind==='plan-new'||kind==='plan-edit'){
  const p=admin.plans.find(p=>p.id===id)||{name:'',modules:[],seats:3};modal('Abomodell',field('name','Paketname',p.name,'text',true)+field('seats','Benutzerplätze als Vorgabe',p.seats,'number',true)+Object.entries(modules).map(([k,l])=>check(k,l,p.modules.includes(k))).join(''),async f=>{await api('/admin/plans',{method:'POST',body:{...(id?{id}:{}),name:f.get('name'),seats:Number(f.get('seats')),modules:Object.keys(modules).filter(k=>f.has(k))}});await done('Abomodell gespeichert.');});
 }
 if(kind==='user-new'){
  if(!admin.companies.length)throw Error('Zuerst einen Betrieb anlegen.');
  const companyField=section==='users'?`<input type="hidden" name="companyId" value="${esc(selectedCompany().id)}"><p class="full muted" translate="no">${esc(selectedCompany().name)}</p>`:
    select('companyId','Betrieb',admin.companies.map(c=>[c.id,c.name]),selectedCompany()?.id||admin.companies.find(c=>c.loginPrefix)?.id||admin.companies[0].id);
  modal('Benutzer anlegen',`<div class="grid">${field('firstName','Vorname','','text',true)}${field('lastName','Nachname','','text',true)}
    ${companyField}${roleFields()}</div>${loginFields()}
    <section id="newPermissions" data-ui-text></section>${startPasswordFields()}`,async f=>{
   const first=f.get('firstName').trim(),last=f.get('lastName').trim();
   if(!first||!last)throw Error('Vorname und Nachname eingeben.');
   const name=first+' '+last;
   const result=await api('/admin/users',{method:'POST',body:{name,...loginData(),companyId:f.get('companyId'),...roleData(f),permissions:newPermissions(),...startPassword(f)}});
   await done('Benutzer angelegt.');temporaryPassword(result.temporaryPassword,result.user.login);
  },'Benutzer anlegen');
  const loginData=wireLogin($('editForm'),admin,esc);
  const newPermissions=wireNewPermissions($('editForm'),admin,esc);
  wireRole();wireStartPassword();
 }
 if(kind==='user-login'){
  const u=admin.users.find(u=>u.id===id);
  modal('Anmeldename ändern',`<p translate="no"><strong>${esc(u.name)}</strong> · ${esc(u.login)}</p>${loginFields()}
    <p class="muted" data-ui-text>Bei einer Änderung wird das Konto auf allen Geräten abgemeldet. Das Passwort bleibt gleich.</p>`,async ()=>{
   await api('/admin/users/'+encodeURIComponent(id)+'/login',{method:'PATCH',body:{companyId:u.companyId,previous:u.login,...loginData()}});
   await done('Anmeldename gespeichert.');
  },'Speichern',backToUser(id));
  const loginData=wireLogin($('editForm'),admin,esc,u);
 }
 if(kind==='user-edit'){
  const u=users.find(u=>u.id===id);modal('Berechtigungen · '+u.name,roleFields(u)+`<p>Status: <strong>${u.enabled?'Aktiv':'Deaktiviert'}</strong>. Den Status änderst du unter «Mitarbeiter bearbeiten».</p>`+permissionFields(u.permissions)+(planAllows(account.plan,'planning')?'<p class="muted small" data-ui-text>Für den persönlichen Plan das Benutzerkonto unter «Einsatzplanung → Team verwalten» mit der Person verknüpfen.</p>':''),async f=>{if(!await checkTeam(u,roleData(f),users))return;await api('/company/users/'+id,{method:'PATCH',body:{...roleData(f),permissions:permissions(f)}});await done('Berechtigungen gespeichert.');},'Speichern',backToUser(id));wireRole();
 }
 if(kind==='user-status'){
  const u=users.find(u=>u.id===id);modal((u.enabled?'Deaktivieren':'Aktivieren')+' · '+u.name,`<p>${u.enabled?'Der Zugang wird gesperrt und der Lizenzplatz freigegeben. Firmendaten bleiben erhalten.':'Der Benutzer kann sich mit seinem bisherigen Passwort wieder anmelden und belegt einen Lizenzplatz.'}</p>`,async()=>{if(!await checkTeam(u,{enabled:!u.enabled},users))return;await api('/company/users/'+encodeURIComponent(id)+'/status',{method:'PATCH',body:{enabled:!u.enabled}});await done(u.enabled?'Benutzer deaktiviert.':'Benutzer aktiviert.');},u.enabled?'Deaktivieren':'Aktivieren',backToUser(id));
 }
 if(kind==='user-reset'){
  const u=admin.users.find(u=>u.id===id);modal('Passwort zurücksetzen',`<p>Neues Startpasswort für <strong translate="no">${esc(u.name)}</strong> (${esc(u.login||u.email)}). Bestehende Sitzungen werden beendet.</p>`+startPasswordFields(),async f=>{const result=await api('/admin/users/'+encodeURIComponent(id)+'/password',{method:'POST',body:startPassword(f)});await done('Startpasswort zurückgesetzt.');temporaryPassword(result.temporaryPassword,u.login);},'Startpasswort speichern',backToUser(id));wireStartPassword();
 }
 if(kind==='user-remove'){
  const u=admin.users.find(u=>u.id===id),company=admin.companies.find(c=>c.id===u.companyId);
  modal('Benutzer entfernen',`<p><strong translate="no">${esc(u.name)}</strong> (${esc(u.login||u.email)}) aus <strong>${esc(company?.name||'diesem Betrieb')}</strong> entfernen?</p><p>Der Zugang wird entfernt und alle laufenden Sitzungen werden beendet. Der Benutzer belegt danach keinen Lizenzplatz mehr.</p><p>Offerten, Projekte und Werkstattdaten bleiben für die Firma erhalten.</p><p class="muted small">Das Entfernen kann nicht rückgängig gemacht werden. Bei Bedarf kannst du ein neues Benutzerkonto anlegen.</p>`,async()=>{if(u.companyId===selectedCompany()?.id&&!await checkTeam(u,{enabled:false},users))return;await api('/admin/users/'+encodeURIComponent(id),{method:'DELETE'});await done('Benutzer entfernt. Der Lizenzplatz ist wieder frei.');},'Benutzer endgültig entfernen',backToUser(id));$('submitDialog').classList.add('danger');
 }
 }catch(error){notify(error.message);}}
$('main').onclick=handleAction;$('fields').onclick=handleAction;
if(!serverMode){$('main').textContent='Der Firmenzugang ist auf dieser Adresse noch nicht eingerichtet.';$('logout').hidden=true;}
else if(account){try{if(!account.user.mustChangePassword)await load();render();}catch(error){$('main').textContent=error.message;}}
