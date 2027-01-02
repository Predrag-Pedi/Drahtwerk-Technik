import {setImmediate} from 'node:timers/promises';
import {readFileSync} from 'node:fs';
import {actionLabels} from '../platform/activity-labels.mjs';
import {permissionLabels} from '../platform/model.mjs';
import {fail} from './security.mjs';

const companyActions=`(a.action LIKE 'user.%' OR a.action LIKE 'company.%' OR a.action LIKE 'order.%' OR a.action LIKE 'delivery.%' OR a.action LIKE 'proof.%' OR a.action LIKE 'document.%'
 OR a.action LIKE 'record.%' OR a.action LIKE 'inventory.%' OR a.action LIKE 'planning.%' OR a.action LIKE 'workshop.%'
 OR a.action IN ('catalog.imported','offers.leader','orders.leader','profile.saved'))`;
const tools={catalog:'offers',offers:'offers',order:'orders',delivery:'orders',orders:'orders',proof:'orders',inventory:'inventory',planning:'planning'};
const fold=value=>value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'');
const translations=new Map();
function translatedActions(language){
 if(!['fr','it','en'].includes(language))return {};
 if(!translations.has(language)){
  const catalogue=JSON.parse(readFileSync(new URL(`../ui/locales/${language}.json`,import.meta.url),'utf8'));
  translations.set(language,Object.fromEntries(Object.entries(actionLabels).map(([key,value])=>[key,catalogue[value]])));
 }
 return translations.get(language);
}

// Match only the company-visible description, never hidden IDs, support metadata
// or the title of a document in a tool the administrator cannot read.
function companyTarget(row,s,recordLabel){
 const {action,target}=row,type=action.split('.')[0];
 const [area,id]=String(target||'').split(':');
 const mail=action==='document.mailed'||action==='document.mailError';
 const access=({cadTemplates:'cad',heatTemplate:'heat',planningEvents:'planning'})[area]||area.replace(/^workshop-/,'');
 const key=mail||type==='record'||type==='workshop'?access:tools[type];
 if(key&&!['read','write'].includes(s.permissions[key]))return undefined;
 if(type==='user'&&action!=='user.deputy')return row.subject||'–';
 if(type==='company')return s.company.name;
 if(mail)return (area==='orders'?'Auftragsbestätigung':'Offerte')+' · '+target.slice(area.length+1);
 if(type==='record'&&id){
  const title=({offers:'Offerten',customers:'Kunden',reports:'Regierapporte',cad:'Schema & Dispo'})[area]||area;
  const label=recordLabel(area,id);
  return label?title+' · '+label:title;
 }
 if(type==='planning'){
  if(action==='planning.holidays')return target.slice(5);
  if(action==='planning.schedule')return 'Einsatzplanung';
  return recordLabel(action==='planning.staff'?'planningStaff':'planningEvents',target)||'Einsatzplanung';
 }
 if(type==='inventory'){
  if(action==='inventory.saved'){
   // New entries refer to the immutable movement. Older ones only have an item ID.
   return (id&&recordLabel('inventoryMovements',id))||recordLabel('inventoryItems',area)||'Lager';
  }
  return recordLabel('inventoryOrders',target)||'Lager';
 }
 if(type==='delivery')return recordLabel('deliveries',target)||target;
 if(type==='order')return recordLabel('orders',target)||target;
 return target;
}

// Platform activity uses the account directory and the audit log only. Resolving
// customer document titles here would bypass the separate support approval.
function platformTarget(row){
 if(row.subject)return row.subject;
 if(row.action.startsWith('company.'))return '';
 if(/^(record|workshop)\./.test(row.action))return permissionLabels[row.target?.split(':')[0]]||'';
 if(row.action.startsWith('support.'))return '';
 return row.target;
}

