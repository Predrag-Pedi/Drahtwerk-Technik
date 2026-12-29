import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {digest,token} from '../server/security.mjs';
import {purgeExpired,retention} from '../server/recycle.mjs';
import {offer} from '../offerten/core.mjs';
import {offerEdits} from '../offerten/collection.mjs';
import {permissionKeys} from '../platform/model.mjs';
import {imagePdf} from '../cad/image-pdf.mjs';

async function company(t){
 const db=openDatabase(':memory:'),now=Date.parse('2026-12-29T10:00Z'),origin='http://localhost',headers={};
 for(const id of ['a','b'])saveObject(db,'companies',{id,name:id,planId:'komplett',startsOn:'2000-01-01',endsOn:'2099-12-31',enabled:true,seats:10});
 for(const [id,c] of [['a1','a'],['a2','a'],['reader','a'],['b1','b']]){
  const auth=token(),permissions=Object.fromEntries(permissionKeys.map(k=>[k,id==='reader'?'read':'write']));
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
   .run(id,c,id,id,id==='reader'?'member':'admin',JSON.stringify(permissions),'unused',new Date(now).toISOString());
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(auth),id,c,'csrf',now+3600000,now);
  headers[id]={'Content-Type':'application/json',Cookie:'test-session='+auth,Origin:origin,'X-User-Id':id,'X-Company-Id':c,'X-CSRF-Token':'csrf'};
 }
 const app=createApp({db,clock:()=>now,root:resolve(import.meta.dirname,'..'),origin});
 await new Promise(r=>app.listen(0,'127.0.0.1',r));
 t.after(()=>{app.close();db.close();});
 async function api(path,method='GET',body,user='a1',status=200){
  const {statusCode,data}=await new Promise((done,reject)=>{
   const req=http.request({hostname:'127.0.0.1',port:app.address().port,path:'/api/'+path,method,headers:{Host:'localhost',...headers[user],'Content-Length':body?Buffer.byteLength(JSON.stringify(body)):0}},res=>{
    const chunks=[];
    res.on('data',part=>chunks.push(part));
    res.on('end',()=>done({statusCode:res.statusCode,data:JSON.parse(Buffer.concat(chunks))}));
   });
   req.on('error',reject);req.end(JSON.stringify(body));
  });
  assert.equal(statusCode,status,path+' '+data?.error);
  return data;
 }
 function add(area,id,value){db.prepare('INSERT INTO records VALUES (?,?,?,?,?,?,?)').run('a',area,id,JSON.stringify(value),1,'a1',new Date(now).toISOString());}
 return {api,add,db,now};
}

test('Parallel quote editors retain unrelated changes and prevent conflicts, stale writes and cross-company restores',async t=>{
 const {api,add}=await company(t);
 const path='records/offers/offers',bin='company/recycle/offers';
 const one={...offer(),number:'A-001'},two={...offer(),number:'A-002'},before=[one,two];
 const changed={...one,project:'Werkstatt'},next={...two,project:'Büro'};
 add('offers','offers',before);
 const patch=(from,to,user='a1',status=200)=>api(path,'PUT',{offerChanges:offerEdits(from,to),revision:1},user,status);
 await Promise.all([patch(before,[changed,two]),patch(before,[one,next],'a2')]);
 assert.deepEqual((await api(path)).value,[changed,next]);
 await patch(before,[one,next],'a2');
 await patch(before,[{...one,project:'stale'},two],'a2',409);
 await patch([changed,two],[two]);
 assert.deepEqual((await api(path)).value,[next]);
 await patch([changed,two],[one,two],'a2',409);
 await api(bin,'GET',undefined,'reader',403);
 const [row]=await api(bin,'GET',undefined,'a2');
 assert.equal(row.expiresAt-row.deletedAt,30*86400000);
 assert.equal(row.author,'a1');
 assert.deepEqual(await api(bin,'GET',undefined,'b1'),[]);
 await api(bin,'POST',row,'b1',404);
 await api(bin,'POST',row,'a2');
 await api(bin,'POST',row,'a1',404);
 assert.deepEqual((await api(path)).value,[next,changed]);
 const history=await api('company/changes?tool=offers&id='+one.id);
 assert.equal(history.entries[0].author,'a2');
 assert.equal(history.entries[0].details[0].action,'restored');
 assert.equal(history.entries[1].details[0].action,'removed');
 assert.equal((await api('company/changes?tool=offers&id='+two.id)).entries.length,1);
 assert.ok((await api('company/users/history?paged=1&q=Werkstatt')).rows.some(r=>r.target.includes('A-001')));
});

