import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {randomBytes,createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,mkdirSync,writeFileSync,chmodSync,rmSync} from 'node:fs';
import {openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {digest,token} from '../server/security.mjs';
import {bexioSettings,bexioAPI} from '../server/bexio-api.mjs';
import {bexioWorker,quoteBody} from '../server/bexio-sync.mjs';
import {saleData} from '../server/bexio-queue.mjs';
import {quote,mockBexio} from './bexio-fixture.mjs';

const env={SCHALTBASE_BEXIO_CLIENT_ID:'fixture',SCHALTBASE_BEXIO_CLIENT_SECRET:'fixture-secret',SCHALTBASE_DRIVE_KEY:randomBytes(32).toString('base64')};
async function setup(t){
 let now=Date.now();
 const db=openDatabase(':memory:'),origin='http://127.0.0.1',headers={},f=mockBexio(),clock=()=>now;
 const settings=bexioSettings(env,f.fetch);
 const worker=bexioWorker({db,api:bexioAPI({db,settings,origin,clock}),clock});
 for(const id of ['a','b'])saveObject(db,'companies',{id,name:id,planId:'komplett',enabled:true,startsOn:'2000-01-01',endsOn:'2099-12-31',seats:5,profile:{}});
 for(const [id,c,role] of [['admin','a','admin'],['member','a','member'],['other','b','admin'],['dev',null,'developer']]){
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
    .run(id,c,id,id,role,JSON.stringify({offers:'write',orders:'write',customers:'read'}),'unused',new Date().toISOString());
  const sid=token();
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,c,'csrf',now+3600000,now);
  headers[id]={Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-User-Id':id,'X-Company-Id':c||'developer-dev','Content-Type':'application/json'};
 }
 const app=createApp({db,origin,clock,root:resolve(import.meta.dirname,'..'),bexio:settings});
 app.listen(0,'127.0.0.1');
 await once(app,'listening');
 t.after(async()=>{worker.close();await new Promise(r=>app.close(r));db.close();});
 const request=(path,body,role='admin',status=200,method=body?'POST':'GET',extra={})=>new Promise((ok,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:app.address().port,path:'/api'+path,method,headers:{Host:'127.0.0.1',Origin:origin,...headers[role],...extra}},res=>{
   const pieces=[];
   res.on('data',chunk=>pieces.push(chunk));
   res.on('end',()=>{
    try{
     const raw=Buffer.concat(pieces).toString();
     assert.ok([status].flat().includes(res.statusCode),path+' '+res.statusCode+' '+raw.slice(0,250));
     assert.doesNotMatch(raw,/fixture-secret|refresh-\d|access-\d|one-time-code/);
     ok(res.headers['content-type'].includes('application/json')?JSON.parse(raw):raw);
    }catch(e){reject(e);}
   });
  });
  req.on('error',reject);
  req.end(JSON.stringify(body));
 });
 const call=(action='',...args)=>request('/company/bexio'+(action?'/'+action:''),...args);
 const begin=async()=>{
  const {url}=await call('begin',{});
  const auth=new URL(url),state=auth.searchParams.get('state');
  assert.equal(auth.origin,'https://auth.bexio.com');
  assert.equal(auth.searchParams.get('redirect_uri'),origin+'/api/bexio-return');
  assert.doesNotMatch(auth.searchParams.get('scope'),/invoice|contact_edit/);
  const callback='/bexio-return?state='+state+'&code=one-time-code';
  assert.ok((await request(callback,undefined,'none')).includes('section=bexio#'+state));
  return {state,callback,auth};
 };
 const connect=async(status=200)=>{
  const {state}=await begin();
  await call('preview',{state});
  return call('confirm',{state,tax:9,mode:'plant'},'admin',status);
 };
 let revision=0;
 const save=async(...value)=>{
  const saved=await request('/records/offers/offers',{revision,value},'admin',200,'PUT');
  revision=saved.revision;
 };
 const advance=ms=>{now+=ms;};
 const tick=async(ms=3000)=>{advance(ms);await worker.tick();};
 const order=doc=>request('/company/orders',{offerId:doc.id,source:doc},'admin',[200,201]);
 const job=()=>db.prepare('SELECT * FROM bexio_jobs WHERE company_id=?').get('a');
 const link=()=>db.prepare('SELECT * FROM bexio_connections WHERE company_id=?').get('a');
 return {call,request,begin,connect,save,order,tick,job,link,db,f,advance,settings};
}

