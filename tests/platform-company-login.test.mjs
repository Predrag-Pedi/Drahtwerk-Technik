import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {resolve} from 'node:path';
import {openDatabase,saveObject,object,publicUser} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {digest,passwordHash,token} from '../server/security.mjs';
import {suggestPrefix,namePart,validPrefix,validLoginPart,nextLoginPart,migrationRows} from '../platform/login-names.mjs';

const day=24*60*60*1000,minute=60*1000;
const password=token();
let hash;
test.before(async()=>{hash=await passwordHash(password);});

test('short company codes, accented names and duplicate suggestions',()=>{
 assert.equal(suggestPrefix('SchaltBase Demo AG'),'sbd');
 assert.equal(suggestPrefix('Bühler GmbH'),'bueh');
 assert.equal(namePart("André Müller d’Avila"),'andre.mueller.davila');
 assert.equal(namePart('Dražen Noël'),'drazen.noel');
 for(const code of ['','a','abcdefg1234','ab.cd','a b','a_b','äz'])assert.equal(validPrefix(code),false);
 assert.ok(validPrefix('ab')&&validPrefix('a123456789'));
 for(const part of ['.vor.nach','a..b','name@site.ch','a','a.','a.b.'])assert.ok(!validLoginPart(part,'ab'));
 const max=nextLoginPart('sbd','leo.'+'a'.repeat(120),new Set());
 assert.equal(max.length,60);
 assert.ok(validLoginPart(max,'sbd'));
 const next=nextLoginPart('sbd',max,new Set(['sbd.'+max]));
 assert.equal(next.length,60);assert.ok(next.endsWith('2'));
 const users=[
  {id:'1',companyId:'a',login:'max.mueller',name:'Max Müller'},
  {id:'2',companyId:'a',login:'other@example.test',name:'Max Müller',enabled:false},
  {id:'3',companyId:'b',login:'max.max.mueller2',name:'Existing User'},
  {id:'4',companyId:'a',login:'dev',role:'developer'},
  {id:'5',companyId:'a',login:'max.test.person',name:'Test Person'}
 ];
 assert.deepEqual(migrationRows({id:'a'},'max',users).map(r=>r.part),['max.mueller','max.mueller3','test.person']);
});

async function fixture(t){
 const db=openDatabase(':memory:');
 let now=Date.now();
 const company={id:'alpha',name:'Alpha',enabled:true,planId:'komplett',startsOn:'2020-01-01',endsOn:'2099-12-31',seats:10,profile:{name:'Alpha AG'}};
 saveObject(db,'companies',company);
 saveObject(db,'companies',{...company,id:'beta',name:'Beta',loginPrefix:'bt'});
 function add(id,companyId,login,name,role='member',enabled=1){
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,enabled,must_change,created_at) VALUES (?,?,?,?,?,?,?,?,0,?)')
   .run(id,companyId,login,name,role,'{"planning":"read"}',hash,enabled,new Date(now).toISOString());
 }
 add('dev',null,'developer@example.test','Operator','developer');
 add('a','alpha','anna.mueller','Anna Müller','admin');
 add('b','alpha','ben@example.test','Ben Muster');
 add('c','alpha','disabled','Anna Müller','member',0);
 add('d','beta','bt.anna.mueller','Anna Müller','admin');
 const server=createApp({db,root:resolve(import.meta.dirname,'..'),origin:'https://example.test',clock:()=>now});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));db.close();});
 function request(path,method='GET',body,auth={}){
  return new Promise((resolve,reject)=>{
   const req=http.request({hostname:'127.0.0.1',port:server.address().port,path,method,
    headers:{Host:'example.test',Origin:'https://example.test','Content-Type':'application/json',...auth}},res=>{
    const chunks=[];
    res.on('data',b=>chunks.push(b));
    res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(Buffer.concat(chunks).toString()),cookie:res.headers['set-cookie']?.[0]}));
   });
   req.on('error',reject);
   req.end(body===undefined?undefined:JSON.stringify(body));
  });
 }
 const sid=token(),dev={Cookie:'__Host-session='+sid,'X-CSRF-Token':'abc'};
 db.prepare("INSERT INTO sessions VALUES (?, 'dev',NULL,'abc',?,?)").run(digest(sid),now+day,now);
 const login=(identifier,remember,pw=password)=>request('/api/login','POST',{identifier,password:pw,remember});
 const session=auth=>request('/api/session','GET',undefined,auth);
 async function signIn(identifier,remember){
  const r=await login(identifier,remember);
  assert.equal(r.status,200,JSON.stringify(r.data));
  const auth={Cookie:r.cookie.split(';')[0]};
  const s=await session(auth);assert.equal(s.status,200);
  return {auth:{...auth,'X-CSRF-Token':s.data.csrf,'X-User-Id':s.data.user.id,'X-Company-Id':s.data.company.id},cookie:r.cookie,data:s.data};
 }
 const users=()=>db.prepare('SELECT * FROM users ORDER BY email').all().map(publicUser);
 const save=(body,auth=dev)=>request('/api/admin/companies','POST',body,auth);
 const preview=prefix=>{
  const current=object(db,'companies','alpha');
  return {...current,loginPrefix:prefix,previousLoginPrefix:current.loginPrefix||'',loginChanges:migrationRows(current,prefix,users())};
 };
 return {db,dev,company,add,request,login,session,signIn,users,save,preview,advance:ms=>now+=ms};
}

