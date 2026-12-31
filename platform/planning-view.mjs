import {icon} from './tool-icons.mjs';
import {kinds,vehicleUses,activities,availableOn,fieldKinds,overlaps,weekNumber,darkInk,validColour,isAway,movableWeek} from './planning-model.mjs';
import {hours} from './planning-hours.mjs';
import {uiText} from '../ui/locale-text.mjs';

export const esc = value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const formats=new Map();
export function fmt(day,options={day:'numeric',month:'short'}) {
  const lang=document.documentElement.lang,key=lang+JSON.stringify(options);
  if (!formats.has(key)) formats.set(key,new Intl.DateTimeFormat(lang,{timeZone:'UTC',...options}));
  return formats.get(key).format(new Date(day));
}
export function vehicleSpecs(v){
  if(!v)return '';
  const size=[v.length,v.width,v.height];
  return (v.payload?`<span><span>Nutzlast</span> <b>${esc(v.payload)} kg</b></span>`:'')+
    (size.some(Boolean)?`<span><span>Laderaum (L × B × H)</span> <b>${size.map(n=>esc(n)||'–').join(' × ')} mm</b></span>`:'');
}
export const title = e => e.title||e.project||e.number||uiText(activities[e.activity]||kinds[e.kind]);
export const onDay = (e,day) => e.start<=day && e.end>=day;
export const orderName = o => [o.number,o.project].filter(Boolean).join(' · ');
export const times = e => e.part==='pm'?uiText('Nachmittag'):e.part==='am'?uiText('Vormittag'):e.from ? e.from+'–'+e.to : '';
const labels={...kinds,publicDay:'Feiertag'};
const symbols = {publicDay:'holiday',work:'orders',delivery:'truck',assembly:'rail',conversion:'dims',away:'calendar',holiday:'holiday'};
const initials = p=>p.name.split(/\s+/).slice(0,2).map(x=>/^\d+$/.test(x)?x.slice(-1):x[0]).join('').toUpperCase();
export const avatar = p=>`<span class="avatar" style="--person:${p.colour};--ink:${darkInk(p.colour)?'#000':'#fff'}" translate="no">${esc(initials(p))}</span>`;
export function personLabel(p,hoursLabel) {
  const status=p.lastDay?`<small><span>Bis</span> ${fmt(p.lastDay,{day:'numeric',month:'numeric',year:'numeric'})}</small>`:!p.active?'<small>Inaktiv</small>':'';
  return avatar(p)+`<span class="person-label"><strong translate="no">${esc(p.name)}</strong>${p.role?`<small class="person-role" translate="no">${esc(p.role)}</small>`:''}${hoursLabel??status}</span>`;
}
const dateClass = (day,today,i,calendar)=> (day===today?' is-today':'')+(!calendar.week[i%7]?' weekend':'');
const abbreviated = day=>fmt(day,{weekday:'short'}).replace(/\.$/,'');
const dateLabel = day=>fmt(day,{weekday:'long',day:'numeric',month:'long'});
const rangeLabel = e=>fmt(e.start)+(e.start===e.end?'':' – '+fmt(e.end));
const longTitle = (e,people)=>[uiText(activities[e.activity]||labels[e.kind]),rangeLabel(e),times(e),e.title!==kinds[e.kind]?e.title:'',e.plantName,orderName(e),e.status?.name,e.vehicle?.plate,e.location,people.map(p=>p.name).join(', ')].filter(Boolean).join(' · ');
const alert = '<span class="clash" title="Doppelbelegung" aria-label="Doppelbelegung">!</span>';
const collision = (e,others,first,last)=>others.some(o=>o.id!==e.id && !(isAway(e.kind)&&isAway(o.kind)&&(e.kind==='publicDay'||o.kind==='publicDay')) && o.end>=first && o.start<=last && overlaps(e,o));

