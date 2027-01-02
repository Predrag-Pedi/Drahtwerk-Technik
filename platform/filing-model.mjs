// Company-defined relative paths. Never take a path from a download or upload request.
export const folderLabels={
 offer:'Offerte',confirmation:'Auftragsbestätigung',customer:'Kundenunterlagen',plans:'Pläne zur Offerte',
 schema:'Schema',dispo:'Dispo',routine:'Stücknachweis',design:'Bauartnachweis',declaration:'Konformitätserklärung',
 protocol:'Prüfprotokolle',photos:'Fotos',plantFiles:'Weitere Unterlagen',reports:'Regierapporte',delivery:'Lieferunterlagen',other:'Sonstiges'
};
export const plantKeys=['schema','dispo','routine','design','declaration','protocol','photos','plantFiles'];
export const projectKeys=['offer','confirmation','customer','plans','reports','delivery','other'];
export const scopeKeys={project:projectKeys,plant:plantKeys};
export const baseKeys=['offerBase','orderBase','cancelledBase','reportBase','plant'];
const offerKeys=['offer','customer','plans','other'];
export const defaults=()=>({
 offerBase:'Offerten/{jahr}/{nummer} – {projekt}',orderBase:'Aufträge/{jahr}/{nummer} – {projekt}',
 cancelledBase:'Archiv/{jahr}/{nummer} – {projekt}',reportBase:'Regierapporte/{jahr}/{nummer} – {projekt}',
 plant:'{typ} – {anlage}',
 dirs:{project:['Büro','Rapporte'],plant:[]},
 offer:'Büro',confirmation:'Büro',customer:'',plans:'',reports:'Rapporte',delivery:'',other:'',
 schema:'',dispo:'',routine:'',design:'',declaration:'',protocol:'',photos:'',plantFiles:''
});
export const sample={number:'AU-0100-100000',date:'2027-03-01',project:'Erweiterung Werkhalle',customer:'SchaltBase Demo',
 plants:[{id:'hv',name:'HV Hauptverteilung',typeNumber:'T-2027-0001'},{id:'uv',name:'UV Werkstatt',typeNumber:'T-2027-0002'}]};
const problem=message=>{throw Object.assign(new Error(message),{status:400});};
const reserved=/^(?:con|prn|aux|nul|com\d|lpt\d|desktop\.ini|thumbs\.db)(?:\.|$)/i;
const forbidden=/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/;
export const validName=s=>typeof s==='string'&&s.length>0&&s.length<=175&&encodeURIComponent(s.toWellFormed()).replace(/%[\dA-F]{2}/gi,'x').length<=244&&!forbidden.test(s)&&!reserved.test(s)&&!s.startsWith('.')&&!/[. ]$/.test(s)&&s.trim()===s;
export function cleanPart(v,n=62){
 const t=Array.from(String(v||'').normalize('NFC').replace(new RegExp(forbidden,'g'),'_').replace(/\s+/g,' ').trim()).slice(0,n).join('').replace(/^\.+|[ .]+$/g,'');
 return reserved.test(t)?'_'+t:t;
}
function validate(path){
 if(path.length>320||path.split('/').some(p=>!validName(p)))problem('Bitte einen gültigen relativen Ordnerpfad ohne leere Teile oder Sonderzeichen eingeben.');
 return path;
}
export function folderPath(template,d,p,i){
 const tokens={jahr:/^\d{4}/.exec(d.date)?.[0]||'Ohne Jahr',nummer:cleanPart(d.number,90)||'Ohne Nummer',projekt:cleanPart(d.project||d.customer)||'Projekt',
  kunde:cleanPart(d.customer)||'Kunde',typ:cleanPart(p?.typeNumber)||String(i+1).padStart(2,'0'),anlage:cleanPart(p?.name)||'Anlage',index:String(i+1).padStart(2,'0')};
 return validate(template.replace(/\{(\w+)\}/g,(_,key)=>tokens[key]));
}
export const pathKey=path=>path.normalize('NFC').toLowerCase();
export const parentOf=path=>path.split('/').slice(0,-1).join('/');
const within=(path,root)=>path===root||path.startsWith(root+'/');
const join=(...parts)=>parts.filter(Boolean).join('/');
const badDirectory=()=>problem('Bitte einen gültigen Ordnernamen ohne Schrägstriche oder Platzhalter eingeben.');
const duplicate=()=>problem('Ein Ordner mit diesem Namen ist bereits vorhanden.');

