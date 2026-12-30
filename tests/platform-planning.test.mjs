import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {resolve,join} from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {openDatabase,saveObject,object} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {token,digest} from '../server/security.mjs';
import {calendarDays,weekNumber,addDays,validateBooking,overlaps,colours,shiftBooking,durationDays,darkInk,validateStaff} from '../platform/planning-model.mjs';
import {calendarOf,defaultWeek,weekTotal,validateWeek,distribute,validateYear,publicEvents,suggestions,weekLoad,plannedMinutes,weekdayCounts} from '../platform/planning-hours.mjs';
import {firstOccurrence,visibleRuns,occurs} from '../platform/planning-model.mjs';
import {bookingGroups,weekView} from '../platform/planning-view.mjs';
import {partTime} from '../platform/planning-shifts.mjs';
import {availability} from '../platform/planning-availability.mjs';
import {validateResources,excessWeight,deliveryBacklog,transfer,deliveryHints,weekCopies} from '../platform/planning-resources.mjs';
import {swissData} from '../server/swiss-holidays.mjs';
import {pageTool,permissionsFor} from '../platform/model.mjs';

const person={name:'Werkstatt 01',colour:colours[0],role:'Produktion',active:true};
const start='2027-01-04',next='2027-01-05';
const booking={kind:'work',title:'Aufbau',start,end:start,staffIds:['p']};
const order={number:'AU-0100-100000',project:'UV Werkstatt',deliveryDate:start,status:'open',reference:'Ref',
  internalNotes:'Privat',items:[{price:2800}],sourceOfferSnapshot:{customer:'Privat'}};

test('Swiss planning dates cover full ISO weeks through leap days, year changes and DST',()=>{
  assert.equal(weekNumber('2027-01-01'),53);
  assert.equal(weekNumber(start),1);
  assert.equal(addDays('2028-02-28',1),'2028-02-29');
  for(const day of ['2026-03-29','2026-10-25','2026-12-31']) {
    const week=calendarDays(day);
    assert.equal(week.length,7);
    assert.equal(new Date(week[0]).getUTCDay(),1);
    assert.equal(new Date(week[6]).getUTCDay(),0);
    assert.ok(week.includes(day));
  }
  const dates=calendarDays('2026-08-01',true);
  assert.equal(dates.length,42);
  assert.equal(dates[0],'2026-07-27');
  assert.equal(dates.at(-1),'2026-09-06');
});
test('staff, date ranges, custom work and adjacent shifts are validated',()=>{
  const staff=[{...person,id:'p'}];
  for(const value of [{start:'2026-02-29'},{end:'2026-01-01'},{from:'12:00'}, {from:'16:30',to:'15:00'},
    {staffIds:[]},{staffIds:['p','p']},{staffIds:['other']},{kind:'away',orderId:'one'},{kind:'__proto__'},{title:'   '}])
    assert.throws(()=>validateBooking({...booking,...value},staff),{status:400});
  const morning=validateBooking({...booking,end:next,from:'08:30',to:'11:00'},staff);
  assert.ok(overlaps(morning,booking));
  assert.ok(!overlaps(morning,{...booking,start:next,end:next,from:'11:00',to:'17:00'}));
  assert.ok(overlaps(morning,{...booking,start:next,end:next,from:'10:59',to:'12:00'}));
});
test('shared cells sort by time and only split multi-day bars where the assignments change',()=>{
  const days=calendarDays(start);
  const pm={...booking,id:'pm',start:addDays(start,-1),end:days[4],from:'13:00',to:'17:00'};
  const am={...booking,id:'am',start:next,end:days[2],from:'07:30',to:'12:00'};
  const extra={...am,id:'other',start:days[3],end:days[3]};
  assert.deepEqual(bookingGroups([pm,am,extra],days),[
    {start:0,end:0,entries:[pm]},
    {start:1,end:2,entries:[am,pm]},
    {start:3,end:3,entries:[extra,pm]},
    {start:4,end:4,entries:[pm]}
  ]);
  assert.deepEqual(bookingGroups([pm,am],[next]),[{start:0,end:0,entries:[am,pm]}]);
  assert.deepEqual(bookingGroups([pm],days),[{start:0,end:4,entries:[pm]}]);
  assert.deepEqual(bookingGroups([pm,am],[days[6]]),[]);
});
test('one staff row keeps both jobs editable and only the outer resize handles for a split booking',t=>{
  const previous=globalThis.document;
  globalThis.document={documentElement:{lang:'de-CH'}};
  t.after(()=>{globalThis.document=previous;});
  const days=calendarDays(start),staff=[{...person,id:'p'}],calendar=calendarOf({});
  const pm={...booking,id:'pm',end:days[2],from:'13:00',to:'17:00'};
  const am={...booking,id:'am',start:next,end:next,from:'07:30',to:'12:00'};
  const all=[pm,am];
  const view={days,staff,day:next,calendar,events:all,all,load:weekLoad(staff,all,days,calendar),writable:true};
  const html=weekView(view);
  assert.equal(html.match(/class="week-row"/g).length,1);
  assert.equal(html.match(/class="booking-stack"/g).length,1);
  assert.equal(html.match(/data-event="pm"/g).length,3);
  assert.equal(html.match(/data-edge="start"/g).length,2);
  assert.equal(html.match(/data-edge="end"/g).length,2);
  assert.doesNotMatch(html,/class="clash"/);
  const phone=weekView({...view,mobile:true,writable:false});
  assert.match(phone,/booking-stack[\s\S]*data-event="am"[\s\S]*data-event="pm"/);
  assert.doesNotMatch(phone,/data-edge|data-add|data-adjustable/);
  const crowded=[...all,{...am,id:'extra'},{...pm,id:'other'}];
  const full=weekView({...view,events:crowded,all:crowded,mobile:true});
  assert.equal(full.match(/data-event=/g).length,4);
  assert.match(full,/class="stack-more"/);
  assert.match(full,/class="clash"/);
});
test('licence upgrade adds planning once to Komplett and keeps custom plans and existing staff grants',t=>{
  const dir=mkdtempSync(join(tmpdir(),'planning-')),file=join(dir,'test.sqlite');
  let db=openDatabase(file);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  for(const id of ['komplett','custom']) saveObject(db,'plans',{id,modules:['offers','cad']});
  db.exec('PRAGMA user_version=6'); db.close();
  db=openDatabase(file);
  const plan=object(db,'plans','komplett');
  assert.deepEqual(plan.modules,['offers','cad','planning']);
  assert.deepEqual(object(db,'plans','custom').modules,['offers','cad']);
  const company={enabled:true,startsOn:'2000-01-01',endsOn:'2099-12-31'};
  assert.equal(pageTool('planung.html'),'planning');
  assert.equal(permissionsFor({role:'member',permissions:{orders:'write'}},company,plan).planning,'none');
  assert.equal(permissionsFor({role:'admin'},company,plan).planning,'write');
  assert.equal(permissionsFor({role:'member',permissions:{planning:'write'}},company,{modules:['offers']}).planning,'none');
  saveObject(db,'plans',{id:'komplett',modules:['offers']});
  db.close();db=openDatabase(file);
  assert.deepEqual(object(db,'plans','komplett').modules,['offers']);
});

