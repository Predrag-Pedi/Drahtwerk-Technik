import {api,account,can,serverMode} from './client.mjs';
import {folderLabels,fileType,accepted,maxFile} from './filing-model.mjs';
import {uiText} from '../ui/locale-text.mjs';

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
 async function list(){
  clearView();files=[];$('[data-files]').replaceChildren();
  const res=await request('list',folderRef(folder));files=res.files.sort((a,b)=>a.name.localeCompare(b.name,'de-CH',{numeric:true}));
  $('[data-files]').innerHTML=files.map((f,i)=>{
   let type;try{type=fileType(f.name);}catch{}
   const available=type&&f.size<=maxFile;
   return `<div class="filing-item"><div translate="no"><strong>${esc(f.name)}</strong><small>${sizeLabel(f.size)}${f.modified?' · '+new Date(f.modified).toLocaleDateString('de-CH'):''}</small></div>
    ${available?`<div>${type!=='application/octet-stream'?`<button type="button" data-view-file="${i}">Öffnen</button>`:''}<button type="button" data-download="${i}">Herunterladen</button></div>`:'<small>Direkt im Firmenordner öffnen</small>'}</div>`;
  }).join('')||'<p>Noch keine Dateien in diesem Ordner.</p>';
  msg();
 }
 async function selectFolder(f){
  folder=f;
  $('[data-upload]').hidden=!f.write;
  $('[data-capture]').hidden=f.kind==='protocol';
  $('[data-path]').textContent=f.path||info.path;
  $('[data-input]').accept=f.kind==='protocol'?'.pdf':accepted.map(k=>'.'+k).join(',');
  await list();
 }
 async function choosePlant(plant){
  const list=info.folders.filter(f=>f.plant===plant);
  const f=list.find(i=>i.kind===(folder?.kind||initial.kind))||list[0];
  $('[data-kind]').innerHTML=list.map(i=>`<option value="${esc(i.kind)}">${esc(folderLabels[i.kind])}</option>`).join('');
  $('[data-kind]').value=f.kind;
  await selectFolder(f);
 }
 async function load(){
  info=await request('info');
  clearView();content.replaceChildren();msg();
  if(!info.active){
   head.innerHTML=`<p>Für diesen Betrieb ist noch kein externer Speicher eingerichtet.</p>${['admin','developer'].includes(account.user.role)&&['orders','offers','reports'].some(k=>can(k,true))?'<a href="/portal.html?section=filing" target="_blank" rel="noopener">Projektablage einrichten</a>':'<p>Bitte wende dich an die Firmenverwaltung.</p>'}`;
   return;
  }
  head.innerHTML=`<div class="filing-location" translate="no">${esc(info.path)}</div><div class="filing-row">
   ${info.error?`<span class="filing-error">${esc(info.error)}</span>`:info.pending?'<span>Die Ablage wird aktualisiert …</span>':!info.ready?'<span>Der Projektordner wurde noch nicht angelegt.</span>':'<span>Externer Firmenordner</span>'}
   ${can(area,true)?`<button type="button" data-retry>${info.ready?'PDFs aktualisieren':'Projektordner anlegen'}</button>`:''}
   <button type="button" data-refresh>Neu laden</button></div>`;
  $('[data-refresh]').onclick=()=>run(load);
  if($('[data-retry]')){
   $('[data-retry]').disabled=!!info.pending&&!info.error;
   $('[data-retry]').onclick=()=>run(async()=>{await request('retry');await load();});
  }
  if(info.pending&&!info.error&&dialog.open)timer=setTimeout(()=>run(load),3000);
  if(!info.ready||!info.folders.length)return;
  const plants=new Map(info.folders.map(f=>[f.plant,[f.typeNumber,f.name].filter(Boolean).join(' · ')]));
  const plant=plants.has(folder?.plant)?folder.plant:plants.has(initial.plant)?initial.plant:plants.keys().next().value;
  content.innerHTML=`<div class="filing-select">
   <label ${plants.size===1?'hidden':''}>Projekt oder Anlage<select data-plant>${[...plants].map(([k,v])=>`<option translate="no" value="${esc(k)}">${esc(v||'Gesamtes Projekt')}</option>`).join('')}</select></label>
   <label>Ordner<select data-kind></select></label></div><small data-path translate="no"></small>
   <div class="filing-drop" data-upload hidden><input type="file" data-input multiple hidden><input type="file" data-camera accept="image/*" capture="environment" hidden>
   <div class="filing-row"><button type="button" class="primary" data-choose>Dateien hochladen</button>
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
   for(const file of chosen){
    try{
     const name=camera?'Foto '+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.'+file.name.split('.').at(-1):file.name;
     fileType(name);
     if(!file.size||file.size>maxFile)throw Error('Bitte eine Datei bis 20 MB auswählen.');
     msg('Datei wird übertragen …');
     await request('upload',{...folderRef(folder),data:await encoded(file),name});count++;
    }catch(e){errors.push(file.name+' · '+e.message);}
   }
   await list();msg(errors.join('\n')||uiText('Dateien hochgeladen')+' · '+count,!!errors.length);
  });
 }
 content.onclick=e=>{
  const btn=e.target.closest('button[data-download],button[data-view-file]');if(!btn)return;
  run(async()=>{
   clearView();
   const file=files[Number(btn.dataset.download??btn.dataset.viewFile)],{data,type}=await request('download',{...folderRef(folder),name:file.name});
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
