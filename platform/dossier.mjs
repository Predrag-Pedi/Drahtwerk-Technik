import {fileBytes,projectFiles} from './filing-files.mjs';
import {folderLabels} from './filing-model.mjs';
import {api,can,account,readRecord} from './client.mjs';
import {proofKinds,proofStatus,proofTitles,proofsFor} from './proof-model.mjs';
import {downloadPdf} from './proof-output.mjs';
import {confirmMessage,uiText} from '../ui/locale-text.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=v=>String(v||'Dokument').replace(/[^\p{L}\p{N} _.-]/gu,'_').slice(0,100);
function save(blob,name){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(blob);a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
async function protocol(file){
 if(!file||file.size>10*1024*1024)throw Error('Bitte ein lesbares, unverschlüsseltes Prüfprotokoll als PDF bis 10 MB wählen.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 return bytes.toBase64?bytes.toBase64():await new Promise((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);
 });
}

async function drawings(project,order){
 const record=await readRecord('cad',project.id);
 if(!record||(record.orderId!==undefined?record.orderId!==order.id:
    !order.number.trim()||record.order?.trim()!==order.number.trim()))throw Error('CAD-Verknüpfung prüfen.');
 const {unpackProject,switchDistribution}=await import('../cad/distributions.mjs');
 const {doc,others}=unpackProject(record);
 return [doc,...others.map(other=>unpackProject(switchDistribution(doc,others,other.distribution.id)).doc)];
}
let details;
async function drawingPdf(doc){
 const [{pdf},{printBook},{enrichedDetails}]=await Promise.all([import('../cad/export.mjs'),import('../cad/planning-sheets.mjs'),import('../cad/template.mjs?v=20261119-7')]);
 const templates=doc.pages.flatMap(p=>p.elements.map(e=>e.template).filter(t=>t&&!t.details));
 if(templates.length){
  details??=await (await fetch('/cad/template-details.json?v=20261119-7')).json();
  for(const t of templates)if(details[t.id])t.details=enrichedDetails(t.id,details[t.id]);
 }
 return pdf(printBook(doc));
}

export async function bundle(items,format){
 if(format==='zip'){
  const {zipSync}=await import('./fflate.mjs');
  return new Blob([zipSync(Object.fromEntries(items.map(({name,bytes},i)=>[String(i+1).padStart(2,'0')+' - '+safe(name)+'.pdf',bytes])),{level:0})],{type:'application/zip'});
 }
 const {PDFDocument,PDFName}=await import('./pdf-lib.mjs');
 const output=await PDFDocument.create();
 for(const {bytes} of items){
  const source=await PDFDocument.load(bytes);
  if(source.catalog.has(PDFName.of('AcroForm')))source.getForm().flatten();
  // Annotations and interactive actions are not carried into a combined handover.
  for(const page of source.getPages())for(const field of ['Annots','AA'])page.node.delete(PDFName.of(field));
  for(const page of await output.copyPages(source,source.getPageIndices()))output.addPage(page);
 }
 return new Blob([await output.save()],{type:'application/pdf'});
}