test('explicit conversion is atomic, tenant-scoped and rejects outdated proposals',async t=>{
 const f=await fixture(t),{db,company,save,preview}=f;
 const {auth}=await f.signIn('BEN@example.test',true);
 const {auth:admin}=await f.signIn('anna.mueller');
 const initial=f.users();
 const next=preview('al');
 assert.equal((await save(next,admin)).status,403);
 assert.equal((await save({...company,loginPrefix:'al'})).status,409);
 assert.equal((await save({...next,loginPrefix:'BT'})).status,409);
 assert.equal((await save({...next,loginPrefix:'abc12345678'})).status,400);
 const duplicate=structuredClone(next);
 duplicate.loginChanges[2].part=duplicate.loginChanges[0].part;
 assert.equal((await save(duplicate)).status,409);
 const foreign=structuredClone(next);
 foreign.loginChanges[0].id='d';
 assert.equal((await save(foreign)).status,409);
 assert.deepEqual(f.users(),initial);
 assert.equal((await f.session(auth)).status,200);
 f.add('e','alpha','new.person','New Person');
 assert.equal((await save(next)).status,409);
 assert.equal(object(db,'companies',company.id).loginPrefix,undefined);
 const update=preview('al');
 const saved=await save({...update,loginPrefix:'AL'});
 assert.equal(saved.status,200,JSON.stringify(saved.data));
 assert.equal(saved.data.loginPrefix,'al');
 const users=Object.fromEntries(f.users().map(u=>[u.id,u]));
 assert.equal(users.a.login,'al.anna.mueller');
 assert.equal(users.c.login,'al.anna.mueller2');
 assert.equal(users.c.enabled,false);
 assert.equal(users.b.login,'al.ben.muster');
 assert.equal(users.b.email,'ben@example.test');
 assert.equal(users.d.login,'bt.anna.mueller');
 assert.equal(users.dev.login,'developer@example.test');
 assert.equal((await f.session(auth)).status,401);
 assert.equal((await f.session(admin)).status,401);
 assert.equal(db.prepare('SELECT COUNT(*) n FROM remembered_sessions').get().n,0);
 assert.equal((await f.login('ben@example.test')).status,401);
 const fresh=await f.signIn('Al.Ben.Muster',true);
 assert.equal(fresh.data.user.id,'b');
 assert.deepEqual(fresh.data.user.permissions,{planning:'read'});
 assert.equal((await save({...company,name:'Renamed'})).data.loginPrefix,'al');
 assert.equal((await f.session(fresh.auth)).status,200);
 assert.equal((await save({...company,loginPrefix:''})).status,400);
 assert.equal((await save(preview('abc1234567'))).status,200);
 assert.equal(f.users().find(u=>u.id==='b').login,'abc1234567.ben.muster');
 assert.equal((await f.session(fresh.auth)).status,401);
 assert.equal((await save(update)).status,409);
});

