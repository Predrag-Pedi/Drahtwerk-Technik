import {dialog,el,action,textField,selectField} from './plan-dialog.mjs';
import {checkPlan} from './plan-check.mjs';
import {planTables} from './plan-data.mjs';
import {planSections,sheetSvg} from './planning-sheets.mjs';
import {builtFields,checkCuts} from './door-layout.mjs';
import {specFields,sheetNames,validatePlanning} from './plan-settings.mjs';
import {csv} from './schema-assembly.mjs?v=20261119-7';
import {download} from './export.mjs?v=20261222';

const context=doc=>[doc.name,doc.distribution?.name].filter(Boolean).join('  /  ');
export function openComparison(doc,jump,compare){
 const {box,body,footer,show}=dialog('Schema und Dispo abgleichen',context(doc),'compare-book');
 const {issues,total,matched}=checkPlan(doc);
 const summary=el('div',null,'check-summary');
 summary.append(el('strong',`${matched} / ${total}`),el('span','Schemageräte zugeordnet'),el('b',issues.length?`${issues.length} Hinweise`:total?'Keine Abweichung':'Noch keine Geräte',issues.length?'needs-check':total?'checked':''));
 body.append(summary);
 const list=el('div',null,'compare-list');
 for(const issue of issues){
  const row=el('div',null,'compare-row'),info=el('div'),targets=el('div',null,'compare-targets');
  info.append(el('strong',[issue.tag,issue.title].filter(Boolean).join(' · ')),el('small',issue.note));
  for(const [label,item] of [['Schema',issue.schema],['Dispo',issue.dispo]])if(item?.page){
   targets.append(action(label+' '+item.page.number,()=>{box.close();jump(item.page,item.element);}));
  }
  row.append(info,targets);list.append(row);
 }
 body.append(list,el('p',total?'Der Abgleich vergleicht Gerätequellen und Kennzeichen. Abgangsklemmen und Kontakte werden separat ausgewertet.':'Noch keine auswertbaren Schemageräte in dieser Verteilung.','plan-hint'));
 if(doc.pages.some(p=>p.type==='dispo'))footer.append(action('Varianten vergleichen',()=>{box.close();compare();},'primary'));
 show();
}
export function openPlanning(doc,save,print,doorPage=null){
 const {box,body,footer,error,show}=dialog('Planunterlagen',context(doc),'plan-book');
 const draft=structuredClone({enabled:{},spec:{},cuts:[],...doc.planning}),tables=planTables(doc);
 const fields=builtFields(doc),doors=fields.filter(f=>f.leaves.length);
 const menu=el('nav',null,'plan-menu'),main=el('section',null,'plan-main');
 const bar=el('div',null,'plan-bar'),paper=el('div',null,'plan-paper'),view=el('div',null,'plan-view');
 view.append(paper);main.append(bar,view);body.append(menu,main);
 let sections,kind='',index=0,tab='pages';
 const draftDoc=()=>({...doc,planning:draft});
 function refresh(){
  sections=planSections(draftDoc(),tables);
  if(!sections[kind]?.length)kind=Object.keys(sections).find(k=>sections[k].length)||'';
  error.textContent=checkCuts(fields,draft.cuts)[0]?.message||'';
 }
 function draw(){
  const group=sections[kind]||[];
  index=Math.min(Math.max(index,0),Math.max(0,group.length-1));
  bar.replaceChildren();paper.replaceChildren();
  for(const b of menu.querySelectorAll('[data-sheet]'))b.setAttribute('aria-current',String(b.dataset.sheet===kind));
  if(!group.length){
   paper.append(el('p','Hier erscheinen die Unterlagen, sobald du Geräte zeichnest oder Ausführungsdaten erfasst.','plan-empty'));
   return;
  }
  const sheet=group[index];
  const first=Math.max(...doc.pages.map(p=>p.number))+1;
  let number=first+index;
  for(const [k,pages] of Object.entries(sections)){if(k===kind)break;if(draft.enabled[k]!==false)number+=pages.length;}
  const caption=el('strong',sheetNames[kind]);bar.append(caption);
  if(group.length>1){
   const back=action('‹',()=>{index--;draw();}),next=action('›',()=>{index++;draw();});
   back.disabled=index===0;next.disabled=index===group.length-1;
   back.setAttribute('aria-label','Voriges Blatt');next.setAttribute('aria-label','Nächstes Blatt');
   bar.append(back,el('span',`${index+1} / ${group.length}`),next);
  }
  if(tables[kind])bar.append(action('CSV',()=>{
   const {headers,rows}=tables[kind],id=[doc.order,doc.distribution?.name,doc.schema];
   download(new Blob([csv([['Auftrag','Verteilung','Schema',...headers],...rows.map(row=>[...id,...row])])],{type:'text/csv;charset=utf-8'}),`${doc.order||doc.name} - ${doc.distribution.name} - ${sheetNames[kind]}.csv`);
  }));
  const zoom=action(view.classList.contains('large')?'Einpassen':'Vergrössern',()=>{
   view.classList.toggle('large');zoom.textContent=view.classList.contains('large')?'Einpassen':'Vergrössern';
  });bar.append(zoom);
  paper.innerHTML=sheetSvg(doc,{title:sheet.title,number:draft.enabled[kind]===false?'–':number,sheet});
  view.scrollTop=0;view.scrollLeft=0;
 }
 function showSections(){
  tab='pages';refresh();menu.replaceChildren(el('h3','Automatischer PDF-Anhang'));
  const rows=el('div',null,'plan-items');
  for(const [key,title] of Object.entries(sheetNames)){
   const n=sections[key].length,entry=el('div',null,'plan-option');
   const checkbox=el('input');checkbox.type='checkbox';checkbox.checked=draft.enabled[key]!==false;checkbox.disabled=!n;
   checkbox.setAttribute('aria-label',title+' in PDF übernehmen');
   checkbox.onchange=()=>{draft.enabled[key]=checkbox.checked;draw();};
   const b=action('',()=>{kind=key;index=0;draw();});
   b.dataset.sheet=key;b.disabled=!n;
   b.append(el('span',title),el('small',n||'–'));entry.append(checkbox,b);rows.append(entry);
  }
  menu.append(rows,el('p','Nur befüllte und ausgewählte Blätter werden am Ende der PDF ergänzt.','plan-hint'));
  menu.append(action('Ausführung bearbeiten',()=>editSpec()),action('Tür und Ausschnitte',()=>editDoors()));
  if(!doors.length)menu.append(el('p','Für die Türansicht einen Standschrank mit Türen im Variantenvergleich übernehmen.','plan-hint'));
  draw();
 }
 function submenu(title){
  menu.replaceChildren(action('‹ Alle Unterlagen',showSections,'plan-back'),el('h3',title));
 }
 function editSpec(){
  tab='spec';submenu('Ausführung');
  if(!sections.spec.length)draft.enabled.spec=true;
  kind='spec';index=0;
  menu.append(el('p','Masse und Ausstattung kommen aus der Dispo. Offene Angaben kannst du hier ergänzen.','plan-hint'));
  for(const [key,title] of Object.entries(specFields)){
   const {field,input}=textField(title,draft.spec[key],key==='notes'?600:140,key==='notes'?'textarea':'text');
   if(key==='material'&&fields.length&&fields.every(f=>f.element.cabinetOptions))input.placeholder='Aluminium';
   input.oninput=()=>{draft.spec[key]=input.value;refresh();draw();};
   menu.append(field);
  }
  refresh();draw();
 }
 function editDoors(){
  tab='doors';submenu('Tür und Ausschnitte');
  if(sections.door.length){kind='door';index=0;}
  menu.append(el('p',doors.length?'Mittelpunkt in mm ab Feldoberkante links. X nach rechts, Y nach unten.':'Noch keine Schranktüre vorhanden.','plan-hint'));
  for(const cut of draft.cuts){
   const i=doors.findIndex(f=>f.number===cut.field&&f.page.id===cut.page);
   const group=el('div',null,'cut-card');
   const options=doors.map((f,j)=>[String(j),`Blatt ${f.page.number} · Feld ${f.number} · ${f.element.width} mm`]);
   if(i<0)options.unshift(['-1','Feld neu zuordnen']);
   const pick=selectField('Türfeld',options,String(i));
   const type=selectField('Form',[['window','Sichtfenster'],['hole','Bohrung'],['opening','Rechteck']],cut.type);
   const label=textField('Kennzeichen / Bezeichnung',cut.label,80);
   label.input.oninput=()=>{cut.label=label.input.value;update();};
   pick.input.onchange=()=>{const f=doors[+pick.input.value];if(f){cut.page=f.page.id;cut.field=f.number;update();}};
   type.input.onchange=()=>{cut.type=type.input.value;if(cut.type==='hole')cut.height=cut.width;refresh();editDoors();update();};
   group.append(pick.field,type.field,label.field);
   const attrs=[['x','X'],['y','Y'],['width',cut.type==='hole'?'Ø':'Breite']];
   if(cut.type!=='hole')attrs.push(['height','Höhe']);
   const dims=el('div',null,'cut-values');
   for(const [key,title] of attrs){
    const {field,input}=textField(title,cut[key],8,'number');
    input.min=['x','y'].includes(key)?0:1;input.max=10000;input.step='0.1';
    input.oninput=()=>{cut[key]=input.valueAsNumber;if(cut.type==='hole')cut.height=cut.width;update();};dims.append(field);
   }
   function update(){
    refresh();kind='door';index=Math.max(0,sections.door.findIndex(sheet=>sheet.cuts.includes(cut)));draw();
   }
   group.append(dims,action('Entfernen',()=>{draft.cuts.splice(draft.cuts.indexOf(cut),1);refresh();editDoors();},'plan-remove'));
   group.addEventListener('focusin',()=>{if(!sections.door[index]?.cuts.includes(cut))update();});menu.append(group);
  }
  if(doors.length)menu.append(action('+ Ausschnitt',()=>{
   const f=sections.door[index]?.field||doors[0],leaf=f.leaves[0];
   const x=Math.round(leaf.x+leaf.w/2),y=Math.round(f.body*.35);
   draft.cuts.push({page:f.page.id,field:f.number,type:'window',x,y,width:Math.min(300,Math.round(leaf.w*.6)),height:Math.min(600,Math.round(leaf.h*.4)),label:''});
   refresh();editDoors();[...menu.querySelectorAll('.cut-card')].at(-1)?.querySelector('input')?.focus();
   menu.scrollTop=menu.scrollHeight;
  }));
  draw();
 }
 function commit(exportAfter){
  try{
   const planning=validatePlanning(draft,()=>{throw Error('Masse und Eingaben prüfen.');});
   const conflict=checkCuts(fields,planning.cuts)[0];
   if(conflict){if(tab!=='doors')editDoors();error.textContent=conflict.message;return;}
   if(exportAfter&&!Object.keys(sections).some(k=>planning.enabled[k]!==false&&sections[k].length))throw Error('Mindestens ein befülltes Blatt auswählen.');
   save(planning);box.close();if(exportAfter)print();
  }catch(e){error.textContent=e.message;}
 }
 footer.append(action('Anhang als PDF',()=>commit(true)),action('Übernehmen',()=>commit(false),'primary'));
 if(doorPage){
  refresh();
  const pageIndex=sections.door.findIndex(s=>s.field.page.id===doorPage);
  if(pageIndex>=0){kind='door';index=pageIndex;}
 }
 showSections();show();
}
