import {icon} from './tool-icons.mjs';
import {uiText} from '../ui/locale-text.mjs';
import {deliveryHints,deliveryBacklog,excessWeight} from './planning-resources.mjs';
import {addDays,calendarDays,monday,weekNumber,availableOn,fieldKinds,overlaps,activities,kinds} from './planning-model.mjs';
import {weekLoad,hours} from './planning-hours.mjs';
import {esc,fmt,orderName,vehicleSpecs,personLabel,title,times,staffRows,onDay,statusDot,deliveryStatus,card} from './planning-view.mjs';

export function rangeDays(day,range) {
  if(range==='month'||range==='list')return calendarDays(day,true);
  const start=monday(day);
  return Array.from({length:range==='two'?14:range==='four'?28:7},(_,i)=>addDays(start,i));
}
export function visibleMonth(days,day) {
  return days.filter(d=>d.slice(0,7)===day.slice(0,7));
}
export function previewWeeks({days,day,staff,events,layout,groups,calendar,raw,range,today}) {
  const weeks=[];
  for(let i=0;i<days.length;i+=7){
    const dates=days.slice(i,i+7),load=weekLoad(staff,raw,dates,calendar);
    weeks.push({dates,load});
  }
  const header=weeks.map(({dates,load})=>`<button data-week="${dates[0]}" title="Woche öffnen">
    <b><span>KW</span> ${weekNumber(dates[0])}</b> <span>${fmt(dates[0])} – ${fmt(dates[6])}</span>
    <small class="${load.remaining<0?'over-limit':''}">${hours(load.planned)} / ${hours(load.available)}</small>
  </button>`).join('');
  const rows=staffRows(staff,groups,layout,p=>{
    const mine=events.filter(e=>e.staffIds.includes(p.id));
    const cells=weeks.map(({dates,load})=>{
      const sum=load.people.get(p.id);
      const strips=dates.map(d=>{
        const tasks=mine.filter(e=>onDay(e,d));
        const limit=sum.dates.get(d);
        const cl=d===today?' today':'';
        const state=!availableOn(p,d)?'departed':limit.remaining<0?'over':tasks.length?'planned':limit.available?'free':'rest';
        const name=[p.name,fmt(d),...tasks.map(e=>[uiText(activities[e.activity]||kinds[e.kind]),title(e)].join(' · '))].join(' · ');
        const mark=tasks.find(e=>e.status)?.status.colour;
        return `<button class="${state}${cl}" style="--mark:${mark||p.colour}" data-week="${d}" title="${esc(name)}" aria-label="${esc(name)}" translate="no">${Number(d.slice(8))}</button>`;
      }).join('');
      const projects=[...new Set(mine.filter(e=>e.kind!=='publicDay'&&e.start<=dates[6]&&e.end>=dates[0]).map(title))];
      return `<div class="overview-cell"><div class="overview-shifts">${strips}</div><div>
          <span title="${esc(projects.join(', '))}" translate="no">${esc(projects.join(', '))||'–'}</span>
          <b class="${sum.remaining<0?'over-limit':''}">${hours(sum.planned)} / ${hours(sum.available)}</b>
        </div></div>`;
    }).join('');
    return `<div class="overview-line"><div class="person-head">${personLabel(p,'')}</div>${cells}</div>`;
  });
  return `<div class="week-grid overview-grid" style="--columns:${weeks.length}">
    <div class="overview-line overview-heading"><strong>Mitarbeitende</strong>${header}</div>
    ${rows||'<p>Keine Mitarbeitenden in dieser Ansicht.</p>'}</div>`;
}

export function fleetView({days,today,events,writable,people,vehicles,query,all,canMoveDelivery}) {
  const headers=days.map(date=>`<span class="${date===today?'today':''}">${fmt(date,{weekday:'short',day:'numeric',month:'short'})}</span>`).join('');
  const rows=vehicles.map(v=>{
    const trips=events.filter(e=>e.vehicleId===v.id);
    const match=[v.name,v.purpose,v.plate].some(name=>name.toLocaleLowerCase().includes(query));
    if(!trips.length&&(v.retired||!match))return '';
    return `<div class="fleet-line"><div class="fleet-id"><strong translate="no">${esc(v.name)}</strong>
      <b translate="no">${esc(v.plate)}</b><small translate="no">${esc(v.purpose)}</small><small class="fleet-specs">${vehicleSpecs(v)}</small>${v.retired?'<span translate="yes">Ausser Betrieb</span>':''}</div>
      ${days.map(date=>{
        const items=trips.filter(e=>onDay(e,date)&&!(e.kind==='vehicle'&&date===e.end&&e.to==='00:00'));
        return `<div data-trip-date="${date}" ${!v.retired?`data-slot-vehicle="${v.id}"`:''} class="vehicle-day ${date===today?'today':''}">
          ${items.map(e=>card(e,e.staffIds.map(id=>people.get(id)),all.some(o=>o.id!==e.id&&e.vehicleId===o.vehicleId&&overlaps(e,o)),{compact:true,trip:writable&&!e.weekdays&&(!e.linked||canMoveDelivery)})).join('')}
          ${writable&&!v.retired?`<button data-vehicle="${v.id}" data-add="${date}" aria-label="${esc(v.name)} · ${fmt(date)}">${icon('plus')}</button>`:''}
        </div>`;
      }).join('')}</div>`;
  }).join('');
  return `<div class="fleet-head"><strong>Fahrzeuge</strong>
    ${writable?'<button data-fleet-settings>Fahrzeuge verwalten</button>':''}</div>
    ${rows?`<div class="fleet-grid"><div class="fleet-line fleet-labels"><strong>Fahrzeug</strong>${headers}</div>${rows}</div>`:
      '<div class="plan-empty"><strong>Keine Fahrzeuge in dieser Ansicht.</strong></div>'}`;
}