async function setup(t) {
  const db=openDatabase(':memory:'),auth={};
  for(const id of ['one','two'])saveObject(db,'companies',{id,name:id,planId:'komplett',enabled:true,startsOn:'2000-01-01',endsOn:'2099-12-31',seats:10});
  for(const [id,c,role,permissions] of [
    ['admin','one','admin',{}],['other','two','admin',{}],
    ['personal','one','member',{planning:'own',orders:'read'}],['solo','one','member',{planning:'own'}],
    ['reader','one','member',{planning:'read'}],['writer','one','member',{planning:'write'}],
    ['dispatcher','one','member',{planning:'write',orders:'read'}],['denied','one','member',{orders:'write'}]
  ]) {
    db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
      .run(id,c,id,id,role,JSON.stringify(permissions),'unused',new Date().toISOString());
    const sid=token();
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,c,'csrf',Date.now()+3600000,Date.now());
    auth[id]={Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-Company-Id':c,'X-User-Id':id};
  }
  for (const [company,id] of [['one','ab'],['two','other-order']]) {
    db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,?)').run(company,'orders',id,JSON.stringify({...order,id}),1,'admin',new Date().toISOString());
  }
  // Bind an ephemeral port, then use the same origin for the browser request checks.
  const origin='http://localhost';
  const app=createApp({db,root:resolve(import.meta.dirname,'..'),origin});
  await new Promise(done=>app.listen(0,'127.0.0.1',done));
  t.after(async()=>{await new Promise(done=>app.close(done));db.close();});
  const api=(path='',method='GET',body,user='admin',headers={})=>new Promise((done,reject)=>{
    const r=request({hostname:'127.0.0.1',port:app.address().port,method,
      path:path.startsWith('/')?path:'/api/company/planning'+(path?'/'+path:''),
      headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json',...(body?{'Content-Length':Buffer.byteLength(JSON.stringify(body))}:{}),...auth[user],...headers}},res=>{
      let raw='';
      res.on('data',s=>raw+=s);
      res.on('end',()=>done({status:res.statusCode,data:res.headers['content-type']?.includes('json')?JSON.parse(raw):raw}));
    });
    r.on('error',reject);r.end(body===undefined?undefined:JSON.stringify(body));
  });
  const add=async (name='Werkstatt 01')=>{
    const {data,status}=await api('staff','POST',{revision:0,value:{...person,name}});
    assert.equal(status,201);
    return data.staff.find(p=>p.name===name);
  };
  return {api,db,add};
}
test('page, staff, bookings and order choices enforce company isolation and separate permissions',async t=>{
  const {api,add}=await setup(t);
  const p=await add();
  for(const path of ['/planung.html','']) {
    assert.equal((await api(path,'GET',undefined,'denied')).status,403);
    assert.equal((await api(path,'GET',undefined,'reader')).status,200);
  }
  for(const collection of ['staff','events']) assert.equal((await api(collection,'POST',{},'reader')).status,403);
  assert.equal((await api('staff','POST',{},'admin',{'X-CSRF-Token':''})).status,403);
  assert.equal((await api('','GET',undefined,'admin',{'X-Company-Id':'two'})).status,409);
  assert.equal((await api('staff/'+p.id,'PUT',{value:person,revision:1},'other')).status,404);
  assert.equal((await api('','GET',undefined,'other')).data.staff.length,0);
  assert.equal((await api('','GET',undefined,'reader')).data.events.length,0);
  assert.deepEqual((await api('','GET',undefined,'reader')).data.orders,[]);
  const work={...booking,staffIds:[p.id],orderId:'ab'};
  const post=(value,user)=>api('events','POST',{revision:0,value},user);
  assert.equal((await post(work,'writer')).status,403);
  assert.equal((await post(work,'other')).status,400);
  assert.equal((await post({...work,orderId:'other-order'})).status,400);
  assert.equal((await post(work,'dispatcher')).status,201);
  const view=(await api('','GET',undefined,'reader')).data;
  assert.equal(view.events.length,1);
  assert.equal(view.events[0].number,order.number);
  assert.doesNotMatch(JSON.stringify(view),/Privat|2800|sourceOffer/);
  assert.equal((await api('/api/records/planningEvents')).status,404);
  const activity=(await api('/api/company/users/history')).data.filter(a=>a.action.startsWith('planning.'));
  assert.deepEqual(activity.map(a=>a.target),['Aufbau',person.name]);
});


test('one order delivery for two people follows the order both ways and rolls back on conflicts',async t=>{
  const {api,db,add}=await setup(t);
  const first=await add(),second=await add('Montage 01');
  const snapshot=(await api()).data;
  assert.doesNotMatch(JSON.stringify(snapshot),/Privat|2800|sourceOffer/);
  assert.equal(snapshot.events.length,1);
  const value={...snapshot.events[0],staffIds:[first.id,second.id],notes:'Treffpunkt Werkstatt'};
  const create={value,revision:0,orderRevision:1};
  const assigned=await api('events','POST',create,'dispatcher');
  assert.equal(assigned.status,201);
  assert.equal(assigned.data.events.length,1);
  const saved=assigned.data.events[0], path='events/'+saved.id;
  assert.equal((await api('events','POST',create)).status,409);
  const patch=(revision,deliveryDate,status='progress')=>api('/api/company/orders/ab','PATCH',{revision,value:{...order,deliveryDate,status}});
  assert.equal((await patch(1,next)).status,200);
  const [moved]=(await api()).data.events;
  assert.equal(moved.start,next);
  assert.equal(moved.end,next);
  assert.equal(moved.id,saved.id);
  assert.deepEqual(moved.staffIds,value.staffIds);
  const move={value,revision:1,orderRevision:2};
  assert.equal((await api(path,'PUT',{...move,orderRevision:1})).status,409);
  assert.equal((await api(path,'PUT',move,'dispatcher')).status,403);
  assert.equal((await api('events','POST',{revision:0,value:{...booking,staffIds:[second.id]}})).status,201);
  assert.equal((await api(path,'PUT',move)).status,409);
  const stored=()=>JSON.parse(db.prepare("SELECT data FROM records WHERE company_id='one' AND area='orders'").get().data);
  assert.equal(stored().deliveryDate,next);
  const result=await api(path,'PUT',{...move,allowOverlap:true});
  assert.equal(result.status,200);
  assert.deepEqual(stored(),{...order,id:'ab',status:'progress'});
  assert.equal((await api(path,'DELETE',{revision:1})).status,409);
  await patch(3,'');
  assert.ok(!(await api()).data.events.some(e=>e.linked));
  await patch(4,start,'cancelled');
  assert.ok(!(await api()).data.events.some(e=>e.linked));
  await patch(5,next);
  assert.equal((await api()).data.events.find(e=>e.linked).notes,value.notes);
  const removed=await api(path,'DELETE',{revision:2});
  assert.equal(removed.status,200);
  assert.deepEqual(removed.data.events.find(e=>e.linked).staffIds,[]);
  assert.equal(stored().deliveryDate,next);
});
test('independent multi-day work, deliveries, montages and conversions share the same conflict checks',async t=>{
  const {api,add}=await setup(t);
  const p=await add();
  const post=(value,allowOverlap=false)=>api('events','POST',{revision:0,value,allowOverlap},'writer');
  const work={...booking,end:next,from:'08:00',to:'12:00',staffIds:[p.id]};
  const {data}=await post(work);
  for(const kind of ['delivery','assembly','conversion']) {
    const entry={...work,kind,start:next,from:'11:50',to:'14:00'};
    assert.equal((await post(entry)).status,409);
    const pending=await post({...entry,staffIds:[]});
    assert.equal(pending.status,201);
    const result=await post({...entry,from:'12:00'});
    assert.equal(result.status,201);
    const match=result.data.events.find(e=>e.kind===kind&&e.staffIds.length);
    assert.equal((await api('events/'+match.id,'DELETE',{revision:1},'other')).status,404);
    assert.equal((await api('events/'+match.id,'DELETE',{revision:1})).status,200);
  }
  const archive={revision:1,value:{...p,active:false}};
  assert.equal((await api('staff/'+p.id,'PUT',archive)).status,200);
  assert.equal((await api('staff/'+p.id,'PUT',archive)).status,409);
  assert.equal((await post(work,true)).status,400);
  const e=data.events[0];
  assert.equal((await api('events/'+e.id,'PUT',{revision:1,value:{...work,title:'Test'}})).status,200);
});

