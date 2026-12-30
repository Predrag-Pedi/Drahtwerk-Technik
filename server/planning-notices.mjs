import {digest} from './security.mjs';
import {calendarOf} from '../platform/planning-hours.mjs';
import {addDays,occurs,weekday} from '../platform/planning-model.mjs';

// Compare only the next seven Swiss civil days. Store no history of places,
// notes or job names in a user's settings, even when a job is reassigned.
export function planningNotices(state,today,previous) {
  const id=state.myStaffId;
  const mine=state.events.filter(e=>e.staffIds.includes(id));
  const calendar=calendarOf(state),week=calendar.personal.get(id)||calendar.week;
  const days={},dates=[],current={};
  for(let i=0;i<7;i++){
    const day=addDays(today,i);
    const jobs=mine.filter(e=>occurs(e,day,calendar.holidays)).map(e=>[
      e.id,e.kind,e.activity,e.number,e.project,e.title,e.plantName,e.from,e.to,e.location,e.notes,e.arrival,
      e.contact,e.phone,e.equipment,state.resources?.vehicles.find(v=>v.id===e.vehicleId)?.plate||e.vehicleId,
      state.resources?.statuses.find(t=>t.id===e.statusId)?.name
    ]).sort(([a],[b])=>a.localeCompare(b));
    current[day]=digest(JSON.stringify([id,week[weekday(day)],calendar.holidays.get(day),jobs]));
    days[day]=previous?.[day]??current[day];
    if(days[day]!==current[day])dates.push(day);
  }
  return {dates,days,current,token:digest(JSON.stringify(current))};
}
