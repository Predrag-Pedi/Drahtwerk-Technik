import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {openDatabase,object,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {digest,token} from '../server/security.mjs';
import {licence} from '../server/pricing.mjs';
import {demoPlan,licenseActive,permissionLabels,permissionsFor} from '../platform/model.mjs';
import {demoEnd} from '../platform/pricing-admin.mjs';
import {demoEmail} from '../platform/demo-request.mjs';
import {setupForCompany} from '../platform/new-permissions.mjs';
import {helpContext,tourPages} from '../platform/tour-model.mjs';
import {tourSteps} from '../platform/tour-steps.mjs';

async function setup(t){
 const db=openDatabase(':memory:'),origin='http://localhost',headers={};
 const app=createApp({db,origin,root:resolve(import.meta.dirname,'..')});
 await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
 t.after(()=>{app.close();db.close();});
 function session(id,company=null){
  const sid=token();
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,company,'csrf',Date.now()+3600000,Date.now());
  headers[id]={Cookie:'test-session='+sid,'X-Company-Id':company||'','X-User-Id':id,'X-CSRF-Token':'csrf'};
 }
 function user(id,company,role,permissions){
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
    .run(id,company,id,id,role,JSON.stringify(permissions),'unused',new Date().toISOString());
  session(id,company);
 }
 user('dev',null,'developer',{});
 const request=(id,path,payload,method=payload?'POST':'GET')=>new Promise((done,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:app.address().port,path,method,
   headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json',...headers[id]}},res=>{
    let raw='';res.setEncoding('utf8');res.on('data',chunk=>raw+=chunk);
    res.on('end',()=>done({status:res.statusCode,data:raw&&res.headers['content-type']?.startsWith('application/json')?JSON.parse(raw):null}));
   });
  req.on('error',reject);req.end(payload?JSON.stringify(payload):undefined);
 });
 return {db,request,session,user};
}

test('demo dates include both ends and the prepared email cannot inject new recipients',()=>{
 assert.equal(demoEnd('2028-02-28',2),'2028-02-29');
 assert.equal(demoEnd('2027-03-28',1),'2027-03-28');
 assert.equal(demoEnd('2026-12-31',30),'2027-01-29');
 assert.equal(demoEnd('2026-12-31',0),'');
 const url=new URL(demoEmail({company:'SchaltBase & Demo',email:'demo@example.org',message:'3 Plätze &bcc=abc\nTest'}));
 assert.equal(url.pathname,'info@schaltbase.ch');
 assert.deepEqual([...url.searchParams.keys()],['subject','body']);
 assert.equal(url.searchParams.get('body'),'Firma: SchaltBase & Demo\r\nE-Mail: demo@example.org\r\n\r\n3 Plätze &bcc=abc\nTest');
});
test('only the developer can assign Demo and provision people, including all tools without a sale',async t=>{
 const {db,user,request}=await setup(t);
 const payload={planId:demoPlan.id,seats:2,name:'SchaltBase Demo',enabled:true,loginPrefix:'demo',startsOn:'2001-01-01',endsOn:'2099-01-01'};
 const publicPlan=await request(null,'/api/pricing');
 assert.equal(publicPlan.status,200);assert.ok(!JSON.stringify(publicPlan.data).includes(demoPlan.id));
 const {data:company,status}=await request('dev','/api/admin/companies',payload);
 assert.equal(status,200);assert.equal(company.seats,2);
 assert.equal(licence(db,company).name,'Demo');
 assert.ok(!object(db,'plans',demoPlan.id));assert.ok(!object(db,'subscriptions',company.id));
 assert.equal(licenseActive(company,company.endsOn),true);
 const admin=(await request('dev','/api/admin')).data;
 const rights=setupForCompany(admin,company.id).permissions();
 assert.deepEqual(Object.keys(rights),Object.keys(permissionLabels));
 assert.ok(Object.values(rights).every(v=>v==='write'));
 user('admin',company.id,'admin',{});
 const data={companyId:company.id,loginPrefix:'demo',loginPart:'team.eins',role:'member',name:'Team 1',permissions:rights};
 assert.equal((await request('admin','/api/admin/companies',payload)).status,403);
 assert.equal((await request('admin','/api/admin/users',data)).status,403);
 assert.equal((await request('dev','/api/admin/users',data)).status,201);
 assert.equal((await request('dev','/api/admin/users',{...data,loginPart:'team.zwei'})).status,409);
 assert.equal((await request('dev','/api/admin/plans',{...demoPlan,name:'Ersatz'})).status,400);
 const ended={...company,endsOn:'2001-02-01'};
 const access=permissionsFor({role:'admin',permissions:rights},ended,licence(db,ended));
 assert.ok(Object.values(access).every(x=>x==='none'));
 saveObject(db,'companies',ended);
 assert.equal((await request('admin','/api/records/cad')).status,403);
});

