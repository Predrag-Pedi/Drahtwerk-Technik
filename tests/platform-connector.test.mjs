import {request as http} from 'node:http';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readFileSync,mkdirSync,readdirSync,statSync} from 'node:fs';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {openDatabase,saveObject} from '../server/db.mjs';
import {createApp} from '../server/app.mjs';
import {connectorStatus} from '../platform/connector-ui.mjs';
import {connectorRelease,releaseBundle} from '../server/connector.mjs';
import {prepare} from '../server/server-agent.mjs';
import {localDrive} from '../server/folder-agent.mjs';
import {projectDirectory,packageFiles} from '../platform/server-setup.mjs';
import {digest,token} from '../server/security.mjs';

async function setup(t) {
 const db=openDatabase(':memory:'),auth={};
 const app=createApp({db,root:resolve(import.meta.dirname,'..'),origin:'http://localhost'});
 await new Promise(r=>app.listen(0,'127.0.0.1',r));
 t.after(()=>{app.closeAllConnections();app.close();db.close();});
 for(const id of ['a','b'])saveObject(db,'companies',{id,name:'Firma '+id,planId:'komplett',startsOn:'2000-01-01',endsOn:'2099-12-31',enabled:true,seats:10,profile:{}});
 for(const [id,company,role] of [['one','a','admin'],['two','b','admin'],['user','a','member']]){
  db.prepare('INSERT INTO users(id,company_id,email,name,role,permissions,password,must_change,created_at) VALUES (?,?,?,?,?,?,?,0,?)').run(id,company,id,id,role,'{"reports":"write"}','unused',new Date().toISOString());
  const sid=token();
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(digest(sid),id,company,'csrf',Date.now()+3600000,Date.now());
  auth[id]={Cookie:'test-session='+sid,'X-CSRF-Token':'csrf','X-User-Id':id,'X-Company-Id':company};
 }
 const request=(path,b,headers={})=>new Promise((resolve,reject)=>{
  const req=http({hostname:'127.0.0.1',port:app.address().port,path:'/api/'+path,method:'POST',
   headers:{Host:'localhost',Origin:'http://localhost','Content-Type':'application/json',...headers}},res=>{
   const parts=[];res.on('data',chunk=>parts.push(chunk));
   res.on('end',()=>resolve({status:res.statusCode,...JSON.parse(Buffer.concat(parts))}));
  });
  req.on('error',reject);req.end(JSON.stringify(b));
 });
 const admin=(action,fields={},id='one',background=false)=>request('company/filing'+(background?'?background=1':''),{action,version:0,...fields},auth[id]);
 const agent=(path,key,body={})=>request(path,body,{Authorization:'Bearer '+key});
 const inspect=code=>request('connector/pair',{action:'inspect',code});
 const connect=(code,key)=>agent('connector/pair',key,{action:'connect',code,version:'1.0.0',host:'SRV-WERKSTATT',folder:'Projekte'});
 const host='127.0.0.1:'+app.address().port;
 app.prependListener('request',req=>{if(req.headers.host===host)req.headers.host='localhost';});
 return {db,admin,agent,inspect,connect,origin:'http://'+host};
}

