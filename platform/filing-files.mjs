import {api,account,can,serverMode} from './client.mjs';
import {folderLabels,pathKey,fileType,accepted,maxFile} from './filing-model.mjs';
import {uiText} from '../ui/locale-text.mjs';
import {icon} from './tool-icons.mjs';

const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export const projectFiles=(area,id,action,params={})=>api('/company/filing/files',{method:'POST',body:{...params,area,id,action}});
export const fileBytes=data=>Uint8Array.fromBase64?Uint8Array.fromBase64(data):Uint8Array.from(atob(data),c=>c.charCodeAt(0));
const folderRef=f=>({kind:f.kind,plant:f.plant});
const encoded=file=>new Promise((resolve,reject)=>{
 const r=new FileReader();r.onerror=()=>reject(Error('Datei konnte nicht gelesen werden.'));
 r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(file);
});
const download=(href,name)=>{const a=document.createElement('a');a.href=href;a.download=name;a.click();};
const sizeLabel=n=>n<1048576?Math.ceil(n/1024)+' KB':(n/1048576).toFixed(1)+' MB';
const byName=(a,b)=>a.name.localeCompare(b.name,'de-CH',{numeric:true});
const providers={microsoft:'OneDrive',sharepoint:'SharePoint',google:'Google Drive',local:'Firmenserver'};
const folderTypes={external:'Eigener Ordner',template:'Vorlage',plant:'Anlage'};

function folderRows(crumbs,children){
 const path=['Projektordner',...crumbs.map(c=>c.name)].map((name,i)=>{
  const label=i?`<span translate="no">${esc(name)}</span>`:name;
  return i===crumbs.length?`<strong aria-current="page">${label}</strong>`:`<button type="button" data-level="${i}">${label}</button>`;
 }).join(icon('next'));
 const back=crumbs.length?`<button type="button" class="filing-back" data-level="${crumbs.length-1}" aria-label="Übergeordneter Ordner">${icon('back')}</button>`:'';
 const rows=children.map((f,i)=>`<button type="button" data-child="${i}">
  ${icon('folder')}<span translate="no">${esc(f.name)}</span>
  <small class="${f.category==='external'?'filing-custom':''}">${folderTypes[f.category]}</small>${icon('next')}</button>`).join('');
 return `<nav class="filing-crumbs" aria-label="Ordnerpfad">${back}${path}</nav>${rows}`;
}

export function bindFiles(button,area,id){
 if(!button)return;
 button.hidden=!serverMode||!id||!!account?.support;
 if(!button.hidden)button.onclick=()=>openFiles(area,id);
}