export function deliveryList({days,day,today,range,events,people,writable,canMoveDelivery}) {
  const list=range==='list'?visibleMonth(days,day):days;
  const rows=list.map(date=>{
    const trips=events.filter(e=>onDay(e,date)).sort((a,b)=>a.from.localeCompare(b.from));
    if(!trips.length&&range==='list')return '';
    return `<section class="delivery-day" data-trip-date="${date}">
      <div class="delivery-date ${date===today?'today':''}"><strong>${fmt(date,{weekday:'short',day:'numeric',month:'short'})}</strong>
      ${writable?`<button data-add="${date}" aria-label="Termin planen">${icon('plus')}</button>`:''}</div>
      <div>${trips.map(e=>`<button class="trip-line" ${writable&&!e.weekdays&&(!e.linked||canMoveDelivery)?'data-trip-drag':''} data-event="${esc(e.id)}" style="--edge:${people.get(e.staffIds[0])?.colour||'var(--sb-line)'}">
        <span>${times(e)||'<span>Ganztägig</span>'}<small>${activities[e.activity]||kinds[e.kind]}</small></span>
        <span translate="no"><b>${esc([e.plantName,title(e)].filter(Boolean).join(' · '))}</b><small>${esc([e.number,e.location,...(e.deliveryNotes||[]).map(n=>n.number)].filter(Boolean).join(' · '))}</small></span>
        <span>${e.staffIds.length?`<b translate="no">${esc(e.staffIds.map(id=>people.get(id)?.name).join(', '))}</b>`:'<span>Ohne Zuteilung</span>'}
          <small translate="no">${esc(e.vehicle?.plate)}</small></span>
        ${deliveryStatus(e)||'<span class="trip-status">–</span>'}
      </button>`).join('')||'<p>Keine Termine</p>'}</div></section>`;
  }).join('');
  return rows||'<div class="plan-empty"><strong>Keine Termine</strong></div>';
}

function alerts(visible,state,today,calendar) {
  const tracked=state.events.some(e=>e.activity==='test');
  const done=state.resources.statuses.some(t=>t.done);
  const warnings=visible.flatMap(e=>{
    if(e.status?.done||!fieldKinds.includes(e.kind))return [];
    const hints=deliveryHints(e,state.events,tracked,calendar.holidays);
    if(excessWeight(e.vehicle,e.weight))hints.push('Nutzlast überschritten');
    if(!e.staffIds.length)hints.push('Ohne Zuteilung');
    if(e.end<today&&done&&e.status)hints.push('Termin überschritten');
    if(e.staffIds.some(id=>state.events.some(o=>o.id!==e.id&&o.staffIds.includes(id)&&overlaps(e,o,calendar.holidays))))hints.push('Doppelbelegung');
    return hints.length?[`<button data-event="${esc(e.id)}"><b translate="no">${fmt(e.start)} · ${esc([e.plantName,title(e)].filter(Boolean).join(' · '))}</b>
      <span>${hints.map(h=>esc(uiText(h))).join(' · ')}</span></button>`]:[];
  });
  return warnings;
}

export function deliveryPanel({visible,state,today,calendar,orderId,query,writable,active}) {
  const {pending,reschedule}=deliveryBacklog(state);
  const match=(id,...fields)=>(!orderId||id===orderId)&&(!query||fields.some(s=>s?.toLocaleLowerCase().includes(query)));
  const open=pending.filter(({order:o,plant:p})=>match(o.id,o.number,o.project,p?.name));
  const move=reschedule.filter(e=>match(e.orderId,e.number,e.project,e.plantName,e.title,e.status.name,e.location));
  const warnings=alerts(visible,state,today,calendar);
  const groups=[
    ['pending','Noch einzuplanen',open.length],
    ['move','Neu planen',move.length],
    ['warning','Termine prüfen',warnings.length]
  ].filter(([, ,n])=>n);
  if(!groups.length)return '';
  const current=groups.find(([key])=>active===key);
  const buttons=groups.map(([key,label,n])=>`<button class="delivery-toggle" data-panel="${key}" aria-expanded="${active===key}" aria-controls="deliveryRows">
    <b>${n}</b><span>${label}</span>${icon('down')}</button>`).join('');
  let content='';
  if(current&&active==='pending')content=`<p>Offene Aufträge und Anlagen ohne eigene Lieferung · alle Zeiträume</p>`+
    open.map(({order:o,plant:p})=>`<button data-pending="${esc(o.id)}" data-plant="${esc(p?.id)}" ${writable?'':'disabled'}>
      <b translate="no">${esc([orderName(o),p?.name].filter(Boolean).join(' · '))}</b>
      ${writable?'<span>Einplanen</span>':''}</button>`).join('');
  if(current&&active==='move')content=`<p>Termine mit einem Status für die Neuplanung · alle Zeiträume</p>`+
    move.map(e=>`<button data-event="${esc(e.id)}"><b translate="no">${fmt(e.start,{day:'2-digit',month:'2-digit',year:'numeric'})} · ${esc([e.number,title(e),e.plantName].filter(Boolean).join(' · '))}</b>
      <span translate="no">${statusDot(e)} ${esc(e.status.name)}</span></button>`).join('');
  if(current&&active==='warning')content=warnings.join('');
  return `<div class="delivery-badges">${buttons}</div><div id="deliveryRows" ${current?'':'hidden'}>${content}</div>`;
}