test('OAuth needs administrative consent for the bound session and company, with one-time PKCE and encrypted tokens',async t=>{
 const {call,request,begin,link,connect,f,settings}=await setup(t);
 assert.equal((await request('/session',undefined,'admin')).bexio.attention,false);
 assert.equal((await request('/session',undefined,'member')).bexio,undefined);
 await call('begin',{},'member',403);
 await request('/company/bexio/begin',{},'admin',403,'POST',{'X-CSRF-Token':'wrong'});
 await request('/bexio-return?state=unknown',undefined,'none',400);
 const {state,callback,auth}=await begin();
 await request(callback,undefined,'none',400);
 await call('preview',{state},'other',409);
 assert.equal((await call('preview',{state})).name,'SchaltBase Testbetrieb');
 assert.equal(f.lastGrant.get('code'),'one-time-code');
 assert.equal(createHash('sha256').update(f.lastGrant.get('code_verifier')).digest('base64url'),auth.searchParams.get('code_challenge'));
 assert.deepEqual(await call(),{connected:false});
 await call('preview',{state},'admin',409);
 const confirm={state,mode:'plant',tax:9};
 assert.equal((await call('confirm',confirm)).connected,true);
 await call('confirm',confirm,'admin',409);
 assert.doesNotMatch(link().secret,/refresh-1|access-1/);
 assert.throws(()=>settings.open({...link(),company_id:'b'}));
 assert.deepEqual(await call('',undefined,'other'),{connected:false});
 assert.deepEqual(await call('',undefined,'dev'),{connected:false});
 assert.equal((await call('disconnect',{})).connected,false);
 assert.equal(link().secret,null);
 f.remote=99;
 await connect(409);
 assert.equal(link().secret,null);
});

test('a saved quote is debounced, updated in place and converted to just one sales order on creation',async t=>{
 const {call,request,connect,save,order,tick,job,f}=await setup(t);
 const d=quote(),old=quote('older');
 old.number='OF-00999';
 await save(old);
 await connect();
 assert.equal(job(),undefined);
 d.customer='';
 await save(old,d);
 d.customer='Muster Elektro AG';
 const items=d.plants[0].parts[0].items.splice(0);
 await save(old,d);
 assert.equal(job(),undefined);
 d.plants[0].parts[0].items=items;
 await save(old,d);
 d.markup=20;
 await save(old,d);
 await tick(1500);
 assert.equal(f.quotes.size,0);
 await tick();
 assert.equal(job().status,'draft');
 assert.equal(f.quotes.size,1);
 const q=f.quotes.get(job().quote);
 assert.equal(q.total_net,'120.00');
 assert.doesNotMatch(JSON.stringify(f.calls),/Intern|SKU|markup|minutes|recipientAddress/);
 d.project='Erweiterung';d.discount=10;
 await save(old,d);
 await tick(300000);
 assert.equal(f.lastGrant.get('grant_type'),'refresh_token');
 assert.equal(job().status,'draft');
 assert.equal(q.total_net,'108.00');
 assert.equal(f.quotes.size,1);
 assert.match(q.title,/Erweiterung/);
 await request('/company/orders',{offerId:d.id,source:d},'admin',409);
 d.status='approved';
 await save(old,d);
 await tick();
 assert.equal(f.orders.length,0);
 const [one,two]=await Promise.all([order(d),order(d)]);
 assert.equal(one.id,two.id);
 await tick();
 assert.equal(job().status,'order');
 assert.equal(f.orders.length,1);
 assert.equal(f.orders[0].total_net,'108.00');
 assert.equal((await call()).jobs[0].sale,f.orders[0].document_nr);
 const path='/company/bexio?offer='+d.id+'&background=1';
 assert.deepEqual(await request(path),{status:'order',quote:q.document_nr,sale:f.orders[0].document_nr});
 assert.deepEqual(await request(path,undefined,'other'),{});
 await request(path,undefined,'member',403);
 d.discount=50;
 await save(old,d);
 await tick();
 assert.equal(f.orders.length,1);
 assert.equal(q.total_net,'108.00');
 assert.deepEqual(f.calls.filter(c=>c.path.endsWith('/order')),[{method:'POST',path:'/2.0/kb_offer/'+q.id+'/order',data:{}}]);
});