test('handles move whole days, clamp at one day and leave linked deliveries at one day',()=>{
  const span={start:'2028-02-28',end:'2028-03-01'};
  assert.equal(durationDays(span),3);
  assert.deepEqual(shiftBooking(span,'end',-1),{start:span.start,end:'2028-02-29'});
  assert.deepEqual(shiftBooking(span,'move',2),{start:'2028-03-01',end:'2028-03-03'});
  assert.deepEqual(shiftBooking(span,'start',-4),{start:'2028-02-24',end:span.end});
  assert.deepEqual(shiftBooking(span,'start',10),{start:span.end,end:span.end});
  assert.deepEqual(shiftBooking(span,'end',-8),{start:span.start,end:span.start});
  assert.deepEqual(shiftBooking({...booking,linked:true},'end',3),{start,end:start});
  assert.deepEqual(shiftBooking({...booking,linked:true},'move',1),{start:next,end:next});
  assert.deepEqual(shiftBooking({start:'9998-12-30',end:'9998-12-31'},'move',2),{start:'9998-12-30',end:'9998-12-31'});
});
test('team colours accept custom hex, offer twenty defaults and give light and dark colours readable labels',()=>{
  assert.equal(new Set(colours).size,20);
  for(const colour of [...colours,'#fFEFcA']) assert.equal(validateStaff({...person,colour}).colour,colour.toLowerCase());
  for(const colour of [null,'#fff','#112233;','red','url(foo)']) assert.throws(()=>validateStaff({...person,colour}),{status:400});
  assert.ok(darkInk('#ffffaa'));
  assert.ok(!darkInk('#101020'));
});
test('bulk linking existing accounts is atomic, unique per company and does not grant rights or create logins',async t=>{
  const {api,db}=await setup(t);
  saveObject(db,'companies',{...object(db,'companies','one'),seats:40});
  const accounts=Array.from({length:24},(_,i)=>'staff'+i);
  const insert=db.prepare("INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,'one',?,?,'member','{}','unused',0,?)");
  for (const id of accounts) insert.run(id,id+'@example.test','Team '+id,new Date().toISOString());
  db.prepare("UPDATE users SET enabled=0 WHERE id='denied'").run();
  const active=()=>db.prepare("SELECT count(*) n FROM users WHERE enabled=1 AND company_id='one'").get().n;
  const seats=active();
  const link=(userIds,u)=>api('import','POST',{userIds},u);
  const roster=(await api()).data.accounts;
  assert.ok(!roster.some(p=>['denied','other'].includes(p.id)));
  assert.deepEqual(Object.keys(roster[0]).sort(),['id','name']);
  assert.equal((await link(['staff0','other'])).status,400);
  assert.equal((await link(['denied'])).status,400);
  assert.equal((await link(['staff0','staff0'])).status,400);
  assert.equal((await link(['staff0'],'reader')).status,403);
  assert.equal((await api()).data.staff.length,0);
  const result=await link(accounts,'writer');
  assert.equal(result.status,201);
  assert.equal(active(),seats);
  assert.equal(result.data.staff.length,24);
  assert.equal(new Set(result.data.staff.map(p=>p.colour)).size,24);
  assert.equal((await link(['reader','staff0'])).status,409);
  assert.equal((await api()).data.staff.length,24);
  assert.equal(db.prepare("SELECT permissions FROM users WHERE id='staff0'").get().permissions,'{}');
  assert.equal((await api('staff','POST',{revision:0,value:{...person,userId:'staff0'}})).status,409);
  assert.equal((await api('staff','POST',{revision:0,value:{...person,userId:'other'}})).status,400);
  const read=(await api('','GET',undefined,'reader')).data;
  assert.equal(read.staff.length,24);
  assert.ok(!('accounts' in read));
  assert.ok(read.staff.every(p=>!('userId' in p)));
});

test('a personal login sees only its linked assignments and history, never other staff or unassigned deliveries',async t=>{
  const {api,add,db}=await setup(t);
  const a=await add(),b=await add('Werkstatt 02');
  const personal=async (u='personal')=>(await api('','GET',undefined,u)).data;
  const post=value=>api('events','POST',{revision:0,value});
  const shared={...booking,staffIds:[a.id,b.id],orderId:'ab'};
  assert.equal((await post(shared)).status,201);
  assert.equal((await post({...booking,title:'Andere Arbeit',staffIds:[b.id],start:next,end:next})).status,201);
  assert.deepEqual(await personal(),{staff:[],orders:[],events:[],own:true,myStaffId:''});
  assert.equal((await api('/planung.html','GET',undefined,'solo')).status,200);
  for (const key of ['staff','events','import']) assert.equal((await api(key,'POST',{},'personal')).status,403);
  const link=(p,userId,revision=1)=>api('staff/'+p.id,'PUT',{value:{...p,userId},revision});
  assert.equal((await link(a,'personal')).status,200);
  assert.equal((await link(b,'solo')).status,200);
  const mine=await personal();
  assert.ok(mine.own);
  assert.equal(mine.myStaffId,a.id);
  assert.equal(mine.staff.length,1);
  assert.equal(mine.staff[0].name,'personal');
  assert.equal(mine.events.length,1);
  assert.deepEqual(mine.events[0].staffIds,[a.id]);
  assert.equal(mine.orders.length,1);
  assert.doesNotMatch(JSON.stringify(mine),/Andere Arbeit|Werkstatt 02|accounts|userId|Privat/);
  assert.ok(!JSON.stringify(mine).includes(b.id));
  assert.deepEqual((await personal('solo')).orders,[]);
  assert.equal((await personal('solo')).events.length,2);
  const planned=(await api()).data.events.find(e=>e.linked);
  assert.equal((await api('events','POST',{revision:0,value:{...planned,staffIds:[a.id]},orderRevision:1,allowOverlap:true})).status,201);
  assert.equal((await personal()).events.filter(e=>e.linked).length,1);
  assert.ok(!(await personal('solo')).events.some(e=>e.linked));
  db.prepare("UPDATE users SET name='Werkstatt 03' WHERE id='personal'").run();
  assert.equal((await personal()).staff[0].name,'Werkstatt 03');
  assert.equal((await link(a,'',2)).status,200);
  assert.deepEqual((await personal()).events,[]);
  assert.equal((await api()).data.events.length,3);
});
test('personal permission is assignable only to planning',async t=>{
  const {api}=await setup(t);
  const set=permissions=>api('/api/company/users/denied','PATCH',{role:'member',permissions});
  assert.equal((await set({orders:'own'})).status,400);
  const result=await set({planning:'own'});
  assert.equal(result.status,200);
  assert.equal(result.data.permissions.planning,'own');
});

test('personal changes to shared work keep other dates intact, including conflict and stale checks for holidays',async t=>{
  const {api,add}=await setup(t);
  const a=await add(),b=await add('Montage 01');
  const post=value=>api('events','POST',{revision:0,value},'writer');
  const original={...booking,staffIds:[a.id,b.id]};
  const work=await post(original),path='events/'+work.data.savedId;
  const away={...booking,start:next,end:next,staffIds:[a.id],kind:'holiday',title:''};
  assert.equal((await post({...away,orderId:'ab'})).status,400);
  const holiday=await post(away);
  assert.equal(holiday.data.events.find(e=>e.kind==='holiday').title,'Ferien');
  const resize=(onlyStaffId,allowOverlap=false)=>api(path,'PUT',{revision:1,value:{...original,end:next},onlyStaffId,allowOverlap},'writer');
  assert.equal((await resize('unknown')).status,400);
  assert.equal((await resize(a.id)).status,409);
  assert.deepEqual((await api()).data.events.find(e=>e.kind==='work').staffIds,original.staffIds);
  const moved=await resize(b.id);
  assert.equal(moved.status,200);
  const entries=moved.data.events.filter(e=>e.kind==='work');
  assert.equal(entries.length,2);
  assert.deepEqual(entries.find(e=>e.end===next).staffIds,[b.id]);
  assert.deepEqual(entries.find(e=>e.end===start).staffIds,[a.id]);
  assert.equal((await resize(a.id,true)).status,409);
});

