import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createCanvas} from '@napi-rs/canvas';
import {checks,methodsFor,proofKinds} from '../platform/proof-model.mjs';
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
 const role=(id,leaderNumber,costCenter='0100',actor='admin',permissions={reports:'read'})=>request('/api/company/users/'+id,'PATCH',{role:'projectLeader',leaderNumber,costCenter,permissions},actor);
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
  assert.equal((await role('member','100')).status,200);
  assert.equal((await role('book','101')).status,200);
  assert.equal((await role('reader','100','0200')).status,200);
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
 assert.equal(formatDocumentNumber({...defaults.order,...byLeader},'2026',{costCenter:'00100',leaderNumber:'011'}),'A.00100.011000');
 assert.equal(formatDocumentNumber({...defaults.order,...byLeader,mode:'leader',includeYear:true,yearDigits:2},'2026',{leaderNumber:'100'}),'A.26.100000');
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
 assert.equal((await role('member','100','0100','writer')).status,403);
 assert.equal((await role('admin','100')).status,403);
 for(const invalid of ['AB<CD','ABC\\nD','A'.repeat(65),100.5,null]){
  assert.equal((await role('member',invalid)).status,400);
  assert.equal((await role('member','ABC',invalid)).status,400);
 }
 assert.equal((await role('member','100','-1')).status,400);
 const {data:user}=await role('member','001','00100');
 assert.equal(user.role,'projectLeader');
 assert.equal(user.leaderNumber,'001');
 assert.equal(user.costCenter,'00100');
 assert.equal(user.permissions.reports,'read');
 assert.notEqual(user.permissions.orders,'write');
 assert.equal((await role('book','001','00100')).status,409);
 assert.equal((await role('book','','')).status,200);
 assert.equal((await role('otherReporter','001','00100')).status,404);
 assert.equal((await role('otherReporter','001','00100','other')).status,200);
 assert.equal((await configure({offer:quoteSetup})).status,200);
 const path='/api/company/numbering/offer';
 assert.equal((await request(path,'GET',undefined,'reporter')).status,403);
 assert.equal((await request(path+'/preview','POST',{setting:quoteSetup,leaderId:'member'})).status,403);
 assert.deepEqual((await request(path)).data.leaders,[{id:'member',name:'member',costCenter:'00100',leaderNumber:'001'}]);
 assert.equal((await request('/api/company/users/member','PATCH',{role:'member',permissions:{}},'admin')).status,200);
 assert.deepEqual((await request(path)).data.leaders,[]);
});

test('Allocation is atomic, idempotent, independent by cost center, leader and document type and stops after 999',async t=>{
 const {request,leaders,configure,allocate,order,db}=await setup(t);
 await leaders();
 assert.equal((await configure({offer:quoteSetup,order:byLeader})).status,200);
 for(const who of ['','admin','otherReporter','unknown'])assert.equal((await allocate('bad',who)).status,400);
 const preview=()=>request('/api/company/numbering/offer/preview','POST',{leaderId:'member',setting:quoteSetup},'admin');
 assert.deepEqual((await preview()).data.next,['OF.0100.100000','OF.0100.100001','OF.0100.100002']);
 const [a,b]=await Promise.all([allocate('first'),allocate('second')]);
 assert.deepEqual(new Set([a.data.number,b.data.number]),new Set(['OF.0100.100000','OF.0100.100001']));
 assert.equal((await allocate('first','reader')).data.number,a.data.number);
 assert.equal((await preview()).data.next[0],'OF.0100.100002');
 assert.deepEqual((await preview()).data.last,['OF.0100.100001','OF.0100.100000']);
 assert.equal((await allocate('third','book')).data.number,'OF.0100.101000');
 assert.equal((await allocate('fourth','reader')).data.number,'OF.0200.100000');
 assert.equal((await order()).data.value.number,'A.0100.100000');
 assert.equal((await order(undefined,'book')).data.value.number,'A.0100.100000');
 db.prepare("UPDATE document_series SET next=999 WHERE kind='offer' AND next=2").run();
 assert.equal((await allocate('last')).data.number,'OF.0100.100999');
 assert.equal((await allocate('over')).status,409);
 assert.equal((await allocate('ok','book')).data.number,'OF.0100.101001');
 assert.equal((await request('/api/company/users/book/status','PATCH',{enabled:false},'admin')).status,200);
 assert.equal((await allocate('disabled','book')).status,400);
 assert.equal((await configure({offer:{digits:4}})).status,200);
 assert.equal((await allocate('over')).data.number,'OF.0100.1001000');
});

test('New year in Zurich resets only annual series and existing reservations survive',async t=>{
 const {leaders,configure,allocate,order,add,newYear}=await setup(t);
 await leaders();
 await configure({offer:{...quoteSetup,includeYear:true,yearDigits:2,annual:true},order:{...byLeader,includeYear:true}});
 assert.equal((await allocate('before')).data.number,'OF.26.0100.100000');
 assert.equal((await order()).data.value.number,'A.2026.0100.100000');
 newYear();
 assert.equal((await allocate('before')).data.number,'OF.26.0100.100000');
 assert.equal((await allocate('after')).data.number,'OF.27.0100.100000');
 const source=add({...fixture('after'),number:'OF.27.0100.100000'});
 assert.equal((await order(source)).data.value.number,'A.2027.0100.100001');
});

test('Order reuse copies only the reserved serial and a collision leaves the source available',async t=>{
 const {leaders,configure,allocate,order,add}=await setup(t);
 await leaders();
 await configure({offer:quoteSetup,order:{...byLeader,fromOffer:true}});
 const source=add({...fixture('new'),number:(await allocate('new')).data.number});
 assert.equal((await order(source,'book')).data.value.number,'A.0100.101000');
 const second=add({...fixture('other'),number:(await allocate('other','reader')).data.number});
 assert.equal((await order(second,'book')).status,409);
 assert.equal((await order(second)).data.value.number,'A.0100.100000');
 assert.equal((await order()).data.value.number,'A.0100.100001');
 const legacy=add({...fixture('old'),number:'ALT100007'});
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
 assert.equal(report.number,'RR.0100.100000');
 assert.equal((await set('reports/other',report)).status,409);
 assert.equal((await set('reports/a',report)).status,200);
 assert.equal((await set('reports/a',{...report,number:'falsch'},1)).status,409);
 assert.equal((await set('reports/a',{...report,status:'signed',signature:signature()},1)).status,200);
 const signed=(await request('/api/records/reports/a')).data.value;
 assert.equal(signed.numberAssigned,true);
 assert.equal((await set('reports/a',{...signed,status:'invoiced'},2)).status,200);
 const client={name:'Firma',contacts:[],number:(await reserve('customer','a')).data.number};
 assert.equal(client.number,'KD.0100.100000');
 assert.equal((await set('customers/a',client)).status,200);
 assert.equal((await reserve('customer','a')).status,409);
 assert.equal((await set('customers/a',{...client,number:'9'},1)).status,409);
 assert.equal((await set('offers/offers',[fixture(),fixture('wrong')],1)).status,409);
});

test('Using a leader number without its cost center requires unambiguous codes',async t=>{
 const {role,configure,allocate}=await setup(t);
 await role('member','100');
 await role('book','100','0200');
 const withoutCenter={...byLeader,mode:'leader'};
 assert.equal((await configure({offer:withoutCenter})).status,409);
 await role('book','101','0200');
 assert.equal((await configure({offer:withoutCenter})).status,200);
 assert.equal((await allocate('one')).data.number,'A.100000');
 assert.equal((await role('reader','101','0300')).status,409);
 assert.equal((await role('reader','102','')).status,200);
 assert.equal((await allocate('two','reader')).data.number,'A.102000');
});

test('Provisioning and reassigning a code does not grant admin rights or recycle an allocated serial',async t=>{
 const {request,role,configure,allocate}=await setup(t);
 const created=await request('/api/admin/users','POST',{
  identifier:'planner',companyId:'a',name:'Projektleitung Test',role:'projectLeader',permissions:{offers:'read'},
  costCenter:'0100',leaderNumber:'100',passwordMode:'custom',password:'TestUser2026'
 },'dev');
 assert.equal(created.status,201);
 const {user}=created.data;
 assert.equal(user.role,'projectLeader');
 assert.equal(user.permissions.offers,'read');
 assert.equal(user.permissions.orders,'read');
 assert.equal(user.leaderNumber,'100');
 assert.equal((await configure({offer:quoteSetup})).status,200);
 assert.equal((await allocate('a',user.id)).data.number,'OF.0100.100000');
 assert.equal((await role(user.id,'102')).status,200);
 assert.equal((await role('member','100')).status,200);
 assert.equal((await allocate('b','member')).data.number,'OF.0100.100001');
 assert.equal((await allocate('c',user.id)).data.number,'OF.0100.102000');
 assert.equal((await allocate('a',user.id)).data.number,'OF.0100.100000');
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
 assert.equal(original.data.value.number,'A.0100.100000');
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
 assert.equal((await allocate('next')).data.number,'OF.0100.100001');
 assert.equal((await request('/api/company/users/history')).status,403);
 // Admin has order rights, no offer rights in this fixture.
 assert.deepEqual((await request('/api/company/users/history','GET',undefined,'admin')).data.filter(a=>a.action.endsWith('.leader')).map(a=>a.action),['orders.leader']);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action LIKE '%.leader'").get().n,2);
 assert.deepEqual((await request('/api/company/users/history','GET',undefined,'other')).data,[]);
});

test('Deputies apply on inclusive Swiss dates without granting tool access or changing the numbering mode',async t=>{
 const {request,role,newYear,allocate,loginAgain}=await setup(t);
 const url='/api/company/users/project-team',path='/api/company/project-view/offers';
 await role('member','100');await role('writer','101','0100','admin',{offers:'write'});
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
 await role('member','100');
 await configure({report:{...byLeader,prefix:'R.',enabled:true},customer:{...byLeader,prefix:'K.',enabled:true}});
 const create=(path,value)=>request('/api/records/'+path,'PUT',{value,revision:0,allocation:{leaderId:'member'}});
 assert.equal((await create('customers/bad',{name:'',number:''})).status,400);
 assert.equal((await create('reports/bad',{...draft(),number:'',km:-1})).status,400);
 assert.equal(db.prepare('SELECT count(*) AS n FROM document_numbers').get().n,0);
 assert.equal((await create('reports/a',{...draft(),number:''})).data.number,'R.0100.100000');
 assert.equal((await create('customers/a',{name:'Firma',number:'',contacts:[]})).data.number,'K.0100.100000');
 assert.equal((await create('customers/a',{name:'Firma',number:'',contacts:[]})).status,409);
 assert.equal((await request('/api/records/reports/a')).data.value.numberAssigned,true);
 assert.equal((await request('/api/records/customers/a')).data.value.numberAssigned,true);
});

test('Company admins see a low series and the effect of losing their only eligible leader',async t=>{
 const {role,configure,request,allocate}=await setup(t);
 await role('member','100');
 await configure({offer:{...quoteSetup,next:949}});
 const team=()=>request('/api/company/users/project-team','GET',undefined,'admin');
 assert.deepEqual((await team()).data.warnings,[]);
 assert.equal((await allocate('top')).data.number,'OF.0100.100949');
 assert.match((await team()).data.warnings[0],/50 Nummern/);
 assert.deepEqual((await team()).data.requirements,[{title:'Offerte',center:true}]);
 await request('/api/company/users/member/status','PATCH',{enabled:false},'admin');
 assert.match((await team()).data.warnings[0],/Kein aktiver Projektleiter/);
 assert.equal((await request('/api/company/project-view/offers')).data.scope,'all');
});

