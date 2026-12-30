// Company-defined relative paths. Never take a path from a download or upload request.
export const folderLabels={
 offer:'Offerte',confirmation:'Auftragsbestätigung',customer:'Kundenunterlagen',plans:'Pläne zur Offerte',
 schema:'Schema',dispo:'Dispo',routine:'Stücknachweis',design:'Bauartnachweis',declaration:'Konformitätserklärung',
 protocol:'Prüfprotokolle',photos:'Fotos',plantFiles:'Weitere Unterlagen',reports:'Regierapporte',delivery:'Lieferunterlagen',other:'Sonstiges'
};
export const plantKeys=['schema','dispo','routine','design','declaration','protocol','photos','plantFiles'];
export const projectKeys=['offer','confirmation','customer','plans','reports','delivery','other'];
export const defaults=()=>({
 offerBase:'Offerten/{jahr}/{nummer} – {projekt}',orderBase:'Aufträge/{jahr}/{nummer} – {projekt}',
 cancelledBase:'Archiv/{jahr}/{nummer} – {projekt}',reportBase:'Regierapporte/{jahr}/{nummer} – {projekt}',
 plant:'04 Anlagen/{typ} – {anlage}',
 offer:'01 Offerte',confirmation:'02 Auftragsbestätigung',customer:'03 Kundenunterlagen',plans:'03 Kundenunterlagen/Pläne',
 schema:'Schema',dispo:'Dispo',routine:'Stücknachweis',design:'Bauartnachweis',declaration:'Konformitätserklärung',
 protocol:'Prüfprotokolle',photos:'Fotos',plantFiles:'Weitere Unterlagen',reports:'05 Regierapporte',delivery:'06 Lieferunterlagen',other:'07 Sonstiges'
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
export function folderPlan(t,stage,doc){
 const base=folderPath(t[stage+'Base'],doc);
 const folders=[];
 function add(kind,path,p){
  validate(base+'/'+path);
  if(p&&folders.some(f=>!f.plant&&f.path.normalize('NFC').toLowerCase()===path.normalize('NFC').toLowerCase()))
   problem('Anlagen und Projektunterlagen benötigen getrennte Zielordner.');
  folders.push({kind,path,plant:p?.id||'',name:p?.name||'',typeNumber:p?.typeNumber||''});
 }
 if(stage==='report')return {base,folders:[{kind:'reports',path:'',plant:''}]};
 for(const k of stage==='order'?projectKeys:['offer','customer','plans','other'])add(k,t[k]);
 const paths=new Set();
 if(stage==='order')doc.plants.forEach((p,i)=>{
  let dir=folderPath(t.plant,doc,p,i);
  if(paths.has(dir.normalize('NFC').toLowerCase()))dir+=' – '+(i+1);
  if(paths.has(dir.normalize('NFC').toLowerCase()))problem('Ordner für die Anlagen müssen eindeutig sein. Bitte {index} in die Vorlage einfügen.');
  paths.add(dir.normalize('NFC').toLowerCase());
  for(const k of plantKeys)add(k,dir+'/'+t[k],p);
 });
 return {base,folders};
}
export function validateTemplate(raw){
 if(!raw||typeof raw!=='object')problem('Ordnervorlage fehlt.');
 const t=defaults();
 for(const k of Object.keys(t)){
  if(typeof raw[k]!=='string'||raw[k].length>150)problem('Bitte alle Ordner ausfüllen. Maximal 150 Zeichen je Pfad.');
  const v=raw[k].trim(),base=k.endsWith('Base');
  const rest=base?v.replace(/\{(jahr|nummer|projekt|kunde)\}/g,''):k==='plant'?v.replace(/\{(index|typ|anlage)\}/g,''):v;
  if(/[{}]/.test(rest)||base&&!v.split('/').at(-1).includes('{nummer}')||k==='plant'&&!/\{(typ|anlage|index)\}/.test(v))
   problem('Bitte die Platzhalter prüfen. Der Projektordner muss {nummer} enthalten.');
  validate(v);t[k]=v;
 }
 for(const stage of ['offer','order','cancelled','report'])folderPlan(t,stage,sample);
 // Different access groups must not end up in the same folder.
 for(const key of ['offer','reports','confirmation']){
  for(const k of [...projectKeys,'plant'])if(k!==key&&t[k].toLowerCase()===t[key].toLowerCase())
   problem('Offerten, Auftragsbestätigungen und Rapporte benötigen getrennte Zielordner.');
 }
 return t;
}
export const maxFile=20*1024*1024;
export const accepted=['pdf','png','jpg','jpeg','webp','heic','heif','docx','xlsx','doc','xls','csv','txt','dxf','dwg','step','stp','zip'];
export const extension=name=>name.toLowerCase().split('.').at(-1);
export function fileType(name){
 if(!validName(name)||!name.includes('.')||!accepted.includes(extension(name)))problem('Dateiname oder Dateiformat nicht unterstützt.');
 return ({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'})[extension(name)]||'application/octet-stream';
}
