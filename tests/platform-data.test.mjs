import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,readdirSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {openDatabase,saveObject} from '../server/db.mjs';
import {dailyBackup,restoreTest} from '../server/snapshots.mjs';
import {exportCompany} from '../server/export-data.mjs';

function data(t){
 const dir=mkdtempSync(join(tmpdir(),'schaltbase-export-')),source=join(dir,'db.sqlite');
 const db=openDatabase(source);
 t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
 for(const id of ['a','b']){
  saveObject(db,'companies',{id,name:'Company '+id});
  db.prepare("INSERT INTO users(id,company_id,email,name,role,permissions,password,created_at) VALUES (?,?,?,?,'admin','{}','NEVER-EXPORT','2025')").run(id,id,id+'@test.test',id);
  db.prepare("INSERT INTO records VALUES (?,'customers','1',?,1,?,'2026')").run(id,JSON.stringify({name:'Customer-'+id}),id);
  db.prepare("INSERT INTO sessions VALUES (?,?,?,'NOT-PUBLIC',1,1)").run(id,id,id);
  db.prepare("INSERT INTO remembered_sessions VALUES (?)").run(id);
  db.prepare("INSERT INTO workshop_files VALUES (?,?,'ew','../badname','application/pdf',?,?,'2026')").run(id,id,Buffer.from('doc-'+id),id);
 }
 return {db,source,dir};
}

test('Swiss daily snapshots are exclusive, verified and restorable, expire only prior daily copies',async t=>{
 const {dir,source,db}=data(t);
 const date=new Date('2026-09-10T22:01:00Z');
 assert.equal(await dailyBackup(source,dir,date),true);
 assert.equal(await dailyBackup(source,dir,date),false);
 const file=join(dir,'schaltbase-daily-2026-09-11.sqlite');
 assert.equal(statSync(file).mode&0o777,0o600);
 assert.deepEqual({...await restoreTest(file,dir)},{companies:2,records:2});
 const copy=new DatabaseSync(file,{readOnly:true});
 try{
  assert.equal(copy.prepare('SELECT count(*) n FROM sessions').get().n,0);
  assert.equal(copy.prepare('SELECT count(*) n FROM remembered_sessions').get().n,0);
 }finally{copy.close();}
 assert.equal(db.prepare('SELECT count(*) n FROM remembered_sessions').get().n,2);
 assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,2);
 writeFileSync(join(dir,'manual.sqlite'),'manual');
 for(let i=1;i<=14;i++)await dailyBackup(source,dir,new Date(date.getTime()+86400000*i));
 assert.equal(readdirSync(dir).filter(f=>f.startsWith('schaltbase-daily-')).length,14);
 assert.ok(!readdirSync(dir).includes('schaltbase-daily-2026-09-11.sqlite'));
 await assert.rejects(restoreTest(join(dir,'manual.sqlite'),dir));
 assert.equal(readFileSync(join(dir,'manual.sqlite'),'utf8'),'manual');
});

test('Operator export includes the selected company and its files, without passwords, logins or neighbouring data',t=>{
 const {source,dir,db}=data(t);
 db.prepare("UPDATE users SET contact_email=email,email='sbd.test.user' WHERE id='a'").run();
 const folder=exportCompany(source,'a',dir);
 const result=readdirSync(folder).map(f=>readFileSync(join(folder,f),'utf8')).join('\n');
 assert.match(result,/Customer-a/);
 assert.match(result,/"contact_email":"a@test.test"/);
 assert.match(result,/"email":"sbd.test.user"/);
 assert.match(result,/doc-a/);
 assert.doesNotMatch(result,/Customer-b|doc-b|NEVER-EXPORT|NOT-PUBLIC|b@test.test/);
 assert.equal(JSON.parse(readFileSync(join(folder,'manifest.json'))).counts.workshop_files,1);
 assert.equal(statSync(folder).mode&0o777,0o700);
 assert.throws(()=>exportCompany(source,'missing',dir));
});
