import {mountRecycle,confirmTrash} from '../platform/recycle.mjs';
import {action,dialog,el,textField,selectField} from './plan-dialog.mjs';
import {svgPage} from './render.mjs?v=20261222';
import {parseOutgoings,planOutgoings} from './outgoings.mjs';
import {makeCompanyTemplate,planCompanyTemplate} from './company-templates.mjs';
import {companyTemplates} from './storage.mjs?v=20261119-9';
import {can,serverMode} from '../platform/client.mjs';
import {confirmMessage} from '../ui/locale-text.mjs';

const example='LS C13 1PN Licht Zimmer\nFI/LS C16 1PN Steckdose Küche\nLS C13 1PN Licht Korridor\nFI/LS C16 3PN Steckdose Werkstatt\nLS C16 3PN Lüftung';
const meterExample=`Zähler 25A Wohnung 1 Pfad 2
+ FI/LS C13 1PN L2 Keller
Zähler 40A Allgemein Pfad 5
+ LS C13 1PN Licht Gang Pfad 1
+ FI/LS C16 1PN Steckdose Pfad 4
+ LS C16 3PN Lüftung Pfad 7`;
const hint=s=>el('p',s,'plan-hint');
const title=sheet=>`Blatt ${sheet.number}`;
function workspace(label,doc,sheet){
 const ui=dialog(label,`${doc.distribution.name} · ${title(sheet)}`,'outgoing-dialog');
 const left=el('section',null,'outgoing-input'),right=el('section',null,'outgoing-output');
 ui.body.append(left,right);
 const preview=(d,p)=>{
  const paper=el('div',null,'outgoing-paper');
  paper.translate=false;
  paper.innerHTML=svgPage(d,p,{grid:false});
  return paper;
 };
 const cancel=action('Schliessen',()=>ui.box.close());
 ui.footer.append(cancel);
 return {...ui,left,right,preview};
}
export function openOutgoings(doc,sheet,load,apply){
 const {box,left,right,preview,error,footer,show}=workspace('Abgänge einfügen',doc,sheet);
 const text=textField('Ein Abgang pro Zeile','',42000,'textarea');
 text.input.rows=8;text.input.spellcheck=false;text.input.placeholder=example.split('\n').slice(0,2).join('\n');
 const density=selectField('Aufteilung pro Blatt',[['auto','Automatisch'],['3','Bis zu 3 Abgänge'],['4','Bis zu 4 Abgänge']],'auto');
 const sample=action('Beispiel einsetzen',()=>{text.input.value=example;update();text.input.focus();},'outgoing-link');
 const meters=action('Zählerbeispiel',()=>{text.input.value=meterExample;update();text.input.focus();},'outgoing-link');
 const line=el('div',null,'outgoing-bar');
 line.append(sample,meters);
 const help=el('details',null,'outgoing-help');
 help.append(el('summary','Schreibweise und weitere Geräte'));
 for(const s of ['LS C13 1PN L2 Licht Zimmer','FI/LS C16 1PN 30mA Küche','LS B16 3P+N Lüftung','Zähler 25A Wohnung','NHS 63A Unterverteilung']){
  const code=el('code',s);code.translate=false;help.append(code);
 }
 const syntax=el('pre',meterExample,'outgoing-example');syntax.translate=false;
 help.append(syntax,hint('Ein einzelner FI/LS 1PN sitzt direkt rechts neben dem Zähler. Für mehrere Abgänge oder andere Geräte wird ein verknüpftes Blatt angelegt.'));
 help.append(hint('Kurzform + Keller entspricht FI/LS C13 1PN mit 30 mA. Eine Phase kann ergänzt werden, etwa + Keller L2.'));
 help.append(hint('Bei Zählern 25, 40, 63 oder 80 A angeben, bei NHS 25, 40 oder 63 A. Die Liste übernimmt passende CAD-Vorlagen ohne feste Herstellerwahl.'));
 left.append(text.field,line,hint('Mit + gehört die Zeile zum letzten Zähler. Pfad 2 legt zum Beispiel den Strompfad fest. Ohne Pfadangabe erfolgt die Platzierung automatisch.'),density.field,hint('Automatisch bis zu vier Abgänge, bei Einspeisung, Zählern oder NHS bis zu drei. Belegte Bereiche bleiben frei.'),help);
 left.append(hint('Einphasig im Wechsel L1, L2, L3 oder Phase nach der Polzahl angeben. FI/LS ist mit 30 mA voreingestellt. Phasen, Schutz und Kabel fachlich prüfen.'));
 let plan=null,revision=0,timer;
 const pending=new Map();
 const insert=action('Einfügen',()=>{
  if(!plan||!can('cad',true))return;
  try{apply(plan.doc,plan.items[0].sheet.id);box.close();}catch(e){error.textContent=e.message;}
 },'primary');
 footer.append(insert);
 function paint(index){
  const sheets=[...new Set(plan.items.map(i=>i.sheet))],p=sheets[index];
  const bar=el('div',null,'outgoing-bar'),nav=el('div',null,'outgoing-nav');
  const prev=action('‹',()=>paint(index-1)),next=action('›',()=>paint(index+1));
  prev.disabled=!index;next.disabled=index===sheets.length-1;
  prev.ariaLabel='Vorheriges Blatt';next.ariaLabel='Nächstes Blatt';
  nav.append(prev,el('strong',title(p)),next);
  bar.append(el('strong',`${plan.items.length} ${plan.items.length===1?'Abgang':'Abgänge'} · ${plan.added===1?'1 neues Blatt':plan.added+' neue Blätter'}`),nav);
  right.replaceChildren(bar,preview(plan.doc,p));
  for(const item of plan.items.filter(i=>i.sheet===p)){
   const row=el('div',null,'outgoing-row'),desc=el('div');
   desc.translate=false;
   const name=item.meter?item.meter+' · '+item.name:item.name;
   desc.append(el('strong',name+(item.destination?' → '+item.destination:'')),el('small',[item.spec,item.cable.replace('mm2',' mm²').replace(/(\d)x(\d)/,'$1 × $2')].filter(Boolean).join(' · ')));
   row.append(el('span','Pfad '+item.path,'plan-tag'),desc);right.append(row);
  }
 }
 function update(){
  const id=++revision;clearTimeout(timer);plan=null;insert.disabled=true;
  error.textContent='';line.hidden=sample.hidden=meters.hidden=Boolean(text.input.value.trim());
  right.replaceChildren(el('p',sample.hidden?'Vorschau wird erstellt …':'Hier siehst du vor dem Einfügen die Aufteilung auf die Schemablätter.','plan-empty'));
  if(!sample.hidden)return;
  timer=setTimeout(async()=>{
   try{
    const rows=parseOutgoings(text.input.value),templates=new Map();
    await Promise.all([...new Set(rows.map(r=>r.id))].map(async key=>{
     if(!pending.has(key))pending.set(key,load(key).catch(e=>{pending.delete(key);throw e;}));
     templates.set(key,await pending.get(key));
    }));
    if(revision!==id||!box.open)return;
    plan=planOutgoings(doc,sheet.id,rows,templates,density.input.value);
    paint(0);insert.disabled=!can('cad',true);
    insert.textContent=rows.length===1?'Abgang einfügen':rows.length+' Abgänge einfügen';
   }catch(e){
    if(revision!==id)return;
    error.textContent=e.message;
    right.replaceChildren(el('p','Eingabe prüfen. Das Schema bleibt unverändert.','plan-empty'));
   }
  },240);
 }
 text.input.oninput=density.input.onchange=update;
 box.addEventListener('close',()=>{clearTimeout(timer);revision++;});
 update();show();text.input.focus();
}

