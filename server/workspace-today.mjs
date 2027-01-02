import {randomUUID} from 'node:crypto';
import {fail} from './security.mjs';
import {swissDay} from '../platform/model.mjs';
import {materialStatus} from '../platform/material-model.mjs';
import {orderProofStatus} from '../platform/proof-model.mjs';
import {deliveryProgress} from '../platform/delivery-model.mjs';

// Use the order view's own checks. Only send display fields, never the full
// document, material list, prices or signatures to the dashboard.
function orderAlert(id,order,day) {
  const delivery=deliveryProgress(order);
  const due=delivery.count<delivery.total && order.deliveryDate && order.deliveryDate<=day ? order.deliveryDate : '';
  const customerMaterial=materialStatus(order)==='pending';
  const stock=!!order.inventory?.lines?.some(line=>line.missing>0);
  const {failed,open,unsigned}=orderProofStatus(order);
  if(!due&&!customerMaterial&&!stock&&!failed&&!open&&!unsigned&&!delivery.unsigned)return;
  return {id,number:order.number,project:order.project||order.customer||'',due,customerMaterial,stock,
    failed,open,unsigned,receipts:delivery.unsigned};
}

function taskFields(payload) {
  const text=typeof payload?.text==='string'?payload.text.trim():'';
  const due=payload?.due??'';
  if(!text||text.length>240||/[\x00-\x1f]/.test(text))fail(400,'Bitte eine Aufgabe mit maximal 240 Zeichen eingeben.');
  if(typeof due!=='string'||due&&(!/^\d{4}-\d\d-\d\d$/.test(due)||!Number.isFinite(Date.parse(due))||
      !new Date(due).toISOString().startsWith(due)))fail(400,'Ungültiges Datum.');
  return {text,due};
}

export function todayHandler({db,clock,json,allowed,requireArea}) {
  const tasks=db.prepare(`SELECT id,text,due,done,revision FROM workspace_tasks
    WHERE company_id=? AND user_id=? ORDER BY done,CASE WHEN done=0 THEN NULLIF(due,'') END ASC NULLS LAST,updated_at DESC,id`);
  const create=db.prepare('INSERT INTO workspace_tasks(company_id,user_id,id,text,due,updated_at) VALUES (?,?,?,?,?,?)');
  const where=' WHERE company_id=? AND user_id=? AND id=? AND revision=?';
  const update=db.prepare('UPDATE workspace_tasks SET text=?,due=?,updated_at=?,revision=revision+1'+where);
  const toggle=db.prepare('UPDATE workspace_tasks SET done=?,updated_at=?,revision=revision+1'+where);
  const remove=db.prepare('DELETE FROM workspace_tasks'+where);
  const edition=db.prepare("SELECT version FROM document_editions WHERE company_id=? AND area='orders'");
  const orders=db.prepare(`SELECT id,data FROM records WHERE company_id=? AND area='orders'
    AND data ->> '$.status' IN ('open','progress')`);
  // The edition changes on insert, update and delete. Cache only compact
  // summaries so refreshing idle dashboards does not reparse every order.
  const cache=new Map();
  function notices(current,day) {
    if(!allowed(current,'orders'))return [];
    requireArea(current,'orders');
    const company=current.company.id,version=edition.get(company)?.version;
    const previous=cache.get(company);
    if(previous?.day===day&&previous.version===version)return previous.items;
    const items=[];
    for(const {id,data} of orders.iterate(company)){
      const item=orderAlert(id,JSON.parse(data),day);
      if(item)items.push(item);
    }
    const rank=a=>a.due&&a.due<day?0:a.failed?1:a.due?2:a.customerMaterial||a.stock?3:a.receipts||a.unsigned?4:5;
    items.sort((a,b)=>rank(a)-rank(b)||a.due.localeCompare(b.due)||String(a.number).localeCompare(String(b.number),'de-CH',{numeric:true}));
    cache.set(company,{version,day,items});
    if(cache.size>32)cache.delete(cache.keys().next().value);
    return items;
  }

  const list=keys=>tasks.all(...keys).map(t=>({...t,done:Boolean(t.done)}));
  return function today({res,current,keys,method,path,payload}) {
    if(current.support)fail(403,'Im Supportzugriff nicht verfügbar.');
    if(method==='GET'&&path==='/api/company/workspace/today'){
      const day=swissDay(new Date(clock()));
      return json(res,{day,tasks:list(keys),orders:notices(current,day),bexio:!!current.bexio?.attention});
    }
    if(method==='POST'&&path==='/api/company/workspace/tasks'){
      const {text,due}=taskFields(payload);
      create.run(...keys,randomUUID(),text,due,clock());
      return json(res,{tasks:list(keys)},201);
    }
    const match=path.match(/^\/api\/company\/workspace\/tasks\/([a-f0-9-]{36})$/);
    if(!match||!['PATCH','DELETE'].includes(method))fail(405,'Methode nicht erlaubt.');
    if(!Number.isSafeInteger(payload?.revision)||payload.revision<1)fail(400,'Ungültige Version.');
    const target=[...keys,match[1],payload.revision];
    let result;
    if(method==='DELETE')result=remove.run(...target);
    else if(Object.hasOwn(payload,'done')){
      if(typeof payload.done!=='boolean')fail(400,'Ungültiger Aufgabenstatus.');
      result=toggle.run(Number(payload.done),clock(),...target);
    }else{
      const {text,due}=taskFields(payload);
      result=update.run(text,due,clock(),...target);
    }
    if(!result.changes)fail(409,'Diese Aufgabe wurde bereits geändert oder gelöscht. Bitte aktualisieren.');
    return json(res,{tasks:list(keys)});
  };
}
