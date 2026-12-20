import {fail} from './security.mjs';

// The database's access level stays 'member' for a project leader. Only the
// exposed role changes, so existing admin checks and plan limits still apply.
export function projectRole(db,companyId,body,old=null){
 const {role}=body;
 if(!['admin','member','projectLeader'].includes(role))fail(400,'Ungültige Benutzerrolle.');
 if(role!=='projectLeader')return [role,0,'',''];
 const code=(key,fallback)=>{
  const raw=body[key]===undefined?fallback:body[key];
  if(typeof raw!=='string'||!/^[0-9]{0,12}$/.test(raw.trim()))fail(400,'Kostenstelle und Projektleiternummer dürfen jeweils bis zu 12 Ziffern enthalten.');
  return raw.trim();
 };
 const center=code('costCenter',old?.cost_center||'');
 const number=code('leaderNumber',old?.leader_number||'');
 if(number&&db.prepare("SELECT 1 FROM users WHERE company_id=? AND project_leader=1 AND cost_center=? AND leader_number=? AND deleted_at IS NULL AND id!=?").get(companyId,center,number,old?.id||'')){
  fail(409,'Diese Projektleiternummer ist in dieser Kostenstelle bereits vergeben.');
 }
 if(number&&db.prepare("SELECT 1 FROM users WHERE company_id=? AND project_leader=1 AND leader_number=? AND deleted_at IS NULL AND id!=?").get(companyId,number,old?.id||'')){
  const settings=db.prepare("SELECT data FROM records WHERE company_id=? AND area='documentSettings' AND id='settings'").get(companyId);
  if(settings&&Object.values(JSON.parse(settings.data)).some(s=>s.enabled&&s.mode==='leader'))fail(409,duplicateNumber);
 }
 return ['member',1,center,number];
}

export function leadersFor(db,companyId){
 return db.prepare("SELECT id,name,cost_center AS costCenter,leader_number AS leaderNumber FROM users WHERE company_id=? AND role='member' AND project_leader=1 AND enabled=1 AND deleted_at IS NULL AND leader_number!='' ORDER BY cost_center,leader_number,name").all(companyId);
}

const duplicateNumber='Projektleiternummer mehrfach vergeben. Bitte die Kostenstelle in den Nummernkreis einbeziehen oder eindeutige Projektleiternummern verwenden.';
export function checkLeaderNumbers(db,companyId,setting){
 if(setting.enabled&&setting.mode==='leader'&&db.prepare("SELECT 1 FROM users WHERE company_id=? AND project_leader=1 AND leader_number!='' AND deleted_at IS NULL GROUP BY leader_number HAVING count(*)>1 LIMIT 1").get(companyId))fail(409,duplicateNumber);
}
