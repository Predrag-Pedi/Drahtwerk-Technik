import {changeNotice} from './change-notice.mjs';
import {availability} from './planning-availability.mjs';
import {initTrip,tripFields} from './planning-trip.mjs';
import {vehicleConflict,transfer} from './planning-resources.mjs';
import {teamFields,initProfile,currentRoster,sortControls} from './planning-team.mjs';
import {can} from './client.mjs';
import {icon} from './tool-icons.mjs';
import {swissDay} from './model.mjs';
import {weekday,firstOccurrence,kinds,fieldKinds,activities,activityKind,colours,conflicts,validateBooking,validColour,nextColour,darkInk,isAway,addDays,durationDays,beforeEntry,afterDeparture,availableOn,validDay} from './planning-model.mjs';
import {esc,fmt,personLabel,orderName,times,title} from './planning-view.mjs';
import {initRepeat,plannedText,repeatFields,shiftButtons} from './planning-repeat.mjs';
import {calendarOf,publicEvents} from './planning-hours.mjs';
import {confirmMessage,uiText} from '../ui/locale-text.mjs';

function overlapping(v,state,calendar) {
  const events=isAway(v.kind)?state.events:state.events.concat(publicEvents(calendar,v.staffIds));
  return conflicts(v,events,calendar.holidays).map(e=>{
    if(!e.weekdays&&!v.weekdays)return e;
    const date=firstOccurrence(v,calendar.holidays,e);
    return {...e,start:date,end:date};
  });
}
const $=id=>document.getElementById(id);
const option=(value,text,raw=false)=>`<option value="${esc(value)}"${raw?' translate="no"':''}>${esc(text)}</option>`;
export const heading=(id,label)=>`<div class="modal-head"><h2 id="${id}">${label}</h2><button type="button" data-close aria-label="Schliessen">${icon('x')}</button></div>`;
export function show(dialog) {
  if (!dialog.open) dialog.showModal();
  for (const b of dialog.querySelectorAll('[data-close]')) b.onclick=()=>dialog.close();
  dialog.oncancel=e=>{if (dialog.hasAttribute('aria-busy')) e.preventDefault();};
}
export async function submit(dialog,fn) {
  if (dialog.hasAttribute('aria-busy')) return;
  const error=dialog.querySelector('[role=alert]');
  error.textContent='';
  dialog.setAttribute('aria-busy','true');
  dialog.inert=true;
  try { await fn(); }
  catch (e) { error.textContent=e.message;error.scrollIntoView({block:'nearest'}); }
  finally { dialog.removeAttribute('aria-busy'); dialog.inert=false; }
}
function conflictDetails(overlaps,ids,staff) {
  return overlaps.length?'<b>Doppelbelegung</b>'+overlaps.map(e=>{
    const names=staff.filter(p=>ids.includes(p.id)&&e.staffIds.includes(p.id)).map(p=>p.name).join(', ');
    return `<div translate="no">${esc([names,fmt(e.start)+(e.end!==e.start?' – '+fmt(e.end):''),times(e),title(e)].filter(Boolean).join(' · '))}</div>`;
  }).join(''):'';
}
function searchRows(input,rows) {
  input.oninput=()=>{
    const term=input.value.toLocaleLowerCase().trim();
    for (const row of rows()) row.hidden=!row.textContent.toLocaleLowerCase().includes(term);
  };
}

function importTeam({state,save,available}) {
  const dialog=$('teamEditor');
  dialog.innerHTML=heading('teamTitle','Firmenbenutzer übernehmen')+`
    <form id="importForm">
      <div class="booking-body">
        <p>Wähle bestehende Konten für die Planung. Die Zugriffsrechte bleiben unverändert.</p>
        <input type="search" id="findAccount" placeholder="Benutzer suchen" aria-label="Benutzer suchen" autofocus>
        <label class="inline"><input type="checkbox" id="selectVisible">Alle sichtbaren auswählen</label>
        <div class="account-list">${available.map(a=>`<label class="inline"><input type="checkbox" name="account" value="${esc(a.id)}"><span translate="no">${esc(a.name)}</span></label>`).join('')}</div>
        <p role="alert"></p>
      </div>
      <div class="modal-foot"><button type="button" id="goBack">Zurück</button><button type="submit" class="primary"><span>Übernehmen</span><b id="selectedCount"></b></button></div>
    </form>`;
  show(dialog);
  $('goBack').onclick=()=>openTeam({state,save});
  const form=$('importForm'), all=$('selectVisible');
  const visible=()=>Array.from(form.querySelectorAll('label:not([hidden]) input[name=account]'));
  function count() {
    const chosen=form.querySelectorAll('[name=account]:checked').length;
    $('selectedCount').textContent=chosen;
    form.querySelector('[type=submit]').disabled=!chosen;
    const inputs=visible(), n=inputs.filter(e=>e.checked).length;
    all.checked=n>0&&n===inputs.length;
    all.indeterminate=n>0&&n<inputs.length;
    all.disabled=!inputs.length;
  }
  searchRows($('findAccount'),()=>form.querySelectorAll('.account-list label'));
  form.oninput=e=>{if (e.target!==all) count();};
  all.onchange=()=>{for(const el of visible()) el.checked=all.checked;count();};
  count();
  form.onsubmit=e=>{
    e.preventDefault();
    const userIds=new FormData(form).getAll('account');
    submit(dialog,async()=>{await save('import',null,null,{userIds});dialog.close();});
  };
}

