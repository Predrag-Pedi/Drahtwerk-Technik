import {availability} from './planning-availability.mjs';
import {calendarOf,hours} from './planning-hours.mjs';
import {esc,personLabel,fmt} from './planning-view.mjs';
import {heading,show} from './planning-editor.mjs';

const $=id=>document.getElementById(id);
export function findStaff({day,state,writable,plan}) {
  const dialog=$('finder'),calendar=calendarOf(state);
  const weekdays=calendar.week.flatMap((s,i)=>s?[i]:[]);
  dialog.innerHTML=heading('finderTitle','Verfügbare Mitarbeitende')+`
    <form id="findForm">
      <div class="booking-body">
        <div class="fields">
          <label>Von<input id="freeStart" type="date" value="${day}" min="1000-01-01" max="9998-12-31" required></label>
          <label>Bis<input id="freeEnd" type="date" value="${day}" min="${day}" max="9998-12-31" required></label>
          <div class="wide repeat-actions">
            <label class="inline"><input type="checkbox" checked id="freeFull">Ganztägig</label>
            <label class="inline" hidden><input type="checkbox" id="freeWorkdays">Nur Arbeitstage des Betriebs</label>
          </div>
          <label hidden>Beginn<input type="time" id="freeFrom" value="08:00"></label>
          <label hidden>Ende<input type="time" id="freeTo" value="12:00"></label>
          <label ${state.resources.groups.length?'':'class="wide"'}>Mitarbeitende suchen<input type="search" id="freeQuery" placeholder="Name oder Abteilung"></label>
          <label ${state.resources.groups.length?'':'hidden'}>Gruppe<select id="freeGroup"><option value="">Alle Gruppen</option>
            ${state.resources.groups.map(g=>`<option value="${esc(g.id)}" translate="no">${esc(g.name)}</option>`).join('')}</select></label>
        </div>
        <p>Ganztägig entspricht der persönlichen Arbeitszeit. Die Stunden gelten für den ganzen Zeitraum.</p>
        <div id="freeCount" role="status"></div>
        <div id="freeList"></div>
      </div>
      <div class="modal-foot"><button type="button" data-close>Schliessen</button>
        ${writable?'<button type="submit" class="primary" disabled><span>Auswahl einplanen</span><b id="freeChosen"></b></button>':''}
      </div>
    </form>`;
  const form=$('findForm'),start=$('freeStart'),end=$('freeEnd'),full=$('freeFull');
  const selected=new Set();
  function range() {
    return {start:start.value,end:end.value,from:full.checked?'':$('freeFrom').value,to:full.checked?'':$('freeTo').value,
      ...(start.value!==end.value&&$('freeWorkdays').checked?{weekdays,skipHolidays:false}:{})};
  }
  function count(){
    if(!writable)return;
    $('freeChosen').textContent=selected.size||'';
    form.querySelector('[type=submit]').disabled=!selected.size;
  }
  let previous=start.value;
  function update(e) {
    if(e?.target.name==='freeStaff'){
      if(e.target.checked)selected.add(e.target.value);
      else selected.delete(e.target.value);
      count();
      return;
    }
    if(e?.target===start&&(end.value===previous||start.value>end.value))end.value=start.value;
    previous=end.min=start.value;
    $('freeWorkdays').parentElement.hidden=start.value===end.value;
    for(const id of ['freeFrom','freeTo']){
      $(id).parentElement.hidden=$(id).disabled=full.checked;
      $(id).required=!full.checked;
    }
    const group=$('freeGroup').value,term=$('freeQuery').value.trim().toLocaleLowerCase();
    const r=range(),result=availability(r,state.staff,state.events,calendar);
    const free=result?.free||[];
    for(const id of selected)if(!free.some(x=>x.person.id===id))selected.delete(id);
    const visible=free.filter(({person:p})=>(!group||p.groupId===group)&&[p.name,p.role].some(t=>t.toLocaleLowerCase().includes(term)));
    const closed=result?.closed[0];
    $('freeCount').innerHTML=!result?'<span>Zeitraum und Uhrzeit prüfen. Maximal 366 Tage.</span>':
      closed?`<span>Feiertag</span> · ${fmt(closed.start)} · <span translate="no">${esc(closed.title)}</span>`:
      `<b>${visible.length}</b> <span>verfügbar</span> · ${result.days.length} <span>${result.days.length===1?'Tag':'Tage'}</span>`;
    $('freeList').innerHTML=visible.map(({person,minutes})=>`<label class="inline">
      ${writable?`<input type="checkbox" name="freeStaff" value="${esc(person.id)}" ${selected.has(person.id)?'checked':''}>`:''}
      ${personLabel(person,'')}<b>${hours(minutes)}</b></label>`).join('')||
      (result&&!closed?'<p>Keine freien Mitarbeitenden für diese Auswahl.</p>':'');
    count();
  }
  form.oninput=update;
  form.onsubmit=e=>{
    e.preventDefault();
    if(!writable||!selected.size)return;
    dialog.close();
    plan({...range(),staffIds:[...selected]});
  };
  update();
  show(dialog);
}