export async function openFiles(area,id,initial={}){
 const dialog=document.createElement('dialog');dialog.className='filing-dialog';dialog.dataset.uiText='';
 dialog.setAttribute('aria-labelledby','filingTitle');
 dialog.innerHTML=`<div class="filing-top"><h2 id="filingTitle">Dokumente & Bilder</h2><button type="button" data-close>Schliessen</button></div>
 <div class="filing-body"><div data-head></div><div role="status"></div><div data-content></div><div data-view></div></div>`;
 document.body.append(dialog);dialog.showModal();
 const $=s=>dialog.querySelector(s);
 const content=$('[data-content]'),head=$('[data-head]'),status=$('[role=status]'),view=$('[data-view]');
 const request=(action,b)=>projectFiles(area,id,action,b);
 let busy=false,info,href,timer,folder,files=[];
 let browsing=area==='orders',crumbs=[],children=[];
 const trail=()=>crumbs.map(c=>c.key);
 function clearView(){
  if(href)URL.revokeObjectURL(href);href=null;view.replaceChildren();
 }
 function msg(text='',bad=false){status.textContent=uiText(text);status.className=bad?'filing-error':'filing-note';}
 async function run(fn){
  if(busy)return;
  head.inert=content.inert=busy=true;
  msg('Wird geladen …');clearTimeout(timer);
  try{await fn();}catch(e){msg(e.message,true);}
  finally{head.inert=content.inert=busy=false;}
 }
 $('[data-close]').onclick=()=>dialog.close();
 dialog.onclose=()=>{clearTimeout(timer);clearView();dialog.remove();};
 function fileRows(items){
  files=items.sort(byName);
  return files.map((f,i)=>{
   let type;try{type=fileType(f.name);}catch{}
   const available=type&&f.size<=maxFile;
   return `<div class="filing-item"><div translate="no">${icon('file')}<strong>${esc(f.name)}</strong><small>${folderLabels[f.kind]?esc(uiText(folderLabels[f.kind]))+' · ':''}${sizeLabel(f.size)}${f.modified?' · '+new Date(f.modified).toLocaleDateString('de-CH'):''}</small></div>
    ${available?`<div>${type!=='application/octet-stream'?`<button type="button" data-view-file="${i}">Öffnen</button>`:''}<button type="button" data-download="${i}">Herunterladen</button></div>`:'<small>Direkt im Firmenordner öffnen</small>'}</div>`;
  }).join('');
 }
 async function list(){
  clearView();files=[];$('[data-files]').replaceChildren();
  const res=await request('list',folderRef(folder));
  $('[data-files]').innerHTML=fileRows(res.files)||'<p>Noch keine Dateien in diesem Ordner.</p>';
  msg();
 }
 async function browse(keys){
  clearView();
  let result;
  try{result=await request('browse',{trail:keys});}
  catch(e){
   if(e.status!==404||!keys.length)throw e;
   // A folder was moved, renamed, removed or is no longer accessible.
   content.replaceChildren();crumbs=[];
   await browse([]);
   msg(e.message,true);
   return;
  }
  crumbs=result.crumbs;children=result.folders.sort(byName);
  content.innerHTML=folderRows(crumbs,children)+fileRows(result.files)+
   (!files.length&&!children.length?'<p>Dieser Ordner ist leer.</p>':'');
  dialog.scrollTop=0;
  msg();
 }
 // A single folder can hold several document types with different permissions.
 // Only offer writable types for uploads and render the directory just once.
 async function selectFolder(f,preferred){
  const writable=info.folders.filter(x=>x.write&&x.plant===f.plant);
  const here=writable.filter(x=>pathKey(x.path)===pathKey(f.path));
  const choices=writable.filter(x=>folderLabels[x.kind]||x.kind===f.kind);
  const type=$('[data-upload-kind]');
  type.closest('label').hidden=choices.length<2;
  type.innerHTML=choices.map(x=>`<option value="${esc(x.kind)}">${esc(folderLabels[x.kind]||folderLabels.other)}</option>`).join('');
  const choose=x=>{
   folder=x;
   type.value=x.kind;
   $('[data-capture]').hidden=x.kind==='protocol'||area==='cad';
   $('[data-input]').accept=x.kind==='protocol'?'.pdf':accepted.map(k=>'.'+k).join(',');
  };
  type.onchange=()=>{
   const next=choices.find(x=>x.kind===type.value);
   if(here.includes(next))choose(next);
   else run(()=>choosePlant(next.plant,next.kind));
  };
  choose([preferred,'other','plantFiles','customer','photos','confirmation'].map(k=>here.find(x=>x.kind===k)).find(Boolean)||here[0]||f);
  $('[data-upload]').hidden=!here.length;
  $('[data-path]').textContent=f.path;
  await list();
 }
 async function choosePlant(plant,kind){
  const list=info.folders.filter(f=>f.plant===plant);
  const unique=new Map();
  for(const f of list)if(!unique.has(pathKey(f.path)))unique.set(pathKey(f.path),f);
  const folders=[...unique.values()].sort((a,b)=>a.relative.localeCompare(b.relative,'de-CH',{numeric:true}));
  const preferred=kind||folder?.kind||initial.kind;
  const main={orders:'confirmation',offers:'offer',reports:'reports'}[area];
  const target=list.find(i=>i.kind===preferred)||list.find(i=>i.kind===main);
  const f=target?unique.get(pathKey(target.path)):folders[0];
  const select=$('[data-kind]');
  select.innerHTML=folders.map(i=>`<option value="${esc(i.kind)}" ${i.relative?'translate="no"':''}>${esc(i.relative||(plant?'Anlagenordner':'Projektordner'))}</option>`).join('');
  select.value=f.kind;select.closest('label').hidden=folders.length===1;
  await selectFolder(f,preferred);
 }
 async function load(){
  info=await request('info');
  return render();
 }
 async function render(){
  clearView();content.replaceChildren();
  if(!info.ready)msg();
  if(!info.active){
   head.innerHTML=`<p>Für diesen Betrieb ist noch kein externer Speicher eingerichtet.</p>${['admin','developer'].includes(account.user.role)&&['orders','offers','reports'].some(k=>can(k,true))?'<a href="/portal.html?section=filing" target="_blank" rel="noopener">Projektablage einrichten</a>':'<p>Bitte wende dich an die Firmenverwaltung.</p>'}`;
   return;
  }
  const picker=area==='orders'&&info.ready;
  const writable=info.folders.some(f=>f.write);
  if(picker&&!writable)browsing=true;
  const location=`<div class="filing-location" translate="no">${esc(info.path)}</div>`;
  const state=info.error?`<span class="filing-error">${esc(info.error)}</span>`:info.pending?'<span>Die Ablage wird aktualisiert …</span>':'';
  const retry=can(area,true)?`<button type="button" data-retry>${info.ready?'PDFs aktualisieren':'Projektordner anlegen'}</button>`:'';
  head.innerHTML=picker?`<div class="filing-source">
    <svg width="28" height="28" aria-hidden="true"><use href="/ui/storage.svg#${esc(info.provider)}"/></svg>
    <div><strong>${providers[info.provider]}</strong>${location}</div>
    <button type="button" data-refresh>${icon('refresh')}Neu laden</button></div>
   ${state}${writable?`<div class="filing-modes">
    <button type="button" data-mode="browse" aria-pressed="${browsing}">${icon('folder')}Ordner &amp; Dateien</button>
    <button type="button" data-mode="upload" aria-pressed="${!browsing}">${icon('plus')}Dateien ablegen</button>
    ${retry}</div>`:''}`:
   `${location}<div class="filing-row">
   ${state||(!info.ready?'<span>Der Projektordner wurde noch nicht angelegt.</span>':'<span>Externer Firmenordner</span>')}
   ${retry}
   <button type="button" data-refresh>Neu laden</button></div>`;
  for(const button of head.querySelectorAll('[data-mode]'))button.onclick=()=>{
   const next=button.dataset.mode==='browse';
   if(next===browsing)return;
   run(()=>{
    if(!next){
     const path=pathKey(crumbs.map(c=>c.name).join('/'));
     const choices=info.folders.filter(f=>f.write&&pathKey(f.path)===path);
     folder=choices.find(f=>f.kind==='confirmation')||choices.find(f=>f.kind==='other')||choices[0];
    }
    browsing=next;
    return render();
   });
  };
  $('[data-refresh]').onclick=()=>run(load);
  if($('[data-retry]')){
   $('[data-retry]').disabled=!!info.pending&&!info.error;
   $('[data-retry]').onclick=()=>run(async()=>{await request('retry');await load();});
  }
  if(info.pending&&!info.error&&dialog.open)timer=setTimeout(()=>run(load),3000);
  if(!info.ready)return;
  if(browsing)return browse(trail());
  if(!info.folders.length)return;
  await showChooser();
 }
 async function showChooser(){
  const plants=new Map(info.folders.map(f=>[f.plant,[f.typeNumber,f.name].filter(Boolean).join(' · ')]));
  const plant=plants.has(folder?.plant)?folder.plant:plants.has(initial.plant)?initial.plant:plants.keys().next().value;
  content.innerHTML=`${area==='orders'?'<p>Dateien und Fotos werden in den Ordnern der Firmenvorlage abgelegt.</p>':''}<div class="filing-select">
   <label ${plants.size===1?'hidden':''}>Projekt oder Anlage<select data-plant>${[...plants].map(([k,v])=>`<option ${v?'translate="no"':''} value="${esc(k)}">${esc(v||'Gesamtes Projekt')}</option>`).join('')}</select></label>
   <label>Ordner<select data-kind></select></label></div><small data-path translate="no"></small>
   <div class="filing-drop" data-upload hidden><input type="file" data-input multiple hidden><input type="file" data-camera accept="image/*" capture="environment" hidden>
   <div class="filing-row"><label hidden>Dokumentart<select data-upload-kind></select></label><button type="button" class="primary" data-choose>Dateien hochladen</button>
   <button type="button" data-capture>Foto aufnehmen</button><small>Bis 20 MB je Datei · Hier ablegen oder auswählen</small></div></div>
   <div data-files></div>`;
  const picker=$('[data-plant]');picker.value=plant;picker.onchange=()=>run(()=>choosePlant(picker.value));
  $('[data-kind]').onchange=e=>run(()=>selectFolder(info.folders.find(f=>f.plant===picker.value&&f.kind===e.target.value)));
  $('[data-capture]').onclick=()=>$('[data-camera]').click();
  $('[data-choose]').onclick=()=>$('[data-input]').click();
  for(const input of dialog.querySelectorAll('input[type=file]'))input.onchange=()=>{const list=[...input.files];input.value='';upload(list,input.hasAttribute('data-camera'));};
  const drop=$('[data-upload]');
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over');};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');upload([...e.dataTransfer.files]);};
  await choosePlant(plant);
 }
 function upload(chosen,camera=false){
  if(!folder?.write||!chosen.length)return;
  run(async()=>{
   const errors=[];let count=0;
   const photo=info.folders.find(x=>x.write&&x.kind==='photos'&&x.plant===folder.plant);
   for(const file of chosen){
    try{
     const name=camera?'Foto '+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.'+file.name.split('.').at(-1):file.name;
     fileType(name);
     if(!file.size||file.size>maxFile)throw Error('Bitte eine Datei bis 20 MB auswählen.');
     msg('Datei wird übertragen …');
     const target=photo&&(camera||photo.path===folder.path&&folder.kind==='plantFiles'&&file.type.startsWith('image/'))?photo:folder;
     await request('upload',{...folderRef(target),data:await encoded(file),name});count++;
    }catch(e){errors.push(file.name+' · '+e.message);}
   }
   if(camera&&photo&&count)await choosePlant(photo.plant,photo.kind);
   else await list();
   msg(errors.join('\n')||uiText('Dateien hochgeladen')+' · '+count,!!errors.length);
  });
 }
 content.onclick=e=>{
  const child=e.target.closest('[data-child]'),level=e.target.closest('[data-level]');
  if(child)return run(()=>browse([...trail(),children[child.dataset.child].key]));
  if(level)return run(()=>browse(trail().slice(0,Number(level.dataset.level))));
  const btn=e.target.closest('button[data-download],button[data-view-file]');if(!btn)return;
  run(async()=>{
   clearView();
   const file=files[Number(btn.dataset.download??btn.dataset.viewFile)];
   const ref=browsing?{trail:trail()}:folderRef(folder);
   const {data,type}=await request('download',{...ref,name:file.name});
   if(!dialog.open)return;
   const bytes=fileBytes(data);
   if(type==='application/pdf'&&new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('Diese Datei ist kein PDF.');
   const link=URL.createObjectURL(new Blob([bytes],{type}));
   if(btn.hasAttribute('data-download')){
    download(link,file.name);setTimeout(()=>URL.revokeObjectURL(link),60000);
   }else{
    href=link;
    const preview=document.createElement(type.startsWith('image/')?'img':'iframe');
    preview.src=link;preview.title=file.name;preview.alt=file.name;
    view.append(preview);view.scrollIntoView({block:'nearest'});
   }
   msg();
  });
 };
 await run(load);
}
