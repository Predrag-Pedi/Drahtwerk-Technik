// A Windows SMB file ID and a NAS inode can describe the same file. Rebind
// only after both views of the same root and the tracked objects agree.
import {digest,fail} from './security.mjs';
import {pathKey,validName} from '../platform/filing-model.mjs';
import {directoryTree} from './project-folders.mjs';

const mismatch=()=>fail(409,'Der bisherige Ordner oder seine Dateien stimmen nicht überein. Die Verbindung bleibt unverändert.');
const sources=['filing_links','filing_entries','filing_pdfs'];
function references(db,config){
 const args=[config.company_id,config.connector];
 const rows=[],bases=new Map();
 for(const table of sources){
  const folder=table==='filing_links';
  for(const r of db.prepare(`SELECT project, ${folder?'base':'filename'} AS name, remote_id AS uid
   FROM ${table} WHERE company_id=? AND connector=? ORDER BY project,name`).all(...args)){
   if(folder)bases.set(r.project,r.name);
   if(!bases.has(r.project))mismatch();
   const path=folder?r.name:bases.get(r.project)+'/'+r.name;
   if(!path.split('/').every(validName)||rows.length>=10000)mismatch();
   rows.push({table,folder,path,project:r.project,name:r.name,uid:r.uid});
  }
 }
 return rows;
}

// A short-lived, random marker is created and removed by the candidate NAS.
// The old agent can only read the marker through its own approved root.
// Never accept a caller-provided arbitrary read path.
async function verifyRoot(tree,proof){
 if(!/^[a-f0-9]{32}$/.test(proof?.id)||!/^[a-f0-9]{64}$/.test(proof?.hash))mismatch();
 const name='SchaltBase-Test-'+proof.id+'.txt',root=await tree.walk('');
 const marker=await tree.find(root,name);
 if(!marker||marker.folder||marker.size!==64)mismatch();
 const bytes=Buffer.from(await tree.read(root,name),'base64');
 if(bytes.length!==64||digest(bytes)!==proof.hash)mismatch();
}

export async function inspectTransfer(db,config,call,proof){
 const tree=directoryTree(config,call);
 await verifyRoot(tree,proof);
 const rows=references(db,config);
 const paths=[...new Set(rows.map(x=>x.path))];
 return {paths,signature:digest(JSON.stringify(rows)),proof};
}

export async function prepareTransfer(db,config,call,inspection,items){
 if(!inspection||!Array.isArray(items)||items.length!==inspection.paths.length)mismatch();
 const tree=directoryTree(config,call);
 await verifyRoot(tree,inspection.proof);
 const rows=references(db,config);
 if(digest(JSON.stringify(rows))!==inspection.signature)mismatch();
 const seen=new Map(),byPath=new Map(inspection.paths.map((path,i)=>[path,items[i]]));
 for(const row of rows){
  const {path,folder}=row,next=byPath.get(path);
  if(!next||typeof next.uid!=='string'||!/^\d{1,24}-\d{1,24}$/.test(next.uid)||next.folder!==folder)mismatch();
  const key=pathKey(path);
  if(seen.has(next.uid)&&seen.get(next.uid)!==key)mismatch();
  seen.set(next.uid,key);
  const parts=path.split('/'),name=parts.pop();
  const current=await tree.find(await tree.walk(parts.join('/')),name);
  if(!current||current.uid!==row.uid||current.folder!==folder)mismatch();
  if(!folder&&(current.size!==next.size||Date.parse(current.modified)!==Date.parse(next.modified)))mismatch();
 }
 // Run synchronously inside the same transaction as the credential rotation.
 return ()=>{
  if(digest(JSON.stringify(references(db,config)))!==inspection.signature)mismatch();
  for(const r of rows){
   const result=db.prepare(`UPDATE ${r.table} SET remote_id=? WHERE company_id=? AND connector=? AND project=?
    AND ${r.folder?'base':'filename'}=? AND remote_id=?`).run(byPath.get(r.path).uid,config.company_id,config.connector,r.project,r.name,r.uid);
   if(result.changes!==1)mismatch();
  }
 };
}
