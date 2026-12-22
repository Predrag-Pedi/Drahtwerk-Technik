import {can} from './client.mjs';
import {addDays,calendarDays,monday,validDay,firstOccurrence,conflicts} from './planning-model.mjs';
import {calendarOf,publicEvents} from './planning-hours.mjs';
import {weekCopies} from './planning-resources.mjs';
import {esc,fmt,title,periodLabel,times} from './planning-view.mjs';
import {heading,show,submit} from './planning-editor.mjs';

const $=id=>document.getElementById(id);
export function openWeekCopy({day,state,save,staff,visible}) {
  const dialog=$('copyDialog'),source=monday(day),calendar=calendarOf(state);
  const people=new Map(staff.map(p=>[p.id,p]));
  const candidates=state.events.filter(e=>e.kind==='work'&&visible.has(e.id)&&(!e.orderId||can('orders'))&&
    firstOccurrence(e,calendar.holidays,{start:source,end:addDays(source,6)}));
  dialog.innerHTML=heading('copyTitle','Woche kopieren')+`
    <form id="weekCopy"><div class="booking-body">
      <div class="copy-title">${periodLabel(calendarDays(day),day,false)}</div>
      <p>Nur die Projektarbeit der angezeigten Personen wird kopiert. Absenzen, Lieferungen und ganze Feiertage werden ausgelassen.</p>
      <label>Tag in der Zielwoche<input id="targetDate" type="date" min="1000-01-08" max="9998-12-25" required value="${addDays(source,7)}"></label>
      <p id="copyTarget"></p>
      ${candidates.length?`<label class="inline"><input type="checkbox" id="allWork" checked>Alle auswählen</label>
      <div class="copy-list">${candidates.map((e,i)=>{
        const team=e.staffIds.map(id=>people.get(id)?.name).filter(Boolean);
        const dates=calendarDays(day).filter(d=>firstOccurrence(e,calendar.holidays,{start:d,end:d})).map(d=>fmt(d,{weekday:'short'}));
        return `<label class="inline"><input name="work" type="checkbox" value="${i}" checked>
          <span translate="no"><strong>${esc([e.number,e.plantName,title(e)].filter(Boolean).join(' · '))}</strong>
          <small>${dates.join(', ')} ${times(e)} · ${esc(team.join(', '))}</small></span></label>`;
      }).join('')}</div>`:'<p>Keine kopierbaren Einsätze in dieser Woche.</p>'}
      <div id="copySummary"></div>
      <p role="alert"></p>
    </div><div class="modal-foot"><button type="button" data-close>Abbrechen</button>
      <button type="submit" class="primary">Woche kopieren</button></div></form>`;
  const form=$('weekCopy'),buttons=[...form.querySelectorAll('[name=work]')];
  const staffIds=[...people.keys()];
  const selected=()=>buttons.filter(el=>el.checked).map(el=>candidates[el.value]);
  const target=()=>monday($('targetDate').value);
  function preview(){
    const errors=form.querySelector('[role=alert]'),ok=form.querySelector('[type=submit]');
    ok.disabled=true;
    errors.textContent=$('copySummary').textContent=$('copyTarget').textContent='';
    const chosen=selected();
    if($('allWork')){
      $('allWork').checked=chosen.length===buttons.length;
      $('allWork').indeterminate=chosen.length>0&&chosen.length<buttons.length;
    }
    if(!validDay($('targetDate').value))return;
    const dest=target();
    $('copyTarget').innerHTML=periodLabel(calendarDays(dest),dest,false);
    if(!chosen.length)return;
    if(dest===source){errors.textContent='Eine andere Zielwoche wählen.';return;}
    const copies=weekCopies(chosen,staff,source,dest,calendar);
    const busy=state.events.concat(publicEvents(calendar,staffIds));
    const warnings=new Set();
    for(const [i,v] of copies.entries()){
      for(const other of conflicts(v,busy,calendar.holidays)){
        const names=v.staffIds.filter(id=>other.staffIds.includes(id)).map(id=>people.get(id).name);
        warnings.add(names.join(', ')+' · '+fmt(firstOccurrence(v,calendar.holidays,other))+' · '+title(other));
      }
      busy.push({...v,id:'new-'+i});
    }
    $('copySummary').innerHTML=`<strong>${copies.length}</strong> <span>Neue Einsätze</span> · <strong>${new Set(copies.flatMap(c=>c.staffIds)).size}</strong> <span>Mitarbeitende</span>`;
    if(!copies.length)errors.textContent='Keine passenden Arbeitstage in der Zielwoche.';
    if(warnings.size)errors.innerHTML='<span>Doppelbelegung</span>'+[...warnings].map(w=>`<div translate="no">${esc(w)}</div>`).join('');
    ok.disabled=!copies.length||!!warnings.size;
  }
  form.onchange=e=>{
    if(e.target.id==='allWork')for(const b of buttons)b.checked=e.target.checked;
    preview();
  };
  form.onsubmit=e=>{
    e.preventDefault();
    submit(dialog,async()=>{
      await save('copy-week',null,{source,target:target(),staffIds,items:selected().map(({id,revision})=>({id,revision}))});
      dialog.close();
    });
  };
  preview();
  show(dialog);
}