test('connector limits pairing to the current administrator, session, tenant and ten-minute window',async t=>{
 const {db,admin,inspect,connect}=await setup(t);
 assert.equal((await admin('pair',{},'user')).status,403);
 const first=await admin('pair');
 assert.match(first.code,/^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
 assert.equal((await inspect(first.code.toLowerCase())).company,'Firma a');
 const next=await admin('pair');
 assert.equal((await inspect(first.code)).status,403);
 await admin('cancelPair',{expires:next.expires},'two');
 assert.equal((await inspect(next.code)).status,200);
 await admin('cancelPair',{expires:next.expires});
 assert.equal((await inspect(next.code)).status,403);
 const exp=await admin('pair');
 const now=Date.now;
 try{Date.now=()=>exp.expires+1;assert.equal((await inspect(exp.code)).status,403);}
 finally{Date.now=now;}
 const third=await admin('pair');
 db.prepare("UPDATE users SET permissions='{}', role='member' WHERE id='one'").run();
 assert.equal((await connect(third.code,token())).status,403);
 const last=await admin('pair',{},'two');
 db.prepare("DELETE FROM sessions WHERE user_id='two'").run();
 assert.equal((await connect(last.code,token())).status,403);
 assert.equal(db.prepare('SELECT count(*) n FROM filing_devices').get().n,0);
});

test('connector redeems once, checks the folder and revokes the device without exposing a credential',async t=>{
 const {db,admin,inspect,connect,agent}=await setup(t);
 const {code}=await admin('pair');
 const keys=[token(),token()];
 const pair=await Promise.all(keys.map(key=>connect(code,key)));
 assert.deepEqual(pair.map(x=>x.status).sort(),[200,403]);
 const key=keys[pair.findIndex(x=>x.status===200)];
 assert.equal((await inspect(code)).status,403);
 assert.equal((await admin('pair',{version:1})).status,409);
 assert.equal((await admin('settings',{},'two')).device,undefined);
 const view=await admin('settings');
 assert.equal(view.device.folder,'Projekte');
 assert.equal(view.online,false);
 assert.equal(JSON.stringify(view).includes(key),false);
 assert.equal(db.prepare("SELECT secret FROM filing WHERE company_id='a'").get().secret,digest(key));
 assert.equal((await admin('probe')).status,409);
 assert.equal((await agent('connector/status',token())).status,403);
 const poll=(result={},fault='')=>agent('filing-agent',key,{...result,device:{version:'1.1.0',fault}});
 const first=poll({},'login');
 for(let i=0;i<60&&!db.prepare('SELECT seen FROM filing_devices').get()?.seen;i++)await new Promise(r=>setTimeout(r,10));
 const bad=await admin('settings');
 assert.equal(bad.online,true);
 assert.equal(bad.device.fault,'login');
 const message=connectorStatus({...bad,installer:'1.1.0'});
 assert.match(message,/NAS-Anmeldung fehlgeschlagen/);
 assert.match(message,/href="\/api\/connector\/SchaltBase-Setup\.exe"/);
 assert.doesNotMatch(message,/data-op="(download|pair)"/);
 assert.doesNotMatch(connectorStatus({...bad,installer:null}),/\.exe/);
 assert.match(connectorStatus({...view,installer:'1.1.0'}),/Kopplung bleibt erhalten/);
 const probe=admin('probe'),job=await first;
 assert.equal(job.op,'probe');
 const last=poll({ticket:job.ticket,value:true});
 const good=await probe;
 assert.equal(good.device.fault,null);
 assert.equal(good.device.version,'1.1.0');
 assert.equal(good.device.transfer,null);
 const before=Date.now()-3000;
 db.prepare("UPDATE sessions SET last_seen=? WHERE user_id='one'").run(before);
 await admin('settings',{},'one',true);
 assert.equal(db.prepare("SELECT last_seen FROM sessions WHERE user_id='one'").get().last_seen,before);
 assert.equal((await admin('disconnect',{version:1})).status,200);
 await last;
 assert.equal((await agent('connector/status',key)).status,403);
 assert.equal((await poll()).status,403);
 assert.equal((await admin('settings')).device,undefined);
});

test('an existing cloud connection survives all connector setup attempts',async t=>{
 const {db,admin,connect}=await setup(t);
 const {code}=await admin('pair');
 db.prepare("INSERT INTO filing(company_id,provider,version,template) VALUES ('a','microsoft',1,'{}')").run();
 assert.equal((await connect(code,token())).status,403);
 assert.equal((await admin('pair',{version:1})).status,409);
 assert.equal((await admin('settings')).provider,'microsoft');
});

test('only a correctly signed Windows package is published',t=>{
 const dir=mkdtempSync(join(tmpdir(),'sb-package-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const {publicKey,privateKey}=generateKeyPairSync('ed25519');
 const pub=publicKey.export({format:'der',type:'spki'}).toString('base64');
 const exe=Buffer.from('MZtest'),sha256=createHash('sha256').update(exe).digest('hex');
 const signature=sign(null,Buffer.from('SchaltBase/windows-amd64/1.0.0/'+sha256),privateKey).toString('base64');
 writeFileSync(join(dir,'release.json'),JSON.stringify({version:'1.0.0',sha256,signature}));
 writeFileSync(join(dir,'SchaltBase-Setup.exe'),exe);
 assert.deepEqual(releaseBundle(dir,pub).exe,exe);
 assert.equal(releaseBundle(dir,null),null);
 writeFileSync(join(dir,'SchaltBase-Setup.exe'),'MZaltered');
 assert.equal(releaseBundle(dir,pub),null);
});

test('the production portal serves a verified, standalone Windows x64 GUI installer',async t=>{
 const root=resolve(import.meta.dirname,'..'),origin='https://schaltbase.ch';
 const db=openDatabase(':memory:');
 const app=createApp({db,root,origin});
 await new Promise(r=>app.listen(0,'127.0.0.1',r));
 t.after(()=>{app.closeAllConnections();app.close();db.close();});
 const get=(path,method='GET')=>new Promise((resolve,reject)=>{
  const req=http({hostname:'127.0.0.1',port:app.address().port,path,method,headers:{Host:'schaltbase.ch'}},res=>{
   const chunks=[];
   res.on('data',chunk=>chunks.push(chunk));
   res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,data:Buffer.concat(chunks)}));
  });
  req.on('error',reject);req.end();
 });
 const path='/api/connector/SchaltBase-Setup.exe';
 const head=await get(path,'HEAD'),download=await get(path),exe=download.data;
 assert.equal(head.status,200);
 assert.equal(head.data.length,0);
 assert.equal(download.status,200);
 assert.equal(Number(head.headers['content-length']),exe.length);
 assert.equal(download.headers['content-disposition'],'attachment; filename="SchaltBase-Setup.exe"');
 assert.equal(download.headers['content-type'],'application/octet-stream');
 const release=JSON.parse((await get('/api/connector/release.json')).data);
 assert.equal(release.test,false);
 assert.equal(release.version,'1.1.0');
 assert.ok(exe.includes('LogonUserW'));
 assert.ok(exe.includes('WNetGetConnectionW'));
 assert.equal(createHash('sha256').update(exe).digest('hex'),release.sha256);
 assert.equal(exe.toString('ascii',0,2),'MZ');
 const pe=exe.readUInt32LE(60);
 assert.equal(exe.readUInt32LE(pe),0x4550);
 assert.equal(exe.readUInt16LE(pe+4),0x8664);
 assert.equal(exe.readUInt16LE(pe+24+68),2);
 assert.ok(exe.includes('https://schaltbase.ch'));
 assert.ok(!exe.includes('http://127.0.0.1:4173'));
 assert.equal((await get('/connector/bundle/SchaltBase-Setup.exe.gz')).status,404);
 assert.equal((await get('/server/connector-key.mjs')).status,404);
});

