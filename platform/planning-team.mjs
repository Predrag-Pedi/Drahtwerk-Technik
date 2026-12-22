import {defaultShift,weekTotal,hours,partTime,validateWeek,calendarOf} from './planning-hours.mjs';
import {addDays,availableOn} from './planning-model.mjs';
import {esc,fmt} from './planning-view.mjs';
import {heading,show,submit} from './planning-editor.mjs';
import {swissDay} from './model.mjs';
import {icon} from './tool-icons.mjs';

const $=id=>document.getElementById(id);
const names={groups:'Gruppen',vehicles:'Fahrzeuge',statuses:'Lieferstatus'};
const plus={groups:'Gruppe hinzufügen',vehicles:'Fahrzeug hinzufügen',statuses:'Status hinzufügen'};
const signature={groups:'groupId',vehicles:'vehicleId',statuses:'statusId'};
export function openResources({state,save,key,done}) {
  const dialog=$('resourceDialog'),catalog=state.resources;
  const inUse=new Set((key==='groups'?state.staff:state.events).map(row=>row[signature[key]]));
  dialog.innerHTML=heading('resourceTitle',names[key])+`<form id="resourcesForm">
    <div class="booking-body">
      <p>${key==='vehicles'?'Ein reserviertes Fahrzeug ist im gebuchten Zeitraum belegt. Fahrzeuge mit bisherigen Einsätzen lassen sich ausser Betrieb setzen.':
        key==='statuses'?'Mit «Neu planen» markierte Termine erscheinen in einer eigenen Liste im Lieferplan.':
        'Die Zuordnung erfolgt in der Teamverwaltung bei der jeweiligen Person. Die Anzeige im Plan wählt jeder selbst.'}</p>
      <div id="resourceRows"></div>
      <button type="button" id="addResource">${icon('plus')}${plus[key]}</button>
      <p role="alert"></p>
    </div>
    <div class="modal-foot"><button type="button" data-close>Abbrechen</button><button class="primary">Speichern</button></div>
  </form>`;
  function add(v={id:crypto.randomUUID(),colour:'#26845c'}) {
    const row=document.createElement('div');
    row.className='resource-row';
    row.dataset.resource=v.id;
    row.innerHTML=`${key==='statuses'?`<label>Farbe<input name="colour" type="color" value="${v.colour}"></label>`:''}
      <label class="resource-name">Name<input name="label" maxlength="80" value="${esc(v.name)}" required></label>
      ${key==='statuses'?`<label class="inline"><input name="done" type="checkbox" ${v.done?'checked':''}>Erledigt</label>
      <label class="inline"><input name="reschedule" type="checkbox" ${v.reschedule?'checked':''}>Neu planen</label>`:''}
      ${key==='vehicles'?`<label>Kennzeichen<input name="plate" maxlength="30" value="${esc(v.plate)}" required></label>
      <label>Verwendung<input name="purpose" placeholder="z. B. Service" maxlength="120" value="${esc(v.purpose)}"></label>
      <label class="inline"><input type="checkbox" name="retired" ${v.retired?'checked':''}>Ausser Betrieb</label>`:''}
      <button type="button" title="${inUse.has(v.id)?'Dieser Eintrag wird noch verwendet.':'Entfernen'}" aria-label="Entfernen" ${inUse.has(v.id)?'disabled':''}>${icon('x')}</button>`;
    if(key==='statuses'){
      const done=row.querySelector('[name=done]'),move=row.querySelector('[name=reschedule]');
      done.onchange=()=>{if(done.checked)move.checked=false;};
      move.onchange=()=>{if(move.checked)done.checked=false;};
    }
    if(key==='vehicles'){
      const specs={payload:'Nutzlast (kg)',length:'Länge (mm)',width:'Breite (mm)',height:'Höhe (mm)'};
      row.insertAdjacentHTML('beforeend',`<div class="vehicle-specs">${Object.entries(specs).map(([name,label])=>
        `<label>${label}<input type="number" name="${name}" value="${esc(v[name])}" min="0.01" max="10000000" step="any"></label>`).join('')}</div>`);
    }
    row.querySelector('button').onclick=()=>row.remove();
    $('resourceRows').append(row);
    return row;
  }
  for(const item of catalog[key])add(item);
  if(!catalog[key].length)add();
  $('addResource').onclick=()=>add().querySelector('[name=label]').focus();
  $('resourcesForm').onsubmit=e=>{
    e.preventDefault();
    const entries=Array.from($('resourceRows').children,row=>{
      const entry={id:row.dataset.resource,name:row.querySelector('[name=label]').value};
      for(const input of row.querySelectorAll('input:not([name=label])'))entry[input.name]=input.type==='checkbox'?input.checked:input.type==='number'&&input.value?input.valueAsNumber:input.value;
      return entry;
    });
    submit(dialog,async()=>{
      const next=await save('resources',catalog,{...catalog,[key]:entries});
      dialog.close();
      done?.(next);
    });
  };
  show(dialog);
}

