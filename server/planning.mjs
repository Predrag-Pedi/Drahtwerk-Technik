import {randomUUID} from 'node:crypto';
import {audit} from './db.mjs';
import {fail} from './security.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {validateStaff,validateBooking,conflicts} from '../platform/planning-model.mjs';

const base = '/api/company/planning';
const areas = {staff:'planningStaff',events:'planningEvents'};
const canReadOrders = s => ['read','write'].includes(s.permissions.orders);
const stale = () => fail(409,'Die Planung wurde inzwischen geändert. Bitte neu laden.');

export function planningHandler({db,body,json,freshSession,requireArea,clock,setDeliveryDate}) {
  const records = db.prepare('SELECT id,data,revision FROM records WHERE company_id=? AND area=?');
  const read = (company,area) => records.all(company,area).map(r=>({...JSON.parse(r.data),id:r.id,revision:r.revision}));
  // Only order readers get the picker and unplanned deliveries. A planned job
  // shares its identifier and project label with the team, never the document.
  const orderList = db.prepare(`SELECT id,revision,data ->> '$.number' AS number,
    data ->> '$.project' AS project,data ->> '$.deliveryDate' AS deliveryDate,data ->> '$.status' AS status
    FROM records WHERE company_id=? AND area='orders' ORDER BY updated_at DESC`);
  function snapshot(s) {
    const company=s.company.id, staff=read(company,areas.staff), bookings=read(company,areas.events);
    const orderRows=orderList.all(company);
    const orders=new Map(orderRows.map(o=>[o.id,o]));
    const linked=new Map(bookings.filter(e=>e.linked).map(e=>[e.orderId,e]));
    const events=[];
    function add(event,order) {
      events.push({...event,number:order?.number||'',project:order?.project||''});
    }
    for (const booking of bookings) {
      if (!booking.linked) add(booking,orders.get(booking.orderId));
    }
    for (const order of orderRows) {
      const booking=linked.get(order.id);
      if (order.status==='cancelled' || !order.deliveryDate) {
        if (booking) order.deliveryOnHold=true;
        continue;
      }
      if (!booking && !canReadOrders(s)) continue;
      // The order is the single source of the delivery date, including after
      // moving, clearing or restoring it. Staffing lives in the planning record.
      add({id:'order-'+order.id,revision:0,orderId:order.id,linked:true,kind:'delivery',
        staffIds:[],title:'',from:'',to:'',location:'',notes:'',...booking,
        start:order.deliveryDate,end:order.deliveryDate},order);
    }
    return {staff,events,orders:canReadOrders(s)?orderRows:[]};
  }

  function save(s,area,id,value,revision) {
    const data=JSON.stringify(value),company=s.company.id;
    const previous=db.prepare('SELECT length(CAST(data AS BLOB)) AS bytes FROM records WHERE company_id=? AND area=? AND id=?').get(company,area,id);
    if (companyStorageBytes(db,company)-(previous?.bytes||0)+Buffer.byteLength(data)>companyStorageLimit)
      fail(413,'Speichergrenze des Betriebs erreicht.');
    db.prepare(`INSERT INTO records VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(company_id,area,id) DO UPDATE SET data=excluded.data,revision=excluded.revision,
      updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .run(company,area,id,data,revision+1,s.user.id,new Date(clock()).toISOString());
  }

  function change(s,collection,id,method,input) {
    const state=snapshot(s), area=areas[collection], company=s.company.id;
    const previous=id ? state[collection].find(row=>row.id===id && row.revision) : null;
    if (id && !previous) fail(404,'Eintrag nicht gefunden.');
    if ((previous?.revision||0)!==input.revision) stale();
    if (method==='DELETE') {
      db.prepare('DELETE FROM records WHERE company_id=? AND area=? AND id=?').run(company,area,id);
      audit(db,s.user.id,company,'planning.deleted',id);
      return;
    }
    if (!input.value || typeof input.value!=='object') fail(400,'Angaben fehlen.');
    const target=id||randomUUID();
    if (collection==='staff') {
      const person=validateStaff(input.value);
      save(s,area,target,person,input.revision);
      audit(db,s.user.id,company,'planning.staff',target);
      return target;
    }

    const event=validateBooking(input.value,state.staff,previous);
    if (previous && (previous.linked!==event.linked || (event.linked && previous.orderId!==event.orderId)))
      fail(400,'Verknüpfte Lieferung im Auftrag ändern.');
    if (event.orderId || previous?.orderId) {
      if (!canReadOrders(s)) {
        if (previous?.orderId!==event.orderId || (event.linked && previous.start!==event.start)) requireArea(s,'orders');
      } else if (event.orderId) {
        const order=state.orders.find(o=>o.id===event.orderId);
        if (!order || order.status==='cancelled') fail(400,'Auftrag ist nicht verfügbar.');
        if (event.linked) {
          if (order.revision!==input.orderRevision) stale();
          if (order.deliveryOnHold) fail(409,'Bitte das Lieferdatum im Auftrag wieder eintragen.');
          if (!id && state.events.some(e=>e.linked && e.orderId===order.id && e.revision)) stale();
          if (event.start!==order.deliveryDate) setDeliveryDate(s,order.id,input.orderRevision,event.start);
        } else if (event.kind==='delivery' && order.deliveryDate===event.start && !previous) {
          fail(409,'Bitte die bestehende Lieferung im Lieferplan öffnen.');
        }
      }
    }
    if (input.allowOverlap!==true && conflicts({...event,id},state.events).length)
      fail(409,'Doppelbelegung. Bitte die Planung prüfen.');
    save(s,area,target,event,input.revision);
    audit(db,s.user.id,company,'planning.saved',target);
    return target;
  }

  return async function handle({req,res,s,path,method}) {
    requireArea(s,'planning',method!=='GET');
    if (path===base && method==='GET') return json(res,snapshot(s));
    const match=path.slice(base.length).match(/^\/(staff|events)(?:\/([a-f0-9-]{36}))?$/);
    if (!match) fail(404,'Eintrag nicht gefunden.');
    const [,collection,id]=match;
    if (!(id ? method==='PUT'||(method==='DELETE' && collection==='events') : method==='POST'))
      fail(405,'Methode nicht erlaubt.');
    const input=await body(req,65536);
    db.exec('BEGIN IMMEDIATE');
    let result;
    try {
      const writer=freshSession(req,s);
      requireArea(writer,'planning',true);
      const savedId=change(writer,collection,id,method,input);
      result={...snapshot(writer),savedId};
      db.exec('COMMIT');
    } catch(error) {
      db.exec('ROLLBACK');
      throw error;
    }
    json(res,result,method==='POST'?201:200);
  };
}