test('the built-in package never masks a missing external release or points a staging server at production',()=>{
 const root=resolve(import.meta.dirname,'..');
 assert.equal(connectorRelease(root,'https://test.schaltbase.ch',true,{}),null);
 assert.equal(connectorRelease(root,'http://localhost',false,{}),null);
 assert.equal(connectorRelease(root,'https://schaltbase.ch',true,{SCHALTBASE_CONNECTOR_PUBLIC_KEY:'invalid'}),null);
});

function serverFolders(t){
 const base=mkdtempSync(join(tmpdir(),'schaltbase-server-'));
 t.after(()=>rmSync(base,{recursive:true,force:true}));
 function dir(name){const path=join(base,name);mkdirSync(path);return path;}
 function config(name,origin,pack){
  const path=dir(name);
  const files=packageFiles('/volume1/Server/SchaltBase',origin,pack);
  writeFileSync(join(path,'start.json'),files['privat/start.json']);
  return path;
 }
 return {dir,config};
}

test('server package only mounts a dedicated data directory and keeps credentials out of Compose',()=>{
 for(const path of ['/', '/etc/passwd', '/volume1/Server','/volume1/share/../app','/srv/a/$HOME','/srv/a/:/foo','/volume1/a/x\ny','/volume1/a//x','Z:\\SchaltBase']){
  assert.throws(()=>projectDirectory(path));
 }
 const dir='/volume1/Server/Ablage Büro',pack={code:'PRIVATE-TOKEN',transfer:false,agent:'agent',drive:'drive',expires:Date.now()+600000};
 const data=packageFiles(dir,'https://example.org',pack),yaml=new TextDecoder().decode(data['docker-compose.yml']);
 assert.ok(yaml.includes(JSON.stringify(dir)));
 assert.match(yaml,/create_host_path: false/);
 assert.match(yaml,/restart: unless-stopped/);
 assert.match(yaml,/cap_drop: \[ALL\]/);
 assert.doesNotMatch(yaml,/PRIVATE-TOKEN|ports:|privileged:|network_mode:/);
 const start=JSON.parse(new TextDecoder().decode(data['privat/start.json']));
 assert.equal(start.folder,'Ablage Büro');
 assert.equal(start.code,pack.code);
});

