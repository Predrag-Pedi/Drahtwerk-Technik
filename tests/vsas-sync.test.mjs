import http from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {setTimeout as wait} from 'node:timers/promises';
import {resolve} from 'node:path';
import {openDatabase,saveObject,object} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {digest,token} from '../server/security.mjs';
import {companyStorageBytes} from '../server/storage.mjs';
import {vsasService,vsasSettings} from '../server/vsas.mjs';
import {restFeed} from '../server/vsas-rest.mjs';
import {articleSnapshot} from '../offerten/articles.mjs';
import {combinedCatalog,readVSAS} from '../offerten/vsas-catalog.mjs';

// Synthetic contract only. No claims about the actual VSAS field names.
const config={url:'https://vendor.invalid/feed',auth:'basic',items:'result.rows',total:'count',next:'next',cursor:'after',timeUnit:'hoursPer100',
  fields:{VSASNR:'id',TextD:'description',StuekPreis:'chf',Aktiv:'active',Waehrung:'currency',Zeit:'time',
    Bestellnummer:'order',Hersteller:'supplier.name',Listenpreis:'list',PreisMenge:'base'}};
const key=randomBytes(32).toString('base64');
const settings=fetch=>vsasSettings({SCHALTBASE_VSAS_KEY:key,SCHALTBASE_VSAS_FEED:JSON.stringify(config)},fetch);
const item=(id='007',chf=12)=>({id,chf,order:'A-1',description:'Schütz',time:5,active:true,currency:'CHF',supplier:{name:'Muster'}});
const page=(rows,count=rows.length,next=null)=>Response.json({result:{rows},count,next});
const credentials={login:'test@example.invalid',password:'fixture-secret'};
function setup(t){
  const db=openDatabase(':memory:');
  t.after(()=>db.close());
  for(const id of ['a','b','basic'])saveObject(db,'companies',{id,name:id,enabled:true,profile:{},planId:id==='basic'?'basis':'komplett',startsOn:'2000-01-01',endsOn:'2099-12-31',seats:5});
  return db;
}
const row=(db,id='a')=>db.prepare('SELECT * FROM vsas_connections WHERE company_id=?').get(id);
function register(db,vsas,id='a'){
  db.prepare('INSERT INTO vsas_connections(company_id,credentials) VALUES (?,?)').run(id,vsas.vault(id).seal(credentials));
}
function items(db,id='a'){
  return db.prepare('SELECT data FROM vsas_chunks WHERE company_id=? AND snapshot=? ORDER BY seq').all(id,row(db,id).snapshot).flatMap(r=>JSON.parse(r.data));
}

test('VSAS daily Swiss clock across DST, activation, paging, preserved quote prices and tenant eligibility',async t=>{
  const db=setup(t);
  let now=Date.parse('2027-03-27T11:00:00Z'),price=10;
  const calls=[];
  const vsas=settings(async(url,options)=>{
    calls.push({url,options});
    return url===config.url?page([item('007',price),{...item('002'),active:false}],3,'page 2'):
      page([{...item('008',null),list:200,base:100}],3);
  });
  register(db,vsas);register(db,vsas,'basic');
  const service=vsasService({db,clock:()=>now,settings:vsas});
  await service.tick();
  assert.equal(calls.length,2);
  assert.equal(calls[0].options.headers.Authorization,'Basic '+Buffer.from(credentials.login+':'+credentials.password).toString('base64'));
  assert.equal(calls[0].options.redirect,'error');
  assert.equal(calls[1].url,config.url+'?after=page+2');
  assert.equal(row(db).count,2);
  assert.equal(companyStorageBytes(db,'a'),row(db).bytes);
  assert.equal(row(db,'basic').count,0);
  assert.deepEqual(items(db).map(p=>[p.article,p.price,p.minutes,p.brand,p.orderNumber,p.source]),[
    ['007',10,3,'Muster','A-1','vsas-api'],['008',2,3,'Muster','A-1','vsas-api']]);
  const saved=articleSnapshot(items(db)[0]);
  price=22;
  now=Date.parse('2027-03-28T01:59:00Z');
  await service.tick();
  assert.equal(calls.length,2);
  now+=60000; // 04.00 in Zurich
  await service.tick();await service.tick();
  assert.equal(calls.length,4);
  assert.equal(items(db)[0].price,22);
  assert.equal(saved.price,10);
  saveObject(db,'companies',{...object(db,'companies','a'),enabled:false});
  now+=86400000;
  await service.tick();
  assert.equal(calls.length,4);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM vsas_chunks').get().n,2);
});

