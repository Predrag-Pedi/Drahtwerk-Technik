import {deliveryMatches} from '../platform/delivery-model.mjs';
import {planningNotices} from './planning-notices.mjs';
import {swissDay} from '../platform/model.mjs';
import {retain} from './recycle.mjs';
import {recordChanges,saveTrackedRecord} from './changes.mjs';
import {bookingUndo} from './planning-undo.mjs';
import {randomUUID} from 'node:crypto';
import {audit} from './db.mjs';
import {fail} from './security.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {validateStaff,validateBooking,conflicts,nextColour,isAway,afterDeparture,beforeEntry,availableOn,validDay,monday,movableWeek,shiftBooking} from '../platform/planning-model.mjs';
import {calendarOf,publicEvents,validateYear,validateWeek} from '../platform/planning-hours.mjs';
import {validateResources,vehicleConflict,plantConflict,weekCopies} from '../platform/planning-resources.mjs';
import {swissHolidays} from './swiss-holidays.mjs';

const base = '/api/company/planning';
const areas = {staff:'planningStaff',events:'planningEvents'};
const canReadOrders = s => ['read','write'].includes(s.permissions.orders);
const stale = () => fail(409,'Die Planung wurde inzwischen geändert. Bitte neu laden.');

// The original view was a JSON array or null. Remember layout independently
// so the shortcut for personal assignments never resets a custom order.
function readView(row) {
  if(!row)return {};
  const value=JSON.parse(row.staff_ids);
  return Array.isArray(value)||value===null?{visibleStaff:value}:value;
}
function nextView(before,input,staff,groups) {
  const valid=new Set(staff.map(p=>p.id));
  const ids=input?.staffIds;
  if(ids!==null&&(!Array.isArray(ids)||!ids.length||ids.length!==new Set(ids).size||ids.some(id=>!valid.has(id))))
    fail(400,'Mitarbeiterauswahl prüfen.');
  const result={...before,visibleStaff:ids};
  if(input.layout!==undefined) {
    const {order,grouped,collapsed}=input.layout||{};
    if(!Array.isArray(order)||new Set(order).size!==order.length||order.some(id=>!valid.has(id))||
      typeof grouped!=='boolean'||!Array.isArray(collapsed)||new Set(collapsed).size!==collapsed.length||
      collapsed.some(id=>id!==''&&!groups.some(g=>g.id===id)))fail(400,'Reihenfolge und Gruppen prüfen.');
    result.layout={order,grouped,collapsed};
  }
  return result;
}