test('Optional type series is only consumed by conversion, once per plant and once per Swiss year',async t=>{
 const {request,configure,order,add,newYear,db,leaders}=await setup(t);await leaders();
 const count=()=>db.prepare("SELECT count(*) AS n FROM document_numbers WHERE kind='plant'").get().n;
 const legacy=await order();
 assert.equal(legacy.status,201);
 assert.equal(legacy.data.value.plants[0].typeNumber,undefined);
 assert.equal(legacy.data.value.plantProofs.length,1);
 assert.equal(count(),0);
 const setting={enabled:true,prefix:'TAG/',includeYear:true,yearDigits:2,separator:'-',digits:3,annual:true,next:4};
 assert.equal((await configure({plant:setting})).status,200);
 const preview=await request('/api/company/numbering/plant/preview','POST',{setting},'admin');
 assert.deepEqual(preview.data.next,['TAG/26-004','TAG/26-005','TAG/26-006']);
 assert.equal((await request('/api/company/numbering/plant','POST',{id:'invented'})).status,405);
 assert.equal((await order()).data.value.plants[0].typeNumber,undefined);
 const q=fixture('multiple');
 q.plants.push({...structuredClone(q.plants[0]),id:'B',name:'UV'});
 q.plants[0].typeNumber='client number';
 q.plantProofs=[{declaration:{confirmed:true}}];
 add(q);
 assert.equal(count(),0);
 const results=await Promise.all([order(q),order(q)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);
 for(const {data:{value}} of results){
  assert.deepEqual(value.plants.map(p=>p.typeNumber),['TAG/26-004','TAG/26-005']);
  assert.deepEqual(value.plantProofs.map(f=>f.plantId),value.plants.map(p=>p.id));
  assert.ok(value.plantProofs.every(f=>f.declaration.confirmed===false&&f.routine.rows.every(r=>r.result==='open')));
 }
 assert.equal(count(),2);
 newYear();
 assert.equal((await order(add(fixture('next')))).data.value.plants[0].typeNumber,'TAG/27-004');
 assert.equal((await configure({plant:{enabled:false}})).status,200);
 assert.equal((await order(add(fixture('off')))).data.value.plants[0].typeNumber,undefined);
 assert.equal(count(),3);
});

test('Plant series can require a leader separately and rolls back the entire order if exhausted',async t=>{
 const {leaders,order,add,configure,request,db}=await setup(t);
 await leaders();
 assert.equal((await configure({plant:{...byLeader,enabled:true,prefix:'T.',next:9,digits:1}})).status,200);
 assert.equal((await request('/api/company/numbering/order')).data.choose,true);
 const q=fixture('two');
 q.plants.push({...q.plants[0],id:'other'});
 add(q);
 assert.equal((await order(q,'')).status,400);
 assert.equal((await order(q)).status,409);
 assert.equal(db.prepare("SELECT count(*) AS n FROM document_numbers WHERE kind IN ('order','plant')").get().n,0);
 const single=await order();
 assert.equal(single.status,201);
 assert.equal(single.data.value.plants[0].typeNumber,'T.0100.1009');
 assert.equal(single.data.value.number,'AU-00001');
});

test('Proofs use order rights, isolate plants, block stale data and leave commercial terms unchanged',async t=>{
 const {order,add,request,configure,db}=await setup(t);
 await configure({plant:{enabled:true}});
 const q=fixture('plants');
 q.plants.push({...q.plants[0],id:'uv',name:'UV'});add(q);
 const {data:{id,value:original,revision}}=await order(q,'');
 const path='/api/company/orders/'+id+'/proofs';
 const value=structuredClone(original.plantProofs[0]),plantId=value.plantId;
 value.routine.rows[0].result='fail';
 value.routine.notes='Privater Prüfvermerk';
 const body={revision,plantId,value};
 assert.equal((await request(path,'PATCH',body,'reader')).status,403);
 assert.equal((await request(path,'PATCH',body,'other')).status,404);
 assert.equal((await request(path,'PATCH',{...body,plantId:'no'})).status,404);
 assert.equal((await request(path,'PATCH',{...body,plantId:original.plants[1].id})).status,400);
 const [a,b]=await Promise.all([request(path,'PATCH',body),request(path,'PATCH',body)]);
 assert.deepEqual([a.status,b.status].sort(),[200,409]);
 const saved=[a,b].find(r=>r.status===200).data;
 assert.deepEqual(saved.value.plants,original.plants);
 assert.deepEqual(saved.value.plantProofs[1],original.plantProofs[1]);
 assert.deepEqual(saved.value.plantProofs[0],value);
 const preview={plantId,revision:saved.revision,kind:'all'};
 assert.equal((await request(path+'/preview','POST',{...preview,revision},'reader')).status,409);
 assert.equal((await request(path+'/preview','POST',preview,'other')).status,404);
 const file=await request(path+'/preview','POST',preview,'reader');
 assert.equal(file.status,200);
 assert.equal(Buffer.from(file.data.pdf,'base64').subarray(0,4).toString(),'%PDF');
 const history=db.prepare("SELECT details FROM tool_changes WHERE tool='orders' AND record_key=?").get(id);
 assert.match(history.details,/Stücknachweis/);assert.doesNotMatch(history.details,/Privater Prüfvermerk/);
 const updated=await request('/api/company/orders/'+id,'PATCH',{revision:saved.revision,value:{status:'progress',plantProofs:[],plants:[]}});
 assert.deepEqual(updated.data.value.plantProofs,saved.value.plantProofs);
 const deletion={id,revision:updated.data.revision};
 const denied=await request('/api/company/recycle/orders','DELETE',deletion,'writer',{'Content-Length':Buffer.byteLength(JSON.stringify(deletion))});
 assert.equal(denied.status,409);assert.match(denied.data.error,/Mängel/);
});

const signing='/api/company/orders/signing';
function mark(colour='#000'){
 const image=createCanvas(60,40),ctx=image.getContext('2d');
 ctx.fillStyle=colour;ctx.fillRect(0,0,20,10);
 return image.toDataURL('image/png');
}
test('Signatures belong to the current writer, stamps to the company, updates require the latest version',async t=>{
 const {request}=await setup(t),path=signing+'/signature',stamp=signing+'/stamp';
 const upload={id:null,image:mark()};
 assert.equal((await request(path,'GET',undefined,'reader')).status,403);
 assert.equal((await request(path,'PUT',upload,'reader')).status,403);
 assert.equal((await request(stamp,'PUT',upload)).status,403);
 assert.equal((await request(path,'PUT',{id:null,image:mark('white')})).status,400);
 assert.equal((await request(path,'PUT',{id:null,image:'data:image/png;base64,AAAA'})).status,400);
 const own=await request(path,'PUT',upload),company=await request(stamp,'PUT',upload,'admin');
 assert.equal(own.status,200);assert.equal(company.status,200);
 assert.equal((await request(path,'PUT',upload)).status,409);
 assert.deepEqual((await request(path,'GET',undefined,'admin')).data,{id:null,image:null});
 assert.deepEqual((await request(signing)).data,{signature:own.data.id,stamp:company.data.id});
 assert.deepEqual((await request(signing,'GET',undefined,'other')).data,{signature:null,stamp:null});
 assert.equal((await request(path,'PUT',{id:own.data.id,image:null})).status,200);
 assert.deepEqual((await request(signing)).data,{signature:null,stamp:company.data.id});
});

test('Only the named person can sign verified documents. Replacing templates retains the originals until changes invalidate them',async t=>{
 const {request,db,configure,order}=await setup(t);
 await configure({plant:{enabled:true}});
 const {id,revision,value:{plantProofs:[value]}}=(await order(undefined,'')).data;
 const path='/api/company/orders/'+id+'/proofs',plantId=value.plantId;
 const upload={id:null,image:mark()};
 await request(signing+'/signature','PUT',upload);
 await request(signing+'/stamp','PUT',upload,'admin');
 const versions=(await request(signing)).data,sign={kind:'routine',...versions};
 const body={value,plantId,revision,sign};
 assert.equal((await request(path,'PATCH',body)).status,400);
 Object.assign(value.common,{manufactured:'2026-01-02',productStandard:'SN EN IEC 61439-2:2021',ratedCurrent:'100',voltage:'400',frequency:'50',ip:'IP54',address:'Musterweg',description:'HV'});
 for(const kind of proofKinds){
  Object.assign(value[kind],{person:'writer',place:'Baden',date:'2026-01-03'});
  value[kind].rows?.forEach((row,i)=>{
   row.result='pass';row.reference='Beleg';
   if(kind==='design')row.method=Object.keys(methodsFor(checks.design[i][0]))[0];
  });
 }
 value.routine.protocol='Protokoll';
 Object.assign(value.declaration,{legislation:'NEV',role:'Prüfung',confirmed:true});
 body.release=true;
 assert.equal((await request(path,'PATCH',body,'reader')).status,403);
 assert.equal((await request(path,'PATCH',body,'admin')).status,403);
 assert.equal((await request(path,'PATCH',{...body,sign:{...sign,stamp:null}})).status,409);
 value.design.signed={userId:'admin'};
 for(const kind of proofKinds){
  sign.kind=kind;
  const result=await request(path,'PATCH',body);
  assert.equal(result.status,200,result.data.error);
  const forms=result.data.value.plantProofs[0];
  assert.equal(forms[kind].signed.userId,'writer');
  assert.equal(forms[kind].signed.stamped,true);
  if(kind==='routine')assert.equal(forms.design.signed,undefined);
  assert.doesNotMatch(JSON.stringify(result.data),/data:image/);
  body.revision=result.data.revision;
 }
 const preview={plantId,revision:body.revision,kind:'all'};
 const print=()=>request(path+'/preview','POST',{...preview,print:true},'reader');
 const sheets=await print();
 assert.equal(sheets.status,200);assert.equal(sheets.data.pages.length,3);
 assert.match(sheets.data.pages[0],/^data:image\/jpeg/);
 await request(signing+'/signature','PUT',{id:versions.signature,image:mark('blue')});
 await request(signing+'/stamp','PUT',{id:versions.stamp,image:null},'admin');
 assert.ok((await print()).data.pages.every((page,i)=>page===sheets.data.pages[i]));
 const pdf=await request(path+'/preview','POST',preview,'reader');
 assert.equal(pdf.status,200);
 assert.equal(Buffer.from(pdf.data.pdf,'base64').subarray(0,4).toString(),'%PDF');
 assert.doesNotMatch(JSON.stringify(db.prepare("SELECT details FROM tool_changes WHERE tool='orders'").all()),/data:image/);
 value.routine.notes='Neue Messung';value.declaration.confirmed=false;
 delete body.sign;delete body.release;
 assert.equal((await request(path,'PATCH',body)).status,409);
 body.invalidate=true;
 const changed=await request(path,'PATCH',body);
 assert.equal(changed.status,200);
 const forms=changed.data.value.plantProofs[0];
 assert.ok(forms.design.signed);assert.ok(!forms.routine.signed&&!forms.declaration.signed);
 assert.deepEqual(forms.versions,{routine:2,declaration:2});
 const archive=path.replace(/proofs$/,'proof-files');
 const versionsSaved=(await request(archive,'GET',undefined,'reader')).data;
 assert.deepEqual(versionsSaved.map(f=>f.kind).sort(),['declaration','routine']);
 for(const f of versionsSaved){
  assert.equal(f.version,1);assert.equal(f.name,'writer');
  const resource=archive+'/'+f.id;
  const old=await request(resource,'GET',undefined,'reader');
  assert.equal(Buffer.from(old.data.pdf,'base64').subarray(0,4).toString(),'%PDF');
  assert.equal((await request(resource,'GET',undefined,'other')).status,404);
  assert.equal((await request(resource,'DELETE',{},'writer',{'Content-Length':2})).status,405);
 }
 body.revision=changed.data.revision;
 value.common.voltage='415';
 assert.equal((await request(path,'PATCH',body)).status,200);
 assert.equal(db.prepare('SELECT count(*) n FROM proof_seals').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM proof_images WHERE slot IS NULL').get().n,0);
 assert.equal((await print()).status,409);
});

test('The company admin can propose a scan. Only the named employee can activate that exact version',async t=>{
 const {request,db}=await setup(t);
 const path=signing+'/proposals/writer',personal=signing+'/signature';
 const upload={image:mark(),id:null};
 const state=async()=> (await request('/api/company/users','GET',undefined,'admin')).data.find(u=>u.id==='writer').signatureState;
 const propose=(body,actor='admin')=>request(path,'PUT',body,actor);
 const review=(proposalId,accept,id=null,actor='writer')=>request(personal,'PATCH',{id,proposalId,accept},actor);
 assert.equal(await state(),'none');
 for(const actor of ['writer','reader','dev'])assert.equal((await propose(upload,actor)).status,403);
 assert.equal((await propose(upload,'other')).status,404);
 assert.equal((await request(signing+'/proposals/admin','PUT',upload,'admin')).status,403);
 assert.equal((await request(signing+'/proposals/other','PUT',upload,'admin')).status,404);
 assert.equal((await request(path,'PUT',{id:null,image:mark('white')},'admin')).status,400);
 const pending=await propose(upload);
 assert.equal(pending.status,200);assert.ok(pending.data.id);
 assert.deepEqual(pending.data,{id:pending.data.id,active:false});
 assert.equal(await state(),'pending');
 assert.deepEqual((await request(signing)).data,{signature:null,stamp:null,pending:true});
 const proposed=(await request(personal)).data.proposal;
 assert.equal(proposed.id,pending.data.id);assert.match(proposed.image,/^data:image\/png/);
 assert.equal((await request(personal,'GET',undefined,'admin')).data.proposal,undefined);
 assert.equal((await review(proposed.id,true,null,'admin')).status,409);
 assert.equal((await review(proposed.id,true,null,'reader')).status,403);
 assert.equal((await request(path,'PATCH',{proposalId:proposed.id,accept:true},'admin')).status,405);
 const next=await propose({id:proposed.id,image:mark('blue')});
 assert.equal(next.status,200);
 assert.equal((await review(proposed.id,true)).status,409);
 assert.equal((await propose({id:proposed.id,image:null})).status,409);
 const accept=await review(next.data.id,true);
 assert.equal(accept.status,200);assert.equal(accept.data.id,next.data.id);
 assert.equal(accept.data.proposal,undefined);assert.equal(await state(),'active');
 assert.equal((await review(next.data.id,true)).status,409);
 assert.deepEqual((await request(path,'GET',undefined,'admin')).data,{id:null,active:true});
 assert.doesNotMatch(JSON.stringify((await request('/api/company/users','GET',undefined,'admin')).data),/data:image|proposalId/);
 const second=(await propose(upload)).data;
 assert.equal(second.active,true);
 assert.equal((await request(signing)).data.signature,accept.data.id);
 assert.equal((await review(second.id,true)).status,409);
 assert.equal((await review(second.id,false,accept.data.id)).status,200);
 assert.equal((await request(signing)).data.signature,accept.data.id);
 const third=(await propose(upload)).data;
 assert.equal((await propose({id:third.id,image:null})).status,200);
 assert.equal((await review(third.id,true,accept.data.id)).status,409);
 assert.equal(db.prepare('SELECT count(*) AS n FROM proof_images').get().n,1);
 const entries=db.prepare("SELECT actor,action,target FROM audit WHERE action LIKE 'user.signature%'").all();
 assert.ok(entries.some(v=>v.action==='user.signatureAccepted'&&v.actor==='writer'));
 assert.ok(entries.some(v=>v.action==='user.signatureProposed'&&v.actor==='admin'));
 assert.ok(entries.every(v=>v.target==='writer'));
});

test('A proposed image cannot sign a document before approval or replace a previously signed image',async t=>{
 const {request,db,order}=await setup(t);
 const {id,revision,value:{plantProofs:[value]}}=(await order(undefined,'')).data;
 const path='/api/company/orders/'+id+'/proofs';
 const propose=async image=>(await request(signing+'/proposals/writer','PUT',{id:null,image},'admin')).data.id;
 const accept=async(proposalId,id)=>request(signing+'/signature','PATCH',{id,proposalId,accept:true});
 const proposal=await propose(mark());
 Object.assign(value.common,{identifier:'Demo-1',manufactured:'2026-01-02',productStandard:'SN EN IEC 61439-2:2021',ratedCurrent:'100',voltage:'400',frequency:'50',ip:'IP54',address:'Musterweg',description:'HV'});
 Object.assign(value.routine,{person:'writer',place:'Zürich',date:'2026-01-03',protocol:'Muster'});
 for(const row of value.routine.rows)row.result='pass';
 const body={value,plantId:value.plantId,revision,sign:{kind:'routine',signature:proposal,stamp:null}};
 assert.equal((await request(path,'PATCH',body)).status,409);
 assert.equal((await accept(proposal,null)).status,200);
 const signed=await request(path,'PATCH',body);
 assert.equal(signed.status,200);
 const replacement=await propose(mark('blue'));
 assert.equal((await accept(replacement,proposal)).status,200);
 assert.equal((await request(signing)).data.signature,replacement);
 assert.equal(db.prepare('SELECT signature FROM proof_seals').get().signature,proposal);
 assert.equal(db.prepare('SELECT count(*) n FROM proof_images').get().n,2);
 assert.equal((await request(path+'/preview','POST',{plantId:value.plantId,kind:'routine',revision:signed.data.revision})).status,200);
 db.prepare("UPDATE users SET enabled=0 WHERE id='writer'").run();
 assert.equal((await request(signing+'/proposals/writer','PUT',{id:null,image:mark()},'admin')).status,404);
});

test('Two writers saving distinct assemblies keep both changes, including after a stale retry',async t=>{
 const {request,order,add}=await setup(t);
 const q=fixture('parallel');
 q.plants.push({...q.plants[0],id:'uv',name:'Unterverteilung'});add(q);
 const {id,value,revision}=(await order(q,'')).data;
 const url='/api/company/orders/'+id+'/proofs';
 const bodies=value.plantProofs.map((form,i)=>{
  form.routine.notes='Messung '+i;
  form.versions={design:122}; // cannot set server-owned numbers
  return {revision,plantRevision:0,plantId:form.plantId,value:form};
 });
 const outcomes=await Promise.all([request(url,'PATCH',bodies[0]),request(url,'PATCH',bodies[1],'admin')]);
 assert.deepEqual(outcomes.map(r=>r.status),[200,200]);
 const last=outcomes.find(r=>r.data.revision===revision+2).data.value;
 assert.deepEqual(last.plantProofs.map(f=>f.routine.notes),['Messung 0','Messung 1']);
 assert.deepEqual(last.proofEdits,[1,1]);
 assert.ok(!last.plantProofs[0].versions);
 assert.equal((await request(url,'PATCH',bodies[0],'admin')).status,409);
 assert.equal((await request(url,'PATCH',{...bodies[0],revision:revision+2},'admin')).status,409);
});

test('Protocols require write access and a readable PDF, remain scoped to the order and protect it from deletion',async t=>{
 const {order,request}=await setup(t);
 const {id,value,revision}=(await order(undefined,'')).data;
 const path='/api/company/orders/'+id,plantId=value.plants[0].id,files=path+'/proof-files';
 const {pdf}=(await request(path+'/proofs/preview','POST',{kind:'routine',plantId,revision})).data;
 const body={plantId,name:'Prüfung.pdf',pdf};
 for(const [actor,status] of [['reader',403],['other',404]])assert.equal((await request(files,'POST',body,actor)).status,status);
 assert.equal((await request(files,'POST',{...body,pdf:'QUJD'})).status,400);
 assert.equal((await request(files,'POST',{...body,plantId:'wrong'})).status,404);
 assert.equal((await request(files,'POST',body)).status,200);
 const [entry]=(await request(files)).data;
 assert.equal(entry.kind,'protocol');assert.equal(entry.plantId,plantId);
 assert.equal((await request(files+'/'+entry.id,'GET',undefined,'reader')).data.pdf,pdf);
 assert.equal((await request('/api/company/recycle/orders','DELETE',{id,revision},'writer',{'Content-Length':Buffer.byteLength(JSON.stringify({id,revision}))})).status,409);
});

test('Company layouts preserve numbering and agreed terms, signatures are personal and opt-in',async t=>{
 const {request,order,allocate}=await setup(t);
 const settings='/api/company/document-settings';
 const {value,revision,layout}=(await request(settings,'GET',undefined,'admin')).data;
 Object.assign(layout,{accent:'#286048',font:'lato',payment:'30 Tage netto.',delivery:'Nach Vereinbarung.',orderSignature:true,offerSignature:true,stamp:true});
 const save=(layout,actor='admin')=>request(settings,'PUT',{value,revision,layout},actor);
 assert.equal((await save({...layout,logoSide:'wrong'})).status,400);
 assert.equal((await save(layout,'writer')).status,403);
 assert.equal((await save(layout)).status,200);
 assert.equal((await save(layout)).status,409);
 assert.equal((await request(settings,'GET',undefined,'other')).data.layout.payment,'');
 assert.match((await allocate('new','')).data.template.closing,/30 Tage netto/);
 const {data:o}=await order(undefined,'');
 assert.deepEqual(o.value.companyProfile.documentLayout,layout);
 assert.equal(o.value.closing,'');
 await request(signing+'/signature','PUT',{id:null,image:mark()});
 const endpoint='/api/company/document-mail/pdf';
 const data={id:o.id,mode:'detail',area:'orders',revision:o.revision};
 const {approval}=(await request(endpoint,'POST',{...data,approvalOnly:true})).data;
 assert.ok(approval.signature);
 assert.equal((await request(endpoint,'POST',{...data,sign:approval},'admin')).status,409);
 const signed=await request(endpoint,'POST',{...data,sign:approval});
 assert.equal(signed.status,200);
 assert.equal(Buffer.from(signed.data.pdf,'base64').subarray(0,4).toString(),'%PDF');
 await request(signing+'/signature','PUT',{id:approval.signature,image:mark('blue')});
 assert.equal((await request(endpoint,'POST',{...data,sign:approval})).status,409);
});

test('PDF and print output use saved report, employee approval and immutable company seal',async t=>{
 const {request,db}=await setup(t);
 const settings='/api/company/document-settings',path='/api/records/reports/q1',exportPath='/api/company/document-mail/report';
 const {value,revision,layout}=(await request(settings,'GET',undefined,'admin')).data;
 Object.assign(layout,{reportSignature:true,stamp:true});
 assert.equal((await request(settings,'PUT',{value,revision,layout},'admin')).status,200);
 const save=(value,revision=0)=>request(path,'PUT',{value,revision});
 await request(signing+'/signature','PUT',{id:null,image:mark()});
 await request(signing+'/stamp','PUT',{id:null,image:mark('blue')},'admin');
 const {approval}=(await request(exportPath,'POST',{approvalOnly:true})).data;
 assert.ok(approval.signature&&approval.stamp);
 const signed={...draft(),status:'signed',signature:signature()};
 assert.equal((await save({...signed,employeeApproval:{...approval,signature:'obsolete'}})).status,409);
 assert.equal((await save({...signed,employeeApproval:approval})).status,200);
 const source=(await request(path)).data.value;
 assert.equal(source.signature.employeeSigned,true);
 assert.equal(source.signature.recordedBy,'writer');
 assert.equal(source.employeeApproval,undefined);
 await request(signing+'/signature','PUT',{id:approval.signature,image:mark('red')});
 assert.equal(db.prepare('SELECT signature FROM report_seals').get().signature,approval.signature);
 const body={id:'q1',source};
 assert.equal((await request(exportPath,'POST',{...body,source:draft()})).status,409);
 assert.equal((await request(exportPath,'POST',body,'otherReporter')).status,404);
 const pdf=await request(exportPath,'POST',body);
 assert.equal(pdf.status,200);assert.match(pdf.data.filename,/^Regierapport .*\.pdf$/);
 assert.equal(Buffer.from(pdf.data.pdf,'base64').subarray(0,5).toString(),'%PDF-');
 const print=await request(exportPath,'POST',{...body,print:true});
 assert.match(print.data.pages[0],/^data:image\/jpeg;base64,/);
 assert.equal((await save({...source,status:'invoiced'},1)).status,200);
});

test('company storage follows a numbered offer into an order and restrictions survive the move',async t=>{
 const {request,order,db}=await setup(t);
 const {mkdtemp,rm,readdir,readFile,stat,writeFile}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {localDrive}=await import('../server/folder-agent.mjs');
 const {directoryTree,syncProject,projectFor}=await import('../server/project-folders.mjs');
 const {enqueueFiling}=await import('../server/filing-queue.mjs');
 const home=await mkdtemp(resolve(tmpdir(),'sb-folder-test-'));
 t.after(()=>rm(home,{force:true,recursive:true}));
 const base='/api/company/filing',call=(action,extra={},actor='admin')=>request(base,'POST',{action,...extra},actor);
 assert.equal((await call('settings',{},'writer')).status,403);
 const {template,version}=(await call('settings')).data;
 assert.equal((await call('save',{version,template:{...template,photos:'../Fotos'}})).status,400);
 // Existing installations with the original flat template retain their directories.
 delete template.dirs;
 Object.assign(template,{plant:'04 Anlagen/{typ} – {anlage}',offer:'01 Offerte',confirmation:'02 Auftragsbestätigung',
  customer:'03 Kundenunterlagen',plans:'03 Kundenunterlagen/Pläne',schema:'Schema',dispo:'Dispo',routine:'Stücknachweis',
  design:'Bauartnachweis',declaration:'Konformitätserklärung',protocol:'Prüfprotokolle',photos:'Bilder/Werkstatt',
  plantFiles:'Weitere Unterlagen',reports:'05 Regierapporte',delivery:'06 Lieferunterlagen',other:'07 Sonstiges'});
 const saved=(await call('save',{version,template})).data;
 assert.equal((await call('local',{version})).status,409);
 const {key}=(await call('local',{version:saved.version})).data;
 assert.ok(key);assert.equal((await call('settings')).data.key,undefined);
 assert.equal((await call('settings',{},'other')).data.provider,'');
 const config=db.prepare('SELECT * FROM filing').get();
 assert.notEqual(config.secret,key);
 const driver=await localDrive(home);
 const sync=async(area='offers',id='quote')=>{
  await syncProject(db,config,directoryTree(config,driver),area,id);
  return projectFor(db,config,area,id);
 };
 const original=JSON.parse(db.prepare("SELECT data FROM records WHERE area='offers'").get().data);
 const store=doc=>{
  const value=[doc],old=db.prepare("SELECT data FROM records WHERE area='offers'").get().data;
  db.prepare("UPDATE records SET data=? WHERE area='offers'").run(JSON.stringify(value));
  enqueueFiling(db,'a','offers','offers',old,value);
 };
 const empty={...offer(),id:'quote',number:'OF-0199',project:'Test'};
 store(empty);
 let plan=await sync();
 const first=resolve(home,plan.base,'01 Offerte','Offerte OF-0199.pdf');
 const bytes=await readFile(first);
 assert.equal(bytes.subarray(0,5).toString(),'%PDF-');
 store({...empty,customer:'Demo'});await sync();
 assert.notDeepEqual(await readFile(first),bytes);
 assert.equal(db.prepare('SELECT COUNT(*) AS n FROM filing_jobs').get().n,1);
 await writeFile(resolve(home,plan.base,'03 Kundenunterlagen','Kunde.txt'),'original');
 const uid=plan.link.remote_id;
 store(original[0]);await sync();
 const created=await order(undefined,'');
 assert.equal(created.status,201);
 const {id}=created.data;
 assert.ok(db.prepare("SELECT 1 FROM filing_jobs WHERE area='orders' AND ref=?").get(id));
 plan=await sync('orders',id);
 assert.equal(plan.link.remote_id,uid);
 assert.match(plan.base,/^Aufträge\//);
 assert.equal(await readFile(resolve(home,plan.base,'03 Kundenunterlagen','Kunde.txt'),'utf8'),'original');
 await assert.rejects(stat(first),e=>e.code==='ENOENT');
 assert.equal((await readdir(resolve(home,plan.base,'02 Auftragsbestätigung'))).length,1);
 assert.ok(plan.folders.some(f=>f.path.endsWith('Bilder/Werkstatt')));
 for(const folder of plan.folders.filter(f=>proofKinds.includes(f.kind)))assert.equal((await readdir(resolve(home,plan.base,folder.path))).length,1);
 const files=(action,actor,extra={})=>request(base+'/files','POST',{action,id,area:'orders',...extra},actor);
 assert.equal((await files('upload','reader')).status,403);
 assert.equal((await files('info','otherReporter')).data.active,false);
 assert.equal((await files('list','reader',{kind:'reports'})).status,403);
 assert.equal((await files('info','reader')).data.folders.some(f=>f.kind==='offer'),false);
 assert.equal((await files('list','writer',{kind:'photos',plant:'unknown'})).status,403);
 const info=await files('info','writer',{area:'offers',id:'quote'});
 assert.deepEqual(info.data.folders.map(f=>f.kind),['offer']);
 const report={...draft(),orderId:id,orderNumber:created.data.value.number};
 assert.equal((await request('/api/records/reports/rr','PUT',{value:report,revision:0})).status,200);
 const linked=await sync('reports','rr');
 assert.equal(linked.base,plan.base);
 assert.equal((await readdir(resolve(home,plan.base,template.reports))).length,1);
 const independent={...draft(),number:'R-2'};
 assert.equal((await request('/api/records/reports/no-link','PUT',{value:independent,revision:0})).status,200);
 const separate=await sync('reports','no-link');
 assert.match(separate.base,/^Regierapporte\//);
 assert.equal((await readdir(resolve(home,separate.base))).length,1);
 const last=(await call('settings')).data;
 assert.equal((await call('disconnect',{version:last.version})).status,200);
 assert.equal((await request('/api/filing-agent','POST',{},'agent',{Authorization:'Bearer '+key})).status,403);
 assert.ok((await stat(resolve(home,plan.base))).isDirectory());
});

async function withFolderService(request,version,callback,observe=()=>{}){
 const {mkdtemp,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {setTimeout:pause}=await import('node:timers/promises');
 const {localDrive}=await import('../server/folder-agent.mjs');
 const home=await mkdtemp(resolve(tmpdir(),'sb-worker-'));
 const drive=await localDrive(home);
 const route='/api/company/filing';
 const {data:cfg}=await request(route,'POST',{action:'local',version},'admin');
 assert.ok(cfg.key);
 const session=async()=>{
  let reply={};
  for(;;){
   const {data:job,status}=await request('/api/filing-agent','POST',reply,'agent',{Authorization:'Bearer '+cfg.key});
   if(!job.ticket||status===403)return;
   observe(job);
   reply={ticket:job.ticket,value:await drive(job)};
  }
 };
 const serving=session();
 try{
  const ready=async files=>{
   for(let i=0;i<80;i++){
    const {data:r}=await files('info');
    if(r.error)assert.fail(r.error);
    if(r.ready&&!r.pending)return resolve(home,r.path);
    await pause(150);
   }
   assert.fail('PDF not filed');
  };
  await callback({route,home,ready,cfg});
 }finally{
  const {data:latest}=await request(route,'POST',{action:'settings'},'admin');
  await request(route,'POST',{action:'disconnect',version:latest.version},'admin');
  await serving;
  await rm(home,{force:true,recursive:true});
 }
}

test('saved drafts trigger outbound folder service, preserving external uploads and isolating credentials',async t=>{
 const {request,db}=await setup(t);
 const {readdir,readFile}=await import('node:fs/promises');
 await withFolderService(request,0,async({route,ready})=>{
  const path='/api/records/reports/rr';
  const files=(action,extra={},user='reporter')=>request(route+'/files','POST',{area:'reports',id:'rr',action,kind:'reports',...extra},user);
  assert.equal((await request(path,'PUT',{value:draft(),revision:0})).status,200);
  const dir=await ready(files);
  const [pdf]=await readdir(dir);
  const before=await readFile(resolve(dir,pdf));
  assert.equal(before.subarray(0,5).toString(),'%PDF-');
  const document={name:'Service.txt',data:Buffer.from('Kundenunterlagen 1').toString('base64')};
  assert.equal((await files('upload',document)).status,200);
  assert.equal((await files('upload',document)).status,409);
  assert.equal((await files('download',{name:document.name})).data.data,document.data);
  assert.equal((await files('download',{name:document.name},'reader')).status,403);
  assert.equal((await files('download',{name:document.name},'otherReporter')).status,409);
  assert.equal((await files('list')).data.files.length,2);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM proof_files').get().n,0);
  assert.equal((await request(path,'PUT',{value:{...draft(),km:35},revision:1})).status,200);
  assert.equal(await ready(files),dir);
  assert.equal((await readdir(dir)).length,2);
  assert.notDeepEqual(await readFile(resolve(dir,pdf)),before);
 });
});

test('custom project folders mix categories without widening file access, including direct downloads',async t=>{
 const {request,order}=await setup(t);
 const {readdir,writeFile}=await import('node:fs/promises');
 const settings=body=>request('/api/company/filing','POST',body,'admin');
 const {template,version}=(await settings({action:'settings'})).data;
 Object.assign(template,{dirs:{project:['Ablage','Besprechungen'],plant:['Pläne']},reports:'Ablage',offer:'Ablage',confirmation:'Ablage',dispo:'Pläne',schema:'Pläne'});
 const saved=await settings({action:'save',version,template});
 assert.equal(saved.status,200);
 await withFolderService(request,saved.data.version,async({route,ready,cfg})=>{
  const created=await order(undefined,'');
  assert.equal(created.status,201);
  const {id,value}=created.data;
  const files=(action,extra={},user='writer')=>request(route+'/files','POST',{area:'orders',id,action,kind:'confirmation',...extra},user);
  const dir=await ready(files);
  const info=(await files('info')).data;
  const photos=info.folders.find(x=>x.kind==='photos'),plant=photos.plant;
  assert.deepEqual((await readdir(dir)).sort(),['Ablage','Besprechungen',photos.path].sort());
  assert.deepEqual(await readdir(resolve(dir,'Besprechungen')),[]);
  assert.equal((await readdir(resolve(dir,photos.path))).length,4);
  assert.deepEqual(await readdir(resolve(dir,photos.path,'Pläne')),[]);
  const data=Buffer.from('Dokument').toString('base64');
  const extra=info.folders.find(f=>f.path==='Besprechungen');
  assert.equal((await files('upload',{kind:extra.kind,name:'Notiz.txt',data})).status,200);
  const report={...draft(),orderId:id,orderNumber:value.number};
  assert.equal((await request('/api/records/reports/rr','PUT',{value:report,revision:0})).status,200);
  const rr=(action,extra={})=>files(action,{area:'reports',id:'rr',kind:'reports',...extra},'reporter');
  assert.equal(await ready(rr),dir);
  assert.equal((await rr('upload',{name:'Rapport.txt',data})).status,200);
  await writeFile(resolve(dir,'Ablage','extern.txt'),'unclassified');
  const all=(await files('list')).data.files;
  assert.equal(all.length,5);
  assert.deepEqual(all.filter(f=>f.generated).map(f=>f.kind).sort(),['confirmation','offer','reports']);
  const offer=all.find(f=>f.kind==='offer').name;
  const conf=all.find(f=>f.kind==='confirmation').name;
  assert.deepEqual((await files('list',{},'reader')).data.files.map(f=>f.name),[conf]);
  assert.deepEqual((await rr('list')).data.files.map(f=>f.kind),['reports','reports']);
  assert.deepEqual((await files('list',{area:'offers',kind:'offer',id:'quote'})).data.files.map(f=>f.name),[offer]);
  for(const name of [offer,'Rapport.txt','extern.txt']){
   assert.equal((await files('download',{name},'reader')).status,403);
  }
  assert.equal((await rr('download',{name:conf})).status,403);
  assert.equal((await rr('download',{name:'Rapport.txt'})).data.data,data);
  assert.equal((await files('download',{name:conf},'reader')).status,200);
  assert.equal((await files('upload',{name:'Rapport.txt',data})).status,409);
  const proofFiles=await files('list',{kind:'protocol',plant});
  assert.deepEqual(proofFiles.data.files.filter(f=>f.generated).map(f=>f.kind).sort(),[...proofKinds].sort());
  assert.equal((await files('upload',{kind:'protocol',plant,name:'Protokoll.txt',data})).status,400);
  const flat={...template,dirs:{...template.dirs,project:[]},reports:'',confirmation:'',offer:''};
  assert.equal((await settings({action:'save',version:cfg.version,template:flat})).status,200);
  assert.deepEqual((await files('info')).data.folders,info.folders);
  assert.equal((await files('download',{kind:extra.kind,name:'Notiz.txt'})).data.data,data);
 });
});

test('orders browse live external subfolders and verify the full selection again on every download',async t=>{
 const {request,order,add}=await setup(t);
 const {mkdir,rename,symlink,writeFile}=await import('node:fs/promises');
 await withFolderService(request,0,async({route,ready})=>{
  const {id}=(await order(undefined,'')).data;
  const files=(action,extra={},user='writer')=>request(route+'/files','POST',{area:'orders',id,action,...extra},user);
  const base=await ready(files);
  const browse=(trail=[],user)=>files('browse',{trail},user);
  const child=(folder,name)=>folder.folders.find(f=>f.name===name);
  const before=(await browse()).data;
  assert.equal(child(before,'Kundenpläne'),undefined);
  const outer=resolve(base,'Kundenpläne'),inner=resolve(outer,'Revision 02'),name='Anschlussplan.pdf';
  await mkdir(inner,{recursive:true});
  await writeFile(resolve(inner,name),'%PDF-Test');
  await symlink(resolve(base,'Büro'),resolve(outer,'Verknüpfung'));
  const root=(await browse([],'reader')).data;
  const first=child(root,'Kundenpläne');
  assert.deepEqual(Object.keys(first).sort(),['category','key','name']);
  assert.equal(first.category,'external');
  assert.ok(root.folders.some(f=>f.category==='plant'));
  assert.equal(child(root,'Büro').category,'template');
  const parent=(await browse([first.key])).data;
  assert.deepEqual(parent.folders.map(f=>f.name),['Revision 02']);
  const trail=[first.key,parent.folders[0].key];
  const last=(await browse(trail,'reader')).data;
  assert.deepEqual(last.crumbs.map(c=>c.name),['Kundenpläne','Revision 02']);
  assert.deepEqual(last.files.map(f=>f.name),[name]);
  assert.deepEqual(last.folders,[]);
  const data=Buffer.from('%PDF-Test').toString('base64');
  assert.equal((await files('download',{trail,name},'reader')).data.data,data);
  assert.equal((await files('upload',{trail,kind:'other',name,data})).status,403);
  assert.equal((await browse(['..'])).status,400);
  assert.equal((await browse(Array(65).fill(first.key))).status,400);
  assert.equal((await browse(trail.slice(1))).status,404);
  assert.equal((await browse(trail,'reporter')).status,403);
  assert.notEqual((await browse(trail,'otherReporter')).status,200);
  assert.equal((await files('browse',{area:'offers',id:'quote',trail})).status,403);
  const second=(await order(add({...fixture('next'),number:'AN-00002'}),'')).data.id;
  const other=await ready(action=>files(action,{id:second}));
  assert.equal((await files('browse',{id:second,trail})).status,404);
  await rename(other,resolve(outer,'Anderer Auftrag'));
  assert.deepEqual((await browse([first.key])).data.folders.map(f=>f.name),['Revision 02']);
  await rename(inner,resolve(outer,'Freigabe'));
  await mkdir(inner);
  await writeFile(resolve(inner,name),'%PDF-Ersatz');
  assert.equal((await browse(trail)).status,404);
  assert.equal((await files('download',{trail,name})).status,404);
  assert.notEqual(child((await browse([first.key])).data,'Revision 02').key,trail[1]);
 });
});

test('order browsing respects shared document permissions, even with a known folder selection',async t=>{
 const {request,order}=await setup(t);
 const {mkdir,writeFile,rename}=await import('node:fs/promises');
 await withFolderService(request,0,async({route,ready})=>{
  const {id}=(await order(undefined,'')).data;
  const files=(action,extra={},user='writer')=>request(route+'/files','POST',{area:'orders',id,action,...extra},user);
  const base=await ready(files),name='Preise.txt';
  await mkdir(resolve(base,'Büro','Kalkulation'));
  await writeFile(resolve(base,'Büro','Kalkulation',name),'Offerte');
  const browse=(trail=[],user)=>files('browse',{trail},user);
  const root=(await browse()).data;
  const office=root.folders.find(f=>f.name==='Büro').key;
  const reports=root.folders.find(f=>f.name==='Rapporte').key;
  const full=(await browse([office])).data;
  const trail=[office,full.folders.find(f=>f.name==='Kalkulation').key];
  assert.equal((await files('download',{trail,name})).status,200);
  assert.equal((await browse([],'reader')).data.folders.some(f=>f.name==='Rapporte'),false);
  assert.equal((await browse([reports],'reader')).status,404);
  const restricted=(await browse([office],'reader')).data;
  assert.deepEqual(restricted.folders,[]);
  assert.deepEqual(restricted.files.map(f=>f.kind),['confirmation']);
  const quote=full.files.find(f=>f.kind==='offer');
  assert.equal((await files('download',{trail:[office],name:quote.name},'reader')).status,403);
  assert.equal((await browse(trail,'reader')).status,404);
  assert.equal((await files('download',{trail,name},'reader')).status,404);
  await mkdir(resolve(base,'Nachträge'));
  await rename(resolve(base,'Büro',quote.name),resolve(base,'Nachträge',quote.name));
  const moved=[(await browse()).data.folders.find(f=>f.name==='Nachträge').key];
  assert.equal((await files('download',{trail:moved,name:quote.name})).status,200);
  assert.deepEqual((await browse(moved,'reader')).data.files,[]);
  assert.equal((await files('download',{trail:moved,name:quote.name},'reader')).status,403);
 });
});

test('CAD order assignments file each distribution in its own plant, survive edits and respect company and area rights',async t=>{
 const {request,db,order,add}=await setup(t);
 const {readFile,readdir}=await import('node:fs/promises');
 const {demo,project,validateProject}=await import('../cad/model.mjs');
 const {addDistribution}=await import('../cad/distributions.mjs');
 const permissions=(id,rights)=>db.prepare('UPDATE users SET permissions=? WHERE id=?').run(JSON.stringify(rights),id);
 permissions('member',{orders:'read',cad:'write'});
 permissions('book',{cad:'write'});
 permissions('otherReporter',{orders:'read',cad:'write'});
 const offer=fixture('cad-multi');offer.number='AN-00004';
 offer.plants[0].name='Hauptverteilung';
 offer.plants.push({...structuredClone(offer.plants[0]),id:'plant-two',name:'Werkstatt'});
 const created=await order(add(offer),'');
 assert.equal(created.status,201);
 const {id,value}=created.data,[hv,uv]=value.plants;
 const choices=actor=>request('/api/company/orders/cad-choices','GET',undefined,actor);
 for(const user of ['reader','book'])assert.equal((await choices(user)).status,403);
 assert.deepEqual((await choices('otherReporter')).data,[]);
 const [choice]=(await choices('member')).data;
 assert.equal(choice.id,id);
 assert.equal(choice.customer,value.customer);
 assert.deepEqual(choice.plants.map(p=>p.id),[hv.id,uv.id]);
 assert.deepEqual(Object.keys(choice.plants[0]).sort(),['id','name','typeNumber']);
 assert.equal(choice.total,undefined);
 const base=demo();
 base.distribution={id:'hv',name:'HV'};
 const drawing=addDistribution(base,[],'UV',project('Werkstatt'));
 const path='/api/records/cad/'+drawing.id;
 const save=(value,revision=0,user='member')=>request(path,'PUT',{value,revision},user);
 const links=async()=> (await request('/api/company/orders/'+id+'/links')).data.cad;
 const queued=()=>db.prepare("SELECT * FROM filing_jobs WHERE area='cad' AND ref=?").get(drawing.id);
 const settings=body=>request('/api/company/filing','POST',body,'admin');
 const {template,version}=(await settings({action:'settings'})).data;
 Object.assign(template,{schema:'Elektroschema',dispo:'Aufbau'});
 template.dirs.plant=['Elektroschema','Aufbau'];
 const saved=await settings({action:'save',version,template});
 assert.equal(saved.status,200);
 await withFolderService(request,saved.data.version,async({route,ready})=>{
  const files=(action,extra={},user='member')=>request(route+'/files','POST',{area:'cad',id:drawing.id,action,kind:'schema',plant:hv.id,...extra},user);
  // Existing free text can find an old drawing, but can never cause a write to the drive.
  assert.equal((await save({...drawing,order:value.number})).status,200);
  assert.equal((await links())[0].id,drawing.id);
  assert.equal(queued(),undefined);
  const plantIds={hv:hv.id,[drawing.distribution.id]:uv.id};
  Object.assign(drawing,{order:'incorrect',orderId:id,plantIds});
  assert.equal(validateProject(drawing).orderId,undefined); // imported JSON cannot assign a destination
  assert.equal((await save(drawing,1,'book')).status,403);
  assert.equal((await save(drawing,0,'otherReporter')).status,409);
  for(const map of [{hv:hv.id},{...plantIds,hv:'unknown'},{...plantIds,extra:hv.id}]){
   assert.equal((await save({...drawing,plantIds:map},1)).status,400);
  }
  assert.equal((await save(drawing,1)).status,200);
  assert.equal((await request(path)).data.value.order,value.number);
  assert.equal((await links())[0].id,drawing.id);
  assert.ok(queued().scheduled);
  assert.equal((await files('info',{},'book')).status,403);
  const dir=await ready(files);
  assert.equal((await files('list',{kind:'photos'})).status,403);
  assert.equal((await files('upload')).status,403);
  const {folders}=(await files('info')).data;
  assert.equal(folders.length,4);
  for(const f of folders){
   assert.equal(f.write,false);
   assert.ok(f.path.includes(f.plant===hv.id?hv.name:uv.name));
   assert.ok(f.path.endsWith(f.kind==='schema'?'/Elektroschema':'/Aufbau'));
   const list=await readdir(resolve(dir,f.path));
   assert.equal(list.length,1);
   assert.ok(list[0].startsWith(f.kind==='schema'?'Schema ':'Dispo '));
   const pdf=await readFile(resolve(dir,f.path,list[0]));
   assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
   const result=await files('list',{kind:f.kind,plant:f.plant});
   assert.equal(result.data.files[0].generated,true);
  }
  const [file]=(await files('list')).data.files;
  const before=(await files('download',{name:file.name})).data.data;
  drawing.author='CAD Test';
  assert.equal((await save(drawing,2)).status,200);
  assert.equal((await save(drawing,2)).status,409);
  assert.equal(await ready(files),dir);
  assert.deepEqual((await files('list')).data.files.map(x=>x.name),[file.name]);
  assert.notEqual((await files('download',{name:file.name})).data.data,before);
  const recycle='/api/company/recycle/orders',deletion={id,revision:created.data.revision};
  const headers={'Content-Length':Buffer.byteLength(JSON.stringify(deletion))};
  assert.equal((await request(recycle,'DELETE',deletion,'writer',headers)).status,200);
  assert.equal(queued(),undefined);
  assert.equal((await save({...drawing,author:'New author'},3)).status,200);
  assert.equal(queued(),undefined);
  const [{token}]=(await request(recycle)).data;
  assert.equal((await request(recycle,'POST',{token})).status,200);
  assert.ok(queued().scheduled);
  assert.equal((await save({...drawing,orderId:'',order:value.number},4)).status,200);
  assert.deepEqual(await links(),[]);
  assert.equal(queued(),undefined);
  assert.equal((await files('info')).status,404);
 });
});

test('CAD filing skips absent drawing types and keeps a distinct name per distribution in a shared plant',async()=>{
 const {fileDrawings}=await import('../server/cad-pdf.mjs');
 const {project,addStandardPages}=await import('../cad/model.mjs');
 const {addDistribution,unpackProject,switchDistribution}=await import('../cad/distributions.mjs');
 const doc=addStandardPages(project('Import'));
 doc.distribution={id:'first',name:'Werkstatt'};
 // A disposition created from a PDF has standard sheets but no native schematic.
 doc.pages=doc.pages.filter(p=>p.type!=='schema'||p.standardType);
 const second=project('Büro');
 second.pages=second.pages.filter(p=>p.type!=='dispo');
 const drawing=addDistribution(doc,[],'Büro',second);
 const plant={id:'hv'},order={number:'AU-123',plants:[plant]};
 drawing.plantIds={first:plant.id,[second.id]:plant.id};
 const collect=async d=>{
  const saved=[];
  await fileDrawings(d,order,{},(kind,p,name,content)=>saved.push([kind,p.id,name,digest(JSON.stringify(content))]),()=>{});
  return saved.sort();
 };
 const entries=await collect(drawing);
 assert.deepEqual(entries.map(([kind,id])=>[kind,id]),[['dispo','hv'],['schema','hv']]);
 const {doc:active,others}=unpackProject(drawing);
 const switched=switchDistribution(active,others,'first');
 assert.deepEqual(await collect(switched),entries);
 switched.distribution.name='West';
 assert.deepEqual((await collect(switched)).map(e=>e[2]),entries.map(e=>e[2]));
 switched.pages.push(...project().pages.filter(p=>p.type==='schema'));
 const all=await collect(switched);
 assert.equal(all.length,3);
 assert.equal(new Set(all.map(e=>e[2])).size,3);
});

function syncClient(request,route,version){
 const call=(action,review,actor='admin')=>request(route,'POST',{action,version,review},actor);
 const run=async(action='syncCheck',review)=>{
  let response=await call(action,review);
  assert.equal(response.status,200,JSON.stringify(response.data));
  for(let i=0;i<500&&['checking','syncing'].includes(response.data.phase);i++){
   await new Promise(r=>setTimeout(r,20));
   response=await call('syncStatus');
  }
  assert.equal(response.data.phase,review?'finished':'checked',JSON.stringify(response.data));
  return response.data;
 };
 return {call,run};
}

test('storage review and backfill use real project links, templates and generated documents',async t=>{
 const {request,db,order,add,configure}=await setup(t);
 const {readFile,readdir,unlink,writeFile}=await import('node:fs/promises');
 const {demo}=await import('../cad/model.mjs');
 db.prepare("UPDATE users SET permissions=? WHERE id='admin'").run(JSON.stringify({offers:'write',reports:'write',cad:'write'}));
 assert.equal((await configure({plant:{enabled:true,prefix:'T-',digits:4,next:1}})).status,200);
 const {id,value}=(await order(undefined,'')).data;
 add({...fixture('second'),number:'AN-00002',project:'Büro'});
 add({...fixture('draft'),number:''});
 const insert=(area,id,data,company='a')=>db.prepare('INSERT INTO records VALUES (?,?,?,?,1,?,?)')
  .run(company,area,id,JSON.stringify(data),'admin',new Date().toISOString());
 insert('reports','rr',{...draft(),orderId:id,orderNumber:value.number});
 insert('reports','private',{...draft(),number:'Fremd'},'b');
 const cad=demo();
 cad.distribution={id:'hv',name:'HV'};
 insert('cad',cad.id,{...cad,orderId:id,plantIds:{hv:value.plants[0].id}});
 insert('cad','old',{...cad,id:'old',order:value.number});
 await withFolderService(request,0,async({home,route,cfg})=>{
  const {call,run}=syncClient(request,route,cfg.version);
  assert.equal((await call('syncCheck',undefined,'writer')).status,403);
  assert.equal((await call('syncStart','invalid')).status,409);
  const preview=await run();
  assert.deepEqual(preview.items.map(r=>r.area),['orders','offers','offers','reports','cad']);
  assert.equal(preview.unlinked,1);
  assert.ok(preview.items.every(r=>r.state==='missing'),JSON.stringify(preview));
  const [orderItem,offerItem,second,report,drawing]=preview.items;
  for(const item of [offerItem,report,drawing])assert.equal(item.path,orderItem.path);
  assert.ok(second.path.startsWith('Offerten/'));
  assert.deepEqual(await readdir(home),[]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM filing_links').get().n,0);
  assert.equal((await call('syncStart',preview.review+'!')).status,409);
  const complete=await run('syncStart',preview.review);
  assert.ok(complete.last&&complete.items.every(r=>r.state==='ready'),JSON.stringify(complete));
  assert.equal((await call('syncStart',preview.review)).status,409);
  const base=resolve(home,orderItem.path);
  assert.equal((await readdir(resolve(base,'Büro'))).length,2);
  assert.equal((await readdir(resolve(base,'Rapporte'))).length,1);
  const plant=(await readdir(base)).find(name=>name.startsWith(value.plants[0].typeNumber));
  assert.ok((await readdir(resolve(base,plant))).some(file=>file.startsWith('Schema ')));
  const folder=resolve(home,second.path,'Büro'),pdf=resolve(folder,'Offerte AN-00002.pdf');
  const manual=resolve(folder,'Kundenplan.pdf');
  await writeFile(manual,'original');
  assert.equal((await run()).review,undefined);
  await unlink(pdf);
  const gap=await run();
  assert.equal(gap.items.filter(r=>r.state==='missing').length,1);
  assert.equal(gap.items[2].pdfs,1);
  const repaired=await run('syncStart',gap.review);
  assert.ok(repaired.items.every(r=>r.state==='ready'));
  assert.equal((await readFile(pdf)).subarray(0,5).toString(),'%PDF-');
  assert.equal(await readFile(manual,'utf8'),'original');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM filing_jobs').get().n,0);
 });
});

test('backfill rejects stale previews and skips occupied or moved destinations, including late collisions',async t=>{
 const {request,db,add}=await setup(t);
 const {mkdir,readdir,rename,writeFile,readFile,unlink}=await import('node:fs/promises');
 db.prepare("UPDATE users SET permissions=? WHERE id='admin'").run(JSON.stringify({offers:'write'}));
 add({...fixture('second'),number:'AN-00002',project:'Küche'});
 await withFolderService(request,0,async({home,route,cfg})=>{
  const {call,run}=syncClient(request,route,cfg.version);
  const old=await run();
  db.prepare("UPDATE records SET revision=revision+1 WHERE area='offers'").run();
  assert.equal((await call('syncStart',old.review)).status,409);
  assert.deepEqual(await readdir(home),[]);
  const foreign=resolve(home,old.items[0].path);
  await mkdir(foreign,{recursive:true});
  const preview=await run();
  assert.deepEqual(preview.items.map(r=>r.state),['conflict','missing']);
  const applied=await run('syncStart',preview.review);
  assert.equal(applied.last,null);
  assert.deepEqual(applied.items.map(r=>r.state),['conflict','ready']);
  assert.deepEqual(await readdir(foreign),[]);
  const owned=resolve(home,preview.items[1].path);
  const pdf=resolve(owned,'Büro','Offerte AN-00002.pdf');
  await rename(pdf,pdf+'.bak');
  const gap=await run();
  await writeFile(pdf,'extern');
  const collision=await run('syncStart',gap.review);
  assert.deepEqual(collision.items.map(r=>r.state),['conflict','conflict']);
  assert.equal(await readFile(pdf,'utf8'),'extern');
  await unlink(pdf);
  const changed=await run();
  await rename(owned,owned+' verschoben');
  assert.equal((await run('syncStart',changed.review)).items[1].state,'conflict');
  assert.ok(!(await readdir(resolve(owned,'..'))).includes(owned.split('/').at(-1)));
  const saved=await request(route,'POST',{action:'save',version:cfg.version,template:cfg.template},'admin');
  assert.equal(saved.status,200);
  assert.equal((await call('syncStart',changed.review)).status,409);
 });
});

test('storage review is bound to the login and stops before writing when the session ends',async t=>{
 const {request,db,loginAgain}=await setup(t);
 const {readdir}=await import('node:fs/promises');
 db.prepare("UPDATE users SET permissions=? WHERE id='admin'").run(JSON.stringify({offers:'write'}));
 let expire=false;
 const operations=[];
 await withFolderService(request,0,async({home,route,cfg})=>{
  const {call,run}=syncClient(request,route,cfg.version);
  const first=await run();
  assert.ok(!first.areas.includes('cad'));
  loginAgain('admin');
  assert.equal((await call('syncStatus')).data.phase,'idle');
  assert.equal((await call('syncStart',first.review)).status,409);
  const preview=await run();
  expire=true;
  assert.equal((await call('syncStart',preview.review)).status,200);
  for(let i=0;i<100;i++){
   await new Promise(r=>setTimeout(r,10));
   if(!expire&&(await call('syncStatus')).data.phase==='idle')break;
  }
  assert.equal(expire,false);
  assert.equal((await call('syncStatus')).data.phase,'idle');
  assert.ok(operations.every(op=>op==='list'));
  assert.deepEqual(await readdir(home),[]);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM filing_sync').get().n,0);
 },job=>{
  operations.push(job.op);
  if(!expire)return;
  expire=false;
  db.prepare("DELETE FROM sessions WHERE user_id='admin'").run();
  loginAgain('admin');
 });
});

test('delivery notes reserve a number and a set of plants atomically, preserve signatures and forbid overwriting them',async t=>{
 const {order,request,add,configure}=await setup(t);
 const {deliveryProgress}=await import('../platform/delivery-model.mjs');
 assert.equal((await configure({delivery:{prefix:'LS.',next:37,digits:4},plant:{enabled:true}})).status,200);
 const quote=fixture('two');
 quote.plants.push({...structuredClone(quote.plants[0]),name:'UV Garage'});
 const {id,value,revision}=(await order(add(quote),'')).data;
 const path='/api/company/orders/'+id,base=path+'/deliveries',[a,b]=value.plants;
 const data={plantIds:[a.id],revision,date:'2027-01-05',notes:'Erdgeschoss',location:'Werkstrasse 3'};
 assert.equal((await request(base,'POST',data)).status,409);
 const update=await request(path,'PATCH',{revision,value:{status:'progress',reference:'ABC',internalNotes:'Intern'}});
 data.revision=update.data.revision;
 assert.equal((await request(base,'POST',data,'reader')).status,403);
 for(const patch of [{plantIds:[]},{plantIds:[a.id,a.id]},{plantIds:['other']},{date:'2027-02-31'}])
  assert.equal((await request(base,'POST',{...data,...patch})).status,400);
 const [first,conflict]=(await Promise.all([request(base,'POST',data),request(base,'POST',data)])).sort((a,b)=>a.status-b.status);
 assert.equal(first.status,201);assert.equal(conflict.status,409);
 const {note}=first.data;
 assert.equal(note.number,'LS.0037');
 assert.deepEqual(note.plants,[{id:a.id,name:a.name,typeNumber:a.typeNumber}]);
 assert.equal(note.internalNotes,undefined);
 const get=async()=>(await request('/api/company/orders')).data.find(x=>x.id===id);
 assert.equal(deliveryProgress((await get()).value).status,'partial');
 assert.equal((await request(base,'POST',{...data,revision:first.data.revision})).status,409);
 const second=await request(base,'POST',{...data,revision:first.data.revision,plantIds:[b.id]});
 assert.equal(second.data.note.number,'LS.0038');
 const row=await get();
 assert.equal(deliveryProgress(row.value).status,'full');
 assert.equal(row.value.status,'progress');
 assert.equal(deliveryProgress(row.value).unsigned,2);
 const url=base+'/'+note.id;
 assert.equal((await request(url,'GET',undefined,'otherReporter')).status,404);
 assert.equal((await request(url+'/sign','POST',{revision:row.revision,signature:signature()},'reader')).status,403);
 assert.equal((await request(url+'/sign','POST',{revision:row.revision,signature:{...signature(),paths:[]}})).status,400);
 const signed=(await request(url+'/sign','POST',{revision:row.revision,signature:signature()})).data;
 assert.equal(signed.note.signature.recordedBy,'writer');
 assert.notEqual(signed.note.signature.signedAt,'1900-01-01');
 assert.equal((await request(url+'/sign','POST',{revision:signed.revision,signature:signature()})).status,409);
 const final=await request(path,'PATCH',{revision:signed.revision,value:{status:'completed',deliveryNotes:[]}});
 assert.deepEqual(final.data.value.deliveryNotes[0],signed.note);
 assert.equal(deliveryProgress(final.data.value).unsigned,1);
 const deletion={id,revision:final.data.revision};
 assert.equal((await request('/api/company/recycle/orders','DELETE',deletion,'writer',{'Content-Length':Buffer.byteLength(JSON.stringify(deletion))})).status,409);
 const cancelled=await request(path,'PATCH',{revision:final.data.revision,value:{status:'cancelled'}});
 assert.equal(cancelled.status,200);
 const pending=base+'/'+second.data.note.id;
 assert.equal((await request(pending)).data.canSign,false);
 assert.equal((await request(pending+'/sign','POST',{revision:cancelled.data.revision,signature:signature()})).status,409);
 assert.equal((await request(base,'POST',{...data,revision:cancelled.data.revision})).status,409);
});

test('delivery notes are linked only to matching jobs, and a personal planning account can sign its own delivery without order access',async t=>{
 const {order,request,db,add}=await setup(t);
 const quote=fixture('split');
 quote.plants.push({...structuredClone(quote.plants[0]),name:'UV Garage'});
 const {id,value,revision}=(await order(add(quote),'')).data;
 const path='/api/company/orders/'+id,base=path+'/deliveries',[a,b]=value.plants;
 const date='2027-01-05';
 const saved=await request(path,'PATCH',{revision,value:{status:'progress',deliveryDate:date}});
 db.prepare('UPDATE users SET permissions=? WHERE id=?').run(JSON.stringify({planning:'own'}),'reporter');
 const insert=(area,id,value)=>db.prepare("INSERT INTO records VALUES ('a',?,?,?,1,'admin','2026-12-28')").run(area,id,JSON.stringify({id,...value}));
 insert('planningStaff','worker',{userId:'reporter',active:true,name:'Montage'});
 const event={orderId:id,kind:'delivery',start:date,end:date,staffIds:['worker'],title:'',notes:'',location:'',from:'',to:''};
 insert('planningEvents','assigned',{...event,plantId:a.id});
 insert('planningEvents','another',{...event,plantId:b.id});
 insert('planningEvents','unassigned',{...event,staffIds:[]});
 insert('planningEvents','work',{...event,kind:'work'});
 insert('planningEvents','order-'+id,{...event,linked:true});
 const visit=()=>request('/api/company/planning','GET',undefined,'reporter');
 const first=await request(base,'POST',{revision:saved.data.revision,date,plantIds:[a.id]});
 assert.equal(first.status,201);
 const {note}=first.data,url=base+'/'+note.id;
 const state=await visit();
 assert.equal(state.status,200);
 assert.deepEqual(state.data.orders,[]);
 const entry=name=>state.data.events.find(e=>e.id===name);
 const summary=[{id:note.id,number:note.number,date,signed:false}];
 assert.deepEqual(entry('assigned').deliveryNotes,summary);
 assert.deepEqual(entry('order-'+id).deliveryNotes,summary);
 assert.equal(entry('another').deliveryNotes,undefined);
 assert.equal(entry('work').deliveryNotes,undefined);
 for(const suffix of ['','?event=work','?event=unassigned','?event=another','?event=assigned-other']){
  assert.ok([403,404].includes((await request(url+suffix,'GET',undefined,'reporter')).status));
  assert.ok([403,404].includes((await request(url+'/sign'+suffix,'POST',{revision:first.data.revision,signature:signature()},'reporter')).status));
 }
 const assigned=await request(url+'?event=assigned','GET',undefined,'reporter');
 assert.equal(assigned.data.canSign,true);
 assert.equal(assigned.data.note.plants[0].parts,undefined);
 const pdf=await request(url+'/pdf?event=assigned','GET',undefined,'reporter');
 assert.equal(Buffer.from(pdf.data.pdf,'base64').subarray(0,5).toString(),'%PDF-');
 assert.equal((await request(url+'/pdf?event=another','GET',undefined,'reporter')).status,404);
 assert.equal((await request(url+'/pdf','GET',undefined,'reporter')).status,403);
 const signed=await request(url+'/sign?event=assigned','POST',{revision:first.data.revision,signature:signature()},'reporter');
 assert.equal(signed.data.note.signature.recordedBy,'reporter');
 const current=(await visit()).data.events.find(e=>e.id==='assigned').deliveryNotes[0];
 assert.deepEqual(current,{...summary[0],signed:true});
 db.prepare("DELETE FROM records WHERE area='planningStaff'").run();
 assert.equal((await request(url+'?event=assigned','GET',undefined,'reporter')).status,403);
});

test('delivery notes replace the same PDF in the configured delivery folder after signing',async t=>{
 const {order,request}=await setup(t);
 const {readdir,readFile}=await import('node:fs/promises');
 const settings=body=>request('/api/company/filing','POST',body,'admin');
 const {template,version}=(await settings({action:'settings'})).data;
 template.delivery=template.reports;
 const saved=await settings({action:'save',version,template});
 await withFolderService(request,saved.data.version,async({route,ready,home})=>{
  const {id,revision}=(await order(undefined,'')).data;
  const path='/api/company/orders/'+id;
  const {data:row}=await request(path,'PATCH',{revision,value:{status:'progress'}});
  const {data:r}=await request(path+'/deliveries','POST',{revision:row.revision,date:'2027-01-05',plantIds:[row.value.plants[0].id]});
  const files=action=>request(route+'/files','POST',{area:'orders',id,action,kind:'delivery'});
  const dir=resolve(await ready(files),template.delivery);
  const names=await readdir(dir);
  assert.equal(names.length,1);assert.match(names[0],/^Lieferschein LS-00001.*\.pdf$/);
  const file=resolve(dir,names[0]),before=await readFile(file);
  assert.equal(before.subarray(0,5).toString(),'%PDF-');
  assert.equal((await request(path+'/deliveries/'+r.note.id+'/sign','POST',{revision:r.revision,signature:signature()})).status,200);
  await ready(files);
  assert.deepEqual(await readdir(dir),names);
  assert.notDeepEqual(await readFile(file),before);
  assert.ok(!(await readdir(home)).includes('Lieferscheine'));
 });
});

test('orders startup can load the same authorised modules with an independent URL after a cached failure',async t=>{
 const {request}=await setup(t);
 const page=await request('/auftraege.html','GET',undefined,'dev');
 assert.equal(page.status,200);assert.match(page.data,/platform\/documents\.mjs/);
 for(const file of ['platform/documents.mjs','offerten/core.mjs','ui/locale-text.mjs','platform/change-notice.css']){
  const get=prefix=>request(prefix+file,'GET',undefined,'dev');
  const retry=await get('/order-modules/');
  assert.equal(retry.status,200);
  assert.equal(retry.data,(await get('/')).data);
 }
 assert.equal((await request('/order-modules/offerten/core.mjs','GET',undefined,'visitor')).status,302);
 assert.equal((await request('/order-modules/server/db.mjs')).status,404);
});

const parcel=()=>({
 date:'2027-01-12',reference:'Paket 4711',format:'dl',requiresSignature:false,notes:'Nur für den Empfänger',
 recipient:{customer:'Linde AG',contact:'Alex Roth',street:'Lindenweg 17',extra:'Tor 2',postcode:'8003',city:'Zürich',country:'Schweiz'},
 items:[{description:'Endhalter',quantity:17,unit:'Stk.'},{description:'Kabelkanal',quantity:4.25,unit:'m'}]
});

test('standalone slips share a dedicated folder and signing updates only the matching PDF',async t=>{
 const {request,db}=await setup(t);
 const {readFile,readdir}=await import('node:fs/promises');
 const {setTimeout:pause}=await import('node:timers/promises');
 const path='/api/company/deliveries';
 await withFolderService(request,0,async({home,route,cfg})=>{
  const folder=resolve(home,'Lieferscheine');
  const first=await request(path,'POST',parcel());
  const second=await request(path,'POST',{...parcel(),format:'none',requiresSignature:true});
  assert.equal(first.status,201);assert.equal(second.status,201);
  const {note,revision}=second.data;
  async function waitForPdfs(n){
   const jobs=db.prepare("SELECT scheduled,error FROM filing_jobs WHERE company_id='a' AND area='deliveries'");
   assert.equal(jobs.all().length,n);
   for(let i=0;i<100;i++){
    const all=jobs.all();
    for(const row of all)assert.ifError(row.error);
    if(all.length===n&&all.every(r=>r.scheduled===null))return;
    await pause(100);
   }
   assert.fail('PDF transfer timed out');
  }
  await waitForPdfs(2);
  assert.deepEqual(await readdir(home),['Lieferscheine']);
  const files=(await readdir(folder)).sort();
  assert.equal(files.length,2);
  assert.match(files[0],/^Lieferschein LS-00001 .*\.pdf$/);
  assert.match(files[1],/^Lieferschein LS-00002 .*\.pdf$/);
  const read=i=>readFile(resolve(folder,files[i]));
  const original=await read(0),unsigned=await read(1);
  assert.equal(original.subarray(0,5).toString(),'%PDF-');
  assert.equal((await request(path+'/'+note.id+'/sign','POST',{revision,signature:signature()})).status,200);
  await waitForPdfs(2);
  assert.deepEqual((await readdir(folder)).sort(),files);
  assert.deepEqual(await read(0),original);
  assert.notDeepEqual(await read(1),unsigned);
  const state=await syncClient(request,route,cfg.version).run();
  assert.deepEqual(state.items.map(r=>[r.area,r.path,r.state]),Array(2).fill(['deliveries','Lieferscheine','ready']));
  assert.equal((await request(route+'/files','POST',{area:'deliveries',id:note.id,action:'list'})).status,403);
 });
});

test('signing a standalone slip leaves a same-size external edit intact',async t=>{
 const {request,db}=await setup(t);
 const {readFile,readdir,writeFile}=await import('node:fs/promises');
 const {setTimeout:pause}=await import('node:timers/promises');
 const path='/api/company/deliveries';
 const {note,revision}=(await request(path,'POST',{...parcel(),requiresSignature:true})).data;
 await withFolderService(request,0,async({home,route,cfg})=>{
  const {run}=syncClient(request,route,cfg.version);
  const preview=await run();
  assert.equal((await run('syncStart',preview.review)).items[0].state,'ready');
  const folder=resolve(home,'Lieferscheine');
  const target=resolve(folder,(await readdir(folder))[0]);
  const external=await readFile(target);
  external.fill(42);
  await writeFile(target,external);
  assert.equal((await request(path+'/'+note.id+'/sign','POST',{revision,signature:signature()})).status,200);
  const job=db.prepare("SELECT error FROM filing_jobs WHERE company_id='a' AND area='deliveries' AND ref=?");
  for(let i=0;i<100&&!job.get(note.id)?.error;i++)await pause(100);
  assert.match(job.get(note.id).error,/bereits vorhanden/);
  assert.deepEqual(await readFile(target),external);
 });
});

test('backfill includes existing standalone notes, isolates companies and protects files added by hand',async t=>{
 const {request,db}=await setup(t);
 const {readFile,readdir,writeFile,unlink}=await import('node:fs/promises');
 const path='/api/company/deliveries';
 const a=await request(path,'POST',parcel());
 const b=await request(path,'POST',{...parcel(),recipient:{...parcel().recipient,customer:'',contact:'Ella Frei'}});
 assert.equal(a.status,201);assert.equal(b.status,201);
 assert.equal((await request(path,'POST',parcel(),'other')).status,201);
 assert.equal(db.prepare("SELECT COUNT(*) AS n FROM filing_jobs WHERE area='deliveries'").get().n,0);
 await withFolderService(request,0,async({home,route,cfg})=>{
  const {run}=syncClient(request,route,cfg.version);
  const preview=await run();
  assert.deepEqual(preview.items.map(r=>r.title).sort(),['Ella Frei','Linde AG']);
  assert.ok(preview.items.every(r=>r.path==='Lieferscheine'&&r.pdfs===1&&r.folderMissing));
  assert.deepEqual(await readdir(home),[]);
  const result=await run('syncStart',preview.review);
  assert.ok(result.items.every(r=>r.state==='ready'),JSON.stringify(result));
  const folder=resolve(home,'Lieferscheine'),files=await readdir(folder);
  assert.equal(files.length,2);
  assert.equal((await run()).review,undefined);
  const target=resolve(folder,files[0]);
  await unlink(target);
  const gap=await run();
  assert.equal(gap.items.filter(r=>r.state==='missing').length,1);
  await writeFile(target,'Fremde Datei');
  const conflict=await run('syncStart',gap.review);
  assert.equal(conflict.items.filter(r=>r.state==='conflict').length,1);
  assert.equal(await readFile(target,'utf8'),'Fremde Datei');
  await unlink(target);
  const next=await run();
  assert.ok((await run('syncStart',next.review)).items.every(r=>r.state==='ready'));
  assert.equal((await readFile(target)).subarray(0,5).toString(),'%PDF-');
 });
});

test('delivery register unifies both sources with a single number range and independent, tenant-scoped snapshots',async t=>{
 const {request,order,db}=await setup(t);
 const path='/api/company/deliveries';
 assert.equal((await request('/lieferscheine.html','GET',undefined,'reporter')).status,403);
 assert.equal((await request('/lieferscheine.html','GET',undefined,'reader')).status,200);
 assert.equal((await request(path,'GET',undefined,'reporter')).status,403);
 assert.equal((await request(path,'POST',parcel(),'reader')).status,403);
 assert.equal((await request(path,'POST',parcel(),'writer',{'X-CSRF-Token':'wrong'})).status,403);
 const free=await request(path,'POST',{...parcel(),signature:signature(),number:'Fake',issuedBy:'Fake',customerAddress:'Fake'});
 assert.equal(free.status,201);
 const {note,revision,canSign}=free.data;
 assert.equal(note.number,'LS-00001');
 assert.equal(note.issuedBy,'writer');
 assert.equal(note.signature,undefined);
 assert.equal(note.customerAddress,undefined);
 assert.equal(note.location,'Tor 2\nLindenweg 17\n8003 Zürich\nSchweiz');
 assert.equal(note.contact,'Alex Roth');
 assert.deepEqual(note.items,parcel().items);
 assert.equal(canSign,false);
 const url=path+'/'+note.id;
 assert.equal((await request(url+'/sign','POST',{revision,signature:signature()})).status,409);
 assert.equal((await request(url+'/sign','POST',{revision,signature:signature()},'reader')).status,403);
 assert.equal((await request(url+'?event=some')).status,403);
 assert.equal((await request('/api/records/deliveries/'+note.id,'PUT',{revision,value:{}})).status,404);
 assert.equal((await request(url,'GET',undefined,'other')).status,404);
 assert.equal((await request(url+'/pdf','GET',undefined,'other')).status,404);
 assert.deepEqual((await request(path,'GET',undefined,'other')).data.notes,[]);
 const item=await request(url,'GET',undefined,'reader');
 assert.deepEqual(item.data.note,note);
 assert.equal(item.data.profile,undefined);
 assert.equal((await request('/api/company/orders')).data.length,0);
 assert.equal(db.prepare("SELECT count(*) AS n FROM records WHERE area='customers'").get().n,0);
 const created=(await order(undefined,'')).data;
 const linked='/api/company/orders/'+created.id+'/deliveries';
 const confirmed=await request('/api/company/orders/'+created.id,'PATCH',{revision:created.revision,value:{status:'progress'}});
 const issued=await request(linked,'POST',{...parcel(),plantIds:[created.value.plants[0].id],revision:confirmed.data.revision});
 assert.equal(issued.status,201);
 assert.equal(issued.data.note.number,'LS-00002');
 assert.equal(issued.data.note.orderNumber,created.value.number);
 assert.equal(issued.data.note.customer,'Linde AG');
 const {value}= (await request('/api/company/orders')).data[0];
 assert.equal(value.customer,'Kunde AG');
 assert.equal(value.recipientAddress,'Teststrasse 1\n5400 Baden');
 const {deliveryProgress}=await import('../platform/delivery-model.mjs');
 const progress=deliveryProgress(value);
 assert.equal(progress.unsigned,0);
 assert.equal(progress.status,'full');
 const rows=(await request(path,'GET',undefined,'reader')).data.notes;
 assert.deepEqual(rows.map(n=>[n.number,n.orderId,n.positions,n.requiresSignature,n.signed]),[
  ['LS-00002',created.id,3,false,false],['LS-00001',null,2,false,false]]);
 assert.doesNotMatch(JSON.stringify(rows),/Lindenweg|Endhalter|Schrank|signature|Nur für den Empfänger|vat|profile/);
 assert.equal((await request(linked+'/'+issued.data.note.id+'/sign','POST',{revision:issued.data.revision,signature:signature()})).status,409);
 assert.equal((await request(linked+'/'+note.id)).status,404);
 assert.equal((await request(path+'/'+issued.data.note.id)).status,404);
});

test('standalone slips validate the complete payload before allocation and accept one digital signature',async t=>{
 const {request,configure}=await setup(t);
 const path='/api/company/deliveries',payload=parcel(),item=payload.items[0];
 for(const patch of [
  {items:[]},{items:Array(101).fill(item)},{items:[null]},{items:[{...item,unit:' '}]},{items:[{...item,description:''}]},
  ...[0,-1,1.2345,'1',1000000].map(quantity=>({items:[{...item,quantity}]})),
  {date:'2027-02-29'},{orderId:'x'},{recipient:{}},{recipient:{...payload.recipient,city:''}},
  {recipient:{...payload.recipient,contact:'a\nb'}},{format:'constructor'},{requiresSignature:'false'}
 ])assert.equal((await request(path,'POST',{...payload,...patch})).status,400);
 assert.equal((await configure({delivery:{prefix:'PACK-',digits:4,next:41}})).status,200);
 const oversized=await request(path,'POST',{...payload,recipient:{...payload.recipient,customer:'W'.repeat(100),contact:'M'.repeat(100)}});
 assert.equal(oversized.status,400);
 assert.match(oversized.data.error,/Sichtfenster/);
 const created=await request(path,'POST',{...payload,recipient:{contact:'Alex'},format:'none',requiresSignature:true});
 assert.equal(created.status,201);
 const {note,revision,canSign}=created.data;
 assert.equal(note.number,'PACK-0041');
 assert.equal(canSign,true);
 const url=path+'/'+note.id;
 assert.equal((await request(url,'GET',undefined,'reader')).data.canSign,false);
 const sign=(rev,signature)=>request(url+'/sign','POST',{revision:rev,signature});
 assert.equal((await sign(0,signature())).status,409);
 assert.equal((await sign(revision,{...signature(),paths:[]})).status,400);
 const results=await Promise.all([sign(revision,signature()),sign(revision,signature())]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const saved=(await request(url)).data;
 assert.equal(saved.canSign,false);
 assert.equal(saved.note.signature.recordedBy,'writer');
 assert.deepEqual(saved.note.items,note.items);
 assert.equal((await sign(saved.revision,signature())).status,409);
 const [row]=(await request(path)).data.notes;
 assert.equal(row.signed,true);
 assert.equal(row.requiresSignature,true);
 assert.ok(!JSON.stringify(row).includes('paths'));
 assert.equal((await request(url+'/pdf','GET',undefined,'reader')).data.pdf.slice(0,5),'JVBER');
 const pages=(await request(url+'/print')).data.pages;
 assert.equal(pages.length,1);
 assert.match(pages[0],/^data:image\/jpeg;base64,/);
});

test('waived receipt stays unsigned in planning and cannot be signed from an assigned visit',async t=>{
 const {request,order,db}=await setup(t);
 const {id,value,revision}=(await order(undefined,'')).data;
 const path='/api/company/orders/'+id+'/deliveries';
 const confirmed=await request('/api/company/orders/'+id,'PATCH',{revision,value:{status:'progress'}});
 const {note,revision:next}=(await request(path,'POST',{...parcel(),revision:confirmed.data.revision,plantIds:[value.plants[0].id]})).data;
 db.prepare('UPDATE users SET permissions=? WHERE id=?').run(JSON.stringify({planning:'own'}),'reporter');
 const insert=(area,id,value)=>db.prepare("INSERT INTO records VALUES ('a',?,?,?,1,'admin','2026-12-28')").run(area,id,JSON.stringify({id,...value}));
 insert('planningStaff','worker',{userId:'reporter',active:true,name:'Montage'});
 insert('planningEvents','trip',{orderId:id,kind:'delivery',start:note.date,end:note.date,staffIds:['worker'],title:'',notes:'',location:'',from:'',to:''});
 const view=(await request('/api/company/planning','GET',undefined,'reporter')).data;
 const summary={id:note.id,number:note.number,date:note.date,requiresSignature:false,signed:false};
 assert.deepEqual(view.events.find(e=>e.id==='trip').deliveryNotes,[summary]);
 const detail=path+'/'+note.id;
 assert.equal((await request(detail+'?event=trip','GET',undefined,'reporter')).data.canSign,false);
 assert.equal((await request(detail+'/sign?event=trip','POST',{revision:next,signature:signature()},'reporter')).status,409);
 assert.equal((await request('/api/company/deliveries','GET',undefined,'reporter')).status,403);
});