test('incomplete, duplicate, bad currency, empty and failed feeds never publish staging or lose the last snapshot',async t=>{
  const db=setup(t);
  let now=Date.now(),reply=()=>page([item()]);
  const vsas=settings(async(url)=>reply(url));
  register(db,vsas);
  const sync=()=>vsasService({db,clock:()=>now,settings:vsas}).tick();
  await sync();
  const good=row(db);
  for(const [error,response] of [
    ['format',url=>url===config.url?page([item('A')],2,'more'):page([item('A')],2)],
    ['format',()=>page([item()],2)],['format',()=>page([])],
    ['format',()=>page([item('a'),{...item('b'),currency:'EUR'}])],
    ['format',()=>page([{...item(),time:'invalid'}])],
    ['format',()=>page([{...item(),active:false}])],
    ['access',()=>new Response(credentials.password,{status:401})],
    ['network',()=>{throw Error(credentials.password);}]
  ]){
    now+=86400000;reply=response;
    await sync();
    const r=row(db);
    assert.equal(r.snapshot,good.snapshot);
    assert.equal(r.updated,good.updated);
    assert.equal(r.error,error);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM vsas_chunks').get().n,1);
  }
  reply=()=>page([item('new')]);
  now+=3599999;await sync();assert.equal(row(db).snapshot,good.snapshot);
  now++;await sync();assert.equal(items(db)[0].article,'new');
  assert.equal(row(db).error,null);
});

test('no outgoing request on a wrong company, destination or key, no insecure protocol',async t=>{
  const db=setup(t);
  let calls=0;
  const vsas=settings(async()=>{calls++;return page([item()]);});
  register(db,vsas);
  assert.equal(vsasSettings({}),null);
  assert.throws(()=>restFeed({...config,url:'http://example.invalid/feed'}));
  assert.throws(()=>restFeed({...config,timeUnit:undefined}));
  const changed=vsasSettings({SCHALTBASE_VSAS_KEY:key,SCHALTBASE_VSAS_FEED:JSON.stringify({...config,url:'https://other.invalid'})});
  assert.throws(()=>changed.vault('a').open(row(db).credentials));
  const wrongKey=vsasSettings({SCHALTBASE_VSAS_KEY:randomBytes(32).toString('base64'),SCHALTBASE_VSAS_FEED:JSON.stringify(config)});
  assert.throws(()=>wrongKey.vault('a').open(row(db).credentials));
  db.prepare("UPDATE vsas_connections SET company_id='b'").run();
  await vsasService({db,clock:Date.now,settings:vsas}).tick();
  assert.equal(row(db,'b').error,'key');
  assert.equal(calls,0);
});

async function httpApp(t,vsas){
  const db=setup(t),headers={};
  for(const [id,c,role,rights] of [['dev',null,'developer',{}],['admin','a','admin',{}],['user','a','member',{offers:'read'}],['other','b','member',{offers:'write'}],['shop','a','member',{rails:'write'}]]){
    db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)')
      .run(id,c,id,id,role,JSON.stringify(rights),'unused',new Date().toISOString());
    const sid=token();
    db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,c,'csrf',Date.now()+3600000,Date.now());
    headers[id]={Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-User-Id':id,'X-Company-Id':c||'','Content-Type':'application/json'};
  }
  const origin='http://127.0.0.1';
  const app=createApp({db,root:resolve(import.meta.dirname,'..'),origin,vsas});
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  t.after(()=>new Promise(resolve=>app.close(resolve)));
  async function call(path,role='dev',method='GET',body){
    return new Promise((resolve,reject)=>{
      const req=http.request({hostname:'127.0.0.1',port:app.address().port,path:'/api'+path,method,
        headers:{Host:'127.0.0.1',...headers[role],Origin:origin}},res=>{
        const pieces=[];
        res.on('data',chunk=>pieces.push(chunk));
        res.on('end',()=>resolve({status:res.statusCode,data:JSON.parse(Buffer.concat(pieces).toString())}));
      });
      req.on('error',reject);
      req.end(JSON.stringify(body));
    });
  }
  return {db,call};
}
const admin='/admin/companies/a/vsas',base='/company/catalog/vsas';
test('only developers may configure. Only authorised members of that company can use the current snapshot',async t=>{
  const {db,call}=await httpApp(t,settings(async()=>page([item()])));
  for(const role of ['user','shop','admin','other']){
    assert.equal((await call(admin,role)).status,403);
    assert.equal((await call(admin,role,'PUT',credentials)).status,403);
    assert.equal((await call(admin,role,'DELETE')).status,403);
  }
  assert.equal((await call('/admin/companies/basic/vsas','dev','PUT',credentials)).status,409);
  assert.equal((await call(admin,'dev','PUT',{login:'invalid'})).status,400);
  assert.equal((await call(admin,'dev','PUT',credentials)).status,202);
  for(let i=0;i<50&&row(db).run;i++)await wait(10);
  const current=(await call(base,'user')).data;
  assert.equal(current.count,1);
  assert.equal(current.auth,undefined);
  assert.equal(current.error,undefined);
  assert.equal((await call(base,'shop')).status,403);
  assert.equal((await call(base,'other')).data.connected,false);
  const url=base+'/'+current.snapshot+'/0';
  assert.equal((await call(url,'other')).status,409);
  assert.equal((await call(url,'user')).data[0].article,'007');
  assert.equal((await call(url,'user','PUT',{})).status,405);
  const exposed=JSON.stringify([await call(admin),await call('/admin'),current,db.prepare('SELECT * FROM audit').all()])+Buffer.from(row(db).credentials).toString();
  for(const secret of Object.values(credentials))assert.ok(!exposed.includes(secret));
  assert.equal((await call(admin,'dev','DELETE')).status,200);
  assert.equal((await call(url,'user')).status,409);
  assert.equal(companyStorageBytes(db,'a'),0);
});

