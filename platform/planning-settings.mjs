import {api,companyProfile} from './client.mjs';
import {heading,show,submit} from './planning-editor.mjs';
import {esc,fmt} from './planning-view.mjs';
import {addDays,validDay,conflicts,isAway} from './planning-model.mjs';
import {calendarOf,defaultShift,distribute,hours,netMinutes,publicEvents,suggestions,validateWeek,validateYear,weekTotal} from './planning-hours.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';
import {icon} from './tool-icons.mjs';

const $=id=>document.getElementById(id);
const foot=label=>`<div class="modal-foot"><button type="button" data-close>Abbrechen</button><button class="primary" type="submit">${label}</button></div>`;
const weekdayName=i=>fmt(addDays('2024-01-01',i),{weekday:'short'});
const columns={from:'Beginn',pause:'Pause ab',resume:'Weiter ab',to:'Ende'};
export function openHours({state,save}) {
  const dialog=$('settingsDialog');
  const {week}=calendarOf(state);
  dialog.innerHTML=heading('settingsTitle','Arbeitszeiten im Betrieb')+`
    <form id="weekForm">
      <div class="booking-body">
        <div class="working-total">
          <label>Wochenstunden pro Person<input id="weekHours" type="number" min="0.01" max="168" step="0.01" value="${+(weekTotal(week)/60).toFixed(2)}" required></label>
          <button id="distribute" type="button">Gleichmässig verteilen</button>
        </div>
        <p>Wähle die Arbeitstage. Verteile die Wochenstunden oder ändere die Zeiten pro Tag. Für Tage ohne Pause beide Pausenfelder leeren.</p>
        <div class="shifts">
          <div class="shift-row shift-top"><span>Tag</span>${Object.values(columns).map(t=>`<span>${t}</span>`).join('')}<span>Netto</span></div>
          ${week.map((s,i)=>`<div class="shift-row" data-shift="${i}">
            <label class="inline"><input type="checkbox" ${s?'checked':''}><span>${weekdayName(i)}</span></label>
            ${Object.entries(columns).map(([key,name])=>`<label><span>${name}</span><input type="time" data-time="${key}" value="${(s||defaultShift())[key]}" ${s?'':'disabled'}></label>`).join('')}
            <strong>${s?hours(netMinutes(s)):'–'}</strong></div>`).join('')}
        </div>
        <div class="shift-summary"><button type="button" id="copyShift">Ersten Arbeitstag übernehmen</button><b id="netWeek"></b></div>
        <p>Die Zeiten gelten für den gesamten Plan. Änderungen berechnen auch bestehende Planstunden neu.</p>
        <p role="alert"></p>
      </div>${foot('Arbeitszeiten speichern')}
    </form>`;
  const rows=[...dialog.querySelectorAll('[data-shift]')],input=$('weekHours');
  const read=()=>rows.map(row=>row.querySelector('input').checked?
    Object.fromEntries([...row.querySelectorAll('[data-time]')].map(el=>[el.dataset.time,el.value])):null);
  let pending=false;
  function update(reset=true) {
    const week=read();
    rows.forEach((row,i)=>{
      for(const el of row.querySelectorAll('[data-time]'))el.disabled=!week[i];
      const n=netMinutes(week[i]);
      row.querySelector('strong').textContent=n>0?hours(n):'–';
    });
    if(reset){pending=false;input.value=+(weekTotal(week)/60).toFixed(2)||'';}
    $('netWeek').textContent=Number.isFinite(weekTotal(week))?hours(weekTotal(week)):'–';
  }
  function fill(values) {
    rows.forEach((row,i)=>{
      if(values[i])for(const el of row.querySelectorAll('[data-time]'))el.value=values[i][el.dataset.time];
    });
    update();
  }
  const spread=()=>fill(distribute(read(),Math.round(input.valueAsNumber*60)));
  $('weekForm').oninput=e=>{
    if(e.target===input) pending=true;
    else update(!pending||e.target.type!=='checkbox');
  };
  $('distribute').onclick=()=>submit(dialog,spread);
  $('copyShift').onclick=()=>{const values=read();fill(values.map(s=>s?values.find(Boolean):null));};
  $('weekForm').onsubmit=e=>{
    e.preventDefault();
    submit(dialog,async()=>{
      if(pending)spread();
      await save('schedule',state.schedule,{week:validateWeek(read())});
      dialog.close();
    });
  };
  update();
  show(dialog);
}

