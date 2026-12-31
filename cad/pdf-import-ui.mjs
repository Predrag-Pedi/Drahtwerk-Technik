import {readSchemaPdf} from './pdf-reader.mjs';
import {analyseSchema,validatePdfSchema,blockedReason,pdfKinds,maxDevices} from './pdf-schema.mjs';
import {uiText} from '../ui/locale-text.mjs';
import {fuseNames} from './fuse-systems.mjs';
import {loadCadOrders,mayAssign,mountOrderPicker} from './order-link.mjs';

function el(tag,text,cls){
 const n=document.createElement(tag);
 if(text)n.textContent=text;
 if(cls)n.className=cls;
 return n;
}
function button(text,click,cls){
 const b=el('button',text,cls);b.type='button';b.onclick=click;return b;
}
function field(title,value,update,options){
 const label=el('label'),input=el(options?'select':'input');
 if(options)for(const [k,name]of Object.entries(options))input.add(new Option(name,k));
 input.value=value;
 input.oninput=()=>update(input.value);
 label.append(el('span',title),input);return label;
}
function check(title,value,update){
 const label=el('label','','pdf-check'),input=el('input');
 input.type='checkbox';input.checked=value;input.onchange=()=>update(input.checked);
 label.append(input,el('span',title));return label;
}
function modal(title,cls){
 const dialog=el('dialog','','cad-workflow-dialog '+cls),header=el('div','','workflow-heading');
 dialog.dataset.uiText='';
 const close=button('Abbrechen',()=>dialog.close());
 header.append(el('h2',title),close);dialog.append(header);
 dialog.addEventListener('close',()=>dialog.remove());
 document.body.append(dialog);return dialog;
}

export async function importPdf(file){
 const dialog=modal('Schema-PDF einlesen','pdf-reading'),status=el('p','PDF wird geöffnet …');
 const progress=el('progress'),controller=new AbortController();
 dialog.append(status,progress,el('p','Die PDF-Datei bleibt auf diesem Gerät. Erst beim Übernehmen werden die Gerätedaten und die Dispo gespeichert.','hint'));
 dialog.addEventListener('close',()=>controller.abort());
 dialog.showModal();
 try{
  const pages=await readSchemaPdf(file,(i,total)=>{
   status.textContent='Seite '+i+' / '+total;
   progress.max=total;progress.value=i;
  },controller.signal);
  if(!dialog.open)return;
  const parsed=validatePdfSchema(analyseSchema(pages));
  if(!parsed.rows.length)throw Error(parsed.empty.length===pages.length?'Kein lesbarer Text im PDF. Bitte ein CAD-PDF mit Textebene verwenden oder zuvor eine Texterkennung durchführen.':'Keine Gerätekennzeichen gefunden. Bitte die Schemablätter mit lesbaren BMK als PDF wählen.');
  return parsed;
 }catch(error){
  if(dialog.open)throw error;
 }finally{dialog.close();}
}

function problem(r,rows){
 return blockedReason(r,rows)||(!r.checked&&r.note);
}
export function pdfReviewLabel(schema){
 const n=schema.rows.filter(r=>problem(r,schema.rows)).length;
 return 'PDF-Geräte prüfen'+(n?' · '+n+' offen':'');
}