export function periodLabel(days,day,month) {
  if (month) return fmt(day,{month:'long',year:'numeric'});
  const start=days[0], end=days[6];
  const a=start.slice(0,7)===end.slice(0,7) ? start.slice(8)+'.' : fmt(start);
  return `<b><span>KW</span> ${weekNumber(start)}</b><span translate="no">${a} – ${fmt(end,{day:'numeric',month:'short',year:'numeric'})}</span>`;
}

function vehicleCard(e,trip){
  const label=vehicleUses[e.vehicleUse],blocked=['block','inspection','service'].includes(e.vehicleUse);
  return `<button type="button" class="booking compact fleet-reservation${blocked?' blocked':''}" ${trip?'data-trip-drag':''}
    data-event="${esc(e.id)}" title="${esc([uiText(label),rangeLabel(e),times(e),e.title].filter(Boolean).join(' · '))}">
    <span class="booking-top">${icon(blocked?'calendar':'truck')}<span>${label}</span></span>
    ${e.title?`<strong translate="no">${esc(e.title)}</strong>`:''}
    <small>${!e.from?'Ganztägig':e.start===e.end?times(e):fmt(e.start)+' '+e.from+' – '+fmt(e.end)+' '+e.to}</small>
  </button>`;
}
export function deliveryStatus(e) {
  const status=e.status;
  if(!status?.name||!validColour(status.colour))return '';
  return `<span class="delivery-status" translate="no" style="--status:${status.colour};--status-ink:${darkInk(status.colour)?'#000':'#fff'}">${esc(status.name)}</span>`;
}
export function card(e,people,clash,{delivery=false,style='',compact=false,trip=false,adjustable=false,mobile=false,stackSize=1,starts=true,ends=true}={}) {
  if(e.kind==='vehicle')return vehicleCard(e,trip);
  const name = [e.plantName,title(e)].filter(Boolean).join(' · '), label = activities[e.activity]||labels[e.kind], colour=people[0]?.colour||'var(--unfilled)';
  const time=compact?e.from:times(e);
  const showDates=!compact&&!time&&(isAway(e.kind)&&name===label||mobile&&e.start!==e.end&&e.kind==='work');
  const sub=compact ? people.map(p=>p.name).join(', ') : (e.number!==name?e.number:'');
  const heading=showDates?rangeLabel(e):time;
  const showActivity=e.activity&&!compact&&(stackSize>1||heading)&&name!==uiText(label)&&name!==label;
  const caption=showActivity?uiText(label)+' · '+name:name;
  const info=stackSize===2&&!heading&&sub
    ? `<span class="booking-number" translate="no"><bdi dir="ltr">${esc(sub)}</bdi></span>`
    : `<span>${heading?esc(heading)+' ':''}${!compact && heading?'':`<span>${label}</span>`}</span>`;
  const grip=edge=>`<span aria-hidden="true" class="grip" data-edge="${edge}"></span>`;
  const grips=adjustable&&!e.linked&&!e.weekdays?(starts?grip('start'):'')+(ends?grip('end'):''):'';
  const band=delivery?deliveryStatus(e):'';
  const ink=people.length&&darkInk(colour)?' bright':'';
  const slips=e.deliveryNotes?.map(n=>n.number).join(' · ');
  const description=esc([longTitle(e,people),slips].filter(Boolean).join(' · '));
  return `<button type="button" class="booking${ink} kind-${e.kind}${compact?' compact':''}${people.length?'':' vacant'}"
    ${trip?'data-trip-drag':''} ${adjustable?'data-adjustable':''} ${e.kind==='publicDay'?`data-public="${e.start}"`:`data-event="${esc(e.id)}"`} style="--person:${colour};${style}" title="${description}"
    ${stackSize>1?`aria-label="${description}${clash?' · '+esc(uiText('Doppelbelegung')):''}"`:''}>
    <span class="booking-top">${band?'':statusDot(e)}${icon(symbols[e.kind]||'calendar')}${e.weekdays?'<span class="is-repeat" aria-label="Serie">↻</span>':''}${info}${slips?`<span class="dispatch-marker" translate="no">${icon('file')}${esc(slips)}</span>`:''}${clash?alert:''}</span>
    ${stackSize>2&&e.from?`<span class="start-time">${esc(e.from)}</span>`:''}
    <strong ${!isAway(e.kind)||e.title!==label?'translate="no"':''}>${esc(caption)}</strong>${grips}
    ${e.vehicle?.payload<e.weight?'<small class="over-limit">Nutzlast überschritten</small>':''}
    ${compact&&((!band&&e.status)||e.vehicle)?`<small class="trip-data" translate="no">${esc([!band&&e.status?.name,e.vehicle?.plate].filter(Boolean).join(' · '))}</small>`:''}
    ${sub?`<small translate="no">${esc(sub)}</small>`:compact&&!people.length?'<small>Ohne Zuteilung</small>':''}
    ${band}
  </button>`;
}

