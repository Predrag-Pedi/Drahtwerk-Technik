export function el(tag,text,cls){
 const item=document.createElement(tag);
 if(cls)item.className=cls;
 if(text!=null)item.textContent=text;
 return item;
}
export function action(title,fn,cls){
 const b=el('button',title,cls);b.type='button';b.onclick=fn;return b;
}
export function dialog(title,context,cls=''){
 const box=el('dialog',null,'plan-dialog '+cls),header=el('header'),labels=el('div'),h=el('h2',title);
 h.id='plan-title';box.setAttribute('aria-labelledby',h.id);
 const sub=el('small',context);sub.translate=false;
 labels.append(sub,h);
 const close=action('×',()=>box.close(),'plan-close');close.setAttribute('aria-label','Schliessen');
 header.append(labels,close);
 const body=el('div',null,'plan-body'),footer=el('footer'),error=el('p','','plan-error');
 error.setAttribute('role','alert');footer.append(error);
 box.append(header,body,footer);box.onclose=()=>box.remove();document.body.append(box);
 return {box,body,footer,error,show:()=>box.showModal()};
}
export function textField(title,value='',limit=140,type='text'){
 const field=el('label',null,'plan-field'),input=el(type==='textarea'?'textarea':'input');
 input.value=value??'';input.maxLength=limit;
 if(type!=='textarea')input.type=type;
 field.append(el('span',title),input);return {field,input};
}
export function selectField(title,options,value){
 const field=el('label',null,'plan-field'),input=el('select');
 for(const [key,name] of options)input.add(new Option(name,key));
 input.value=value;field.append(el('span',title),input);return {field,input};
}
export function boardDialog(doc,others,{choose,create,rename,remove,plantChoices}){
 const {box,body,error,show}=dialog('Verteilungen',doc.name,'plan-boards');
 const hint=el('p','Jede Verteilung hat eigene Schemas, Dispos und Planunterlagen. Auftrag und Kundendaten gelten für das ganze Projekt.','plan-hint');
 hint.dataset.uiText='';body.append(hint);
 const list=el('div',null,'board-list');
 const form=el('form',null,'board-edit');
 const {field,input}=textField('Neue Verteilung','',64);
 const plant=plantChoices&&selectField('Anlage',plantChoices,plantChoices[0][0]);
 if(plant){
  plant.input.name='plantId';plant.input.required=true;
  for(const option of plant.input.options)if(option.value)option.translate=false;
 }
 input.placeholder='z. B. UV Garage';input.required=true;
 const submit=el('button','+ Anlegen','primary');submit.type='submit';
 const cancel=action('Abbrechen',()=>setEdit(false));cancel.hidden=true;
 let editing=false;
 function setEdit(value){
  editing=value;input.value=value?doc.distribution.name:'';
  field.firstChild.textContent=value?'Verteilung umbenennen':'Neue Verteilung';
  cancel.hidden=!value;submit.textContent=value?'Umbenennen':'+ Anlegen';
  if(plant){plant.field.hidden=value;plant.input.disabled=value;}
  submit.disabled=!editing&&!!doc.orderId&&!plant;
  error.textContent='';input.focus();input.select();
 }
 for(const book of [doc,...others].sort((a,b)=>a.distribution.name.localeCompare(b.distribution.name,'de',{numeric:true}))){
  const current=book===doc,{name,id}=book.distribution;
  const row=el('div',null,'board-row'+(current?' is-current':''));
  const btn=action('',()=>{if(!current){box.close();choose(id);}},'board-pick');
  const title=el('strong',name);title.translate=false;
  btn.append(title,el('small',[(book.schema||''),book.pages.length+' Blätter',book.ratedCurrent].filter(Boolean).join(' · ')));
  row.append(btn);
  if(current){
   btn.setAttribute('aria-current','true');row.append(el('span','Aktiv','plan-tag'),action('Umbenennen',()=>setEdit(true)));
  }else{
   const del=action('Löschen',()=>{
    if(confirm(`Verteilung «${name}» mit allen zugehörigen Blättern dauerhaft löschen?`)){box.close();remove(id);}
   },'plan-remove');
   del.setAttribute('aria-label',name+' löschen');row.append(action('Öffnen',()=>btn.click()),del);
   del.disabled=!!doc.orderId&&!plant;
  }
  list.append(row);
 }
 form.append(field);
 if(plant)form.append(plant.field);
 submit.disabled=!!doc.orderId&&!plant;
 form.append(cancel,submit);form.onsubmit=e=>{
  e.preventDefault();
  try{if(editing)rename(input.value);else create(input.value,plant?.input.value);box.close();}catch(ex){error.textContent=ex.message;}
 };
 body.append(list,form);show();
}