export function mountPdfSummary(dialog,doc,page,restart,newProject){
 const {rows,empty,excluded,unmatched}=doc.pdfSchema;
 const aside=el('section','','pdf-summary');
 aside.dataset.uiText='';
 const placed=rows.filter(r=>!blockedReason(r,rows));
 const open=placed.filter(r=>problem(r,rows));
 const issues=rows.filter(r=>problem(r,rows));
 const info=el('div');
 info.append(el('strong','Schema-PDF · '+placed.length+' von '+rows.length+' Geräten im Entwurf'));
 const plural=(n,a,b)=>n+' '+(n===1?a:b);
 const count=[open.length+' zu prüfen',(rows.length-placed.length)+' ausgelassen'];
 if(empty.length)count.push(plural(empty.length,'Seite','Seiten')+' ohne Text');
 if(unmatched.length)count.push(plural(unmatched.length,'Seite','Seiten')+' ohne BMK');
 if(excluded)count.push(plural(excluded,'Begleitblatt','Begleitblätter')+' übersprungen');
 info.append(el('div',count.map(uiText).join(' · ')));
 const details=issues.slice(0,3).map(r=>r.tag+' (S. '+r.page+') '+uiText(problem(r,rows)));
 if(details.length)info.append(el('div',details.join(' · ')+(issues.length>3?' …':''),'pdf-warning'));
 info.append(el('small','Abgleich mit dem Original nötig. Reine Symbole und Scans können fehlen. Polzahlen, Einspeisung und Platzbedarf prüfen.'));
 aside.append(info);
 if(newProject){
  const name=field('Projektname',doc.name,value=>doc.name=value);
  name.lastChild.maxLength=100;
  aside.append(name);
  if(mayAssign())loadCadOrders().then(orders=>{
   if(!dialog.open)return;
   mountOrderPicker({root:aside,orders,source:{...doc},boards:[doc.distribution],
    fields:key=>key==='name'?name.lastChild:null,
    onLink:(link,order,data)=>{
     const plant=order?.plants.find(p=>p.id===link.plantIds?.[doc.distribution.id]);
     doc.distribution.name=plant?.name?.slice(0,64)||'HV';
     Object.assign(doc,data,{order:'',plantIds:undefined},link);
    }});
  }).catch(()=>aside.append(el('small','Aufträge konnten nicht geladen werden.')));
 }
 aside.append(button('Geräte prüfen',()=>review(doc,page,restart)));
 dialog.append(aside);
}

