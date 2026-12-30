import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,openSync,writeFileSync,closeSync,rmSync} from 'node:fs';
import {join} from 'node:path';

// Operator-only export. No HTTP route and no global database, credentials,
// sessions, support requests or unfinished catalogue imports in a handover.
export function exportCompany(source,id,parent){
 const db=new DatabaseSync(source,{readOnly:true});
 let directory;
 try{
  db.exec('BEGIN');
  const company=db.prepare('SELECT data FROM companies WHERE id=?').get(id);
  if(!company)throw Error('Betrieb nicht gefunden.');
  mkdirSync(parent,{recursive:true,mode:0o700});
  directory=mkdtempSync(join(parent,'schaltbase-'));
  const counts={};
  function write(name,value){writeFileSync(join(directory,name),value,{flag:'wx',mode:0o600});}
  function rows(name,sql,convert=r=>r){
   const out=openSync(join(directory,name+'.jsonl'),'wx',0o600);
   counts[name]=0;
   try{
    for(const row of db.prepare(sql).iterate(id)){
     writeFileSync(out,JSON.stringify(convert(row))+'\n');
     counts[name]++;
    }
   }finally{closeSync(out);}
  }
  write('company.json',company.data);
  const hasContact=db.prepare('PRAGMA table_info(users)').all().some(c=>c.name==='contact_email');
  rows('users',`SELECT id,name,email,${hasContact?'contact_email,':''}role,project_leader,cost_center,leader_number,permissions,enabled,created_at,deleted_at
   FROM users WHERE company_id=?`,r=>({...r,permissions:JSON.parse(r.permissions)}));
  for(const table of ['records','workshop_templates']){
   rows(table,'SELECT * FROM '+table+' WHERE company_id=?',r=>({...r,data:r.data===null?null:JSON.parse(r.data)}));
  }
  for(const table of ['document_numbers','document_series','number_details','order_sources','project_owners','project_deputies','project_views','catalog_heads']){
   rows(table,'SELECT * FROM '+table+' WHERE company_id=?');
  }
  rows('catalog',`SELECT c.seq,c.data FROM catalog_heads h JOIN catalog_chunks c ON h.upload_id=c.upload_id
   WHERE h.company_id=? ORDER BY c.seq`,r=>({seq:r.seq,items:JSON.parse(r.data)}));
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='tool_changes'").get()){
   rows('tool_changes','SELECT * FROM tool_changes WHERE company_id=? ORDER BY id',r=>({...r,details:JSON.parse(r.details)}));
  }
  rows('activity',`SELECT at,actor,action,target FROM audit WHERE company_id=? AND action NOT LIKE 'support.%' ORDER BY id`);
  if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='proof_files'").get()){
   rows('proof_files','SELECT * FROM proof_files WHERE company_id=?',({pdf,...row})=>{
    const file='proof-'+(counts.proof_files+1)+'.pdf';
    write(file,pdf);return {...row,file};
   });
  }
  rows('workshop_files','SELECT * FROM workshop_files WHERE company_id=?',({bytes,...row})=>{
   const ext={'application/pdf':'pdf','image/png':'png','image/jpeg':'jpg','image/webp':'webp'}[row.mime]||'bin';
   // Filenames from the customer are metadata only, never filesystem paths.
   const file='file-'+(counts.workshop_files+1)+'.'+ext;
   write(file,bytes);return {...row,file};
  });
  db.exec('COMMIT');
  write('manifest.json',JSON.stringify({format:'schaltbase-company',version:1,companyId:id,exportedAt:new Date().toISOString(),counts},null,2));
  return directory;
 }catch(e){
  if(directory)rmSync(directory,{recursive:true,force:true});
  throw e;
 }finally{db.close();}
}
