import {logChange} from './changes.mjs';
import {audit} from './db.mjs';
import {fail} from './security.mjs';
import {leadersFor} from './project-leaders.mjs';
import {swissDay} from '../platform/model.mjs';
import {eligible,numberTitles,numberScope,settingsWithDefaults} from '../platform/number-format.mjs';

function validDate(v){
 if(typeof v!=='string'||!/^\d{4}-\d\d-\d\d$/.test(v))return false;
 const date=new Date(v);
 return Number.isFinite(date.getTime())&&date.toISOString().startsWith(v);
}

// No additional tool rights are granted by a filter, assignment or substitution.
export function projectService({db,body,json,freshSession,requireArea,requireRole,clock}){
 const day=()=>swissDay(new Date(clock()));
 const deputies=id=>db.prepare(`SELECT leader_id AS leaderId,deputy_id AS deputyId,starts_on AS start,ends_on AS end
  FROM project_deputies WHERE company_id=?`).all(id);
 function team(id,leaders){
  const raw=db.prepare("SELECT data FROM records WHERE company_id=? AND area='documentSettings' AND id='settings'").get(id);
  const settings=settingsWithDefaults(raw?JSON.parse(raw.data):null);
  const series=db.prepare('SELECT next FROM document_series WHERE company_id=? AND kind=? AND scope=?');
  const warnings=[],requirements=[];
  for(const [kind,setting] of Object.entries(settings)){
   if(!setting.enabled||setting.mode==='plain')continue;
   const available=leaders.filter(l=>eligible(setting,l)),title=numberTitles[kind];
   requirements.push({title,center:setting.mode==='centerLeader'});
   if(!available.length)warnings.push(title+' · Kein aktiver Projektleiter mit passenden Nummern.');
   if(setting.fromOffer)continue;
   for(const leader of available){
    const scope=numberScope(setting,day().slice(0,4),leader);
    const remaining=10**setting.digits-(series.get(id,kind,scope)?.next??setting.next);
    if(remaining<=Math.min(50,Math.ceil(10**setting.digits/10))){
     warnings.push(title+' · '+leader.name+' · '+(remaining>0?'Noch höchstens '+remaining+' Nummern.':'Nummernkreis ausgeschöpft.')+' Bitte die Stellenzahl prüfen.');
    }
   }
  }
  return {deputies:deputies(id),requirements,warnings,today:day()};
 }
 function readOwners(company,kind){
  // The numbering ledger keeps its original leader forever. An explicit
  // unassignment (NULL) also overrides the original leader.
  return db.prepare(`SELECT document_id AS id,leader_id AS leaderId,revision FROM project_owners
    WHERE company_id=? AND kind=?
    UNION ALL SELECT document_id,leader_id,0 FROM number_details n
    WHERE company_id=? AND kind=? AND leader_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM project_owners o WHERE o.company_id=n.company_id AND o.kind=n.kind AND o.document_id=n.document_id)`)
    .all(company,kind,company,kind);
 }
 function assign(current,area,kind,leaders,b){
  const company=current.company.id;
  if(!b.id||typeof b.id!=='string'||b.id.length>200)fail(400,'Ungültiges Dokument.');
  const leader=leaders.find(l=>l.id===b.leaderId);
  if(!leader&&b.leaderId!==null)fail(400,'Bitte einen aktiven Projektleiter mit Nummer wählen.');
  const doc=kind==='order'?
   db.prepare("SELECT data ->> '$.number' AS number FROM records WHERE company_id=? AND area='orders' AND id=?").get(company,b.id):
   db.prepare(`SELECT d.value ->> '$.number' AS number FROM records r,json_each(r.data) d
     WHERE r.company_id=? AND r.area='offers' AND r.id='offers' AND d.value ->> '$.id'=? LIMIT 1`).get(company,b.id);
  if(!doc)fail(404,'Dokument nicht gefunden.');
  const before=readOwners(company,kind).find(d=>d.id===b.id);
  if((before?.revision??0)!==b.revision||(before?.leaderId??null)!==b.previous)fail(409,'Projektleitung wurde geändert. Bitte neu laden.');
  const revision=b.revision+1;
  db.prepare(`INSERT INTO project_owners VALUES(?,?,?,?,?) ON CONFLICT(company_id,kind,document_id)
    DO UPDATE SET leader_id=excluded.leader_id,revision=excluded.revision`).run(company,kind,b.id,b.leaderId,revision);
  const old=leaders.find(l=>l.id===b.previous)?.name||(b.previous?'Inaktiv':'Ohne Zuordnung');
  if(b.previous!==b.leaderId)logChange(db,current,clock,area,b.id,doc.number,
    [{field:'Projektleitung',action:'changed',from:old,to:leader?.name||'Ohne Zuordnung'}]);
  audit(db,current.user.id,company,area+'.leader',[doc.number,old+' → '+(leader?.name||'Ohne Zuordnung')].join(' · '));
  return {id:b.id,leaderId:b.leaderId,revision};
 }
 function updateDeputy(s,leaders,b){
  const company=s.company.id;
  if(typeof b.leaderId!=='string')fail(400,'Projektleiter fehlt.');
  if(b.deputyId===null){
   db.prepare('DELETE FROM project_deputies WHERE company_id=? AND leader_id=?').run(company,b.leaderId);
  }else{
   if(b.leaderId===b.deputyId||![b.leaderId,b.deputyId].every(id=>leaders.some(l=>l.id===id)))fail(400,'Zwei verschiedene aktive Projektleiter wählen.');
   if(!validDate(b.start)||!validDate(b.end)||b.start>b.end)fail(400,'Gültigen Zeitraum angeben.');
   db.prepare(`INSERT INTO project_deputies VALUES (?,?,?,?,?) ON CONFLICT(company_id,leader_id) DO UPDATE SET
     deputy_id=excluded.deputy_id,starts_on=excluded.starts_on,ends_on=excluded.ends_on`).run(company,b.leaderId,b.deputyId,b.start,b.end);
  }
  audit(db,s.user.id,company,'user.deputy',leaders.find(l=>l.id===b.leaderId)?.name||'Inaktiv');
  return team(company,leaders);
 }
 return async function handle({req,res,s,method,path}){
  const b=method==='GET'?null:await body(req,4096);
  const current=method==='GET'?s:freshSession(req,s),company=current.company?.id;
  if(!company)fail(403,'Kein Betrieb gewählt.');
  if(path.startsWith('/api/company/users/')){
   requireRole(current,'admin','developer');
   if(path.endsWith('/history')&&method==='GET'){
    requireRole(current,'admin');
    // Show company activity only. Exclude global events and sensitive support metadata.
    const rows=db.prepare(`SELECT a.at,a.action,a.target,u.name AS actor FROM audit a LEFT JOIN users u
     ON u.id=a.actor AND u.company_id=a.company_id WHERE a.company_id=? AND
     (a.action LIKE 'user.%' OR a.action LIKE 'company.%' OR a.action LIKE 'order.%' OR a.action LIKE 'document.%'
      OR a.action LIKE 'record.%' OR a.action LIKE 'inventory.%' OR a.action LIKE 'planning.%' OR a.action LIKE 'workshop.%'
      OR a.action='catalog.imported' OR a.action IN ('offers.leader','orders.leader','profile.saved'))
     ORDER BY a.id DESC LIMIT 100`).all(company);
    const record=db.prepare(`SELECT coalesce(data ->> '$.number',data ->> '$.name',data ->> '$.title') AS label
     FROM records WHERE company_id=? AND area=? AND id=?`);
    const member=db.prepare('SELECT name FROM users WHERE company_id=? AND id=?');
    const activity=[];
    for(const r of rows){
     const [type]=r.action.split('.');
     const [area,id]=String(r.target||'').split(':');
     const mail=['document.mailed','document.mailError'].includes(r.action);
     const key=(mail||['record','workshop'].includes(type))?area:({catalog:'offers',offers:'offers',order:'orders',orders:'orders',inventory:'inventory',planning:'planning'})[type];
     if(key&&!['read','write'].includes(current.permissions[key]))continue;
     if(type==='user'&&r.action!=='user.deputy')r.target=member.get(company,r.target)?.name||'–';
     if(type==='company')r.target=current.company.name;
     if(mail)r.target=(area==='orders'?'Auftragsbestätigung':'Offerte')+' · '+r.target.slice(area.length+1);
     if(type==='record'&&id){
      const title=({offers:'Offerten',customers:'Kunden',reports:'Regierapporte',cad:'Schema & Dispo'})[area]||area;
      const label=record.get(company,area,id)?.label;
      r.target=label?title+' · '+label:title;
     }
     if(type==='planning'){
       if(r.action==='planning.holidays')r.target=r.target.slice(5);
       else if(r.action==='planning.schedule')r.target='Einsatzplanung';
       else r.target=record.get(company,r.action==='planning.staff'?'planningStaff':'planningEvents',r.target)?.label||'Einsatzplanung';
     }
     if(type==='order')r.target=record.get(company,'orders',r.target)?.label||r.target;
     activity.push(r);
    }
    return json(res,activity);
   }
   if(path.endsWith('/project-team')){
    const leaders=leadersFor(db,company);
    if(method==='GET')return json(res,team(company,leaders));
    if(method==='PUT')return json(res,updateDeputy(current,leaders,b));
   }
   fail(405,'Methode nicht erlaubt.');
  }
  const match=path.match(/^\/api\/company\/project-view\/(orders|offers)$/);
  if(!match)fail(404,'Unbekannter Bereich.');
  const area=match[1],kind=area==='orders'?'order':'offer';
  requireArea(current,area,method==='PATCH');
  const leaders=leadersFor(db,company),user=current.user.id;
  const mine=leaders.some(l=>l.id===user);
  const validScope=scope=>['all','unassigned'].includes(scope)||(mine&&scope==='mine')||leaders.some(l=>scope==='leader:'+l.id);
  const validCenter=center=>center===''||leaders.some(l=>l.costCenter===center);
  if(method==='GET'){
   const saved=db.prepare('SELECT scope,cost_center AS center FROM project_views WHERE company_id=? AND user_id=? AND area=?').get(company,user,area);
   const scope=validScope(saved?.scope)?saved.scope:mine?'mine':'all';
   const cover=mine?deputies(company).filter(d=>d.deputyId===user&&d.start<=day()&&day()<=d.end&&leaders.some(l=>l.id===d.leaderId)).map(d=>d.leaderId):[];
   return json(res,{leaders,owners:leaders.length?readOwners(company,kind):[],cover,scope:leaders.length?scope:'all',center:validCenter(saved?.center)?saved.center:''});
  }
  if(method==='PUT'){
   if(!validScope(b.scope)||!validCenter(b.center))fail(400,'Ungültiger Filter. Bitte neu laden.');
   db.prepare(`INSERT INTO project_views VALUES (?,?,?,?,?) ON CONFLICT(company_id,user_id,area)
    DO UPDATE SET scope=excluded.scope,cost_center=excluded.cost_center`).run(company,user,area,b.scope,b.center);
   return json(res,{ok:true});
  }
  if(method==='PATCH'){
   db.exec('BEGIN IMMEDIATE');
   let result;
   try{result=assign(current,area,kind,leaders,b);db.exec('COMMIT');}
   catch(e){db.exec('ROLLBACK');throw e;}
   return json(res,result);
  }
  fail(405,'Methode nicht erlaubt.');
 };
}
