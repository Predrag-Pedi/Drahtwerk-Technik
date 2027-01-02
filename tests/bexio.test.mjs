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
import {compareTotals} from '../server/bexio-rounding.mjs';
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
 const begin=async(deliveries=false)=>{
  const {url}=await call('begin',{deliveries});
  const auth=new URL(url),state=auth.searchParams.get('state');
  assert.equal(auth.origin,'https://auth.bexio.com');
  assert.equal(auth.searchParams.get('redirect_uri'),origin+'/api/bexio-return');
  assert.doesNotMatch(auth.searchParams.get('scope'),/invoice|contact_edit/);
  assert.doesNotMatch(auth.searchParams.get('scope'),/\b(?:file|inbox)/);
  assert.equal(auth.searchParams.get('scope').split(' ').includes('kb_delivery_edit'),deliveries);
  const callback='/bexio-return?state='+state+'&code=one-time-code';
  assert.ok((await request(callback,undefined,'none')).includes('section=bexio#'+state));
  return {state,callback,auth};
 };
 const connect=async(status=200,deliveries=false)=>{
  const {state}=await begin(deliveries);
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
 assert.equal(q.kb_item_status_id,1);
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
 assert.equal(q.kb_item_status_id,3);
 assert.deepEqual(conversions(f),['issue','accept','order']);
 assert.deepEqual(f.calls.filter(c=>c.path.endsWith('/order')),[{method:'POST',path:'/2.0/kb_offer/'+q.id+'/order',
  data:{positions:[{id:q.positions[0].id,type:'KbPositionCustom',amount:1}]}}]);
});

const conversions=f=>f.calls.filter(c=>c.method==='POST'&&/\/(issue|accept|order|send|invoice|mark_as_sent)$/.test(c.path))
 .map(c=>c.path.split('/').at(-1));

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

test('rounding is a signed CHF adjustment to the nearest five Rappen, never a tolerance',()=>{
 for(const [net,gross,actual,vat,delta] of [
  [9854,10652,10650,'7.9817',-0.02],[9855,10653,10655,'7.9826','0.020000'],
  [9856,10654,10655,'7.9834',0.01],[9862,10661,10660,'7.9882',-0.01],
  [9855,10653,10655,'7.9826',0.01745]
 ]){
  const result=compareTotals({total_net:(net/100).toFixed(6),total:(actual/100).toFixed(6),
   total_taxes:vat,taxs:[{percentage:'8.10',value:vat}],total_rounding_difference:delta},{net,gross,vat:8.1});
  assert.deepEqual(result,{kind:'rounding',expected:gross,actual});
 }
 const data={net:9855,gross:10653,vat:8.1};
 const doc={total_net:'98.55',total:'106.55',total_taxes:'7.9826',total_rounding_difference:0.02};
 assert.equal(compareTotals({...doc,total:'106.530000',total_rounding_difference:0},data),null);
 for(const bad of [
  {total_net:'98.551'},{total_net:''},{total_taxes:'8.00'},{total_taxes:null},{total_taxes:'invalid'},
  {taxs:[{percentage:'7.70',value:'7.9826'}]},{taxs:[{percentage:'8.10',value:'8.00'}]},
  {total_rounding_difference:undefined},{total_rounding_difference:0},
  {total_rounding_difference:-0.02},{total_rounding_difference:0.01},{total_rounding_difference:'0.02 CHF'},
  {total:'106.54',total_rounding_difference:0.01},{total:'106.50',total_rounding_difference:-0.03},
  {total:'106.5501'},{total:undefined}
 ]){
  const diff=compareTotals({...doc,...bad},data);
  assert.ok(diff&&diff.kind!=='rounding',JSON.stringify(bad));
 }
});

// Keep the existing mock's independent amounts, and model fields returned by
// bexio for a CHF quotation and its converted order, including sub-cent VAT.
function roundedResponses(settings,f){
 const fields={total:'106.550000',total_taxes:'7.9826',total_rounding_difference:0.02};
 settings.request=async(url,opts)=>{
  const res=await f.fetch(url,opts);
  if(!res.ok||!url.includes('/kb_offer')||/\/(issue|accept)$/.test(url))return res;
  const doc=await res.json();
  const {sale,...amounts}=fields;
  return Response.json({...doc,...amounts,...(url.endsWith('/order')?sale:{})},{status:res.status});
 };
 return fields;
}
async function pendingOrder(t){
 const api=await setup(t);
 const {settings,f,connect,save,tick,order,job,call}=api;
 const fields=roundedResponses(settings,f),d=quote();
 d.plants[0].parts[0].items[0].price=98.55;
 await connect();
 await save(d);await tick();
 const draft=(await call()).jobs[0];
 d.status='approved';
 await save(d);await order(d);await tick();
 const ref={id:d.id,ticket:job().ticket,expected:10653,actual:10655};
 return {...api,draft,fields,d,ref};
}