export function openStaffFilter({staff,layout,resources},selected,persist) {
  const dialog=$('staffFilter');
  const chosen=selected?new Set(selected):null;
  const current=currentRoster(staff),former=staff.filter(p=>!current.includes(p));
  const rows=people=>people.map(p=>`<div class="sort-row"><label class="inline"><input type="checkbox" name="staff" value="${esc(p.id)}" ${!chosen||chosen.has(p.id)?'checked':''}>${personLabel(p)}</label>
    <button type="button" data-step="-1" aria-label="Nach oben">↑</button><button type="button" data-step="1" aria-label="Nach unten">↓</button>
    <button type="button" data-grab aria-label="Reihenfolge ändern">⠿</button></div>`).join('');
  dialog.innerHTML=heading('staffFilterTitle','Mitarbeitende filtern')+`
    <form id="staffFilterForm">
      <div class="booking-body">
        <p>Die Auswahl gilt nur für deinen Mitarbeiterplan. Im Lieferplan siehst du weiterhin alle freigegebenen Termine.</p>
        <div class="assignment-title">
          <label class="inline" ${resources.groups.length?'':'hidden'}><input id="grouped" type="checkbox" ${layout?.grouped?'checked':''}>Nach Gruppen anzeigen</label>
          <button type="button" id="sortNames">Alphabetisch sortieren</button>
        </div>
        <input id="staffSearch"  type="search" placeholder="Name oder Abteilung" aria-label="Mitarbeitende suchen" autofocus>
        <div class="assignment-title"><label class="inline"><input id="checkMatches" type="checkbox">Alle sichtbaren auswählen</label>
          <button type="button" id="clearStaff">Auswahl leeren</button></div>
        <div class="account-list">${rows(current)}
          ${former.length?`<details><summary>Frühere Mitarbeitende</summary>${rows(former)}</details>`:''}
          <p id="noStaffMatch" hidden>Keine Treffer</p>
        </div>
        <p role="alert"></p>
      </div>
      <div class="modal-foot"><button type="button" id="showEveryone">Alle Mitarbeitenden</button>
        <button type="submit" class="primary"><span>Auswahl speichern</span> <b id="staffCount"></b></button></div>
    </form>`;
  show(dialog);
  const form=$('staffFilterForm'),all=$('checkMatches'),search=$('staffSearch'),past=form.querySelector('details');
  const boxes=[...form.querySelectorAll('input[name=staff]')];
  const visible=()=>boxes.filter(box=>!box.closest('.sort-row').hidden&&(!past||past.open||!past.contains(box)));
  const selectedIds=()=>boxes.filter(b=>b.checked).map(b=>b.value);
  function update() {
    const shown=visible(),count=shown.filter(box=>box.checked).length,n=selectedIds().length;
    all.disabled=!shown.length;
    all.checked=count>0&&count===shown.length;
    all.indeterminate=count>0&&count<shown.length;
    $('staffCount').textContent=n;
    form.querySelector('[type=submit]').disabled=!n;
    $('noStaffMatch').hidden=!search.value||!!shown.length;
  }
  search.oninput=()=>{
    const term=search.value.toLocaleLowerCase().trim();
    for (const box of boxes) box.closest('.sort-row').hidden=!box.parentElement.textContent.toLocaleLowerCase().includes(term);
    if (past) {
      past.hidden=!past.querySelector('.sort-row:not([hidden])');
      past.open=!!term;
    }
    update();
  };
  if (past) past.ontoggle=update;
  all.onchange=()=>{for (const box of visible()) box.checked=all.checked;};
  form.onchange=update;
  $('clearStaff').onclick=()=>{for (const box of boxes) box.checked=false;update();};
  const getLayout=sortControls(form,past,layout);
  const apply=ids=>submit(dialog,async()=>{await persist(ids,getLayout());dialog.close();});
  $('showEveryone').onclick=()=>apply(null);
  form.onsubmit=event=>{
    event.preventDefault();
    const ids=selectedIds();
    if (ids.length) apply(ids.length===staff.length?null:ids);
  };
  update();
}

