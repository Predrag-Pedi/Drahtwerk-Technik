import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {audit,openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {enqueueFiling} from '../server/filing-queue.mjs';
import {digest,token} from '../server/security.mjs';
import {initialPlans,permissionsFor,permissionLabels} from '../platform/model.mjs';
import {setupForCompany} from '../platform/new-permissions.mjs';

const company={id:'one',name:'Büro Nord',planId:'komplett',enabled:true,startsOn:'2000-01-01',endsOn:'2099-12-31',seats:30};
const second={...company,id:'two',name:'Süd',planId:'paid:work'};
const admin={companies:[company,second],plans:initialPlans,
 subscriptions:[{id:'two',planId:second.planId,terms:{name:'Werkstatt',modules:['workshop','planning']}}],
 users:[
  {id:'a',companyId:'one',name:'A',enabled:true,role:'admin',permissions:{workshop:'read',rails:'write',planning:'own',offers:'read',orders:'none'}},
  {id:'b',companyId:'two',name:'B',enabled:true,role:'projectLeader',permissions:{workshop:'read',cad:'write',planning:'own'}},
  {id:'c',companyId:'one',name:'C',enabled:false,permissions:{cad:'write'}},
  {id:'d',companyId:'one',name:'D',enabled:true,role:'developer',permissions:{cad:'write'}}
 ]};

test('new accounts start empty and copy only configured rights from an active colleague',()=>{
 const setup=setupForCompany(admin,'one');
 assert.deepEqual(setup.keys,Object.keys(permissionLabels));
 assert.deepEqual(setup.sources.map(u=>u.id),['a']);
 const empty=setup.permissions();
 assert.ok(Object.values(empty).every(v=>v==='none'));
 setup.copy('a');
 const p=setup.permissions();
 assert.equal(p.rails,'write');
 assert.equal(p.spacing,'read');
 assert.equal(p.customers,'read');
 assert.equal(p.orders,'none');
 assert.equal(p.planning,'own');
 assert.equal(p.inventory,'none');
 assert.equal(p.role,undefined);
 const roleRights=permissionsFor({role:'admin',permissions:p},company,initialPlans.find(p=>p.id===company.planId));
 assert.equal(roleRights.orders,'write');
 assert.equal(roleRights.planning,'write');
 assert.equal(roleRights.inventory,'write');
 setup.assign(['planning'],'read');
 assert.equal(admin.users[0].permissions.planning,'own');
 assert.equal(setup.permissions().planning,'read');
 for(const id of ['b','c','d']){setup.copy(id);assert.deepEqual(setup.permissions(),empty);}
});

test('switching company starts fresh and honours a purchased package including personal planning',()=>{
 const setup=setupForCompany(admin,'two');
 assert.deepEqual(setup.sources.map(u=>u.id),['b']);
 assert.ok(!setup.keys.includes('cad'));
 assert.ok(Object.values(setup.permissions()).every(v=>v==='none'));
 setup.copy('b');
 assert.equal(setup.permissions().cad,'none');
 assert.equal(setup.permissions().planning,'own');
 assert.equal(setup.permissions().ew,'read');
 assert.equal(setup.permissions().orders,'none');
 assert.deepEqual(setupForCompany(admin,'missing').keys,[]);
});

test('a group choice supports individual exceptions and can be cleared without leaving hidden grants',()=>{
 const setup=setupForCompany(admin,'two');
 setup.assign(setup.keys,'read');
 setup.assign(['ew','rails','orders'],'write');
 setup.assign(['rails','planning'],'own');
 const rights=setup.permissions();
 assert.equal(rights.ew,'write');
 assert.equal(rights.rails,'write');
 assert.equal(rights.orders,'none');
 assert.equal(rights.spacing,'read');
 assert.equal(rights.planning,'own');
 setup.assign(setup.keys,'none');
 assert.ok(Object.values(setup.permissions()).every(v=>v==='none'));
});

async function portal(t){
 const db=openDatabase(':memory:'),sessions={};
 for(const c of [company,{...second,planId:'komplett'}])saveObject(db,'companies',c);
 for(const [id,tenant,role,name] of [
  ['dev',null,'developer','Entwicklung'],['boss','one','admin','Verwaltung'],
  ['person','one','member','Müller'],['other','two','admin','Zweiter Betrieb']
 ]){
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
   .run(id,tenant,'demo.'+id,name,role,JSON.stringify({cad:'read'}),'unused',new Date().toISOString());
  const key=token();
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(key),id,tenant,'csrf',Date.now()+600000,Date.now());
  sessions[id]={Host:'localhost',Cookie:'test-session='+key,'X-User-Id':id,'X-Company-Id':tenant||'',
   Origin:'http://localhost','Content-Type':'application/json','X-CSRF-Token':'csrf'};
 }
 const app=createApp({db,root:resolve(import.meta.dirname,'..'),origin:'http://localhost'});
 await new Promise(r=>app.listen(0,'127.0.0.1',r));
 t.after(()=>{app.close();db.close();});
 function request(path,id='dev',status=200,method='GET',body){
  return new Promise((resolve,reject)=>{
   const headers={...sessions[id]};
   if(id==='dev'&&path.startsWith('/api/company/filing'))headers['X-Company-Id']='developer-dev';
   const req=http.request({hostname:'127.0.0.1',port:app.address().port,path,method,headers},res=>{
    let data='';
    res.on('data',chunk=>data+=chunk);
    res.on('end',()=>{try{assert.equal(res.statusCode,status,path+' '+data.slice(0,150));resolve(res.headers['content-type'].includes('application/json')?JSON.parse(data):data);}catch(error){reject(error);}});
   }).on('error',reject);
   req.end(JSON.stringify(body));
  });
 }
 return {db,get:request,request};
}
async function drivePortal(t){
 const previous=process.env;
 process.env={...previous,SCHALTBASE_DRIVE_KEY:Buffer.alloc(32,1).toString('base64'),
  SCHALTBASE_GOOGLE_CLIENT_ID:'test',SCHALTBASE_GOOGLE_CLIENT_SECRET:'test',
  SCHALTBASE_MICROSOFT_CLIENT_ID:'test',SCHALTBASE_MICROSOFT_CLIENT_SECRET:'test'};
 t.after(()=>{process.env=previous;});
 const {db,request}=await portal(t);
 const grant=(enabled,id='dev',status=200,c='one')=>request('/api/admin/companies/'+c+'/google-drive',id,status,'PATCH',{enabled});
 const filing=(id,action='settings',extra={},status=200)=>request('/api/company/filing',id,status,'POST',{action,...extra});
 const begin=async()=>new URL((await filing('boss','begin',{provider:'google'})).url).searchParams.get('state');
 return {db,request,grant,filing,begin};
}

