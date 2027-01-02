import {account,api,canTool} from './client.mjs';
import {documentLink} from './tools.mjs';
import {icon} from './tool-icons.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';

const base='/company/workspace';
const dateText=(date,options)=>new Date(date+'T12:00:00Z').toLocaleDateString(
  document.documentElement.lang,{timeZone:'Europe/Zurich',...options});

// Mount once so switching between tool search and the dashboard keeps a draft.
export function createToday({node,button}) {
  const root=node('section','today'),header=node('div','workspace-heading');
  const date=node('time'),refresh=button('Aktualisieren','refresh',()=>load());
  header.append(node('h1','','Heute wichtig'),date,refresh);
  const panel=node('div','today-panel'),alerts=node('section'),personal=node('section');
  const loadError=node('p','workspace-error');
  loadError.setAttribute('role','status');
  panel.append(alerts,personal);
  root.append(header,panel,loadError);

  const heading=(section,title)=>{
    const label=node('h2','',title),count=node('span','today-count');
    label.append(count);
    section.append(label);
    return count;
  };
  const alertCount=heading(alerts,'Automatische Hinweise'),taskCount=heading(personal,'Meine Aufgaben');
  const notices=node('div'),tasks=node('div'),form=node('form','today-form'),error=node('p','workspace-error');
  error.setAttribute('role','alert');
  alerts.append(notices);
  personal.append(form,error,tasks);
  let day='',orders=[],entries=[],bexio=account.bexio?.attention,planning=[],demos={},saving=false,editing=null;
  let conflict=false;
  const expanded=new Set();
  const literal=(tag,cls,text)=>{
    const el=node(tag,cls,text);
    el.translate=false;
    return el;
  };
  const empty=title=>{
    const line=node('div','today-empty');
    line.innerHTML=icon('check');
    line.append(node('span','',title));
    return line;
  };
  function list(parent,key,items,row,limit,redraw) {
    const all=expanded.has(key);
    for(const item of all?items:items.slice(0,limit))parent.append(row(item));
    if(items.length<=limit)return;
    const more=button(all?'Weniger anzeigen':'Alle anzeigen','down',()=>{
      if(all)expanded.delete(key);else expanded.add(key);
      redraw();
    });
    more.setAttribute('aria-expanded',String(all));
    more.classList.add('today-more');
    if(!all)more.append(node('span','today-count',String(items.length)));
    parent.append(more);
  }
  function orderRow(o) {
    const row=node('div','today-order'),title=literal('a','today-title',[o.number,o.project].filter(Boolean).join(' · '));
    title.href=documentLink('orders',o.id);
    title.insertAdjacentHTML('beforeend',icon('next'));
    const tags=node('div','today-tags');
    function tag(section,text,tone,count) {
      const link=node('a','today-tag '+tone);
      link.href=title.href+'&section='+section;
      if(count)link.append(node('b','',String(count)));
      link.append(node('span','',text));
      tags.append(link);
    }
    if(o.due)tag('orderDeliveries',o.due<day?'Lieferung überfällig':'Lieferung heute',o.due<day?'danger':'info');
    if(o.failed)tag('plantProofs','Mangel festgestellt','danger');
    if(o.customerMaterial)tag('receivedMaterials','Kundenmaterial fehlt','warning');
    if(o.stock)tag('orderStock','Lagermaterial fehlt','warning');
    if(o.receipts)tag('orderDeliveries',o.receipts===1?'Lieferschein unsigniert':'Lieferscheine unsigniert','info',o.receipts);
    if(o.unsigned)tag('plantProofs',o.unsigned===1?'Nachweis unsigniert':'Nachweise unsigniert','info',o.unsigned);
    if(o.open)tag('plantProofs',o.open===1?'Unterlage offen':'Unterlagen offen','neutral',o.open);
    row.append(title,tags);
    return row;
  }
  function renderAlerts() {
    notices.replaceChildren();
    const links=[];
    if(planning.length)links.push(['Dein Einsatzplan hat sich geändert','calendar','planung.html?view=me&day='+encodeURIComponent(planning[0])]);
    if(bexio)links.push(['bexio prüfen','file','portal.html?section=bexio']);
    if(demos.expiring)links.push(['Demos enden in Kürze','calendar','portal.html?section=demoRequests',demos.expiring]);
    if(demos.total)links.push(['Offene Demo-Anfragen','clients','portal.html?section=demoRequests',demos.total]);
    for(const [title,symbol,href,n] of links){
      const link=node('a','today-notice');
      link.href=href;
      link.innerHTML=icon(symbol);
      if(n)link.append(node('b','',String(n)));
      link.append(node('span','',title));
      notices.append(link);
    }
    const count=orders.length+links.length;
    alertCount.textContent=day||count?String(count):'';
    list(notices,'orders',orders,orderRow,3,renderAlerts);
    if(day&&!count)notices.append(empty('Keine offenen Hinweise.'));
  }

  const input=node('input'),due=node('input'),dueLabel=node('label','today-date');
  input.type='text';
  input.placeholder='Aufgabe hinzufügen';
  input.autocomplete='off';
  input.maxLength=240;
  input.required=true;
  due.type='date';
  due.max='9999-12-31';
  dueLabel.append(node('span','','Fällig am'),due);
  const calendar=button('Fälligkeitsdatum','calendar',()=>{
    showDate(dueLabel.hidden||!!due.value);
    if(!dueLabel.hidden)due.focus();
  });
  function showDate(show) {
    dueLabel.hidden=!show;
    calendar.setAttribute('aria-expanded',String(show));
  }
  const add=button('Aufgabe hinzufügen','plus'),save=button('Speichern','check');
  add.type=save.type='submit';
  add.classList.add('today-add');
  save.classList.add('today-add');
  const cancel=button('Abbrechen','x',()=>edit(null));
  const remove=button('Aufgabe löschen','x',()=>{
    if(editing&&confirmMessage('Diese Aufgabe löschen?'))change('DELETE',editing,{},true);
  });
  const editor=node('div','today-edit'),line=node('div','today-input');
  editor.append(cancel,remove);
  line.append(input,calendar,add,save);
  form.append(line,dueLabel,editor);
  for(const b of [calendar,add,save])b.title=b.textContent;
  function edit(task,focus=true) {
    editing=task;
    input.setAttribute('aria-label',task?'Aufgabe bearbeiten':'Aufgabe hinzufügen');
    conflict=false;
    add.hidden=!!task;
    save.hidden=editor.hidden=!task;
    input.value=task?.text||'';
    due.value=task?.due||'';
    showDate(!!due.value);
    error.textContent='';
    if(focus)input.focus();
  }
  edit(null,false);
  form.onsubmit=event=>{
    event.preventDefault();
    if(!input.value.trim()){input.value='';input.reportValidity();return;}
    change(editing?'PATCH':'POST',editing,{text:input.value.trim(),due:due.value},true);
  };
  form.onkeydown=event=>{if(event.key==='Escape')edit(null);};

  function taskRow(task) {
    const row=node('div','today-task'),label=node('label'),check=node('input');
    check.type='checkbox';
    check.checked=task.done;
    check.onchange=()=>{
      change('PATCH',task,{done:check.checked},editing?.id===task.id);
    };
    const text=literal('span','today-text',task.text);
    text.id='task-'+task.id;
    label.append(check,text);
    if(task.due&&!task.done){
      const when=node('time',task.due<day?'danger':task.due===day?'info':'neutral',
        task.due===day?'Heute':dateText(task.due,{day:'2-digit',month:'2-digit',year:'2-digit'}));
      if(task.due<day)when.prepend(node('span','','Überfällig'),document.createTextNode(' · '));
      when.dateTime=task.due;
      label.append(when);
    }
    const pencil=button('Aufgabe bearbeiten','pen',()=>edit(task));
    pencil.title='Aufgabe bearbeiten';
    pencil.setAttribute('aria-describedby',text.id);
    row.append(label,pencil);
    return row;
  }
  function renderTasks() {
    tasks.replaceChildren();
    const current=entries.filter(t=>!t.done&&t.due<=day);
    taskCount.textContent=day?String(current.length):'';
    list(tasks,'current',current,taskRow,4,renderTasks);
    if(day&&!current.length)tasks.append(empty('Für heute ist alles erledigt.'));
    for(const [title,group] of [['Später',entries.filter(t=>!t.done&&t.due>day)],['Erledigt',entries.filter(t=>t.done)]]){
      if(!group.length)continue;
      const details=node('details'),summary=node('summary','',title);
      summary.append(node('span','today-count',String(group.length)));
      details.append(summary);
      details.open=expanded.has(title);
      details.ontoggle=()=>{if(details.open)expanded.add(title);else expanded.delete(title);};
      list(details,title+'-all',group,taskRow,5,renderTasks);
      tasks.append(details);
    }
  }
  async function change(method,task,fields,reset) {
    if(saving||!day)return;
    saving=personal.inert=true;
    conflict=false;
    error.textContent='';
    try {
      const result=await api(base+'/tasks'+(task?'/'+task.id:''),{method,body:{revision:task?.revision,...fields},timeoutMs:10000});
      entries=result.tasks;
      if(fields.due>day)expanded.add('Später');
      if(reset)edit(null,false);
      renderTasks();
    }catch(e){
      renderTasks();
      conflict=e.status===409;
      error.textContent=conflict?'Aufgabe geändert oder gelöscht. Bitte aktualisieren.':'Aufgabe konnte nicht gespeichert werden. Bitte erneut versuchen.';
    }finally{
      saving=personal.inert=false;
      if(reset&&method!=='DELETE')input.focus({preventScroll:true});
    }
  }

  function refreshLinks() {
    if(canTool('planning'))api('/company/planning/alerts',{timeoutMs:8000})
      .then(({dates})=>{planning=dates;renderAlerts();}).catch(()=>{});
    if(account.user.role==='developer')api('/admin/demo-requests?overview=1',{timeoutMs:8000})
      .then(result=>{demos=result;renderAlerts();}).catch(()=>{});
  }
  async function load(background=false) {
    if(refresh.disabled||saving)return;
    refresh.disabled=true;
    if(!background)refreshLinks();
    const before=entries;
    try{
      const data=await api(base+'/today'+(background?'?background=1':''),{timeoutMs:10000});
      const newDay=data.day!==day;
      day=date.dateTime=data.day;
      date.textContent=dateText(day,{weekday:'long',day:'numeric',month:'long'});
      if(newDay||bexio!==data.bexio||JSON.stringify(orders)!==JSON.stringify(data.orders)){
        orders=data.orders;
        bexio=data.bexio;
        renderAlerts();
      }
      // A GET that started before a write must not roll the checkbox back.
      if(!saving&&entries===before&&(newDay||JSON.stringify(entries)!==JSON.stringify(data.tasks))){
        entries=data.tasks;
        renderTasks();
      }
      if(!background&&conflict&&!saving){
        if(editing)edit(entries.find(t=>t.id===editing.id)||null,false);
        conflict=false;
        error.textContent='';
      }
      form.inert=false;
      loadError.textContent='';
    }catch{
      loadError.textContent='Heute wichtig konnte nicht geladen werden. Bitte aktualisieren.';
    }finally{refresh.disabled=false;}
  }
  document.addEventListener('schaltbase-languagechange',()=>{
    if(!day)return;
    date.textContent=dateText(day,{weekday:'long',day:'numeric',month:'long'});
    renderTasks();
  });
  form.inert=true;
  renderAlerts();
  load();
  const background=()=>{if(root.isConnected&&!document.hidden)load(true);};
  document.addEventListener('visibilitychange',background);
  window.setInterval(background,60000);
  return root;
}
