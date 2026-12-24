import test from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {resolve} from 'node:path';
import {openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {token,digest} from '../server/security.mjs';
import {differences} from '../server/change-details.mjs';
import {offer} from '../offerten/core.mjs';
import {standardBusbars} from '../platform/busbars.mjs';
import {project,createElement} from '../cad/model.mjs';
import {macroAtPath} from '../cad/macro-workflow.mjs';
import {validateTemplate} from '../cad/template.mjs';
import {readFileSync} from 'node:fs';
import {unpackProject,switchDistribution,addDistribution} from '../cad/distributions.mjs';

test('drawings distinguish real edits from autosaves and distribution switches',()=>{
 const d=project('Demo');
 const repaired=structuredClone(d);
 repaired.pages[1].number=9;repaired.pages[2].number=10;
 assert.equal(differences('cad',d,repaired)[0].action,'automatic');
 const first=unpackProject(d).doc;
 const record=addDistribution(first,[],'UV',project('Neu'));
 const {doc,others}=unpackProject(record);
 const switched=switchDistribution(doc,others,first.id);
 assert.deepEqual(differences('cad',record,{...switched,updated:42}),[]);
 const before=structuredClone(record),after=structuredClone(record);
 const lamp=createElement(before.pages[1],'fils',100,200);
 before.pages[1].elements.push(lamp);
 after.pages[1].elements.push({...lamp,value:'13 A'});
 after.otherDistributions[0].pages[2].elements.push({...lamp,tag:'Q1'});
 const details=differences('cad',before,after);
 assert.equal(details.length,2);
 assert.match(details[0].field,/UV · Schema · Blatt 10 .*Wert/);
 assert.equal(details[0].to,'13 A');
 assert.match(details[1].field,/Verteilung 1 · Disposition · Blatt 9 · Q1/);
 assert.equal(details[1].action,'added');
 const hydrated=structuredClone(after);
 hydrated.pages[1].elements[0].template={id:'source',details:{texts:[{text:'Gerät'}]}};
 after.pages[1].elements[0].template={id:'source'};
 assert.deepEqual(differences('cad',after,hydrated),[]);
});

test('unchanged automatic layout settings do not obscure a schema edit',()=>{
 const before=project('Werkhalle');
 before.pages[2].dispoConfig={buildSystem:'standard',fieldWidths:[600,600]};
 const item=createElement(before.pages[1],'fils',120,200);
 before.pages[1].elements.push({...item,tag:'10F1',value:'13 A'});
 const after=structuredClone(before);
 assert.deepEqual(differences('cad',before,after),[]);
 after.pages[1].elements[0].value='16 A';
 const details=differences('cad',before,after);
 assert.equal(details.length,1);
 assert.match(details[0].field,/10F1/);
 assert.equal(details[0].to,'16 A');
 after.pages[2].dispoConfig.fieldWidths[0]=800;
 assert.equal(differences('cad',before,after).length,2);
});

test('schema macro history uses the designation shown on the sheet',()=>{
 const before=project('Werkhalle'),sheet=before.pages[1];
 const template=validateTemplate(JSON.parse(readFileSync(new URL('../cad/templates/tl-0032.json',import.meta.url),'utf8')));
 const item=macroAtPath(sheet,template,1);
 sheet.elements.push(item);
 assert.equal(item.tag,'');
 item.textEdits={t4:'13 A'};
 const after=structuredClone(before);
 after.pages[1].elements[0].textEdits.t4='16 A';
 const [detail]=differences('cad',before,after);
 assert.match(detail.field,/Blatt 10 · 10F1 · Beschriftung/);
 assert.equal(detail.from,'13 A');
 assert.equal(detail.to,'16 A');
 item.functions={'4F1':{bmk:'F101'}};
 const removed=structuredClone(before);
 removed.pages[1].elements=[];
 assert.match(differences('cad',before,removed)[0].field,/F101/);
});

test('diff excludes free-form notes, contact addresses, signatures and binary data',()=>{
 const previous={internalNotes:'vertraulich',email:'alt@example.org',signature:{data:'secret'},template:'private',contacts:[]};
 const next={internalNotes:'geschützt',email:'neu@example.org',signature:{data:'secret2'},template:'private2',contacts:[{id:'c',name:'Versteckt'}]};
 const details=differences('customers',previous,next);
 assert.equal(details.length,5);
 assert.doesNotMatch(JSON.stringify(details),/vertraulich|geschützt|example.org|secret|private|Versteckt/);
 const wire={id:'c',name:'Neutralleiter',color:'Weiss'};
 assert.equal(differences('wireColors',{rows:[wire]},{rows:[{...wire,color:'Blau'}]})[0].to,'Blau');
 const details2=differences('reports',{work:[{hours:1}]},{work:[{hours:3.5}]});
 assert.deepEqual(details2,[{field:'Arbeitsposition 1 · Stunden',action:'changed',from:'1 h',to:'3.5 h'}]);
});

async function setup(t){
 const db=openDatabase(':memory:'),origin='http://localhost',auth={};
 let now=Date.now();
 for(const id of ['a','b'])saveObject(db,'companies',{id,name:id,planId:'komplett',startsOn:'2000-01-01',endsOn:'2099-12-31',enabled:true,seats:10,profile:{}});
 for(const [id,company,permissions] of [
  ['writer','a',{offers:'write',customers:'write',reports:'write',cad:'write',workshop:'write',planning:'write'}],
  ['reader','a',{offers:'read',orders:'none',copper:'read',planning:'read'}],['own','a',{planning:'own'}],
  ['cadReader','a',{cad:'read'}],['cadOther','b',{cad:'write'}],
  ['blocked','a',{}],['other','b',{offers:'write',copper:'read'}]
 ]){
  const sid=token();
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
    .run(id,company,id,'Team '+id,id==='writer'?'admin':'member',JSON.stringify(permissions),'unused',new Date(now).toISOString());
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,company,'csrf',now+3600000,now);
  auth[id]={Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-User-Id':id,'X-Company-Id':company};
 }
 const app=createApp({db,root:resolve(import.meta.dirname,'..'),origin,clock:()=>now});
 await new Promise(done=>app.listen(0,'127.0.0.1',done));
 t.after(async()=>{await new Promise(done=>app.close(done));db.close();});
 function api(path,method='GET',body,user='writer'){
  return new Promise((resolve,reject)=>{
   const req=request({hostname:'127.0.0.1',port:app.address().port,path:'/api/'+path,
    method,headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json','Content-Length':body?Buffer.byteLength(JSON.stringify(body)):0,...auth[user]}},res=>{
    let data='';res.on('data',chunk=>data+=chunk);
    res.on('end',()=>resolve({status:res.statusCode,...JSON.parse(data)}));
   });
   req.on('error',reject);req.end(JSON.stringify(body));
  });
 }
 const changes=(query,user)=>api('company/changes?tool='+query,'GET',undefined,user);
 const age=days=>db.prepare('UPDATE tool_changes SET changed_at=changed_at-?').run(days*86400000);
 return {api,db,changes,age,now};
}

test('offers share storage but history belongs to one document, actor and company',async t=>{
 const {api,db,changes,now}=await setup(t);
 const a={...offer(),id:'a1',number:'OF-01'},b={...offer(),id:'a2',number:'OF-02'};
 a.plants[0].parts[0].items.push({id:'f',name:'FI/LS',qty:1});
 const save=(revision,actor,offers=[a,b])=>api('records/offers/offers','PUT',{revision,value:offers,actor:'Falsch',at:0},actor);
 assert.equal((await save(0)).status,200);
 a.plants[0].parts[0].items[0].qty=3;
 assert.equal((await save(1,'reader')).status,403);
 assert.equal((await save(0)).status,409);
 assert.deepEqual((await changes('offers')).entries,[]);
 assert.equal((await save(1)).status,200);
 assert.equal((await save(2,'writer',[b,a])).status,200);
 const result=await changes('offers&id=a1','reader');
 assert.equal(result.entries.length,1);
 const [last]=result.entries;
 assert.equal(last.author,'Team writer');assert.equal(last.at,now);
 assert.match(last.details[0].field,/Hauptverteilung · Feld 1 · FI\/LS · Menge/);
 assert.equal(last.details[0].from,'1');assert.equal(last.details[0].to,'3');
 assert.deepEqual((await changes('offers&id=a2')).entries,[]);
 assert.deepEqual((await changes('offers&id=a1','other')).entries,[]);
 assert.equal((await changes('offers','blocked')).status,403);
 assert.equal((await changes('orders','reader')).status,403);
 assert.equal((await changes('smissline','reader')).status,403);
 assert.equal((await changes('workshop','reader')).status,404);
 assert.equal((await changes('offers&before=bad')).status,400);
 db.prepare("UPDATE users SET name='Gelöscht', deleted_at='2026-01-01' WHERE id='writer'").run();
 assert.equal((await changes('offers','reader')).entries[0].author,'Entfernter Benutzer');
});

test('template edits, reset and configurable visibility use server time and never erase history',async t=>{
 const {api,changes,age}=await setup(t);
 const table=standardBusbars('copper');
 table.rows[0].amps=110;
 const path='company/workshop/copper';
 assert.equal((await api(path,'PUT',{revision:0,value:table})).status,200);
 const {days,entries}=await changes('copper','reader');
 assert.equal(days,14);
 assert.deepEqual(entries[0].details,[{field:'Kupfer 12 × 2 mm · Strombelastbarkeit',action:'changed',from:'108 A',to:'110 A'}]);
 assert.deepEqual((await changes('copper','other')).entries,[]);
 assert.equal((await api(path,'DELETE',{revision:1})).status,200);
 assert.equal((await changes('copper')).entries[0].details[0].action,'reset');
 const set=(changeNoticeDays,user)=>api('company','PUT',{changeNoticeDays},user);
 assert.equal((await set(3,'reader')).status,403);
 for(const value of [-1,0.1,3651,'0',null])assert.equal((await set(value)).status,400);
 assert.equal((await set(3)).status,200);
 age(3);
 assert.deepEqual((await changes('copper','reader')).entries,[]);
 assert.equal((await set(7)).status,200);
 assert.equal((await changes('copper','reader')).entries.length,2);
 age(365);
 assert.deepEqual((await changes('copper','reader')).entries,[]);
 assert.equal((await set(0)).status,200);
 assert.equal((await api('company','PUT',{name:'Demo'})).changeNoticeDays,0);
 assert.equal((await changes('copper','reader')).entries.length,2);
 assert.equal((await changes('copper','other')).days,14);
});

test('only assigned bookings are visible to personal planning logins',async t=>{
 const {db,api,changes}=await setup(t);
 const save=db.prepare("INSERT INTO records VALUES ('a','planningStaff',?,?,1,'writer','2026-01-01')");
 for(const id of ['own','reader'])save.run(id,JSON.stringify({userId:id,active:true,name:id,colour:'#123456'}));
 for(const [date,person] of [['2026-09-14','own'],['2026-09-15','reader']]){
  const value={kind:'sick',title:'Geheime Diagnose',notes:'Vertraulich',start:date,end:date,staffIds:[person]};
  const result=await api('company/planning/events','POST',{revision:0,value});
  assert.equal(result.status,201,result.error);
 }
 const all=await changes('planning','reader'),personal=await changes('planning','own');
 assert.equal(all.entries.length,2);
 assert.equal(personal.entries.length,1);
 assert.doesNotMatch(JSON.stringify(all),/Diagnose|sick|Vertraulich/);
 assert.doesNotMatch(JSON.stringify(personal),/15.09.2026|Diagnose|Vertraulich/);
 db.prepare("UPDATE records SET data=json_set(data,'$.staffIds',json('[]')) WHERE area='planningEvents'").run();
 assert.deepEqual((await changes('planning','own')).entries,[]);
});

test('pagination orders simultaneous writes and history rolls back with the save',async t=>{
 const {db,api,changes}=await setup(t);
 const save=i=>api('records/cad/p','PUT',{revision:i,value:{name:'Test '+i,pages:[]}});
 for(let i=0;i<23;i++)assert.equal((await save(i)).status,200);
 const first=await changes('cad&id=p'),second=await changes('cad&id=p&before='+first.next);
 assert.equal(first.entries.length,20);assert.equal(second.entries.length,2);
 assert.equal(first.entries[0].details[0].to,'Test 22');assert.equal(second.entries[1].details[0].to,'Test 1');
 assert.equal(second.next,null);
 db.exec("CREATE TRIGGER reject_write BEFORE INSERT ON tool_changes BEGIN SELECT RAISE(ABORT,'Test'); END");
 assert.equal((await save(23)).status,500);
 assert.equal((await api('records/cad/p')).revision,23);
});

test('order, report, customer and inventory writes use the same change history',async t=>{
 const {db,api,changes}=await setup(t);
 const insert=db.prepare("INSERT INTO records VALUES ('a',?,?,?,1,'writer','2026-01-01')");
 const order={status:'open',number:'AU-0100',internalNotes:'',reference:'',deliveryDate:'2026-11-01'};
 insert.run('orders','o',JSON.stringify(order));
 const updated=await api('company/orders/o','PATCH',{revision:1,value:{...order,status:'progress',deliveryDate:'2026-11-03',internalNotes:'Vertraulich'}});
 assert.equal(updated.status,200,updated.error);
 const [entry]=(await changes('orders&id=o')).entries;
 assert.deepEqual(entry.details.find(d=>d.field==='Liefertermin'),{field:'Liefertermin',action:'changed',from:'01.11.2026',to:'03.11.2026'});
 assert.equal(entry.details.find(d=>d.field==='Status').to,'In Bearbeitung');
 assert.doesNotMatch(JSON.stringify(entry),/Vertraulich/);
 const report={status:'draft',completed:false,number:'RR-01',date:'2026-11-01',customer:'Demo',customerAddress:'',
  contact:'',location:'',project:'Montage',employee:'Team',km:5,travelHours:1,expenses:0,notes:'',work:[],materials:[]};
 const save=(path,value,revision)=>api('records/'+path,'PUT',{value,revision});
 assert.equal((await save('reports/r',report,0)).status,200);
 assert.equal((await save('reports/r',{...report,km:14},1)).status,200);
 assert.equal((await changes('reports&id=r')).entries[0].details[0].to,'14');
 const customer={name:'Demo',contacts:[],city:'Zug'};
 assert.equal((await save('customers/c',customer,0)).status,200);
 assert.equal((await save('customers/c',{...customer,city:'Luzern'},1)).status,200);
 assert.deepEqual((await changes('customers&id=c')).entries[0].details,[{field:'Ort',action:'changed'}]);
 const value={article:'D1',name:'Gerät',brand:'',location:'',unit:'Stk.',price:10,minimum:0,kind:'quantity',quantity:1};
 const item=await api('company/inventory/items','POST',{revision:0,value,reason:'Eröffnung'});
 assert.equal(item.status,201,item.error);
 const saved=await api('company/inventory/items/'+item.id,'PUT',{revision:1,value:{...value,quantity:8},reason:'Eingang'});
 assert.equal(saved.status,200,saved.error);
 const stock=(await changes('inventory&id=inventoryItems:'+item.id)).entries;
 assert.equal(stock.length,2);
 assert.deepEqual(stock[0].details,[{field:'Bestand',action:'changed',from:'1',to:'8'}]);
});

test('company schema templates share CAD rights but keep project IDs, companies and revisions separate',async t=>{
 const {api,changes}=await setup(t);
 const sheet=project().pages[1],path='records/cadTemplates/template-a';
 sheet.elements.push(createElement(sheet,'ls',180,200));
 const value={name:'Standard',kind:'sheet',sheet,customer:'Omitted'};
 assert.equal((await api(path,'PUT',{revision:0,value:{}})).status,400);
 assert.equal((await api(path,'PUT',{revision:0,value},'cadReader')).status,403);
 assert.equal((await api(path,'PUT',{revision:0,value})).status,200);
 const saved=await api(path,'GET',undefined,'cadReader');
 assert.equal(saved.value.name,value.name);assert.equal(saved.value.customer,undefined);
 assert.equal((await api('records/cad/template-a')).value,null);
 assert.equal((await api(path,'GET',undefined,'cadOther')).value,null);
 assert.equal((await api(path,'GET',undefined,'blocked')).status,403);
 assert.equal((await api(path,'PUT',{revision:0,value})).status,409);
 assert.equal((await api(path,'DELETE',{revision:1},'cadReader')).status,403);
 assert.equal((await api(path,'DELETE',{revision:1})).status,200);
 assert.equal((await changes('cad&id=cadTemplates:template-a','cadReader')).entries.length,2);
 assert.equal((await changes('cad&id=template-a')).entries.length,0);
});