test('ambiguous match requires a choice and remembers it only for the same customer',async t=>{
 const {call,request,connect,save,tick,job,f}=await setup(t);
 await connect();
 const d=quote();
 f.contacts.push({...f.contacts[0],id:8,city:'Brugg'});
 await save(d);
 await tick();
 assert.equal(job().status,'match');
 assert.ok((await request('/session')).bexio.attention);
 const ref={id:d.id,ticket:job().ticket};
 await call('search',{...ref,term:'Muster'},'other',409);
 const hits=await call('search',{...ref,term:'Muster'});
 assert.equal(hits.contacts.length,2);
 assert.ok(!('mail' in hits.contacts[0]));
 await call('match',{...ref,contact:8});
 await tick();
 assert.equal(f.quotes.get(job().quote).contact_id,8);
 const next=quote('next');
 next.number='OF-01002';
 await save(d,next);
 await tick();
 assert.equal(f.quotes.size,2);
 assert.ok([...f.quotes.values()].every(q=>q.contact_id===8));
 assert.equal((await request('/session')).bexio.attention,false);
});


test('the net total after discount remains exact with either grouping',()=>{
 const d=quote();
 d.plants.push(structuredClone(d.plants[0]));
 d.plants[1].name='Unterverteilung';
 d.plants[1].parts[0].items[0].price=10.37;
 d.discount=12.3;
 const summary=saleData(d);
 assert.equal(summary.positions.reduce((s,p)=>s+p.value,0),summary.net);
 const body=quoteBody(summary,{mode:'total',currency:1,tax:{id:9,rate:8.1}},7,'test');
 assert.equal(body.positions.length,1);
 assert.equal(body.positions[0].unit_price,(summary.net/100).toFixed(2));
 assert.equal(saleData({...d,status:'cancelled'}),null);
});

test('external changes, incompatible tax rates and monetary differences block a conversion',async t=>{
 const {connect,call,save,tick,job,f,order}=await setup(t);
 await connect();
 const d=quote();
 d.vatRate=0;
 await save(d);
 await tick();
 assert.equal(job().status,'tax');
 assert.equal(f.quotes.size,0);
 d.vatRate=8.1;
 f.extra=1;
 await save(d);
 await tick();
 assert.equal(job().status,'difference');
 d.status='approved';
 await save(d);
 await order(d);
 await tick();
 assert.equal(job().status,'difference');
 assert.equal(f.orders.length,0);
 f.extra=0;
 const q=f.quotes.get(job().quote);
 q.positions[0].text='Edited outside';
 const retry=()=>call('retry',{id:d.id,ticket:job().ticket});
 await retry();await tick();
 assert.equal(job().status,'conflict');
 assert.equal(q.positions[0].text,'Edited outside');
 assert.equal(f.orders.length,0);
});

test('uncertain writes never auto-repeat on another save, retry or restart',async t=>{
 const {connect,call,save,tick,job,f,order,db}=await setup(t);
 await connect();
 const d=quote();
 d.status='approved';
 await save(d);
 await order(d);
 f.intercept=path=>{if(path.endsWith('/order'))throw Error('unavailable');};
 await tick();
 assert.equal(job().status,'verify');
 assert.equal(job().sending,'order');
 await call('retry',{id:d.id,ticket:job().ticket},'admin',409);
 await order(d);
 db.exec('UPDATE bexio_jobs SET due=0');
 await tick(100000);
 assert.equal(job().status,'verify');
 assert.equal(f.calls.filter(c=>c.path.endsWith('/order')).length,1);
});

