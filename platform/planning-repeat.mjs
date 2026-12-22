import {monday,addDays,validDay,weekday,durationDays,firstOccurrence,isAway} from './planning-model.mjs';
import {hours,plannedMinutes,weekdayCounts} from './planning-hours.mjs';
import {esc,fmt} from './planning-view.mjs';
import {icon} from './tool-icons.mjs';

const $=id=>document.getElementById(id);
export function repeatFields(draft,calendar,writable) {
  const selected=draft.weekdays||calendar.week.flatMap((s,i)=>s?[i]:[]);
  return `<div id="repeatBlock" class="wide">
    <div class="repeat-actions">
      <label class="inline"><input type="checkbox" id="repeat" ${draft.weekdays?'checked':''}>Wöchentlich an bestimmten Tagen</label>
      ${writable&&!draft.weekdays?'<button type="button" id="workWeek">Ganze Arbeitswoche</button>':''}
    </div>
    <div id="repeatDetails" hidden>
      <div class="weekdayStrip">${calendar.week.map((_,i)=>`<label>
        <input type="checkbox" value="${i}" ${selected.includes(i)?'checked':''}>
        <span>${fmt(addDays('2024-01-01',i),{weekday:'short'})}</span>
      </label>`).join('')}</div>
      <div class="repeat-actions">
        ${writable?'<button type="button" id="selectWorkdays">Arbeitstage</button><button type="button" id="yearEnd">Bis Jahresende</button>':''}
        <label class="inline"><input id="skipHolidays" type="checkbox" ${draft.skipHolidays===false?'':'checked'}>Ganze Feiertage auslassen</label>
      </div>
      <div id="exceptions"></div>
      ${writable?`<button type="button" id="exclude">${icon('plus')}Ausnahme hinzufügen</button>`:''}
      <p id="repeatInfo"></p>
      ${draft.weekdays&&writable?'<p>Änderungen gelten für die ganze Serie. Für einzelne freie Tage eine Ausnahme hinzufügen.</p>':''}
    </div>
  </div>`;
}
export function initRepeat(draft,calendar,writable,changed,personalCalendar=()=>calendar) {
  const checks=[...document.querySelectorAll('#repeatDetails .weekdayStrip input')];
  function addRange(from='',to='') {
    const row=document.createElement('div');
    row.className='except-range';
    row.innerHTML=`<label>Von<input type="date" value="${esc(from)}"></label>
      <label>Bis<input type="date" value="${esc(to)}"></label>
      ${writable?`<button type="button" aria-label="Entfernen">${icon('x')}</button>`:''}`;
    $('exceptions').append(row);
    if(writable) {
      row.querySelector('button').onclick=()=>{row.remove();changed();};
      const [start,end]=row.querySelectorAll('input');
      start.onchange=()=>{if(end.value<start.value)end.value=start.value;};
    }
    return row;
  }
  let end,first;
  for(const date of draft.except||[]) {
    if(!end||date!==addDays(end,1)){if(first)addRange(first,end);first=date;}
    end=date;
  }
  if(first)addRange(first,end);
  if(writable) {
    $('exclude').onclick=()=>addRange().querySelector('input').focus();
    $('selectWorkdays').onclick=()=>{checks.forEach((c,i)=>c.checked=!!personalCalendar().week[i]);changed();};
    $('yearEnd').onclick=()=>{
      if(!validDay($('start').value))return;
      $('end').value=$('start').value.slice(0,4)+'-12-31';
      changed();
    };
    if($('workWeek'))$('workWeek').onclick=()=>{
      if(!validDay($('start').value))return;
      const start=monday($('start').value);
      $('start').value=addDays(start,personalCalendar().week.findIndex(Boolean));
      $('end').value=addDays(start,personalCalendar().week.findLastIndex(Boolean));
      $('repeat').checked=true;
      $('selectWorkdays').click();
    };
  }
  return (v,strict=false)=>{
    const active=!v.linked&&$('repeat').checked;
    $('repeatBlock').hidden=v.linked||!writable&&!active;
    $('repeatDetails').hidden=!active;
    if($('workWeek'))$('workWeek').hidden=active;
    if(!active)return v;
    const except=new Set();
    for(const row of $('exceptions').children) {
      const [a,b]=[...row.querySelectorAll('input')].map(el=>el.value);
      if(!validDay(a)||!validDay(b)||a>b||a<v.start||b>v.end||durationDays({start:a,end:b})>3660){
        if(strict)throw Error('Ausnahmen müssen im gewählten Zeitraum liegen.');
        continue;
      }
      for(let n=0;n<durationDays({start:a,end:b});n++) except.add(addDays(a,n));
    }
    v.weekdays=checks.filter(c=>c.checked).map(c=>+c.value);
    v.skipHolidays=$('skipHolidays').checked;
    v.except=[...except].sort();
    const first=firstOccurrence(v,calendar.holidays);
    const count=weekdayCounts(v,calendar.holidays).reduce((sum,n)=>sum+n,0);
    $('repeatInfo').innerHTML=first?`<b>${count}</b> <span>Termine</span> · <span>Erster Termin</span> <b>${fmt(first)}</b>`:'Kein passender Tag im gewählten Zeitraum.';
    return v;
  };
}
export function shiftButtons(personalCalendar,changed) {
  const buttons=[...document.querySelectorAll('[data-portion]')];
  const update=()=>{
    const shift=personalCalendar().week[weekday($('start').value)];
    for(const b of buttons)b.disabled=!shift?.pause;
  };
  for(const b of buttons)b.onclick=()=>{
    const s=personalCalendar().week[weekday($('start').value)];
    if(!s?.pause)return;
    const morning=b.dataset.portion==='am';
    $('wholeDay').checked=false;
    $('from').value=morning?s.from:s.resume;
    $('to').value=morning?s.pause:s.to;
    changed();
  };
  return update;
}
export function plannedText(e,calendar) {
  if(isAway(e.kind)||!e.staffIds.length||!validDay(e.start)||!validDay(e.end)||e.start>e.end)return '';
  return `<span>Verplante Personenstunden</span> <b>${hours(plannedMinutes(e,calendar))}</b>`;
}