export async function openDossier(order,history){
 const root='/company/orders/'+encodeURIComponent(order.id),url=root+'/proof-files';
 const dialog=document.createElement('dialog');
 dialog.className='document-dialog dossier';dialog.dataset.uiText='';
 dialog.setAttribute('aria-labelledby','dossierTitle');
 const $=selector=>dialog.querySelector(selector);
 dialog.innerHTML=`<header class="document-dialog-head"><div><small translate="no">${esc(order.number)} · ${esc(history?.plant.name||order.project)}</small>
  <h2 id="dossierTitle">${history?'Frühere Unterschriften':'Anlagendokumentation'}</h2></div><button type="button" data-close>Schliessen</button></header>
  <div class="document-dialog-body"><div data-list></div><p role="status">Wird geladen …</p></div>`;
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
 const list=$('[data-list]'),status=$('[role=status]');
 let files=[],boards=[],busy=false,storage,external=[];
 const request=(action,params)=>projectFiles('orders',order.id,action,params);
 async function refreshExternal(protocolsOnly=false){
  const entries=[],seen=new Set();
  for(const {kind,plant,path} of storage.folders){
   if(!['protocol','schema','dispo','plantFiles'].includes(kind)&&!kind.startsWith('extra:'))continue;
   if(!chosenPlants().some(p=>p.id===plant)||seen.has(path))continue;
   if(protocolsOnly&&kind!=='protocol')continue;
   seen.add(path);
   const {files}=await request('list',{kind,plant});
   for(const file of files){
    if(!/\.pdf$/i.test(file.name)||file.generated||protocolsOnly&&file.kind!=='protocol')continue;
    entries.push({kind:file.kind||'plantFiles',routeKind:kind,plant,name:file.name});
   }
  }
  external=entries;fileList();
 }
 async function fetchExternal(i){
  const {plant,routeKind,name}=external[i];
  const {data}=await request('download',{plant,kind:routeKind,name});return fileBytes(data);
 }
 const chosen=selector=>[...dialog.querySelectorAll(selector+':checked')].map(el=>Number(el.value));
 const chosenPlants=()=>chosen('[data-assembly]').map(i=>order.plants[i]);
 const boardPlant=doc=>doc.orderId?doc.plantIds?.[doc.distribution.id]:null;
 const included=doc=>!doc.orderId||chosenPlants().some(p=>p.id===boardPlant(doc));
 const filePdf=async file=>{
  const {pdf}=await api(url+'/'+file.id);
  return Uint8Array.from(atob(pdf),v=>v.charCodeAt(0));
 };
 function fileList(){
  const active=chosenPlants();
  for(const input of list.querySelectorAll('[data-board]')){
   const enabled=included(boards[Number(input.value)]);
   input.closest('label').hidden=!enabled;
   if(!enabled)input.checked=false;
  }
  if($('[data-external]'))$('[data-external]').innerHTML=external.map((f,i)=>{
   const p=active.find(x=>x.id===f.plant);
   return !p?'':`<div class="dossier-file"><input type="checkbox" data-attachment value="${i}" aria-label="${esc(f.name)}" ${f.kind==='protocol'?'checked':''}>
   <div>${esc(p.name)} · ${folderLabels[f.kind]||folderLabels.plantFiles}<small translate="no">${esc(f.name)}</small></div>
   <button type="button" data-fetch="${i}">PDF herunterladen</button></div>`;
  }).join('');
  $('[data-files]').innerHTML=files.map((file,i)=>{
   const plant=order.plants.find(p=>p.id===file.plantId),old=file.kind!=='protocol';
   if(history?file.kind!==history.kind||plant!==history.plant:old||!active.includes(plant))return '';
   return `<div class="dossier-file">${old?'':`<input type="checkbox" data-file value="${i}" aria-label="${esc(file.name)}" checked>`}
    <div>${old?`${proofTitles[file.kind]} · Rev. ${file.version}`:esc(plant.name)}<small translate="no">${esc(file.name)} · ${new Date(file.createdAt).toLocaleDateString('de-CH')}</small></div>
    <button type="button" data-download="${i}">PDF herunterladen</button></div>`;
  }).join('');
 }
 async function run(fn){
  if(busy)return;
  busy=true;list.inert=true;status.textContent=uiText('Wird geladen …');
  try{await fn();status.textContent='';}catch(e){status.textContent=uiText(e.message);}
  finally{busy=false;list.inert=false;}
 }
 dialog.oncancel=e=>{if(busy)e.preventDefault();};
 $('[data-close]').onclick=()=>{if(!busy)dialog.close();};
 async function build(format){
  const plants=chosenPlants();
  if(!plants.length)throw Error('Bitte mindestens eine Anlage auswählen.');
  if(plants.some(p=>Object.values(proofStatus(proofsFor(order,p),p)).some(s=>!s.signed))
    &&!confirmMessage('Die Auswahl enthält offene oder nicht unterschriebene Nachweise. Trotzdem exportieren?'))return;
  const items=[];
  let size=0;
  const add=async(name,blob)=>{
   const bytes=blob instanceof Uint8Array?blob:new Uint8Array(await blob.arrayBuffer());
   size+=bytes.length;
   if(size>80*1024*1024)throw Error('Export zu gross. Bitte weniger Anlagen oder Dateien auswählen.');
   items.push({name,bytes});
  };
  status.textContent=uiText('PDF wird erstellt …');
  for(const plant of plants){
   for(const k of format==='zip'?proofKinds:['all']){
    await add([plant.typeNumber,plant.name,proofTitles[k]].filter(Boolean).join(' - '),await downloadPdf(order,plant,k));
   }
   for(const i of chosen('[data-attachment]'))if(external[i].plant===plant.id)await add(plant.name+' - '+external[i].name.slice(0,-4),await fetchExternal(i));
   for(const i of chosen('[data-file]'))if(files[i].plantId===plant.id)await add(plant.name+' - '+files[i].name.replace(/\.pdf$/i,''),await filePdf(files[i]));
  }
  for(const i of chosen('[data-board]')){
   const doc=boards[i];
   if(included(doc))await add(doc.name+' - '+doc.distribution.name,await drawingPdf(doc));
  }
  const result=await bundle(items,format);
  if((await api(root+'/proofs')).revision!==order._revision)throw Error('Der Auftrag wurde inzwischen geändert. Bitte neu laden.');
  save(result,safe(order.number)+' - Anlagendokumentation.'+format);
 }
 list.onclick=e=>{
  const button=e.target.closest('button');
  if(!button)return;
  const {format,download,upload}=button.dataset;
  if(format)return run(()=>build(format));
  if(button.hasAttribute('data-discover'))return run(async()=>{
   await refreshExternal();
   if(!external.length)$('[data-external]').textContent=uiText('Keine weiteren PDFs gefunden.');
  });
  if(button.hasAttribute('data-fetch'))return run(async()=>{
   const i=Number(button.dataset.fetch);
   save(new Blob([await fetchExternal(i)],{type:'application/pdf'}),safe(external[i].name));
  });
  if(download!==undefined)return run(async()=>{
   const file=files[Number(download)];
   save(new Blob([await filePdf(file)],{type:'application/pdf'}),file.kind==='protocol'?safe(file.name):safe(order.number+' - '+proofTitles[file.kind]+' Rev. '+file.version)+'.pdf');
  });
  if(upload!==undefined)return run(async()=>{
   const input=$('[type=file]'),file=input.files[0],pdf=await protocol(file);
   const plant=order.plants[Number($('select').value)].id;
   if(storage.active){
    await request('upload',{kind:'protocol',plant,name:file.name,data:pdf});input.value='';
    await refreshExternal(!external.some(f=>f.kind!=='protocol'));return;
   }
   await api(url,{method:'POST',body:{name:file.name,plantId:plant,pdf}});
   input.value='';files=await api(url);fileList();
  });
 };
 list.onchange=e=>{if(e.target.matches('[data-assembly]'))fileList();};
 await run(async()=>{
  files=await api(url);
  if(history){list.innerHTML='<div data-files></div>';fileList();return;}
  storage=account.support?{active:false}:await request('info');
  list.innerHTML=`<section><h3>Anlagen</h3><p>Je Anlage werden alle drei Nachweise mit ihrem aktuellen Status ausgegeben.</p>
   ${order.plants.map((p,i)=>{
    const state=Object.values(proofStatus(proofsFor(order,p),p));
    const label=state.some(s=>s.failed)?'Mangel festgestellt':state.some(s=>!s.complete)?'Unterlagen offen':state.some(s=>!s.signed)?'Unterschrift ausstehend':'Unterschrieben';
    return `<label class="plant-pick"><input data-assembly type="checkbox" value="${i}" checked><strong translate="no">${esc([p.name,p.typeNumber].filter(Boolean).join(' · '))}</strong><small class="proof-state ${state.some(s=>s.failed)?'failed':state.some(s=>!s.complete)?'pending':state.some(s=>!s.signed)?'unsigned':'done'}">${label}</small></label>`;
   }).join('')}</section>
   <section><h3>Prüfprotokolle</h3><div data-files></div>
    ${can('orders',true)&&!account.support?`<div class="protocol-upload"><select aria-label="Anlage">${order.plants.map((p,i)=>`<option value="${i}">${esc(p.name)}</option>`).join('')}</select>
    <input type="file" accept="application/pdf" aria-label="PDF"><button type="button" data-upload>PDF hinzufügen</button></div><small>${storage.active?'Neue Prüfprotokolle werden im externen Anlagenordner gespeichert.':'Prüfprotokolle bleiben bei der Anlage in SchaltBase gespeichert.'}</small>`:''}
    ${storage.active?'<h3>Externe Anlagenunterlagen</h3><button type="button" data-discover>PDFs aus der Projektablage auswählen</button><div data-external></div>':''}
   </section><section data-cad hidden></section>
   <div class="dossier-actions"><button type="button" data-format="zip">ZIP herunterladen</button><button type="button" class="document-primary" data-format="pdf">Gesamt-PDF herunterladen</button></div>`;
  fileList();
 });
 if(!history&&can('cad')&&$('[data-cad]')){
  try{
   const {cad=[]}=await api(root+'/links');
   for(const p of cad)boards.push(...await drawings(p,order));
   const panel=$('[data-cad]');
   panel.hidden=!boards.length;
   panel.innerHTML=`<h3>Schema &amp; Dispo</h3><p>Verknüpfte Verteilungen separat auswählen.</p>${boards.map((doc,i)=>{
    const plant=order.plants.find(p=>p.id===boardPlant(doc));
    return `<label><input type="checkbox" data-board value="${i}"><span translate="no">${esc([plant?.name,doc.name,doc.distribution.name].filter(Boolean).join(' · '))}</span></label>`;
   }).join('')}`;
   fileList();
  }catch{status.textContent=uiText('CAD-Verknüpfung prüfen.');}
 }
}