test('Expired trash is purged without resetting number reservations or reviving old revisions',async t=>{
 const {db,api,now,add}=await company(t);
 add('cad','h1',{name:'HV'});
 const {number}=await api('company/offer-number','POST',{id:'reserved'});
 const quote={...offer(),id:'reserved',number};
 add('offers','offers',[quote]);
 await api('records/offers/offers','PUT',{offerChanges:offerEdits([quote],[]),revision:1});
 await api('records/cad/h1','DELETE',{revision:1});
 const [row]=await api('company/recycle/cad');
 await api('records/cad/h1','PUT',{revision:0,value:{name:'unconfirmed'}},'a1',409);
 await api('company/recycle/cad','POST',row);
 assert.equal((await api('records/cad/h1')).revision,2);
 assert.equal((await api('company/changes?tool=cad&id=h1')).entries[0].details[0].action,'restored');
 await api('records/cad/h1','DELETE',{revision:2});
 purgeExpired(db,now+retention-1);
 assert.ok(db.prepare('SELECT * FROM recycle').get());
 purgeExpired(db,now+retention);
 assert.equal(db.prepare('SELECT * FROM recycle').get(),undefined);
 assert.equal(db.prepare("SELECT number FROM document_numbers WHERE document_id='reserved'").get().number,number);
});

test('An order with active appointments, delivery date or inventory entries cannot be removed',async t=>{
 const {api,add}=await company(t),path='company/recycle/orders';
 add('orders','o1',{number:'AU-123',project:'Neubau'});
 add('orders','o2',{number:'AU-124',deliveryDate:'2027-01-05'});
 add('orders','o3',{number:'AU-125'});
 add('orders','o4',{number:'AU-126'});
 add('planningEvents','p1',{orderId:'o1',start:'2027-01-01'});
 add('inventoryOrders','o3',{lines:[]});
 for(const [id,reason] of [['o1',/Einsätze/],['o2',/Liefertermin/],['o3',/Lagerbuchungen/]])
  assert.match((await api(path,'DELETE',{id,revision:1},'a1',409)).error,reason);
 await api(path,'DELETE',{id:'o4',revision:1});
 const rows=await api(path);
 assert.equal(rows.length,1);
 await api(path,'POST',rows[0],'a2');
 assert.deepEqual(await api(path),[]);
});

test('Restoring workshop files preserves binary content and templates can be recovered separately',async t=>{
 const {api,db}=await company(t);
 const path='company/workshop/ew',bin='company/recycle/workshop-ew';
 const file=await api(path+'/files','POST',{name:'Plan.pdf',base64:Buffer.from('%PDF-1.4').toString('base64')},'a1',201);
 await api(path+'/files/'+file.id,'DELETE',{});
 assert.equal(db.prepare('SELECT 1 FROM workshop_files').get(),undefined);
 await api(bin,'POST',(await api(bin))[0]);
 assert.equal(Buffer.from(db.prepare('SELECT bytes FROM workshop_files').get().bytes).toString(),'%PDF-1.4');
 assert.equal(db.prepare('SELECT * FROM recycle_files').get(),undefined);
 const rails='company/workshop/rails',standard=await api(rails);
 await api(rails,'PUT',{revision:0,value:standard.value});
 await api(rails,'DELETE',{revision:1});
 const templates='company/recycle/workshop-rails';
 await api(templates,'POST',(await api(templates))[0]);
 assert.equal((await api(rails)).revision,3);
});

test('CAD PDF text stays invisible, searchable and encoded as data',async()=>{
 const blob=imagePdf([{width:1,height:1,bytes:new Uint8Array([255,216,255,217]),
  labels:[{text:'Küche (9F1)',x:.33,y:.4,length:.1,size:.01,angle:0}]}]);
 const pdf=await blob.text();
 assert.match(pdf,/3 Tr\n.* Tm <4bfc636865202839463129> Tj/);
 assert.match(pdf,/\/Encoding \/WinAnsiEncoding/);
});

test('Company history resolves customer number, name and the original stock movement',async t=>{
 const {api}=await company(t),history='company/users/history?paged=1&q=';
 await api('records/customers/C1','PUT',{revision:0,value:{number:'K-007',name:'Sonnenhof',contacts:[]}});
 const customer=await api(history+'Sonnenhof');
 assert.ok(customer.rows.some(r=>r.target.includes('K-007')));
 const value={article:'DIN-35',name:'DIN-Schiene',unit:'m',location:'',brand:'Test',price:5,minimum:0,kind:'linear',bars:2,barLengthMm:6000,kerfMm:3,remnants:[]};
 await api('company/inventory/items','POST',{value,revision:0,reason:'Eröffnung'},'a1',201);
 const stock=await api(history+'DIN-35');
 assert.ok(stock.rows.some(r=>r.target.includes('DIN-Schiene')&&r.target.includes('0 → 12 m')));
 assert.deepEqual((await api(history+'DIN-35','GET',undefined,'b1')).rows,[]);
});

test('A new workbook can occupy the template slot and is never overwritten by a restore',async t=>{
 const {api}=await company(t),path='records/heatTemplate/template',bin='company/recycle/heatTemplate';
 await api(path,'PUT',{revision:0,value:{name:'Erste Vorlage'}});
 await api(path,'DELETE',{revision:1});
 const [row]=await api(bin);
 await api(path,'PUT',{revision:0,value:{name:'Zweite Vorlage'}});
 await api(bin,'POST',row,'a1',409);
 assert.equal((await api(path)).value.name,'Zweite Vorlage');
 await api(path,'DELETE',{revision:1});
 await api(bin,'POST',row);
 assert.equal((await api(path)).value.name,'Erste Vorlage');
});