export function openTeam({state,save,id,onAdded}) {
  const dialog=$('teamEditor');
  const person=state.staff.find(p=>p.id===id);
  const taken=new Set(state.staff.filter(p=>p!==person).map(p=>p.userId));
  const available=(state.accounts||[]).filter(a=>!taken.has(a.id));
  const current=available.find(a=>a.id===person?.userId);
  const used=new Set(currentRoster(state.staff).filter(p=>p!==person).map(p=>p.colour));
  const colour=person?.colour||nextColour(used);
  const palette=[...new Set([...colours,...state.staff.map(p=>p.colour)])];
  dialog.innerHTML=heading('teamTitle','Team verwalten')+`
    <div class="team-body">
      ${state.staff.length && !onAdded?`<div class="team-list">
        <div class="team-search"><button type="button" data-person="" aria-pressed="${!person}">${icon('plus')}Mitarbeiter hinzufügen</button>
          ${state.staff.length>6?'<input id="findStaff" type="search" placeholder="Team durchsuchen" aria-label="Team durchsuchen">':''}</div>
        ${state.staff.map(p=>`<button type="button" data-person="${p.id}" aria-pressed="${p===person}">${personLabel(p)}${p.userId?`<span class="linked-user" title="Mit Benutzerkonto verknüpft">${icon('user')}</span>`:''}</button>`).join('')}</div>`:''}
      <form id="personForm">
        <h3>${person?'Mitarbeiter bearbeiten':'Mitarbeiter hinzufügen'}</h3>
        ${!person&&!onAdded&&available.length?`<button type="button" id="importTeam">${icon('clients')}Firmenbenutzer übernehmen <b>${available.length}</b></button>`:''}
        <label>Benutzerkonto<select name="userId" id="linkedUser">
          ${option('','Ohne Benutzerkonto · z. B. temporär')+available.map(a=>option(a.id,a.name,true)).join('')}
          ${person?.userId&&!current?option(person.userId,'Konto nicht aktiv'):''}</select></label>
        <p>Personen ohne Benutzerkonto haben keinen Zugriff. Die Firmenverwaltung vergibt die Rechte für bestehende Konten.</p>
        <label>Name<input name="name" required maxlength="160" autocomplete="off" value="${esc(person?.name)}"></label>
        <label>Funktion oder Abteilung<input name="role" maxlength="80" placeholder="z. B. Werkstatt" value="${esc(person?.role)}"></label>
        ${teamFields(person)}
        <fieldset class="swatches"><legend>Farbe im Plan</legend>
          ${palette.map(c=>`<label style="--person:${c};--ink:${darkInk(c)?'#000':'#fff'}" title="${c}"><input type="radio" name="colour" value="${c}" aria-label="${c}" ${c===colour?'checked':''}>${icon('check')}</label>`).join('')}
        </fieldset>
        <div class="custom-colour"><label for="customColour">Eigene Farbe</label><input type="color" id="customColour" value="${colour}">
          <input type="text" id="hexCode" value="${colour}" maxlength="7" aria-label="Farbcode" pattern="#[a-fA-F0-9]{6}" required>
          <span id="colourUsed"></span>
        </div>
        ${person?`<div class="departure">
          <label class="inline"><input id="leaving" type="checkbox" ${person.active?'':'checked'}>Austritt festlegen</label>
          <div id="departureFields">
            <label>Letzter Arbeitstag<input id="lastDay" type="date" min="1000-01-01" max="9998-12-31" value="${person.lastDay||''}"></label>
            <p>Der letzte Arbeitstag zählt noch mit. Frühere Einsätze bleiben erhalten.</p>
            <div id="departureConflicts" hidden></div>
          </div>
        </div>`:''}
        <p role="alert"></p>
        <div class="modal-foot"><button type="button" data-close>Schliessen</button><button type="submit" class="primary">Speichern</button></div>
      </form>
    </div>`;
  if(id)changeNotice(dialog.querySelector('.modal-head').nextElementSibling,'planning','planningStaff:'+id);
  show(dialog);
  if ($('importTeam')) $('importTeam').onclick=()=>importTeam({state,save,available});
  const list=dialog.querySelector('.team-list');
  if (list&&person) {
    const active=list.querySelector('button[aria-pressed=true]');
    list.scrollTop=active.getBoundingClientRect().top-list.getBoundingClientRect().top-list.querySelector('.team-search').offsetHeight;
  }
  if ($('findStaff')) searchRows($('findStaff'),()=>dialog.querySelectorAll('.team-list>button'));
  for (const b of dialog.querySelectorAll('[data-person]')) b.onclick=()=>openTeam({state,save,id:b.dataset.person});
  const profile=initProfile(person,state,save,next=>{state=next;});
  const form=$('personForm'), name=form.elements.namedItem('name'), user=$('linkedUser');
  if (person) {
    const leaving=$('leaving'),last=$('lastDay'),issues=$('departureConflicts');
    function previewDeparture() {
      $('departureFields').hidden=last.disabled=!leaving.checked;
      last.required=leaving.checked&&!!(person.active||person.lastDay);
      const later=leaving.checked&&validDay(last.value)?state.events.filter(e=>
        e.staffIds.includes(id)&&afterDeparture(e,last.value)).sort((a,b)=>a.start.localeCompare(b.start)):[];
      issues.hidden=!later.length;
      form.querySelector('[type=submit]').disabled=!!later.length;
      issues.innerHTML='<p>Bitte zuerst die Einsätze nach dem letzten Arbeitstag anpassen.</p>'+later.map((e,i)=>
        `<button type="button" data-later="${i}">${icon('calendar')}<span translate="no">${esc([e.start,e.end!==e.start?'– '+e.end:'',title(e)].filter(Boolean).join(' '))}</span></button>`).join('');
      issues.onclick=e=>{
        const button=e.target.closest('[data-later]');
        if (!button) return;
        // Keep the unsaved last day and other staff fields while reassigning a job.
        openBooking({state,event:later[button.dataset.later],writable:true,save:async(...args)=>{
          const result=await save(...args);
          state=result;
          previewDeparture();
          return result;
        }});
      };
    }
    leaving.onchange=()=>{
      if (leaving.checked&&!last.value) last.value=addDays(swissDay(),-1);
      previewDeparture();
    };
    last.oninput=previewDeparture;
    previewDeparture();
  }
  user.value=person?.userId||'';
  let manual=name.value;
  function syncUser() {
    if (!name.readOnly) manual=name.value;
    name.readOnly=!!user.value;
    name.value=available.find(a=>a.id===user.value)?.name||manual;
  }
  user.onchange=syncUser;
  syncUser();
  const picker=$('customColour'),hex=$('hexCode');
  function choose(value) {
    if (!validColour(value)) return;
    picker.value=value.toLowerCase();
    hex.value=picker.value;
    for (const radio of form.querySelectorAll('[name=colour]')) radio.checked=radio.value===picker.value;
    $('colourUsed').textContent=used.has(picker.value)?'Bereits verwendet':'';
  }
  form.querySelector('.swatches').onchange=e=>choose(e.target.value);
  picker.oninput=()=>choose(picker.value);
  hex.oninput=()=>choose(hex.value);
  choose(colour);
  form.onsubmit=event=>{
    event.preventDefault();
    const data=new FormData(form);
    const active=!person||!$('leaving').checked;
    const value={userId:user.value,name:name.value,role:data.get('role'),colour:picker.value,active,lastDay:active?'':$('lastDay').value};
    if (person && value.userId && value.userId!==person.userId && state.events.some(e=>e.staffIds.includes(person.id)) &&
      !confirmMessage('Auch bisherige Einsätze mit diesem Konto verknüpfen?')) return;
    submit(dialog,async()=>{
      const next=await save('staff',person,{...value,...profile()});
      if (onAdded) onAdded(next,next.savedId);
      dialog.close();
    });
  };
}

