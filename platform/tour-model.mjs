import {mayReadTool,pageTool,technicalTabs} from './model.mjs';
import {office,workshop,tools} from './tools.mjs';
import {templateTools} from './workshop-model.mjs';

export const tourPages={
 dashboard:['Übersicht','index.html'],
 ...tools,
 documents:['Dokumente & Nummernkreise','portal.html?section=documents'],
 workshopTemplates:['Werkstattvorlagen','portal.html?section=workshop'],
 company:['Firmendaten','portal.html?section=company'],
 users:['Mitarbeitende','portal.html?section=users'],
 history:['Änderungsprotokoll','portal.html?section=history'],
 personal:['Mein Konto','portal.html?section=personal']
};
export function introChapters({permissions:p,user,company,support}){
 if(!company||!user||user.mustChangePassword||!p)return [];
 const admin=user.role==='admin',dev=user.role==='developer'&&!support;
 // Keep the offer, order and time report together so the practice order
 // can pass between them without ever being put in browser storage.
 const workflow=['offers','orders','reports'];
 const available=[...workflow,...office.filter(k=>!workflow.includes(k)),...workshop].filter(k=>mayReadTool(k,p[k]));
 return ['dashboard',...available,
  ...((admin||dev)&&['orders','offers','reports','customers'].some(k=>p[k]==='write')?['documents']:[]),
  ...(Object.keys(templateTools).some(k=>p[k]==='write')?['workshopTemplates']:[]),
  ...(admin?['company','users','history']:[]),'personal'];
}
export const unseenChapters=(available,seen)=>available.filter(k=>!seen.includes(k));
export function contextChapter(path,hash,section,allowed){
 if(path==='index.html')return 'dashboard';
 if(path==='portal.html')return allowed.includes(section)&&!tools[section]?section:section==='workshop'&&allowed.includes('workshopTemplates')?'workshopTemplates':'portal';
 const tool=pageTool(path,hash);
 if(tool==='technical')return Object.values(technicalTabs).find(k=>allowed.includes(k));
 return allowed.includes(tool)?tool:null;
}