function review(doc,page,restart){
 const draft=structuredClone(doc.pdfSchema),{rows,empty,unmatched}=draft;
 const dialog=modal('Geräte aus dem PDF prüfen','pdf-review');
 const settings=el('div','','pdf-settings'),list=el('div','','pdf-list');
 let rated=doc.ratedCurrent||'',width=page.dispoConfig.maxWidth||page.dispoConfig.width,height=page.dispoConfig.maxHeight||page.dispoConfig.height;
 let only=false,query='';
 const search=field('BMK, Typ oder Hinweis','',v=>{query=v.trim().toLowerCase();filter();});
 const dims=(title,value,set)=>{
  const label=field(title,value,v=>set(Number(v)));
  label.lastChild.type='number';label.lastChild.min=1;return label;
 };
 settings.append(search,field('Bemessungsstrom (A)',rated,v=>rated=v.trim()),
  dims('Max. Breite (mm)',width,v=>width=v),dims('Max. Höhe (mm)',height,v=>height=v),
  check('Nur offene Punkte',false,v=>{only=v;filter();}));
 const notes=el('div','','pdf-pages');
 if(empty.length)notes.append(el('div','Ohne Textebene · Seite '+empty.join(', ')));
 if(unmatched.length)notes.append(el('div','Keine Kennzeichen · Seite '+unmatched.join(', ')));
 const footer=el('div','','pdf-footer'),error=el('span','','workflow-error');
 error.setAttribute('role','alert');
 const cards=[];
 const filter=()=>{
  for(const {card,row}of cards)card.hidden=!!(only&&!problem(row,rows)||query&&![row.tag,pdfKinds[row.kind],row.hint,row.note,blockedReason(row,rows)].join(' ').toLowerCase().includes(query));
 };
 function add(row){
  const card=el('section','','pdf-device'),heading=el('div','','pdf-row'),controls=el('div','','pdf-controls');
  const notice=el('span','','pdf-warning');
  const ready=check('Geprüft',row.checked,v=>{row.checked=v;refresh();});
  function changed(){row.checked=false;ready.firstChild.checked=false;refresh();}
  const use=check('Einplanen',row.include,v=>{row.include=v;changed();});
  heading.append(el('strong',row.hint==='Manuell ergänzt'?'Manuell':'S. '+row.page),use,el('span',row.hint,'hint'),notice,ready);
  if(row.hint==='Manuell ergänzt')heading.append(button('Entfernen',()=>{
   rows.splice(rows.indexOf(row),1);cards.splice(cards.findIndex(c=>c.row===row),1);
   card.remove();cards.forEach(c=>c.refresh());filter();
  }));
  const tag=field('BMK',row.tag,v=>{row.tag=v.trim().toUpperCase();changed();});
  tag.lastChild.maxLength=40;
  const kind=field('Gerätetyp',row.kind,v=>{
   row.kind=v;row.include=v!=='unknown';use.firstChild.checked=row.include;
   if(!['transformer','fuse','ls','fils','rse-fuse'].includes(v))row.meter='';
   if(v!=='fuse')row.fuseType='';
   changed();
  },pdfKinds);
  const amps=field('Strom (A)',row.current||'',v=>{row.current=Number(v.replace(',','.'));changed();});
  amps.lastChild.inputMode='decimal';
  const poles=field('Pole',row.poles,v=>{row.poles=Number(v);changed();},{1:'1',2:'2',3:'3',4:'4'});
  const neutral=check('+ N',row.neutral,v=>{row.neutral=v;changed();});
  const size=field('Sicherung',row.fuseType,v=>{row.fuseType=v;changed();},{'':'Wählen',...fuseNames});
  const parent=field('Zähler-BMK',row.meter,v=>{row.meter=v.trim().toUpperCase();changed();});
  function refresh(){
   const blocked=blockedReason(row,rows);
   notice.textContent=blocked==='Ausgelassen'?blocked:blocked?'Ausgelassen · '+uiText(blocked):row.checked?'':row.note.split(' · ').map(uiText).join(' · ');
   ready.hidden=!!blocked;
   card.classList.toggle('pdf-open',!!problem(row,rows));
   size.hidden=row.kind!=='fuse';size.lastChild.value=row.fuseType;
   parent.hidden=!['transformer','fuse','ls','fils','rse-fuse'].includes(row.kind);
   if(parent.hidden)parent.lastChild.value='';
   poles.hidden=neutral.hidden=!['ls','fils','fi','switch','fuse'].includes(row.kind);
  }
  controls.append(tag,kind,amps,poles,neutral,size,parent);
  card.append(heading,controls);list.append(card);cards.push({card,row,refresh});refresh();return tag.lastChild;
 }
 for(const row of rows)add(row);
 list.onchange=()=>cards.forEach(c=>c.refresh());
 const more=button('Gerät ergänzen',()=>{
  if(rows.length>=maxDevices){error.textContent='Maximal 500 Geräte.';return;}
  const row={tag:'',kind:'ls',page:1,current:0,poles:1,neutral:false,hint:'Manuell ergänzt',meter:'',fuseType:'',note:'Angaben prüfen',include:true,checked:false};
  rows.push(row);const input=add(row);
  only=false;settings.lastChild.firstChild.checked=false;query='';search.lastChild.value='';filter();input.focus();
 });
 const run=button('Varianten neu berechnen',()=>{
  try{
   for(const r of rows){
    if(['ls','fils','fi'].includes(r.kind)&&!r.current&&!r.note.includes('Strom fehlt')){
     r.note=r.note?[r.note,'Strom fehlt'].join(' · '):'Strom fehlt';r.checked=false;
    }
   }
   const pdfSchema=validatePdfSchema(draft);
   if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1)throw Error('Einbaumasse in ganzen Millimetern angeben.');
   if(rated&&!/^\d{1,4}(?:[,.]\d+)?\s*A?$/i.test(rated))throw Error('Bemessungsstrom in Ampere angeben.');
   const config={...page.dispoConfig,maxWidth:width,maxHeight:height};
   restart({...doc,pdfSchema,ratedCurrent:rated},{...page,dispoConfig:config});
   dialog.close();
  }catch(e){error.textContent=e.message;}
 },'primary');
 footer.append(more,error,run);dialog.append(settings,notes,list,footer);dialog.showModal();
}
