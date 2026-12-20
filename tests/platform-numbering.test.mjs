import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {token,digest} from '../server/security.mjs';
import {renderOfferPages} from '../offerten/offer-pdf.mjs';
import {validateReport} from '../regie/model.mjs';
import {offer} from '../offerten/core.mjs';
import {documentDefaults,formatDocumentNumber,validateNumberSetting} from '../platform/number-format.mjs';

function fixture(id='quote'){const d=offer();Object.assign(d,{id,number:'AN-00001',status:'approved',customer:'Kunde AG',recipientAddress:'Teststrasse 1\n5400 Baden',project:'Hauptverteilung',discount:7.5,vatRate:8.1});d.plants[0].parts[0].items=[{id:'line',article:'A1',name:'Schrank',type:'Schrank',unit:'Stk.',qty:3,price:100.03,minutes:0}];return d;}
const draft = () => ({version:1,status:'draft',number:'R-2026-001',date:'2026-11-23',customer:'Muster AG',customerAddress:'Testweg 1',contact:'Alex Muster',location:'Baden',project:'Umbau UV',employee:'Monteur A',km:24,travelHours:.5,expenses:12,completed:true,notes:'Beschriftung erneuert.',work:[{date:'2026-11-23',employee:'Monteur A',activity:'Verteilung umgebaut und geprüft.',hours:2.5}],materials:[{article:'K-25',description:'Reihenklemme',quantity:12,unit:'Stk.'}]});
const signature = () => ({name:'Alex Muster',place:'Baden',paths:[[[.1,.7],[.3,.2],[.4,.8]],[[.2,.6],[.8,.5]]],signedAt:'1900-01-01',recordedBy:'forged'});