const cantons={AG:'Aargau',AI:'Appenzell Innerrhoden',AR:'Appenzell Ausserrhoden',BE:'Bern',BL:'Basel-Landschaft',BS:'Basel-Stadt',FR:'Freiburg',GE:'Genf',GL:'Glarus',GR:'Graubünden',JU:'Jura',LU:'Luzern',NE:'Neuenburg',NW:'Nidwalden',OW:'Obwalden',SG:'St. Gallen',SH:'Schaffhausen',SO:'Solothurn',SZ:'Schwyz',TG:'Thurgau',TI:'Tessin',UR:'Uri',VD:'Waadt',VS:'Wallis',ZG:'Zug',ZH:'Zürich'};
const option=(value,label)=>`<option translate="no" value="${esc(value)}">${esc(label)}</option>`;
function holidayRow(d) {
  return `<div class="holiday-row">
    <input type="checkbox" aria-label="Übernehmen" ${d.optional?'':'checked'}>
    <input type="date" aria-label="Datum" value="${esc(d.date)}">
    <input type="text" aria-label="Bezeichnung" maxlength="120" value="${esc(d.label)}">
    <select aria-label="Tagesabschnitt">${Object.entries({full:'Ganzer Tag',am:'Vormittag',pm:'Nachmittag'}).map(([v,t])=>`<option value="${v}" ${v===d.part?'selected':''}>${t}</option>`).join('')}</select>
    <button type="button" aria-label="Entfernen" data-delete>${icon('x')}</button>
    ${d.optional?'<small>Optional</small>':''}</div>`;
}
export function openHolidays({state,save,day}) {
  const dialog=$('settingsDialog');
  const years=state.years||[],current=Number(day.slice(0,4)),city=companyProfile().city.trim().toLowerCase();
  const range=[...new Set([current-1,current,current+1,current+2,current+3,...years.map(y=>y.year)])].sort();
  dialog.innerHTML=heading('settingsTitle','Feiertage im Betrieb')+`
    <form id="holidayForm">
      <div class="booking-body">
        <div class="region-pick">
          <label>Jahr<select id="holidayYear">${range.map(y=>option(y,y)).join('')}</select></label>
          <label>Kanton<select id="canton"><option value="">Kanton wählen</option>${Object.entries(cantons).map(([code,name])=>option('CH-'+code,code+' · '+name)).join('')}</select></label>
          <label>Bezirk oder Gemeinde<select id="region"><option value="">Ganzer Kanton</option></select></label>
        </div>
        <div class="suggestion-row"><button type="button" id="suggestDays">Feiertage suchen</button>
          <a href="https://www.openholidaysapi.org/" target="_blank" rel="noopener noreferrer" translate="no">OpenHolidays API ↗</a></div>
        <p id="sourceMessage" role="status"></p>
        <p>Lokale Feiertage und halbe Tage bitte prüfen. Nur markierte Tage gelten nach der Bestätigung für alle Mitarbeitenden.</p>
        <div id="holidayRows"></div>
        <div class="shift-summary"><button type="button" id="addHoliday">${icon('plus')}Feiertag hinzufügen</button><b id="holidayCount"></b></div>
        <p id="holidayWarning"></p>
        <p role="alert"></p>
      </div>${foot('Feiertage bestätigen')}
    </form>`;
  const year=$('holidayYear'),canton=$('canton'),region=$('region'),list=$('holidayRows'),msg=$('sourceMessage');
  year.value=String(current);
  const saved=()=>years.find(y=>y.year===Number(year.value));
  let source,request=0,dirty=false,listRegion='';
  function selected() {
    return [...list.children].filter(r=>r.querySelector('input').checked).map(r=>({
      date:r.querySelector('[type=date]').value,label:r.querySelector('[type=text]').value,part:r.querySelector('select').value
    }));
  }
  function count() {
    const days=selected();
    $('holidayCount').textContent=String(days.length);
    const calendar=calendarOf(state);
    calendar.holidays=new Map(days.filter(d=>validDay(d.date)).map(d=>[d.date,d]));
    const busy=state.events.filter(e=>!isAway(e.kind));
    const clashes=publicEvents(calendar,state.staff.map(p=>p.id)).filter(e=>conflicts(e,busy,calendar.holidays).length);
    $('holidayWarning').innerHTML=clashes.length?`<b>Bestehende Einsätze prüfen</b> · ${clashes.map(e=>fmt(e.start)).join(', ')}`:'';
  }
  function populate(items) {
    list.innerHTML=items.map(holidayRow).join('');
    count();
  }
  function locations(preferred) {
    const rows=(source?.regions||[]).filter(r=>r.code.startsWith(canton.value+'-')).sort((a,b)=>a.label.localeCompare(b.label,'de-CH'));
    region.innerHTML='<option value="">Ganzer Kanton</option>'+rows.map(r=>option(r.code,[r.label,r.type,r.parent].filter(Boolean).join(' · '))).join('');
    if(preferred&&preferred!==canton.value&&!rows.some(r=>r.code===preferred))region.add(new Option(saved()?.name||preferred,preferred));
    region.value=preferred&&preferred!==canton.value?preferred:'';
    region.disabled=region.options.length<=1;
  }
  function restore() {
    const previous=saved();
    listRegion=previous?.region||'';
    const preferred=previous||[...years].sort((a,b)=>b.year-a.year)[0];
    canton.value=preferred?.region.slice(0,5)||canton.value;
    locations(preferred?.region);
    populate(previous?.days||[]);
    dirty=false;
  }
  async function fetchYear() {
    const seq=++request;
    $('suggestDays').disabled=true;
    msg.textContent='Schweizer Feiertage werden geladen …';
    try {
      const data=await api('/company/planning/holidays?year='+year.value,{timeoutMs:16000});
      if(seq!==request||!dialog.open||!year.isConnected)return;
      source=data;
      const candidates=city?data.regions.filter(r=>r.label.toLowerCase()===city&&r.type==='Gemeinde'):[];
      const home=candidates.length===1?candidates[0].code:'';
      if(!canton.value&&home)canton.value=home.slice(0,5);
      locations(region.value||(!saved()&&home.startsWith(canton.value+'-')?home:''));
      msg.textContent=saved()?'Bestätigte Feiertage geladen.':'Region auswählen und Vorschläge abrufen.';
      $('suggestDays').disabled=false;
    } catch(error) {
      if(seq!==request||!year.isConnected)return;
      msg.textContent=error.message;
      $('suggestDays').disabled=false;
    }
  }
  let previousYear=year.value;
  year.onchange=()=>{
    if(dirty&&!confirmMessage('Ungespeicherte Änderungen verwerfen?')){year.value=previousYear;return;}
    previousYear=year.value;
    source=null;
    restore();
    fetchYear();
  };
  canton.onchange=()=>locations('');
  $('suggestDays').onclick=async()=>{
    if(!source)await fetchYear();
    if(!source||!year.isConnected)return;
    if(!canton.value){msg.textContent='Bitte einen Kanton wählen.';return;}
    if(list.children.length&&!confirmMessage('Aktuelle Liste durch neue Vorschläge ersetzen?'))return;
    const result=suggestions(source.dates,region.value||canton.value);
    if(!result.length){msg.textContent='Keine Vorschläge gefunden.';return;}
    listRegion=region.value||canton.value;
    populate(result);
    msg.textContent='Vorschläge geladen. Optionale Feiertage sind abgewählt.';
    dirty=true;
  };
  $('addHoliday').onclick=()=>{
    list.insertAdjacentHTML('beforeend',holidayRow({date:'',label:'',part:'full'}));
    list.lastElementChild.querySelector('[type=date]').focus();
    dirty=true;count();
  };
  list.onclick=e=>{
    const b=e.target.closest('[data-delete]');
    if(b){b.parentElement.remove();dirty=true;count();}
  };
  list.oninput=()=>{dirty=true;count();};
  $('holidayForm').onsubmit=e=>{
    e.preventDefault();
    submit(dialog,async()=>{
      const value=validateYear({year:Number(year.value),region:region.value||canton.value,
        name:canton.value?(region.value?region:canton).selectedOptions[0]?.textContent||'':'',days:selected()});
      if(listRegion&&value.region!==listRegion&&!confirmMessage('Die Region hat geändert. Die gezeigten Tage trotzdem übernehmen?'))return;
      if(!value.days.length&&!saved())throw Error('Mindestens einen Feiertag auswählen.');
      if(saved()&&!confirmMessage('Die bestätigte Jahresliste für alle Mitarbeitenden ersetzen?'))return;
      await save('holidays',saved(),value);
      dialog.close();
    });
  };
  show(dialog);
  restore();
  fetchYear();
}
