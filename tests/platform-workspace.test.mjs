import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {token,digest} from '../server/security.mjs';
import {documentLink,initialFavourites,tools,workshop} from '../platform/tools.mjs';
import {pageTool,swissDay} from '../platform/model.mjs';
import {newProofs} from '../platform/proof-model.mjs';

async function setup(t,clock=Date.now) {
  const db = openDatabase(':memory:'), auth = {}, origin = 'http://localhost';
  const now = clock();
  for (const id of ['a','b']) saveObject(db,'companies',{
    id,name:id,planId:'komplett',enabled:true,seats:10,startsOn:'2000-01-01',endsOn:'2099-12-31'
  });
  for (const [id,c,permissions] of [
    ['anna','a',{offers:'read',orders:'read',cad:'read',reports:'write',rails:'read'}],
    ['ben','a',{orders:'read'}],['chris','b',{orders:'read'}],
  ]) {
    db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
      .run(id,c,id,id,'member',JSON.stringify(permissions),'unused',new Date().toISOString());
    const sid = token();
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,c,'csrf',now+3600000,now);
    auth[id] = {Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-User-Id':id,'X-Company-Id':c};
  }
  const app = createApp({db,root:resolve(import.meta.dirname,'..'),origin,clock});
  await new Promise(done=>app.listen(0,'127.0.0.1',done));
  t.after(()=>{ app.close(); db.close(); });
  const record = (area,id,value,c='a')=>db.prepare('INSERT INTO records VALUES (?,?,?,?,1,?,?)')
    .run(c,area,id,JSON.stringify(value),c==='a'?'anna':'chris',new Date().toISOString());
  function request(path='',method='GET',payload,actor='anna',headers={}) {
    return new Promise((done,reject)=>{
      const req = http.request({
        hostname:'127.0.0.1',port:app.address().port,path:'/api/company/workspace'+path,method,
        headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json',...auth[actor],...(payload===undefined?{}:{'Content-Length':Buffer.byteLength(JSON.stringify(payload))}),...headers}
      },res=>{
        let raw = '';
        res.setEncoding('utf8');
        res.on('data',chunk=>raw+=chunk);
        res.on('end',()=>done({status:res.statusCode,data:JSON.parse(raw)}));
      });
      req.on('error',reject);
      req.end(payload===undefined ? undefined : JSON.stringify(payload));
    });
  }
  const star = (favourites,actor)=>request('','PUT',{favourites},actor);
  const visit = (area,id,actor)=>request('/recent','POST',{area,id},actor);
  return {record,request,db,star,visit};
}

test('catalogue routes use the same permissions as the protected pages',()=>{
  for (const [key,[,href]] of Object.entries(tools)) {
    const url = new URL(href,'https://example.test/');
    assert.equal(pageTool(url.pathname.slice(1),url.hash),key);
  }
  assert.equal(workshop.length,9);
  assert.deepEqual(initialFavourites(k=>k==='wireColors'),['wireColors']);
  assert.equal(documentLink('orders','a#b &c'),'auftraege.html?id=a%23b%20%26c');
  assert.equal(documentLink('rails','1'),null);
});

test('personal favourites are scoped, validated, and can be intentionally empty',async t=>{
  const {request,star,db} = await setup(t);
  assert.deepEqual((await request()).data,{favourites:null,recent:[]});
  for (const invalid of [['inventory'],['__proto__'],['orders','orders'],[2],'orders',null]) {
    assert.equal((await star(invalid)).status,400);
  }
  assert.equal((await star(['rails','orders'])).status,200);
  assert.deepEqual((await request()).data.favourites,['rails','orders']);
  assert.equal((await request('','GET',undefined,'ben')).data.favourites,null);
  assert.equal((await request('','GET',undefined,'anna',{'X-Company-Id':'b'})).status,409);
  assert.equal((await request('','PUT',{favourites:[]},'anna',{'X-CSRF-Token':''})).status,403);
  db.prepare('UPDATE users SET permissions=? WHERE id=?').run('{"orders":"read"}','anna');
  assert.deepEqual((await request()).data.favourites,['orders']);
  assert.equal((await star([])).status,200);
  assert.deepEqual((await request()).data.favourites,[]);
});