test('CHF rounding requires individual consent for the pending order and reuses the linked quote on retry',async t=>{
 const {f,call,tick,job,db,draft,d,ref,order}=await pendingOrder(t);
 const amounts={kind:'rounding',expected:10653,actual:10655};
 assert.equal(draft.status,'draft');
 assert.deepEqual(draft.comparison,amounts);
 assert.equal(job().status,'rounding');
 assert.equal(f.orders.length,0);
 const quoteId=job().quote,orderId=job().order_id;
 // Existing installations retain their failed job, ids and original snapshot.
 db.prepare("UPDATE bexio_jobs SET status='difference',comparison=NULL WHERE offer_id=?").run(d.id);
 await call('retry',{id:d.id,ticket:ref.ticket});
 await tick();
 await tick(120000);
 const current=(await call()).jobs[0];
 assert.deepEqual(current.comparison,amounts);
 assert.equal(current.status,'rounding');
 assert.equal(current.ordered,1);
 assert.equal(f.orders.length,0);
 assert.deepEqual(conversions(f),[]);
 await call('confirm-rounding',ref,'admin',409);
 ref.ticket=current.ticket;
 await call('retry',ref,'admin',409);
 await call('confirm-rounding',ref,'other',409);
 await call('confirm-rounding',ref,'member',403);
 await call('confirm-rounding',{...ref,actual:10654},'admin',409);
 await call('confirm-rounding',{...ref,expected:10655},'admin',409);
 await call('confirm-rounding',ref);
 await call('confirm-rounding',ref,'admin',409);
 await tick();await tick();
 await order(d);await tick();
 assert.equal(job().status,'order');
 assert.equal(job().quote,quoteId);
 assert.equal(job().order_id,orderId);
 assert.deepEqual((await call()).jobs[0].comparison,amounts);
 assert.equal(f.quotes.size,1);
 assert.equal(f.orders.length,1);
 assert.equal(f.calls.filter(c=>c.path.endsWith('/order')).length,1);
 assert.deepEqual(conversions(f),['issue','accept','order']);
 assert.equal(db.prepare("SELECT actor FROM audit WHERE action='bexio.rounding.confirmed'").get().actor,'admin');
 assert.equal(saleData(d).gross,10653);
});

test('approval rechecks VAT, prices and the recorded adjustment before conversion',async t=>{
 for(const [name,change,reason] of [
  ['VAT amount',(_,fields)=>fields.total_taxes='8.00','difference'],
  ['VAT rate',q=>q.positions[0].tax_value='7.70','difference'],
  ['net',(_,fields)=>fields.total_net='98.56','difference'],
  ['sub-cent price',q=>q.positions[0].unit_price='98.551','difference'],
  ['quantity',q=>q.positions[0].amount='2.0','conflict'],
  ['missing adjustment',(_,fields)=>delete fields.total_rounding_difference,'difference'],
  ['changed gross',(_,fields)=>fields.total='106.53','conflict'],
  ['different quote number',q=>q.document_nr='AN-99999','rounding']
 ])await t.test(name,async t=>{
  const {call,tick,f,job,ref,fields}=await pendingOrder(t);
  await call('confirm-rounding',ref);
  change(f.quotes.get(job().quote),fields);
  await tick();
  assert.equal(job().status,reason);
  assert.equal(f.orders.length,0);
  assert.deepEqual(conversions(f),[]);
  await call('confirm-rounding',ref,'admin',409);
 });
});