export function openCompanyTemplates(doc,sheet,selection,apply){
 const {box,left,right,preview,error,footer,show}=workspace('Firmenvorlagen',doc,sheet);
 const writable=can('cad',true);
 const list=el('div',null,'outgoing-templates'),status=el('small','Vorlagen werden geladen …');
 const name=textField('Vorlagenname','',80);
 name.input.placeholder='z. B. Einspeisung mit Zähler';
 const kinds=[['sheet','Ganzes Schemablatt']];
 if(selection.length)kinds.push(['selection','Aktuelle Auswahl']);
 const source=selectField('Als Vorlage speichern',kinds,selection.length?'selection':'sheet');
 const save=action('Vorlage speichern',async()=>{
  if(!writable||busy)return;
  try{
   error.textContent='';
   const value=makeCompanyTemplate(name.input.value,sheet,source.input.value==='selection'?selection:null);
   if(records.some(r=>r.name.toLocaleLowerCase()===value.name.toLocaleLowerCase()))throw Error('Diesen Vorlagennamen gibt es bereits.');
   const id=crypto.randomUUID();
   lock(true);
   await companyTemplates('save',{id,...value});
   records.push({id,...value});name.input.value='';render(id);
  }catch(e){error.textContent=e.message;}
  finally{lock(false);}
 });
 const insert=action('Einfügen',()=>{
  if(!plan||!writable||busy)return;
  try{apply(plan.doc,plan.active,plan.selection);box.close();}catch(e){error.textContent=e.message;}
 },'primary');
 let busy=true,records=[],plan=null;
 function lock(value){
  busy=value;save.disabled=value;insert.disabled=value||!plan||!writable;
  list.inert=value;right.inert=value;
 }
 function render(id){
  const active=records.find(r=>r.id===id)||records[0];
  list.replaceChildren();right.replaceChildren();plan=null;
  status.textContent=serverMode?'Für diesen Betrieb':'Lokal in diesem Browser';
  if(!active){
   list.append(hint('Noch keine Vorlagen gespeichert.'));
   right.append(el('strong','Aktuelles Blatt'),preview(doc,sheet));
   lock(false);return;
  }
  records.sort((a,b)=>a.name.localeCompare(b.name,'de',{numeric:true}));
  for(const record of records){
   const pick=action(record.name,()=>render(record.id));
   pick.translate=false;pick.setAttribute('aria-pressed',String(active===record));
   pick.append(el('small',record.kind==='sheet'?'Schemablatt':'Auswahl'));list.append(pick);
  }
  const bar=el('div',null,'outgoing-bar'),heading=el('strong',active.name);
  heading.translate=false;bar.append(heading);
  if(writable)bar.append(action('Löschen',async()=>{
   if(busy||!await confirmTrash(active.name))return;
   lock(true);
   try{await companyTemplates('delete',active.id);records=records.filter(r=>r.id!==active.id);render();}
   catch(e){error.textContent=e.message;}
   finally{lock(false);}
  },'plan-remove'));
  right.append(bar);
  const path=selectField('Einfügen auf',[['','Aktuelles Blatt · Originalposition'],...Array.from({length:10},(_,n)=>[String(n),'Aktuelles Blatt · Pfad '+n]),['new','Neues Blatt']],'');
  if(active.kind==='selection')right.append(path.field);
  else right.append(hint('Als neues Schemablatt nach dem aktuellen Blatt einfügen.'));
  const area=el('div');right.append(area);
  function update(initial=false){
   error.textContent='';plan=null;area.replaceChildren();
   try{
    plan=planCompanyTemplate(doc,sheet.id,active,path.input.value);
    area.append(preview(plan.doc,plan.doc.pages.find(p=>p.id===plan.active)));
   }catch(e){
    // Saving the selection leaves the original area occupied. Offer a free
    // destination without displaying a placement error as a failed save.
    if(initial&&active.kind==='selection'){
     path.input.value='new';return update();
    }
    error.textContent=e.message;
    area.append(hint('Originalvorlage'),preview({...doc,pages:[active.sheet],links:[]},active.sheet));
   }
   lock(false);
  }
  path.input.onchange=()=>update();update(true);
 }
 left.append(status,list);
 if(writable)left.append(source.field,name.field,hint('Geräte, Leitungen und eingegebene Texte werden übernommen. Projektkopf und Verweise auf andere Blätter bleiben im Projekt.'),save);
 mountRecycle(save,'cadTemplates',async()=>{records=await companyTemplates('list');render();});
 if(writable)footer.append(insert);
 lock(true);show();
 companyTemplates('list').then(data=>{records=data;render();}).catch(e=>{error.textContent=e.message;status.textContent='Vorlagen nicht geladen.';});
}
