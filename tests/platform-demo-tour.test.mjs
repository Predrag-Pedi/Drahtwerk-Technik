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
import {submitDemo} from '../platform/demo-request.mjs';
import {demoMailer} from '../server/demo-mail.mjs';
import {setupForCompany} from '../platform/new-permissions.mjs';
import {helpContext,tourPages} from '../platform/tour-model.mjs';
import {tourSteps} from '../platform/tour-steps.mjs';

async function setup(t,sendDemo=null){
 const db=openDatabase(':memory:'),origin='http://localhost',headers={};
 const app=createApp({db,origin,sendDemo,root:resolve(import.meta.dirname,'..')});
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
  const body=payload?JSON.stringify(payload):undefined;
  // Node does not add a Content-Length header to DELETE requests automatically.
  const length=body?{'Content-Length':Buffer.byteLength(body)}:{};
  const req=http.request({hostname:'127.0.0.1',port:app.address().port,path,method,
   headers:{Host:'localhost',Origin:origin,'Content-Type':'application/json',...length,...headers[id]}},res=>{
    let raw='';res.setEncoding('utf8');res.on('data',chunk=>raw+=chunk);
    res.on('end',()=>done({status:res.statusCode,data:raw&&res.headers['content-type']?.startsWith('application/json')?JSON.parse(raw):null}));
   });
  req.on('error',reject);req.end(body);
 });
 return {db,request,session,user};
}

test('demo dates include both ends',()=>{
 assert.equal(demoEnd('2026-12-31'),'2027-01-13');
 assert.equal(demoEnd('2028-02-28',2),'2028-02-29');
 assert.equal(demoEnd('2027-03-28',1),'2027-03-28');
 assert.equal(demoEnd('2026-12-31',30),'2027-01-29');
 assert.equal(demoEnd('2026-12-31',0),'');
});
const form={company:'SchaltBase Demo',email:'test@example.org',message:'Werkstatt & Büro\n6 Personen'};
const endpoint='/api/demo-requests',inbox='/api/admin/demo-requests';

test('the public demo form only confirms an acknowledged POST and never opens a mail client',async()=>{
 let calls=0;
 await submitDemo({...form,company:'  '+form.company+' ',to:'other@example.org'},async (url,options)=>{
  calls++;
  assert.equal(url,endpoint);
  assert.equal(options.method,'POST');
  assert.equal(options.credentials,'omit');
  assert.deepEqual(JSON.parse(options.body),form);
  return {response:{ok:true},result:{ok:true}};
 });
 assert.equal(calls,1);
 await assert.rejects(submitDemo(form,async()=>({response:{ok:true},result:{}})));
 await assert.rejects(submitDemo(form,async()=>({response:{ok:false,status:429},result:{}})),{status:429});
});

test('only the configured sender and the fixed info mailbox are used for the envelope',async()=>{
 assert.equal(demoMailer({}),null);
 let mail,config;
 const send=demoMailer({SCHALTBASE_DEMO_SMTP_PASSWORD:'example',SCHALTBASE_DEMO_SMTP_USER:'site@example.org'},options=>{
  config=options;
  return {async sendMail(data){mail=data;return {accepted:data.envelope.to};}};
 });
 await send({...form,message:'&bcc=wrong@example.org\n'+form.message});
 assert.equal(config.secure,true);
 assert.equal(config.port,465);
 assert.equal(config.host,'mail.infomaniak.com');
 assert.deepEqual(mail.envelope,{from:'site@example.org',to:['info@schaltbase.ch']});
 assert.equal(mail.replyTo.address,form.email);
 assert.equal(mail.to.address,'info@schaltbase.ch');
 assert.ok(mail.text.includes(form.company)&&mail.text.includes(form.message));
 assert.equal(mail.html,undefined);
 const rejected=demoMailer({SCHALTBASE_DEMO_SMTP_PASSWORD:'example'},()=>({sendMail:async()=>({accepted:[]})}));
 await assert.rejects(rejected(form));
});

test('a public request is saved before delivery, only once, without creating accounts or accepting recipients',async t=>{
 const deliveries=[];
 let release;
 const {db,request}=await setup(t,async row=>{
  deliveries.push(row);await new Promise(done=>{release=done;});
 });
 const payload={...form,to:'other@example.org',cc:'wrong@example.org'};
 const first=await request(null,endpoint,payload);
 assert.equal(first.status,202);
 assert.deepEqual(first.data,{ok:true});
 assert.equal((await request(null,endpoint,payload)).status,202);
 assert.equal(deliveries.length,1);
 assert.deepEqual({...deliveries[0]},form);
 assert.equal(db.prepare('SELECT count(*) AS n FROM users').get().n,1);
 assert.equal(db.prepare('SELECT count(*) AS n FROM companies').get().n,0);
 const [row]=(await request('dev',inbox)).data.rows;
 assert.equal(row.sending,1);
 assert.equal((await request('dev',inbox+'/'+row.id,{})).status,409);
 assert.equal((await request('dev',inbox+'/'+row.id,{},'DELETE')).status,409);
 release();
 await new Promise(done=>setImmediate(done));
 assert.equal((await request('dev',inbox)).data.total,0);
});

