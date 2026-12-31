import {account,api,can,serverMode} from '../platform/client.mjs';
import {confirmMessage,uiText} from '../ui/locale-text.mjs';
import {el,selectField} from './plan-dialog.mjs';

export const mayAssign=()=>serverMode&&can('cad',true)&&can('orders')&&!account?.support;
export const loadCadOrders=()=>api('/company/orders/cad-choices',{timeoutMs:10000});
export const plantOptions=plants=>[
 ...(plants.length===1?[]:[['',uiText('Anlage auswählen')]]),
 ...plants.map(p=>[p.id,[p.typeNumber,p.name].filter(Boolean).join(' · ')])
];
const customerFields=['customer','contact','customerAddress','customerNumber','customerPhone','customerEmail','address'];
const orderData=order=>Object.fromEntries(customerFields.map(key=>[key,order?.[key==='address'?'location':key]||'']));
const missingPlant='Bitte für jede Verteilung eine Anlage des Auftrags wählen.';

// Use a private draft until the dialog is submitted. The mapping is shared
// by all distributions so changing the active drawing cannot retarget files.
export function mountOrderPicker({root,orders,source,boards,fields,initialId,onLink}){
 const panel=el('section',null,'cad-order-picker');
 panel.dataset.uiText='';
 const choices=orders.filter(o=>o.status!=='cancelled'||o.id===source.orderId);
 const options=choices.map(o=>[o.id,[o.number,o.customer,o.project].filter(Boolean).join(' · ')]);
 const {field,input}=selectField('Auftragsnummer (optional)',[['',uiText('Ohne Auftrag')],...options],source.orderId||'');
 input.name='orderId';
 const assignments=el('div',null,'cad-assignments'),hint=el('small');
 panel.append(field,assignments,hint);root.prepend(panel);
 let selected=choices.find(o=>o.id===source.orderId),selectedId=source.orderId||'';
 if(source.orderId&&!selected)input.add(new Option(source.order,source.orderId,true,true));
 const number=fields('order'),first=fields('firstBoard');
 if(number)number.closest('label').querySelector('span').textContent='Manuelle Auftragsnummer';
 let lastName=first?.value;
 const selects=new Map();
 function read(){
  if(!selected){
   if(input.value)return {orderId:source.orderId,order:source.order,plantIds:source.plantIds};
   // Keep the legacy number lookup when editing unrelated project details.
   if(source.id&&source.orderId===undefined&&number?.value===source.order)return {};
   return {orderId:''};
  }
  const plantIds=Object.fromEntries([...selects].map(([id,select])=>[id,select.value]));
  return {orderId:selected.id,order:selected.number,plantIds};
 }
 function setBoardName(){
  if(!first||!selected||first.value!==lastName)return;
  const plant=selected.plants.find(p=>p.id===selects.get(boards[0].id)?.value);
  if(plant?.name)first.value=lastName=plant.name.slice(0,64);
 }
 function populate(){
  if(number)number.closest('label').hidden=!!input.value;
  assignments.replaceChildren();selects.clear();
  hint.textContent=selected?(number?'Schema und Dispo werden bei eingerichteter Projektablage automatisch als PDF im Anlagenordner gespeichert.':
   'Bei eingerichteter Projektablage wird die Dispo als PDF gespeichert. Das Original-PDF bleibt auf deinem Gerät.'):
   input.value?'Dieser Auftrag ist nicht verfügbar.':number?'Eine manuell erfasste Nummer löst keine automatische Ablage aus.':'';
  if(!selected)return;
  for(const board of boards){
   const plants=selected.plants;
   const current=selected.id===source.orderId?source.plantIds?.[board.id]:'';
   const value=plants.length===1?plants[0].id:current||'';
   const pick=selectField('Anlage',plantOptions(plants),value);
   if(boards.length>1){
    const name=el('span',' · '+board.name);name.translate=false;
    pick.field.firstChild.append(name);
   }
   pick.input.required=true;pick.input.name='plantId';
   for(const option of pick.input.options)if(option.value)option.translate=false;
   pick.input.onchange=()=>{setBoardName();onLink?.(read(),selected,orderData(selected));};
   selects.set(board.id,pick.input);assignments.append(pick.field);
  }
  setBoardName();
 }
 for(const option of input.options)if(option.value)option.translate=false;
 input.onchange=()=>{
  const next=choices.find(o=>o.id===input.value);
  const data=orderData(next);
  const updates=customerFields.map(key=>[fields(key),data[key]]).filter(([f])=>f);
  if(next&&updates.some(([f,v])=>f.value&&f.value!==v)&&
     !confirmMessage('Kunden- und Projektdaten durch die Angaben aus diesem Auftrag ersetzen?')){
   input.value=selectedId;return;
  }
  if(next){
   for(const [f,v] of updates)f.value=v;
   const title=fields('name');
   if(title&&next.project&&(!title.value||title.value===selected?.project||title.value==='Dispo aus PDF')){
    title.value=next.project;
    title.dispatchEvent(new Event('input'));
   }
  }
  if(number)number.value=next?.number||(input.value?source.order:'');
  selectedId=input.value;selected=next;populate();onLink?.(read(),next,data);
 };
 populate();
 if(initialId){
  if(choices.some(o=>o.id===initialId)){input.value=initialId;input.onchange();}
  else hint.textContent='Dieser Auftrag ist nicht verfügbar.';
 }
 return ()=>{
  const link=read();
  if(link.orderId&&boards.some(b=>!link.plantIds?.[b.id]))throw Error(missingPlant);
  if(source.orderId&&link.orderId!==undefined&&(source.orderId!==link.orderId||
    boards.some(b=>source.plantIds?.[b.id]!==link.plantIds?.[b.id]))&&
    !confirmMessage('Zuordnung ändern? Bereits abgelegte Dateien bleiben am bisherigen Speicherort.'))return null;
  return link;
 };
}
