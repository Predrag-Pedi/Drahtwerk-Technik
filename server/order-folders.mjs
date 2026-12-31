import {digest,fail} from './security.mjs';
import {pathKey} from '../platform/filing-model.mjs';

// Only descend through current children of the verified order directory.
// A breadcrumb is a selection, never a path or a provider ID to open.
export async function orderFolder(db,config,plan,drive,base,trail,allowed){
 if(!Array.isArray(trail)||trail.length>64||trail.some(key=>typeof key!=='string'||!/^[a-f0-9]{64}$/.test(key)))
  fail(400,'Ungültige Ordnerauswahl.');
 const {company_id:c,connector}=config;
 const otherProjects=new Set(db.prepare('SELECT remote_id FROM filing_links WHERE company_id=? AND connector=? AND project<>?')
  .all(c,connector,plan.project).map(row=>row.remote_id));
 const mapped=new Map(),parents=new Map();
 for(const f of plan.folders){
  const key=pathKey(f.path);
  if(!mapped.has(key))mapped.set(key,[]);
  mapped.get(key).push(f);
  // Old templates can have intermediate folders without an assignment.
  const parts=key.split('/');
  while(parts.length>1){
   parts.pop();
   const parent=parts.join('/');
   if(!parents.has(parent))parents.set(parent,[]);
   parents.get(parent).push(f);
  }
 }
 function access(path){
  const key=pathKey(path),descendants=parents.get(key),group=mapped.get(key)||descendants;
  // An allowed target below a restricted directory needs a route through it.
  // Its files and unassigned children still use the directory's own rules.
  const enter=!group||group.some(f=>allowed(f))||descendants?.some(f=>allowed(f));
  return {enter,unclassified:!group||group.every(f=>allowed(f)),
   category:!group?'external':group.every(f=>f.plant)?'plant':'template'};
 }
 const crumbs=[];
 let dir=base,path='',rights=access('');
 function children(items){
  const result=[];
  for(const item of items){
   if(!item.folder||otherProjects.has(item.uid))continue;
   const next=path?path+'/'+item.name:item.name;
   const policy=access(next);
   // Unassigned children inherit the access requirements of their parent.
   if(!policy.enter||policy.category==='external'&&!rights.unclassified)continue;
   const key=digest(JSON.stringify([c,connector,plan.project,dir.uid,item.uid,item.name]));
   result.push({item,next,policy,key});
  }
  return result;
 }
 for(const key of trail){
  const matches=children(await drive.children(dir)).filter(child=>child.key===key);
  if(matches.length!==1)fail(404,'Ordner nicht mehr verfügbar. Bitte den Projektordner neu laden.');
  const child=matches[0];
  dir=child.item;path=child.next;rights=child.policy;
  crumbs.push({key,name:dir.name});
 }
 return {dir,path,crumbs,unclassified:rights.unclassified,folders:items=>children(items)
  .map(({key,item,policy})=>({key,name:item.name,category:policy.category}))};
}