test('an existing rejected draft resumes after the rounding decision and each status change is verified',async t=>{
 const {call,tick,job,db,f,ref}=await pendingOrder(t);
 db.exec("UPDATE bexio_jobs SET status='rejected',comparison=NULL WHERE company_id='a'");
 const q=f.quotes.get(job().quote);
 const start=f.calls.length;
 await call('retry',ref);
 await tick();
 const row=(await call()).jobs[0];
 assert.equal(row.status,'rounding');
 assert.equal(q.kb_item_status_id,1);
 assert.deepEqual(conversions(f),[]);
 await call('confirm-rounding',{...ref,ticket:row.ticket});
 await tick();
 assert.equal(job().status,'order');
 const path='/2.0/kb_offer/'+q.id;
 assert.deepEqual(f.calls.slice(start).filter(c=>c.path.startsWith(path)).map(c=>c.method+' '+c.path.slice(path.length)),[
  'GET ','GET ','POST /issue','GET ','POST /accept','GET ','POST /order'
 ]);
 assert.equal(f.quotes.size,1);
 assert.equal(f.orders.length,1);
});

test('partial conversions resume from the remote status and show only safe details for each rejected step',async t=>{
 for(const [step,status,expected] of [
  ['issue',1,['issue','issue','accept','order']],
  ['accept',2,['issue','accept','accept','order']],
  ['order',3,['issue','accept','order','order']]
 ])await t.test(step,async t=>{
  const {call,tick,job,f,ref}=await pendingOrder(t);
  f.intercept=path=>path.endsWith('/'+step)?Response.json({
   error_code:422,message:'document_nr example-private-token',errors:{customer:'private@example.invalid'}
  },{status:422}):undefined;
  await call('confirm-rounding',ref);
  await tick();
  const row=(await call()).jobs[0];
  assert.equal(row.status,'rejected');
  assert.deepEqual(row.rejection,{step,http:422,field:'numbering'});
  assert.doesNotMatch(JSON.stringify([row,job()]),/example-private-token|private@example/);
  assert.equal(f.orders.length,0);
  assert.equal(f.quotes.get(job().quote).kb_item_status_id,status);
  f.intercept=null;
  await call('retry',{id:row.id,ticket:row.ticket});
  await tick();
  assert.equal(job().status,'rounding');
  await call('confirm-rounding',{...ref,ticket:job().ticket});
  await tick();
  assert.deepEqual(conversions(f),expected);
  assert.equal(f.orders.length,1);
  assert.equal(job().status,'order');
  assert.equal(job().rejection,null);
 });
});

test('no conversion after a declined quote, failed confirmation or changed document',async t=>{
 for(const [name,expected,effect] of [
  ['declined',[],(q)=>{q.kb_item_status_id=4;}],
  ['false success flag',['issue'],(q,f)=>{f.intercept=p=>p.endsWith('/issue')?Response.json({success:false}):undefined;}],
  ['still draft',['issue'],(q,f)=>{f.intercept=p=>p.endsWith('/issue')?Response.json({success:true}):undefined;}],
  ['changed amount after issue',['issue'],(q,f,fields)=>{f.intercept=p=>{if(p.endsWith('/issue'))fields.total='106.50';};}],
  ['edited after acceptance',['issue','accept'],(q,f)=>{f.intercept=p=>{if(p.endsWith('/accept'))q.positions[0].text='Edited outside';};}],
  ['cancelled in SchaltBase',[],(q,f,fields,db)=>db.exec("UPDATE records SET data=json_set(data,'$.status','cancelled') WHERE area='orders'")]
 ])await t.test(name,async t=>{
  const {call,tick,job,f,ref,fields,db}=await pendingOrder(t);
  await call('confirm-rounding',ref);
  effect(f.quotes.get(job().quote),f,fields,db);
  await tick();
  assert.deepEqual(conversions(f),expected);
  assert.ok(['conflict','rejected','paused'].includes(job().status));
  assert.equal(f.orders.length,0);
 });
});

