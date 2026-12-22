import {randomUUID} from 'node:crypto';
import {audit} from './db.mjs';
import {fail} from './security.mjs';
import {companyStorageBytes,companyStorageLimit} from './storage.mjs';
import {validateStaff,validateBooking,conflicts,nextColour,isAway,afterDeparture} from '../platform/planning-model.mjs';
import {calendarOf,publicEvents,validateYear,validateWeek} from '../platform/planning-hours.mjs';
import {swissHolidays} from './swiss-holidays.mjs';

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
  const companyAccounts=db.prepare(`SELECT id,name FROM users WHERE company_id=? AND role!='developer'
    AND enabled=1 AND deleted_at IS NULL ORDER BY name COLLATE NOCASE,id`);
  const getView=db.prepare('SELECT staff_ids FROM planning_views WHERE company_id=? AND user_id=?');
  const setView=db.prepare(`INSERT INTO planning_views(company_id,user_id,staff_ids) VALUES (?,?,?)
    ON CONFLICT(company_id,user_id) DO UPDATE SET staff_ids=excluded.staff_ids`);
  function snapshot(s) {
    const company=s.company.id, writer=s.permissions.planning==='write', own=s.permissions.planning==='own';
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
    const bookings=read(company,areas.events);
    const orderRows=orderList.all(company);
    const orders=new Map(orderRows.map(o=>[o.id,o]));
    const linked=new Map(bookings.filter(e=>e.linked).map(e=>[e.orderId,e]));
    const events=[];
    const departures=new Map(staff.filter(p=>p.lastDay).map(p=>[p.id,p.lastDay]));
    function add(event,order) {
      if (own && !event.staffIds.includes(myStaffId)) return;
      if (own) event={...event,staffIds:[myStaffId]};
      if(!writer&&!event.staffIds.includes(myStaffId)&&['sick','accident'].includes(event.kind))
        event={...event,kind:'away',title:'Abwesenheit',notes:'',location:''};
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
      // Orders can move independently of the planner, even after a cancellation.
      // Keep the original assignment on file, but never count a departed person.
      const staffIds=(booking?.staffIds||[]).filter(id=>!departures.has(id)||order.deliveryDate<=departures.get(id));
      add({id:'order-'+order.id,revision:0,orderId:order.id,linked:true,kind:'delivery',
        title:'',from:'',to:'',location:'',notes:'',...booking,staffIds,
        start:order.deliveryDate,end:order.deliveryDate},order);
    }
    const assignedOrders=new Set(events.map(e=>e.orderId));
    const view=!own&&getView.get(company,s.user.id);
    return {staff,events,myStaffId,own,schedule,years,
      ...(view?{visibleStaff:JSON.parse(view.staff_ids)}:{}),
      orders:canReadOrders(s)?orderRows.filter(o=>!own||assignedOrders.has(o.id)):[],
      ...(writer?{accounts:[...accounts.values()]}:{})};
  }

  function save(s,area,id,value,revision,quota) {
    const data=JSON.stringify(value),company=s.company.id;
    const previous=revision&&db.prepare('SELECT length(CAST(data AS BLOB)) AS bytes FROM records WHERE company_id=? AND area=? AND id=?').get(company,area,id);
    const size=quota??{bytes:companyStorageBytes(db,company)};
    size.bytes+=Buffer.byteLength(data)-(previous?.bytes||0);
    if (size.bytes>companyStorageLimit) fail(413,'Speichergrenze des Betriebs erreicht.');
    db.prepare(`INSERT INTO records VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(company_id,area,id) DO UPDATE SET data=excluded.data,revision=excluded.revision,
      updated_by=excluded.updated_by,updated_at=excluded.updated_at`)
      .run(company,area,id,data,revision+1,s.user.id,new Date(clock()).toISOString());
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

  function change(s,collection,id,method,input) {
    if (collection==='import') return importAccounts(s,input.userIds);
    if (collection==='schedule'||collection==='holidays') {
      const company=s.company.id,area='planningCalendar';
      const calendar=collection==='schedule'?{week:validateWeek(input.value?.week)}:validateYear(input.value);
      const key=collection==='schedule'?'week':'year-'+calendar.year;
      const record=read(company,area).find(r=>r.id===key);
      if((record?.revision||0)!==input.revision)stale();
      save(s,area,key,calendar,input.revision);
      audit(db,s.user.id,company,collection==='schedule'?'planning.schedule':'planning.holidays',key);
      return key;
    }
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
      const person=validateStaff({userId:previous?.userId,lastDay:previous?.lastDay,...input.value});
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
    const draft=single?{...previous,start:input.value.start,end:input.value.end,staffIds:[single]}:input.value;
    const calendar=calendarOf(state);
    if(single&&previous.weekdays)fail(400,'Eine Serie im Formular bearbeiten.');
    const event=validateBooking(draft,state.staff,previous,calendar.holidays);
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
    const busy=isAway(event.kind)?state.events:state.events.concat(publicEvents(calendar,event.staffIds));
    if (input.allowOverlap!==true && conflicts({...event,id},busy,calendar.holidays).length)
      fail(409,'Doppelbelegung. Bitte die Planung prüfen.');
    if (single) {
      const rest=validateBooking({...previous,staffIds:previous.staffIds.filter(p=>p!==single)},state.staff,previous);
      save(s,area,target,rest,input.revision);
      audit(db,s.user.id,company,'planning.saved',target);
    }
    const eventId=single?randomUUID():target;
    save(s,area,eventId,event,single?0:input.revision);
    audit(db,s.user.id,company,'planning.saved',eventId);
    return eventId;
  }

  return async function handle({req,res,s,path,method}) {
    // A personal view never changes the shared schedule or the user's permissions.
    if (path===base+'/view' && method==='PUT') {
      const input=await body(req,512*1024);
      const current=freshSession(req,s);
      requireArea(current,'planning');
      if (current.permissions.planning==='own') fail(403,'Kein Zugriff auf den Teamplan.');
      const ids=input?.staffIds;
      const company=current.company.id;
      if (ids!==null) {
        const valid=new Set(read(company,areas.staff).map(p=>p.id));
        if (!Array.isArray(ids)||!ids.length||ids.length!==new Set(ids).size||ids.some(id=>!valid.has(id)))
          fail(400,'Mitarbeiterauswahl prüfen.');
      }
      setView.run(company,current.user.id,JSON.stringify(ids));
      return json(res,snapshot(current));
    }
    requireArea(s,'planning',method!=='GET');
    if (path===base && method==='GET') return json(res,snapshot(s));
    if(path===base+'/holidays'&&method==='GET') {
      requireArea(s,'planning',true);
      const year=Number(new URL(req.url,'http://localhost').searchParams.get('year'));
      const result=await swissHolidays(year);
      requireArea(freshSession(req,s),'planning',true);
      return json(res,result);
    }
    const match=path.slice(base.length).match(/^\/(staff|events|import|schedule|holidays)(?:\/([a-f0-9-]{36}))?$/);
    if (!match) fail(404,'Eintrag nicht gefunden.');
    const [,collection,id]=match;
    if ((id&&!Object.hasOwn(areas,collection)) || !(id ? method==='PUT'||(method==='DELETE' && collection==='events') : method==='POST'))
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