test('only a developer can grant a Google Drive test and only the selected company sees it',async t=>{
 const {request,grant,filing,db}=await drivePortal(t);
 assert.deepEqual((await request('/api/admin')).googleDriveTests,[]);
 assert.equal((await filing('dev')).available.google,true);
 assert.deepEqual((await filing('boss')).available,{google:false,microsoft:true,sharepoint:true});
 await filing('boss','begin',{provider:'google'},403);
 await grant(true,'person',403);
 await grant(true,'boss',403);
 await grant('true','dev',400);
 await grant(true,'dev',404,'missing');
 await grant(true,'dev',404,'developer-dev');
 await request('/api/company','boss',200,'PUT',{googleDriveTest:true,internalWorkspace:true});
 assert.equal((await filing('boss')).available.google,false);
 await grant(true);
 await grant(true);
 assert.deepEqual((await request('/api/admin')).googleDriveTests,['one']);
 assert.equal((await filing('boss')).available.google,true);
 await filing('person','settings',{},403);
 await filing('other','begin',{provider:'google'},403);
 assert.equal((await filing('other')).available.google,false);
 assert.match((await filing('other','begin',{provider:'microsoft'})).url,/login.microsoftonline.com/);
 process.env.SCHALTBASE_GOOGLE_CLIENT_SECRET='';
 assert.equal((await filing('boss')).available.google,false);
 assert.equal((await request('/api/admin')).googleDriveConfigured,false);
 process.env.SCHALTBASE_GOOGLE_CLIENT_SECRET='test';
 await grant(false);
 assert.equal((await filing('boss')).available.google,false);
 assert.equal((await filing('dev')).available.google,true);
 assert.deepEqual(db.prepare("SELECT action FROM audit WHERE actor='dev' AND company_id='one' AND action LIKE 'company.googleDrive%' ORDER BY id").all().map(r=>r.action),
  ['company.googleDriveEnabled','company.googleDriveDisabled']);
});

test('revoking a test closes pending OAuth choices and pauses an existing binding without losing data',async t=>{
 const {request,grant,filing,db,begin}=await drivePortal(t);
 const google=[];
 t.mock.method(globalThis,'fetch',async url=>{
  google.push(url);
  if(url.endsWith('/token'))return Response.json({access_token:'short',refresh_token:'keep-private'});
  if(url.includes('/files/root?'))return Response.json({id:'root-id'});
  if(url.includes('/drives?'))return Response.json({drives:[]});
  if(url.includes('/files?'))return Response.json({files:[]});
  throw Error('Unexpected network request');
 });
 await grant(true);
 const callback=state=>request('/api/filing-return?code=test&state='+state);
 const pick=async()=>{
  const state=await begin();
  await callback(state);
  await filing('boss','finish',{state});
  await filing('boss','open',{state,index:0});
  return state;
 };
 const first=await pick();
 await grant(false);
 await filing('boss','bind',{state:first,version:0,provider:'microsoft'},409);
 await grant(true);
 await filing('boss','bind',{state:first,version:0},409);
 const state=await pick();
 const connected=await filing('boss','bind',{state,version:0});
 assert.equal(connected.provider,'google');
 const read=()=>db.prepare("SELECT secret,root,connector FROM filing WHERE company_id='one'").get();
 const before=read(),calls=google.length;
 assert.equal(before.root,'root-id');
 await grant(false);
 const paused=await filing('boss');
 assert.equal(paused.paused,true);
 assert.equal(paused.provider,'');
 assert.equal(paused.path,'');
 assert.equal(paused.available.google,false);
 assert.doesNotMatch(JSON.stringify(paused),/Google Drive|root-id|keep-private/);
 const info=await request('/api/company/filing/files','boss',200,'POST',{area:'orders',id:'any',action:'info'});
 assert.equal(info.active,false);
 await filing('boss','syncCheck',{version:paused.version},409);
 await filing('boss','local',{version:paused.version},409);
 enqueueFiling(db,'one','orders','test',null,{number:'AU-1'});
 assert.equal(db.prepare('SELECT count(*) n FROM filing_jobs').get().n,0);
 await filing('boss','save',{version:paused.version,template:paused.template});
 assert.deepEqual(read(),before);
 assert.equal(google.length,calls);
 await grant(true);
 assert.equal((await filing('boss')).provider,'google');
 assert.deepEqual(read(),before);
 await grant(false);
 const after=await filing('boss','disconnect',{version:(await filing('boss')).version});
 assert.equal(after.paused,false);
 assert.equal(after.available.google,false);
 assert.equal(read().secret,null);
 assert.equal(google.length,calls);
});