const times={from:'Beginn',pause:'Pause ab',resume:'Weiter ab',to:'Ende'};
export function teamFields(person) {
  return `<div class="profile-options">
    <label>Eintrittsdatum<input type="date" id="firstDay" min="1000-01-01" max="9998-12-31" value="${person?.firstDay||''}"></label>
    <div class="assignment-title"><label class="inline"><input id="inGroup" type="checkbox" ${person?.groupId?'checked':''}>Gruppe zuweisen</label>
      <button id="editGroups" type="button">Gruppen verwalten</button></div>
    <label id="groupField">Gruppe<select id="groupId"></select></label>
    <label class="inline"><input type="checkbox" id="personalTime" ${person?.week?'checked':''}>Eigene Arbeitszeiten</label>
    <div id="personalFields">
      <div class="assignment-title"><label>Pensum (%)<input id="percent" type="number" min="0.01" max="100" step="0.01"></label>
        <strong id="personalHours"></strong></div>
      <div class="weekdayStrip" id="personalDays"></div>
      <p>Das Pensum wird auf die gewählten Arbeitstage verteilt.</p>
      <details><summary>Zeiten pro Tag anpassen</summary><div id="personalShifts"></div></details>
    </div>
  </div>`;
}
export function initProfile(person,state,save,refresh) {
  const normal=calendarOf(state).week,base=weekTotal(normal);
  const individual=$('personalTime'),percent=$('percent'),toggle=$('inGroup'),select=$('groupId');
  function syncGroup(){
    $('groupField').hidden=select.disabled=!toggle.checked;
    select.required=toggle.checked;
  }
  function options(id) {
    select.innerHTML='<option value="">Gruppe wählen</option>'+state.resources.groups.map(g=>
      `<option translate="no" value="${g.id}">${esc(g.name)}</option>`).join('');
    select.value=id||'';
    syncGroup();
  }
  options(person?.groupId);
  $('editGroups').onclick=()=>openResources({state,save,key:'groups',done:next=>{
    const id=select.value;
    state=next;
    refresh(next);
    options(id);
  }});
  toggle.onchange=()=>{syncGroup();if(toggle.checked&&!state.resources.groups.length)$('editGroups').click();};
  const week=person?.week||normal;
  const label=i=>fmt(addDays('2024-01-01',i),{weekday:'short'});
  $('personalDays').innerHTML=week.map((s,i)=>`<label><input type="checkbox" ${s?'checked':''}><span>${label(i)}</span></label>`).join('');
  $('personalShifts').innerHTML=week.map((s,i)=>`<div><b>${label(i)}</b>${Object.entries(times).map(([key,text])=>`<label>${text}<input type="time" data-key="${key}" value="${(s||normal[i]||defaultShift())[key]}"></label>`).join('')}</div>`).join('');
  const checks=[...$('personalDays').querySelectorAll('input')],rows=[...$('personalShifts').children];
  const read=()=>rows.map((row,i)=>checks[i].checked?Object.fromEntries([...row.querySelectorAll('input')].map(el=>[el.dataset.key,el.value])):null);
  // Short shifts may drop the lunch break. Keep it when redistributing to longer days.
  const breaks=read().map((s,i)=>s||normal[i]||defaultShift());
  let pending=false;
  function display() {
    $('personalFields').hidden=percent.disabled=!individual.checked;
    percent.required=individual.checked;
    rows.forEach((row,i)=>{
      row.hidden=!checks[i].checked;
      for(const el of row.querySelectorAll('input'))el.disabled=!checks[i].checked||!individual.checked;
    });
    const net=weekTotal(read());
    $('personalHours').textContent=Number.isFinite(net)?hours(net):'–';
    if(!pending)percent.value=Math.round(net*10000/base)/100;
  }
  function spread(loud=false){
    pending=true;
    try{
      const shifts=read().map((s,i)=>s&&{...s,pause:breaks[i].pause,resume:breaks[i].resume});
      const next=partTime(shifts,percent.valueAsNumber,base);
      rows.forEach((row,i)=>{
        if(next[i])for(const input of row.querySelectorAll('input'))input.value=next[i][input.dataset.key];
      });
      pending=false;
    }catch(error){
      if(loud)throw error;
    }
    display();
  }
  percent.onchange=()=>spread();
  percent.oninput=()=>{pending=true;};
  $('personalDays').onchange=()=>spread();
  $('personalShifts').onchange=e=>{
    if(['pause','resume'].includes(e.target.dataset.key)){
      const i=rows.indexOf(e.target.closest('div'));
      breaks[i]=read()[i];
    }
    pending=false;
    display();
  };
  individual.onchange=display;
  display();
  return ()=>{
    if(individual.checked&&pending)spread(true);
    return {firstDay:$('firstDay').value,groupId:toggle.checked?select.value:'',week:individual.checked?validateWeek(read()):null};
  };
}

