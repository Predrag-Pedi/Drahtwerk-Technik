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
import {contextChapter,introChapters,tourPages} from '../platform/tour-model.mjs';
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

test('intro follows effective permissions across logins, independently per person, and skips unavailable tools',async t=>{
 const {db,user,request,session}=await setup(t);
 saveObject(db,'companies',{id:'one',planId:demoPlan.id,enabled:true,seats:5,startsOn:'2001-01-01',endsOn:'2099-01-01'});
 user('first','one','member',{planning:'own',wires:'read'});
 user('second','one','member',{cad:'read',customers:'none'});
 const start=async id=>(await request(id,'/api/company/workspace/tour',{})).data.chapters;
 assert.deepEqual(await start('first'),['dashboard','planning','wires','personal']);
 assert.deepEqual(await start('first'),[]);
 assert.deepEqual(await start('second'),['dashboard','cad','personal']);
 assert.equal((await request('first','/cad/pdfjs/pdf.min.mjs',null,'HEAD')).status,403);
 assert.equal((await request('second','/cad/pdfjs/pdf.worker.min.mjs',null,'HEAD')).status,200);
 assert.equal((await request('second','/ew/pdfjs/pdf.min.mjs',null,'HEAD')).status,403);
 assert.equal((await request('second','/cad/pdfjs/other.mjs',null,'HEAD')).status,404);
 assert.equal((await request(null,'/cad/pdfjs/pdf.min.mjs',null,'HEAD')).status,302);
 db.prepare('UPDATE users SET permissions=? WHERE id=?').run(JSON.stringify({planning:'own',rails:'write',cad:'write',customers:'none'}),'first');
 assert.deepEqual(await start('first'),[]);
 session('first','one');assert.deepEqual(await start('first'),['cad','rails','workshopTemplates']);
 session('first','one');assert.deepEqual(await start('first'),[]);
 assert.deepEqual(await start('second'),[]);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM intro_tours').get().n,2);
});

test('every permitted chapter has help and contextual help respects the active tool, panel and access level',()=>{
 const p=Object.fromEntries(Object.keys(permissionLabels).map(k=>[k,'write']));
 const keys=introChapters({user:{role:'admin'},company:{},permissions:p});
 assert.equal(keys.length,Object.keys(tourPages).length);
 for(const key of keys){
  const url=new URL(tourPages[key][1],'https://example.org/');
  assert.equal(contextChapter(url.pathname.slice(1),url.hash,url.searchParams.get('section'),keys),key);
  assert.ok(tourSteps(key,p).length);
 }
 assert.equal(contextChapter('technik.html','#abb',null,['wires']),null);
 assert.deepEqual(introChapters({user:{role:'member',mustChangePassword:true},permissions:p,company:{}}),[]);
 assert.equal(tourSteps('cad',{cad:'read'}).length,1);
 assert.equal(tourSteps('planning',{planning:'own'}).length,1);
 assert.ok(!introChapters({user:{role:'member'},company:{},permissions:{rails:'read'}}).includes('workshopTemplates'));
});