test('new company and accounts enforce the saved prefix and operator permission',async t=>{
 const f=await fixture(t);
 const body={...f.company,id:undefined,name:'New'};
 assert.equal((await f.save(body)).status,400);
 assert.equal((await f.save({...body,loginPrefix:'BT'})).status,409);
 const result=await f.save({...body,loginPrefix:'NEW'});
 assert.equal(result.status,200);
 const params={name:'New Person',role:'member',companyId:result.data.id,permissions:{},loginPrefix:'new',loginPart:'New.Person'};
 const create=extra=>f.request('/api/admin/users','POST',{...params,...extra},f.dev);
 assert.equal((await create({loginPrefix:'wrong'})).status,409);
 assert.equal((await create({loginPart:undefined,identifier:'unprefixed.user'})).status,400);
 assert.equal((await create({loginPart:'some@example.test'})).status,400);
 const added=await create({});
 assert.equal(added.status,201);assert.equal(added.data.user.login,'new.new.person');
 assert.equal((await create({loginPart:'new.person'})).status,409);
 const first=await f.login('new.new.person',true,added.data.temporaryPassword);
 assert.equal(first.status,200);assert.ok(first.data.mustChangePassword);
 assert.doesNotMatch(first.cookie,/Max-Age/);
 const admin=await f.signIn('bt.anna.mueller',true);
 const edit=(extra,auth=f.dev)=>f.request('/api/admin/users/d/login','PATCH',{companyId:'beta',loginPrefix:'bt',previous:'bt.anna.mueller',loginPart:'anne.mueller',...extra},auth);
 assert.equal((await edit({},admin.auth)).status,403);
 assert.equal((await edit({companyId:'alpha'})).status,409);
 assert.equal((await edit({previous:'old.name'})).status,409);
 assert.equal((await f.session(admin.auth)).status,200);
 assert.equal((await edit({})).status,200);
 assert.equal((await f.session(admin.auth)).status,401);
 assert.equal(f.users().find(u=>u.id==='d').login,'bt.anne.mueller');
 assert.equal((await f.request('/api/admin/users/dev/login','PATCH',{},f.dev)).status,404);
});

test('remember is opt-in, absolute for 30 days, and never granted by a truthy string',async t=>{
 const f=await fixture(t);
 const normal=await f.signIn('anna.mueller','true');
 assert.doesNotMatch(normal.cookie,/Max-Age|Expires/i);
 const long=await f.signIn('ben@example.test',true);
 assert.match(long.cookie,/^__Host-session=.*; Path=\/; HttpOnly; SameSite=Strict; Max-Age=2592000; Secure$/);
 const originalEnd=long.data.expiresAt;
 f.advance(30*minute);
 assert.equal((await f.session(normal.auth)).status,401);
 f.advance(day);
 const other=await f.signIn('bt.anna.mueller');
 assert.doesNotMatch(other.cookie,/Max-Age|Expires/i);
 assert.equal((await f.session(long.auth)).status,200);
 f.advance(29*day-30*minute-1);
 assert.equal((await f.session(long.auth)).data.expiresAt,originalEnd);
 f.advance(1);
 assert.equal((await f.session(long.auth)).status,401);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM remembered_sessions').get().n,0);
});

test('only a successful login replaces a session, including remembered browsers',async t=>{
 const f=await fixture(t),one=await f.signIn('anna.mueller',true);
 assert.equal((await f.login('anna.mueller',true,'incorrect')).status,401);
 assert.equal((await f.session(one.auth)).status,200);
 const two=await f.signIn('anna.mueller',true);
 assert.equal((await f.session(one.auth)).data.reason,'replaced');
 assert.equal((await f.request('/api/logout','POST',{},one.auth)).status,401);
 assert.equal((await f.session(two.auth)).status,200);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM remembered_sessions').get().n,1);
 const logout=await f.request('/api/logout','POST',{},two.auth);
 assert.equal(logout.status,200);assert.match(logout.cookie,/Max-Age=0/);
 const three=await f.signIn('anna.mueller',true);
 const change=await f.request('/api/password','POST',{currentPassword:password,password:token()},three.auth);
 assert.equal(change.status,200);assert.equal((await f.session(three.auth)).status,401);
 assert.equal(f.db.prepare('SELECT COUNT(*) n FROM remembered_sessions').get().n,0);
});