export function bookingCopy(event) {
  const copy={...event,linked:false,copy:true,vehicleId:'',statusId:''};
  delete copy.id;
  delete copy.revision;
  return copy;
}

export function openBooking({state,save,event,writable,defaults,moved}) {
  const dialog=$('editor'), draft=moved?{...event,...moved}:event||defaults,calendar=calendarOf(state);
  const orderAccess=can('orders'), orderWrite=can('orders',true);
  const existing=event?.revision>0;
  const orderOptions=state.orders.filter(o=>o.status!=='cancelled'||o.id===draft.orderId);
  const canPick=orderAccess&&!event?.linked;
  dialog.innerHTML=heading('editorTitle',!writable?'Einsatzdetails':event?'Einsatz bearbeiten':draft.copy?'Einsatz kopieren':'Neu einplanen')+`
    <form id="bookingForm">
    <div class="booking-body">
      <section class="dispatch-section" id="bookingDeliveries" data-ui-text hidden></section>
      <fieldset class="fields" ${writable?'':'disabled'}>
        <label id="orderSearchField" class="wide" hidden>Auftrag suchen<input id="orderSearch" type="search" placeholder="Nummer oder Projekt"></label>
        <label id="kindField">Einsatzart<select id="kind" ${event?.linked?'disabled':''}>${Object.entries(kinds).map(([k,v])=>option(k,v)).join('')}</select></label>
        <label id="orderField" ${!orderAccess&&!draft.orderId?'hidden':''}>Auftrag<select id="order" ${!canPick?'disabled':''}>
          ${option('','Ohne Auftrag')+orderOptions.map(o=>option(o.id,orderName(o),true)).join('')}
          ${!orderAccess&&draft.orderId?option(draft.orderId,orderName(draft),true):''}</select>
        </label>
        <label class="wide" id="plantField">Anlage<select id="plantId"></select></label>
        <div class="wide order-source">
          <a id="orderLink" hidden>Auftrag öffnen ${icon('up')}</a>
          <label class="inline" id="syncLabel" hidden><input type="checkbox" id="sync">Lieferdatum im Auftrag verwenden</label>
          <p id="sourceHint"></p>
          <button id="existing" type="button" hidden>Bestehende Lieferung öffnen</button>
        </div>
        <label id="activityField">Tätigkeit<select id="activity">
          ${event?.linked?'':option('','Freie Bezeichnung')}
          ${Object.entries(activities).filter(([key])=>!event?.linked||activityKind(key)==='delivery').map(([key,name])=>option(key,name)).join('')}
        </select></label>
        <label id="jobField">Bezeichnung<input id="jobTitle" maxlength="150" placeholder="Projekt oder Tätigkeit" value="${esc(isAway(draft.kind)&&draft.title===kinds[draft.kind]?'':draft.title)}"></label>
        <label>Von<input type="date" id="start" required value="${draft.start}" min="1000-01-01" max="9998-12-31"></label>
        <label>Bis<input type="date" id="end" required value="${draft.end}" min="${draft.start}" max="9998-12-31"></label>
        ${writable&&!event?.linked?`<div class="wide day-stepper" id="duration">
          <span><b id="durationCount"></b> <span id="durationUnit"></span></span>
          <button id="shorter" type="button" aria-label="Einen Tag kürzer">−</button>
          <button id="longer" type="button" aria-label="Einen Tag länger">+</button>
        </div>`:''}
        ${repeatFields(draft,calendar,writable)}
        <div class="wide repeat-actions">
          <label class="inline"><input type="checkbox" id="wholeDay" ${draft.from?'':'checked'}>Ganztägig</label>
          ${writable?'<button type="button" data-portion="am">Vormittag</button><button type="button" data-portion="pm">Nachmittag</button>':''}
        </div>
        <label id="fromLabel"><span id="fromTitle">Beginn</span><input type="time" id="from" value="${draft.from||'08:00'}"></label>
        <label id="toLabel">Ende<input type="time" id="to" value="${draft.to||'12:00'}"></label>
        <p class="wide" id="timeHint" hidden>Die Uhrzeit gilt an jedem gewählten Tag.</p>
        ${tripFields(state,draft)}
        <div class="wide">
          <div class="assignment-title"><strong>Mitarbeitende</strong>${writable&&!$('teamEditor').open?'<button type="button" id="newPerson">+ Mitarbeiter hinzufügen</button>':''}</div>
          <div id="assignmentFilter" hidden>
            <input id="findAssignee" type="search" placeholder="Name oder Abteilung" aria-label="Mitarbeitende suchen">
            <button type="button" id="showSelected" aria-pressed="false"><span>Ausgewählt</span> <b id="selectedStaff"></b></button>
          </div>
          ${writable?'<label class="inline" id="onlyFreeLabel"><input id="onlyFree" type="checkbox">Nur verfügbare Mitarbeitende <b id="freeNumber"></b></label>':''}
          <p id="noStaffFound" hidden>Keine Treffer</p>
          <div id="assign"></div>
          <p id="assignHint"></p>
          <p id="plannedHours"></p>
          <div id="conflicts" role="status" hidden></div>
          <label id="agreement" class="inline" hidden><input type="checkbox" id="allow">Trotz Doppelbelegung einplanen</label>
        </div>
        <label class="wide"><span id="placeTitle">Einsatzort</span><input id="place" maxlength="200" value="${esc(draft.location)}"></label>
        <label class="wide">Notizen<textarea id="notes" maxlength="2000" rows="2">${esc(draft.notes)}</textarea></label>
      </fieldset>
      <p role="alert"></p>
    </div>
    <div class="modal-foot">
      ${writable&&existing&&(!event.orderId||orderAccess)?'<button type="button" id="duplicate">Kopieren</button>':''}
      ${writable&&existing?`<button type="button" id="remove" class="danger">${event.linked?'Zuteilung entfernen':'Löschen'}</button>`:''}
      <button type="button" data-close>${writable?'Abbrechen':'Schliessen'}</button>
      ${writable?'<button class="primary" type="submit">Speichern</button>':''}
    </div>
    </form>`;
  const form=$('bookingForm');
  $('kind').value=draft.kind;
  const activity=$('activity');
  activity.value=draft.activity||(draft.kind==='delivery'?'delivery':'');
  $('order').value=draft.orderId||'';
  $('orderSearch').oninput=()=>{
    const term=$('orderSearch').value.toLocaleLowerCase().trim();
    for (const item of $('order').options) item.hidden=Boolean(item.value&&!item.selected&&!item.textContent.toLocaleLowerCase().includes(term));
  };
  const staffIds=()=>Array.from($('assign').querySelectorAll(':checked'),el=>el.value);
  const people=new Map(state.staff.map(p=>[p.id,p]));
  const order=()=>state.orders.find(o=>o.id===$('order').value);
  const trip=initTrip(state,draft,order,writable);
  const delivery=()=>state.events.find(e=>e.linked&&e.orderId===$('order').value);
  let selectedOnly=false,freeIds=null;
  function filterAssignees() {
    const n=staffIds().length;
    if (!n) selectedOnly=false;
    $('selectedStaff').textContent=n;
    $('showSelected').disabled=!n;
    $('showSelected').setAttribute('aria-pressed',String(selectedOnly));
    const term=$('findAssignee').value.trim().toLocaleLowerCase();
    const rows=$('assign').querySelectorAll('label');
    for (const row of rows) {
      const box=row.querySelector('input');
      const pastEnd=!box.checked&&!availableOn(people.get(box.value),$('start').value);
      const unavailable=$('onlyFree')?.checked&&freeIds&&!freeIds.has(box.value);
      row.hidden=pastEnd||unavailable&&!box.checked||(selectedOnly?!box.checked:!row.textContent.toLocaleLowerCase().includes(term));
    }
    $('noStaffFound').hidden=!term||!!$('assign').querySelector('label:not([hidden])');
  }
  $('showSelected').onclick=()=>{
    selectedOnly=!selectedOnly;
    $('findAssignee').value='';
    filterAssignees();
  };
  $('findAssignee').oninput=()=>{selectedOnly=false;filterAssignees();};
  function choices(ids) {
    $('assignmentFilter').hidden=!writable||state.staff.length<7;
    $('findAssignee').value='';
    selectedOnly=false;
    const visible=state.staff.filter(p=>(p.active||p.lastDay||draft.staffIds.includes(p.id))&&(writable||ids.includes(p.id)));
    visible.sort((a,b)=>Number(ids.includes(b.id))-Number(ids.includes(a.id)));
    $('assign').innerHTML=visible.map(p=>
      `<label><input type="checkbox" value="${p.id}" ${ids.includes(p.id)?'checked':''}>${personLabel(p)}</label>`).join('');
    filterAssignees();
  }
  choices(draft.staffIds);
  const changed=()=>{$('allow').checked=false;update();};
  const personalCalendar=()=>{
    const ids=staffIds();
    return ids.length===1&&people.get(ids[0])?.week?{...calendar,week:people.get(ids[0]).week}:calendar;
  };
  const repeat=initRepeat(draft,calendar,writable,changed,personalCalendar);
  const portions=shiftButtons(personalCalendar,changed);
  function value(strict=false) {
    const linked=$('sync').checked, full=$('wholeDay').checked;
    return repeat({...trip.read($('kind').value),title:$('jobTitle').value,kind:$('kind').value,activity:activity.value,orderId:$('order').value,linked,
      start:$('start').value,end:linked?$('start').value:$('end').value,from:full?'':$('from').value,to:full?'':$('to').value,
      staffIds:staffIds(),location:$('place').value,notes:$('notes').value},strict);
  }


  function updateSource() {
    const away=isAway($('kind').value);
    if (away) $('order').value='';
    trip.source();
    const selected=order(), scheduled=delivery();
    const isDelivery=$('kind').value==='delivery';
    $('activityField').hidden=!isDelivery&&$('kind').value!=='work';
    $('jobField').classList.toggle('wide',$('activityField').hidden);
    const attached=event?.linked;
    $('orderSearchField').hidden=away||!canPick||!writable||orderOptions.length<12;
    $('orderField').hidden=away || !orderAccess&&!draft.orderId;
    $('orderLink').hidden=!selected;
    if (selected) $('orderLink').href='/auftraege.html?id='+encodeURIComponent(selected.id);
    const alreadyPlanned=isDelivery&&scheduled?.revision>0&&!event;
    $('existing').hidden=!alreadyPlanned;
    $('existing').onclick=()=>openBooking({state,save,event:scheduled,writable,defaults});
    const eligible=!draft.copy&&!event&&isDelivery&&selected&&!selected.deliveryOnHold&&!alreadyPlanned&&(orderWrite||selected.deliveryDate);
    $('syncLabel').hidden=!eligible;
    $('sync').checked=Boolean(attached || eligible&&!draft.fromFinder);
    updateDate();
  }
  function updateDate() {
    const linked=$('sync').checked, selected=order(), booked=delivery();
    if (linked && !moved && selected?.deliveryDate) $('start').value=selected.deliveryDate;
    $('start').disabled=linked&&!orderWrite;
    $('end').disabled=linked;
    if (linked || $('end').value<$('start').value) $('end').value=$('start').value;
    $('sourceHint').textContent=linked
      ? orderWrite?'Beim Speichern gilt das Lieferdatum auch im Auftrag.':'Das Lieferdatum kommt aus dem Auftrag.'
      : selected?.deliveryOnHold && $('kind').value==='delivery'?'Bitte das Lieferdatum im Auftrag wieder eintragen.'
      : booked && $('kind').value==='delivery'?'Dieser Auftrag hat bereits einen Liefertermin. Ein weiterer Termin bleibt unabhängig.':'';
    update();
  }
  function update() {
    const v=value();
    $('bookingDeliveries').hidden=!event||event.kind!=='delivery'||v.kind!==event.kind||
      v.orderId!==event.orderId||(orderAccess&&(v.plantId||'')!==(event.plantId||''));
    $('fromLabel').hidden=$('toLabel').hidden=$('wholeDay').checked;
    $('from').disabled=$('to').disabled=$('wholeDay').checked;
    $('timeHint').hidden=$('wholeDay').checked||v.start===v.end;
    $('end').min=v.start;
    $('jobTitle').required=!v.orderId&&!v.activity&&!isAway(v.kind);
    $('jobTitle').placeholder=isAway(v.kind)?kinds[v.kind]:order()?.project||(!orderAccess&&draft.project)||activities[v.activity]||'Projekt oder Tätigkeit';
    if ($('duration')) {
      const n=durationDays(v);
      $('duration').hidden=!!v.weekdays||v.linked||!Number.isFinite(n)||n<1;
      $('durationCount').textContent=n;
      $('durationUnit').textContent=n===1?'Tag':'Tage';
      $('shorter').disabled=n<=1;
      $('longer').disabled=v.end>='9998-12-31';
    }
    if(writable){
      const result=availability({...v,id:event?.id},state.staff,state.events,calendar);
      freeIds=result?new Set(result.free.map(x=>x.person.id)):null;
      $('onlyFreeLabel').hidden=!result;
      $('freeNumber').textContent=result?freeIds.size:'';
    }
    filterAssignees();
    const blocked=trip.check({...v,id:event?.id},calendar);
    const early=v.staffIds.some(id=>beforeEntry(v,people.get(id)?.firstDay));
    const outside=v.staffIds.some(id=>afterDeparture(v,people.get(id)?.lastDay));
    $('assignHint').classList.toggle('over-limit',outside||early);
    $('assignHint').textContent=early?'Der Einsatz liegt vor dem Eintritt einer ausgewählten Person.':outside?'Der Einsatz liegt nach dem letzten Arbeitstag einer ausgewählten Person.':
      v.staffIds.length?'':fieldKinds.includes(v.kind)?'Die Zuteilung ist auch später möglich.':'Mindestens eine Person auswählen.';
    if (writable) form.querySelector('[type=submit]').disabled=outside||early||blocked;
    portions();
    $('plannedHours').innerHTML=plannedText(v,calendar);
    const overlaps=overlapping({...v,id:event?.id},state,calendar);
    $('conflicts').hidden=!overlaps.length;
    $('agreement').hidden=!overlaps.length||!writable;
    $('allow').required=!!overlaps.length&&writable;
    if (!overlaps.length) $('allow').checked=false;
    $('conflicts').innerHTML=conflictDetails(overlaps,v.staffIds,state.staff);
  }
  if (writable) {
    if ($('duration')) for(const [id,n] of [['shorter',-1],['longer',1]]) $(id).onclick=()=>{
      $('end').value=addDays($('end').value,n);
      $('allow').checked=false;
      update();
    };
    if ($('newPerson')) $('newPerson').onclick=()=>openTeam({state,save,onAdded:(next,id)=>{
      state={...state,staff:next.staff,events:next.events,accounts:next.accounts,resources:next.resources};
      people.set(id,next.staff.find(p=>p.id===id));
      Object.assign(calendar,calendarOf(state));
      choices([...staffIds(),id]);
      $('allow').checked=false;
      update();
    }});
    $('weight').oninput=update;
    let lastStart=draft.start;
    form.onchange=({target})=>{
      if (target.id==='allow') return;
      $('allow').checked=false;
      if (target.id==='start'&&$('start').value && ($('sync').checked||$('end').value===lastStart||$('end').value<$('start').value)) $('end').value=$('start').value;
      if (target===activity) {
        const kind=activityKind(activity.value);
        if ($('kind').value!==kind) {
          $('kind').value=kind;
          updateSource();
        } else update();
      } else if (target.id==='kind') {
        activity.value=target.value==='delivery'?'delivery':'';
        updateSource();
      } else if (target.id==='order') updateSource();
      else if (target.id==='sync') {
        if(!target.checked&&order()?.deliveryDate&&$('start').value===order().deliveryDate)
          $('start').value=$('end').value=draft.start;
        updateDate();
      }
      else if (!['jobTitle','place','notes'].includes(target.id)) update();
      lastStart=$('start').value;
    };
    $('wholeDay').onchange=()=>{
      if($('wholeDay').checked||event?.from)return;
      const s=personalCalendar().week[weekday($('start').value)];
      if(s){$('from').value=s.from;$('to').value=s.pause||s.to;}
    };
    if ($('duplicate')) $('duplicate').onclick=()=>{
      openBooking({state,save,writable,defaults:bookingCopy(event)});
      dialog.scrollTop=0;
    };
    if (existing) $('remove').onclick=()=>{
      const question=event.weekdays?'Die ganze Serie für alle zugeteilten Personen löschen?':event.linked?'Zuteilung, Uhrzeiten und Notizen entfernen? Der Liefertermin im Auftrag bleibt erhalten.':'Diesen Einsatz für alle zugeteilten Personen löschen?';
      if (confirmMessage(uiText(question)+' ' +uiText('30 Tage im Papierkorb der Firma.'))) submit(dialog,async()=>{await save('events',event,null);dialog.close();});
    };
  }
  form.onsubmit=e=>{
    e.preventDefault();
    if (!writable) return;
    submit(dialog,async()=>{
      const v=validateBooking(value(true),state.staff,event,calendar.holidays);
      await save('events',event,v,{orderRevision:order()?.revision,allowOverlap:$('allow').checked});
      dialog.close();
    });
  };
  updateSource();
  if(event?.kind==='delivery'&&event.orderId&&(orderAccess||state.myStaffId&&event.staffIds.includes(state.myStaffId))){
    const root=$('bookingDeliveries');
    import('./deliveries.mjs').catch(()=>import('/order-modules/platform/deliveries.mjs')).then(m=>m.bookingDeliveries(root,event,state)).catch(error=>{
      root.textContent='Lieferscheine konnten nicht geladen werden. '+error.message;
    });
  }
  if(event?.id)changeNotice(dialog.querySelector('form'),'planning','planningEvents:'+event.id);
  show(dialog);
}

