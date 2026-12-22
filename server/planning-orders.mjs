import {fail} from './security.mjs';
import {calendarOf} from '../platform/planning-hours.mjs';
import {vehicleConflict,plantConflict} from '../platform/planning-resources.mjs';

// Order edits can reschedule the main trip or reactivate suspended deliveries.
// Check reservations in the order transaction, even for a user without planning rights.
export function checkOrderTrips(db,company,id,before,next) {
  if(next.status==='cancelled'||(before.status!=='cancelled'&&before.deliveryDate===next.deliveryDate))return;
  const rows=area=>db.prepare('SELECT id,data FROM records WHERE company_id=? AND area=?')
    .all(company,area).map(row=>({...JSON.parse(row.data),id:row.id}));
  const bookings=rows('planningEvents');
  if(!bookings.some(e=>e.orderId===id&&(e.linked||e.plantId&&e.kind==='delivery')))return;
  const orders=new Map(db.prepare("SELECT id,data->>'$.deliveryDate' AS deliveryDate,data->>'$.status' AS status FROM records WHERE company_id=? AND area='orders'")
    .all(company).map(o=>[o.id,o]));
  orders.set(id,next);
  const trips=[];
  for(const e of bookings){
    const order=orders.get(e.orderId);
    if(e.linked) {
      if(!order?.deliveryDate||order.status==='cancelled')continue;
      trips.push({...e,start:order.deliveryDate,end:order.deliveryDate});
    }else if(!(e.kind==='delivery'&&e.plantId&&order?.status==='cancelled'))trips.push(e);
  }
  const calendar=calendarOf({years:rows('planningCalendar').filter(r=>r.year)});
  for(const e of trips) {
    if(e.orderId!==id||(!e.linked&&!(before.status==='cancelled'&&e.kind==='delivery'&&e.plantId)))continue;
    if(vehicleConflict(e,trips,calendar.holidays))fail(409,'Fahrzeug bereits reserviert. Bitte die Zuteilung im Lieferplan prüfen.');
    if(plantConflict(e,trips,calendar.holidays))
      fail(409,'Diese Anlage ist an diesem Tag bereits eingeplant.');
  }
}
