import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {resolve,join} from 'node:path';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {openDatabase,saveObject,object} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {token,digest} from '../server/security.mjs';
import {calendarDays,weekNumber,addDays,validateBooking,overlaps,colours} from '../platform/planning-model.mjs';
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