export async function adjustBooking({state,save,event,range,staffId,targetId=staffId,copy=false}) {
  if(targetId!==staffId||copy)return reassign({state,save,event,range,staffId,targetId,copy});
  const value={...event,...range},calendar=calendarOf(state);
  const orderRevision=state.orders.find(o=>o.id===event.orderId)?.revision;
  if(vehicleConflict(value,state.events,calendar.holidays))throw Error('Fahrzeug ist für diesen Zeitraum bereits reserviert.');
  const persist=(onlyStaffId,allowOverlap)=>save('events',event,value,{onlyStaffId,allowOverlap,orderRevision});
  const group=event.staffIds.length>1;
  if (!group&&!event.linked&&!overlapping(value,state,calendar).length) return persist('',false);

  const split=group&&!fieldKinds.includes(event.kind);
  const person=state.staff.find(p=>p.id===staffId);
  const dialog=$('adjustDialog');
  dialog.innerHTML=heading('adjustTitle','Einsatz anpassen')+`
    <form id="adjustForm">
      <div class="booking-body">
        <strong translate="no">${esc(title(event))}</strong>
        <p translate="no">${fmt(range.start)}${range.start===range.end?'':' – '+fmt(range.end)}</p>
        ${split?`<label class="inline"><input type="checkbox" id="wholeTeam">Für alle zugeteilten Personen ändern</label>
          <p id="singleName"><span>Nur für</span> <b translate="no">${esc(person.name)}</b></p>`:
          group?'<p>Der Termin verschiebt sich für alle zugeteilten Personen.</p>':''}
        ${event.linked?'<p>Beim Speichern gilt das Lieferdatum auch im Auftrag.</p>':''}
        <div id="dragConflicts" role="status"></div>
        <label class="inline" id="dragAgreement"><input type="checkbox" id="dragAllow">Trotz Doppelbelegung einplanen</label>
        <p role="alert"></p>
      </div>
      <div class="modal-foot">
        <button type="button" data-close>Abbrechen</button>
        <button type="submit" class="primary">Speichern</button>
      </div>
    </form>`;
  const single=()=>split&&!$('wholeTeam').checked;
  function update() {
    const staffIds=single()?[staffId]:event.staffIds;
    const overlaps=overlapping({...value,staffIds},state,calendar);
    if (split) $('singleName').hidden=!single();
    $('dragConflicts').innerHTML=conflictDetails(overlaps,staffIds,state.staff);
    $('dragAgreement').hidden=$('dragConflicts').hidden=!overlaps.length;
    $('dragAllow').required=!!overlaps.length;
    $('dragAllow').checked=false;
  }
  if (split) $('wholeTeam').onchange=update;
  $('adjustForm').onsubmit=e=>{
    e.preventDefault();
    submit(dialog,async()=>{
      await persist(single()?staffId:'',$('dragAllow').checked);
      dialog.close();
    });
  };
  update();
  show(dialog);
}