test('NAS pairs only from the dedicated package, rejects occupied folders and restarts with private state',async t=>{
 const {admin,inspect,origin}=await setup(t);
 const {dir,config}=serverFolders(t);
 assert.equal((await admin('serverSetup',{},'user')).status,403);
 const pack=await admin('serverSetup');
 assert.equal(pack.transfer,false);
 assert.match(pack.agent,/function prepare/);
 assert.match(pack.drive,/function localDrive/);
 assert.equal((await inspect(pack.code)).status,403);
 const occupied=dir('occupied'),root=dir('root'),priv=config('privat',origin,pack);
 writeFileSync(join(occupied,'Foto.jpg'),'original');
 await assert.rejects(prepare(occupied,priv),/leeren Projektordner/);
 assert.deepEqual(readdirSync(occupied),['Foto.jpg']);
 mkdirSync(join(root,'@eaDir'));
 const nas=await prepare(root,priv);
 assert.deepEqual(readdirSync(priv),['.geraet.json']);
 assert.equal(statSync(join(priv,'.geraet.json')).mode&0o777,0o600);
 assert.deepEqual(await nas.run({op:'list'}),[]);
 await assert.rejects(nas.run({op:'list',dir:'@eaDir'}));
 await assert.rejects(nas.run({op:'create',name:'#recycle'}));
 const status=await admin('settings');
 assert.equal(status.serverDevice,true);
 assert.doesNotMatch(connectorStatus(status),/\.exe/);
 assert.equal(status.device.folder,'SchaltBase');
 assert.equal((await (await prepare(root,priv)).post('connector/status')).company,'Firma a');
 await assert.rejects(prepare(dir('new-root'),priv),/Anderer Projektordner/);
 await assert.rejects(prepare(dir('used'),config('again',origin,pack)),{status:403});
});

test('NAS cancellation revokes the package and an interrupted setup resumes only on its original volume',async t=>{
 const {admin,origin}=await setup(t);
 const {dir,config}=serverFolders(t),root=dir('projects');
 const first=await admin('serverSetup');
 const priv=config('privat',origin,first);
 const pending=await admin('settings');
 assert.equal(pending.serverPending,true);
 assert.equal(pending.pairExpires,first.expires);
 assert.ok(!JSON.stringify(pending).includes(first.code));
 await admin('cancelPair',{expires:first.expires});
 await assert.rejects(prepare(root,priv),{status:403});
 assert.equal((await admin('settings')).provider,'');
 const second=await admin('serverSetup');
 const start=join(priv,'start.json');
 writeFileSync(start,packageFiles('/volume1/Server/SchaltBase',origin,second)['privat/start.json']);
 await prepare(root,priv);
 const file=join(priv,'.geraet.json');
 const active=JSON.parse(readFileSync(file,'utf8'));
 // Simulate the last response being lost after the credential was registered.
 writeFileSync(file,JSON.stringify({...active,active:false}));
 await assert.rejects(prepare(dir('other'),priv),/Anderer Projektordner/);
 const nas=await prepare(root,priv);
 assert.equal((await nas.post('connector/status')).company,'Firma a');
 assert.deepEqual(JSON.parse(readFileSync(file,'utf8')),active);
 assert.equal((await admin('serverSetup',{version:1})).status,409);
});

