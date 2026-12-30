import {activities,availableOn,kinds,vehicleUses,weekNumber,weekday} from './planning-model.mjs';
import {hours} from './planning-hours.mjs';
import {esc,fmt,onDay,times,deliveryStatus} from './planning-view.mjs';
import {uiText} from '../ui/locale-text.mjs';

function jobs(events,id,date) {
  return events.filter(e=>e.staffIds.includes(id)&&onDay(e,date))
    .sort((a,b)=>a.from.localeCompare(b.from)||a.title.localeCompare(b.title));
}
function info(e,print=false) {
  const masked=print&&['accident','sick'].includes(e.kind);
  const kind=masked?'Abwesenheit':activities[e.activity]||kinds[e.kind]||'Feiertag';
  const summary=masked?'':[...new Set([e.number,e.project,e.plantName,e.title].filter(v=>v&&v!==kind))].join(' · ');
  const details=masked?'':[e.location,e.vehicle?.name,e.vehicle?.plate].filter(Boolean).join(' · ');
  return `<b>${esc(times(e)||uiText('Ganztägig'))}</b><span><strong>${esc(uiText(kind))}</strong>
    ${summary?`<span translate="no">${esc(summary)}</span>`:''}
    ${details?`<small translate="no">${esc(details)}</small>`:''}</span>${masked?'':deliveryStatus(e)}`;
}
function shiftFor(view,p,day) {
  const s=(p.week||view.calendar.week)[weekday(day)];
  return s&&availableOn(p,day)?s.from+'–'+s.to:'';
}
const dayTitle=day=>fmt(day,{weekday:'short',day:'numeric',month:'short'});
export function personalWeek(view) {
  const {staff,days,events,load,today}=view,p=staff[0];
  if(!p)return '<p class="plan-empty">In dieser Woche bist du nicht im Team eingeteilt.</p>';
  const person=load.people.get(p.id);
  return `<div class="personal-week"><div class="agenda-head"><strong translate="no">${esc(p.name)}</strong>
    <span><b>${hours(person.planned)}</b> <span>Geplant</span></span>
    <span><b>${hours(person.available)}</b> <span>Verfügbar</span></span></div>`+
    days.map(day=>{
      const items=jobs(events,p.id,day),shift=shiftFor(view,p,day);
      const work=person.dates.get(day);
      return `<section class="agenda-day" data-date="${day}" ${view.changed?.includes(day)?'data-changed':''} ${day===today?'aria-current="date"':''}>
        <h3>${dayTitle(day)}${day===today?'<span>Heute</span>':''}
        ${shift?`<small>${shift}</small>`:''}
        ${work.remaining<0?`<small class="over-limit">+${hours(-work.remaining)}</small>`:''}</h3>
        <div>${items.map(e=>e.kind==='publicDay'?`<div class="agenda-entry">${info(e)}</div>`:
          `<button class="agenda-entry" data-event="${esc(e.id)}">${info(e)}</button>`).join('')||
          `<p>${shift?'Keine Einsätze':'Arbeitsfrei'}</p>`}</div></section>`;
    }).join('')+'</div>';
}

export function printedWeek(view) {
  const {staff,days,events,groups,layout}=view;
  const shown=layout?.grouped&&groups.length?staff.filter(p=>!layout.collapsed.includes(p.groupId||'')):staff;
  const heading=`<h1>${esc(uiText('Wochenplan'))} · ${esc(uiText('KW'))} ${weekNumber(days[0])} &nbsp; ${fmt(days[0])} – ${fmt(days.at(-1),{day:'numeric',month:'long',year:'numeric'})}</h1>`;
  const cell=(p,day)=>jobs(events,p.id,day).map(e=>`<div>${info(e,true)}</div>`).join('')||
    (!availableOn(p,day)?'':shiftFor(view,p,day)?'–':esc(uiText('Arbeitsfrei')));
  if(shown.length===1){
    const p=shown[0];
    return heading+`<table class="person-sheet"><thead><tr><th>${esc(uiText('Datum'))}</th>
      <th translate="no">${esc(p.name)}</th></tr></thead><tbody>${days.map(day=>
        `<tr><th>${dayTitle(day)}<small>${esc(shiftFor(view,p,day))}</small></th><td>${cell(p,day)}</td></tr>`
      ).join('')}</tbody></table>`;
  }
  return heading+`<table><thead><tr><th>${esc(uiText('Mitarbeitende'))}</th>${days.map(day=>`<th>${dayTitle(day)}</th>`).join('')}</tr></thead>
    <tbody>${shown.map(p=>`<tr><th translate="no">${esc(p.name)}</th>${days.map(day=>`<td>${cell(p,day)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
}

export function maintenance({raw,vehicles,today,writable,query}) {
  const fleet=new Map(vehicles.map(v=>[v.id,v]));
  const dates=raw.filter(e=>e.kind==='vehicle'&&['service','inspection','tyres'].includes(e.vehicleUse)&&
    (e.end>today||e.end===today&&e.to!=='00:00')).map(e=>({...e,v:fleet.get(e.vehicleId)}))
    .filter(e=>e.v&&(!query||[e.v.name,e.v.plate,e.title,uiText(vehicleUses[e.vehicleUse])].some(t=>t?.toLowerCase().includes(query))))
    .sort((a,b)=>a.start.localeCompare(b.start)||a.from.localeCompare(b.from));
  if(!dates.length&&!writable)return '';
  return `<div class="fleet-dates"><strong>Werkstatttermine</strong>${writable?'<button data-service>Termin eintragen</button>':''}
    <div>${dates.map(e=>`<button data-event="${esc(e.id)}"><b>${fmt(e.start,{day:'numeric',month:'short',year:'numeric'})}</b>
      <span>${vehicleUses[e.vehicleUse]}</span> <span translate="no">${esc(e.v.name)} · ${esc(e.v.plate)}</span></button>`).join('')||
      '<span>Keine anstehenden Termine</span>'}</div></div>`;
}