// Old projects retain the paths frozen in filing_links. Expand the previous
// flat settings into editable directories only when opening the template.
export function editableTemplate(t){
 if(t.dirs)return structuredClone(t);
 const next={...t,dirs:{}};
 for(const [scope,keys] of Object.entries(scopeKeys)){
  const dirs=new Map();
  for(const key of keys){
   let path='';
   for(const part of t[key].split('/')){
    const child=join(path,part);
    path=dirs.get(pathKey(child))||child;
    dirs.set(pathKey(child),path);
   }
   next[key]=path;
  }
  next.dirs[scope]=[...dirs.values()];
 }
 return next;
}

function checkDirectories(paths){
 if(!Array.isArray(paths)||paths.length>60)problem('Pro Bereich sind höchstens 60 Ordner möglich.');
 const seen=new Set();
 for(const path of paths){
  if(typeof path!=='string'||!path||path.length>150||/[{}]/.test(path))badDirectory();
  validate(path);
  if(seen.has(pathKey(path)))duplicate();
  seen.add(pathKey(path));
 }
 const allowed=new Set(['',...paths]);
 for(const path of paths)if(!allowed.has(parentOf(path)))problem('Der übergeordnete Ordner fehlt.');
 return allowed;
}

// Renaming moves the entire branch in the template. Removing it sends its
// document targets to the parent, never requesting an operation on the drive.
export function editDirectory(t,scope,{path,parent='',name,remove=false}){
 const next=structuredClone(t),dirs=next.dirs[scope],keys=scopeKeys[scope];
 if(!Array.isArray(dirs)||!Array.isArray(keys)||typeof parent!=='string'||(path!==undefined&&!dirs.includes(path)))badDirectory();
 const adding=path===undefined;
 if(remove&&adding)badDirectory();
 if(remove)parent=parentOf(path);
 if(parent&&!dirs.includes(parent)||!adding&&within(parent,path))badDirectory();
 if(!remove&&(!validName(name)||/[{}]/.test(name)))badDirectory();
 const target=remove?parent:join(parent,name);
 const map=p=>!adding&&within(p,path)?(remove?parent:target+p.slice(path.length)):p;
 next.dirs[scope]=adding?[...dirs,target]:dirs.filter(p=>!remove||!within(p,path)).map(map);
 checkDirectories(next.dirs[scope]);
 for(const key of keys)next[key]=map(t[key]);
 return next;
}

