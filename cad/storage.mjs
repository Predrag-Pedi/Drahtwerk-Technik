import {serverMode,listRecords,writeRecord,deleteRecord} from '../platform/client.mjs';
const open=name=>new Promise((resolve,reject)=>{
 const r=indexedDB.open(name,1);
 r.onupgradeneeded=()=>r.result.createObjectStore('projects',{keyPath:'id'});
 r.onsuccess=()=>resolve(r.result);
 r.onerror=()=>reject(r.error);
});
async function records(area,action,value){
 if(serverMode){
  if(action==='list')return (await listRecords(area)).map(r=>area==='cad'?r.value:{...r.value,id:r.id});
  if(action==='save')return writeRecord(area,value.id,value);
  return deleteRecord(area,value);
 }
 const db=await open(area==='cad'?'drahtwerk-cad':'schaltbase-cad-templates');
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('projects',action==='list'?'readonly':'readwrite'),s=tx.objectStore('projects');
  const r=action==='list'?s.getAll():action==='save'?s.put(value):s.delete(value);
  let result;
  r.onsuccess=()=>result=r.result;
  tx.oncomplete=()=>{db.close();resolve(result);};
  tx.onerror=()=>{db.close();reject(tx.error);};
  tx.onabort=()=>{db.close();reject(tx.error||Error('Speichern abgebrochen'));};
 });
}
export const database=(action,value)=>records('cad',action,value);
export const companyTemplates=(action,value)=>records('cadTemplates',action,value);