test('simultaneous logins leave one session, status checks never keep it alive',async t=>{
 const f=await fixture(t);
 const logins=await Promise.all([f.login('anna.mueller'),f.login('anna.mueller')]);
 const results=await Promise.all(logins.map(r=>f.session({Cookie:r.cookie.split(';')[0]})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,401]);
 const i=results.findIndex(r=>r.status===200);
 const auth={Cookie:logins[i].cookie.split(';')[0],'X-CSRF-Token':results[i].data.csrf};
 const poll=()=>f.request('/api/session/status','GET',undefined,auth);
 f.advance(29*minute);assert.equal((await poll()).data.current,true);
 f.advance(minute);assert.equal((await poll()).status,401);
});

test('only managers can end sessions in their own company without deactivating the account',async t=>{
 const f=await fixture(t),admin=await f.signIn('anna.mueller'),user=await f.signIn('ben@example.test',true),other=await f.signIn('bt.anna.mueller');
 const end=(id,actor)=>f.request('/api/company/users/'+id+'/session','DELETE',undefined,actor.auth);
 const list=await f.request('/api/company/users','GET',undefined,admin.auth);
 assert.equal(list.data.find(u=>u.id==='b').session.remembered,true);
 assert.equal(JSON.stringify(list.data).includes(user.data.csrf),false);
 assert.equal((await end('a',user)).status,403);
 assert.equal((await end('a',admin)).status,403);
 assert.equal((await end('d',admin)).status,404);
 assert.equal((await end('b',admin)).status,200);
 assert.equal((await f.session(user.auth)).data.reason,'admin');
 assert.equal((await f.session(other.auth)).status,200);
 assert.equal((await f.login('ben@example.test')).status,200);
});

test('developer publishes only validated public terms and stale edits fail',async t=>{
 const f=await fixture(t),manager=await f.signIn('anna.mueller');
 const get=async()=>(await f.request('/api/pricing')).data;
 const put=(data,auth=f.dev)=>f.request('/api/admin/pricing','PUT',data,auth);
 const initial=await get();
 assert.equal((await put(initial,manager.auth)).status,403);
 assert.equal((await put(initial,{Cookie:f.dev.Cookie})).status,403);
 assert.equal((await put({...initial,extra:-12})).status,400);
 assert.equal((await put({...initial,discount:13,privateNotes:'secret'})).status,200);
 assert.equal((await put(initial)).status,409);
 const publicData=await get();
 assert.equal(publicData.discount,13);
 assert.deepEqual(Object.keys(publicData),Object.keys(initial));
 assert.doesNotMatch(JSON.stringify(publicData),/secret|alpha|beta|@example/);
});

test('company package snapshots set seats and permissions, immune to repricing and unrelated edits',async t=>{
 const f=await fixture(t),prices=(await f.request('/api/pricing')).data;
 const choice={packageId:'workshop',revision:prices.revision,users:7,annual:true,modules:['offers'],total:1};
 const saved=await f.save({...f.company,subscription:choice,seats:888});
 assert.equal(saved.status,200);assert.equal(saved.data.seats,9);
 const read=async()=>(await f.request('/api/admin','GET',undefined,f.dev)).data.subscriptions[0].terms;
 const terms=await read();
 assert.equal(terms.total,65880);assert.equal(terms.seats,9);assert.equal(terms.modules.includes('offers'),false);
 const a=await f.signIn('anna.mueller');
 assert.equal(a.data.permissions.orders,'none');assert.equal(a.data.permissions.planning,'write');
 assert.equal(a.data.plan.total,undefined);assert.equal(a.data.company.subscription,undefined);
 prices.packages[0].price=1200;prices.packages[0].modules=['offers'];
 assert.equal((await f.request('/api/admin/pricing','PUT',prices,f.dev)).status,200);
 assert.equal((await f.save({...saved.data,name:'Update'})).status,200);
 assert.equal((await f.save({...saved.data,seats:50})).status,400);
 assert.equal((await f.save({...saved.data,subscription:choice})).status,409);
 assert.deepEqual(await read(),terms);
 assert.equal((await f.session(a.auth)).data.permissions.orders,'none');
 assert.equal((await f.save({...saved.data,subscription:{...choice,revision:2,packageId:'custom',modules:['offers','reports']}})).status,200);
 const current=await f.session(a.auth);
 assert.equal(current.data.permissions.orders,'write');assert.equal(current.data.permissions.planning,'none');
 assert.equal((await f.save({...saved.data,previousPlanId:saved.data.planId})).status,409);
 assert.equal((await f.save({...f.company,planId:'basis',seats:1})).status,409);
 assert.equal((await read()).packageId,'custom');
});
