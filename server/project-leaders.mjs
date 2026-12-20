import {fail} from './security.mjs';
import {eligible,leaderPart,projectCode} from '../platform/number-format.mjs';

function assignedCodes(db,companyId){
 // Inactive users retain their codes so reactivation cannot create duplicates.
 return db.prepare("SELECT id,cost_center AS costCenter,leader_number AS leaderNumber FROM users WHERE company_id=? AND project_leader=1 AND leader_number!='' AND deleted_at IS NULL").all(companyId);
}

// Check the displayed combination as well as the individual fields. With no
// separator, for instance, 1 + 234 and 12 + 34 would both read as 1234.
function distinctParts(setting,leaders){
 const parts=new Set();
 for(const leader of leaders){
  if(!eligible(setting,leader))continue;
  const part=leaderPart(setting,leader).toLowerCase();
  if(parts.has(part)){
   if(setting.mode==='leader')fail(409,'Projektleiternummer mehrfach vergeben. Bitte die Kostenstelle in den Nummernkreis einbeziehen oder eindeutige Projektleiternummern verwenden.');
   fail(409,'Zwei Kombinationen aus Kostenstelle und Projektleiternummer ergeben dieselbe Nummer. Bitte die Kennungen oder das Trennzeichen ändern.');
  }
  parts.add(part);
 }
}

// The database's access level stays 'member' for a project leader. Only the
// exposed role changes, so existing admin checks and plan limits still apply.
export function projectRole(db,companyId,body,old=null){
 const {role}=body;
 if(!['admin','member','projectLeader'].includes(role))fail(400,'Ungültige Benutzerrolle.');
 if(role!=='projectLeader')return [role,0,'',''];
 const costCenter=projectCode(body.costCenter===undefined?old?.cost_center??'':body.costCenter);
 const leaderNumber=projectCode(body.leaderNumber===undefined?old?.leader_number??'':body.leaderNumber);
 if(leaderNumber){
  const others=assignedCodes(db,companyId).filter(l=>l.id!==old?.id);
  if(others.some(l=>l.costCenter.toLowerCase()===costCenter.toLowerCase()&&l.leaderNumber.toLowerCase()===leaderNumber.toLowerCase())){
   fail(409,'Diese Projektleiternummer ist in dieser Kostenstelle bereits vergeben.');
  }
  const settings=db.prepare("SELECT data FROM records WHERE company_id=? AND area='documentSettings' AND id='settings'").get(companyId);
  if(settings){
   const leaders=[...others,{costCenter,leaderNumber}];
   for(const s of Object.values(JSON.parse(settings.data)))if(s.enabled&&s.mode!=='plain')distinctParts(s,leaders);
  }
 }
 return ['member',1,costCenter,leaderNumber];
}

export function leadersFor(db,companyId){
 return db.prepare("SELECT id,name,cost_center AS costCenter,leader_number AS leaderNumber FROM users WHERE company_id=? AND role='member' AND project_leader=1 AND enabled=1 AND deleted_at IS NULL AND leader_number!='' ORDER BY cost_center,leader_number,name").all(companyId);
}

export function checkLeaderNumbers(db,companyId,setting){
 if(setting.enabled&&setting.mode!=='plain')distinctParts(setting,assignedCodes(db,companyId));
}