async function setup(t){
 let now=Date.parse('2026-12-31T22:57:00Z');
 const db=openDatabase(':memory:'),origin='http://localhost',auth={};
 for(const id of ['a','b'])saveObject(db,'companies',{id,name:id,planId:'komplett',startsOn:'2000-01-01',endsOn:'2099-12-31',enabled:true,seats:10,profile:{name:'Firma '+id,vat:'CHE-123.456.789 MWST'}});
 for(const [id,c,role,permissions] of [['admin','a','admin',{reports:'write'}],['writer','a','member',{offers:'write',reports:'write',cad:'read',heat:'read'}],['reporter','a','member',{reports:'write'}],['otherReporter','b','member',{reports:'write',orders:'read'}],['reader','a','member',{orders:'read'}],['book','a','member',{}],['other','b','admin',{}],['member','a','member',{accounting:'write'}],['dev',null,'developer',{}]]){
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)').run(id,c,id,id,role,JSON.stringify(permissions),'unused',new Date().toISOString());
  const sid=token();db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,c,'csrf',now+3600000,now);auth[id]={Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-User-Id':id,'X-Company-Id':c||'developer-dev'};
 }
 let quotes=[fixture()];const store=()=>db.prepare("INSERT INTO records VALUES ('a','offers','offers',?,1,'writer',?) ON CONFLICT(company_id,area,id) DO UPDATE SET data=excluded.data").run(JSON.stringify(quotes),new Date().toISOString());store();
 const app=createApp({db,clock:()=>now,root:resolve(import.meta.dirname,'..'),origin});await new Promise(r=>app.listen(0,'127.0.0.1',r));
 const request=(path,method='GET',body,actor='writer',extra={})=>new Promise((resolve,reject)=>{const req=http.request({hostname:'127.0.0.1',port:app.address().port,path,method,headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json',...(auth[actor]||{}),...extra}},res=>{const chunks=[];res.on('data',c=>chunks.push(c));res.on('end',()=>{const raw=Buffer.concat(chunks).toString();resolve({status:res.statusCode,data:res.headers['content-type']?.includes('application/json')?JSON.parse(raw):raw,headers:res.headers});});});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));});
 t.after(()=>{app.close();db.close();});
 const role=(id,leaderNumber,costCenter='1324',actor='admin',permissions={reports:'read'})=>request('/api/company/users/'+id,'PATCH',{role:'projectLeader',leaderNumber,costCenter,permissions},actor);
 const configure=async changes=>{
  const path='/api/company/document-settings';
  const {value,revision}=(await request(path,'GET',undefined,'admin')).data;
  for(const [kind,patch] of Object.entries(changes))Object.assign(value[kind],patch);
  return request(path,'PUT',{value,revision},'admin');
 };
 const allocate=(id,leaderId='member',actor='writer')=>request('/api/company/offer-number','POST',{id,leaderId},actor);
 const order=(source=quotes[0],leaderId='member')=>request('/api/company/orders','POST',{source,offerId:source.id,leaderId});
 const add=source=>{quotes.push(source);store();return source;};
 const leaders=async()=>{
  assert.equal((await role('member','811')).status,200);
  assert.equal((await role('book','812')).status,200);
  assert.equal((await role('reader','811','1325')).status,200);
 };
 const loginAgain=id=>{
  const sid=token();
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,'a','csrf',now+3600000,now);
  auth[id].Cookie='test-session='+sid;
 };
 return {request,role,configure,leaders,allocate,order,add,db,loginAgain,newYear:()=>{now+=240000;}};
}
const byLeader={mode:'centerLeader',next:0,digits:3,prefix:'A.',separator:'.'};
const quoteSetup={...byLeader,prefix:'OF.'};

test('Number formats preserve old defaults and support fixed widths, leading zeros and Swiss years',()=>{
 const defaults=documentDefaults();
 assert.equal(formatDocumentNumber(defaults.offer,'2026'),'AN-00001');
 assert.equal(formatDocumentNumber({...defaults.order,includeYear:true},'2026'),'AU-2026-00001');
 assert.equal(formatDocumentNumber({...defaults.order,...byLeader},'2026',{costCenter:'01324',leaderNumber:'011'}),'A.01324.011000');
 assert.equal(formatDocumentNumber({...defaults.order,...byLeader,mode:'leader',includeYear:true,yearDigits:2},'2026',{leaderNumber:'811'}),'A.26.811000');
 assert.equal(formatDocumentNumber({...defaults.order,next:0,prefix:'',digits:3},'2026'),'000');
 assert.equal(defaults.customer.enabled,false);
 assert.equal(defaults.report.enabled,false);
 for(const change of [{digits:1.5},{next:1.5},{annual:true},{next:1000},{separator:'<'},{mode:'invalid'}]){
  assert.throws(()=>validateNumberSetting('order',{...byLeader,...change}),e=>e.status===400);
 }
});

test('Admins can assign project leaders with individual rights and optional numbers, scoped to their company',async t=>{
 const {request,role,configure}=await setup(t);
 assert.equal((await configure({offer:quoteSetup})).status,400);
 assert.equal((await role('member','811','1324','writer')).status,403);
 assert.equal((await role('admin','811')).status,403);
 for(const invalid of ['AB<CD','ABC\\nD','A'.repeat(65),811.5,null]){
  assert.equal((await role('member',invalid)).status,400);
  assert.equal((await role('member','ABC',invalid)).status,400);
 }
 assert.equal((await role('member','811','-1')).status,400);
 const {data:user}=await role('member','001','01324');
 assert.equal(user.role,'projectLeader');
 assert.equal(user.leaderNumber,'001');
 assert.equal(user.costCenter,'01324');
 assert.equal(user.permissions.reports,'read');
 assert.notEqual(user.permissions.orders,'write');
 assert.equal((await role('book','001','01324')).status,409);
 assert.equal((await role('book','','')).status,200);
 assert.equal((await role('otherReporter','001','01324')).status,404);
 assert.equal((await role('otherReporter','001','01324','other')).status,200);
 assert.equal((await configure({offer:quoteSetup})).status,200);
 const path='/api/company/numbering/offer';
 assert.equal((await request(path,'GET',undefined,'reporter')).status,403);
 assert.equal((await request(path+'/preview','POST',{setting:quoteSetup,leaderId:'member'})).status,403);
 assert.deepEqual((await request(path)).data.leaders,[{id:'member',name:'member',costCenter:'01324',leaderNumber:'001'}]);
 assert.equal((await request('/api/company/users/member','PATCH',{role:'member',permissions:{}},'admin')).status,200);
 assert.deepEqual((await request(path)).data.leaders,[]);
});

test('Allocation is atomic, idempotent, independent by cost center, leader and document type and stops after 999',async t=>{
 const {request,leaders,configure,allocate,order,db}=await setup(t);
 await leaders();
 assert.equal((await configure({offer:quoteSetup,order:byLeader})).status,200);
 for(const who of ['','admin','otherReporter','unknown'])assert.equal((await allocate('bad',who)).status,400);
 const preview=()=>request('/api/company/numbering/offer/preview','POST',{leaderId:'member',setting:quoteSetup},'admin');
 assert.deepEqual((await preview()).data.next,['OF.1324.811000','OF.1324.811001','OF.1324.811002']);
 const [a,b]=await Promise.all([allocate('first'),allocate('second')]);
 assert.deepEqual(new Set([a.data.number,b.data.number]),new Set(['OF.1324.811000','OF.1324.811001']));
 assert.equal((await allocate('first','reader')).data.number,a.data.number);
 assert.equal((await preview()).data.next[0],'OF.1324.811002');
 assert.deepEqual((await preview()).data.last,['OF.1324.811001','OF.1324.811000']);
 assert.equal((await allocate('third','book')).data.number,'OF.1324.812000');
 assert.equal((await allocate('fourth','reader')).data.number,'OF.1325.811000');
 assert.equal((await order()).data.value.number,'A.1324.811000');
 assert.equal((await order(undefined,'book')).data.value.number,'A.1324.811000');
 db.prepare("UPDATE document_series SET next=999 WHERE kind='offer' AND next=2").run();
 assert.equal((await allocate('last')).data.number,'OF.1324.811999');
 assert.equal((await allocate('over')).status,409);
 assert.equal((await allocate('ok','book')).data.number,'OF.1324.812001');
 assert.equal((await request('/api/company/users/book/status','PATCH',{enabled:false},'admin')).status,200);
 assert.equal((await allocate('disabled','book')).status,400);
 assert.equal((await configure({offer:{digits:4}})).status,200);
 assert.equal((await allocate('over')).data.number,'OF.1324.8111000');
});

test('New year in Zurich resets only annual series and existing reservations survive',async t=>{
 const {leaders,configure,allocate,order,add,newYear}=await setup(t);
 await leaders();
 await configure({offer:{...quoteSetup,includeYear:true,yearDigits:2,annual:true},order:{...byLeader,includeYear:true}});
 assert.equal((await allocate('before')).data.number,'OF.26.1324.811000');
 assert.equal((await order()).data.value.number,'A.2026.1324.811000');
 newYear();
 assert.equal((await allocate('before')).data.number,'OF.26.1324.811000');
 assert.equal((await allocate('after')).data.number,'OF.27.1324.811000');
 const source=add({...fixture('after'),number:'OF.27.1324.811000'});
 assert.equal((await order(source)).data.value.number,'A.2027.1324.811001');
});

test('Order reuse copies only the reserved serial and a collision leaves the source available',async t=>{
 const {leaders,configure,allocate,order,add}=await setup(t);
 await leaders();
 await configure({offer:quoteSetup,order:{...byLeader,fromOffer:true}});
 const source=add({...fixture('new'),number:(await allocate('new')).data.number});
 assert.equal((await order(source,'book')).data.value.number,'A.1324.812000');
 const second=add({...fixture('other'),number:(await allocate('other','reader')).data.number});
 assert.equal((await order(second,'book')).status,409);
 assert.equal((await order(second)).data.value.number,'A.1324.811000');
 assert.equal((await order()).data.value.number,'A.1324.811001');
 const legacy=add({...fixture('old'),number:'ALT811007'});
 assert.equal((await order(legacy)).status,409);
});

test('Report and customer series are optional, enforce assigned numbers and keep signed reports intact',async t=>{
 const {request,configure,leaders}=await setup(t);
 const reserve=(kind,id)=>request('/api/company/numbering/'+kind,'POST',{id,leaderId:'member'});
 assert.equal((await reserve('report','a')).data.number,null);
 assert.equal((await reserve('customer','a')).data.number,null);
 await leaders();
 assert.equal((await configure({offer:quoteSetup,customer:{...byLeader,enabled:true,prefix:'KD.'},report:{...byLeader,enabled:true,prefix:'RR.'}})).status,200);
 const set=(path,value,revision=0)=>request('/api/records/'+path,'PUT',{value,revision});
 const report={...draft(),number:(await reserve('report','a')).data.number};
 assert.equal(report.number,'RR.1324.811000');
 assert.equal((await set('reports/other',report)).status,409);
 assert.equal((await set('reports/a',report)).status,200);
 assert.equal((await set('reports/a',{...report,number:'falsch'},1)).status,409);
 assert.equal((await set('reports/a',{...report,status:'signed',signature:signature()},1)).status,200);
 const signed=(await request('/api/records/reports/a')).data.value;
 assert.equal(signed.numberAssigned,true);
 assert.equal((await set('reports/a',{...signed,status:'invoiced'},2)).status,200);
 const client={name:'Firma',contacts:[],number:(await reserve('customer','a')).data.number};
 assert.equal(client.number,'KD.1324.811000');
 assert.equal((await set('customers/a',client)).status,200);
 assert.equal((await reserve('customer','a')).status,409);
 assert.equal((await set('customers/a',{...client,number:'9'},1)).status,409);
 assert.equal((await set('offers/offers',[fixture(),fixture('wrong')],1)).status,409);
});

test('Using a leader number without its cost center requires unambiguous codes',async t=>{
 const {role,configure,allocate}=await setup(t);
 await role('member','811');
 await role('book','811','1325');
 const withoutCenter={...byLeader,mode:'leader'};
 assert.equal((await configure({offer:withoutCenter})).status,409);
 await role('book','812','1325');
 assert.equal((await configure({offer:withoutCenter})).status,200);
 assert.equal((await allocate('one')).data.number,'A.811000');
 assert.equal((await role('reader','812','1326')).status,409);
 assert.equal((await role('reader','813','')).status,200);
 assert.equal((await allocate('two','reader')).data.number,'A.813000');
});

test('Provisioning and reassigning a code does not grant admin rights or recycle an allocated serial',async t=>{
 const {request,role,configure,allocate}=await setup(t);
 const created=await request('/api/admin/users','POST',{
  identifier:'planner',companyId:'a',name:'Projektleitung Test',role:'projectLeader',permissions:{offers:'read'},
  costCenter:'1324',leaderNumber:'811',passwordMode:'custom',password:'TestUser2026'
 },'dev');
 assert.equal(created.status,201);
 const {user}=created.data;
 assert.equal(user.role,'projectLeader');
 assert.equal(user.permissions.offers,'read');
 assert.equal(user.permissions.orders,'read');
 assert.equal(user.leaderNumber,'811');
 assert.equal((await configure({offer:quoteSetup})).status,200);
 assert.equal((await allocate('a',user.id)).data.number,'OF.1324.811000');
 assert.equal((await role(user.id,'813')).status,200);
 assert.equal((await role('member','811')).status,200);
 assert.equal((await allocate('b','member')).data.number,'OF.1324.811001');
 assert.equal((await allocate('c',user.id)).data.number,'OF.1324.813000');
 assert.equal((await allocate('a',user.id)).data.number,'OF.1324.811000');
});

test('Opt-in customer numbering leaves existing customers intact and skips existing numbers',async t=>{
 const {request,configure}=await setup(t);
 const client={name:'Bestehend',number:'KD-000',contacts:[]};
 const path='/api/records/customers/old';
 assert.equal((await request(path,'PUT',{revision:0,value:client})).status,200);
 assert.equal((await configure({customer:{enabled:true,digits:3,next:0}})).status,200);
 const assign=id=>request('/api/company/numbering/customer','POST',{id});
 assert.equal((await assign('entry')).data.number,'KD-001');
 assert.equal((await request(path,'PUT',{revision:1,value:{...client,name:'Umbenannt'}})).status,200);
 assert.equal((await request(path)).data.value.number,client.number);
 assert.equal((await configure({customer:{enabled:false}})).status,200);
 assert.equal((await assign('manual')).data.number,null);
 assert.equal((await request('/api/records/customers/manual','PUT',{revision:0,value:{...client,number:'KD-001'}})).status,409);
});

test('Free-form identifiers retain leading zeroes and case without splitting counters on a case change',async t=>{
 const {role,configure,allocate,order,request}=await setup(t);
 const center='Zürich-Nord 00/007',code='Pl_09.A+2';
 const user=await role('member',code,center);
 assert.equal(user.status,200);
 assert.equal(user.data.costCenter,center);
 assert.equal(user.data.leaderNumber,code);
 assert.equal((await role('book',code.toLowerCase(),center.toUpperCase())).status,409);
 assert.equal((await role('book','7','4')).status,200);
 assert.equal((await configure({offer:quoteSetup,order:byLeader})).status,200);
 const preview=await request('/api/company/numbering/order/preview','POST',{setting:byLeader,leaderId:'member'},'admin');
 assert.equal(preview.data.next[0],'A.Zürich-Nord 00/007.Pl_09.A+2000');
 assert.equal((await order()).data.value.number,preview.data.next[0]);
 assert.equal((await allocate('a','book')).data.number,'OF.4.7000');
 assert.equal((await allocate('b')).data.number,'OF.Zürich-Nord 00/007.Pl_09.A+2000');
 assert.equal((await role('member',code.toLowerCase(),center)).status,200);
 assert.equal((await allocate('c')).data.number,'OF.Zürich-Nord 00/007.pl_09.a+2001');
});

test('Overlapping codes cannot create visually identical series, with or without a separator',async t=>{
 const {role,configure,allocate}=await setup(t);
 assert.equal((await role('member','234','1')).status,200);
 assert.equal((await role('book','34','12')).status,200);
 assert.equal((await configure({order:{...byLeader,separator:''}})).status,409);
 assert.equal((await configure({offer:quoteSetup})).status,200);
 assert.equal((await allocate('a')).data.number,'OF.1.234000');
 assert.equal((await allocate('b','book')).data.number,'OF.12.34000');
 assert.equal((await role('member','West.7','ZH')).status,200);
 assert.equal((await role('book','7','ZH.West')).status,409);
});

test('Long digit sequences survive allocation, order links, report signing and PDF page headers',async t=>{
 const {role,configure,order,request}=await setup(t);
 const costCenter='0012345678901234'.repeat(4),code='0'+'8'.repeat(63);
 const settings={...byLeader,enabled:true,prefix:'W'.repeat(20),includeYear:true,digits:10};
 const expected=settings.prefix+'2026.'+costCenter+'.'+code+'0000000000';
 assert.equal((await role('member',code,costCenter)).status,200);
 assert.equal((await configure({order:settings,report:settings,customer:settings})).status,200);
 const result=await order();
 assert.equal(result.data.value.number,expected);
 for(const kind of ['customer','report']){
  const assigned=await request('/api/company/numbering/'+kind,'POST',{id:'long',leaderId:'member'});
  assert.equal(assigned.data.number,expected);
 }
 const report=validateReport({...draft(),number:expected,orderId:result.data.id,orderNumber:expected,customerNumber:expected,status:'signed',signature:signature()});
 const path='/api/records/reports/long';
 assert.equal((await request(path,'PUT',{value:report,revision:0})).status,200);
 const saved=(await request(path)).data.value;
 for(const key of ['number','orderNumber','customerNumber'])assert.equal(saved[key],expected);
 const pages=await renderOfferPages(result.data.value,'detail',{profile:{name:'Firma'},createCanvas:()=>{
  const header=[],ctx={scale(){},fillRect(){},drawImage(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},
   measureText(s){return {width:s.length*8};},
   fillText(s,x,y){if(x===320&&y<96){assert.ok(x+this.measureText(s).width<=559);header.push(s);}}};
  return {header,getContext:()=>ctx};
 }});
 assert.ok(pages.length);
 for(const page of pages)assert.equal(page.header.join('').replace(/^Auftrag\s*/,''),expected);
});

test('Project views are personal, independent for offers/orders and fall back to all without numbers',async t=>{
 const {request,role,db,loginAgain}=await setup(t);
 const offers='/api/company/project-view/offers',orders='/api/company/project-view/orders';
 const view=(path,actor='writer')=>request(path,'GET',undefined,actor);
 assert.equal((await view(offers)).data.scope,'all');
 assert.equal((await view(offers,'reporter')).status,403);
 await role('writer','ZH-001','AG 01','admin',{offers:'write',orders:'write'});
 await role('member','011','ZH-02','admin',{offers:'read'});
 loginAgain('writer');loginAgain('member');
 assert.equal((await view(offers)).data.scope,'mine');
 assert.equal((await request(offers,'PUT',{scope:'all',center:''})).status,200);
 assert.equal((await view(offers)).data.scope,'all');
 assert.equal((await view(orders)).data.scope,'mine');
 assert.equal((await view(offers,'member')).data.scope,'mine');
 assert.equal((await request(orders,'PUT',{scope:'all',center:'AG 01'})).status,200);
 assert.equal((await view(orders)).data.center,'AG 01');
 assert.equal((await request(orders,'PUT',{scope:'leader:other',center:''})).status,400);
 assert.deepEqual((await view(orders,'otherReporter')).data.leaders,[]);
 assert.equal((await request(offers,'PATCH',{id:'quote',previous:null,revision:0,leaderId:'writer'},'member')).status,403);
 db.exec("UPDATE users SET leader_number='' WHERE company_id='a'");
 const data=(await view(orders)).data;
 assert.equal(data.scope,'all');assert.equal(data.center,'');assert.deepEqual(data.leaders,[]);
});

test('Reassigning ownership keeps the original number, sequence and snapshot, detects stale updates',async t=>{
 const {request,leaders,configure,allocate,order,add,db}=await setup(t);
 await leaders();await configure({offer:quoteSetup,order:byLeader});
 const first=add({...fixture('offer1'),number:(await allocate('offer1')).data.number});
 const path='/api/company/project-view/';
 const original=await order(first);
 assert.equal(original.data.value.number,'A.1324.811000');
 for(const [kind,id] of [['offers','offer1'],['orders',original.data.id]]){
  const url=path+kind;
  const change={id,previous:'member',leaderId:'book',revision:0};
  assert.equal((await request(url,'PATCH',{...change,leaderId:'otherReporter'})).status,400);
  assert.equal((await request(url,'PATCH',change)).status,200);
  assert.equal((await request(url,'PATCH',change)).status,409);
  assert.equal((await request(url)).data.owners.find(o=>o.id===id).leaderId,'book');
 }
 const doc=(await request('/api/company/orders')).data[0].value;
 assert.deepEqual(doc,original.data.value);
 assert.equal(db.prepare("SELECT leader_id FROM number_details WHERE kind='order'").get().leader_id,'member');
 assert.equal((await allocate('next')).data.number,'OF.1324.811001');
 assert.equal((await request('/api/company/users/history')).status,403);
 // Admin has order rights, no offer rights in this fixture.
 assert.deepEqual((await request('/api/company/users/history','GET',undefined,'admin')).data.filter(a=>a.action.endsWith('.leader')).map(a=>a.action),['orders.leader']);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action LIKE '%.leader'").get().n,2);
 assert.deepEqual((await request('/api/company/users/history','GET',undefined,'other')).data,[]);
});

test('Deputies apply on inclusive Swiss dates without granting tool access or changing the numbering mode',async t=>{
 const {request,role,newYear,allocate,loginAgain}=await setup(t);
 const url='/api/company/users/project-team',path='/api/company/project-view/offers';
 await role('member','811');await role('writer','812','1324','admin',{offers:'write'});
 loginAgain('writer');loginAgain('member');
 const delegation={leaderId:'member',deputyId:'writer',start:'2026-12-31',end:'2026-12-31'};
 assert.equal((await request(url,'PUT',delegation)).status,403);
 assert.equal((await request(url,'PUT',{...delegation,deputyId:'otherReporter'},'admin')).status,400);
 assert.equal((await request(url,'PUT',{...delegation,start:'2026-02-30'},'admin')).status,400);
 assert.equal((await request(url,'PUT',delegation,'admin')).status,200);
 assert.deepEqual((await request(path)).data.cover,['member']);
 assert.equal((await request(path,'GET',undefined,'member')).status,403);
 assert.equal((await allocate('xy')).data.number,'AN-00002');
 assert.equal((await request(path)).data.owners[0].leaderId,'member');
 newYear();
 assert.deepEqual((await request(path)).data.cover,[]);
});

test('Deferred numbering commits only with a valid first save, including rollback on validation failure',async t=>{
 const {request,role,configure,db}=await setup(t);
 await role('member','811');
 await configure({report:{...byLeader,prefix:'R.',enabled:true},customer:{...byLeader,prefix:'K.',enabled:true}});
 const create=(path,value)=>request('/api/records/'+path,'PUT',{value,revision:0,allocation:{leaderId:'member'}});
 assert.equal((await create('customers/bad',{name:'',number:''})).status,400);
 assert.equal((await create('reports/bad',{...draft(),number:'',km:-1})).status,400);
 assert.equal(db.prepare('SELECT count(*) AS n FROM document_numbers').get().n,0);
 assert.equal((await create('reports/a',{...draft(),number:''})).data.number,'R.1324.811000');
 assert.equal((await create('customers/a',{name:'Firma',number:'',contacts:[]})).data.number,'K.1324.811000');
 assert.equal((await create('customers/a',{name:'Firma',number:'',contacts:[]})).status,409);
 assert.equal((await request('/api/records/reports/a')).data.value.numberAssigned,true);
 assert.equal((await request('/api/records/customers/a')).data.value.numberAssigned,true);
});

test('Company admins see a low series and the effect of losing their only eligible leader',async t=>{
 const {role,configure,request,allocate}=await setup(t);
 await role('member','811');
 await configure({offer:{...quoteSetup,next:949}});
 const team=()=>request('/api/company/users/project-team','GET',undefined,'admin');
 assert.deepEqual((await team()).data.warnings,[]);
 assert.equal((await allocate('top')).data.number,'OF.1324.811949');
 assert.match((await team()).data.warnings[0],/50 Nummern/);
 assert.deepEqual((await team()).data.requirements,[{title:'Offerte',center:true}]);
 await request('/api/company/users/member/status','PATCH',{enabled:false},'admin');
 assert.match((await team()).data.warnings[0],/Kein aktiver Projektleiter/);
 assert.equal((await request('/api/company/project-view/offers')).data.scope,'all');
});