const school={...booking,kind:'school',title:'',weekdays:[1],end:'2027-12-31',except:['2027-02-02','2027-02-09']};
const dayOff={date:'2027-01-12',label:'Betriebsfrei',part:'full'};
const calendarYear={year:2027,region:'CH-ZH-ZH-ZH',name:'Zürich',days:[dayOff]};
const workingWeek=calendarDays(start);
test('company hours distribute to whole minutes, breaks stay unpaid and partial shifts can share a day',()=>{
  const week=distribute(defaultWeek(),42.5*60);
  assert.equal(week[0].to,'17:00');
  week[4].to='16:30';
  assert.equal(weekTotal(validateWeek(week)),2520);
  const calendar=calendarOf({schedule:{week}});
  const two=[{id:'p'},{id:'q'}];
  const whole={...booking,end:'2027-01-08',staffIds:['p','q'],orderId:'ab'};
  assert.equal(plannedMinutes(whole,calendar),5040);
  let load=weekLoad(two,[whole],workingWeek,calendar);
  assert.equal(load.target,5040);
  assert.equal(load.remaining,0);
  assert.equal(load.overloaded,0);
  const morning={...booking,from:'07:30',to:'12:00'},afternoon={...booking,from:'13:00',to:'17:00'};
  assert.equal(plannedMinutes(morning,calendar),270);
  assert.equal(plannedMinutes(afternoon,calendar),240);
  assert.equal(plannedMinutes({...booking,from:'11:00',to:'14:00'},calendar),120);
  load=weekLoad(two,[morning,afternoon,{...booking,from:'17:00',to:'17:30'}],workingWeek,calendar);
  assert.equal(load.planned,540);
  assert.equal(load.people.get('p').dates.get(start).remaining,-30);
  assert.equal(load.overloaded,1);
  assert.ok(load.remaining>0);
  assert.equal(weekTotal(distribute(defaultWeek(),2399)),2399);
  assert.throws(()=>validateWeek(Array(7).fill(null)),{status:400});
  assert.throws(()=>validateWeek([{...week[0],pause:'14:45'},...week.slice(1)]),{status:400});
  assert.throws(()=>validateWeek([{...week[0],resume:''},...week.slice(1)]),{status:400});
});
test('absence and holiday time is a union of working intervals, even for part-days',()=>{
  const calendar=calendarOf({years:[{days:[{...dayOff,date:start},{...dayOff,date:next,part:'pm'}]}]});
  const away={...booking,kind:'holiday',end:next};
  const entries=publicEvents(calendar,['p']);
  assert.ok(overlaps(booking,entries[0]));
  assert.ok(!overlaps({...booking,start:next,end:next,from:'07:00',to:'12:00'},entries[1]));
  const load=weekLoad([{id:'p'}],[away,{...away,kind:'sick'},booking],workingWeek,calendar);
  assert.equal(load.publicTime,690);
  assert.equal(load.absent,270);
  assert.equal(load.available,1440);
  assert.equal(load.planned,480);
  assert.equal(load.overloaded,1);
  assert.equal(load.remaining,960);
  assert.equal(weekLoad([{id:'new'}],[],workingWeek,calendar).publicTime,690);
  for(const kind of ['compensation','military','school','training','sick','accident']) {
    const event=validateBooking({...booking,kind,title:''},[{id:'p',active:true}]);
    assert.ok(event.title);
    assert.equal(weekLoad([{id:'p'}],[event],workingWeek,calendarOf({})).absent,480);
    assert.throws(()=>validateBooking({...event,orderId:'ab'},[{id:'p',active:true}]),{status:400});
  }
});
test('weekly school, holidays and individual exceptions apply consistently to conflicts, the plan and the totals',()=>{
  const calendar=calendarOf({years:[calendarYear]});
  const roster=[{id:'p',active:true}];
  const series=validateBooking(school,roster,null,calendar.holidays);
  assert.equal(firstOccurrence(series,calendar.holidays),next);
  assert.equal(weekdayCounts(series,calendar.holidays)[1],49);
  assert.equal(visibleRuns([series],workingWeek,calendar.holidays)[0].start,next);
  assert.equal(weekLoad(roster,[series],workingWeek,calendar).absent,480);
  for(const d of ['2027-01-12','2027-02-02','2027-02-09']){
    assert.equal(visibleRuns([series],calendarDays(d),calendar.holidays).length,0);
    assert.ok(!overlaps(series,{...booking,start:d,end:d},calendar.holidays));
  }
  assert.ok(!overlaps(series,{...series,weekdays:[0,2,3,4]},calendar.holidays));
  assert.ok(overlaps(series,{...booking,start:next,end:next},calendar.holidays));
  assert.ok(occurs({...series,skipHolidays:false},dayOff.date,calendar.holidays));
  assert.equal(plannedMinutes({...series,kind:'work'},calendar),49*480);
  const split=visibleRuns([{...series,weekdays:[0,1,3,4]}],workingWeek,calendar.holidays);
  assert.deepEqual(split.map(s=>[s.start,s.end]),[[start,next],['2027-01-07','2027-01-08']]);
  for(const invalid of [{weekdays:[]},{weekdays:[7]},{weekdays:[1,1]},{weekdays:[true]},{except:['2026-12-31']},{except:[],end:start}])
    assert.throws(()=>validateBooking({...school,...invalid},roster),{status:400});
  assert.throws(()=>validateBooking({...booking,kind:'delivery',orderId:'ab',linked:true,weekdays:[0]},roster),{status:400});
});
test('holiday lookup combines country, canton, district and municipality and does not preselect optional local days',()=>{
  const name=text=>[{language:'DE',text}];
  const regions=[{code:'CH-ZH',name:name('Zürich'),children:[{code:'CH-ZH-ZH',name:name('Zürich'),children:[{code:'CH-ZH-ZH-ZH',name:name('Zürich')}]}]}];
  const raw=['','CH-ZH','CH-ZH-ZH','CH-ZH-ZH-ZH','CH-BE','CH-ZH-AA'].map((code,i)=>({
    startDate:addDays(start,i),name:name('Tag '+i),type:i===3?'Optional':'Public',nationwide:i===0,
    temporalScope:i===3?'HalfDay':'FullDay',subdivisions:code?[{code}]:[]}));
  const parsed=swissData(regions,raw,2027);
  assert.equal(parsed.regions.length,3);
  assert.equal(suggestions(parsed.dates,'CH-ZH').length,2);
  const local=suggestions(parsed.dates,'CH-ZH-ZH-ZH');
  assert.equal(local.length,4);
  assert.equal(local[3].part,'pm');
  assert.ok(local[3].optional);
  assert.equal(validateYear({...calendarYear,region:'CH-BE-SL-RÜ'}).region,'CH-BE-SL-RÜ');
  for(const invalid of [{year:2028},{days:[dayOff,dayOff]},{days:[{...dayOff,date:'2027-02-29'}]},{days:[{...dayOff,part:'night'}]}])
    assert.throws(()=>validateYear({...calendarYear,...invalid}),{status:400});
});
test('holiday approval and company hours are scoped, revision checked and applied to present and future personal plans',async t=>{
  const {api}=await setup(t);
  const post=(path,value,revision=0,user='admin')=>api(path,'POST',{value,revision},user);
  const read=async user=>(await api('','GET',undefined,user)).data;
  const schedule={week:distribute(defaultWeek(),2520)};
  for(const u of ['reader','solo','denied']) {
    assert.equal((await post('schedule',schedule,0,u)).status,403);
    assert.equal((await post('holidays',calendarYear,0,u)).status,403);
    assert.equal((await api('holidays?year=2027','GET',undefined,u)).status,403);
  }
  assert.equal((await api('holidays?year=0')).status,400);
  assert.equal((await post('schedule',schedule)).status,201);
  assert.equal((await post('schedule',schedule)).status,409);
  assert.equal((await post('holidays',calendarYear)).status,201);
  assert.equal((await post('holidays',calendarYear)).status,409);
  assert.deepEqual((await read('other')).years,[]);
  assert.equal((await read('other')).schedule,undefined);
  const imported=await api('import','POST',{userIds:['solo','personal']});
  const both=imported.data.staff.map(p=>p.id);
  const self=await read('solo');
  assert.equal(self.years[0].days.length,1);
  assert.equal(weekTotal(self.schedule.week),2520);
  assert.equal((await post('events',{...booking,start:dayOff.date,end:dayOff.date,staffIds:both})).status,409);
  const series=await post('events',{...school,staffIds:both});
  assert.equal(series.status,201);
  assert.equal((await read('solo')).events[0].staffIds.length,1);
  assert.equal((await post('events',{...booking,start:next,end:next,staffIds:both})).status,409);
  assert.equal((await post('events',{...booking,staffIds:both,weekdays:[0,2,3,4],end:'2027-01-08',orderId:'ab'})).status,201);
  const change=await post('holidays',{...calendarYear,days:[{...dayOff,date:next}]},1);
  assert.equal(change.data.years.length,1);
  assert.equal(change.data.years[0].revision,2);
  assert.ok(!occurs((await read('solo')).events.find(e=>e.kind==='school'),next,calendarOf(change.data).holidays));
  assert.equal((await post('holidays',{...calendarYear,days:[]},2)).status,201);
  assert.equal((await read('solo')).years[0].days.length,0);
});
test('team readers see neutral absence labels for medical entries belonging to others',async t=>{
  const {api}=await setup(t);
  const {data}=await api('import','POST',{userIds:['solo']});
  const value={...booking,staffIds:[data.staff[0].id],kind:'accident',title:'Private Bezeichnung',notes:'Privat',location:'Ort'};
  assert.equal((await api('events','POST',{value,revision:0})).status,201);
  const publicView=(await api('','GET',undefined,'reader')).data.events;
  assert.equal(publicView[0].kind,'away');
  assert.doesNotMatch(JSON.stringify(publicView),/accident|Privat|Ort/);
  assert.equal((await api('','GET',undefined,'solo')).data.events[0].kind,'accident');
});