function empty(text,action,label) {
  return `<div class="plan-empty">${icon('calendar')}<strong>${text}</strong>${action?`<button class="primary" data-${action}>${label}</button>`:''}</div>`;
}

// Only share space on days with multiple bookings. Keep a continuous bar across
// adjacent days with the same assignments, even for a pair of recurring shifts.
export function bookingGroups(events,dates) {
  const groups=[];
  for (const [index,day] of dates.entries()) {
    const entries=events.filter(e=>onDay(e,day)).sort((a,b)=>(a.from||'').localeCompare(b.from||''));
    if (!entries.length) continue;
    const prev=groups.at(-1);
    if (prev && prev.end===index-1 && prev.entries.length===entries.length && entries.every((e,i)=>e===prev.entries[i])) {
      prev.end=index;
    } else groups.push({start:index,end:index,entries});
  }
  return groups;
}

export const statusDot=e=>e.status?`<i class="status-dot" style="--status:${e.status.colour}" title="${esc(e.status.name)}" aria-label="${esc(e.status.name)}" translate="no"></i>`:'';
export function staffRows(staff,groups,layout,render) {
  if(!layout?.grouped||!groups?.length)return staff.map(render).join('');
  const buckets=new Map();
  for(const p of staff){
    const id=p.groupId||'';
    if(!buckets.has(id))buckets.set(id,[]);
    buckets.get(id).push(p);
  }
  return [...buckets].map(([id,people])=>{
    const closed=layout.collapsed.includes(id);
    const name=groups.find(g=>g.id===id)?.name;
    return `<button type="button" class="group-bar" data-group="${esc(id)}" aria-expanded="${!closed}">${icon(closed?'next':'down')}
      ${name?`<span translate="no">${esc(name)}</span>`:'<span>Ohne Gruppe</span>'}<small>${people.length}</small></button>`+
      (closed?'':people.map(render).join(''));
  }).join('');
}
export function weekView({days,day,today,staff,events,writable,mobile,all,canMoveDelivery,load,calendar,groups,layout,raw=events}) {
  const weekly=new Set(raw.filter(movableWeek).map(e=>e.id));
  const dates = mobile?[day]:days, last=dates.at(-1), first=dates[0];
  const header=`<div class="week-heading">${!mobile?'<strong>Mitarbeitende</strong>':''}${days.map((d,i)=>
    `<button class="week-day${dateClass(d,today,i,calendar)}" data-day="${d}" aria-pressed="${d===day}" title="${dateLabel(d)}"><span>${abbreviated(d)}</span><b>${Number(d.slice(8))}</b></button>`).join('')}</div>`;
  const dateLabels=dates.map(dateLabel);
  const people = staffRows(staff,groups,layout,p=>{
    const assigned=events.filter(e=>e.staffIds.includes(p.id) && e.end>=first && e.start<=last);
    const unfiltered=all.filter(e=>e.staffIds.includes(p.id));
    const bars=bookingGroups(assigned,dates).map(({start,end,entries})=>{
      const style=`grid-column:${start+2}/span ${end-start+1}`;
      const split=entries.length>1;
      const cards=entries.map(e=>card(e,[p],collision(e,unfiltered,dates[start],dates[end]),{
        style:split?'':style,mobile,stackSize:entries.length,
        starts:start===0||e.start===dates[start],ends:end===dates.length-1||e.end===dates[end],
        adjustable:writable&&(!e.weekdays||weekly.has(e.id))&&e.kind!=='publicDay'&&(!e.linked||canMoveDelivery)
      })).join('');
      if (!split) return cards;
      const more=entries.length>3?`<button type="button" class="stack-more" style="${style}" title="Weitere anzeigen">${entries.length} <span>Einsätze</span>${icon('down')}</button>`:'';
      return `<div class="booking-stack${entries.length>2?' many':''}" style="${style}">${cards}</div>${more}`;
    });
    const loadRow=load.people.get(p.id);
    const cost=loadRow?`<small class="person-hours${loadRow.remaining<0?' over-limit':''}">${hours(loadRow.planned)} / ${hours(loadRow.available)}</small>`:'';
    const label=personLabel(p,cost);
    const identity=`<div class="person-head" title="${esc([p.name,p.role].filter(Boolean).join(' · '))}">${writable?`<button data-staff="${p.id}">${label}</button>`:label}</div>`;
    const cells=dates.map((d,i)=>{
      const style=`grid-column:${i+2}`;
      const hidden=unfiltered.some(e=>onDay(e,d)&&!events.includes(e));
      const booked=loadRow?.dates.get(d);
      const cls='day-slot'+(d===today?' is-today':'')+(!(p.week||calendar.week)[days.indexOf(d)]?' weekend personal-rest':'')+
        (hidden?' occupied':'')+(booked?.remaining<0?' over-day':'')+(unfiltered.some(e=>onDay(e,d))?' has-booking':'');
      if(p.firstDay&&d<p.firstDay)return `<div style="${style}" class="day-slot departed" title="Vor dem Eintritt"></div>`;
      if (p.lastDay&&d>p.lastDay) return `<div style="${style}" class="day-slot departed" title="Nach dem Austritt"></div>`;
      return writable&&availableOn(p,d)?`<button style="${style}" class="${cls}" data-add="${d}" data-for="${p.id}"
        aria-label="${esc(p.name)} · ${dateLabels[i]} · ${uiText('Einsatz planen')}">${mobile&&!bars.length?(hidden?'<span>Belegt</span>':'<span>Frei</span>'):''}${icon('plus')}</button>`:
        `<div style="${style}" class="${cls}"></div>`;
    }).join('');
    return `<div class="week-row" data-row="${p.id}">${identity}${cells}${bars.join('')}</div>`;
  });
  return `<div class="week-grid">${header}${people||empty('Keine Mitarbeitenden in dieser Ansicht.')}</div>`;
}

