import {backup,DatabaseSync} from 'node:sqlite';
import {chmod,link,mkdir,mkdtemp,readdir,rm,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {swissDay} from '../platform/model.mjs';
import {openDatabase} from './db.mjs';

function verify(db){
 const result=db.prepare('PRAGMA integrity_check').all();
 if(result.length!==1||result[0].integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw Error('Datenbankprüfung fehlgeschlagen.');
 for(const table of ['companies','users','records','plans'])db.prepare('SELECT 1 FROM '+table+' LIMIT 1').get();
}

// Always migrate and test an isolated copy. Never run migrations against a
// backup or the active instance. This also tests legacy backups after upgrades.
export async function restoreTest(source,tempRoot){
 await mkdir(tempRoot,{recursive:true,mode:0o700});
 const tmp=await mkdtemp(join(tempRoot,'restore-'));
 try{
  const target=join(tmp,'restore.sqlite');
  const sourceDb=new DatabaseSync(source,{readOnly:true});
  try{verify(sourceDb);await backup(sourceDb,target);}finally{sourceDb.close();}
  const db=openDatabase(target);
  try{
   verify(db);
   db.exec('BEGIN IMMEDIATE; DELETE FROM sessions; ROLLBACK;');
   return db.prepare('SELECT (SELECT COUNT(*) FROM companies) AS companies,(SELECT COUNT(*) FROM records) AS records').get();
  }finally{db.close();}
 }finally{await rm(tmp,{recursive:true,force:true});}
}

export async function dailyBackup(source,directory,now=new Date()){
 const dir=resolve(directory),today=swissDay(now);
 const name='schaltbase-daily-'+today+'.sqlite',target=join(dir,name);
 await mkdir(dir,{recursive:true,mode:0o700});
 const files=await readdir(dir);
 if(files.includes(name))return false;
 const temp=await mkdtemp(join(dir,'.saving-'));
 try{
  const snapshot=join(temp,'copy.sqlite'),db=new DatabaseSync(source,{readOnly:true});
  try{await backup(db,snapshot);}finally{db.close();}
  await chmod(snapshot,0o600);
  const copy=new DatabaseSync(snapshot);
  try{
   // Ship a self-contained database. Sessions must not become valid on restore.
   copy.exec('PRAGMA journal_mode=DELETE; PRAGMA foreign_keys=ON; DELETE FROM sessions;');
   if(copy.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='session_notices'").get())copy.exec('DELETE FROM session_notices;');
   verify(copy);
  }finally{copy.close();}
  // Exclusive publish even if several server processes started simultaneously.
  try{await link(snapshot,target);}catch(e){if(e.code==='EEXIST')return false;throw e;}
  const previous=files.filter(f=>/^schaltbase-daily-\d{4}-\d\d-\d\d\.sqlite$/.test(f)&&f<name).sort().reverse();
  for(const f of previous.slice(13))await unlink(join(dir,f));
  return true;
 }finally{await rm(temp,{recursive:true,force:true});}
}

export function scheduleBackups(database,directory){
 if(!directory)return;
 let running=false,completed='';
 async function tick(){
  const now=new Date(),today=swissDay(now);
  if(completed===today||running)return;
  running=true;
  try{
   if(await dailyBackup(database,directory,now))console.log('Geprüfte Tagessicherung erstellt',today);
   completed=today;
  }catch(error){console.error('Tagessicherung fehlgeschlagen',error.message);}
  finally{running=false;}
 }
 tick();
 setInterval(tick,30*60*1000).unref();
}