test('work steps and combined deliveries round-trip while free text and absence bookings remain independent',async t=>{
  const {api,add}=await setup(t);
  const p=await add();
  for (const [i,activity] of ['build','wiring','test'].entries()) {
    const date=addDays(start,i+1);
    const value={...booking,start:date,end:date,orderId:'ab',title:'Feld 01',activity,staffIds:[p.id]};
    const made=await api('events','POST',{revision:0,value});
    assert.equal(made.status,201);
    const saved=made.data.events.find(e=>e.id===made.data.savedId);
    assert.equal(saved.activity,activity);
    assert.equal(saved.title,value.title);
    assert.equal(saved.kind,'work');
  }
  const delivery=(await api()).data.events.find(e=>e.linked);
  const value={...delivery,staffIds:[p.id],activity:'deliveryAssembly'};
  const saved=await api('events','POST',{revision:0,value,orderRevision:1});
  assert.equal(saved.status,201);
  const events=saved.data.events.filter(e=>e.linked);
  assert.equal(events.length,1);
  assert.equal(events[0].activity,'deliveryAssembly');
  assert.equal(events[0].kind,'delivery');
  const updated=await api('events/'+events[0].id,'PUT',{revision:1,orderRevision:1,value:{...value,activity:'delivery'}});
  assert.equal(updated.status,200);
  assert.equal(updated.data.events.find(e=>e.linked).activity,'delivery');
  for (const edit of [{activity:'unknown'},{activity:'__proto__'},{kind:'work',activity:'delivery'},
    {kind:'delivery',activity:'build'},{kind:'school',activity:'test'},{activity:['build']}])
    assert.throws(()=>validateBooking({...booking,staffIds:[p.id],...edit},[p]),{status:400});
  assert.equal(validateBooking({...booking,staffIds:[p.id]},[p]).activity,undefined);
});

test('week filter is per account and company, permits team readers and never limits delivery data',async t=>{
  const {api,add}=await setup(t);
  const p=await add(),q=await add('Prüfung'),r=await add('Service');
  const set=(staffIds,user='reader')=>api('view','PUT',{staffIds},user);
  const read=async user=>(await api('','GET',undefined,user)).data;
  const value={...booking,kind:'delivery',staffIds:[r.id]};
  assert.equal((await api('events','POST',{revision:0,value})).status,201);
  assert.equal((await set([p.id,q.id])).status,200);
  assert.equal((await set([r.id],'writer')).status,200);
  const view=await read('reader');
  assert.deepEqual(view.visibleStaff,[p.id,q.id]);
  assert.equal(view.staff.length,3);
  assert.deepEqual(view.events[0].staffIds,[r.id]);
  assert.deepEqual((await read('writer')).visibleStaff,[r.id]);
  assert.equal((await read('admin')).visibleStaff,undefined);
  assert.equal((await read('other')).visibleStaff,undefined);
  for(const ids of [[],[p.id,p.id],['invalid'],p.id,undefined]) assert.equal((await set(ids)).status,400);
  assert.equal((await set([p.id],'other')).status,400);
  for(const user of ['personal','solo','denied'])assert.equal((await set([p.id],user)).status,403);
  assert.equal((await api('view','PUT',{staffIds:null},'reader',{'X-CSRF-Token':''})).status,403);
  assert.equal((await api('view','PUT',{staffIds:null},'reader',{'X-Company-Id':'two'})).status,409);
  assert.deepEqual((await read('reader')).visibleStaff,[p.id,q.id]);
  assert.equal((await set(null)).status,200);
  assert.equal((await read('reader')).visibleStaff,null);
  assert.deepEqual((await read('writer')).visibleStaff,[r.id]);
});

test('last working day preserves history and blocks later work, series and drag adjustments',async t=>{
  const {api,add}=await setup(t);
  const p=await add('Temporär');
  const set=(lastDay,revision=1)=>api('staff/'+p.id,'PUT',{revision,value:{...p,active:false,lastDay}});
  const post=value=>api('events','POST',{revision:0,value:{...booking,staffIds:[p.id],...value}});
  const future=await post({orderId:'ab',end:next});
  assert.equal(future.status,201);
  const id=future.data.savedId;
  assert.equal((await set('2027-02-29')).status,400);
  assert.equal((await set(start)).status,409);
  const result=await set(next);
  assert.equal(result.status,200);
  assert.equal(result.data.staff[0].lastDay,next);
  const before=result.data.events.find(e=>e.id===id);
  assert.deepEqual(before.staffIds,[p.id]);
  assert.equal(before.number,order.number);
  assert.equal((await post({start:addDays(start,-1),end:addDays(start,-1)})).status,201);
  const day=addDays(next,1);
  assert.equal((await post({start:day,end:day})).status,400);
  assert.equal((await post({start:day,end:addDays(day,30),kind:'school',weekdays:[2]})).status,400);
  assert.equal((await api('events/'+id,'PUT',{revision:1,value:{...before,end:day}})).status,400);
  const live=(await api()).data;
  assert.deepEqual(live.events.find(e=>e.id===id),before);
  const load=weekLoad(live.staff,live.events,calendarDays(start),calendarOf(live));
  assert.equal(load.target,2*480);
  assert.equal(load.planned,2*480);
  assert.equal(load.people.get(p.id).dates.get(day).available,0);
  const back=await api('staff/'+p.id,'PUT',{revision:2,value:{...live.staff[0],active:true}});
  assert.equal(back.status,200);
  assert.equal(back.data.staff[0].lastDay,undefined);
  assert.equal((await post({start:day,end:day})).status,201);
});

test('order dates moved beyond the last day no longer count a departed person in the delivery team',async t=>{
  const {api,add}=await setup(t);
  const p=await add(), q=await add('Service');
  const [event]=(await api()).data.events;
  assert.equal((await api('events','POST',{value:{...event,staffIds:[p.id,q.id],activity:'deliveryAssembly'},revision:0,orderRevision:1})).status,201);
  assert.equal((await api('staff/'+p.id,'PUT',{revision:1,value:{...p,active:false,lastDay:start}})).status,200);
  const patch=(revision,deliveryDate)=>api('/api/company/orders/ab','PATCH',{revision,value:{...order,deliveryDate,status:'progress'}});
  assert.equal((await patch(1,next)).status,200);
  const [changed]=(await api()).data.events;
  assert.deepEqual(changed.staffIds,[q.id]);
  assert.equal(changed.activity,'deliveryAssembly');
  assert.equal((await patch(2,start)).status,200);
  assert.deepEqual((await api()).data.events[0].staffIds,[p.id,q.id]);
});