export function folderPlan(t,stage,doc){
 // Standalone notes share one directory. The delivery target in the
 // company template only applies to documents attached to an order.
 const base=stage==='delivery'?'Lieferscheine':folderPath(t[stage+'Base'],doc);
 const folders=[];
 function add(kind,path,p,relative=path){
  validate(join(base,path));
  folders.push({kind,path,relative,plant:p?.id||'',name:p?.name||'',typeNumber:p?.typeNumber||''});
 }
 if(stage==='report'||stage==='delivery'){
  add(stage==='report'?'reports':'delivery','');
  return {base,folders};
 }
 const projectPaths=new Set();
 function scopeFolders(scope,root='',p){
  const keys=scopeKeys[scope];
  for(const key of stage==='order'?keys:offerKeys)add(key,join(root,t[key]),p,t[key]);
  // A folder explicitly created without a document assignment is available
  // for manual uploads too. Never create a second route to an assigned path.
  t.dirs?.[scope].forEach((path,i)=>{
   if(!keys.some(key=>t[key]===path))add('extra:'+i,join(root,path),p,path);
  });
 }
 scopeFolders('project');
 if(stage!=='order')return {base,folders};
 for(const f of folders)if(f.path)projectPaths.add(pathKey(f.path));
 const paths=new Set();
 doc.plants.forEach((p,i)=>{
  let dir=folderPath(t.plant,doc,p,i);
  if(paths.has(pathKey(dir)))dir+=' – '+(i+1);
  const id=pathKey(dir);
  if(paths.has(id))problem('Ordner für die Anlagen müssen eindeutig sein. Bitte {index} in die Vorlage einfügen.');
  if(t.dirs&&[...projectPaths].some(path=>within(path,id)))
   problem('Anlagen und Projektunterlagen benötigen getrennte Zielordner.');
  paths.add(id);
  scopeFolders('plant',dir,p);
 });
 // Check actual expanded names too, including legacy templates.
 const owners=new Map();
 for(const f of folders){
  const path=pathKey(f.path);
  if(owners.has(path)&&owners.get(path)!==f.plant)problem('Anlagen und Projektunterlagen benötigen getrennte Zielordner.');
  owners.set(path,f.plant);
 }
 return {base,folders};
}

export function validateTemplate(raw){
 if(!raw||typeof raw!=='object')problem('Ordnervorlage fehlt.');
 const t={};
 for(const k of baseKeys){
  if(typeof raw[k]!=='string'||raw[k].length>150)problem('Bitte alle Ordner ausfüllen. Maximal 150 Zeichen je Pfad.');
  const v=raw[k].trim(),base=k.endsWith('Base');
  const rest=base?v.replace(/\{(jahr|nummer|projekt|kunde)\}/g,''):v.replace(/\{(index|typ|anlage)\}/g,'');
  if(/[{}]/.test(rest)||base&&!v.split('/').at(-1).includes('{nummer}')||!base&&!/\{(typ|anlage|index)\}/.test(v))
   problem('Bitte die Platzhalter prüfen. Der Projektordner muss {nummer} enthalten.');
  validate(v);t[k]=v;
 }
 if(raw.dirs!==undefined){
  t.dirs={};
  for(const [scope,keys] of Object.entries(scopeKeys)){
   const paths=raw.dirs?.[scope],allowed=checkDirectories(paths);
   t.dirs[scope]=[...paths];
   for(const k of keys){
    if(!allowed.has(raw[k]))problem('Bitte jedem Dokument einen vorhandenen Ordner zuweisen.');
    t[k]=raw[k];
   }
  }
 }else{
  // Accept settings from clients opened before the folder editor was introduced.
  for(const k of [...projectKeys,...plantKeys]){
   if(typeof raw[k]!=='string'||raw[k].length>150||/[{}]/.test(raw[k]))badDirectory();
   t[k]=validate(raw[k].trim());
  }
  for(const key of ['offer','reports','confirmation']){
   for(const k of [...projectKeys,'plant'])if(k!==key&&pathKey(t[k])===pathKey(t[key]))
    problem('Offerten, Auftragsbestätigungen und Rapporte benötigen getrennte Zielordner.');
  }
 }
 for(const stage of ['offer','order','cancelled','report'])folderPlan(t,stage,sample);
 return t;
}
export const maxFile=20*1024*1024;
export const accepted=['pdf','png','jpg','jpeg','webp','heic','heif','docx','xlsx','doc','xls','csv','txt','dxf','dwg','step','stp','zip'];
export const extension=name=>name.toLowerCase().split('.').at(-1);
export function fileType(name){
 if(!validName(name)||!name.includes('.')||!accepted.includes(extension(name)))problem('Dateiname oder Dateiformat nicht unterstützt.');
 return ({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'})[extension(name)]||'application/octet-stream';
}
