import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

// Written inside the same transaction as the record. Keep references only,
// coalesce rapid edits, and render the last saved version when the job runs.
export function scheduleFiling(db,c,area,id,delay=0){
 db.prepare(`INSERT INTO filing_jobs(company_id,area,ref,ticket,scheduled) VALUES(?,?,?,?,?)
  ON CONFLICT(company_id,area,ref) DO UPDATE SET ticket=excluded.ticket,scheduled=excluded.scheduled,error=NULL`)
  .run(c,area,id,randomUUID(),Date.now()+delay);
}
export function enqueueFiling(db,c,area,id,old,value){
 if(!['reports','orders','offers','cad','deliveries'].includes(area)||area==='offers'&&id!=='offers')return;
 if(!db.prepare('SELECT 1 FROM active_filing WHERE company_id=? AND provider IS NOT NULL').get(c))return;
 if(area==='cad'){
  // CAD saves on every edit. Coalesce changes and invalidate obsolete destinations.
  if(value?.orderId&&db.prepare("SELECT 1 FROM records WHERE company_id=? AND area='orders' AND id=?").get(c,value.orderId))
   scheduleFiling(db,c,area,id,3500);
  else if(old)
   db.prepare("DELETE FROM filing_jobs WHERE company_id=? AND area='cad' AND ref=?").run(c,id);
 }else if(area==='offers'){
  if(!Array.isArray(value))return;
  const before=old?JSON.parse(old):[];
  const prev=new Map((Array.isArray(before)?before:[]).map(x=>[x?.id,x]));
  for(const d of value)if(d?.number&&typeof d.id==='string'&&!isDeepStrictEqual(prev.get(d.id),d))
   scheduleFiling(db,c,area,d.id,2400);
 }else if(area==='deliveries'?value?.note?.number:value?.number)scheduleFiling(db,c,area,id,1200);
}