export function planningHandler({db,body,json,freshSession,requireArea,clock,setDeliveryDate}) {
  const records = db.prepare('SELECT id,data,revision FROM records WHERE company_id=? AND area=?');
  const read = (company,area) => records.all(company,area).map(r=>({...JSON.parse(r.data),id:r.id,revision:r.revision}));
  // Only order readers get the picker and unplanned deliveries. A planned job
  // shares its identifier and project label with the team, never the document.
  const orderList = db.prepare(`SELECT id,revision,data ->> '$.number' AS number,
    data ->> '$.project' AS project,data ->> '$.deliveryDate' AS deliveryDate,data ->> '$.status' AS status,
    data ->> '$.address' AS address,data ->> '$.contact' AS contact,
    (SELECT json_group_array(json_object('id',p.value ->> '$.id','name',p.value ->> '$.name'))
      FROM json_each(records.data,'$.plants') p WHERE p.type='object') AS plants
    FROM records WHERE company_id=? AND area='orders' ORDER BY updated_at DESC`);
  // Never put signature strokes, addresses from the receipt or order prices in the schedule.
  const receiptList=db.prepare(`SELECT r.id AS orderId,n.value ->> '$.id' AS id,n.value ->> '$.number' AS number,
    n.value ->> '$.date' AS date,json_type(n.value,'$.requiresSignature')='false' AS waived,json_type(n.value,'$.signature')='object' AS signed,
    (SELECT json_group_array(json_object('id',p.value ->> '$.id')) FROM json_each(n.value,'$.plants') p) AS plants
    FROM records r,json_each(r.data,'$.deliveryNotes') n WHERE r.company_id=? AND r.area='orders'`);
  const companyAccounts=db.prepare(`SELECT id,name FROM users WHERE company_id=? AND role!='developer'
    AND enabled=1 AND deleted_at IS NULL ORDER BY name COLLATE NOCASE,id`);
  const getView=db.prepare('SELECT staff_ids FROM planning_views WHERE company_id=? AND user_id=?');
  const setView=db.prepare(`INSERT INTO planning_views(company_id,user_id,staff_ids) VALUES (?,?,?)
    ON CONFLICT(company_id,user_id) DO UPDATE SET staff_ids=excluded.staff_ids`);
  function snapshot(s,personalOnly=false) {
    const company=s.company.id, writer=s.permissions.planning==='write', own=personalOnly||s.permissions.planning==='own';
    const accounts=new Map(companyAccounts.all(company).map(a=>[a.id,a]));
    const staff=[];
    let myStaffId='';
    for (const p of read(company,areas.staff)) {
      const account=accounts.get(p.userId);
      if (account?.id===s.user.id) myStaffId=p.id;
      else if (own) continue;
      if (account) p.name=account.name;
      if (!writer) delete p.userId;
      staff.push(p);
    }
    // Scope before sending any customer data, including the order list, to a personal login.
    if (own&&!myStaffId) return {staff:[],events:[],orders:[],myStaffId,own};
    const settings=read(company,'planningCalendar');
    const schedule=settings.find(row=>row.id==='week');
    const years=settings.filter(row=>row.year);
    const resources=settings.find(row=>row.id==='resources')||{groups:[],statuses:[],vehicles:[],revision:0};
    const bookings=read(company,areas.events);
    const orderRows=orderList.all(company).map(row=>{
      const plants=JSON.parse(row.plants).filter(p=>typeof p.id==='string'&&typeof p.name==='string');
      return {...row,plants,address:typeof row.address==='string'?row.address:'',contact:typeof row.contact==='string'?row.contact:''};
    });
    const orders=new Map(orderRows.map(o=>[o.id,o]));
    const receipts=new Map();
    for(const {orderId,plants,signed,waived,...note} of receiptList.all(company)){
      if(!receipts.has(orderId))receipts.set(orderId,[]);
      receipts.get(orderId).push({...note,signed:!!signed,...(waived?{requiresSignature:false}:{}),plants:JSON.parse(plants)});
    }
    const linked=new Map(bookings.filter(e=>e.linked).map(e=>[e.orderId,e]));
    const events=[];
    const roster=new Map(staff.map(p=>[p.id,p]));
    function add(event,order) {
      if (own && !event.staffIds.includes(myStaffId)) return;
      if (own) event={...event,staffIds:[myStaffId]};
      if(!writer&&!event.staffIds.includes(myStaffId)&&['sick','accident'].includes(event.kind))
        event={...event,kind:'away',title:'Abwesenheit',notes:'',location:''};
      const plant=event.plantId&&order?.plants.find(p=>p.id===event.plantId);
      if(event.kind==='delivery'&&order&&(canReadOrders(s)||myStaffId&&event.staffIds.includes(myStaffId))){
        const deliveryNotes=(receipts.get(order.id)||[]).filter(n=>deliveryMatches(n,event)).map(({plants,...summary})=>summary);
        if(deliveryNotes.length)event={...event,deliveryNotes};
      }
      events.push({...event,...(plant?{plantName:plant.name}:{}),number:order?.number||'',project:order?.project||''});
    }
    for (const booking of bookings) {
      const order=orders.get(booking.orderId);
      if (!booking.linked&&!(booking.kind==='delivery'&&booking.plantId&&order?.status==='cancelled')) add(booking,order);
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
      // Orders can move independently of the planner, even after a cancellation.
      // Keep the original assignment on file, but never count a departed person.
      const staffIds=(booking?.staffIds||[]).filter(id=>{
        const p=roster.get(id);
        return p&&(!(p.firstDay||p.lastDay)||availableOn(p,order.deliveryDate));
      });
      add({id:'order-'+order.id,revision:0,orderId:order.id,linked:true,kind:'delivery',
        title:'',from:'',to:'',location:'',notes:'',...booking,staffIds,
        start:order.deliveryDate,end:order.deliveryDate},order);
    }
    const assignedOrders=new Set(events.map(e=>e.orderId));
    const {notices,...view}=readView(!own&&getView.get(company,s.user.id));
    const visibleResources=own?{
      groups:[],vehicles:resources.vehicles.filter(v=>events.some(e=>e.vehicleId===v.id)),
      statuses:resources.statuses.filter(t=>events.some(e=>e.statusId===t.id))
    }:resources;
    return {staff,events,myStaffId,own,schedule,years,resources:visibleResources,...view,
      orders:canReadOrders(s)?orderRows.filter(o=>!own||assignedOrders.has(o.id)):[],
      ...(writer?{accounts:[...accounts.values()]}:{})};
  }

  function save(s,area,id,value,revision,quota,restoredId) {
    const data=JSON.stringify(value),company=s.company.id;
    const previous=revision&&db.prepare('SELECT data,length(CAST(data AS BLOB)) AS bytes FROM records WHERE company_id=? AND area=? AND id=?').get(company,area,id);
    const size=quota??{bytes:companyStorageBytes(db,company)};
    size.bytes+=Buffer.byteLength(data)-(previous?.bytes||0);
    if (size.bytes>companyStorageLimit) fail(413,'Speichergrenze des Betriebs erreicht.');
    saveTrackedRecord(db,s,clock,area,id,previous,value,data,revision+1,restoredId);
  }

  function importAccounts(s,ids) {
    if (!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length) fail(400,'Benutzerauswahl prüfen.');
    const company=s.company.id;
    const accounts=new Map(companyAccounts.all(company).map(a=>[a.id,a]));
    const staff=read(company,areas.staff);
    const linked=new Set(staff.map(p=>p.userId));
    const used=new Set(staff.filter(p=>p.active).map(p=>p.colour));
    const quota={bytes:companyStorageBytes(db,company)};
    for (const userId of ids) {
      const user=accounts.get(userId);
      if (!user) fail(400,'Benutzerauswahl prüfen.');
      if (linked.has(userId)) fail(409,'Dieses Benutzerkonto ist bereits verknüpft.');
      const colour=nextColour(used), id=randomUUID();
      used.add(colour);
      save(s,areas.staff,id,validateStaff({name:user.name,colour,active:true,userId}),0,quota);
      audit(db,s.user.id,company,'planning.staff',id);
    }
  }

  const undo=bookingUndo({db,clock,save,setDeliveryDate,requireArea});

  function copyWeek(s,input,log) {
    const {source,target,items,staffIds}=input.value||{};
    const state=snapshot(s),calendar=calendarOf(state);
    if(![source,target].every(d=>validDay(d)&&d>='1000-01-01'&&d<='9998-12-25'&&d===monday(d))||source===target||
      !Array.isArray(items)||!items.length||items.length>500||new Set(items.map(i=>i?.id)).size!==items.length||
      !Array.isArray(staffIds)||!staffIds.length||staffIds.some(id=>!state.staff.some(p=>p.id===id)))fail(400,'Auswahl und Zielwoche prüfen.');
    const selected=items.map(item=>{
      const e=state.events.find(e=>e.id===item?.id&&e.kind==='work');
      if(!e||e.revision!==item.revision)stale();
      if(e.orderId){
        requireArea(s,'orders');
        if(!state.orders.some(o=>o.id===e.orderId&&o.status!=='cancelled'))fail(400,'Auftrag ist nicht verfügbar.');
      }
      return e;
    });
    const copies=weekCopies(selected,state.staff.filter(p=>staffIds.includes(p.id)),source,target,calendar);
    if(!copies.length||copies.length>1000)fail(400,'Auswahl und Zielwoche prüfen.');
    const quota={bytes:companyStorageBytes(db,s.company.id)};
    const entries=state.events.concat(publicEvents(calendar,staffIds));
    for(const copy of copies) {
      const value=validateBooking(copy,state.staff,null,calendar.holidays);
      if(conflicts(value,entries,calendar.holidays).length)fail(409,'Doppelbelegung in der Zielwoche. Es wurde nichts kopiert.');
      const id=randomUUID();
      save(s,areas.events,id,value,0,quota);
      log.created(id);
      entries.push({...value,id});
      audit(db,s.user.id,s.company.id,'planning.saved',id);
    }
  }

  function change(s,collection,id,method,input,log) {
    if(collection==='copy-week')return copyWeek(s,input,log);
    if(collection==='resources'){
      const company=s.company.id,area='planningCalendar';
      const current=read(company,area).find(r=>r.id==='resources');
      if((current?.revision||0)!==input.revision)stale();
      const catalog=validateResources(input.value);
      // Include suspended deliveries, so restoring an order cannot leave an orphan.
      const bookings=read(company,areas.events);
      for(const [key,ref,records] of [['groups','groupId',read(company,areas.staff)],['vehicles','vehicleId',bookings],['statuses','statusId',bookings]]){
        const ids=new Set(catalog[key].map(v=>v.id));
        if(records.some(e=>e[ref]&&!ids.has(e[ref])))fail(409,'Dieser Eintrag wird noch verwendet.');
      }
      save(s,area,'resources',catalog,input.revision);
      audit(db,s.user.id,company,'planning.resources','resources');
      return 'resources';
    }
    if (collection==='import') return importAccounts(s,input.userIds);
    if (collection==='schedule'||collection==='holidays') {
      const company=s.company.id,area='planningCalendar';
      const calendar=collection==='schedule'?{week:validateWeek(input.value?.week)}:validateYear(input.value);
      const key=collection==='schedule'?'week':'year-'+calendar.year;
      const record=read(company,area).find(r=>r.id===key);
      if((record?.revision||0)!==input.revision)stale();
      // Reopening a holiday can reactivate a recurring vehicle or plant reservation.
      if(collection==='holidays'&&record?.days.some(d=>d.part==='full'&&!calendar.days.some(n=>n.part==='full'&&n.date===d.date))){
        const state=snapshot(s);
        const holidays=calendarOf({years:[...state.years.filter(y=>y.year!==calendar.year),calendar]}).holidays;
        for(const e of state.events.filter(e=>e.weekdays&&e.skipHolidays)){
          if(vehicleConflict(e,state.events,holidays))fail(409,'Fahrzeug bereits reserviert. Bitte die Zuteilung im Lieferplan prüfen.');
          if(plantConflict(e,state.events,holidays))fail(409,'Diese Anlage ist an diesem Tag bereits eingeplant.');
        }
      }
      save(s,area,key,calendar,input.revision);
      audit(db,s.user.id,company,collection==='schedule'?'planning.schedule':'planning.holidays',key);
      return key;
    }
    const state=snapshot(s), area=areas[collection], company=s.company.id;
    const previous=id ? state[collection].find(row=>row.id===id && row.revision) : null;
    if (id && !previous) fail(404,'Eintrag nicht gefunden.');
    if ((previous?.revision||0)!==input.revision) stale();
    if (method==='DELETE') {
      const stored=db.prepare('SELECT data,revision FROM records WHERE company_id=? AND area=? AND id=?').get(company,area,id);
      retain(db,s,clock,area,id,stored);
      db.prepare('DELETE FROM records WHERE company_id=? AND area=? AND id=?').run(company,area,id);
      recordChanges(db,s,clock,area,id,JSON.stringify(previous),undefined);
      audit(db,s.user.id,company,'planning.deleted',id);
      return;
    }
    if (!input.value || typeof input.value!=='object') fail(400,'Angaben fehlen.');
    const target=id||randomUUID();
    if (collection==='staff') {
      const person=validateStaff({...previous,...input.value});
      if(person.groupId&&!state.resources.groups.some(g=>g.id===person.groupId))fail(400,'Unbekannte Gruppe.');
      if(person.firstDay&&state.events.some(e=>e.staffIds.includes(id)&&beforeEntry(e,person.firstDay)))
        fail(409,'Vor dem Eintritt sind bereits Einsätze vorhanden.');
      if (person.lastDay && state.events.some(e=>e.staffIds.includes(id)&&afterDeparture(e,person.lastDay)))
        fail(409,'Bitte zuerst die Einsätze nach dem letzten Arbeitstag anpassen.');
      if (person.userId) {
        const user=state.accounts.find(a=>a.id===person.userId);
        if (!user&&person.userId!==previous?.userId) fail(400,'Benutzerauswahl prüfen.');
        if (state.staff.some(p=>p.id!==id&&p.userId===person.userId)) fail(409,'Dieses Benutzerkonto ist bereits verknüpft.');
        if (user) person.name=user.name;
      }
      save(s,area,target,person,input.revision);
      audit(db,s.user.id,company,'planning.staff',target);
      return target;
    }

    // A multi-person work bar may be shortened for one person. Keep everybody
    // else's original booking and create the adjusted one in the same transaction.
    const single=input.onlyStaffId;
    if (single && (!previous||previous.staffIds.length<2||!previous.staffIds.includes(single)||
        (previous.kind!=='work'&&!isAway(previous.kind)))) fail(400,'Mitarbeiterauswahl prüfen.');
    const draft=single?{...previous,start:input.value.start,end:input.value.end,staffIds:[input.replaceWith||single]}:input.value;
    const calendar=calendarOf(state);
    if(single&&previous.weekdays){
      const days=(Date.parse(draft.start)-Date.parse(previous.start))/86400000;
      const shifted=shiftBooking(previous,'move',days);
      if(!movableWeek(previous)||shifted.start!==draft.start||shifted.end!==draft.end)fail(400,'Eine Serie im Formular bearbeiten.');
      Object.assign(draft,shifted);
    }
    if(single&&input.replaceWith&&previous.staffIds.includes(input.replaceWith))fail(400,'Bereits zugeteilt.');
    const event=validateBooking(draft,state.staff,previous,calendar.holidays);
    if(previous&&(previous.kind==='vehicle')!==(event.kind==='vehicle'))fail(400,'Ungültige Einsatzart.');
    if(event.statusId&&!state.resources.statuses.some(t=>t.id===event.statusId))fail(400,'Unbekannter Lieferstatus.');
    if(event.vehicleId){
      const vehicle=state.resources.vehicles.find(v=>v.id===event.vehicleId);
      if(!vehicle||vehicle.retired&&previous?.vehicleId!==vehicle.id)fail(400,'Fahrzeug nicht verfügbar.');
      if(vehicleConflict({...event,id},state.events,calendar.holidays))fail(409,'Fahrzeug ist für diesen Zeitraum bereits reserviert.');
    }
    if (previous && (previous.linked!==event.linked || (event.linked && previous.orderId!==event.orderId)))
      fail(400,'Verknüpfte Lieferung im Auftrag ändern.');
    if (event.orderId || previous?.orderId) {
      if (!canReadOrders(s)) {
        if (previous?.orderId!==event.orderId || previous?.plantId!==event.plantId || (event.linked && previous.start!==event.start)) requireArea(s,'orders');
      } else if (event.orderId) {
        const order=state.orders.find(o=>o.id===event.orderId);
        if (!order || order.status==='cancelled') fail(400,'Auftrag ist nicht verfügbar.');
        if(event.plantId&&!order.plants.some(p=>p.id===event.plantId))fail(400,'Anlage und Auftrag prüfen.');
        if (event.linked) {
          if (order.revision!==input.orderRevision) stale();
          if (order.deliveryOnHold) fail(409,'Bitte das Lieferdatum im Auftrag wieder eintragen.');
          if (!id && state.events.some(e=>e.linked && e.orderId===order.id && e.revision)) stale();
          if (event.start!==order.deliveryDate) {
            log.order(order);
            setDeliveryDate(s,order.id,input.orderRevision,event.start);
          }
        } else if (event.kind==='delivery' && order.deliveryDate===event.start && !previous && !event.plantId) {
          fail(409,'Bitte die bestehende Lieferung im Lieferplan öffnen.');
        }
      }
    }
    if(plantConflict({...event,id},state.events,calendar.holidays))fail(409,'Diese Anlage ist an diesem Tag bereits eingeplant.');
    const busy=isAway(event.kind)?state.events:state.events.concat(publicEvents(calendar,event.staffIds));
    if (input.allowOverlap!==true && conflicts({...event,id},busy,calendar.holidays).length)
      fail(409,'Doppelbelegung. Bitte die Planung prüfen.');
    if (single) {
      const rest=validateBooking({...previous,staffIds:previous.staffIds.filter(p=>p!==single)},state.staff,previous);
      save(s,area,target,rest,input.revision);
      audit(db,s.user.id,company,'planning.saved',target);
    }
    const eventId=single?randomUUID():target;
    if(!id||single)log.created(eventId);
    save(s,area,eventId,event,single?0:input.revision);
    audit(db,s.user.id,company,'planning.saved',eventId);
    return eventId;
  }

  function alerts(s,state,ack) {
    if(!state.myStaffId||s.support)return {dates:[]};
    const company=s.company.id,view=readView(getView.get(company,s.user.id));
    const {dates,days,current,token}=planningNotices(state,swissDay(new Date(clock())),view.notices);
    if(ack!==undefined&&ack!==token)stale();
    if(ack||!view.notices||Object.keys(days)[0]!==Object.keys(view.notices)[0]){
      setView.run(company,s.user.id,JSON.stringify({...view,notices:ack?current:days}));
    }
    return {dates:ack?[]:dates,token};
  }

  async function handle({req,res,s,path,method}) {
    if(path===base+'/alerts'&&['GET','PUT'].includes(method)){
      const input=method==='PUT'?await body(req,1024):null;
      const current=method==='PUT'?freshSession(req,s):s;
      requireArea(current,'planning');
      if(method==='PUT'&&!input?.token)fail(400,'Bitte den Plan aktualisieren.');
      return json(res,alerts(current,snapshot(current,true),input?.token));
    }
    // A personal view never changes the shared schedule or the user's permissions.
    if (path===base+'/view' && method==='PUT') {
      const input=await body(req,512*1024);
      const current=freshSession(req,s);
      requireArea(current,'planning');
      if (current.permissions.planning==='own') fail(403,'Kein Zugriff auf den Teamplan.');
      const company=current.company.id;
      const groups=read(company,'planningCalendar').find(r=>r.id==='resources')?.groups||[];
      const view=nextView(readView(getView.get(company,current.user.id)),input,read(company,areas.staff),groups);
      setView.run(company,current.user.id,JSON.stringify(view));
      const state=snapshot(current);
      if(state.myStaffId)state.alerts=alerts(current,state);
      return json(res,state);
    }
    requireArea(s,'planning',method!=='GET');
    if (path===base && method==='GET') {
      const state=snapshot(s);
      if(state.myStaffId)state.alerts=alerts(s,state);
      return json(res,state);
    }
    if(path===base+'/holidays'&&method==='GET') {
      requireArea(s,'planning',true);
      const year=Number(new URL(req.url,'http://localhost').searchParams.get('year'));
      const result=await swissHolidays(year);
      requireArea(freshSession(req,s),'planning',true);
      return json(res,result);
    }
    const match=path.slice(base.length).match(/^\/(staff|events|import|schedule|holidays|resources|copy-week|undo)(?:\/([a-f0-9-]{36}))?$/);
    if (!match) fail(404,'Eintrag nicht gefunden.');
    const [,collection,id]=match;
    if ((id&&!Object.hasOwn(areas,collection)) || !(id ? method==='PUT'||(method==='DELETE' && collection==='events') : method==='POST'))
      fail(405,'Methode nicht erlaubt.');
    const input=await body(req,['resources','copy-week'].includes(collection)?512*1024:65536);
    db.exec('BEGIN IMMEDIATE');
    let result;
    try {
      const writer=freshSession(req,s);
      requireArea(writer,'planning',true);
      if(collection==='undo') {
        undo.restore(writer,input.value?.token);
        result=snapshot(writer);
      } else {
        const log=['events','copy-week'].includes(collection)?undo.begin(writer,id):null;
        const savedId=change(writer,collection,id,method,input,log);
        if(!log)undo.discard(writer.company.id);
        result={...snapshot(writer),savedId,...(log?{undo:log.finish()}:{})};
      }
      if(result.myStaffId)result.alerts=alerts(writer,result);
      db.exec('COMMIT');
    } catch(error) {
      db.exec('ROLLBACK');
      throw error;
    }
    json(res,result,method==='POST'?201:200);
  };

  handle.snapshot=snapshot;
  handle.restoreEvent=(s,row,value)=>{
    const state=snapshot(s),calendar=calendarOf(state);
    if(db.prepare("SELECT 1 FROM records WHERE company_id=? AND area='planningEvents' AND id=?").get(s.company.id,row.record_id))stale();
    if(value.orderId){
      requireArea(s,'orders');
      const order=state.orders.find(o=>o.id===value.orderId);
      if(!order||order.status==='cancelled'||value.plantId&&!order.plants.some(p=>p.id===value.plantId))fail(409,'Auftrag oder Anlage ist nicht verfügbar.');
      if(value.linked){
        if(!order.deliveryDate||state.events.some(e=>e.linked&&e.orderId===order.id&&e.revision))stale();
        value.start=value.end=order.deliveryDate;
      }
    }
    const event=validateBooking(value,state.staff,null,calendar.holidays);
    if(event.statusId&&!state.resources.statuses.some(t=>t.id===event.statusId))fail(409,'Unbekannter Lieferstatus.');
    if(event.vehicleId&&!state.resources.vehicles.some(v=>v.id===event.vehicleId&&!v.retired))fail(409,'Fahrzeug nicht verfügbar.');
    const others=state.events.filter(e=>!(event.linked&&e.linked&&e.orderId===event.orderId&&!e.revision));
    if(vehicleConflict(event,others,calendar.holidays)||plantConflict(event,others,calendar.holidays)||
      conflicts(event,isAway(event.kind)?others:others.concat(publicEvents(calendar,event.staffIds)),calendar.holidays).length)
      fail(409,'Doppelbelegung. Bitte die Planung prüfen.');
    save(s,'planningEvents',row.record_id,event,row.revision,undefined,row.record_id);
    undo.discard(s.company.id);
  };
  return handle;
}