export async function activityPage(db,s,params,closed=()=>false){
 const platform=s.user.role==='developer',paged=platform||params.has('paged');
 const size=paged?50:100,company=platform?params.get('company'):s.company.id;
 const actor=params.get('actor'),q=(params.get('q')||'').trim();
 let before=params.has('before')?Number(params.get('before')):Number.MAX_SAFE_INTEGER;
 if(!Number.isSafeInteger(before)||before<=0||q.length>160||actor?.length>100||company?.length>100)fail(400,'Ungültige Suche.');
 const needle=fold(q),terms=needle.split(/\s+/).filter(Boolean),translated=q?translatedActions(params.get('lang')):{};
 const conditions=['a.id < ?'],args=[];
 if(!platform)conditions.push(companyActions);
 if(!platform||company){conditions.push('a.company_id=?');args.push(company);}
 if(actor){conditions.push('a.actor=?','u.id IS NOT NULL');args.push(actor);}
 const query=db.prepare(`SELECT a.id,a.at,a.action,a.target,u.name AS actor,
    CASE WHEN u.deleted_at IS NULL THEN u.email END AS login,subject.name AS subject,
    CASE WHEN subject.deleted_at IS NULL THEN subject.email END AS subjectLogin,
    a.company_id AS companyId,a.actor AS actorId
   FROM audit a LEFT JOIN users u ON u.id=a.actor ${platform?'':'AND u.company_id=a.company_id'}
   LEFT JOIN users subject ON a.action LIKE 'user.%' AND a.action!='user.deputy' AND subject.id=a.target AND subject.company_id=a.company_id
   WHERE ${conditions.join(' AND ')} ORDER BY a.id DESC LIMIT 512`);
 const record=platform?null:db.prepare(`SELECT trim(concat_ws(' · ',nullif(data->>'$.number',''),nullif(data->>'$.article',''),nullif(data->>'$.name',''),
   nullif(data->>'$.title',''),nullif(data->>'$.project',''),nullif(data->>'$.customer',''))) AS label
   FROM records WHERE company_id=? AND area=? AND id=?`);
 // A single drawing can produce many saves. Resolve repeated titles only once
 // per request and avoid parsing the same company profile for every event.
 const profiles=platform?db.prepare(`SELECT data ->> '$.name' AS name FROM companies
   WHERE id=? AND NOT coalesce(data ->> '$.internalWorkspace',0)`):null;
 const cache=new Map();
 const deleted=platform?null:db.prepare('SELECT title FROM recycle WHERE company_id=? AND area=? AND record_id=?');
 let offers;
 function description(area,id){
  if(area==='deliveries')return db.prepare("SELECT data->>'$.note.number' AS number FROM records WHERE company_id=? AND area='deliveries' AND id=?").get(company,id)?.number;
  if(area==='offers'){
   if(id==='offers')return '';
   // Read only the identifying fields, once per search.
   offers??=new Map(db.prepare(`SELECT item.value->>'$.id' AS id, item.value->>'$.number' AS number,
    item.value->>'$.project' AS project,item.value->>'$.customer' AS customer
    FROM records r,json_each(r.data) item WHERE r.company_id=? AND r.area='offers' AND r.id='offers' AND item.type='object'`)
    .all(company).map(o=>[o.id,[o.number,o.project,o.customer].filter(Boolean).join(' · ')]));
   return offers.get(id);
  }
  if(area==='inventoryMovements'){
   const movement=db.prepare("SELECT data FROM records WHERE company_id=? AND area='inventoryMovements' AND id=?").get(company,id);
   if(!movement)return;
   const m=JSON.parse(movement.data);
   return [m.article,m.name,m.before+' → '+m.after+' '+m.unit].filter(Boolean).join(' · ');
  }
  return record.get(company,area,id)?.label;
 }
 function label(area,id){
  const key=area+':'+id;
  if(!cache.has(key)){
   if(cache.size>=1024)cache.clear();
   cache.set(key,platform?profiles.get(id)?.name:description(area,id)||deleted.get(company,area,id)?.title);
  }
  return cache.get(key);
 }
 const rows=[];
 let next=null;
 // Seek by ID, so concurrent saves cannot duplicate or skip older results.
 // Yield between batches during a long search and stop if the user changes it.
 while(!closed()){
  let scanned=0;
  for(const row of query.iterate(before,...args)){
   scanned++;
   before=row.id;
   const target=platform?platformTarget(row):companyTarget(row,s,label);
   if(target===undefined)continue;
   const {at,action}=row;
   const entry={at,action,target,actor:row.actor};
   if(paged){
    entry.actor||=platform?(row.actorId?'Entfernter Benutzer':'System'):'Plattform';
    entry.login=row.login||'';
   }
   if(platform){
    entry.company=label('company',row.companyId)||'Plattform';
    if(row.target&&row.target!==target)entry.detail=row.target;
   }
   if(terms.length){
    const text=fold([entry.actor,entry.login,entry.company,target,row.subjectLogin,action,actionLabels[action],translated[action]].join(' '));
    if(!terms.every(part=>text.includes(part))&&!(entry.detail&&fold(entry.detail).includes(needle)))continue;
   }
   if(rows.length===size)return {rows,next};
   rows.push(entry);
   if(!paged&&rows.length===size)return rows;
   next=row.id;
  }
  if(scanned<512)break;
  await setImmediate();
 }
 return paged?{rows,next:null}:rows;
}
