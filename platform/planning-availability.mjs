import {availableOn,validDay,durationDays,addDays,occurs,weekday,overlaps} from './planning-model.mjs';
import {jobMinutes,publicEvents} from './planning-hours.mjs';

// The finder and the assignment filter use exactly the dates that will be
// booked. Never treat a skipped or invalid series as a free period.
export function availability(range,staff,events,calendar) {
  const {start,end,from,to}=range;
  const n=durationDays(range);
  if(!validDay(start)||!validDay(end)||start<'1000-01-01'||end>'9998-12-31'||n<1||n>366||
     ((from||to)&&(!from||!to||to<=from)))return null;
  const days=[];
  for(let i=0;i<n;i++){
    const day=addDays(start,i);
    if(occurs(range,day,calendar.holidays))days.push(day);
  }
  if(!days.length)return null;
  const closed=publicEvents(calendar,[]).filter(e=>overlaps(range,e,calendar.holidays));
  const occupied=new Set();
  for(const e of events) {
    if(range.id&&range.id===e.id||!e.staffIds.length||!overlaps(range,e,calendar.holidays))continue;
    for(const id of e.staffIds)occupied.add(id);
  }
  const free=[];
  for(const p of staff) {
    if(occupied.has(p.id)||!availableOn(p,days[0])||!availableOn(p,days.at(-1)))continue;
    const week=p.week||calendar.week;
    let minutes=0;
    const matches=days.every(day=>{
      const shift=week[weekday(day)];
      if(!shift||from&&(from<shift.from||to>shift.to))return false;
      const net=jobMinutes(range,shift,week);
      minutes+=net;
      return net>0;
    });
    if(matches&&!closed.length)free.push({person:p,minutes});
  }
  return {free,days,closed};
}