export function monthView({days,day,today,events,people,writable,mobile,all,calendar,canMoveDelivery}) {
  const rows=days.map(d=>events.filter(e=>onDay(e,d)));
  const details=(e,d)=>{
    const team=e.staffIds.map(id=>people.get(id));
    const clash=team.length && collision(e,all.filter(o=>o.staffIds.some(id=>e.staffIds.includes(id))),d,d);
    return card(e,team,clash,{compact:true,delivery:true,trip:writable&&!e.weekdays&&(!e.linked||canMoveDelivery)});
  };
  const headings=days.slice(0,7).map(d=>`<strong>${abbreviated(d)}</strong>`).join('');
  const cells=days.map((d,i)=>{
    const entries=rows[i];
    const cls=dateClass(d,today,i,calendar)+(d.slice(0,7)!==day.slice(0,7)?' outside':'');
    const num=Number(d.slice(8)),holiday=calendar.holidays.get(d);
    if (mobile) return `<button class="month-day${cls}" data-trip-date="${d}" data-day="${d}" aria-pressed="${d===day}" aria-label="${dateLabel(d)} · ${entries.length}"><b>${num}</b>${holiday?'<i class="public-mark"></i>':''}<span>${entries.slice(0,4).map(e=>`<i style="--person:${e.status?.colour||people.get(e.staffIds[0])?.colour||'var(--unfilled)'}"></i>`).join('')}</span></button>`;
    return `<div class="month-day${cls}" data-trip-date="${d}">${writable?`<button data-add="${d}" aria-label="${dateLabel(d)} · ${uiText('Termin planen')}"><b>${num}</b>${icon('plus')}</button>`:`<b>${num}</b>`}${holiday?`<small class="public-label" translate="no">${esc(holiday.label)}</small>`:''}${entries.map(e=>details(e,d)).join('')}</div>`;
  }).join('');
  const agenda=mobile?`<div class="agenda" data-trip-date="${day}"><strong>${dateLabel(day)}</strong>${calendar.holidays.has(day)?`<small class="public-label" translate="no">${esc(calendar.holidays.get(day).label)}</small>`:''}${events.filter(e=>onDay(e,day)).map(e=>details(e,day)).join('')||'<span>Keine Termine</span>'}${writable?`<button data-add="${day}">${icon('plus')}Termin planen</button>`:''}</div>`:'';
  return `<div class="month-grid">${headings}${cells}</div>${agenda}`;
}
export function legend(month,statuses=[]) {
  if(month&&statuses.length)return statuses.map(status=>`<span translate="no">${statusDot({status})}${esc(status.name)}</span>`).join('');
  return (month?fieldKinds:['work',...fieldKinds,'holiday','away','publicDay']).map(key=>`<span>${icon(symbols[key])}${labels[key]}</span>`).join('');
}
export const noTeam = writable=>empty('Noch keine Mitarbeitenden erfasst.',writable?'team':'','Mitarbeiter hinzufügen');

