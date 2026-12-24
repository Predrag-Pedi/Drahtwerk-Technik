import {changeNotice} from './change-notice.mjs';
import {validateBooking,vehicleUses} from './planning-model.mjs';
import {vehicleConflict} from './planning-resources.mjs';
import {calendarOf} from './planning-hours.mjs';
import {heading,show,submit} from './planning-editor.mjs';
import {esc,fmt,title} from './planning-view.mjs';
import {uiText,confirmMessage} from '../ui/locale-text.mjs';

const $=id=>document.getElementById(id);
export function openReservation({state,event,draft,save,writable,delivery}) {
  const dialog=$('reservation'),calendar=calendarOf(state);
  const vehicles=state.resources.vehicles.filter(v=>!v.retired||v.id===event?.vehicleId);
  dialog.innerHTML=heading('reservationTitle',!writable?'Fahrzeugreservation':event?'Reservation bearbeiten':'Fahrzeug reservieren')+`
    <form id="reserveForm">
      <div class="booking-body">
        <fieldset class="fields" ${writable?'':'disabled'}>
          <label class="wide">Fahrzeug<select id="resVehicle" required>
            ${vehicles.map(v=>`<option value="${esc(v.id)}" translate="no">${esc([v.name,v.plate,v.purpose].filter(Boolean).join(' · '))}</option>`).join('')}
          </select></label>
          <label>Reservationsart<select id="resUse">
            ${Object.entries(vehicleUses).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}
          </select></label>
          <label>Bezeichnung<input id="resTitle" maxlength="150" value="${esc(draft.title)}"></label>
          <label>Von<input id="resStart" type="date" min="1000-01-01" max="9998-12-31" required value="${draft.start}"></label>
          <label>Bis<input id="resEnd" type="date" min="${draft.start}" max="9998-12-31" required value="${draft.end}"></label>
          <label class="inline wide"><input id="resFull" type="checkbox" ${draft.from?'':'checked'}>Ganztägig</label>
          <label>Beginn<input id="resFrom" type="time" value="${draft.from||'08:00'}"></label>
          <label>Ende<input id="resTo" type="time" value="${draft.to||'12:00'}"></label>
          <label class="wide">Notizen<textarea id="resNotes" rows="2" maxlength="2000">${esc(draft.notes)}</textarea></label>
        </fieldset>
        <p>Das Fahrzeug ist vom Beginn bis zum Ende durchgehend belegt. Es entsteht kein Liefertermin.</p>
        <div id="resClash" role="status"></div>
        <p role="alert"></p>
      </div>
      <div class="modal-foot">
        ${writable&&(event?'<button type="button" id="resRemove" class="danger">Löschen</button>':'<button type="button" id="resTrip">Lieferung planen</button>')||''}
        <button type="button" data-close>${writable?'Abbrechen':'Schliessen'}</button>
        ${writable?'<button class="primary" type="submit">Speichern</button>':''}
      </div>
    </form>`;
  const form=$('reserveForm'),vehicle=$('resVehicle'),start=$('resStart'),end=$('resEnd'),full=$('resFull');
  if(vehicles.some(v=>v.id===draft.vehicleId))vehicle.value=draft.vehicleId;
  $('resUse').value=draft.vehicleUse||'reservation';
  function value(){
    return {kind:'vehicle',vehicleId:vehicle.value,vehicleUse:$('resUse').value,staffIds:[],
      start:start.value,end:end.value,from:full.checked?'':$('resFrom').value,to:full.checked?'':$('resTo').value,
      title:$('resTitle').value,notes:$('resNotes').value};
  }
  let last=start.value;
  function check(e) {
    if(e?.target===start&&(end.value<start.value||end.value===last))end.value=start.value;
    last=end.min=start.value;
    for(const id of ['resFrom','resTo']){
      $(id).parentElement.hidden=$(id).disabled=full.checked;
      $(id).required=!full.checked;
    }
    const v=value();
    $('resTitle').placeholder=uiText(vehicleUses[v.vehicleUse]);
    const conflict=vehicleConflict({...v,id:event?.id},state.events,calendar.holidays);
    $('resClash').innerHTML=conflict?`<b>Fahrzeug ist für diesen Zeitraum bereits reserviert.</b>
      <div translate="no">${fmt(conflict.start)} · ${esc(conflict.kind==='vehicle'?conflict.title||uiText(vehicleUses[conflict.vehicleUse]):title(conflict))}</div>`:'';
    if(writable)form.querySelector('[type=submit]').disabled=!!conflict||!vehicle.value;
  }
  form.oninput=check;
  if($('resTrip'))$('resTrip').onclick=()=>{
    if(!form.reportValidity())return;
    const {vehicleId,start,end,from,to}=value();
    dialog.close();
    delivery({vehicleId,start,end,from,to});
  };
  if($('resRemove'))$('resRemove').onclick=()=>{
    if(confirmMessage('Diese Fahrzeugreservation löschen?'))submit(dialog,async()=>{
      await save('events',event,null);
      dialog.close();
    });
  };
  form.onsubmit=e=>{
    e.preventDefault();
    if(!writable)return;
    submit(dialog,async()=>{
      const v=validateBooking(value(),state.staff,event,calendar.holidays);
      await save('events',event,v);
      dialog.close();
    });
  };
  check();
  if(event?.id)changeNotice(dialog.querySelector('form'),'planning','planningEvents:'+event.id);
  show(dialog);
}