test('search reads titles and numbers only from accessible projects and nested offers',async t=>{
  const {record,request,visit} = await setup(t);
  const value = {project:'Zürich',number:'AU-0100-100000',customer:'Test AG',privateNote:'unused'};
  record('orders','same',value);
  record('offers','offers',[{id:'o1',...value},{id:'o2',...value}]);
  record('cad','d1',{name:'Zürich',order:value.number,customer:'Test AG'});
  record('reports','r1',value);
  record('orders','same',{...value,project:'Fremde Firma'},'b');
  for (const term of ['ZÜRICH','0100-100','test ag']) {
    const res = await request('/search?q='+encodeURIComponent(term));
    assert.equal(res.status,200);
    assert.deepEqual(res.data.map(r=>r.area),['orders','offers','offers','reports','cad']);
    for (const hit of res.data) {
      assert.equal(hit.title,'Zürich');
      assert.equal(Object.hasOwn(hit,'privateNote'),false);
      assert.equal((await visit(hit.area,hit.id)).status,200);
    }
  }
  assert.deepEqual((await request('/search?q=unused')).data,[]);
  assert.deepEqual((await request('/search?q=te','GET',undefined,'ben')).data.map(r=>r.area),['orders']);
  assert.equal((await request('/search?q=te','GET',undefined,'chris')).data[0].title,'Fremde Firma');
  assert.deepEqual((await request('/search?q=a')).data,[]);
  assert.equal((await visit('offers','o1','ben')).status,404);
  assert.equal((await visit('reports','missing')).status,404);
});

test('history keeps a bounded list of unique references and rechecks record existence and access',async t=>{
  const {record,request,visit,db,star} = await setup(t);
  await star(['orders']);
  for(let i=1;i<=12;i++) {
    record('orders',String(i),{number:'A'+i,project:'Project '+i});
    assert.equal((await visit('orders',String(i))).status,200);
  }
  await visit('orders','11');
  assert.equal(JSON.parse(db.prepare('SELECT recent FROM workspaces').get().recent).length,10);
  const ids = async()=> (await request()).data.recent.map(r=>r.id);
  assert.deepEqual(await ids(),['11','12','10','9','8']);
  assert.deepEqual((await request('?view=favourites')).data,{favourites:['orders'],recent:[]});
  assert.deepEqual((await request()).data.favourites,['orders']);
  assert.deepEqual((await request('','GET',undefined,'ben')).data.recent,[]);
  db.exec("DELETE FROM records WHERE id='12'");
  await star([]);
  assert.deepEqual(await ids(),['11','10','9','8','7']);
  db.exec("UPDATE users SET permissions='{}' WHERE id='anna'");
  assert.deepEqual(await ids(),[]);
});

test('Heute wichtig keeps tasks private and supports editing, completion, reopening and deletion',async t=>{
  const {request}=await setup(t);
  const created=await request('/tasks','POST',{text:'  Kabel bestellen  ',userId:'ben',companyId:'b'});
  assert.equal(created.status,201);
  const [task]=created.data.tasks;
  assert.deepEqual(task,{id:task.id,text:'Kabel bestellen',done:false,due:'',revision:1});
  const path='/tasks/'+task.id;
  for(const actor of ['ben','chris']){
    assert.deepEqual((await request('/today','GET',undefined,actor)).data.tasks,[]);
    assert.equal((await request(path,'PATCH',{revision:1,done:true},actor)).status,409);
    assert.equal((await request(path,'DELETE',{revision:1},actor)).status,409);
  }
  assert.deepEqual((await request('/today')).data.tasks,[task]);
  const edit=await request(path,'PATCH',{revision:1,text:'Kabel abholen',due:'2028-02-29'});
  assert.deepEqual(edit.data.tasks,[{...task,text:'Kabel abholen',due:'2028-02-29',revision:2}]);
  assert.equal((await request(path,'PATCH',{revision:1,done:true})).status,409);
  const checked=await request(path,'PATCH',{revision:2,done:true});
  assert.equal(checked.data.tasks[0].done,true);
  assert.deepEqual((await request('/today')).data.tasks,checked.data.tasks);
  assert.equal((await request(path,'PATCH',{revision:3,done:false})).data.tasks[0].done,false);
  assert.deepEqual((await request(path,'DELETE',{revision:4})).data.tasks,[]);
  assert.deepEqual((await request('/today')).data.tasks,[]);
});

test('Heute wichtig validates personal tasks and orders them by due date',async t=>{
  const {request}=await setup(t);
  const post=data=>request('/tasks','POST',data);
  for(const fields of [{text:' '},{text:'x'.repeat(241)},{text:1},{text:'A\nB'},
    {text:'Aufgabe',due:'2027-02-29'},{text:'Aufgabe',due:'2026-12-12T05:00'}]){
    assert.equal((await post(fields)).status,400);
  }
  assert.equal((await request('/tasks','POST',{text:'X'},'anna',{'X-CSRF-Token':'wrong'})).status,403);
  assert.equal((await request('/tasks','POST',{text:'X'},'anna',{'X-Company-Id':'b'})).status,409);
  await post({text:'Später',due:'2099-10-11'});
  await post({text:'Heute'});
  const {data:{tasks}}=await post({text:'Überfällig',due:'2001-01-01'});
  assert.deepEqual(tasks.map(t=>t.text),['Überfällig','Später','Heute']);
  assert.equal((await request('/tasks/'+tasks[0].id,'PATCH',{revision:1,done:'true'})).status,400);
  assert.deepEqual((await request('/today')).data.tasks,tasks);
});