export const currentRoster=staff=>{
  const today=swissDay();
  return staff.filter(p=>availableOn(p,today)||p.firstDay>today);
};

export function sortControls(form,past,layout) {
  const list=form.querySelector('.account-list');
  let reordered=!!layout?.order?.length;
  const move=(row,other,down)=>{
    if(!row||!other||row===other||row.parentElement!==other.parentElement)return;
    if(down)other.after(row);else other.before(row);
    reordered=true;
  };
  list.onclick=e=>{
    const button=e.target.closest('[data-step]');
    if(!button)return;
    const row=button.closest('.sort-row'),step=Number(button.dataset.step);
    const rows=[...row.parentElement.querySelectorAll(':scope > .sort-row:not([hidden])')];
    move(row,rows[rows.indexOf(row)+step],step>0);
    button.focus();
  };
  list.onpointerdown=e=>{
    const grip=e.target.closest('[data-grab]');
    if(!grip)return;
    list.setPointerCapture(e.pointerId);
    const row=grip.closest('.sort-row');
    row.classList.add('sorting');
    list.onpointermove=pointer=>{
      const {clientX:x,clientY:y}=pointer;
      const bounds=list.getBoundingClientRect();
      if(y<bounds.top+32)list.scrollTop-=16;
      if(y>bounds.bottom-32)list.scrollTop+=16;
      const other=document.elementFromPoint(x,y)?.closest('.sort-row');
      if(other&&other!==row)move(row,other,other.offsetTop>row.offsetTop);
    };
    list.onlostpointercapture=()=>{list.onpointermove=null;row.classList.remove('sorting');};
  };
  $('sortNames').onclick=()=>{
    for(const parent of [list,past].filter(Boolean)){
      const rows=[...parent.querySelectorAll(':scope > .sort-row')];
      rows.sort((a,b)=>a.querySelector('strong').textContent.localeCompare(b.querySelector('strong').textContent,'de-CH',{numeric:true}));
      for(const row of rows)parent.insertBefore(row,parent===list?past||$('noStaffMatch'):null);
    }
    reordered=false;
  };
  return ()=>({
    order:reordered?[...form.querySelectorAll('[name=staff]')].map(box=>box.value):[],
    grouped:$('grouped').checked,collapsed:layout?.collapsed||[]
  });
}