test('Windows transfer verifies the same folder, maps SMB identities and retires the old key only on success',async t=>{
 const {db,agent,admin,origin,connect}=await setup(t);
 const {dir,config}=serverFolders(t),root=dir('root');
 const key=token();
 assert.equal((await connect((await admin('pair')).code,key)).status,200);
 assert.equal((await admin('serverSetup',{version:1})).status,409);
 const settings=()=>db.prepare("SELECT * FROM filing WHERE company_id='a'").get();
 const old=settings();
 const project=join(root,'Test');
 mkdirSync(project);
 writeFileSync(join(project,'Offerte.pdf'),'Original');
 db.prepare("INSERT INTO filing_links VALUES('a',?,'o:x','{}','Test','win-folder',NULL)").run(old.connector);
 db.prepare("INSERT INTO filing_pdfs VALUES('a',?,'o:x','Offerte.pdf','win-pdf','hash')").run(old.connector);
 db.prepare("INSERT INTO filing_entries VALUES('a',?,'o:x','offerte.pdf','win-pdf','offer',1)").run(old.connector);
 db.prepare("INSERT INTO filing_jobs VALUES('a','offers','x','ticket',NULL,NULL,NULL)").run();
 const run=await localDrive(root);
 let folderUid='wrong-id';
 const worker=(async()=>{
  let reply={};
  for(;;){
   const job=await agent('filing-agent',key,{...reply,device:{version:'1.1.0',fault:''}});
   if(job.status===403)return;
   reply={};
   if(!job.ticket)continue;
   const value=await run(job);
   if(job.op==='list')for(const item of value){
    if(item.name==='Test')item.uid=folderUid;
    if(item.name==='Offerte.pdf')item.uid='win-pdf';
   }
   reply={ticket:job.ticket,value};
  }
 })();
 worker.catch(()=>{});
 for(let i=0;i<80&&!db.prepare('SELECT seen FROM filing_devices').get()?.seen;i++)await new Promise(r=>setTimeout(r,10));
 const pack=await admin('serverSetup',{version:1});
 assert.equal(pack.transfer,true);
 const other=dir('other');
 await assert.rejects(prepare(other,config('wrong',origin,pack)),{status:409});
 assert.deepEqual(readdirSync(other),[]);
 const priv=config('privat',origin,pack);
 await assert.rejects(prepare(root,priv),{status:409});
 assert.deepEqual(readdirSync(root),['Test']);
 assert.deepEqual(settings(),old);
 folderUid='win-folder';
 const server=await prepare(root,priv);
 await worker;
 const next=settings();
 assert.equal(next.connector,old.connector);
 assert.equal(next.drive,'server');
 assert.notEqual(next.secret,old.secret);
 assert.equal((await agent('connector/status',key)).status,403);
 const folder=(await server.run({op:'list'}))[0],file=(await server.run({op:'list',dir:'Test'}))[0];
 assert.equal(db.prepare('SELECT remote_id FROM filing_links').get().remote_id,folder.uid);
 assert.equal(db.prepare('SELECT remote_id FROM filing_pdfs').get().remote_id,file.uid);
 assert.equal(db.prepare('SELECT remote_id FROM filing_entries').get().remote_id,file.uid);
 assert.equal(db.prepare('SELECT ticket FROM filing_jobs').get().ticket,'ticket');
 assert.equal(readFileSync(join(project,'Offerte.pdf'),'utf8'),'Original');
 assert.deepEqual(readdirSync(root),['Test']);
});
