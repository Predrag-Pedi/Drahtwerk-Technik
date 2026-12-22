const fail=message=>{throw Object.assign(Error(message),{status:400});};
const time=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
export const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
export const hours=n=>Number((n/60).toFixed(2))+' h';
export const defaultShift=()=>({from:'07:30',pause:'12:00',resume:'13:00',to:'16:30'});
export const defaultWeek=()=>Array.from({length:7},(_,i)=>i<5?defaultShift():null);
export const netMinutes=s=>s?minutes(s.to)-minutes(s.from)-(s.pause?minutes(s.resume)-minutes(s.pause):0):0;
export const weekTotal=week=>week.reduce((n,s)=>n+netMinutes(s),0);
export function validateWeek(week) {
  if(!Array.isArray(week)||week.length!==7||!week.some(Boolean)) fail('Mindestens einen Arbeitstag wählen.');
  return week.map(s=>{
    if(s===null) return null;
    if(!s||!time(s.from)||!time(s.to)||s.from>=s.to||
      ((s.pause||s.resume)&&(!time(s.pause)||!time(s.resume)||s.from>=s.pause||s.pause>=s.resume||s.resume>=s.to)))
      fail('Arbeitsbeginn, Pause und Arbeitsende prüfen.');
    return {from:s.from,to:s.to,pause:s.pause||'',resume:s.resume||''};
  });
}
// Keep individual shift starts and breaks. Allocate the requested total to the minute.
export function distribute(week,total) {
  const count=week.filter(Boolean).length;
  if(!count||!Number.isSafeInteger(total)||total<count)fail('Wochenstunden prüfen.');
  let extra=total%count;
  return validateWeek(week.map(s=>{
    if(!s)return null;
    const to=minutes(s.from)+Math.floor(total/count)+(extra>0?1:0)+(s.pause?minutes(s.resume)-minutes(s.pause):0);
    if(extra>0)extra--;
    return {...s,to:clock(to)};
  }));
}

// For short shifts, drop a break that falls at or beyond the end of work.
export function partTime(week,percent,normalMinutes) {
  const count=week.filter(Boolean).length;
  const total=Math.round(normalMinutes*percent/100);
  if(!count||!Number.isFinite(total)||total<count||percent>100)fail('Pensum und Arbeitstage prüfen.');
  let extra=total%count;
  return validateWeek(week.map(s=>{
    if(!s)return null;
    let end=minutes(s.from)+Math.floor(total/count)+(extra>0?1:0);
    extra--;
    if(s.pause&&end>minutes(s.pause))end+=minutes(s.resume)-minutes(s.pause);
    else return {...s,pause:'',resume:'',to:clock(end)};
    return {...s,to:clock(end)};
  }));
}