test('retryable reads resume but disconnecting cancels pending transfers',async t=>{
 const {connect,call,save,tick,job,f}=await setup(t);
 await connect();
 const d=quote();
 await save(d);
 f.intercept=()=>new Response(null,{status:429});
 await tick();
 assert.equal(job().status,'limit');
 f.intercept=null;
 await tick(91000);
 assert.equal(job().status,'draft');
 d.markup=30;
 await save(d);
 await call('disconnect',{});
 await connect();
 await tick();
 assert.equal(job().status,'paused');
 assert.equal(f.quotes.get(job().quote).total_net,'100.00');
});

test('a changed draft during a pending create keeps its bexio id and uses the newer value',async t=>{
 const {connect,save,tick,job,f}=await setup(t);
 await connect();
 const d=quote();
 await save(d);
 f.intercept=async path=>{
  if(path==='/2.0/kb_offer'){
   d.markup=20;
   await save(d);
  }
 };
 await tick();
 assert.equal(job().status,'queued');
 await tick();
 assert.equal(job().status,'draft');
 assert.equal(f.quotes.size,1);
 assert.equal(f.quotes.get(job().quote).total_net,'120.00');
});

test('access token renewal failing before the write can safely resume',async t=>{
 const {connect,save,tick,job,f,settings,advance}=await setup(t);
 await connect();
 const d=quote();
 await save(d);
 f.intercept=async path=>{
  if(path.endsWith('/search')){
   advance(300000);
   settings.request=async()=>{throw Error('unavailable');};
  }
 };
 await tick();
 assert.equal(job().status,'network');
 assert.equal(job().sending,null);
 settings.request=f.fetch;
 f.intercept=null;
 await tick(61000);
 assert.equal(job().status,'draft');
 assert.equal(f.quotes.size,1);
});

test('Infomaniak reads only its own private client file and needs a token key',t=>{
 const dir=mkdtempSync(resolve(tmpdir(),'schaltbase-bexio-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const root=resolve(dir,'schaltbase.ch'),file=resolve(dir,'.schaltbase-cloud/bexio.env');
 const conf={APP_ORIGIN:'https://schaltbase.ch',SCHALTBASE_DRIVE_KEY:env.SCHALTBASE_DRIVE_KEY};
 mkdirSync(resolve(dir,'.schaltbase-cloud'));
 assert.equal(bexioSettings(conf,null,root),null);
 writeFileSync(file,"SCHALTBASE_BEXIO_CLIENT_ID='fixture'\nSCHALTBASE_BEXIO_CLIENT_SECRET='fixture-secret'\n",{mode:0o600});
 assert.equal(bexioSettings({...conf,APP_ORIGIN:'http://localhost'},null,root),null);
 assert.equal(bexioSettings({APP_ORIGIN:conf.APP_ORIGIN},null,root),null);
 assert.equal(bexioSettings(conf,null,root).id,env.SCHALTBASE_BEXIO_CLIENT_ID);
 assert.equal(bexioSettings(conf,null,root).secret,env.SCHALTBASE_BEXIO_CLIENT_SECRET);
 chmodSync(file,0o644);
 assert.equal(bexioSettings(conf,null,root),null);
});

test('revoking the connection during the contact lookup prevents a later write',async t=>{
 const {connect,call,save,tick,f,job}=await setup(t);
 await connect();
 await save(quote());
 f.intercept=async path=>{
  if(path.endsWith('/search'))await call('disconnect',{});
 };
 await tick();
 assert.equal(job().status,'paused');
 assert.equal(f.quotes.size,0);
 assert.deepEqual(await call(),{connected:false});
});