test('mail outage keeps requests in developer scope until a successful retry',async t=>{
 let attempts=0;
 const {request,db,user}=await setup(t,async()=>{if(++attempts===1)throw Error('Service unavailable');});
 saveObject(db,'companies',{id:'one',planId:demoPlan.id,enabled:true,seats:5,startsOn:'2001-01-01',endsOn:'2099-01-01'});
 user('owner','one','admin',{});
 user('staff','one','member',{});
 assert.equal((await request(null,endpoint,form)).status,202);
 assert.equal((await request(null,inbox)).status,401);
 const {data}=await request('dev',inbox);
 assert.equal(data.rows[0].message,form.message);
 assert.equal(data.rows[0].sending,0);
 const id=inbox+'/'+data.rows[0].id;
 for(const role of ['owner','staff']){
  assert.equal((await request(role,inbox)).status,403);
  assert.equal((await request(role,inbox+'?count=1')).status,403);
  assert.equal((await request(role,id,{})).status,403);
  assert.equal((await request(role,id,{},'DELETE')).status,403);
 }
 assert.deepEqual((await request('dev',inbox+'?count=1')).data,{total:1});
 assert.equal((await request('dev',id,{})).status,200);
 assert.equal(attempts,2);
 assert.equal((await request('dev',inbox)).data.total,0);
});

test('without SMTP credentials the developer can still process an enquiry, and spam is limited',async t=>{
 const {request}=await setup(t);
 for(const invalid of [{company:'  '},{message:''},{company:'x'.repeat(101)},{message:'x'.repeat(701)},
  {email:'bad'},{email:'x@example.org\r\nCc: other@example.org'},{email:'x@example.org,other@example.org'}]){
  assert.equal((await request(null,endpoint,{...form,...invalid})).status,400);
 }
 for(let i=0;i<4;i++)assert.equal((await request(null,endpoint,{...form,message:String(i)})).status,202);
 assert.equal((await request(null,endpoint,form)).status,429);
 const {data}=await request('dev',inbox);
 assert.equal(data.configured,false);
 assert.equal(data.total,4);
 const id=inbox+'/'+data.rows[0].id;
 assert.equal((await request('dev',id,{})).status,503);
 assert.equal((await request('dev',id,{},'DELETE')).status,200);
 assert.equal((await request('dev',inbox)).data.total,3);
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

test('follow-up stays platform-only after SMTP, supports notes and creates a linked trial atomically',async t=>{
 const {db,user,request}=await setup(t,async()=>{});
 const {swissDay}=await import('../platform/model.mjs');
 await request(null,endpoint,form);
 assert.equal((await request('dev',inbox)).data.total,0);
 const all=async query=>(await request('dev',inbox+'?all=1&'+query)).data;
 const row=(await all('q=schaltbase&stage=new')).rows[0];
 assert.ok(row.sent_at);
 const path=inbox+'/'+row.id;
 assert.equal((await request('dev',path,{})).status,409);
 const note={progress:'contacted',notes:'Termin vereinbart',revision:0};
 assert.equal((await request('dev',path,{...note,progress:'other'},'PUT')).status,400);
 assert.equal((await request('dev',path,note,'PUT')).status,200);
 assert.equal((await request('dev',path,note,'PUT')).status,409);
 assert.equal((await all('stage=contacted')).rows[0].notes,note.notes);
 assert.equal((await all('stage=new')).total,0);
 const setupCompany='/api/admin/companies',startsOn=swissDay();
 const company={planId:demoPlan.id,name:'Beispiel',loginPrefix:'test',enabled:true,startsOn,endsOn:demoEnd(startsOn,3),seats:4};
 const create=revision=>request('dev',setupCompany,{...company,demoRequest:{id:row.id,revision}});
 assert.equal((await create(0)).status,409);
 assert.equal(db.prepare("SELECT count(*) n FROM companies WHERE data ->> '$.loginPrefix'='test'").get().n,0);
 const saved=await create(1);
 assert.equal(saved.status,200);
 assert.equal((await all('stage=active')).rows[0].company_id,saved.data.id);
 assert.deepEqual((await request('dev',inbox+'?overview=1')).data,{total:0,expiring:1});
 user('owner',saved.data.id,'admin',{});
 assert.equal((await request('owner',path,note,'PUT')).status,403);
 assert.equal((await request('owner',inbox+'?all=1')).status,403);
 assert.doesNotMatch(JSON.stringify((await request('owner','/api/session')).data),/Termin vereinbart/);
 assert.equal((await request('dev',setupCompany,{...saved.data,planId:'komplett'})).status,200);
 const customer=(await all('stage=customer')).rows[0];
 assert.equal(customer.notes,note.notes);
 assert.equal((await request('dev',path,{revision:customer.revision},'DELETE')).status,200);
 assert.ok(object(db,'companies',saved.data.id));
 assert.equal((await all('')).total,0);
});

test('trial warnings count Swiss calendar days inclusively across the spring clock change',async()=>{
 const {trialDays,endingSoon}=await import('../platform/demo-model.mjs');
 const c={planId:demoPlan.id,enabled:true,startsOn:'2026-03-01',endsOn:'2026-03-30'};
 assert.equal(trialDays(c,'2026-03-28'),3);
 assert.equal(trialDays(c,c.endsOn),1);
 assert.equal(trialDays({...c,enabled:false},c.endsOn),null);
 assert.equal(trialDays({...c,planId:'komplett'},c.endsOn),null);
 assert.equal(endingSoon(trialDays(c,'2026-03-31')),false);
 assert.equal(endingSoon(3),true);
});