test('no configuration means no passwords accepted and existing manual catalogues still work',async t=>{
  const {db,call}=await httpApp(t,null);
  assert.equal((await call(admin)).data.auth,null);
  assert.equal((await call(admin,'dev','PUT',credentials)).status,503);
  assert.equal(row(db),undefined);
  assert.equal((await call('/company/catalog','user')).status,200);
});
test('disconnect during a running fetch cancels the publication, parallel refreshes do not duplicate downloads',async t=>{
  let finish,calls=0;
  const {db,call}=await httpApp(t,settings(()=>new Promise(r=>{finish=r;calls++;})));
  await call(admin,'dev','PUT',credentials);
  assert.equal((await call(admin,'dev','POST',{})).status,409);
  assert.equal(calls,1);
  await call(admin,'dev','DELETE');
  finish(page([item()]));
  await wait(30);
  assert.equal(row(db),undefined);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM vsas_chunks').get().n,0);
});
test('client refresh skips unchanged chunks, retries snapshot conflicts and leaves manual sources untouched',async()=>{
  const own=[{source:'own'}],imported=[{source:'import'},{source:'vsas'}],live=[{source:'vsas-api'}];
  let reads=0,version=1;
  const api=async path=>{
    if(path===base)return {connected:true,snapshot:'v'+version,count:1,chunks:1};
    reads++;
    if(version++===1)throw Object.assign(Error(),{status:409});
    return live;
  };
  const result=await readVSAS(api);
  version=2;
  const same=await readVSAS(api,result);
  assert.equal(reads,2);
  assert.equal(same.items,result.items);
  assert.deepEqual(combinedCatalog(imported,own,same.items),[live[0],imported[0],own[0]]);
  assert.deepEqual(combinedCatalog(imported,own,[]),[...imported,...own]);
  assert.equal(imported.length,2);
});

test('large feed splits into bounded chunks. The previous release remains readable until the final page',async t=>{
  const db=setup(t);
  let now=Date.parse('2027-01-02T11:00:00Z'),attempt=0;
  const vsas=settings(async url=>{
    if(attempt++===0)return page([item('old')]);
    if(url===config.url)return page(Array.from({length:2001},(_,i)=>item('A'+i)),2002,'final');
    assert.equal(items(db)[0].article,'old');
    return page([item('last')],2002);
  });
  register(db,vsas);
  const service=vsasService({db,clock:()=>now,settings:vsas});
  await service.tick();
  const old=items(db);
  now+=86400000;
  await service.tick();
  assert.equal(old[0].article,'old');
  assert.equal(row(db).count,2002);
  assert.equal(row(db).chunks,4);
  assert.equal(items(db).at(-1).article,'last');
  assert.equal(db.prepare('SELECT COUNT(DISTINCT snapshot) n FROM vsas_chunks').get().n,1);
});

test('bearer tokens stay in the header and time units are explicit',async()=>{
  for(const [timeUnit,minutes] of [['hours',300],['minutes',5]]){
    const adapter=restFeed({...config,auth:'bearer',timeUnit},async(url,options)=>{
      assert.equal(url,config.url);
      assert.equal(options.headers.Authorization,'Bearer demo-token');
      return page([item()]);
    });
    const pages=await Array.fromAsync(adapter.pages({password:'demo-token'},new AbortController().signal));
    assert.equal(pages[0][0].minutes,minutes);
  }
});