export function capacityView(load,people,days,opened,standard) {
  const stat=(name,n,warning=false)=>`<span class="capacity-stat${warning?' over-limit':''}"><span>${name}</span><b>${hours(n)}</b></span>`;
  const red=load.remaining<0;
  const used=load.available?Math.round(100*load.planned/load.available):load.planned?100:0;
  const entries=[...load.people].map(([id,sum])=>{
    const p=people.get(id);
    return `<tr><th translate="no">${esc(p.name)}</th>${days.map(d=>{
      const day=sum.dates.get(d);
      return `<td class="${day.remaining<0?'over-limit':''}">${hours(day.planned)}<small>${hours(day.available)}</small></td>`;
    }).join('')}<td class="${sum.remaining<0?'over-limit':''}"><b>${hours(sum.planned)}</b><small>${hours(sum.available)}</small></td></tr>`;
  }).join('');
  return `<details ${opened?'open':''}>
    <summary>
      <div class="capacity-title"><b>Wochenkapazität</b>${icon('down')}
        <div class="capacity-meter"><i style="width:${Math.min(100,used)}%" class="${red?'over':''}"></i></div>
      </div>
      ${standard?'<span class="capacity-default">Standardwoche (40 h)</span>':''}
      ${stat('Soll',load.target)}${stat('Feiertage',load.publicTime)}${stat('Absenzen',load.absent)}
      ${stat('Verfügbar',load.available)}${stat('Verplant',load.planned)}
      ${stat(red?'Überplant':'Frei',Math.abs(load.remaining),red)}
      ${load.overloaded?`<span class="over-notice"><b>${load.overloaded}×</b> <span>Tageslimit überschritten</span></span>`:''}
    </summary>
    <div class="capacity-details">
      <p>Oben stehen die verplanten Stunden, darunter die verfügbaren Stunden. Alle Einsätze der angezeigten Personen zählen mit.</p>
      <div class="capacity-scroll"><table><thead><tr><th>Mitarbeitende</th>${days.map(d=>`<th>${abbreviated(d)} ${+d.slice(8)}.</th>`).join('')}<th>Woche</th></tr></thead><tbody>${entries}</tbody></table></div>
    </div>
  </details>`;
}