test('a returned order with another total requires manual review and cannot be sent twice',async t=>{
 const {call,tick,f,job,ref,fields}=await pendingOrder(t);
 fields.sale={total:'106.50'};
 await call('confirm-rounding',ref);
 await tick();
 assert.equal(job().status,'verify');
 assert.ok(job().sale);
 for(const action of ['retry','confirm-rounding'])await call(action,{...ref,ticket:job().ticket},'admin',409);
 await tick(150000);
 assert.equal(f.orders.length,1);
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

test('company rounding is snapshotted at creation and the approved order needs no manual approval when bexio agrees',async t=>{
 const {call,request,f,connect,settings,save,order,tick,job}=await setup(t);
 roundedResponses(settings,f);
 await connect();
 const template=async id=>(await request('/company/offer-number',{id})).template;
 assert.equal((await template('old')).roundToFive,false);
 await call('settings',{mode:'plant',tax:9,rounding:'wrong'},'admin',400);
 await call('settings',{mode:'plant',tax:9,rounding:'five'});
 const d=quote();
 const assigned=await request('/company/offer-number',{id:d.id});
 d.number=assigned.number;
 d.roundToFive=assigned.template.roundToFive;
 assert.equal(d.roundToFive,true);
 d.plants[0].parts[0].items[0].price=98.55;
 await save(d);await tick();
 assert.equal(job().status,'draft');
 assert.equal(job().comparison,null);
 await call('settings',{mode:'plant',tax:9,rounding:'cent'});
 assert.equal((await template('later')).roundToFive,false);
 d.status='approved';
 await save(d);await order(d);await tick();
 assert.equal(job().status,'order');
 assert.equal(f.orders.length,1);
 const data=saleData(d);
 const doc={total_net:'98.55',total:'106.55',total_taxes:'7.9826'};
 assert.equal(compareTotals(doc,data).kind,'adjustment');
 assert.equal(compareTotals({...doc,total:'106.53'},data).kind,'gross');
 assert.equal(compareTotals({...doc,total_taxes:'8.00',total_rounding_difference:0.02},data).kind,'vat');
});

function writable(db){
 db.exec("UPDATE users SET permissions=json_set(permissions,'$.customers','write') WHERE id='admin'");
}
function customers(db,c='a'){
 return db.prepare("SELECT * FROM records WHERE company_id=? AND area='customers' ORDER BY data->>'$.name'").all(c)
  .map(r=>({...r,value:JSON.parse(r.data)}));
}
test('opt-in daily import links people, honours numbers, preserves local edits and maps offers without an email search',async t=>{
 const {db,f,call,connect,request,save,tick,job}=await setup(t);
 await connect();
 await call('customers-sync',{},'admin',403);
 writable(db);
 await call('customers-sync',{},'member',403);
 const org={id:4,contact_type_id:1,nr:'00004',name_1:'Basis AG',street_name:'Bahnweg',house_number:'7',postcode:8000,city:'Zürich',country_id:1};
 const person={id:5,contact_type_id:2,name_1:'Muster',name_2:'Anna',phone_mobile:'079 000 00 00'};
 const rows=[org,person,{id:6,contact_type_id:2,nr:'00006',name_1:'Zeller',name_2:'Max'},
  {id:8,contact_type_id:1,name_1:'Interessent',is_lead:true}];
 let pulls=0;
 f.intercept=path=>{
  if(path==='/2.0/contact'){pulls++;return Response.json(rows);}
  if(path==='/2.0/country')return Response.json([{id:1,name:'Schweiz'}]);
  if(path==='/2.0/contact_relation')return Response.json([{id:12,contact_id:4,contact_sub_id:5,description:'Planung'}]);
 };
 await tick();
 assert.equal(pulls,0);
 assert.equal((await call('customers-sync',{})).customers.status,'queued');
 await tick();
 const result=(await call()).customers;
 assert.equal(result.status,'done');
 assert.equal(result.report.created,2);
 assert.equal(customers(db,'b').length,0);
 const [first,second]=customers(db);
 assert.equal(first.value.number,'00004');
 assert.equal(first.value.street,'Bahnweg 7');
 assert.equal(first.value.country,'Schweiz');
 assert.equal(first.value.contacts[0].name,'Anna Muster');
 assert.equal(first.value.contacts[0].role,'Planung');
 assert.equal(second.value.name,'Max Zeller');
 const d=Object.assign(quote(),{customerId:first.id,customer:first.value.name,customerNumber:first.value.number,customerEmail:''});
 await save(d);await tick();
 assert.equal(job().status,'draft');
 assert.equal(f.quotes.get(job().quote).contact_id,4);
 assert.ok(!f.calls.some(c=>c.path==='/2.0/contact/search'));
 await request('/records/customers/'+first.id,{revision:1,value:{...first.value,phone:'intern'}},'admin',200,'PUT');
 org.phone_fixed='extern';org.city='Bern';
 rows.push({id:11,contact_type_id:1,name_1:'Anderer Kunde',nr:'00004'});
 await tick(3600000);assert.equal(pulls,1);
 // The background worker also runs when the original session has expired.
 await tick(23*3600000);assert.equal(pulls,2);
 assert.equal(customers(db).length,2);
 const edited=customers(db)[0];
 assert.equal(edited.revision,3);
 assert.equal(edited.value.phone,'intern');
 assert.equal(edited.value.city,'Bern');
 await tick(86400000);
 assert.equal(customers(db)[0].revision,3);
 db.exec("UPDATE users SET enabled=0 WHERE id='admin'");
 await tick(86400000);
 assert.equal(pulls,3);
 assert.equal(db.prepare('SELECT status FROM bexio_customer_sync').get().status,'permission');
});

test('customer sync never creates duplicates or overwrites a local customer and can be stopped during a read',async t=>{
 const {db,f,call,connect,request,tick}=await setup(t);
 await connect();writable(db);
 await request('/records/customers/local',{revision:0,value:{name:'Muster AG',contacts:[],number:'A'}},'admin',200,'PUT');
 const page=[{id:4,contact_type_id:1,name_1:'Muster AG',nr:'B'},{id:6,contact_type_id:1,name_1:'Andere AG',nr:'A'}];
 f.intercept=path=>path==='/2.0/contact'&&Response.json(page);
 await call('customers-sync',{});await tick();
 assert.equal((await call()).customers.report.protected,2);
 assert.equal(customers(db).length,1);
 assert.equal(customers(db)[0].revision,1);
 f.intercept=async path=>{
  if(path==='/2.0/contact'){
   await call('customers-stop',{});
   return Response.json([{id:44,name_1:'Kein Import',contact_type_id:1}]);
  }
 };
 await call('customers-sync',{});await tick();
 assert.equal((await call()).customers,null);
 assert.equal(customers(db).length,1);
});

test('a failed page leaves the whole customer import untouched',async t=>{
 const {db,f,call,settings,connect,tick}=await setup(t);
 await connect();writable(db);
 const pages=[];
 settings.request=(url,opts)=>{
  const u=new URL(url);
  if(u.pathname!=='/2.0/contact')return f.fetch(url,opts);
  pages.push(u.searchParams.get('offset'));
  if(pages.length>1)return new Response(null,{status:429});
  return Response.json(Array.from({length:500},(_,i)=>({id:i+1,contact_type_id:1,name_1:'Firma '+i})));
 };
 await call('customers-sync',{});await tick();
 assert.deepEqual(pages,['0','500']);
 assert.equal(customers(db).length,0);
 assert.equal((await call()).customers.status,'limit');
});


async function deliverySetup(t,{mode='plant',enabled=true,defer=false,duplicate=false}={}){
 const api=await setup(t);
 const {connect,call,save,order,tick,request,db}=api;
 await connect(200,enabled);
 if(mode!=='plant')await call('settings',{mode,tax:9});
 const d=quote();
 d.status='approved';
 d.plants[0].name='Hauptverteilung';
 d.plants.push({...structuredClone(d.plants[0]),id:'additional',name:duplicate?'Hauptverteilung':'Unterverteilung'});
 await save(d);
 const {id,revision}=await order(d);
 await request('/company/orders/'+id,{revision,value:{status:'progress'}},'admin',200,'PATCH');
 if(!defer)await tick();
 const base='/company/orders/'+id+'/deliveries';
 const issue=(indices,extras={})=>{
  const r=db.prepare("SELECT data,revision FROM records WHERE area='orders' AND id=?").get(id);
  const {plants}=JSON.parse(r.data);
  return request(base,{plantIds:indices.map(i=>plants[i].id),revision:r.revision,date:'2027-01-02',...extras},'admin',201);
 };
 return {...api,base,issue};
}
test('only explicitly authorised order notes transfer, one draft per partial delivery using sales order position IDs',async t=>{
 const {issue,request,call,base,tick,f}=await deliverySetup(t);
 const first=await issue([1]);
 await request('/company/deliveries',{date:'2027-01-02',recipient:{customer:'Freier Versand'},items:[{unit:'Stk.',description:'Kabel',quantity:2}],requiresSignature:false},'admin',201);
 await tick();
 assert.equal(f.deliveries.length,1);
 const [note]=(await call()).notes;
 assert.equal(note.status,'draft');
 assert.equal(note.id,first.note.id);
 assert.equal(note.remote,f.deliveries[0].document_nr);
 const posts=()=>f.calls.filter(c=>c.path.endsWith('/delivery'));
 assert.deepEqual(posts()[0].data,{positions:[{id:501,type:'KbPositionCustom',amount:1}]});
 await request(base+'/'+first.note.id+'/sign',{revision:first.revision,signature:{name:'Kunde',place:'Bern',paths:[[[0,0],[.3,.6],[1,.5]]]}});
 await tick();
 assert.equal(posts().length,1);
 await issue([0],{requiresSignature:false});await tick();await tick();
 assert.equal(posts().length,2);
 assert.deepEqual(posts()[1].data,{positions:[{id:500,type:'KbPositionCustom',amount:1}]});
 await call('delivery-retry',{id:note.id,ticket:note.ticket},'admin',409);
 assert.equal((await call()).notes.length,2);
});

test('existing connections cannot grant themselves delivery access and never send historical notes',async t=>{
 const {issue,call,connect,f,tick}=await deliverySetup(t,{enabled:false});
 await call('deliveries-on',{},'admin',409);
 await call('settings',{mode:'plant',tax:9,rounding:'five',deliveries:true});
 await issue([0]);await tick();
 assert.equal((await call()).deliveries,false);
 assert.equal((await call()).notes.length,0);
 const state=await connect(200,true);
 assert.equal(state.deliveries,true);
 assert.equal(state.rounding,'five');
 await issue([1]);await tick();
 assert.equal(f.deliveries.length,1);
 assert.equal(f.deliveries[0].positions[0].text,'Unterverteilung');
});

test('delivery waits for sale and a lost POST response never allows a second draft',async t=>{
 const {issue,call,f,tick,db}=await deliverySetup(t,{defer:true});
 await issue([0]);await tick();
 assert.equal((await call()).notes[0].status,'queued');
 assert.equal(f.deliveries.length,0);
 f.intercept=path=>{if(path.endsWith('/delivery'))throw Error('Timeout');};
 await tick(2000);
 const [n]=(await call()).notes;
 assert.equal(n.status,'verify');
 await call('delivery-retry',{id:n.id,ticket:n.ticket},'admin',409);
 db.exec('UPDATE bexio_deliveries SET due=0');
 await tick(90000);
 assert.equal(f.calls.filter(c=>c.path.endsWith('/delivery')).length,1);
});

test('partial deliveries with ambiguous, grouped or edited positions never default to full delivery',async t=>{
 for(const [options,reason] of [[{mode:'total'},'aggregate'],[{duplicate:true},'ambiguous'],[{},'conflict']]){
  const {issue,tick,call,f}=await deliverySetup(t,options);
  if(reason==='conflict')f.orders[0].positions[0].unit_price='99.99';
  await issue([0]);await tick();
  assert.equal((await call()).notes[0].status,reason);
  assert.equal(f.deliveries.length,0);
 }
});

test('complete deliveries work for aggregate orders, retries only after definitive rejection',async t=>{
 const {issue,tick,call,f}=await deliverySetup(t,{mode:'total'});
 f.intercept=path=>path.endsWith('/delivery')?new Response(null,{status:422}):null;
 await issue([0,1]);await tick();
 const [n]=(await call()).notes;
 assert.equal(n.status,'rejected');
 f.intercept=null;
 await call('delivery-retry',{id:n.id,ticket:n.ticket});
 await call('delivery-retry',{id:n.id,ticket:n.ticket},'admin',409);
 await tick();
 assert.equal(f.deliveries.length,1);
 assert.equal(f.deliveries[0].positions.length,1);
 assert.equal((await call()).notes[0].status,'draft');
});

test('disabling deliveries prevents both pending and subsequent transfers',async t=>{
 const {issue,tick,call,f}=await deliverySetup(t);
 await issue([0]);await call('deliveries-off',{});await tick();
 await issue([1]);await call('deliveries-on',{});await tick();
 assert.equal(f.deliveries.length,0);
 assert.equal((await call()).notes.length,0);
});

test('a position that is already reserved in bexio cannot generate another delivery',async t=>{
 const {issue,tick,call,f}=await deliverySetup(t);
 Object.assign(f.orders[0].positions[0],{amount_open:'0.000000',amount_reserved:'1.000000'});
 await issue([0]);await tick();
 const [n]=(await call()).notes;
 assert.equal(n.status,'quantity');
 assert.equal(f.deliveries.length,0);
 await issue([1]);await tick();
 assert.equal(f.deliveries.length,1);
 assert.equal(f.deliveries[0].positions[0].id,501);
});
