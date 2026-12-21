import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {token,digest} from '../server/security.mjs';
import {documentLink,initialFavourites,tools,workshop} from '../platform/tools.mjs';
import {pageTool} from '../platform/model.mjs';

async function setup(t) {
  const db = openDatabase(':memory:'), auth = {}, origin = 'http://localhost';
  const now = Date.now();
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
  const app = createApp({db,root:resolve(import.meta.dirname,'..'),origin});
  await new Promise(done=>app.listen(0,'127.0.0.1',done));
  t.after(()=>{ app.close(); db.close(); });
  const record = (area,id,value,c='a')=>db.prepare('INSERT INTO records VALUES (?,?,?,?,1,?,?)')
    .run(c,area,id,JSON.stringify(value),c==='a'?'anna':'chris',new Date().toISOString());
  function request(path='',method='GET',payload,actor='anna',headers={}) {
    return new Promise((done,reject)=>{
      const req = http.request({
        hostname:'127.0.0.1',port:app.address().port,path:'/api/company/workspace'+path,method,
        headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json',...auth[actor],...headers}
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
