import {can} from './client.mjs';
import {icon} from './tool-icons.mjs';
import {swissDay} from './model.mjs';
import {weekday,firstOccurrence,kinds,fieldKinds,colours,conflicts,validateBooking,validColour,nextColour,darkInk,isAway,addDays,durationDays} from './planning-model.mjs';
import {esc,fmt,personLabel,orderName,times,title} from './planning-view.mjs';
import {initRepeat,plannedText,repeatFields,shiftButtons} from './planning-repeat.mjs';
import {calendarOf,publicEvents} from './planning-hours.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';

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

export function openTeam({state,save,id,onAdded}) {
  const dialog=$('teamEditor');
  const person=state.staff.find(p=>p.id===id);
  const taken=new Set(state.staff.filter(p=>p!==person).map(p=>p.userId));
  const available=(state.accounts||[]).filter(a=>!taken.has(a.id));
  const current=available.find(a=>a.id===person?.userId);
  const used=new Set(state.staff.filter(p=>p.active&&p!==person).map(p=>p.colour));
  const colour=person?.colour||nextColour(used);
  const palette=[...new Set([...colours,...state.staff.map(p=>p.colour)])];
  const future=person && state.events.some(e=>e.end>=swissDay()&&e.staffIds.includes(person.id));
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
        <fieldset class="swatches"><legend>Farbe im Plan</legend>
          ${palette.map(c=>`<label style="--person:${c};--ink:${darkInk(c)?'#000':'#fff'}" title="${c}"><input type="radio" name="colour" value="${c}" aria-label="${c}" ${c===colour?'checked':''}>${icon('check')}</label>`).join('')}
        </fieldset>
        <div class="custom-colour"><label for="customColour">Eigene Farbe</label><input type="color" id="customColour" value="${colour}">
          <input type="text" id="hexCode" value="${colour}" maxlength="7" aria-label="Farbcode" pattern="#[a-fA-F0-9]{6}" required>
          <span id="colourUsed"></span>
        </div>
        ${person?`<label class="inline"><input type="checkbox" name="active" ${person.active?'checked':''}>Für neue Einsätze verfügbar</label>
          <p>Bestehende Einsätze bleiben sichtbar.</p>`:''}
        <p role="alert"></p>
        <div class="modal-foot"><button type="button" data-close>Schliessen</button><button type="submit" class="primary">Speichern</button></div>
      </form>
    </div>`;
  show(dialog);
  if ($('importTeam')) $('importTeam').onclick=()=>importTeam({state,save,available});
  const list=dialog.querySelector('.team-list');
  if (list&&person) {
    const active=list.querySelector('button[aria-pressed=true]');
    list.scrollTop=active.getBoundingClientRect().top-list.getBoundingClientRect().top-list.querySelector('.team-search').offsetHeight;
  }
  if ($('findStaff')) searchRows($('findStaff'),()=>dialog.querySelectorAll('.team-list>button'));
  for (const b of dialog.querySelectorAll('[data-person]')) b.onclick=()=>openTeam({state,save,id:b.dataset.person});
  const form=$('personForm'), name=form.elements.namedItem('name'), user=$('linkedUser');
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
    const value={userId:user.value,name:name.value,role:data.get('role'),colour:picker.value,active:!person||data.has('active')};
    if (future && person.active && !value.active && !confirmMessage('Diese Person ist noch eingeplant. Trotzdem deaktivieren?')) return;
    if (person && value.userId && value.userId!==person.userId && state.events.some(e=>e.staffIds.includes(person.id)) &&
      !confirmMessage('Auch bisherige Einsätze mit diesem Konto verknüpfen?')) return;
    submit(dialog,async()=>{
      const next=await save('staff',person,value);
      if (onAdded) onAdded(next,next.savedId);
      dialog.close();
    });
  };
}

export function openBooking({state,save,event,writable,defaults}) {
  const dialog=$('editor'), draft=event||defaults,calendar=calendarOf(state);
  const orderAccess=can('orders'), orderWrite=can('orders',true);
  const existing=event?.revision>0;
  const orderOptions=state.orders.filter(o=>o.status!=='cancelled'||o.id===draft.orderId);
  const canPick=orderAccess&&!event?.linked;
  dialog.innerHTML=heading('editorTitle',!writable?'Einsatzdetails':event?'Einsatz bearbeiten':'Neu einplanen')+`
    <form id="bookingForm">
    <div class="booking-body">
      <fieldset class="fields" ${writable?'':'disabled'}>
        <label>Einsatzart<select id="kind" ${event?.linked?'disabled':''}>${Object.entries(kinds).map(([k,v])=>option(k,v)).join('')}</select></label>
        <label id="orderSearchField" class="wide" hidden>Auftrag suchen<input id="orderSearch" type="search" placeholder="Nummer oder Projekt"></label>
        <label id="orderField" ${!orderAccess&&!draft.orderId?'hidden':''}>Auftrag<select id="order" ${!canPick?'disabled':''}>
          ${option('','Ohne Auftrag')+orderOptions.map(o=>option(o.id,orderName(o),true)).join('')}
          ${!orderAccess&&draft.orderId?option(draft.orderId,orderName(draft),true):''}</select>
        </label>
        <div class="wide order-source">
          <a id="orderLink" hidden>Auftrag öffnen ${icon('up')}</a>
          <label class="inline" id="syncLabel" hidden><input type="checkbox" id="sync">Lieferdatum im Auftrag verwenden</label>
          <p id="sourceHint"></p>
          <button id="existing" type="button" hidden>Bestehende Lieferung öffnen</button>
        </div>
        <label class="wide">Bezeichnung<input id="jobTitle" maxlength="150" placeholder="Projekt oder Tätigkeit" value="${esc(isAway(draft.kind)&&draft.title===kinds[draft.kind]?'':draft.title)}"></label>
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
        <label id="fromLabel">Beginn<input type="time" id="from" value="${draft.from||'08:00'}"></label>
        <label id="toLabel">Ende<input type="time" id="to" value="${draft.to||'12:00'}"></label>
        <p class="wide" id="timeHint" hidden>Die Uhrzeit gilt an jedem gewählten Tag.</p>
        <div class="wide">
          <div class="assignment-title"><strong>Mitarbeitende</strong>${writable?'<button type="button" id="newPerson">+ Mitarbeiter hinzufügen</button>':''}</div>
          <div id="assignmentFilter" hidden>
            <input id="findAssignee" type="search" placeholder="Name oder Abteilung" aria-label="Mitarbeitende suchen">
            <button type="button" id="showSelected" aria-pressed="false"><span>Ausgewählt</span> <b id="selectedStaff"></b></button>
          </div>
          <p id="noStaffFound" hidden>Keine Treffer</p>
          <div id="assign"></div>
          <p id="assignHint"></p>
          <p id="plannedHours"></p>
          <div id="conflicts" role="status" hidden></div>
          <label id="agreement" class="inline" hidden><input type="checkbox" id="allow">Trotz Doppelbelegung einplanen</label>
        </div>
        <label class="wide">Einsatzort<input id="place" maxlength="200" value="${esc(draft.location)}"></label>
        <label class="wide">Notizen<textarea id="notes" maxlength="2000" rows="2">${esc(draft.notes)}</textarea></label>
      </fieldset>
      <p role="alert"></p>
    </div>
    <div class="modal-foot">
      ${writable&&existing?`<button type="button" id="remove" class="danger">${event.linked?'Zuteilung entfernen':'Löschen'}</button>`:''}
      <button type="button" data-close>${writable?'Abbrechen':'Schliessen'}</button>
      ${writable?'<button class="primary" type="submit">Speichern</button>':''}
    </div>
    </form>`;
  const form=$('bookingForm');
  $('kind').value=draft.kind;
  $('order').value=draft.orderId||'';
  $('orderSearch').oninput=()=>{
    const term=$('orderSearch').value.toLocaleLowerCase().trim();
    for (const item of $('order').options) item.hidden=Boolean(item.value&&!item.selected&&!item.textContent.toLocaleLowerCase().includes(term));
  };
  const staffIds=()=>Array.from($('assign').querySelectorAll(':checked'),el=>el.value);
  const order=()=>state.orders.find(o=>o.id===$('order').value);
  const delivery=()=>state.events.find(e=>e.linked&&e.orderId===$('order').value);
  let selectedOnly=false;
  function filterAssignees() {
    const n=staffIds().length;
    if (!n) selectedOnly=false;
    $('selectedStaff').textContent=n;
    $('showSelected').disabled=!n;
    $('showSelected').setAttribute('aria-pressed',String(selectedOnly));
    const term=$('findAssignee').value.trim().toLocaleLowerCase();
    const rows=$('assign').querySelectorAll('label');
    for (const row of rows) {
      row.hidden=selectedOnly?!row.querySelector('input').checked:!row.textContent.toLocaleLowerCase().includes(term);
    }
    $('noStaffFound').hidden=!term||!!$('assign').querySelector('label:not([hidden])');
  }
  $('showSelected').onclick=()=>{
    selectedOnly=!selectedOnly;
    $('findAssignee').value='';
    filterAssignees();
  };
  $('findAssignee').oninput=()=>{selectedOnly=false;filterAssignees();};
  $('assign').onchange=filterAssignees;
  function choices(ids) {
    $('assignmentFilter').hidden=!writable||state.staff.length<7;
    $('findAssignee').value='';
    selectedOnly=false;
    const visible=state.staff.filter(p=>(p.active||draft.staffIds.includes(p.id))&&(writable||ids.includes(p.id)));
    visible.sort((a,b)=>Number(ids.includes(b.id))-Number(ids.includes(a.id)));
    $('assign').innerHTML=visible.map(p=>
      `<label><input type="checkbox" value="${p.id}" ${ids.includes(p.id)?'checked':''}>${personLabel(p)}</label>`).join('');
    filterAssignees();
  }
  choices(draft.staffIds);
  const changed=()=>{$('allow').checked=false;update();};
  const repeat=initRepeat(draft,calendar,writable,changed);
  const portions=shiftButtons(calendar,changed);
  function value(strict=false) {
    const linked=$('sync').checked, full=$('wholeDay').checked;
    return repeat({title:$('jobTitle').value,kind:$('kind').value,orderId:$('order').value,linked,
      start:$('start').value,end:linked?$('start').value:$('end').value,from:full?'':$('from').value,to:full?'':$('to').value,
      staffIds:staffIds(),location:$('place').value,notes:$('notes').value},strict);
  }


  function updateSource() {
    const away=isAway($('kind').value);
    if (away) $('order').value='';
    const selected=order(), scheduled=delivery();
    const isDelivery=$('kind').value==='delivery';
    const attached=event?.linked;
    $('orderSearchField').hidden=away||!canPick||!writable||orderOptions.length<12;
    $('orderField').hidden=away || !orderAccess&&!draft.orderId;
    $('orderLink').hidden=!selected;
    if (selected) $('orderLink').href='/auftraege.html?id='+encodeURIComponent(selected.id);
    const alreadyPlanned=isDelivery&&scheduled?.revision>0&&!event;
    $('existing').hidden=!alreadyPlanned;
    $('existing').onclick=()=>openBooking({state,save,event:scheduled,writable,defaults});
    const eligible=!event&&isDelivery&&selected&&!selected.deliveryOnHold&&!alreadyPlanned&&(orderWrite||selected.deliveryDate);
    $('syncLabel').hidden=!eligible;
    $('sync').checked=Boolean(attached || eligible);
    $('jobTitle').placeholder=away?kinds[$('kind').value]:selected?.project||(!orderAccess&&draft.project)||'Projekt oder Tätigkeit';
    updateDate();
  }
  function updateDate() {
    const linked=$('sync').checked, selected=order(), booked=delivery();
    if (linked && selected?.deliveryDate) $('start').value=selected.deliveryDate;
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
    $('fromLabel').hidden=$('toLabel').hidden=$('wholeDay').checked;
    $('from').disabled=$('to').disabled=$('wholeDay').checked;
    $('timeHint').hidden=$('wholeDay').checked||v.start===v.end;
    $('end').min=v.start;
    $('jobTitle').required=!v.orderId&&!isAway(v.kind);
    if ($('duration')) {
      const n=durationDays(v);
      $('duration').hidden=!!v.weekdays||v.linked||!Number.isFinite(n)||n<1;
      $('durationCount').textContent=n;
      $('durationUnit').textContent=n===1?'Tag':'Tage';
      $('shorter').disabled=n<=1;
      $('longer').disabled=v.end>='9998-12-31';
    }
    $('assignHint').textContent=v.staffIds.length?'':fieldKinds.includes(v.kind)?'Die Zuteilung ist auch später möglich.':'Mindestens eine Person auswählen.';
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
    $('newPerson').onclick=()=>openTeam({state,save,onAdded:(next,id)=>{
      state={...state,staff:next.staff,events:next.events,accounts:next.accounts};
      choices([...staffIds(),id]);
      $('allow').checked=false;
      update();
    }});
    let lastStart=draft.start;
    form.onchange=({target})=>{
      if (target.id==='allow') return;
      $('allow').checked=false;
      if (target.id==='start'&&$('start').value && ($('sync').checked||$('end').value===lastStart||$('end').value<$('start').value)) $('end').value=$('start').value;
      if (['kind','order'].includes(target.id)) updateSource();
      else if (target.id==='sync') updateDate();
      else if (!['jobTitle','place','notes'].includes(target.id)) update();
      lastStart=$('start').value;
    };
    $('wholeDay').onchange=()=>{
      if($('wholeDay').checked||event?.from)return;
      const s=calendar.week[weekday($('start').value)];
      if(s){$('from').value=s.from;$('to').value=s.pause||s.to;}
    };
    if (existing) $('remove').onclick=()=>{
      const question=event.weekdays?'Die ganze Serie für alle zugeteilten Personen löschen?':event.linked?'Zuteilung, Uhrzeiten und Notizen entfernen? Der Liefertermin im Auftrag bleibt erhalten.':'Diesen Einsatz für alle zugeteilten Personen löschen?';
      if (confirmMessage(question)) submit(dialog,async()=>{await save('events',event,null);dialog.close();});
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
  show(dialog);
}

export async function adjustBooking({state,save,event,range,staffId}) {
  const value={...event,...range},calendar=calendarOf(state);
  const orderRevision=state.orders.find(o=>o.id===event.orderId)?.revision;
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