const platform='/api/admin/audit?',history='/api/company/users/history?paged=1';

test('audit search finds older activity by actor, target name, login, company and translated action before paging',async t=>{
 const {db,get}=await portal(t);
 audit(db,'boss','one','user.permissionsSaved','person');
 for(let n=0;n<1100;n++)audit(db,'other','two','login');
 for(const q of ['MULLER Berechtigungen','demo.person','Verwaltung buro','user.permissionsSaved','Permissions changed']){
  const page=await get(platform+'lang=en&q='+encodeURIComponent(q));
  assert.equal(page.rows.length,1,q);
  assert.equal(page.rows[0].target,'Müller');
  assert.equal(page.rows[0].actor,'Verwaltung');
  assert.equal(page.rows[0].company,company.name);
  assert.equal(page.next,null);
 }
 assert.equal((await get(platform+'company=one&actor=boss')).rows.length,1);
 assert.equal((await get(platform+'company=two&actor=boss')).rows.length,0);
 assert.equal((await get(platform+'q=%25')).rows.length,0);
 await get(platform+'before=abc','dev',400);
 await get(platform+'q='+'x'.repeat(161),'dev',400);
});

test('a new event between pages does not shift the cursor or cause duplicate rows',async t=>{
 const {db,get}=await portal(t);
 for(let n=0;n<101;n++)audit(db,'person','one','user.deputy','Position '+n);
 for(const [path,user] of [[platform,'dev'],[history,'boss']]){
  const first=await get(path+'&q=Position',user);
  audit(db,'person','one','user.deputy','Neue Aktion');
  const second=await get(path+'&q=Position&before='+first.next,user);
  const last=await get(path+'&q=Position&before='+second.next,user);
  assert.equal(first.rows.length,50);
  assert.equal(second.rows.length,50);
  assert.equal(last.next,null);
  const names=[...first.rows,...second.rows,...last.rows].map(r=>r.target);
  assert.deepEqual(names,Array.from({length:101},(_,i)=>'Position '+(100-i)));
 }
 assert.equal((await get('/api/company/users/history','boss')).length,100);
});

test('company searches never reveal other companies, hidden tools, support details or private record titles to the platform',async t=>{
 const {db,get}=await portal(t);
 for(const [area,name] of [['cad','Steuerung West'],['offers','Geheime Offerte']]){
  db.prepare("INSERT INTO records VALUES ('one',?,'abc',?,1,'person',?)").run(area,JSON.stringify({name}),new Date().toISOString());
  audit(db,'person','one','record.saved',area+':abc');
 }
 audit(db,'other','two','user.deputy','Fremder Eintrag');
 audit(db,'dev','one','support.read','Interne Metadaten');
 audit(db,'dev','one','user.created','person');
 audit(db,'person','one','login');
 assert.equal((await get(history+'&q=West','boss')).rows.length,1);
 assert.equal((await get(history+'&q=West','other')).rows.length,0);
 assert.equal((await get(history+'&company=two&actor=other','boss')).rows.length,0);
 assert.equal((await get(history+'&actor=dev','boss')).rows.length,0);
 for(const q of ['Geheime','Interne','Fremder','login','Entwicklung','demo.dev','abc']){
  assert.deepEqual((await get(history+'&q='+q,'boss')).rows,[],q);
 }
 assert.equal((await get(history+'&q=Muller','boss')).rows.length,2);
 assert.equal((await get(platform+'q=West')).rows.length,0);
 assert.equal((await get(platform+'q=Schema')).rows.length,1);
 assert.equal((await get(platform+'q=Interne')).rows.length,1);
 for(const user of ['boss','person'])await get(platform,user,403);
 for(const user of ['person','dev'])await get(history,user,403);
});
