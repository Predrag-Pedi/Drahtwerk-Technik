import {adminWriteTools,configuredPermissions,permissionLabels,planAllows,workshopTools,demoPlan} from './model.mjs';
import {termsFor} from './pricing-admin.mjs';

const toolKeys=Object.keys(permissionLabels);
const workshop=Object.keys(workshopTools);
const office=['offers','orders','reports','customers'];
const single=toolKeys.filter(k=>!workshop.includes(k)&&!office.includes(k));
const levels={none:'Kein Zugriff',read:'Lesen',write:'Bearbeiten'};
const planningLevels={none:'Kein Zugriff',own:'Nur eigene',read:'Team lesen',write:'Bearbeiten'};

export function setupForCompany(admin,companyId){
 const company=admin.companies.find(c=>c.id===companyId);
 const plan=company&&(termsFor(admin,company)||admin.plans.find(p=>p.id===company.planId));
 const keys=toolKeys.filter(k=>planAllows(plan,k));
 const sources=admin.users.filter(u=>u.enabled&&u.companyId===companyId&&u.role!=='developer')
  .sort((a,b)=>a.name.localeCompare(b.name,'de-CH'));
 const values={};
 function assign(tools,level){
  for(const k of tools){
   if(keys.includes(k)&&Object.hasOwn(k==='planning'?planningLevels:levels,level))values[k]=level;
  }
 }
 function copy(id){
  const source=sources.find(u=>u.id===id);
  const rights=configuredPermissions(source?.permissions,plan);
  for(const k of keys)values[k]=rights[k];
 }
 copy();
 if(company?.planId===demoPlan.id)assign(keys,'write');
 // Explicit 'none' also suppresses legacy defaults when saving a new account.
 const permissions=()=>Object.fromEntries(toolKeys.map(k=>[k,values[k]??'none']));
 return {keys,plan,sources,values,assign,copy,permissions};
}

export function wireNewPermissions(form,admin,esc){
 const {role,companyId}=form.elements,root=form.querySelector('#newPermissions');
 let setup;
 const locked=k=>role.value==='admin'&&adminWriteTools.includes(k);
 function update(){
  const {keys,values}=setup;
  const level=k=>locked(k)?'write':values[k];
  for(const row of root.querySelectorAll('[data-permissions]')){
   const tools=row.dataset.permissions.split(' ');
   const mixed=new Set(tools.map(level)).size>1;
   row.querySelector('.rights-mixed').hidden=!mixed;
   for(const button of row.querySelectorAll('[data-level]')){
    button.disabled=tools.every(locked);
    button.setAttribute('aria-pressed',String(!mixed&&level(tools[0])===button.dataset.level));
   }
  }
  root.querySelector('#rightsSummary').textContent=keys.filter(k=>level(k)!=='none').length+' / '+keys.length;
  root.querySelector('#rightsAdmin').hidden=!keys.some(locked);
 }
 function draw(){
  setup=setupForCompany(admin,companyId.value);
  const {plan,keys,sources}=setup;
  function row(id,name,list,expand=false){
   const choices=id==='planning'?planningLevels:levels;
   const label=expand?`<button class="rights-expand" type="button" aria-controls="tools-${id}" aria-expanded="false">
     <span>${name}</span><span class="rights-count">${list.length}</span></button>`:`<span>${name}</span>`;
   return `<div class="rights-row" data-permissions="${list.join(' ')}">
    <div class="rights-label">${label}<small class="rights-mixed" hidden>Individuell</small></div>
    <div class="rights-levels" role="group" aria-label="${name}">
     ${Object.entries(choices).map(([value,label])=>`<button type="button" data-level="${value}"${value==='own'?' title="Nur eigene Einsätze lesen"':''}>${label}</button>`).join('')}
    </div></div>`;
  }
  function group(id,name,tools){
   const list=tools.filter(k=>keys.includes(k));
   if(!list.length)return '';
   if(list.length===1)return row(list[0],permissionLabels[list[0]],list);
   return row(id,name,list,true)+`<div id="tools-${id}" class="rights-children" hidden>
    ${list.map(k=>row(k,permissionLabels[k],[k])).join('')}</div>`;
  }
  root.innerHTML=`<div class="rights-heading"><h3>Werkzeugrechte</h3>
    <span class="muted small" role="status"><strong id="rightsSummary"></strong> freigegeben</span></div>
    <p class="muted small">Paket <strong translate="no">${esc(plan?.name||'–')}</strong></p>
    ${plan?.id===demoPlan.id?'<p class="muted small">Für die Demo sind alle Werkzeuge zum Bearbeiten vorausgewählt. Du kannst den Zugriff hier einschränken.</p>':''}
    ${sources.length?`<label class="rights-copy">Rechte übernehmen von
     <select id="copyRights"><option value="" disabled selected>Person auswählen …</option>
     ${sources.map(u=>`<option translate="no" value="${esc(u.id)}">${esc(u.name)} · ${esc(u.login||u.email)}</option>`).join('')}</select></label>`:''}
    <div class="rights-list">
     ${keys.length?row('all','Alle Werkzeuge',keys):''}
     ${group('workshop','Werkstatt',workshop)}
     ${group('office','Büro',office)}
     ${single.filter(k=>keys.includes(k)).map(k=>row(k,permissionLabels[k],[k])).join('')}
    </div>
    <p class="muted small" id="rightsAdmin" hidden>Firmenadministratoren können Aufträge, Lager und Einsatzplanung immer bearbeiten, sofern im Paket enthalten.</p>`;
  const picker=root.querySelector('#copyRights');
  if(picker)picker.onchange=()=>{setup.copy(picker.value);update();};
  update();
 }
 root.onclick=event=>{
  const button=event.target.closest('button');
  if(!button)return;
  if(button.classList.contains('rights-expand')){
   const box=root.querySelector('#'+button.getAttribute('aria-controls'));
   box.hidden=!box.hidden;
   button.setAttribute('aria-expanded',String(!box.hidden));
  }else if(button.dataset.level){
   // Store only the explicit choice. Automatic admin rights are a display
   // overlay and disappear if the role changes before submission.
   setup.assign(button.closest('[data-permissions]').dataset.permissions.split(' '),button.dataset.level);
   const picker=root.querySelector('#copyRights');
   if(picker)picker.value='';
   update();
  }
 };
 companyId.addEventListener('change',draw);
 role.addEventListener('change',update);
 draw();
 return ()=>setup.permissions();
}