test('weekly cards show the department under the name, label timed work and close cells after departure',t=>{
  const previous=globalThis.document;
  globalThis.document={documentElement:{lang:'de-CH'}};
  t.after(()=>{globalThis.document=previous;});
  const p={...person,id:'p',active:false,lastDay:start,role:'Werkstatt & <Service>'};
  const event={...booking,id:'e',activity:'wiring',from:'08:00',to:'11:00',title:'Verteiler'};
  const staff=[p],days=calendarDays(start),calendar=calendarOf({}),all=[event];
  const view={days,day:start,staff,calendar,events:all,all,load:weekLoad(staff,all,days,calendar),writable:true};
  for(const mobile of [true,false]){
    const html=weekView({...view,mobile});
    assert.match(html,/Werkstatt 01<\/strong><small class="person-role" translate="no">Werkstatt &amp; &lt;Service&gt;<\/small><small class="person-hours/);
    assert.match(html,/Verdrahtung · Verteiler/);
    assert.equal(html.match(/data-add=/g).length,1);
    assert.equal(html.match(/day-slot departed/g)?.length||0,mobile?0:6);
  }
});

const catalog={
  groups:[{id:'g',name:'Werkstatt'}],
  statuses:[{id:'s',name:'Montage bestätigt',colour:'#178843',done:false}],
  vehicles:[{id:'v',name:'Transporter',plate:'ZH 000001',purpose:'Service'}]
};
test('personal hours respect breaks, short days, entry dates, holidays and recurring assignments',()=>{
  const normal=defaultWeek(),days=calendarDays(start);
  const week=partTime(normal.map((s,i)=>i===4?null:s),80,weekTotal(normal));
  assert.equal(weekTotal(week),1920);
  assert.equal(partTime(normal,50,2400)[1].pause,'');
  assert.equal(weekTotal(partTime(normal,66.67,2520)),1680);
  assert.throws(()=>partTime(normal,110,2400),{status:400});
  const staff=[{...person,id:'p',week}],calendar=calendarOf({staff});
  const job={...booking,end:days[4],weekdays:[0,1,2,3,4],skipHolidays:true};
  assert.equal(plannedMinutes(job,calendar),1920);
  calendar.holidays.set(next,{date:next,part:'full'});
  const load=weekLoad(staff,[job],days,calendar);
  assert.equal(load.target,1920);
  assert.equal(load.planned,1440);
  assert.equal(load.remaining,0);
  assert.equal(weekLoad([{...staff[0],firstDay:days[2]}],[],days,calendar).target,960);
  assert.throws(()=>validateBooking(booking,[{...staff[0],firstDay:next}]),{status:400});
  assert.equal(plannedMinutes({...booking,start:days[4],end:days[4]},calendar),480);
});
test('team configuration belongs to the company, appearance to the viewer including read-only users',async t=>{
  const {api,add}=await setup(t),a=await add(),b=await add('Montage');
  const resources=(value,revision=0,user)=>api('resources','POST',{value,revision},user);
  assert.equal((await resources(catalog,0,'reader')).status,403);
  assert.equal((await resources({...catalog,vehicles:catalog.vehicles.concat({...catalog.vehicles[0],id:'x',plate:'zh000001'})})).status,400);
  assert.equal((await resources(catalog)).status,201);
  assert.equal((await resources(catalog)).status,409);
  assert.deepEqual((await api('','GET',undefined,'other')).data.resources.groups,[]);
  assert.equal((await api('staff/'+a.id,'PUT',{revision:1,value:{...a,groupId:'g',week:defaultWeek()}})).status,200);
  assert.equal((await resources({...catalog,groups:[]},1)).status,409);
  const layout={order:[b.id,a.id],grouped:true,collapsed:['g']};
  const store=(staffIds,layout,user='reader')=>api('view','PUT',{staffIds,layout},user);
  assert.equal((await store(null,layout)).status,200);
  assert.equal((await store(null,{...layout,order:[b.id,b.id]})).status,400);
  assert.equal((await store(null,layout,'other')).status,400);
  assert.equal((await store(null,layout,'solo')).status,403);
  assert.deepEqual((await store([a.id])).data.layout,layout);
  assert.deepEqual((await api('','GET',undefined,'reader')).data.visibleStaff,[a.id]);
  assert.equal((await api()).data.layout,undefined);
});

test('plant deliveries keep the main date, reservations are exclusive even on order edits',async t=>{
  const {api,db,add}=await setup(t),a=await add();
  const value={...order,id:'ab',plants:[{id:'hv',name:'HV',notes:'secret'},{id:'uv',name:'UV'}]};
  db.prepare("UPDATE records SET data=? WHERE company_id='one' AND area='orders' AND id='ab'").run(JSON.stringify(value));
  const {data}=await api('resources','POST',{revision:0,value:catalog});
  assert.deepEqual(data.orders[0].plants,[{id:'hv',name:'HV'},{id:'uv',name:'UV'}]);
  const post=(v,user)=>api('events','POST',{value:v,revision:0,orderRevision:1,allowOverlap:true},user);
  const main={...data.events[0],plantId:'hv',statusId:'s',vehicleId:'v',staffIds:[a.id],from:'07:00',arrival:'08:30',to:'11:00',
    equipment:'Kran',fieldCount:2,weight:600.5,contact:'Bauleitung',phone:'00'};
  for(const invalid of [{plantId:'foreign'},{arrival:'12:00'},{fieldCount:1.5},{vehicleId:'x'},{statusId:'x'}])
    assert.equal((await post({...main,...invalid})).status,400);
  assert.equal((await post(main)).status,201);
  const extra={...main,plantId:'uv',linked:false,start:next,end:next,staffIds:[]};
  assert.equal((await post(extra,'writer')).status,403);
  const result=await post(extra);
  assert.equal(result.status,201);
  assert.equal(result.data.orders[0].deliveryDate,start);
  assert.deepEqual(result.data.events.map(e=>e.plantName).sort(),['HV','UV']);
  assert.equal((await post({...extra,vehicleId:''})).status,409);
  const independent={...booking,kind:'delivery',title:'Service',vehicleId:'v',staffIds:[],from:'10:59',to:'13:00'};
  assert.equal((await post(independent)).status,409);
  assert.equal((await post({...independent,from:'11:00'})).status,201);
  const patch=(revision,deliveryDate,status='progress')=>api('/api/company/orders/ab','PATCH',{revision,value:{...value,deliveryDate,status}});
  assert.equal((await patch(1,next)).status,409);
  assert.equal((await patch(1,start,'cancelled')).status,200);
  assert.ok(!(await api()).data.events.some(e=>e.orderId==='ab'));
  assert.equal((await api('resources','POST',{revision:1,value:{...catalog,statuses:[]}})).status,409);
  assert.equal((await post({...independent,start:next,end:next})).status,201);
  assert.equal((await patch(2,start)).status,409);
  assert.equal((await api()).data.orders[0].status,'cancelled');
});

test('moving, adding and copying staff preserve shared work and never duplicate vehicle reservations',async t=>{
  const {api,add}=await setup(t),a=await add(),b=await add('Montage'),c=await add('Service');
  const work={...booking,staffIds:[a.id,b.id]},range={start:next,end:next};
  const result=await api('events','POST',{revision:0,value:work});
  const job=result.data.events.find(e=>e.id===result.data.savedId);
  assert.deepEqual(transfer(job,a.id,c.id,range,'add').staffIds,[a.id,b.id,c.id]);
  assert.equal(transfer(job,a.id,c.id,range,'add').start,start);
  const delivery={...job,kind:'delivery',statusId:'s',vehicleId:'v',linked:true,orderId:'ab',plantId:'hv'};
  const copy=transfer(delivery,a.id,c.id,range,'copy');
  for(const key of ['id','revision','vehicleId','statusId'])assert.ok(!(key in copy));
  assert.equal(copy.plantId,'hv');
  assert.equal(copy.linked,false);
  const moved=transfer(job,a.id,c.id,range,'move');
  const put=replaceWith=>api('events/'+job.id,'PUT',{revision:job.revision,onlyStaffId:a.id,replaceWith,value:moved});
  assert.equal((await put(b.id)).status,400);
  const response=await put(c.id);
  assert.equal(response.status,200);
  const saved=response.data.events.filter(e=>e.kind==='work').sort((a,b)=>a.start.localeCompare(b.start));
  assert.deepEqual(saved.map(e=>[e.start,...e.staffIds]),[[start,b.id],[next,c.id]]);
  assert.equal((await put(c.id)).status,409);
});

test('week copying clips series to visible people, observes holidays and rolls back every entry on conflicts',async t=>{
  const {api,add}=await setup(t),a=await add(),b=await add('Montage');
  const target=addDays(start,7);
  const source={...booking,start:addDays(start,-4),end:addDays(start,9),weekdays:[0,1,2,3,4],
    except:[next],staffIds:[a.id,b.id]};
  const calendar=calendarOf({});
  calendar.holidays.set(addDays(target,3),{part:'full',date:addDays(target,3)});
  const copies=weekCopies([source,{...source,kind:'school'},{...source,kind:'delivery'}],[a],start,target,calendar);
  assert.deepEqual(copies.map(c=>[c.start,c.end,c.staffIds]),[0,2,4].map(i=>[addDays(target,i),addDays(target,i),[a.id]]));
  assert.ok(copies.every(c=>!c.weekdays&&!c.except));
  const post=async(date,kind='work')=>{
    const res=await api('events','POST',{revision:0,value:{...booking,start:date,end:date,staffIds:[a.id,b.id],kind}});
    assert.equal(res.status,201);
    return {id:res.data.savedId,revision:1};
  };
  const items=[await post(start),await post(next)],away=await post(addDays(target,1),'school');
  const send=(extra,user)=>api('copy-week','POST',{value:{source:start,target,items,staffIds:[a.id],...extra}},user);
  assert.equal((await send({},'reader')).status,403);
  assert.equal((await send({items:[away]})).status,409);
  assert.equal((await send({})).status,409);
  assert.ok(!(await api()).data.events.some(e=>e.start===target));
  const result=await send({target:addDays(target,7)});
  assert.equal(result.status,201);
  const copied=result.data.events.filter(e=>e.start>=addDays(target,7));
  assert.deepEqual(copied.map(e=>e.staffIds),[[a.id],[a.id]]);
  assert.equal((await send({items:[{...items[0],revision:0}]})).status,409);
});

test('production warnings distinguish installations and still cover order-wide testing',()=>{
  const trip={...booking,kind:'delivery',orderId:'ab',plantId:'hv'};
  const check={...booking,kind:'work',activity:'test',orderId:'ab',start:next,end:next};
  assert.deepEqual(deliveryHints(trip,[{...check,plantId:'uv'}]),[]);
  assert.deepEqual(deliveryHints(trip,[check]),['Prüfung nach der Lieferung']);
  assert.deepEqual(deliveryHints(trip,[{...check,plantId:'hv',activity:'build'}]),['Keine Prüfung eingeplant','Fertigung nach der Lieferung']);
});

test('dragging a short work week shifts weekdays and exceptions for one member only',async t=>{
  const {api,add}=await setup(t),a=await add(),b=await add('Montage'),c=await add('Service');
  const job={...booking,end:addDays(start,4),staffIds:[a.id,b.id],weekdays:[0,1,2,3,4],except:[next]};
  const {data}=await api('events','POST',{revision:0,value:job});
  const range=shiftBooking(job,'move',1);
  assert.deepEqual(range.weekdays,[1,2,3,4,5]);
  assert.deepEqual(range.except,[addDays(next,1)]);
  const value=transfer(job,a.id,c.id,range,'move');
  const response=await api('events/'+data.savedId,'PUT',{revision:1,value,onlyStaffId:a.id,replaceWith:c.id});
  assert.equal(response.status,200);
  const after=response.data.events.find(e=>e.id===response.data.savedId);
  assert.deepEqual(after.weekdays,range.weekdays);
  assert.deepEqual(after.except,range.except);
  assert.deepEqual(after.staffIds,[c.id]);
  assert.deepEqual(response.data.events.find(e=>e.id===data.savedId).staffIds,[b.id]);
  assert.throws(()=>transfer({...job,end:addDays(start,60)},a.id,c.id,range,'move'),{status:400});
});

test('removing a holiday cannot reactivate an overlapping vehicle reservation',async t=>{
  const {api}=await setup(t);
  await api('resources','POST',{revision:0,value:catalog});
  const set=(revision,days)=>api('holidays','POST',{revision,value:{year:2027,days}});
  const day={date:next,label:'Feiertag',part:'full'};
  assert.equal((await set(0,[day])).status,201);
  const post=value=>api('events','POST',{revision:0,value:{...booking,kind:'assembly',staffIds:[],vehicleId:'v',...value}});
  assert.equal((await post({weekdays:[1],end:addDays(next,7)})).status,201);
  assert.equal((await post({start:next,end:next})).status,201);
  assert.equal((await set(1,[])).status,409);
  assert.deepEqual((await api()).data.years[0].days,[day]);
});

test('undo only accepts the issuing writer and tab token, keeps revisions monotonic and ignores personal filters',async t=>{
  const {api,add}=await setup(t),a=await add();
  const value={...booking,staffIds:[a.id]};
  const post=await api('events','POST',{revision:0,value});
  const id=post.data.savedId,undo=(handle,user)=>api('undo','POST',{value:handle},user);
  assert.ok(post.data.undo.token);
  assert.ok(!(await api()).data.undo);
  for(const [user,status] of [['other',409],['writer',409],['reader',403],['solo',403]])
    assert.equal((await undo(post.data.undo,user)).status,status);
  assert.equal((await undo({token:'arbitrary'})).status,409);
  const moved=await api('events/'+id,'PUT',{revision:1,value:{...value,start:next,end:next}});
  assert.equal((await undo(post.data.undo)).status,409);
  assert.equal((await api('view','PUT',{staffIds:[a.id]})).status,200);
  const reset=await undo(moved.data.undo);
  assert.equal(reset.status,201);
  assert.deepEqual(reset.data.visibleStaff,[a.id]);
  const restored=reset.data.events.find(e=>e.id===id);
  assert.equal(restored.revision,3);
  assert.equal(restored.start,start);
  assert.equal((await undo(moved.data.undo)).status,409);
  const deleted=await api('events/'+id,'DELETE',{revision:3});
  const restoredAgain=await undo(deleted.data.undo);
  assert.equal(restoredAgain.data.events.find(e=>e.id===id).revision,4);
  const later=await api('events/'+id,'PUT',{revision:4,value:{...value,title:'Vorbereitung'}},'writer');
  await api('events/'+id,'PUT',{revision:5,value:{...value,title:'Zweite Planung'}});
  assert.equal((await undo(later.data.undo,'writer')).status,409);
  assert.equal((await api()).data.events.find(e=>e.id===id).title,'Zweite Planung');
});

test('undo restores a linked order date atomically and refuses to overwrite external changes',async t=>{
  const {api,db}=await setup(t);
  const initial=(await api()).data.events[0];
  const post=()=>api('events','POST',{revision:0,value:{...initial,start:next,end:next},orderRevision:1});
  const saved=await post();
  assert.equal(saved.data.orders[0].deliveryDate,next);
  const undo=value=>api('undo','POST',{value});
  const restored=await undo(saved.data.undo);
  assert.equal(restored.data.orders[0].deliveryDate,start);
  assert.equal(restored.data.orders[0].revision,3);
  assert.equal(restored.data.events[0].revision,0);
  const second=await api('events','POST',{revision:0,value:{...initial,start:next,end:next},orderRevision:3});
  assert.equal((await api('/api/company/orders/ab','PATCH',{revision:4,value:{...order,reference:'Geändert'}})).status,200);
  assert.equal((await undo(second.data.undo)).status,409);
  assert.equal((await api()).data.events[0].revision,1);
  const edited=await api('events/'+second.data.savedId,'PUT',{revision:1,value:{...initial,start:next,end:next},orderRevision:5});
  db.prepare('UPDATE planning_undo SET expires=0').run();
  assert.equal((await undo(edited.data.undo)).status,409);
});

test('one undo reverses both halves of a split booking or a complete week copy',async t=>{
  const {api,add}=await setup(t),a=await add(),b=await add('B');
  const value={...booking,staffIds:[a.id,b.id]};
  const {data:{savedId:id}}=await api('events','POST',{revision:0,value});
  const split=await api('events/'+id,'PUT',{revision:1,onlyStaffId:a.id,value:{...value,start:next,end:next}});
  const work=data=>data.events.filter(e=>e.kind==='work');
  assert.equal(work(split.data).length,2);
  const restored=await api('undo','POST',{value:split.data.undo});
  assert.deepEqual(work(restored.data).map(e=>e.staffIds),[[a.id,b.id]]);
  const second=await api('events','POST',{revision:0,value:{...value,start:next,end:next}});
  const copy=await api('copy-week','POST',{value:{source:start,target:addDays(start,7),
    items:work(second.data).map(({id,revision})=>({id,revision})),staffIds:[a.id,b.id]}});
  assert.equal(work(copy.data).length,4);
  assert.equal(work((await api('undo','POST',{value:copy.data.undo})).data).length,2);
});

test('availability respects the full range, shifts, breaks, departures, holidays and exceptions',()=>{
  const short=partTime(defaultWeek(),50,2400);
  const staff=[{...person,id:'p'},{...person,id:'half',week:short},{...person,id:'left',active:false,lastDay:start},
    {...person,id:'new',firstDay:next}];
  const events=[{...booking,kind:'school',id:'school',end:addDays(start,14),weekdays:[0,1],except:[start],from:'08:00',to:'11:00'}];
  const cal=calendarOf({staff});
  const free=(range={})=>availability({start,end:next,...range},staff,events,cal)?.free.map(x=>[x.person.id,x.minutes]);
  assert.deepEqual(free(),[['half',480]]);
  assert.deepEqual(free({id:'school'}),[['p',960],['half',480]]);
  assert.deepEqual(free({end:start}),[['p',480],['half',240],['left',480]]);
  assert.deepEqual(free({from:'11:00',to:'14:00'}),[['p',240]]);
  assert.deepEqual(free({from:'12:00',to:'13:00'}),[]);
  assert.deepEqual(free({from:'07:00',to:'08:00'}),[]);
  assert.deepEqual(free({start:next,from:'08:00',to:'10:00'}),[['half',120],['new',120]]);
  assert.deepEqual(free({end:addDays(start,6)}),[]);
  assert.equal(free({end:addDays(start,366)}),undefined);
  cal.holidays.set(next,{date:next,part:'pm'});
  assert.deepEqual(free(),[]);
  assert.deepEqual(free({from:'08:00',to:'11:30'}),[['half',420]]);
  cal.holidays.set(next,{date:next,part:'full'});
  assert.deepEqual(free({weekdays:[0,1],skipHolidays:true}),free({end:start}));
});

test('outstanding deliveries count missing installations once and separate company-defined rescheduling',()=>{
  const plants=['HV','UV 1','UV 2','UV 3','UV 4'].map(id=>({id,name:id}));
  const orders=[{id:'a',status:'progress',plants},{id:'b',status:'open',plants:[]},
    {id:'c',status:'cancelled',plants},{id:'d',status:'completed',plants}];
  const resources=validateResources({...catalog,statuses:[{...catalog.statuses[0],reschedule:true}]});
  const delivery={kind:'delivery',orderId:'a',start,revision:1};
  const trips=plants.slice(0,4).map(p=>({...delivery,plantId:p.id}));
  const check=events=>deliveryBacklog({orders,resources,events});
  const result=check([...trips,{...trips[0],statusId:'s'},{...delivery,kind:'work',plantId:'UV 4'}]);
  assert.deepEqual(result.pending.map(p=>[p.order.id,p.plant?.id]),[['a','UV 4'],['b',undefined]]);
  assert.equal(result.reschedule.length,1);
  assert.equal(check([{...delivery,revision:0}]).pending.length,6);
  assert.equal(check([delivery]).pending.length,1);
  assert.equal(check([delivery,{...delivery,orderId:'b',revision:0}]).pending.length,0);
  assert.throws(()=>validateResources({...resources,statuses:[{...resources.statuses[0],done:true}]}),{status:400});
});

test('standalone fleet reservations block appointments and order moves across midnight, with no staff load',async t=>{
  const {api,add}=await setup(t);
  const a=await add();
  await api('staff/'+a.id,'PUT',{revision:1,value:{...a,userId:'solo'}});
  await api('resources','POST',{revision:0,value:catalog});
  const reservation={kind:'vehicle',vehicleUse:'inspection',vehicleId:'v',title:'MFK',start:next,end:addDays(next,2),from:'14:00',to:'09:00',staffIds:[]};
  const post=(value,user)=>api('events','POST',{value,revision:0,orderRevision:1,allowOverlap:true},user);
  for(const bad of [{vehicleUse:'bad'},{vehicleId:''},{staffIds:[a.id]},{statusId:'s'},{orderId:'ab'},{linked:true},{weekdays:[1]}])
    assert.equal((await post({...reservation,...bad})).status,400);
  assert.equal((await post(reservation,'reader')).status,403);
  const saved=await post(reservation,'writer');
  assert.equal(saved.status,201);
  assert.equal((await api('','GET',undefined,'solo')).data.events.length,0);
  assert.equal(plannedMinutes(reservation,calendarOf({})),0);
  const delivery={...booking,kind:'delivery',vehicleId:'v',staffIds:[],from:'14:00',to:'17:00',orderId:'ab',linked:true};
  assert.equal((await post(delivery)).status,201);
  assert.equal((await api('/api/company/orders/ab','PATCH',{revision:1,value:{...order,deliveryDate:next}})).status,409);
  const trip={...delivery,linked:false,orderId:'',start:next,end:next};
  assert.equal((await post(trip)).status,409);
  assert.equal((await post({...trip,from:'08:00',to:'14:00'})).status,201);
  const last=reservation.end;
  assert.equal((await post({...trip,start:last,end:last,from:'09:00'})).status,201);
  assert.equal((await post({...trip,start:last,end:last,from:'08:59'})).status,409);
  assert.equal((await post({...trip,end:last,weekdays:[2],from:'10:00',to:'11:00'})).status,409);
  assert.equal((await post({...reservation,start:next,end:next,from:'17:00',to:'18:00'})).status,409);
  assert.equal((await api('events/'+saved.data.savedId,'PUT',{revision:1,value:trip})).status,400);
});

test('optional load limits round-trip, flag excess weight and do not prevent planning',async t=>{
  const {api}=await setup(t);
  const v={...catalog.vehicles[0],payload:950.5,length:2850,width:1730,height:1500};
  for(const bad of [{payload:-1},{length:0},{width:'2400'},{height:Infinity}])
    assert.throws(()=>validateResources({...catalog,vehicles:[{...v,...bad}]}),{status:400});
  const saved=await api('resources','POST',{revision:0,value:{...catalog,vehicles:[v]}});
  assert.equal(saved.data.resources.vehicles[0].width,1730);
  assert.equal(excessWeight(v,1080),129.5);
  assert.equal(excessWeight(v,950.5),0);
  assert.equal(excessWeight({},2000),0);
  assert.equal((await api('events','POST',{revision:0,value:{...booking,kind:'delivery',vehicleId:'v',staffIds:[],weight:1080}})).status,201);
});

test('a planner without order access can undo removing an existing assignment without seeing the order',async t=>{
  const {api,add}=await setup(t),a=await add();
  const value={...(await api()).data.events[0],staffIds:[a.id]};
  const main=await api('events','POST',{revision:0,value,orderRevision:1});
  const remove=await api('events/'+main.data.savedId,'DELETE',{revision:1},'writer');
  const undo=await api('undo','POST',{value:remove.data.undo},'writer');
  assert.equal(undo.status,201);
  assert.equal(undo.data.orders.length,0);
  assert.deepEqual(undo.data.events[0].staffIds,[a.id]);
  assert.equal(undo.data.events[0].revision,2);
});

test('deleted assignments are recoverable by the team without reusing an outdated revision',async t=>{
 const {api,add}=await setup(t);
 const member=await add(),bin='/api/company/recycle/planningEvents';
 const created=await api('events','POST',{value:{...booking,staffIds:[member.id]},revision:0});
 assert.equal(created.status,201);
 const event=created.data.events.find(e=>e.title===booking.title);
 assert.equal((await api('events/'+event.id,'DELETE',{revision:event.revision})).status,200);
 const trash=await api(bin);
 assert.equal(trash.data.length,1);
 const result=await api(bin,'POST',{token:trash.data[0].token});
 assert.equal(result.status,200,result.data.error);
 const restored=(await api()).data.events.find(e=>e.id===event.id);
 assert.equal(restored.revision,event.revision+1);
 assert.deepEqual((await api(bin)).data,[]);
});

test('personal alerts survive filters, include reassignment and removal, and acknowledge only the seen version',async t=>{
  const {api,add,db}=await setup(t);
  const {swissDay}=await import('../platform/model.mjs');
  const day=swissDay(),tomorrow=addDays(day,1),p=await add(),other=await add('Team 2');
  await api('staff/'+p.id,'PUT',{revision:1,value:{...p,userId:'solo'}});
  const alerts=async(user='solo')=>(await api('alerts','GET',undefined,user)).data;
  const ack=token=>api('alerts','PUT',{token},'solo');
  assert.deepEqual((await alerts()).dates,[]);
  assert.equal((await api('alerts','GET',undefined,'denied')).status,403);
  const job={...booking,start:day,end:day,staffIds:[other.id]};
  const first=await api('events','POST',{revision:0,value:job});
  assert.deepEqual((await alerts()).dates,[]);
  const path='events/'+first.data.savedId;
  const mine={...job,staffIds:[p.id],notes:'Nur für Test'};
  assert.equal((await api(path,'PUT',{revision:1,value:mine})).status,200);
  const notice=await alerts();
  assert.deepEqual(notice.dates,[day]);
  assert.deepEqual((await alerts('reader')).dates,[]);
  assert.deepEqual((await api('','GET',undefined,'solo')).data.alerts,notice);
  assert.equal((await api(path,'PUT',{revision:2,value:{...mine,start:tomorrow,end:tomorrow}})).status,200);
  assert.equal((await ack(notice.token)).status,409);
  const changed=await alerts();
  assert.deepEqual(changed.dates,[tomorrow]);
  assert.equal((await ack(changed.token)).status,200);
  assert.deepEqual((await alerts()).dates,[]);
  assert.equal((await api(path,'DELETE',{revision:3})).status,200);
  assert.deepEqual((await alerts()).dates,[tomorrow]);
  const stored=db.prepare("SELECT staff_ids FROM planning_views WHERE user_id='solo'").get();
  assert.doesNotMatch(stored.staff_ids,/Nur für Test|Aufbau/);
});

test('tyre appointments reserve the vehicle, keep a personal login private and never create working hours',async t=>{
  const {api}=await setup(t);
  await api('resources','POST',{revision:0,value:catalog});
  const value={kind:'vehicle',vehicleUse:'tyres',vehicleId:'v',title:'Reifenwechsel',start,end:start,staffIds:[]};
  const saved=await api('events','POST',{revision:0,value});
  assert.equal(saved.status,201);
  assert.equal(plannedMinutes(value,calendarOf({})),0);
  assert.equal((await api('events','POST',{revision:0,value:{...value,vehicleUse:'inspection'}})).status,409);
  assert.equal((await api('','GET',undefined,'personal')).data.events.length,0);
});

test('weekly output uses the visible people and masks illness and private notes',async t=>{
  const {printedWeek,personalWeek}=await import('../platform/planning-week.mjs');
  const {rangeDays}=await import('../platform/planning-overviews.mjs');
  globalThis.document={documentElement:{lang:'de-CH'}};
  t.after(()=>{delete globalThis.document;});
  const days=rangeDays(start,'week'),calendar=calendarOf({}),staff=[{...person,id:'p'}];
  const events=[{...booking,kind:'sick',title:'private diagnosis',from:'',to:'',notes:'private notes'},
    {...booking,kind:'work',staffIds:['other'],title:'other booking'}];
  const view={days,staff,calendar,events,load:weekLoad(staff,events,days,calendar),today:start};
  const printed=printedWeek(view);
  assert.match(printed,/Abwesenheit/);
  assert.doesNotMatch(printed,/private|other booking|Krankheit/);
  assert.match(personalWeek(view),/Krankheit/);
});