test('new and returning staff get no onboarding queue, and CAD imports still require access',async t=>{
 const {db,user,request,session}=await setup(t);
 saveObject(db,'companies',{id:'one',planId:demoPlan.id,enabled:true,seats:5,startsOn:'2001-01-01',endsOn:'2099-01-01'});
 user('first','one','member',{planning:'own',wires:'read'});
 user('second','one','member',{cad:'read',customers:'none'});
 const workspace=async()=>{
  const {status,data}=await request('first','/api/company/workspace');
  assert.equal(status,200);
  assert.ok(!Object.hasOwn(data,'chapters'));
  assert.equal((await request('first','/api/company/workspace/tour',{})).status,405);
 };
 await workspace();
 assert.equal((await request('first','/cad/pdfjs/pdf.min.mjs',null,'HEAD')).status,403);
 assert.equal((await request('second','/cad/pdfjs/pdf.worker.min.mjs',null,'HEAD')).status,200);
 assert.equal((await request('second','/ew/pdfjs/pdf.min.mjs',null,'HEAD')).status,403);
 assert.equal((await request('second','/cad/pdfjs/other.mjs',null,'HEAD')).status,404);
 assert.equal((await request(null,'/cad/pdfjs/pdf.min.mjs',null,'HEAD')).status,302);
 db.prepare('UPDATE users SET permissions=? WHERE id=?').run(JSON.stringify({planning:'own',rails:'write',cad:'write',customers:'none'}),'first');
 session('first','one');
 await workspace();
 assert.equal((await request('first','/cad/pdfjs/pdf.min.mjs',null,'HEAD')).status,200);
 assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='intro_tours'").get(),undefined);
});

test('help is scoped to the current permitted tool and never appears on the dashboard or account pages',()=>{
 const permissions=Object.fromEntries(Object.keys(permissionLabels).map(k=>[k,'write']));
 const account={user:{role:'admin'},company:{},permissions};
 for(const key of Object.keys(permissionLabels)){
  const url=new URL(tourPages[key][1],'https://example.org/');
  const path=url.pathname.slice(1);
  assert.equal(helpContext(account,path,url.hash).key,key);
  assert.ok(tourSteps(key,permissions).length);
  assert.equal(helpContext({...account,permissions:{}},path,url.hash),null);
 }
 for(const path of ['index.html','home.html','login.html','portal.html','']){
  assert.equal(helpContext(account,path,''),null);
 }
 assert.equal(helpContext({...account,user:{mustChangePassword:true}},'cad.html'),null);
 assert.equal(helpContext({...account,company:null},'cad.html'),null);
 assert.equal(helpContext({...account,permissions:{planning:'own'}},'planung.html').key,'planning');
 assert.equal(tourSteps('cad',{cad:'read'}).length,1);
 assert.equal(tourSteps('planning',{planning:'own'}).length,1);
});

test('help follows the live technical table and only the open writable workshop template',()=>{
 const account={user:{role:'member'},company:{},permissions:{rails:'write',ew:'write',spacing:'read',copper:'read',uniway:'write'}};
 assert.equal(helpContext(account,'technik.html','').key,'copper');
 assert.equal(helpContext(account,'technik.html','#uniway').key,'uniway');
 assert.equal(helpContext(account,'technik.html','#abb'),null);
 assert.deepEqual(helpContext(account,'portal.html','','ew'),{key:'workshopTemplates',permissions:{ew:'write'}});
 assert.equal(helpContext(account,'portal.html','','spacing'),null);
 assert.equal(helpContext(account,'portal.html','','uniway'),null);
 assert.equal(helpContext(account,'index.html','','rails'),null);
});