test('Heute wichtig groups active order issues, respects permissions and updates after receipts and deletion',async t=>{
  const {db,record,request}=await setup(t);
  const order={number:'AU-17',status:'open',project:'Villa',customerMaterials:[{id:'a',qty:2}],
    materialReceipts:{a:{qty:1}},inventory:{lines:[{missing:1}]},internalNotes:'private',total:999};
  record('orders','a1',order);
  record('orders','a2',{...order,status:'completed'});
  record('orders','a3',{...order,status:'cancelled'});
  record('orders','b1',{...order,number:'B'},'b');
  const read=async actor=>(await request('/today','GET',undefined,actor)).data.orders;
  assert.deepEqual(await read(),[{id:'a1',number:'AU-17',project:'Villa',stock:true,customerMaterial:true,
    due:'',open:0,failed:false,unsigned:0,receipts:0}]);
  assert.deepEqual((await read('chris')).map(o=>o.id),['b1']);
  db.prepare("UPDATE users SET permissions='{}' WHERE id='anna'").run();
  assert.deepEqual(await read(),[]);
  assert.equal((await request('/tasks','POST',{text:'Persönlich'})).status,201);
  const save=db.prepare("UPDATE records SET data=? WHERE area='orders' AND id='a1'");
  order.materialReceipts.a.qty=2;
  save.run(JSON.stringify(order));
  const [row]=await read('ben');
  assert.equal(row.customerMaterial,false);
  assert.equal(row.stock,true);
  order.inventory.lines[0].missing=0;
  save.run(JSON.stringify(order));
  assert.deepEqual(await read('ben'),[]);
  order.inventory.lines[0].missing=2;
  save.run(JSON.stringify(order));
  assert.equal((await read('ben')).length,1);
  db.prepare("DELETE FROM records WHERE area='orders' AND id='a1'").run();
  assert.deepEqual(await read('ben'),[]);
});

test('Heute wichtig prioritises overdue and partial deliveries, defects and required signatures',async t=>{
  const {record,request}=await setup(t);
  const plants=[{id:'p1'},{id:'p2'}],d={plants,status:'progress',deliveryDate:swissDay()};
  const note={plants:[plants[0]]};
  record('orders','later',{...d,deliveryDate:'2099-12-31'});
  record('orders','today',{...d,deliveryNotes:[note]});
  record('orders','late',{...d,deliveryDate:'2000-01-01',deliveryNotes:[{...note,requiresSignature:false}]});
  record('orders','received',{...d,deliveryNotes:[{plants,signature:'private'}]});
  const proof=newProofs(d,plants[0]);
  proof.routine.rows[0].result='fail';
  record('orders','defect',{...d,deliveryDate:'',plantProofs:[proof]});
  const {day,orders}= (await request('/today')).data;
  assert.equal(day,swissDay());
  assert.deepEqual(orders.slice(0,3).map(o=>o.id),['late','defect','today']);
  assert.equal(orders[1].failed,true);
  assert.equal(orders[2].due,day);
  assert.equal(orders[2].open,6);
  assert.equal(orders[2].receipts,1);
  assert.ok(orders.every(o=>o.id==='today'||!o.receipts));
  assert.ok(orders.slice(3).every(o=>!o.due));
  assert.doesNotMatch(JSON.stringify(orders),/private/);
});

test('a background refresh rolls over at Swiss midnight without extending the session',async t=>{
  let now=Date.parse('2027-01-02T22:59:59Z');
  const {db,request,record}=await setup(t,()=>now);
  record('orders','night',{number:'AU-1',status:'open',deliveryDate:'2027-01-03',plants:[{id:'panel'}]});
  const first=(await request('/today')).data;
  assert.equal(first.day,'2027-01-02');
  assert.equal(first.orders[0].due,'');
  const seen=()=>db.prepare("SELECT last_seen FROM sessions WHERE user_id='anna'").get().last_seen;
  const last=seen();
  now+=2000;
  const next=(await request('/today?background=1')).data;
  assert.equal(next.day,'2027-01-03');
  assert.equal(next.orders[0].due,next.day);
  assert.equal(seen(),last);
});
