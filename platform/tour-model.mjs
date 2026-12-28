import {mayReadTool,pageTool,technicalTabs} from './model.mjs';
import {tools} from './tools.mjs';
import {templateTools} from './workshop-model.mjs';

export const tourPages={
 ...tools,
 workshopTemplates:['Werkstattvorlagen','portal.html?section=workshop']
};

// Resolve the open tool at the time of the click. Both the technical tables
// and the workshop editor can change tabs without reloading the page.
export function helpContext(account,path,hash,templateKey){
 const {user,company,permissions}=account||{};
 if(!company||!user||user.mustChangePassword||!permissions)return null;
 if(path==='portal.html'){
  if(!Object.hasOwn(templateTools,templateKey)||permissions[templateKey]!=='write')return null;
  return {key:'workshopTemplates',permissions:{[templateKey]:'write'}};
 }
 const allowed=k=>Object.hasOwn(tools,k)&&mayReadTool(k,permissions[k]);
 let key=pageTool(path,hash);
 if(key==='technical')key=Object.values(technicalTabs).find(allowed);
 return allowed(key)?{key,permissions}:null;
}