function reassign({state,save,event,range,staffId,targetId,copy}) {
  const dialog=$('adjustDialog'),calendar=calendarOf(state);
  const person=id=>esc(state.staff.find(p=>p.id===id)?.name);
  const mayCopy=!event.orderId||can('orders');
  const shifted=event.start!==range.start,shared=fieldKinds.includes(event.kind);
  dialog.innerHTML=heading('adjustTitle','Einsatz anpassen')+`
    <form id="transferForm"><div class="booking-body">
      <strong translate="no">${esc(title(event))}</strong>
      <p translate="no">${person(staffId)} → ${person(targetId)}</p>
      <div class="transfer-options">
        <label class="inline"><input type="radio" name="mode" value="move">Einsatz verschieben</label>
        ${mayCopy?'<label class="inline"><input type="radio" name="mode" value="copy">Einsatz kopieren</label>':''}
        ${staffId!==targetId?'<label class="inline"><input type="radio" name="mode" value="add">Zum Einsatz hinzufügen</label>':''}
      </div>
      <p id="transferDate" translate="no"></p><p id="transferInfo"></p>
      <div id="dragConflicts" role="status"></div>
      <label class="inline" id="dragAgreement"><input type="checkbox" id="dragAllow">Trotz Doppelbelegung einplanen</label>
      <p role="alert"></p>
    </div><div class="modal-foot"><button type="button" data-close>Abbrechen</button>
      <button type="submit" class="primary">Speichern</button></div></form>`;
  const form=$('transferForm'),mode=form.elements.mode,ok=form.querySelector('[type=submit]');
  mode.value=copy&&mayCopy?'copy':'move';
  const read=()=>transfer(event,staffId,targetId,range,mode.value);
  function preview(){
    const error=form.querySelector('[role=alert]');
    ok.disabled=true;
    error.textContent=$('transferDate').textContent=$('transferInfo').textContent='';
    $('dragAgreement').hidden=$('dragConflicts').hidden=true;
    $('dragAllow').checked=$('dragAllow').required=false;
    try{
      const value=read();
      $('transferDate').textContent=fmt(value.start)+(value.end===value.start?'':' – '+fmt(value.end));
      $('transferInfo').textContent=mode.value==='add'?'Der bisherige Termin bleibt bestehen.':
        mode.value==='copy'?'Die Kopie ist unabhängig. Fahrzeug und Lieferstatus werden nicht übernommen.':
        event.linked&&shifted?'Beim Speichern gilt das Lieferdatum auch im Auftrag.':
        shifted&&shared&&event.staffIds.length>1?'Der Termin verschiebt sich für alle zugeteilten Personen.':'';
      validateBooking(value,state.staff,mode.value==='copy'?null:event,calendar.holidays);
      if(vehicleConflict(value,state.events,calendar.holidays))throw Error('Fahrzeug ist für diesen Zeitraum bereits reserviert.');
      const clashes=overlapping(value,state,calendar);
      $('dragAgreement').hidden=$('dragConflicts').hidden=!clashes.length;
      $('dragAllow').required=!!clashes.length;
      $('dragConflicts').innerHTML=conflictDetails(clashes,value.staffIds,state.staff);
      ok.disabled=false;
    }catch(e){error.textContent=e.message;}
  }
  form.onchange=e=>{if(e.target.name==='mode')preview();};
  form.onsubmit=e=>{
    e.preventDefault();
    submit(dialog,async()=>{
      const split=mode.value==='move'&&shifted&&!shared&&event.staffIds.length>1;
      await save('events',mode.value==='copy'?null:event,read(),{
        ...(split?{onlyStaffId:staffId,replaceWith:targetId}:{}),
        orderRevision:state.orders.find(o=>o.id===event.orderId)?.revision,allowOverlap:$('dragAllow').checked});
      dialog.close();
    });
  };
  preview();
  show(dialog);
}
